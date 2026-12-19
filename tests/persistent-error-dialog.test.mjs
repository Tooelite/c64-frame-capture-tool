import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const gui = fs.readFileSync(path.join(root, 'app', 'FrameCapture.ps1'), 'utf8').replace(/^\uFEFF/, '');
const worker = fs.readFileSync(path.join(root, 'app', 'capture-worker.mjs'), 'utf8');
const launcher = fs.readFileSync(path.join(root, 'C64 Frame Capture.cmd'), 'utf8');

assert.match(gui, /function Show-CaptureFailure\(\[int\]\$ExitCode\)/);
assert.match(gui, /\$dialog\.Text = Get-UiText 'captureFailureTitle'/);
assert.match(gui, /\[void\]\$dialog\.ShowDialog\(\$form\)/,
  'Fehlerdetails müssen modal bleiben, bis der Benutzer das Fenster schließt.');
const dialogStart = gui.indexOf('function Show-CaptureFailure');
const dialogEnd = gui.indexOf('function Stop-CaptureMonitor', dialogStart);
const dialogCode = gui.slice(dialogStart, dialogEnd);
assert.doesNotMatch(dialogCode, /System\.Windows\.Forms\.Timer|Start-Sleep|\.Close\(\)/,
  'Das Fehlerdialogfenster darf keinen automatischen Schließmechanismus besitzen.');
assert.match(gui, /--- capture\.log ---/);
assert.match(gui, /--- manifest\.json ---/);
assert.match(gui, /--- CAPTURE_INCOMPLETE\.json ---/);
assert.match(gui, /--- STDERR ---/);
assert.match(gui, /\$btnOpenLog\.Text = Get-UiText 'openLastLog'/);
assert.match(gui, /\$lblPersistentError\.Text = Get-UiText 'captureFailedShort'/);
assert.match(gui, /Show-CaptureFailure \$exitCode/);
assert.doesNotMatch(gui, /\$activeProcess\.WaitForExit\(\)|\$activeProcess\.HasExited|\$activeProcess\.ExitCode/,
  'Der Fehlerdialog darf nicht von unsicheren Windows-Prozessproperty-Abfragen abhängen.');
assert.match(gui, /\$script:CaptureTerminalType = 'error'/);

const pathsAssigned = gui.indexOf("$script:LastCaptureLogPath = Join-Path $resolvedOutput 'capture.log'");
const processStart = gui.indexOf('if (-not $process.Start())');
assert.ok(pathsAssigned >= 0 && processStart > pathsAssigned,
  'Persistente Diagnosedateipfade müssen vor dem Workerstart feststehen.');
assert.doesNotMatch(
  gui.slice(pathsAssigned, processStart),
  /\$script:LastCaptureLogPath\s*=\s*\$null/,
  'Der capture.log-Pfad darf vor dem Workerstart nicht wieder gelöscht werden.'
);

const logCreate = worker.indexOf("fs.writeFileSync(logPath, '', 'utf8')");
const collisionCheck = worker.indexOf('planCaptureReplacement(storage.outputRoot, config.overwrite)');
assert.ok(logCreate >= 0 && collisionCheck > logCreate,
  'A staged capture.log must exist before early worker failures.');
assert.match(worker, /logPath = path\.join\(storage\.runDirectory, 'capture\.log'\)/);
assert.doesNotMatch(worker, /fs\.writeFileSync\(path\.join\(config\.outputDirectory, 'capture\.log'\)/,
  'Early failures must not truncate the final capture.log.');

assert.match(launcher, /app-startup\.log/);
assert.match(launcher, /if not "%EXITCODE%"=="0"/);
assert.match(launcher, /pause/,
  'Ein fataler Startfehler muss im Konsolenfenster sichtbar bleiben.');

console.log('Persistent capture error dialog regression: PASS');
