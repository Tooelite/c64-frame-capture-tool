---
status: in-progress
created: '2026-07-26'
created_at: '2026-07-26T10:48:08+02:00'
updated_at: '2026-12-19T15:00:00+01:00'
priority: high
tags:
  - windows
  - c64
  - frame-capture
  - vice
  - portable
  - localization
  - privacy
---

# C64 Frame Capture Portable

> **Status**: In progress · **Priority**: High · **Created**: 2026-07-26

## Problem

A portable Windows application is required to load C64 PRG files through the VICE x64 Libretro WASM core and export a configurable, gap-free PNG frame range. Setup, capture and UI behavior must be deterministic, observable and safe for existing output. The repository must be publishable without personal build-environment metadata.

## Solution

The application separates:

1. manual one-time runtime setup,
2. silent local runtime-state validation,
3. normal capture operation through a worker.

The main window shows the PRG, output folder, SYS address, frame range and overwrite option. Advanced timing settings and the log expand independently. Frame mapping, progress, ETA and cancellation remain visible. English is the default language; German is optional. The worker uses a file-based progress protocol with heartbeat. Output is staged per run and committed only after complete validation. Generated persistent metadata does not contain local absolute paths.

Details:

- [DESIGN.md](./DESIGN.md)
- [TESTING.md](./TESTING.md)

## Success Criteria

- [x] Runtime setup installs Node.js 24.18.0, `romdevtools@0.87.1` and `romdev-core-vice@0.10.0` locally.
- [x] Normal application start performs no visible runtime setup.
- [x] All established capture parameter fields remain available.
- [x] English is the default and German can be selected persistently.
- [x] PNGs are named `fNNNNN.png` and hashed.
- [x] Progress and terminal states are reported in the GUI protocol.
- [x] Terminal status is acknowledged only after successful GUI processing.
- [x] Missing worker liveness is detected by heartbeat/watchdog.
- [x] Cancelled runs preserve the previous final set. A shorter overwrite removes old frames listed in its manifest, never unidentified frames.
- [x] Persisted manifest and incomplete-run metadata omit personal absolute paths.
- [x] Repository privacy scan and Git exclusions are present.
- [ ] A real Windows capture of 2400 frames succeeds while focus is changed and the window is minimized.
- [ ] Success, failure and cancellation dialogs are verified on Windows.
- [ ] A fresh release passes all target-system gates in `TESTING.md`.

## Out of Scope

- PRG or assembler changes.
- Bundling third-party runtime binaries.
- System-wide Node.js or npm installation.
- Changing frame semantics without a separate approved spec change.
- Localizing technical manifest and worker protocol keys.

## Risks

- Linux tests cannot prove Windows PowerShell 5.1, WinForms or VICE end-to-end behavior.
- Generated runtime logs can contain local diagnostics and must remain excluded from version control.
