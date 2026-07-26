import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const scripts = [
  path.join(root, 'app', 'Setup-Runtime.ps1'),
  path.join(root, 'app', 'FrameCapture.ps1')
];
const validScopes = new Set(['script', 'env', 'global', 'local', 'private', 'using']);

for (const filename of scripts) {
  const source = fs.readFileSync(filename, 'ascii');
  const dangerous = [...source.matchAll(/\$([A-Za-z_][A-Za-z0-9_]*):/g)]
    .map(match => match[1])
    .filter(name => !validScopes.has(name));
  assert.deepEqual(
    dangerous,
    [],
    `${path.basename(filename)} contains ambiguous PowerShell variable-colon interpolation: ${dangerous.join(', ')}`
  );
}

const setup = fs.readFileSync(scripts[0], 'ascii');
const gui = fs.readFileSync(scripts[1], 'ascii');
assert.match(setup, /Download attempt \$attempt\/\$\{Attempts\}: \$Uri/);
assert.match(gui, /Format-UiText 'progressLine'/);

console.log('powershell-parser-regression.test.mjs: PASS');
