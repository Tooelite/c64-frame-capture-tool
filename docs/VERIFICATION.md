# Verification

## Executed in the build environment

```text
npm test
npm run verify-release
node scripts/privacy-scan.mjs
```

Covered:

- SYS parsing and frame planning
- host call order
- worker success, cancellation and failure
- staged output, commit and rollback
- manifest and SHA-256 generation
- terminal-status acknowledgement and watchdog contract
- localization and UI field contract
- runtime setup contract
- PowerShell ASCII/CRLF and structural parser regression
- LeanSpec and release layout
- personal-path, email, generated-artifact and PNG-metadata privacy scan

## Platform coverage

See the [build report](BUILD_REPORT.md) for the checks performed on each platform.
