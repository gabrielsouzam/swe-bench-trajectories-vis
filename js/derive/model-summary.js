/**
 * Total cost (US$) and median steps per model, in modelOrder. Models without runs get nulls.
 */
export function computeModelSummary(runs, modelOrder) {
  const byModel = d3.group(runs, (run) => run.model);
  return modelOrder.map((model) => {
    const modelRuns = byModel.get(model) ?? [];
    return {
      model,
      runs: modelRuns.length,
      cost: modelRuns.length === 0 ? null : d3.sum(modelRuns, (run) => run.cost),
      medianSteps: modelRuns.length === 0 ? null : d3.median(modelRuns, (run) => run.steps)
    };
  });
}
