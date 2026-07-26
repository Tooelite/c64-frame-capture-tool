import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const launcher = fs.readFileSync(path.join(root, 'C64 Frame Capture.cmd'), 'ascii');
const gui = fs.readFileSync(path.join(root, 'app', 'FrameCapture.ps1'), 'ascii');

// Normal startup must never launch setup or the expensive core preflight.
assert.doesNotMatch(launcher, /Setup-Runtime\.ps1/i);
assert.doesNotMatch(launcher, /LauncherMode/i);
assert.doesNotMatch(launcher, /runtime-setup\.log/i);
assert.match(launcher, /FrameCapture\.ps1" -StartupLog/i);

// GUI performs only the silent durable-file check and exposes manual setup.
assert.match(gui, /function Test-RuntimeReady/);
assert.match(gui, /function Update-RuntimeUiState/);
assert.match(gui, /Get-UiText 'setupRuntime'/);
assert.match(gui, /Get-UiText 'runtimeMissing'/);
assert.match(gui, /\$btnSetup\.Add_Click\(\{/);
assert.match(gui, /\$SetupScript\s*=\s*Join-Path[\s\S]*Setup-Runtime\.ps1/);
assert.match(gui, /\$btnSetup\.Add_Click\(\{[\s\S]*\$SetupScript[\s\S]*Start-Process/);
assert.match(gui, /if \(Update-RuntimeUiState\)/);

console.log('startup runtime separation: PASS');
