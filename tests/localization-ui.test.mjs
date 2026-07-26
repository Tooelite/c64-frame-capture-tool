import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const gui = fs.readFileSync(path.join(root, 'app', 'FrameCapture.ps1'), 'ascii');
const en = JSON.parse(fs.readFileSync(path.join(root, 'app', 'locales', 'en.json'), 'utf8'));
const de = JSON.parse(fs.readFileSync(path.join(root, 'app', 'locales', 'de.json'), 'utf8'));

assert.match(gui, /\$script:Language = 'en'/, 'English must be the default language');
assert.match(gui, /\$cmbLanguage\.Items\.Add\('English'\)/);
assert.match(gui, /\$cmbLanguage\.Items\.Add\('Deutsch'\)/);
assert.match(gui, /Save-UserSettings/);
assert.match(gui, /settings\.json/);
assert.match(gui, /\$script:FallbackStrings/);
assert.match(gui, /Read-LocaleResource 'en'/);
assert.match(gui, /foreach \(\$resource in @\(\$script:Strings, \$script:FallbackStrings\)\)/);

for (const control of [
  '$txtPrg', '$txtOutput', '$txtSys', '$numStart', '$numEnd',
  '$numBasic', '$numPostSysOffset', '$chkOverwrite', '$btnSetup',
  '$btnStart', '$btnCancel', '$progress', '$txtLog'
]) {
  assert.ok(gui.includes(control), `required UI control missing: ${control}`);
}
assert.doesNotMatch(gui, /Frames to Capture/);
assert.doesNotMatch(gui, /\bFPS\s*:/);

const referencedKeys = new Set();
for (const match of gui.matchAll(/(?:Get-UiText|Format-UiText)\s+'([^']+)'/g)) referencedKeys.add(match[1]);
for (const key of referencedKeys) {
  assert.equal(typeof en[key], 'string', `English locale key missing: ${key}`);
  assert.equal(typeof de[key], 'string', `German locale key missing: ${key}`);
}
assert.deepEqual(Object.keys(en).sort(), Object.keys(de).sort(), 'Locale key sets differ');

for (const relative of ['assets/app-icon.ico', 'assets/app-icon.png']) {
  const file = path.join(root, relative);
  assert.ok(fs.statSync(file).size > 100, `icon asset missing or empty: ${relative}`);
}
assert.match(gui, /\$form\.Icon/);
assert.match(gui, /\$picture\.Image/);
assert.match(gui, /ui-theme\.ps1/);
assert.match(gui, /Get-ThemeColor/);

console.log('localization and UI contract: PASS');
