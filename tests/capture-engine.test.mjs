import assert from 'node:assert/strict';
import { executeHistoricalCapture } from '../app/capture-engine.mjs';
import { normalizeConfig } from '../app/capture-lib.mjs';

const calls = [];
let screenshots = 0;
const host = {
  stepFrames(count) { calls.push(['stepFrames', count]); },
  typeC64Text(text) { calls.push(['typeC64Text', text]); },
  screenshot() {
    screenshots += 1;
    calls.push(['screenshot', screenshots]);
    return { pngBase64: Buffer.from(`frame-${screenshots}`).toString('base64') };
  }
};

const config = normalizeConfig({
  prgPath: 'demo.prg',
  outputDirectory: 'frames',
  sysAddress: '$C000',
  startFrame: 1,
  endFrame: 3,
  basicWaitFrames: 250,
  postSysOffsetFrames: 10
});

const captured = [];
const statuses = [];
const plan = await executeHistoricalCapture({
  host,
  config,
  onStatus: message => statuses.push(message),
  onFrame: record => captured.push({ frame: record.frame, captureIndex: record.captureIndex })
});

assert.deepEqual(calls, [
  ['stepFrames', 250],
  ['typeC64Text', 'SYS49152\r'],
  ['stepFrames', 11],
  ['stepFrames', 1], ['screenshot', 1],
  ['stepFrames', 1], ['screenshot', 2],
  ['stepFrames', 1], ['screenshot', 3]
]);
assert.deepEqual(captured, [
  { frame: 1, captureIndex: 1 },
  { frame: 2, captureIndex: 2 },
  { frame: 3, captureIndex: 3 }
]);
assert.equal(plan.firstCapturedFrameAfterSys, 12);
assert.equal(plan.lastCapturedFrameAfterSys, 14);
assert.equal(statuses.length, 3);

console.log('capture-engine tests: PASS');

let cancelChecks = 0;
const cancelHost = {
  stepFrames() {},
  typeC64Text() {},
  screenshot() { return { pngBase64: Buffer.from('frame').toString('base64') }; }
};
let cancelError;
try {
  await executeHistoricalCapture({
    host: cancelHost,
    config,
    shouldCancel: () => (++cancelChecks >= 2),
    onFrame: () => {}
  });
} catch (error) {
  cancelError = error;
}
assert.equal(cancelError?.code, 'CAPTURE_CANCELLED');

console.log('capture cancellation hook: PASS');

