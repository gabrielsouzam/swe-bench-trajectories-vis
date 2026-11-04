export const REPO_LABEL_WIDTH = 130;
export const MODEL_LABEL_WIDTH = 76;
// right margin keeps "100,0%" inside the svg when a bar and its interval reach 100%
export const VALUE_LABEL_WIDTH = 56;
export const AXIS_HEIGHT = 24;
export const BAR_HEIGHT = 12;
// the overall-rate tick overhangs the bar by TICK_OVERHANG on each side, so the gap must hold two overhangs
export const TICK_OVERHANG = 3;
export const BAR_GAP = 2 * TICK_OVERHANG;
export const GROUP_GAP = 14;

/**
 * Vertical positions for every group and bar, plus the shared x scale (0–100%).
 */
export function computeRepoBarsLayout(groups, { width }) {
  const plotLeft = REPO_LABEL_WIDTH + MODEL_LABEL_WIDTH;
  const plotRight = Math.max(plotLeft + 1, width - VALUE_LABEL_WIDTH);
  const x = d3.scaleLinear().domain([0, 1]).range([plotLeft, plotRight]);

  let y = AXIS_HEIGHT;
  const groupBoxes = groups.map((group) => {
    const top = y;
    const bars = group.bars.map((bar, index) => ({ ...bar, y: top + index * (BAR_HEIGHT + BAR_GAP) }));
    const height = bars.length * BAR_HEIGHT + (bars.length - 1) * BAR_GAP;
    y = top + height + GROUP_GAP;
    return { ...group, y: top, height, bars };
  });
  const plotBottom = groupBoxes.length === 0 ? AXIS_HEIGHT : y - GROUP_GAP;

  return {
    width,
    height: plotBottom + TICK_OVERHANG,
    plotLeft,
    plotRight,
    plotTop: AXIS_HEIGHT,
    plotBottom,
    x,
    groups: groupBoxes,
    bars: groupBoxes.flatMap((group) => group.bars)
  };
}
