import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const specDir = path.join(root, 'specs', '001-c64-frame-capture-portable');

for (const relative of [
  '.lean-spec/config.json',
  'AGENTS.md',
  'specs/001-c64-frame-capture-portable/README.md',
  'specs/001-c64-frame-capture-portable/DESIGN.md',
  'specs/001-c64-frame-capture-portable/TESTING.md'
]) {
  assert.ok(fs.statSync(path.join(root, relative)).isFile(), `Fehlt: ${relative}`);
}

assert.equal(fs.existsSync(path.join(root, 'LEAN_SPEC.md')), false, 'Ad-hoc LEAN_SPEC.md darf nicht existieren');
assert.equal(fs.existsSync(path.join(root, 'LeanSpecs')), false, 'Wrapper-Ordner LeanSpecs darf nicht existieren');

const config = JSON.parse(fs.readFileSync(path.join(root, '.lean-spec', 'config.json'), 'utf8'));
assert.equal(config.specsDir, 'specs');
assert.equal(config.structure.defaultFile, 'README.md');

const spec = fs.readFileSync(path.join(specDir, 'README.md'), 'utf8');
assert.match(spec, /^---\n[\s\S]*?\n---\n/);
for (const field of ['status:', 'created:', 'created_at:', 'updated_at:']) {
  assert.match(spec, new RegExp(`^${field}`, 'm'), `Frontmatterfeld fehlt: ${field}`);
}
for (const section of ['## Problem', '## Solution', '## Success Criteria']) {
  assert.ok(spec.includes(section), `Kernabschnitt fehlt: ${section}`);
}

console.log('LeanSpec layout: PASS');
