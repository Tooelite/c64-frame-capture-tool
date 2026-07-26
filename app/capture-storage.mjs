import fs from 'node:fs';
import path from 'node:path';

export const WORK_DIRECTORY_NAME = '.c64-frame-capture-work';

export function createRunStorage(outputDirectory, runId) {
  const outputRoot = path.resolve(outputDirectory);
  const workRoot = path.join(outputRoot, WORK_DIRECTORY_NAME);
  const runDirectory = path.join(workRoot, runId);
  const frameDirectory = path.join(runDirectory, 'frames');
  const backupDirectory = path.join(runDirectory, 'backup');
  fs.mkdirSync(frameDirectory, { recursive: true });
  return { outputRoot, workRoot, runDirectory, frameDirectory, backupDirectory };
}

export function findFrameCollisions(outputDirectory, frameNames) {
  return frameNames.filter(name => fs.existsSync(path.join(outputDirectory, name)));
}

function moveIfExists(source, destination) {
  if (!fs.existsSync(source)) return false;
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.renameSync(source, destination);
  return true;
}

export function commitStagedCapture({
  storage,
  frameNames,
  metadataNames = ['capture.log', 'manifest.json', 'SHA256SUMS.txt'],
  removeOnSuccess = ['CAPTURE_INCOMPLETE.json']
}) {
  const { outputRoot, runDirectory, frameDirectory, backupDirectory, workRoot } = storage;
  const finalNames = [...frameNames, ...metadataNames];
  const backupNames = [...finalNames, ...removeOnSuccess];
  const installed = [];
  const backedUp = [];

  fs.mkdirSync(backupDirectory, { recursive: true });

  try {
    for (const name of backupNames) {
      const source = path.join(outputRoot, name);
      const destination = path.join(backupDirectory, name);
      if (moveIfExists(source, destination)) backedUp.push(name);
    }

    for (const name of frameNames) {
      const source = path.join(frameDirectory, name);
      const destination = path.join(outputRoot, name);
      if (!fs.existsSync(source)) throw new Error(`Staged frame is missing: ${name}`);
      fs.renameSync(source, destination);
      installed.push(name);
    }

    for (const name of metadataNames) {
      const source = path.join(runDirectory, name);
      const destination = path.join(outputRoot, name);
      if (!fs.existsSync(source)) throw new Error(`Staged metadata file is missing: ${name}`);
      fs.renameSync(source, destination);
      installed.push(name);
    }

    fs.rmSync(runDirectory, { recursive: true, force: true });
    try {
      if (fs.existsSync(workRoot) && fs.readdirSync(workRoot).length === 0) fs.rmdirSync(workRoot);
    } catch {}
  } catch (error) {
    for (const name of installed.reverse()) {
      try {
        const source = path.join(outputRoot, name);
        const destination = frameNames.includes(name)
          ? path.join(frameDirectory, name)
          : path.join(runDirectory, name);
        if (fs.existsSync(source)) {
          fs.mkdirSync(path.dirname(destination), { recursive: true });
          fs.renameSync(source, destination);
        }
      } catch {}
    }
    for (const name of backedUp.reverse()) {
      try {
        const source = path.join(backupDirectory, name);
        const destination = path.join(outputRoot, name);
        if (fs.existsSync(source)) fs.renameSync(source, destination);
      } catch {}
    }
    throw error;
  }
}

export function writeIncompleteMarker(outputDirectory, details) {
  const destination = path.join(outputDirectory, 'CAPTURE_INCOMPLETE.json');
  const temporary = `${destination}.tmp-${process.pid}`;
  fs.writeFileSync(temporary, `${JSON.stringify(details, null, 2)}\n`, 'utf8');
  fs.rmSync(destination, { force: true });
  fs.renameSync(temporary, destination);
  return destination;
}
