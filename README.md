<div align="center">
  <img src="assets/app-icon.png" width="128" height="128" alt="C64 Frame Capture Tool icon">
  <h1>C64 Frame Capture Tool</h1>
  <p><strong>Deterministic PNG frame capture from Commodore 64 PRG files on Windows.</strong></p>
  <p>
    <a href="#quick-start"><img src="assets/badges/platform-windows.svg" alt="Platform: Windows"></a>
    <a href="#capture-parameters"><img src="assets/badges/input-c64-prg.svg" alt="Input: C64 PRG"></a>
    <a href="#output"><img src="assets/badges/export-png-frames.svg" alt="Export: PNG frames"></a>
    <a href="#runtime-model"><img src="assets/badges/runtime-portable.svg" alt="Runtime: Portable"></a>
  </p>
  <p>English / Deutsch · VICE x64 Libretro WASM</p>
</div>

---

C64 Frame Capture Tool loads a PRG file into a locally installed VICE x64 Libretro WASM core, enters a configurable `SYS` address and exports an exact frame range as numbered PNG files.

## Features

- Select a PRG file and output directory
- Configurable `SYS` entry address
- First and last output frame
- BASIC wait frames and post-SYS offset
- English and German user interface
- Live progress, elapsed time, estimated remaining time and cancellation
- Transactional output handling: incomplete runs never replace validated results
- SHA-256 manifest for the generated frame sequence
- No system-wide installation and no bundled third-party runtime binaries

## Quick start

### From a release archive

1. Extract the archive to a writable folder.
2. Run `Setup Runtime.cmd` once.
3. Run `C64 Frame Capture.cmd`.

### From Git

```powershell
git clone https://github.com/Tooelite/c64-frame-capture-tool.git
cd c64-frame-capture-tool
.\Setup Runtime.cmd
.\C64 Frame Capture.cmd
```

The setup installs the required runtime locally inside the project folder:

- Node.js `24.18.0`
- `romdevtools@0.87.1`
- `romdev-core-vice@0.10.0`

## Capture parameters

| Field | Purpose |
|---|---|
| PRG file | Program loaded into the C64 emulator |
| Output directory | Destination for frames and metadata |
| SYS entry | Decimal or hexadecimal machine-code entry address |
| Start frame | First numbered output frame |
| End frame | Last numbered output frame |
| BASIC wait frames | Frames advanced before entering `SYS` |
| Post-SYS offset | Additional frames advanced before capture starts |
| Overwrite | Replaces the previous capture identified by its manifest |

## Frame timing

```text
stepFrames(BASIC wait frames)
SYS<address> + RETURN
stepFrames(start frame + post-SYS offset)

for each requested output frame:
    stepFrames(1)
    screenshot()
```

The application shows the resulting first and last emulator-frame mapping before capture starts.

## Output

A successful run creates:

```text
f00001.png
f00002.png
...
manifest.json
SHA256SUMS.txt
capture.log
```

Frames and metadata are written to a run-specific staging directory first. Existing output is replaced only after the requested sequence and hashes have passed validation. If an existing frame set cannot be identified, choose an empty output folder. Cancelled or failed runs leave previous final files intact and keep their staged output under `.c64-frame-capture-work/`.

## Runtime model

The repository does not contain Node.js, VICE or npm package binaries. `Setup Runtime.cmd` downloads and validates the pinned versions into the local `runtime/` and `node_modules/` directories. These directories are excluded from Git.

Normal application startup does not run the setup again. The GUI performs only a silent readiness check and offers the separate setup action when required.

## Development and verification

Requirements for repository checks:

- Node.js 24 or newer
- PowerShell-compatible source files retained with the configured line endings

```powershell
npm test
npm run verify-release
node scripts/privacy-scan.mjs
```

The privacy scan rejects personal user-profile paths, build-workspace paths, email addresses, generated runtime state and metadata-bearing PNG files.

## Project structure

```text
app/        Windows GUI, runtime setup and capture worker
assets/     Application icon
scripts/    Release and privacy verification
tests/      Regression and integration tests
docs/       Capture method and verification notes
specs/      LeanSpec project specification
```

Project guidance is defined in [`AGENTS.md`](AGENTS.md). The main specification is under [`specs/001-c64-frame-capture-portable/`](specs/001-c64-frame-capture-portable/README.md).

## Current validation status

Automated source, worker, storage, release and privacy checks are included. The repository does not claim a Windows end-to-end pass unless the Windows verification steps documented in [`docs/BUILD_REPORT.md`](docs/BUILD_REPORT.md) have actually been executed.

## License

No license has been selected for this repository yet. Add a `LICENSE` file before granting reuse or redistribution rights.
