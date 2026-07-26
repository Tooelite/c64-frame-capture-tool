import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ignoredDirectories = new Set(['.git', 'node_modules', 'runtime']);
const ignoredFiles = new Set(['SHA256SUMS.txt']);
const textExtensions = new Set(['.md', '.txt', '.json', '.mjs', '.js', '.ps1', '.cmd', '.yml', '.yaml', '.gitignore', '.gitattributes']);
const forbiddenFiles = [/^settings\.json$/i, /\.log$/i, /^READY\.txt$/i, /^runtime-check-last\.json$/i, /^CAPTURE_INCOMPLETE\.json$/i];
const patterns = [
  { name: 'Windows user profile path', regex: /[A-Za-z]:\\Users\\[^\\\r\n]+/i },
  { name: 'Unix home path', regex: /\/(?:home|Users)\/[^/\s]+/ },
  { name: 'sandbox path', regex: /sandbox:\/|\/mnt\/data\//i },
  { name: 'email address', regex: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i }
];

function walk(directory) {
  const files = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory() && ignoredDirectories.has(entry.name)) continue;
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...walk(full));
    else files.push(full);
  }
  return files;
}

function pngChunkTypes(buffer) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (!buffer.subarray(0, 8).equals(signature)) return [];
  const types = [];
  let offset = 8;
  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    types.push(type);
    offset += length + 12;
  }
  return types;
}

const violations = [];
for (const file of walk(root)) {
  const relative = path.relative(root, file).replaceAll(path.sep, '/');
  const base = path.basename(file);
  if (forbiddenFiles.some(pattern => pattern.test(base))) {
    violations.push(`${relative}: generated/private artifact must not be released`);
    continue;
  }
  if (ignoredFiles.has(base)) continue;
  if (path.extname(file).toLowerCase() === '.png') {
    const metadataChunks = pngChunkTypes(fs.readFileSync(file)).filter(type => ['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME'].includes(type));
    if (metadataChunks.length) violations.push(`${relative}: PNG metadata chunks ${metadataChunks.join(', ')}`);
    continue;
  }
  const extension = path.extname(file).toLowerCase();
  if (!textExtensions.has(extension) && !['.gitignore', '.gitattributes'].includes(base)) continue;
  const text = fs.readFileSync(file, 'utf8');
  for (const { name, regex } of patterns) {
    if (regex.test(text)) violations.push(`${relative}: ${name}`);
  }
}

assert.deepEqual(violations, [], `Privacy scan failed:\n${violations.join('\n')}`);
console.log('privacy scan: PASS');
