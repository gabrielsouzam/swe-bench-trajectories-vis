import { seededOffsets } from './seeded-random.js';

export const JITTER = 0.3;

/**
 * Drawn position (value + fixed jitter) of every run, in data units. Must receive all runs, never the
 * filtered ones: each seed walks the same ids in the same order, so a point keeps its place under any filter.
 */
export function computeJitter(runs, seedX, seedY) {
  const ids = runs.map((run) => run.id);
  const offsetsX = seededOffsets(ids, seedX);
  const offsetsY = seededOffsets(ids, seedY);
  const spread = (unit) => (unit - 0.5) * 2 * JITTER;
  return new Map(runs.map((run) => [run.id, {
    x: run.steps + spread(offsetsX.get(run.id)),
    y: run.failedCommands + spread(offsetsY.get(run.id))
  }]));
}

function summarizeOutcome(runs) {
  if (runs.length === 0) {
    return null;
  }
  return {
    count: runs.length,
    steps: d3.median(runs, (run) => run.steps),
    failedCommands: d3.median(runs, (run) => run.failedCommands)
  };
}

/**
 * Median steps and median failed commands per model and outcome, over the filtered runs.
 */
export function computeOutcomeMedians(runs, modelOrder) {
  const byModel = d3.group(runs, (run) => run.model);
  return new Map(modelOrder.map((model) => {
    const modelRuns = byModel.get(model) ?? [];
    return [model, {
      resolved: summarizeOutcome(modelRuns.filter((run) => run.resolved)),
      failed: summarizeOutcome(modelRuns.filter((run) => !run.resolved))
    }];
  }));
}

// compares the drawn (jittered) position so that what the reader sees inside the rectangle is what gets selected
export function selectRunsInRect(runs, positions, { x0, x1, y0, y1 }) {
  const selected = new Set();
  for (const run of runs) {
    const { x, y } = positions.get(run.id);
    if (x >= x0 && x <= x1 && y >= y0 && y <= y1) {
      selected.add(run.id);
    }
  }
  return selected;
}
