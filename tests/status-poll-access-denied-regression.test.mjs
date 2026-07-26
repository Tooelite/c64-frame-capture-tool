import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const gui = fs.readFileSync(path.join(root, 'app', 'FrameCapture.ps1'), 'ascii');
const start = gui.indexOf('function Poll-CaptureStatus');
const end = gui.indexOf('function Remove-CaptureStatus', start);
assert.ok(start >= 0 && end > start, 'Poll-CaptureStatus function missing');
const poll = gui.slice(start, end);

const tryIndex = poll.indexOf('try {');
const existsIndex = poll.indexOf('[IO.File]::Exists($path)');
const readIndex = poll.indexOf('[IO.File]::ReadAllText');
assert.ok(tryIndex >= 0, 'Polling must use a tolerant try block');
assert.ok(existsIndex > tryIndex, 'File existence check must be inside the try block');
assert.ok(readIndex > existsIndex, 'Read must follow the protected existence check');
assert.doesNotMatch(poll.slice(0, tryIndex), /Test-Path|ReadAllText/,
  'No filesystem access may occur before the polling try block');
assert.match(poll, /catch \{[\s\S]*Transiente Dateizugriffs-/);

for (const functionName of ['Remove-CaptureStatus', 'Remove-CaptureConfig', 'Remove-CaptureCancel']) {
  const functionStart = gui.indexOf(`function ${functionName}`);
  const nextFunction = gui.indexOf('function ', functionStart + 9);
  const code = gui.slice(functionStart, nextFunction > functionStart ? nextFunction : gui.length);
  assert.doesNotMatch(code, /Test-Path|Remove-Item/, `${functionName} must not use unguarded provider access`);
  assert.match(code, /\[IO\.File\]::Exists/);
  assert.match(code, /\[IO\.File\]::Delete/);
}

console.log('status poll access-denied regression: PASS');
