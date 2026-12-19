# Testing

## Automated release gates

### Source and structure

- JavaScript syntax.
- PowerShell ASCII/CRLF and structural parser regression.
- LeanSpec project layout.
- Required release files and exact dependency versions.
- Internal SHA-256 manifest after fresh extraction.

### Capture engine and worker

- SYS parsing and historical frame plan.
- Host call order.
- Success integration with PNG, manifest and hashes.
- Cancellation and failure persistence.
- Staged output and rollback, shorter overwrite, and rejection of unidentified frames.
- Early and final-frame cancellation preserve the previous final files.
- Terminal completion values.
- Heartbeat/watchdog and status acknowledgement contract.

### UI contract

- English default and German resource parity.
- PRG, output, SYS and frame range remain visible. Expand Advanced to edit both timing values. Toggling Log must preserve progress and access to cancellation.
- Runtime setup and normal startup remain separate.
- GUI has no persistent worker process handle.
- Progress and terminal feedback remain persistent.
- DPI scaling, scrolling and minimization are configured.

### Privacy

- Reject Windows user-profile paths.
- Reject Unix home and build-workspace paths.
- Reject email addresses.
- Reject local generated state in the release.
- Reject PNG text, EXIF and timestamp chunks.
- Verify Git exclusions do not hide the tracked root `SHA256SUMS.txt`.

## Windows target-system gates

1. Fresh runtime setup.
2. Idempotent repeated setup.
3. GUI start with ready runtime and no setup terminal.
4. One-frame capture.
5. Frames 1..2400 while changing focus and minimizing/restoring.
6. Exact frame count, dimensions and hashes.
7. Successful completion with GUI still usable.
8. Controlled worker failure with persistent diagnostics.
9. Cancellation followed by another capture without restart; a click after commit must not replace the completed result.
10. Existing output survives an induced commit failure.

## Evidence status

| Check | Status |
|---|---|
| Node regression and integration suite | passed |
| Transaction and privacy tests | passed |
| Fresh extracted release verification | passed |
| Windows PowerShell 5.1 parser execution | not demonstrated |
| Windows WinForms start and interaction | not demonstrated |
| Real VICE capture 1..2400 on Windows | not demonstrated |

A release may not be described as Windows-validated until all target-system gates pass.
