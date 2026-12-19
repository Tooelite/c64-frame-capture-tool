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

const CAPTURE_METADATA = ['capture.log', 'manifest.json', 'SHA256SUMS.txt'];
const FRAME_NAME = /^f[0-9]{5,7}\.png$/i;

export function planCaptureReplacement(outputRoot, overwrite, metadataNames = CAPTURE_METADATA) {
  const frameEntries = fs.readdirSync(outputRoot).filter(name => FRAME_NAME.test(name));
  const hasMetadata = metadataNames.some(name => fs.existsSync(path.join(outputRoot, name)));
  if (!frameEntries.length && !hasMetadata) return [];
  if (!overwrite) throw new Error('The output folder already contains capture files. Overwrite is disabled.');

  let previous;
  try {
    previous = JSON.parse(fs.readFileSync(path.join(outputRoot, 'manifest.json'), 'utf8'));
  } catch {
    throw new Error('Cannot identify the previous capture. Choose an empty output folder.');
  }
  if (previous?.status !== 'complete' || !Array.isArray(previous.frames) || !previous.frames.length ||
      previous.frames.some(frame => typeof frame?.filename !== 'string' || !FRAME_NAME.test(frame.filename))) {
    throw new Error('Cannot identify the previous capture. Choose an empty output folder.');
  }
  const owned = new Set(previous.frames.map(frame => frame.filename));
  if (frameEntries.some(name => !owned.has(name) || !fs.lstatSync(path.join(outputRoot, name)).isFile())) {
    throw new Error('The output folder contains frames not listed in the previous capture. Choose an empty output folder.');
  }
  return frameEntries;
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
  overwrite = false,
  metadataNames = CAPTURE_METADATA,
  removeOnSuccess = ['CAPTURE_INCOMPLETE.json']
}) {
  const { outputRoot, runDirectory, frameDirectory, backupDirectory, workRoot } = storage;
  const previousFrames = planCaptureReplacement(outputRoot, overwrite, metadataNames);
  const backupNames = [...previousFrames, ...metadataNames, ...removeOnSuccess];
  for (const name of [...metadataNames, ...removeOnSuccess]) {
    const stat = fs.lstatSync(path.join(outputRoot, name), { throwIfNoEntry: false });
    if (stat && !stat.isFile()) {
      throw new Error(`The output folder contains a non-file capture path: ${name}. Choose an empty output folder.`);
    }
  }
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

  // Cleanup happens after the commit; a cleanup error must not undo the new capture.
  try {
    fs.rmSync(runDirectory, { recursive: true, force: true });
    if (fs.existsSync(workRoot) && fs.readdirSync(workRoot).length === 0) fs.rmdirSync(workRoot);
  } catch {}
}

export function writeIncompleteMarker(outputDirectory, details) {
  const destination = path.join(outputDirectory, 'CAPTURE_INCOMPLETE.json');
  const temporary = `${destination}.tmp-${process.pid}`;
  fs.writeFileSync(temporary, `${JSON.stringify(details, null, 2)}\n`, 'utf8');
  fs.rmSync(destination, { force: true });
  fs.renameSync(temporary, destination);
  return destination;
}
