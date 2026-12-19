import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const gui = fs.readFileSync(path.join(root, 'app', 'FrameCapture.ps1'), 'ascii');
const worker = fs.readFileSync(path.join(root, 'app', 'capture-worker.mjs'), 'utf8');
const launcher = fs.readFileSync(path.join(root, 'C64 Frame Capture.cmd'), 'ascii');

assert.match(gui, /Process-CaptureStatusRecord \$record[\s\S]*CaptureStatusSequence = \$sequence/);
assert.doesNotMatch(gui, /CaptureStatusSequence = \$sequence[\s\S]{0,120}Process-CaptureStatusRecord/);
assert.match(gui, /function Test-CaptureWatchdog/);
assert.match(gui, /workerUnresponsive/);
assert.match(gui, /\$form\.AutoScroll = \$true/);
assert.match(gui, /\$form\.MinimizeBox = \$true/);
assert.doesNotMatch(gui, /\$form\.ControlBox = -not \$Running/);
assert.match(gui, /ui-theme\.ps1/);
assert.match(gui, /ready\.romdevtools[\s\S]*hostPackage\.version[\s\S]*runtimeCheck\.coreInitialization\.ok/);
assert.match(worker, /commitStagedCapture/);
assert.match(worker, /createRunStorage/);
assert.match(worker, /startHeartbeat/);
assert.match(worker, /frames: manifest\.frames\.length,[\s\S]*total: plan\.requestedCount,[\s\S]*lastFrame/);
assert.doesNotMatch(worker, / statt /);
assert.match(launcher, /Portable 1\.3\.3-rc\.2/);

console.log('release hardening test: PASS');
