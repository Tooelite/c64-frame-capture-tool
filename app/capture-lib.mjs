import crypto from 'node:crypto';

export function parseInteger(value, name, { min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) throw new Error(`${name} must be an integer.`);
    if (value < min || value > max) throw new Error(`${name} must be between ${min} and ${max}.`);
    return value;
  }

  const text = String(value ?? '').trim();
  if (!text) throw new Error(`${name} is missing.`);

  let parsed;
  if (/^\$[0-9a-f]+$/i.test(text)) parsed = Number.parseInt(text.slice(1), 16);
  else if (/^0x[0-9a-f]+$/i.test(text)) parsed = Number.parseInt(text.slice(2), 16);
  else if (/^[0-9]+$/.test(text)) parsed = Number.parseInt(text, 10);
  else throw new Error(`${name} is invalid: ${text}`);

  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`${name} must be between ${min} and ${max}.`);
  }
  return parsed;
}

export function normalizeConfig(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('Configuration is missing or invalid.');

  const startFrame = parseInteger(raw.startFrame, 'Start frame', { min: 1, max: 9_999_999 });
  const endFrame = parseInteger(raw.endFrame, 'End frame', { min: 1, max: 9_999_999 });
  if (endFrame < startFrame) throw new Error('End frame must be greater than or equal to start frame.');

  const postSysOffsetSource = raw.postSysOffsetFrames ?? raw.preRollFrames ?? 10;

  return {
    prgPath: String(raw.prgPath ?? '').trim(),
    outputDirectory: String(raw.outputDirectory ?? '').trim(),
    sysAddress: parseInteger(raw.sysAddress, 'SYS address', { min: 0, max: 65535 }),
    startFrame,
    endFrame,
    basicWaitFrames: parseInteger(raw.basicWaitFrames ?? 250, 'BASIC wait frames', { min: 0, max: 100_000 }),
    postSysOffsetFrames: parseInteger(postSysOffsetSource, 'Post-SYS-Offset', { min: 0, max: 100_000 }),
    overwrite: Boolean(raw.overwrite),
    width: Math.max(5, String(endFrame).length)
  };
}

export function frameFilename(frameNumber, width = 5) {
  return `f${String(frameNumber).padStart(width, '0')}.png`;
}

/**
 * Exact historical sequence from the supplied LeanSpec reference:
 *   stepFrames(startFrame + postSysOffsetFrames)
 *   then, before each screenshot: stepFrames(1)
 */
export function historicalFramePlan(config) {
  const requestedCount = config.endFrame - config.startFrame + 1;
  return {
    basicWaitFrames: config.basicWaitFrames,
    sysCommand: `SYS${config.sysAddress}\r`,
    initialAdvanceAfterSys: config.startFrame + config.postSysOffsetFrames,
    perCapturedFrameAdvance: 1,
    firstCapturedFrameAfterSys: config.startFrame + config.postSysOffsetFrames + 1,
    lastCapturedFrameAfterSys: config.endFrame + config.postSysOffsetFrames + 1,
    requestedCount
  };
}

export function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function pngDimensions(buffer) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (!Buffer.isBuffer(buffer) || buffer.length < 24 || !buffer.subarray(0, 8).equals(signature)) {
    throw new Error('Invalid PNG data: signature or IHDR is missing.');
  }
  if (buffer.toString('ascii', 12, 16) !== 'IHDR') throw new Error('Invalid PNG data: IHDR is missing.');
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  if (width < 1 || height < 1) throw new Error('Invalid PNG dimensions.');
  return { width, height };
}

export function sysHex(address) {
  return `$${address.toString(16).toUpperCase().padStart(4, '0')}`;
}
