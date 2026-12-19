# Design

## Components

### Runtime setup

`Setup Runtime.cmd` starts `app/Setup-Runtime.ps1` manually. It downloads and verifies Node.js 24.18.0, installs the two exact npm packages, imports `LibretroHost`, initializes the VICE WASM core and writes local readiness state only after success.

### GUI

`C64 Frame Capture.cmd` starts only `app/FrameCapture.ps1`. The GUI performs a silent local validation of the readiness record, exact package versions and last successful core preflight. It does not start setup automatically.

### Capture worker

`app/capture-worker.mjs` owns emulation, PNG creation, manifest, hashes and diagnostics. The GUI retains no worker process handle. Progress, heartbeat and terminal state use a JSON status file; cancellation uses a signal file. The worker honors signals from startup until the commit begins; the GUI displays the worker terminal result, not the click itself.

A status sequence is acknowledged only after successful UI processing. Transient status-file access and JSON parse errors are retried. Missing heartbeat beyond the configured watchdog threshold becomes a visible terminal error and triggers cancellation.

## Localization and theme

- English is the default fallback resource.
- German uses the same resource key set.
- `settings.json` stores only local application preferences and is ignored by Git.
- `app/ui-theme.ps1` centralizes colors, sizing and spacing.
- DPI scaling, scrolling and minimization are supported.
- Theme and localization must not alter capture fields or semantics.

## Capture semantics

```text
stepFrames(BASIC wait frames)
SYS<address> + RETURN
stepFrames(start frame + post-SYS offset)

for frame = start frame through end frame:
    stepFrames(1)
    screenshot -> fNNNNN.png
```

## Transactional output

A run writes frames and metadata beneath `.c64-frame-capture-work/<run-id>/`. Before final installation, the worker validates the exact frame count, contiguous numbering, dimensions and hashes. The previous capture is identified by its completed manifest. Its PNGs, including surplus frames after a shorter capture, are backed up along with metadata. Without overwrite or when unidentified capture files are present, use a different output folder. On commit failure they are restored and staged new data is retained. Failed and cancelled runs never place partial PNGs in the final output directory.

## Privacy

- Persisted manifests use the PRG filename and hash, not the source path.
- The output directory is represented relatively.
- Incomplete-run diagnostic paths are relative to the selected output folder.
- Runtime, logs, settings, frames and work directories are ignored by Git.
- Release scanning rejects personal paths, email addresses and embedded PNG metadata.

## Technical constraints

- Windows PowerShell 5.1-compatible scripts.
- PowerShell and CMD files use ASCII/CRLF.
- No system-wide installation.
- No bundled third-party runtime binaries.
- No hidden capture offsets.
