import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  commitStagedCapture,
  createRunStorage,
  planCaptureReplacement
} from '../app/capture-storage.mjs';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'c64-capture-storage-'));
try {
  const output = path.join(root, 'output');
  fs.mkdirSync(output, { recursive: true });
  fs.writeFileSync(path.join(output, 'f00001.png'), 'old-frame');
  fs.writeFileSync(path.join(output, 'capture.log'), 'old-log');
  fs.writeFileSync(path.join(output, 'manifest.json'), JSON.stringify({
    status: 'complete', frames: [{ filename: 'f00001.png' }]
  }));
  assert.throws(() => planCaptureReplacement(output, false), /Overwrite is disabled/);

  const storage = createRunStorage(output, 'success-run');
  fs.writeFileSync(path.join(storage.frameDirectory, 'f00001.png'), 'new-frame-1');
  fs.writeFileSync(path.join(storage.frameDirectory, 'f00002.png'), 'new-frame-2');
  fs.writeFileSync(path.join(storage.runDirectory, 'capture.log'), 'new-log');
  fs.writeFileSync(path.join(storage.runDirectory, 'manifest.json'), JSON.stringify({
    status: 'complete', frames: ['f00001.png', 'f00002.png'].map(filename => ({ filename }))
  }));
  fs.writeFileSync(path.join(storage.runDirectory, 'SHA256SUMS.txt'), 'hash');
  commitStagedCapture({ storage, frameNames: ['f00001.png', 'f00002.png'], overwrite: true });
  assert.equal(fs.readFileSync(path.join(output, 'f00001.png'), 'utf8'), 'new-frame-1');
  assert.equal(fs.readFileSync(path.join(output, 'f00002.png'), 'utf8'), 'new-frame-2');
  assert.equal(fs.readFileSync(path.join(output, 'capture.log'), 'utf8'), 'new-log');

  const rollback = createRunStorage(output, 'rollback-run');
  fs.writeFileSync(path.join(rollback.frameDirectory, 'f00001.png'), 'bad-new-frame');
  fs.writeFileSync(path.join(rollback.runDirectory, 'capture.log'), 'bad-log');
  fs.writeFileSync(path.join(rollback.runDirectory, 'manifest.json'), '{}');
  // SHA256SUMS is deliberately missing to force rollback after frame installation.
  assert.throws(() => commitStagedCapture({
    storage: rollback,
    frameNames: ['f00001.png'],
    overwrite: true
  }), /Staged metadata file is missing/);
  assert.equal(fs.readFileSync(path.join(output, 'f00001.png'), 'utf8'), 'new-frame-1');
  assert.equal(fs.readFileSync(path.join(output, 'capture.log'), 'utf8'), 'new-log');
  assert.equal(fs.readFileSync(path.join(output, 'f00002.png'), 'utf8'), 'new-frame-2');
  assert.equal(fs.readFileSync(path.join(rollback.frameDirectory, 'f00001.png'), 'utf8'), 'bad-new-frame');
  assert.equal(fs.readFileSync(path.join(rollback.runDirectory, 'capture.log'), 'utf8'), 'bad-log');

  // A shorter successful overwrite removes only the preceding capture's stale frames.
  const unowned = path.join(output, 'f00042.png');
  fs.writeFileSync(unowned, 'unowned');
  fs.writeFileSync(path.join(rollback.runDirectory, 'SHA256SUMS.txt'), 'hash');
  fs.writeFileSync(path.join(rollback.runDirectory, 'manifest.json'), JSON.stringify({
    status: 'complete', frames: [{ filename: 'f00001.png' }]
  }));
  assert.throws(() => commitStagedCapture({
    storage: rollback, frameNames: ['f00001.png'], overwrite: true
  }), /not listed in the previous capture/);
  assert.equal(fs.readFileSync(unowned, 'utf8'), 'unowned');
  assert.equal(fs.readFileSync(path.join(output, 'capture.log'), 'utf8'), 'new-log');
  fs.unlinkSync(unowned);
  fs.writeFileSync(path.join(output, 'unrelated.txt'), 'keep');
  commitStagedCapture({ storage: rollback, frameNames: ['f00001.png'], overwrite: true });
  assert.equal(fs.existsSync(path.join(output, 'f00002.png')), false);
  assert.equal(fs.readFileSync(path.join(output, 'f00001.png'), 'utf8'), 'bad-new-frame');
  assert.equal(fs.readFileSync(path.join(output, 'unrelated.txt'), 'utf8'), 'keep');

  console.log('capture storage transaction test: PASS');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
