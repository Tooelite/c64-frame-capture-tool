import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const releaseRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'c64-capture-worker-test-'));
const appRoot = path.join(tempRoot, 'app-root');
const appDir = path.join(appRoot, 'app');
const outputDir = path.join(tempRoot, 'output');
const prgPath = path.join(tempRoot, 'demo.prg');
const configPath = path.join(tempRoot, 'config.json');
const statusPath = path.join(tempRoot, 'capture-status.json');
const cancelPath = path.join(tempRoot, 'capture-cancel.signal');

try {
  fs.mkdirSync(appDir, { recursive: true });
  for (const filename of ['capture-lib.mjs', 'capture-engine.mjs', 'capture-storage.mjs', 'capture-worker.mjs']) {
    fs.copyFileSync(path.join(releaseRoot, 'app', filename), path.join(appDir, filename));
  }

  const hostPackage = path.join(appRoot, 'node_modules', 'romdevtools');
  fs.mkdirSync(path.join(hostPackage, 'src', 'host'), { recursive: true });
  fs.writeFileSync(path.join(hostPackage, 'package.json'), JSON.stringify({
    name: 'romdevtools', version: '0.87.1', type: 'module'
  }));
  fs.writeFileSync(path.join(hostPackage, 'src', 'host', 'index.js'), `
    import fs from 'node:fs';
    const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    export class LibretroHost {
      constructor() { this.steps = 0; this.frames = 0; }
      async loadCore() {}
      async loadMedia() {}
      stepFrames(count) { this.steps += count; }
      typeC64Text(text) { this.command = text; }
      screenshot() {
        this.frames += 1;
        if (this.frames === Number(process.env.C64_TEST_CANCEL_FRAME)) {
          fs.writeFileSync(process.env.C64_TEST_CANCEL_PATH, 'cancel');
        }
        return { pngBase64: PNG };
      }
      getStatus() { return { steps: this.steps, command: this.command }; }
      unloadMedia() {}
    }
  `);

  const corePackage = path.join(appRoot, 'node_modules', 'romdev-core-vice');
  fs.mkdirSync(corePackage, { recursive: true });
  fs.writeFileSync(path.join(corePackage, 'package.json'), JSON.stringify({
    name: 'romdev-core-vice', version: '0.10.0', type: 'module'
  }));
  fs.writeFileSync(path.join(corePackage, 'index.js'), `
    export const core = { jsPath: 'stub-core.js', wasmPath: 'stub-core.wasm' };
  `);

  fs.writeFileSync(prgPath, Buffer.from([0x01, 0x08, 0x00, 0x00]));
  const config = {
    prgPath,
    outputDirectory: outputDir,
    sysAddress: '$C000',
    startFrame: 1,
    endFrame: 3,
    basicWaitFrames: 250,
    postSysOffsetFrames: 10,
    overwrite: false,
    statusPath,
    cancelPath
  };
  fs.writeFileSync(configPath, JSON.stringify(config));

  const result = spawnSync(process.execPath, [path.join(appDir, 'capture-worker.mjs'), configPath], {
    cwd: appRoot,
    encoding: 'utf8'
  });

  assert.equal(result.status, 0, `worker failed:\nSTDOUT:\n${result.stdout}\nSTDERR:\n${result.stderr}`);
  assert.ok(fs.existsSync(path.join(outputDir, 'f00001.png')));
  assert.ok(fs.existsSync(path.join(outputDir, 'f00002.png')));
  assert.ok(fs.existsSync(path.join(outputDir, 'f00003.png')));
  assert.ok(!fs.existsSync(path.join(outputDir, 'CAPTURE_INCOMPLETE.json')));
  const status = JSON.parse(fs.readFileSync(statusPath, 'utf8'));
  assert.equal(status.type, 'complete');
  assert.equal(status.frames, 3);
  assert.ok(!fs.existsSync(cancelPath));

  const manifest = JSON.parse(fs.readFileSync(path.join(outputDir, 'manifest.json'), 'utf8'));
  assert.equal(manifest.status, 'complete');
  assert.equal(manifest.capture.initialAdvanceAfterSys, 11);
  assert.equal(manifest.capture.firstCapturedFrameAfterSys, 12);
  assert.equal(manifest.capture.lastCapturedFrameAfterSys, 14);
  assert.deepEqual(manifest.frames.map(record => record.filename), [
    'f00001.png', 'f00002.png', 'f00003.png'
  ]);
  assert.equal(fs.readFileSync(path.join(outputDir, 'SHA256SUMS.txt'), 'utf8').trim().split('\n').length, 3);

  const finalNames = ['f00001.png', 'f00002.png', 'f00003.png', 'manifest.json', 'SHA256SUMS.txt', 'capture.log'];
  const finalFiles = new Map(finalNames.map(name => [name, fs.readFileSync(path.join(outputDir, name))]));
  for (const timing of ['before-start', 'final-frame']) {
    fs.writeFileSync(configPath, JSON.stringify({ ...config, endFrame: 1, overwrite: true }));
    if (timing === 'before-start') fs.writeFileSync(cancelPath, 'cancel');
    const cancelled = spawnSync(process.execPath, [path.join(appDir, 'capture-worker.mjs'), configPath], {
      cwd: appRoot,
      encoding: 'utf8',
      env: {
        ...process.env,
        C64_TEST_CANCEL_FRAME: timing === 'final-frame' ? '1' : '',
        C64_TEST_CANCEL_PATH: cancelPath
      }
    });
    assert.equal(cancelled.status, 2, `cancellation failed (${timing}): ${cancelled.stderr}`);
    const cancelStatus = JSON.parse(fs.readFileSync(statusPath, 'utf8'));
    assert.equal(cancelStatus.type, 'cancelled');
    assert.equal(cancelStatus.frames, timing === 'before-start' ? 0 : 1);
    assert.ok(!fs.existsSync(cancelPath));
    for (const [name, expected] of finalFiles) {
      assert.deepEqual(fs.readFileSync(path.join(outputDir, name)), expected, `changed ${name} after ${timing}`);
    }
  }

  console.log('capture-worker integration test: PASS');
} finally {
  fs.rmSync(tempRoot, { recursive: true, force: true });
}
