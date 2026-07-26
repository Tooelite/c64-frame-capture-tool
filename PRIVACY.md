# Repository privacy

The repository must not contain personal paths, user names, email addresses, local runtime state, capture outputs or build-machine metadata.

## Automated check

```text
node scripts/privacy-scan.mjs
```

The scan rejects:

- Windows user-profile paths
- Unix home paths
- sandbox/build workspace paths
- email addresses
- generated runtime and capture state
- PNG text, EXIF and timestamp chunks

## Git exclusions

`.gitignore` excludes local Node/runtime installations, settings, logs, temporary work directories, capture frames and incomplete-run metadata. `SHA256SUMS.txt` in the project root remains tracked as the release manifest.
