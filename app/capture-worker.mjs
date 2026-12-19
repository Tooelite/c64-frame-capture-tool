import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { executeHistoricalCapture } from './capture-engine.mjs';
import {
  frameFilename,
  historicalFramePlan,
  normalizeConfig,
  pngDimensions,
  sha256,
  sysHex
} from './capture-lib.mjs';
import {
  commitStagedCapture,
  createRunStorage,
  planCaptureReplacement,
  writeIncompleteMarker
} from './capture-storage.mjs';

const TOOL_VERSION = '1.3.3-rc.1';
const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(scriptDirectory, '..');

let statusPath = null;
let cancelPath = null;
let statusSequence = 0;
let heartbeatTimer = null;

function emit(type, payload = {}) {
  const record = {
    sequence: ++statusSequence,
    timestamp: new Date().toISOString(),
    pid: process.pid,
    type,
    ...payload
  };
  const text = `${JSON.stringify(record)}\n`;

  if (statusPath) {
    try {
      // A short, in-place write avoids the remove/rename window that caused
      // intermittent Windows access-denied errors in earlier releases.
      fs.writeFileSync(statusPath, text, 'utf8');
      return record;
    } catch {}
  }

  process.stdout.write(text);
  return record;
}

function startHeartbeat() {
  if (heartbeatTimer) return;
  heartbeatTimer = setInterval(() => emit('heartbeat'), 2_000);
  heartbeatTimer.unref?.();
}

function stopHeartbeat() {
  if (!heartbeatTimer) return;
  clearInterval(heartbeatTimer);
  heartbeatTimer = null;
}

function appendLog(logPath, text) {
  fs.appendFileSync(logPath, `[${new Date().toISOString()}] ${text}\n`, 'utf8');
}

function writeJsonReplace(filename, value) {
  const temporary = `${filename}.tmp-${process.pid}`;
  fs.writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  fs.rmSync(filename, { force: true });
  fs.renameSync(temporary, filename);
}

function packageVersion(packageName) {
  try {
    const packageJson = JSON.parse(
      fs.readFileSync(path.join(appRoot, 'node_modules', packageName, 'package.json'), 'utf8')
    );
    return packageJson.version ?? 'unknown';
  } catch {
    return 'unknown';
  }
}

function sanitizeHostStatus(status) {
  if (!status || typeof status !== 'object') return null;
  return {
    platform: status.platform ?? 'c64',
    mediaKind: status.mediaKind ?? null,
    loaded: Boolean(status.loaded),
    paused: Boolean(status.paused),
    frameCount: Number.isFinite(status.frameCount) ? status.frameCount : null,
    fbWidth: Number.isFinite(status.fbWidth) ? status.fbWidth : null,
    fbHeight: Number.isFinite(status.fbHeight) ? status.fbHeight : null
  };
}

const configPath = process.argv[2];
if (!configPath) {
  console.error('Usage: node capture-worker.mjs <config.json>');
  process.exit(2);
}

let config;
let manifest;
let logPath;
let manifestPath;
let sumsPath;
let incompletePath;
let host;
let storage;
let runId;
let expectedFiles = [];

const shouldCancel = () => Boolean(cancelPath && fs.existsSync(cancelPath));
function checkCancellation() {
  if (!shouldCancel()) return;
  const error = new Error('Capture was cancelled by the user.');
  error.code = 'CAPTURE_CANCELLED';
  throw error;
}

