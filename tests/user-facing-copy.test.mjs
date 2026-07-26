import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const gui = fs.readFileSync(path.join(root, 'app', 'FrameCapture.ps1'), 'ascii');
const en = JSON.parse(fs.readFileSync(path.join(root, 'app', 'locales', 'en.json'), 'utf8'));
const de = JSON.parse(fs.readFileSync(path.join(root, 'app', 'locales', 'de.json'), 'utf8'));

for (const forbidden of [
  'The application remains open',
  'Die Anwendung bleibt geöffnet',
  'dauerhafte Fehlerdetails',
  'nur manuell geschlossen',
  'Fehlerdetails bleiben sichtbar'
]) {
  assert.equal(JSON.stringify(en).includes(forbidden), false, `meta copy in English locale: ${forbidden}`);
  assert.equal(JSON.stringify(de).includes(forbidden), false, `meta copy in German locale: ${forbidden}`);
}
assert.match(gui, /\$dialog\.Text = Get-UiText 'captureCompleteTitle'/);
assert.match(gui, /\$btnCompleteClose\.Text = Get-UiText 'close'/);
assert.match(gui, /\$dialog\.Text = Get-UiText 'captureFailureTitle'/);
assert.equal(en.captureFailedShort, 'Capture failed. See capture.log for details.');
assert.equal(de.captureFailedShort, 'Capture fehlgeschlagen. Details siehe capture.log.');
console.log('user-facing copy regression: PASS');
