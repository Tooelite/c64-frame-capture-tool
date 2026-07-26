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

## Not claimed

- real Windows PowerShell 5.1 parser execution
- real WinForms interaction
- real VICE capture of frames 1..2400 on Windows
- Windows focus/minimize and failure-dialog end-to-end validation

These remain target-system release gates in the project spec.
