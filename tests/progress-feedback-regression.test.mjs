import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const gui = fs.readFileSync(path.join(root, 'app', 'FrameCapture.ps1'), 'ascii');
const worker = fs.readFileSync(path.join(root, 'app', 'capture-worker.mjs'), 'utf8');
const en = JSON.parse(fs.readFileSync(path.join(root, 'app', 'locales', 'en.json'), 'utf8'));
const de = JSON.parse(fs.readFileSync(path.join(root, 'app', 'locales', 'de.json'), 'utf8'));

assert.match(gui, /function Update-CaptureProgress/);
assert.match(gui, /Frames\/s/);
assert.match(gui, /Format-UiText 'remaining'/);
assert.match(gui, /Format-UiText 'progressDetails'/);
assert.match(gui, /\$lblProgressDetails/);
assert.match(gui, /function Show-CaptureComplete/);
assert.match(gui, /\$btnCompleteClose\.Text = Get-UiText 'close'/);
assert.match(gui, /\[void\]\$dialog\.ShowDialog\(\$form\)/);
assert.match(gui, /Set-CaptureUiRunning \$true/);
assert.match(gui, /Set-CaptureUiRunning \$false/);
assert.match(gui, /\$form\.ControlBox = \$true/);
assert.match(gui, /\$form\.MinimizeBox = \$true/);
assert.doesNotMatch(gui, /Show-CaptureComplete[\s\S]{0,500}\$form\.Close\(\)/);
assert.match(worker, /Progress \$\{captureIndex\}\/\$\{plan\.requestedCount\}/);
for (const locale of [en, de]) {
  for (const key of ['remaining', 'elapsed', 'progressLine', 'progressDetails', 'captureCompleteTitle']) {
    assert.equal(typeof locale[key], 'string', `missing locale key ${key}`);
  }
}
console.log('progress feedback regression: PASS');
