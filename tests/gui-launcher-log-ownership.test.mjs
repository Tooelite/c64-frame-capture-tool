import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const launcher = fs.readFileSync(path.join(root, 'C64 Frame Capture.cmd'), 'ascii');
const gui = fs.readFileSync(path.join(root, 'app', 'FrameCapture.ps1'), 'ascii');

assert.doesNotMatch(launcher, /FrameCapture\.ps1[^\r\n]*>>/i);
assert.match(launcher, /FrameCapture\.ps1" -StartupLog "%STARTUPLOG%"/i);
assert.match(gui, /param\([\s\S]*\[string\]\$StartupLog/);
assert.match(gui, /PowerShell GUI process entered/);
assert.match(gui, /GUI initialization completed; entering Application\.Run/);
assert.match(gui, /FATAL GUI START ERROR/);
assert.match(gui, /\[Environment\]::ExitCode = 0/);
console.log('gui launcher log ownership: PASS');
