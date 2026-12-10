// These presets control preview contrast, not the geometry or animation pose.
// CSS uses the same preset names for the stage, labels and presentation mode.
export const BACKGROUNDS = Object.freeze({
  paper: { label: "Paper", wireColor: "#12383b" },
  dark: { label: "Dark", wireColor: "#def5ee" }
});

export const COLOR_MODES = Object.freeze({ solid: 0, gradient: 1, breathe: 2 });

/** A restrained three-second brightness cycle, from 76% to 100%.
 * Sequence time is supplied by the animation controller. No independent clock
 * runs here, so Pause freezes the color and Reset restores its starting phase.
 */
export function breathingGain(sequenceSeconds) {
  const phase = ((sequenceSeconds % 3) / 3) * Math.PI * 2;
  return 0.88 + 0.12 * Math.cos(phase);
}
