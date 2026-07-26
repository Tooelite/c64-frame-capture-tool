# Capture method

## Runtime

- Node.js `24.18.0`
- `romdevtools@0.87.1`
- `romdev-core-vice@0.10.0`

```js
const host = new LibretroHost({ log: () => {} });
await host.loadCore(core.jsPath, core.wasmPath, { platform: 'c64' });
await host.loadMedia({ platform: 'c64', path: prgPath });
```

## Frame sequence

```js
host.stepFrames(basicWaitFrames);
host.typeC64Text(`SYS${sysAddress}\r`);
host.stepFrames(startFrame + postSysOffsetFrames);

for (let frame = startFrame; frame <= endFrame; frame += 1) {
  host.stepFrames(1);
  screenshot(frame);
}
```

## Transactional output

Each run writes to:

```text
<output>/.c64-frame-capture-work/<run-id>/
```

The worker validates frame count, numbering, PNG dimensions, hashes and metadata before committing. Existing final output is backed up during commit and restored if any commit step fails. Failed or cancelled runs remain isolated and are referenced by `CAPTURE_INCOMPLETE.json`.

## Worker protocol

The worker writes progress and terminal state to a JSON status file. Heartbeat records indicate liveness. The GUI polls on the WinForms thread and does not retain or poll a Windows process handle.
