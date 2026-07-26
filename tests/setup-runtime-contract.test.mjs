import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const setup = fs.readFileSync(path.join(root, 'app', 'Setup-Runtime.ps1'), 'utf8');
const runtimeCheck = fs.readFileSync(path.join(root, 'app', 'runtime-check.mjs'), 'utf8');

assert.match(setup, /\[IO\.File\]::Open\([\s\S]*\[IO\.FileShare\]::None/);
assert.match(setup, /Invoke-DownloadWithRetry/);
assert.match(setup, /Get-FileHash -Algorithm SHA256/);
assert.match(setup, /0ae68406b42d7725661da979b1403ec9926da205c6770827f33aac9d8f26e821/);
assert.match(setup, /node_modules\\npm\\bin\\npm-cli\.js/);
assert.doesNotMatch(setup, /npm\.cmd/);
assert.match(setup, /--ignore-scripts/);
assert.match(setup, /--omit=optional/);
assert.match(setup, /--fetch-retries/);
assert.match(setup, /--fetch-timeout/);
assert.match(setup, /Invoke-NativeProcess[\s\S]*RedirectStandardOutput\s*=\s*\$true/);
assert.match(setup, /Runtime and VICE core preflight/);
assert.match(setup, /coreInitialization\.ok/);
assert.match(setup, /Move-Item -Path \$temporary -Destination \$ReadyFile/);

assert.match(runtimeCheck, /romdevtools[\s\S]*0\.87\.1/);
assert.match(runtimeCheck, /romdev-core-vice[\s\S]*0\.10\.0/);
assert.match(runtimeCheck, /new LibretroHost/);
assert.match(runtimeCheck, /await host\.loadCore/);
assert.match(runtimeCheck, /process\.exit\(result\.ok \? 0 : 1\)/);

console.log('setup-runtime-contract.test.mjs: PASS');
