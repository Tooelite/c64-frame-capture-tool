import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const gui = fs.readFileSync(path.join(root, 'app', 'FrameCapture.ps1'), 'ascii');

assert.match(gui, /Application\]::Run\(\$form\)/);
assert.match(gui, /\$script:CaptureRunning = \$true/);
assert.match(gui, /\$script:CaptureTimer\.Start\(\)/);
assert.doesNotMatch(gui, /\$script:CaptureProcess|\$activeProcess|HasExited|WaitForExit\(/);
assert.match(gui, /\$terminalType = \[string\]\$script:CaptureTerminalType/);
assert.match(gui, /Request-CaptureCancel/);
assert.match(gui, /if \(\$terminalType -eq 'cancelled'\)/);
assert.doesNotMatch(gui, /CancelRequested -or \$terminalType/);
assert.doesNotMatch(gui, /\$process\.Kill\(\)/);
assert.doesNotMatch(gui, /Die Anwendung bleibt geoeffnet/);
assert.doesNotMatch(gui, /\$form\.Close\(\)/);

console.log('gui lifecycle regression: PASS');
