import assert from 'node:assert/strict';
import {
  frameFilename,
  historicalFramePlan,
  normalizeConfig,
  parseInteger,
  pngDimensions,
  sha256,
  sysHex
} from '../app/capture-lib.mjs';

assert.equal(parseInteger('49152', 'SYS'), 49152);
assert.equal(parseInteger('$C000', 'SYS'), 49152);
assert.equal(parseInteger('0xc000', 'SYS'), 49152);
assert.equal(sysHex(49152), '$C000');
assert.equal(frameFilename(1), 'f00001.png');
assert.equal(frameFilename(2400), 'f02400.png');
assert.equal(frameFilename(100000, 6), 'f100000.png');

const config = normalizeConfig({
  prgPath: 'demo.prg',
  outputDirectory: 'frames',
  sysAddress: '$C000',
  startFrame: 1201,
  endFrame: 2400,
  basicWaitFrames: 250,
  postSysOffsetFrames: 10
});
assert.equal(config.sysAddress, 49152);
assert.equal(config.width, 5);
assert.deepEqual(historicalFramePlan(config), {
  basicWaitFrames: 250,
  sysCommand: 'SYS49152\r',
  initialAdvanceAfterSys: 1211,
  perCapturedFrameAdvance: 1,
  firstCapturedFrameAfterSys: 1212,
  lastCapturedFrameAfterSys: 2411,
  requestedCount: 1200
});

const legacyConfig = normalizeConfig({
  prgPath: 'demo.prg', outputDirectory: 'frames', sysAddress: 49152,
  startFrame: 1, endFrame: 1, preRollFrames: 7
});
assert.equal(legacyConfig.postSysOffsetFrames, 7);

assert.throws(() => normalizeConfig({ startFrame: 0, endFrame: 1, sysAddress: 1 }), /Start frame/);
assert.throws(() => normalizeConfig({ startFrame: 2, endFrame: 1, sysAddress: 1 }), /End frame/);
assert.throws(() => parseInteger('SYS49152', 'SYS'), /invalid/);

const pngHeader = Buffer.alloc(24);
Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(pngHeader, 0);
pngHeader.write('IHDR', 12, 'ascii');
pngHeader.writeUInt32BE(384, 16);
pngHeader.writeUInt32BE(272, 20);
assert.deepEqual(pngDimensions(pngHeader), { width: 384, height: 272 });
assert.equal(sha256(Buffer.from('abc')), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');

console.log('capture-lib tests: PASS');
