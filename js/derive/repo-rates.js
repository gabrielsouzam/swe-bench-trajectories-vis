import { wilsonInterval } from './wilson.js';

export const MIN_CHART_INSTANCES = 10;

/**
 * repos: [{ id, count }] with unfiltered instance counts. The split is fixed, independent of filters.
 */
export function splitReposByMinInstances(repos, minInstances = MIN_CHART_INSTANCES) {
  return {
    charted: repos.filter((repo) => repo.count >= minInstances),
    noted: repos.filter((repo) => repo.count < minInstances)
  };
}

function countResolved(runs, keyOf) {
  const counts = new Map();
  for (const run of runs) {
    const key = keyOf(run);
    const entry = counts.get(key) ?? { resolved: 0, n: 0 };
    entry.n += 1;
    entry.resolved += run.resolved ? 1 : 0;
    counts.set(key, entry);
  }
  return counts;
}

const cellKey = (repo, model) => `${repo}|${model}`;

export function computeModelRates(runs, modelOrder) {
  const counts = countResolved(runs, (run) => run.model);
  return new Map(modelOrder.map((model) => {
    const entry = counts.get(model);
    return [model, entry ? entry.resolved / entry.n : null];
  }));
}

/**
 * Repo ids by the mean resolution rate of the models, descending. Computed once from all runs:
 * reordering under a difficulty filter would let groups of 1 or 2 instances jump to the top.
 */
export function computeRepoOrder(runs, repoIds, modelOrder) {
  const counts = countResolved(runs, (run) => cellKey(run.repo, run.model));
  const summaries = repoIds.map((repo) => {
    const cells = modelOrder.map((model) => counts.get(cellKey(repo, model))).filter(Boolean);
    return {
      repo,
      n: cells.length === 0 ? 0 : cells[0].n,
      meanRate: cells.length === 0 ? -1 : d3.mean(cells, (cell) => cell.resolved / cell.n)
    };
  });
  return summaries
    .sort((a, b) => d3.descending(a.meanRate, b.meanRate) || d3.descending(a.n, b.n) || d3.ascending(a.repo, b.repo))
    .map((summary) => summary.repo);
}

/**
 * Groups in repoOrder, each with one bar per model in modelOrder. Groups without runs are dropped.
 * n is the number of instances (each instance has one run per model).
 */
export function computeRepoRates(runs, { repoOrder, modelOrder }) {
  const counts = countResolved(runs, (run) => cellKey(run.repo, run.model));
  return repoOrder
    .map((repo) => {
      const bars = modelOrder.map((model) => {
        const { resolved, n } = counts.get(cellKey(repo, model)) ?? { resolved: 0, n: 0 };
        const interval = wilsonInterval(resolved, n);
        return {
          repo,
          model,
          resolved,
          n,
          rate: n === 0 ? 0 : resolved / n,
          lower: interval ? interval.lower : 0,
          upper: interval ? interval.upper : 0
        };
      });
      return { repo, n: d3.max(bars, (bar) => bar.n), bars };
    })
    .filter((group) => group.n > 0);
}
