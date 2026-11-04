import { filterRuns } from './filters.js';

export const MEASURES = ['steps', 'commands'];

const RATE_TOLERANCE = 1e-9;

// integer comparison: count * 100 >= share * 100 * final avoids ties broken by float noise
function firstLimitReaching(counts, finalCount, sharePercent) {
  const target = sharePercent * finalCount;
  return counts.findIndex((count) => count * 100 >= target);
}

function computeModelCurve(model, modelRuns, measure, kMax) {
  if (modelRuns.length === 0) {
    return null;
  }
  const resolvedAt = new Array(kMax + 1).fill(0);
  let maxObserved = 0;
  for (const run of modelRuns) {
    const value = run[measure];
    maxObserved = Math.max(maxObserved, value);
    if (run.resolved) {
      resolvedAt[Math.min(value, kMax)] += 1;
    }
  }
  const counts = d3.cumsum(resolvedAt);
  const finalCount = counts[kMax];
  const instances = modelRuns.length;
  return {
    model,
    instances,
    rate: Array.from(counts, (count) => count / instances),
    finalRate: finalCount / instances,
    maxObserved,
    k90: firstLimitReaching(counts, finalCount, 90),
    k95: firstLimitReaching(counts, finalCount, 95)
  };
}

/**
 * Resolution rate under a limit of k steps (or commands), for k = 0..kMax.
 * Assumes runs shorter than the limit would not change and longer ones would be cut without resolving.
 * Returns one entry per model in modelOrder, or null for a model without runs.
 */
export function computeStepLimitCurves(runs, { measure, kMax, modelOrder }) {
  const runsByModel = d3.group(runs, (run) => run.model);
  return modelOrder.map((model) => computeModelCurve(model, runsByModel.get(model) ?? [], measure, kMax));
}

export function curvesFromJson(stepLimit, measure, modelOrder) {
  const { models } = stepLimit[measure];
  return modelOrder.map((model) => {
    const { instances, rate, finalRate, maxObserved, k90, k95 } = models[model];
    return { model, instances, rate, finalRate, maxObserved, k90, k95 };
  });
}

export function selectStepLimitCurves({ runs, stepLimit }, { repo, difficultyGroups }, measure, modelOrder) {
  if (repo === null && difficultyGroups.size === 0) {
    return curvesFromJson(stepLimit, measure, modelOrder);
  }
  // the model filter highlights in this view, so it never removes runs here
  const filtered = filterRuns(runs, { models: new Set(), repo, difficultyGroups });
  return computeStepLimitCurves(filtered, { measure, kMax: stepLimit[measure].kMax, modelOrder });
}

export function rateAt(curve, k) {
  return curve.rate[Math.min(Math.max(k, 0), curve.rate.length - 1)];
}

function compareCurve(measure, computed, expected) {
  const issues = [];
  const where = `${measure}/${computed.model}`;
  if (computed.rate.length !== expected.rate.length) {
    issues.push(`${where}: rate has ${computed.rate.length} values, JSON has ${expected.rate.length}`);
  }
  expected.rate.forEach((value, k) => {
    if (Math.abs(computed.rate[k] - value) > RATE_TOLERANCE) {
      issues.push(`${where}: rate[${k}] = ${computed.rate[k]}, JSON ${value}`);
    }
  });
  if (Math.abs(computed.finalRate - expected.finalRate) > RATE_TOLERANCE) {
    issues.push(`${where}: finalRate = ${computed.finalRate}, JSON ${expected.finalRate}`);
  }
  for (const key of ['instances', 'maxObserved', 'k90', 'k95']) {
    if (computed[key] !== expected[key]) {
      issues.push(`${where}: ${key} = ${computed[key]}, JSON ${expected[key]}`);
    }
  }
  return issues;
}

/**
 * Recomputes both measures without filters and compares them with step-limit.json.
 * Returns the list of mismatches; an empty list means the JS matches the pipeline.
 */
export function checkStepLimitAgainstJson(runs, stepLimit, modelOrder = Object.keys(stepLimit.steps.models)) {
  return MEASURES.flatMap((measure) => {
    const computed = computeStepLimitCurves(runs, { measure, kMax: stepLimit[measure].kMax, modelOrder });
    const expected = curvesFromJson(stepLimit, measure, modelOrder);
    return computed.flatMap((curve, index) => (curve
      ? compareCurve(measure, curve, expected[index])
      : [`${measure}/${modelOrder[index]}: no runs`]));
  });
}