try {
  const rawConfig = JSON.parse(fs.readFileSync(configPath, 'utf8').replace(/^\uFEFF/, ''));
  if (typeof rawConfig.cancelPath === 'string' && rawConfig.cancelPath.trim()) {
    cancelPath = path.resolve(rawConfig.cancelPath);
  }
  if (typeof rawConfig.statusPath === 'string' && rawConfig.statusPath.trim()) {
    statusPath = path.resolve(rawConfig.statusPath);
    fs.mkdirSync(path.dirname(statusPath), { recursive: true });
    emit('starting', { stage: 'workerStarting', message: 'Capture worker started.' });
    startHeartbeat();
  }

  config = normalizeConfig(rawConfig);
  if (!config.prgPath) throw new Error('PRG file is missing.');
  if (!config.outputDirectory) throw new Error('Output folder is missing.');

  const prgStat = fs.statSync(config.prgPath);
  if (!prgStat.isFile()) throw new Error(`PRG path is not a file: ${config.prgPath}`);
  if (path.extname(config.prgPath).toLowerCase() !== '.prg') {
    throw new Error('The input file must use the .prg extension.');
  }

  fs.mkdirSync(config.outputDirectory, { recursive: true });
  expectedFiles = [];
  for (let frame = config.startFrame; frame <= config.endFrame; frame += 1) {
    expectedFiles.push(frameFilename(frame, config.width));
  }

  runId = cryptoRandomId();
  storage = createRunStorage(config.outputDirectory, runId);
  logPath = path.join(storage.runDirectory, 'capture.log');
  manifestPath = path.join(storage.runDirectory, 'manifest.json');
  sumsPath = path.join(storage.runDirectory, 'SHA256SUMS.txt');
  incompletePath = path.join(storage.outputRoot, 'CAPTURE_INCOMPLETE.json');

  fs.writeFileSync(logPath, '', 'utf8');
  appendLog(logPath, 'Capture started.');

  checkCancellation();
  planCaptureReplacement(storage.outputRoot, config.overwrite);

  appendLog(logPath, `PRG: ${path.basename(config.prgPath)}`);
  appendLog(logPath, `SYS: ${config.sysAddress} (${sysHex(config.sysAddress)})`);
  appendLog(logPath, `Output frames: ${config.startFrame}..${config.endFrame}`);
  appendLog(logPath, `Post-SYS offset: ${config.postSysOffsetFrames}`);

  const prgBytes = fs.readFileSync(config.prgPath);
  const plan = historicalFramePlan(config);

  manifest = {
    schemaVersion: 3,
    runId,
    tool: {
      name: 'C64 Frame Capture Portable',
      version: TOOL_VERSION,
      technique: 'VICE x64 Libretro WASM via direct LibretroHost import',
      node: process.version,
      romdevtools: packageVersion('romdevtools'),
      romdevCoreVice: packageVersion('romdev-core-vice')
    },
    source: {
      prgFilename: path.basename(config.prgPath),
      bytes: prgBytes.length,
      sha256: sha256(prgBytes)
    },
    capture: {
      platform: 'c64',
      sysAddressDecimal: config.sysAddress,
      sysAddressHex: sysHex(config.sysAddress),
      basicWaitFrames: config.basicWaitFrames,
      postSysOffsetFrames: config.postSysOffsetFrames,
      requestedStartFrame: config.startFrame,
      requestedEndFrame: config.endFrame,
      requestedFrameCount: plan.requestedCount,
      initialAdvanceAfterSys: plan.initialAdvanceAfterSys,
      perCapturedFrameAdvance: plan.perCapturedFrameAdvance,
      firstCapturedFrameAfterSys: plan.firstCapturedFrameAfterSys,
      lastCapturedFrameAfterSys: plan.lastCapturedFrameAfterSys,
      numberingWidth: config.width,
      semantics: 'Reference sequence: advance start frame plus offset, then advance one frame before each screenshot.'
    },
    outputDirectory: '.',
    startedAt: new Date().toISOString(),
    completedAt: null,
    status: 'running',
    hostStatus: null,
    framebuffer: null,
    frames: [],
    error: null
  };

  writeJsonReplace(manifestPath, manifest);

  const [{ LibretroHost }, { core }] = await Promise.all([
    import(pathToFileURL(path.join(appRoot, 'node_modules', 'romdevtools', 'src', 'host', 'index.js')).href),
    import(pathToFileURL(path.join(appRoot, 'node_modules', 'romdev-core-vice', 'index.js')).href)
  ]);

  if (typeof LibretroHost !== 'function') throw new Error('LibretroHost could not be imported.');
  if (!core?.jsPath || !core?.wasmPath) throw new Error('VICE core paths could not be loaded.');

  host = new LibretroHost({
    log: message => appendLog(logPath, `HOST ${String(message)}`)
  });

  checkCancellation();
  emit('status', { stage: 'coreLoading', message: 'Loading VICE core.' });
  await host.loadCore(core.jsPath, core.wasmPath, { platform: 'c64' });

  checkCancellation();
  emit('status', { stage: 'prgLoading', message: 'Loading PRG.' });
  await host.loadMedia({ platform: 'c64', path: path.resolve(config.prgPath) });

  checkCancellation();
  const sums = [];
  let expectedDimensions = null;

  await executeHistoricalCapture({
    host,
    config,
    onStatus: (stage, values, message) => emit('status', { stage, ...values, message }),
    shouldCancel,
    onFrame: async ({ frame, captureIndex, screenshot }) => {
      if (!screenshot?.pngBase64) throw new Error(`The core returned no PNG data for frame ${frame}.`);

      const png = Buffer.from(screenshot.pngBase64, 'base64');
      const dimensions = pngDimensions(png);
      if (!expectedDimensions) {
        expectedDimensions = dimensions;
        manifest.framebuffer = dimensions;
      } else if (
        dimensions.width !== expectedDimensions.width ||
        dimensions.height !== expectedDimensions.height
      ) {
        throw new Error(
          `Framebuffer dimensions changed at frame ${frame}: ` +
          `${dimensions.width}x${dimensions.height} instead of ` +
          `${expectedDimensions.width}x${expectedDimensions.height}.`
        );
      }

      const filename = frameFilename(frame, config.width);
      const outputPath = path.join(storage.frameDirectory, filename);
      fs.writeFileSync(outputPath, png);

      const digest = sha256(png);
      manifest.frames.push({
        frame,
        captureIndex,
        filename,
        bytes: png.length,
        width: dimensions.width,
        height: dimensions.height,
        sha256: digest
      });
      sums.push(`${digest}  ${filename}`);

      if (captureIndex === 1 || captureIndex === plan.requestedCount || captureIndex % 25 === 0) {
        writeJsonReplace(manifestPath, manifest);
        fs.writeFileSync(sumsPath, `${sums.join('\n')}\n`, 'utf8');
        appendLog(logPath, `Progress ${captureIndex}/${plan.requestedCount}: Frame ${frame} -> ${filename}`);
      }

      emit('progress', {
        current: captureIndex,
        total: plan.requestedCount,
        frame,
        filename,
        percent: Math.floor((captureIndex * 100) / plan.requestedCount)
      });
    }
  });

  if (manifest.frames.length !== plan.requestedCount) {
    throw new Error(`Capture incomplete: ${manifest.frames.length} of ${plan.requestedCount} frames.`);
  }

  for (let index = 0; index < manifest.frames.length; index += 1) {
    const expectedFrame = config.startFrame + index;
    const record = manifest.frames[index];
    if (record.frame !== expectedFrame || record.filename !== frameFilename(expectedFrame, config.width)) {
      throw new Error(`Internal sequence validation failed at index ${index}.`);
    }
  }

  manifest.hostStatus = sanitizeHostStatus(host.getStatus());
  manifest.status = 'complete';
  manifest.completedAt = new Date().toISOString();
  writeJsonReplace(manifestPath, manifest);
  fs.writeFileSync(sumsPath, `${sums.join('\n')}\n`, 'utf8');
  appendLog(logPath, `Capture complete and validated: ${manifest.frames.length} PNGs.`);

  checkCancellation();
  commitStagedCapture({ storage, frameNames: expectedFiles, overwrite: config.overwrite });
  stopHeartbeat();

  const lastRecord = manifest.frames.at(-1);
  emit('complete', {
    manifestPath: path.join(storage.outputRoot, 'manifest.json'),
    logPath: path.join(storage.outputRoot, 'capture.log'),
    incompletePath: null,
    outputDirectory: '.',
    frames: manifest.frames.length,
    total: plan.requestedCount,
    lastFrame: lastRecord?.frame ?? config.endFrame,
    lastFilename: lastRecord?.filename ?? frameFilename(config.endFrame, config.width)
  });
} catch (error) {
  stopHeartbeat();
  const cancelled = error?.code === 'CAPTURE_CANCELLED';
  const message = error instanceof Error ? `${error.message}\n${error.stack ?? ''}` : String(error);
  if (logPath) {
    try { appendLog(logPath, `${cancelled ? 'CANCELLED' : 'ERROR'} ${message}`); } catch {}
  }
  if (manifest && manifestPath) {
    manifest.status = cancelled ? 'aborted' : 'failed';
    manifest.completedAt = new Date().toISOString();
    manifest.error = message;
    try { writeJsonReplace(manifestPath, manifest); } catch {}
  }

  if (config?.outputDirectory) {
    try {
      incompletePath = writeIncompleteMarker(config.outputDirectory, {
        schemaVersion: 2,
        runId: manifest?.runId ?? runId ?? null,
        status: cancelled ? 'aborted' : 'failed',
        message,
        completedAt: new Date().toISOString(),
        outputDirectory: '.',
        partialDirectory: storage ? path.relative(storage.outputRoot, storage.runDirectory) : null,
        logPath: storage && logPath ? path.relative(storage.outputRoot, logPath) : null,
        manifestPath: storage && manifestPath ? path.relative(storage.outputRoot, manifestPath) : null,
        capturedFrames: manifest?.frames?.length ?? 0,
        requestedFrames: manifest?.capture?.requestedFrameCount ?? null
      });
    } catch {}
  }

  emit(cancelled ? 'cancelled' : 'error', {
    message,
    logPath: logPath ?? null,
    manifestPath: manifestPath ?? null,
    incompletePath: incompletePath ?? null,
    partialDirectory: storage?.runDirectory ?? null,
    frames: manifest?.frames?.length ?? 0,
    total: manifest?.capture?.requestedFrameCount ?? null
  });
  process.exitCode = cancelled ? 2 : 1;
} finally {
  stopHeartbeat();
  if (host) {
    try { host.unloadMedia(); } catch {}
  }
  try { fs.unlinkSync(configPath); } catch {}
  if (cancelPath) {
    try { fs.rmSync(cancelPath, { force: true }); } catch {}
  }
}

function cryptoRandomId() {
  return `${Date.now().toString(36)}-${process.pid}-${Math.random().toString(36).slice(2, 10)}`;
}
