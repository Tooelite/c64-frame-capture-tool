# Build and verification report v1.3.3-rc.1

Based on frozen commit `779c4a194b9dba22010de47eb67853ae611b4c95`. The package updates version labels, license information and release checks. Capture behavior and runtime versions are unchanged.

## Scope

Hardening of capture completion, worker liveness, output transactions, runtime validation, responsive UI behavior and repository privacy.

## Implemented changes

- Terminal status sequence is committed only after successful GUI processing.
- Worker emits heartbeat records; the GUI detects prolonged silence and requests cancellation.
- Completion UI uses the terminal worker record for total, last frame and filename.
- Frames, manifest, hash list and log are written to a run-specific staging directory.
- Final output is updated only after complete validation; commit failures restore previous output and retain staged data.
- Cancelled and failed runs do not place partial PNGs in the final output directory.
- Runtime status verifies `READY.txt`, both exact package versions and the last successful VICE-core preflight.
- UI uses a central theme, DPI scaling, scrolling and remains minimizable during capture.
- Generated manifests omit local source/output paths; incomplete-run paths are relative.
- Added `.gitignore`, `.gitattributes` and automated privacy scanning.

## Checks executed

- `npm test`: passed.
- JavaScript syntax checks for application, tests and scripts: passed.
- Worker success, failure and cancellation integration tests: passed.
- Transactional commit and rollback test: passed.
- LeanSpec layout and release-hardening tests: passed.
- Privacy scan for personal paths, email addresses, forbidden generated files and PNG metadata: passed.
- Release structure and internal SHA-256 verification: passed after fresh extraction.

## Privacy result

No personal user-profile paths, build-environment paths, email addresses or embedded PNG text/time/EXIF chunks are present in the release sources. Local runtime state, settings, logs and capture outputs are excluded from Git by default.

## Limitations

A real Windows PowerShell 5.1, WinForms and VICE end-to-end run was not available in the Linux build environment. This release is therefore not claimed as Windows end-to-end validated.
