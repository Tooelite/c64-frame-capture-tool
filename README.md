<div align="center">
  <img src="assets/app-icon.png" width="128" height="128" alt="C64 Frame Capture Tool icon">
  <h1>C64 Frame Capture Tool</h1>
  <p><strong>Deterministic PNG frame capture from Commodore 64 PRG files on Windows.</strong></p>
  <p>
    <a href="#quick-start"><img src="assets/badges/platform-windows.svg" alt="Platform: Windows"></a>
    <a href="#capture-parameters"><img src="assets/badges/input-c64-prg.svg" alt="Input: C64 PRG"></a>
    <a href="#output"><img src="assets/badges/export-png-frames.svg" alt="Export: PNG frames"></a>
    <a href="#runtime-model"><img src="assets/badges/runtime-portable.svg" alt="Runtime: Portable"></a>
    <a href="#license"><img src="assets/badges/license-mit.svg" alt="License: MIT"></a>
  </p>
  <p>English / Deutsch · VICE x64 Libretro WASM</p>
</div>

---

C64 Frame Capture Tool loads a PRG file into a locally installed VICE x64 Libretro WASM core, enters a configurable `SYS` address and exports an exact frame range as numbered PNG files.

<p align="center">
  <img src="assets/rc2-preview.png" width="720" alt="C64 Frame Capture RC2 showing the PRG file, output folder, SYS address and export progress at frame 1,600 of 3,000.">
</p>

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

1. Extract the release ZIP to a writable folder, or clone the repository.
2. Run `Setup Runtime.cmd` once with an internet connection.
3. Open `C64 Frame Capture.cmd`, select a PRG file and an output folder, then set the SYS address and frame range.
4. Adjust timing under **Advanced** if needed, then select **Export PNGs**. Open **Log** to follow the export.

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

Before capture starts, the GUI shows which emulator frames correspond to the first and last PNG in your range. See [capture timing](docs/CAPTURE_METHOD.md) for the exact sequence.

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

Starting the app checks whether the runtime is ready. It does not download anything automatically. See [Privacy](PRIVACY.md) for what the app stores and which steps use the network.

## License

[MIT License](LICENSE) © 2026 Tooelite. [Third-party components](THIRD_PARTY_NOTICES.md) retain their own licenses.
