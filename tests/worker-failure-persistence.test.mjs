import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const releaseRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'c64-capture-worker-failure-test-'));
const appRoot = path.join(tempRoot, 'app-root');
const appDir = path.join(appRoot, 'app');
const outputDir = path.join(tempRoot, 'output');
const prgPath = path.join(tempRoot, 'demo.prg');
const configPath = path.join(tempRoot, 'config.json');

try {
  fs.mkdirSync(appDir, { recursive: true });
  for (const filename of ['capture-lib.mjs', 'capture-engine.mjs', 'capture-storage.mjs', 'capture-worker.mjs']) {
    fs.copyFileSync(path.join(releaseRoot, 'app', filename), path.join(appDir, filename));
  }

  // Absichtlich keine Emulatorpakete: Der Worker muss fehlschlagen, aber alle
  // Diagnoseartefakte dauerhaft hinterlassen.
  fs.writeFileSync(prgPath, Buffer.from([0x01, 0x08, 0x00, 0x00]));
  fs.writeFileSync(configPath, JSON.stringify({
    prgPath,
    outputDirectory: outputDir,
    sysAddress: '$C000',
    startFrame: 1,
    endFrame: 1,
    basicWaitFrames: 250,
    postSysOffsetFrames: 10,
    overwrite: false
  }));

  const result = spawnSync(process.execPath, [path.join(appDir, 'capture-worker.mjs'), configPath], {
    cwd: appRoot,
    encoding: 'utf8'
  });

  assert.equal(result.status, 1, `expected worker failure:\nSTDOUT:\n${result.stdout}\nSTDERR:\n${result.stderr}`);
  const records = result.stdout.trim().split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
  const error = records.find(record => record.type === 'error');
  assert.ok(error?.message, 'Worker muss eine strukturierte, persistierbare Fehlermeldung ausgeben.');

  const incompletePath = path.join(outputDir, 'CAPTURE_INCOMPLETE.json');
  assert.ok(fs.existsSync(incompletePath), 'CAPTURE_INCOMPLETE.json fehlt nach Workerfehler.');
  const incomplete = JSON.parse(fs.readFileSync(incompletePath, 'utf8'));
  const logPath = path.resolve(outputDir, incomplete.logPath);
  const manifestPath = path.resolve(outputDir, incomplete.manifestPath);
  assert.ok(fs.existsSync(logPath), 'staged capture.log fehlt nach frühem Workerfehler.');
  assert.match(fs.readFileSync(logPath, 'utf8'), /ERROR/);
  assert.ok(fs.existsSync(manifestPath), 'staged manifest.json fehlt nach Workerfehler.');

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.status, 'failed');
  assert.equal(incomplete.status, 'failed');
  assert.match(manifest.error, /romdevtools|Cannot find module|ERR_MODULE_NOT_FOUND/i);
  assert.equal(fs.existsSync(path.join(outputDir, 'capture.log')), false, 'failed run must not replace final capture.log');

  console.log('capture-worker failure persistence test: PASS');
} finally {
  fs.rmSync(tempRoot, { recursive: true, force: true });
}
