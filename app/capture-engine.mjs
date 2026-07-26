import { historicalFramePlan } from './capture-lib.mjs';

/**
 * Executes only the documented emulator stepping/capture sequence.
 * File I/O, hashing and manifests remain in the worker.
 */
export async function executeHistoricalCapture({
  host,
  config,
  onStatus = () => {},
  onFrame,
  shouldCancel = () => false
}) {
  if (!host) throw new Error('Emulator host is missing.');
  if (typeof onFrame !== 'function') throw new Error('Frame callback is missing.');

  const plan = historicalFramePlan(config);

  onStatus('basicPrompt', { frames: plan.basicWaitFrames }, `BASIC prompt: ${plan.basicWaitFrames} frames.`);
  host.stepFrames(plan.basicWaitFrames);

  onStatus('sysEntry', { address: config.sysAddress }, `Entering SYS${config.sysAddress}.`);
  host.typeC64Text(plan.sysCommand);

  onStatus(
    'initialAdvance',
    { startFrame: config.startFrame, offset: config.postSysOffsetFrames, frames: plan.initialAdvanceAfterSys },
    `Initial advance: start frame ${config.startFrame} + post-SYS offset ` +
      `${config.postSysOffsetFrames} = ${plan.initialAdvanceAfterSys} frames.`
  );
  host.stepFrames(plan.initialAdvanceAfterSys);

  let captureIndex = 0;
  for (let frame = config.startFrame; frame <= config.endFrame; frame += 1) {
    if (shouldCancel()) {
      const error = new Error('Capture was cancelled by the user.');
      error.code = 'CAPTURE_CANCELLED';
      throw error;
    }
    host.stepFrames(plan.perCapturedFrameAdvance);
    const screenshot = host.screenshot();
    captureIndex += 1;
    await onFrame({ frame, captureIndex, screenshot, plan });
  }

  return plan;
}
