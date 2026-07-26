import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const gui = fs.readFileSync(path.join(root, 'app', 'FrameCapture.ps1'), 'ascii');
const worker = fs.readFileSync(path.join(root, 'app', 'capture-worker.mjs'), 'utf8');

assert.doesNotMatch(gui, /add_OutputDataReceived|add_ErrorDataReceived|BeginOutputReadLine|BeginErrorReadLine/);
assert.match(gui, /function Poll-CaptureStatus/);
assert.match(gui, /Poll-CaptureStatus/);
assert.doesNotMatch(gui, /\$script:CaptureProcess|\$activeProcess|HasExited|WaitForExit\(/);
assert.match(gui, /\$script:CaptureTerminalType = 'complete'/);
assert.match(gui, /\$script:CaptureTerminalType = 'error'/);
assert.match(gui, /\$terminalType = \[string\]\$script:CaptureTerminalType/);
assert.match(gui, /statusPath = \$script:CaptureStatusPath/);
assert.match(gui, /cancelPath = \$script:CaptureCancelPath/);
assert.match(gui, /try \{ \$process\.Dispose\(\) \} catch \{\}/);
assert.doesNotMatch(gui, /\$process\.Kill\(\)/);
assert.match(gui, /RedirectStandardOutput = \$false/);
assert.match(gui, /RedirectStandardError = \$false/);
assert.match(worker, /let statusPath = null/);
assert.match(worker, /sequence: \+\+statusSequence/);
assert.match(worker, /rawConfig\.statusPath/);
assert.match(worker, /emit\('starting'/);
assert.match(worker, /CAPTURE_CANCELLED/);
assert.match(worker, /emit\(cancelled \? 'cancelled' : 'error'/);

console.log('capture start lifecycle regression: PASS');
