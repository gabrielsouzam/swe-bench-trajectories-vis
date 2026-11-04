export const X_MAX = 250;
export const PLOT_HEIGHT = 340;
export const LABEL_HEIGHT = 15;

const MARGIN = { top: 12, bottom: 44, left: 60 };
const LABEL_GAP = 8;
const ABOVE_GAP = 4;
const COLLISION_PAD = 2;
const DODGE_ITERATIONS = 20;
// how far above its end point a label may climb to find a clear spot (GPT-5 mini ends under Opus and Haiku)
const LIFTS = [0, 6, 12, 18, 24, 30, 36];

function rightBox(end, width) {
  return { anchor: 'start', x: end.x + LABEL_GAP, y: end.y, x0: end.x + LABEL_GAP, x1: end.x + LABEL_GAP + width };
}

// above its own end point: a step curve only rises, so none of it lies above-left of its end
function aboveBox(end, width, lift, anchor) {
  const y = end.y - LABEL_HEIGHT / 2 - ABOVE_GAP - lift;
  const x0 = anchor === 'end' ? end.x - width : end.x - width / 2;
  return { anchor, x: end.x, y, x0, x1: x0 + width };
}

function candidateBoxes(end, width) {
  const boxes = [rightBox(end, width)];
  for (const lift of LIFTS) {
    boxes.push(aboveBox(end, width, lift, 'end'), aboveBox(end, width, lift, 'middle'));
  }
  return boxes.map(withVertical);
}

function withVertical(box) {
  return { ...box, y0: box.y - LABEL_HEIGHT / 2, y1: box.y + LABEL_HEIGHT / 2 };
}

// checks every horizontal step and the vertical riser at each k inside the box's x range
function crossesCurve(box, curve, { x, y }) {
  const kFrom = Math.max(0, Math.floor(x.invert(box.x0)));
  const kTo = Math.min(curve.maxObserved, Math.ceil(x.invert(box.x1)));
  for (let k = kFrom; k <= kTo; k += 1) {
    const current = y(curve.rate[k]);
    const previous = k > 0 ? y(curve.rate[k - 1]) : current;
    const top = Math.min(current, previous) - COLLISION_PAD;
    const bottom = Math.max(current, previous) + COLLISION_PAD;
    if (bottom >= box.y0 && top <= box.y1) {
      return true;
    }
  }
  return false;
}

function isClear(box, curves, scales, plotLeft) {
  return box.x0 >= plotLeft && curves.every((curve) => !crossesCurve(box, curve, scales));
}

function overlapsHorizontally(a, b) {
  return a.x0 < b.x1 && b.x0 < a.x1;
}

function dodgeVertically(labels) {
  for (let iteration = 0; iteration < DODGE_ITERATIONS; iteration += 1) {
    let moved = false;
    for (let i = 0; i < labels.length; i += 1) {
      for (let j = i + 1; j < labels.length; j += 1) {
        const [a, b] = labels[i].y <= labels[j].y ? [labels[i], labels[j]] : [labels[j], labels[i]];
        const distance = b.y - a.y;
        if (overlapsHorizontally(a, b) && distance < LABEL_HEIGHT - 0.01) {
          const shift = (LABEL_HEIGHT - distance) / 2;
          a.y -= shift;
          b.y += shift;
          moved = true;
        }
      }
    }
    if (!moved) {
      break;
    }
  }
  return labels.map(withVertical);
}

/**
 * Places the end label of each curve: right of its end point when that box crosses no curve, otherwise
 * the lowest clear spot above the end point (right-aligned, then centered). With no clear spot it stays
 * right, over a halo. Labels that still overlap are pushed apart vertically.
 * widths: Map model -> measured text width in px.
 */
export function placeEndLabels(curves, { x, y, widths, plotLeft }) {
  const scales = { x, y };
  const labels = curves.map((curve) => {
    const end = { x: x(curve.maxObserved), y: y(curve.finalRate) };
    const candidates = candidateBoxes(end, widths.get(curve.model) ?? 0);
    const box = candidates.find((candidate) => isClear(candidate, curves, scales, plotLeft)) ?? candidates[0];
    return { model: curve.model, ...box };
  });
  return dodgeVertically(labels);
}

function buildScales(width, rightMargin) {
  const plotLeft = MARGIN.left;
  const plotRight = Math.max(plotLeft + 1, width - rightMargin);
  const plotTop = MARGIN.top;
  const plotBottom = plotTop + PLOT_HEIGHT;
  return {
    plotLeft,
    plotRight,
    plotTop,
    plotBottom,
    x: d3.scaleLinear().domain([0, X_MAX]).range([plotLeft, plotRight]),
    y: d3.scaleLinear().domain([0, 1]).range([plotBottom, plotTop])
  };
}

const MARGIN_ROUNDING = 10;

/**
 * Scales and end labels for the step-limit chart. The right margin fits the widest label as if its line
 * ended at k = 250, so the x scale stays the same across measures and filters ("DeepSeek V3.2 70,0%" and
 * "Claude 4.5 Haiku 66,6%" both fit).
 */
export function computeStepLimitLayout(curves, { width, widths }) {
  const present = curves.filter(Boolean);
  const widest = d3.max(present, (curve) => widths.get(curve.model)) ?? 0;
  const rightMargin = Math.ceil((LABEL_GAP + widest) / MARGIN_ROUNDING) * MARGIN_ROUNDING;
  const scales = buildScales(width, rightMargin);
  const labels = placeEndLabels(present, { ...scales, widths });
  return {
    ...scales,
    width,
    height: scales.plotBottom + MARGIN.bottom,
    labels: new Map(labels.map((label) => [label.model, label]))
  };
}
