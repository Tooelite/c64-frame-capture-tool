import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const setupScript = fs.readFileSync(path.join(root, 'app', 'Setup-Runtime.ps1'), 'utf8');
const setupCmd = fs.readFileSync(path.join(root, 'Setup Runtime.cmd'), 'utf8');
const launcherCmd = fs.readFileSync(path.join(root, 'C64 Frame Capture.cmd'), 'utf8');

// CMD darf runtime-setup.log nicht offen halten. Das PowerShell-Skript ist alleiniger Log-Eigentümer.
assert.doesNotMatch(setupCmd, /1>>"%SETUPLOG%"\s+2>&1/);
assert.doesNotMatch(launcherCmd, /Setup-Runtime\.ps1[^\r\n]*1>>"%SETUPLOG%"/);
assert.match(setupCmd, /-LogPath\s+"%SETUPLOG%"/);
assert.doesNotMatch(launcherCmd, /Setup-Runtime\.ps1/i);

assert.match(setupScript, /function Initialize-SetupLog/);
assert.match(setupScript, /function Write-Log/);
assert.match(setupScript, /\[IO\.File\]::AppendAllText/);
assert.doesNotMatch(setupScript, /Add-Content/);
assert.doesNotMatch(setupScript, /Start-Transcript/);
assert.doesNotMatch(setupScript, /Out-File[^\r\n]*runtime-setup\.log/i);

console.log('setup-log-lock-regression.test.mjs: PASS');
