import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const gui = fs.readFileSync(path.join(root, 'app', 'FrameCapture.ps1'), 'ascii');

assert.match(gui, /\[System\.Windows\.Forms\.Application\]::Run\(\$form\)/);
assert.match(gui, /\[Environment\]::ExitCode = 0/);
assert.match(gui, /FATAL GUI START ERROR/);
assert.doesNotMatch(gui, /\[void\]\$form\.ShowDialog\(\)/);
assert.doesNotMatch(gui, /& \$NodeExe \$RuntimeCheck/);
assert.match(gui, /node_modules\\romdevtools\\src\\host\\index\.js/);
assert.match(gui, /node_modules\\romdev-core-vice\\wasm\\vice_x64_libretro\.wasm/);

console.log('gui startup exit-code regression: PASS');
