# C64 Frame Capture Tool 1.3.3-rc.2

## Capture compatibility

RC2 uses the same capture engine, frame timing and storage code as RC1. The worker reports the new version in the manifest.

## Verification

- Node.js 24.18.0 on Linux. The test suite, release checks and privacy scan passed.
- A 2,400-frame export with the VICE Libretro core matched the reference PNGs byte for byte for the same test PRG and settings.
- The compact and expanded windows were rendered under Windows with sample progress data.

The Windows screenshots do not verify runtime setup, live capture, cancellation or dialog behavior. A full Windows end-to-end run was not performed for this package.
