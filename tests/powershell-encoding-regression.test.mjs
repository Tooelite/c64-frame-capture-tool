import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const scripts = [
  path.join(root, 'app', 'Setup-Runtime.ps1'),
  path.join(root, 'app', 'FrameCapture.ps1')
];

function checkStructure(text, filename) {
  const stack = [];
  let quote = null;
  let lineComment = false;
  let blockComment = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1] ?? '';

    if (lineComment) {
      if (ch === '\n') lineComment = false;
      continue;
    }
    if (blockComment) {
      if (ch === '#' && next === '>') {
        blockComment = false;
        i += 1;
      }
      continue;
    }
    if (quote === "'") {
      if (ch === "'" && next === "'") {
        i += 1;
      } else if (ch === "'") {
        quote = null;
      }
      continue;
    }
    if (quote === '"') {
      if (ch === '`') {
        i += 1;
      } else if (ch === '"') {
        quote = null;
      }
      continue;
    }

    if (ch === '<' && next === '#') {
      blockComment = true;
      i += 1;
    } else if (ch === '#') {
      lineComment = true;
    } else if (ch === "'" || ch === '"') {
      quote = ch;
    } else if ('({['.includes(ch)) {
      stack.push(ch);
    } else if (')}]'.includes(ch)) {
      const expected = { ')': '(', '}': '{', ']': '[' }[ch];
      assert.equal(stack.pop(), expected, `${filename}: unbalanced ${ch} at offset ${i}`);
    }
  }

  assert.equal(quote, null, `${filename}: unterminated quote`);
  assert.equal(blockComment, false, `${filename}: unterminated block comment`);
  assert.deepEqual(stack, [], `${filename}: unclosed delimiters ${stack.join('')}`);
}

for (const filename of scripts) {
  const bytes = fs.readFileSync(filename);
  const nonAscii = [...bytes].filter((byte) => byte > 0x7f);
  assert.equal(nonAscii.length, 0, `${filename}: contains non-ASCII bytes`);
  checkStructure(bytes.toString('ascii'), filename);
}

console.log('powershell-encoding-regression.test.mjs: PASS');
