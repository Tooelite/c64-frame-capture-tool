import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const setup = fs.readFileSync(path.join(root, 'app', 'Setup-Runtime.ps1'), 'utf8');
const launcher = fs.readFileSync(path.join(root, 'C64 Frame Capture.cmd'), 'utf8');
const setupLauncher = fs.readFileSync(path.join(root, 'Setup Runtime.cmd'), 'utf8');
const gui = fs.readFileSync(path.join(root, 'app', 'FrameCapture.ps1'), 'utf8');

assert.match(setup, /\$HostPackageSpec\s*=\s*'romdevtools@0\.87\.1'/);
assert.match(setup, /\$CorePackageSpec\s*=\s*'romdev-core-vice@0\.10\.0'/);
assert.match(setup, /romdevtools\\src\\host\\index\.js/);
assert.match(setup, /romdev-core-vice\\index\.js/);
assert.match(setup, /Ensure-RequiredPackages/);
assert.match(setup, /\$hostSource[\s\S]*\$coreSource/);
assert.match(setup, /Invoke-RuntimePreflight/);
assert.match(setup, /Write-ReadyFile/);
assert.match(setup, /Remove-Item -Force \$ReadyFile/);

// Runtime installation remains available, but never runs implicitly at normal startup.
assert.doesNotMatch(launcher, /Setup-Runtime\.ps1/i);
assert.match(setupLauncher, /Setup-Runtime\.ps1/i);
assert.match(gui, /\$SetupScript\s*=\s*Join-Path[\s\S]*Setup-Runtime\.ps1/);
assert.match(gui, /\$btnSetup\.Add_Click\(\{[\s\S]*\$SetupScript[\s\S]*Start-Process/);
assert.match(launcher, /FrameCapture\.ps1/i);

console.log('presetup-dependency.test.mjs: PASS');
