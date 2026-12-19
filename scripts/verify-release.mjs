import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const requiredFiles = [
  '.gitattributes', '.gitignore', '.lean-spec/config.json', 'AGENTS.md',
  'C64 Frame Capture.cmd', 'Setup Runtime.cmd', 'README.md', 'PRIVACY.md',
  'CHANGELOG.md', 'SHA256SUMS.txt', 'package.json',
  'specs/001-c64-frame-capture-portable/README.md',
  'specs/001-c64-frame-capture-portable/DESIGN.md',
  'specs/001-c64-frame-capture-portable/TESTING.md',
  'docs/BUILD_REPORT.md', 'docs/CAPTURE_METHOD.md', 'docs/VERIFICATION.md',
  'app/FrameCapture.ps1', 'app/Setup-Runtime.ps1', 'app/ui-theme.ps1',
  'app/capture-lib.mjs', 'app/capture-engine.mjs', 'app/capture-storage.mjs',
  'app/capture-worker.mjs', 'app/runtime-check.mjs',
  'app/locales/en.json', 'app/locales/de.json',
  'assets/app-icon.ico', 'assets/app-icon.png',
  'scripts/privacy-scan.mjs', 'scripts/verify-release.mjs',
  'tests/capture-storage.test.mjs', 'tests/worker-integration.test.mjs',
  'tests/worker-cancellation.test.mjs', 'tests/worker-failure-persistence.test.mjs',
  'tests/release-hardening.test.mjs', 'tests/leanspec-layout.test.mjs'
];

for (const relative of requiredFiles) {
  assert.ok(fs.statSync(path.join(root, relative)).isFile(), `Missing release file: ${relative}`);
}

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
assert.equal(pkg.version, '1.3.3-rc.1');
assert.equal(pkg.dependencies.romdevtools, '0.87.1');
assert.equal(pkg.dependencies['romdev-core-vice'], '0.10.0');

const en = JSON.parse(fs.readFileSync(path.join(root, 'app/locales/en.json'), 'utf8'));
const de = JSON.parse(fs.readFileSync(path.join(root, 'app/locales/de.json'), 'utf8'));
assert.equal(en.appTitle, 'C64 Frame Capture Portable 1.3.3-rc.1');
assert.equal(de.appTitle, 'C64 Frame Capture Portable 1.3.3-rc.1');
assert.deepEqual(Object.keys(en).sort(), Object.keys(de).sort());

for (const relative of ['app/Setup-Runtime.ps1', 'app/FrameCapture.ps1', 'app/ui-theme.ps1']) {
  const bytes = fs.readFileSync(path.join(root, relative));
  assert.ok([...bytes].every(byte => byte < 0x80), `${relative} is not ASCII-safe`);
  const text = bytes.toString('ascii');
  assert.ok(!/(?<!\r)\n/.test(text), `${relative} contains non-CRLF line endings`);
}
for (const relative of ['C64 Frame Capture.cmd', 'Setup Runtime.cmd']) {
  const bytes = fs.readFileSync(path.join(root, relative));
  const text = bytes.toString('ascii');
  assert.ok([...bytes].every(byte => byte < 0x80), `${relative} is not ASCII-safe`);
  assert.ok(!/(?<!\r)\n/.test(text), `${relative} contains non-CRLF line endings`);
}

const gui = fs.readFileSync(path.join(root, 'app/FrameCapture.ps1'), 'ascii');
assert.match(gui, /Process-CaptureStatusRecord \$record[\s\S]*CaptureStatusSequence = \$sequence/);
assert.match(gui, /function Test-CaptureWatchdog/);
assert.match(gui, /\$form\.AutoScroll = \$true/);
assert.match(gui, /\$form\.MinimizeBox = \$true/);
assert.doesNotMatch(gui, /\$script:CaptureProcess/);
assert.doesNotMatch(gui, /Mark-CaptureAborted\s*$/m);
assert.match(gui, /ready\.romdevtools[\s\S]*hostPackage\.version[\s\S]*runtimeCheck\.coreInitialization\.ok/);

const worker = fs.readFileSync(path.join(root, 'app/capture-worker.mjs'), 'utf8');
assert.match(worker, /const TOOL_VERSION = '1\.3\.3-rc\.1'/);
assert.match(worker, /createRunStorage/);
assert.match(worker, /commitStagedCapture/);
assert.match(worker, /startHeartbeat/);
assert.doesNotMatch(worker, /prgPath:\s*config\.prgPath/);
assert.match(worker, /outputDirectory:\s*'\.'/);

const gitignore = fs.readFileSync(path.join(root, '.gitignore'), 'utf8');
assert.match(gitignore, /node_modules\//);
assert.match(gitignore, /runtime\/\*/);
assert.match(gitignore, /settings\.json/);
assert.match(gitignore, /\.c64-frame-capture-work\//);
assert.doesNotMatch(gitignore, /^SHA256SUMS\.txt$/m);

const lean = JSON.parse(fs.readFileSync(path.join(root, '.lean-spec/config.json'), 'utf8'));
assert.equal(lean.specsDir, 'specs');
assert.equal(fs.existsSync(path.join(root, 'LEAN_SPEC.md')), false);
assert.equal(fs.existsSync(path.join(root, 'LeanSpecs')), false);

for (const directory of ['runtime', 'packages']) {
  const files = fs.readdirSync(path.join(root, directory));
  const allowed = directory === 'runtime' ? new Set(['README.txt']) : new Set(['README.txt']);
  assert.deepEqual(files.filter(name => !allowed.has(name)), [], `${directory} contains bundled/generated files`);
}
assert.equal(fs.existsSync(path.join(root, 'node_modules')), false, 'node_modules must not be bundled');

for (const relative of fs.readdirSync(path.join(root, 'app')).filter(name => name.endsWith('.mjs'))) {
  const result = spawnSync(process.execPath, ['--check', path.join(root, 'app', relative)], { encoding: 'utf8' });
  assert.equal(result.status, 0, `${relative} syntax failed:\n${result.stderr}`);
}

const sumsPath = path.join(root, 'SHA256SUMS.txt');
const lines = fs.readFileSync(sumsPath, 'utf8').trim().split(/\r?\n/).filter(Boolean);
for (const line of lines) {
  const match = /^([a-f0-9]{64})  (.+)$/.exec(line);
  assert.ok(match, `Invalid SHA256SUMS line: ${line}`);
  const [, expected, relative] = match;
  const file = path.join(root, relative.replaceAll('/', path.sep));
  assert.ok(fs.statSync(file).isFile(), `SHA256SUMS file missing: ${relative}`);
  const actual = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  assert.equal(actual, expected, `Hash mismatch: ${relative}`);
}

console.log(`release verification: PASS (${requiredFiles.length} required files, ${lines.length} hashes)`);
