import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const releaseRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'c64-capture-cancel-test-'));
const appRoot = path.join(tempRoot, 'app-root');
const appDir = path.join(appRoot, 'app');
const outputDir = path.join(tempRoot, 'output');
const prgPath = path.join(tempRoot, 'demo.prg');
const configPath = path.join(tempRoot, 'config.json');
const statusPath = path.join(tempRoot, 'status.json');
const cancelPath = path.join(tempRoot, 'cancel.signal');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

try {
  fs.mkdirSync(appDir, { recursive: true });
  for (const filename of ['capture-lib.mjs', 'capture-engine.mjs', 'capture-storage.mjs', 'capture-worker.mjs']) {
    fs.copyFileSync(path.join(releaseRoot, 'app', filename), path.join(appDir, filename));
  }

  const hostPackage = path.join(appRoot, 'node_modules', 'romdevtools');
  fs.mkdirSync(path.join(hostPackage, 'src', 'host'), { recursive: true });
  fs.writeFileSync(path.join(hostPackage, 'package.json'), JSON.stringify({
    name: 'romdevtools', version: '0.87.1', type: 'module'
  }));
  fs.writeFileSync(path.join(hostPackage, 'src', 'host', 'index.js'), `
    const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    export class LibretroHost {
      async loadCore() {}
      async loadMedia() {}
      stepFrames() {}
      typeC64Text() {}
      screenshot() {
        const until = Date.now() + 2;
        while (Date.now() < until) {}
        return { pngBase64: PNG };
      }
      getStatus() { return {}; }
      unloadMedia() {}
    }
  `);

  const corePackage = path.join(appRoot, 'node_modules', 'romdev-core-vice');
  fs.mkdirSync(corePackage, { recursive: true });
  fs.writeFileSync(path.join(corePackage, 'package.json'), JSON.stringify({
    name: 'romdev-core-vice', version: '0.10.0', type: 'module'
  }));
  fs.writeFileSync(path.join(corePackage, 'index.js'), `
    export const core = { jsPath: 'stub-core.js', wasmPath: 'stub-core.wasm' };
  `);

  fs.writeFileSync(prgPath, Buffer.from([0x01, 0x08, 0x00, 0x00]));
  fs.writeFileSync(configPath, JSON.stringify({
    prgPath,
    outputDirectory: outputDir,
    sysAddress: '$C000',
    startFrame: 1,
    endFrame: 1000,
    basicWaitFrames: 250,
    postSysOffsetFrames: 10,
    overwrite: false,
    statusPath,
    cancelPath
  }));

  const child = spawn(process.execPath, [path.join(appDir, 'capture-worker.mjs'), configPath], {
    cwd: appRoot,
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', chunk => { stdout += chunk; });
  child.stderr.on('data', chunk => { stderr += chunk; });

  const deadline = Date.now() + 10000;
  let progressSeen = false;
  while (Date.now() < deadline) {
    if (fs.existsSync(statusPath)) {
      try {
        const record = JSON.parse(fs.readFileSync(statusPath, 'utf8'));
        if (record.type === 'progress' && record.current >= 2) {
          progressSeen = true;
          break;
        }
      } catch {}
    }
    await sleep(10);
  }
  assert.ok(progressSeen, `no progress before cancellation\nstdout=${stdout}\nstderr=${stderr}`);
  fs.writeFileSync(cancelPath, 'cancel', 'ascii');

  const exitCode = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error('worker cancellation timeout'));
    }, 10000);
    child.once('error', reject);
    child.once('exit', code => {
      clearTimeout(timer);
      resolve(code);
    });
  });

  assert.equal(exitCode, 2, `unexpected worker exit\nstdout=${stdout}\nstderr=${stderr}`);
  const finalStatus = JSON.parse(fs.readFileSync(statusPath, 'utf8'));
  assert.equal(finalStatus.type, 'cancelled');
  const incomplete = JSON.parse(fs.readFileSync(path.join(outputDir, 'CAPTURE_INCOMPLETE.json'), 'utf8'));
  const manifestPath = path.resolve(outputDir, incomplete.manifestPath);
  const partialDirectory = path.resolve(outputDir, incomplete.partialDirectory);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.status, 'aborted');
  assert.equal(incomplete.status, 'aborted');
  assert.ok(manifest.frames.length < 1000);
  assert.ok(fs.existsSync(partialDirectory));
  assert.equal(fs.existsSync(path.join(outputDir, 'f00001.png')), false, 'cancelled run must not mix partial frames into final output');
  assert.ok(!fs.existsSync(cancelPath));

  console.log('capture-worker cancellation test: PASS');
} finally {
  fs.rmSync(tempRoot, { recursive: true, force: true });
}
