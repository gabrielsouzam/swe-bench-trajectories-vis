export const START = 'start';
export const END = 'end';

const STRONG_POINTS = 1;
const WEAK_POINTS = 0.25;

const edgeKey = (from, to) => `${from}>${to}`;

function runPath(code, categoryIds) {
  return [START, ...Array.from(code, (digit) => categoryIds[Number(digit)]), END];
}

/**
 * Mirrors aggregate_transitions in 1-proposta/gerar_json.py: every run contributes
 * start → first command, each consecutive pair, and last command → end.
 */
export function computeTransitions(runs, codes, categoryIds) {
  const counts = new Map();
  let total = 0;
  for (const run of runs) {
    const path = runPath(codes[run.id], categoryIds);
    for (let index = 1; index < path.length; index += 1) {
      const key = edgeKey(path[index - 1], path[index]);
      const entry = counts.get(key) ?? { from: path[index - 1], to: path[index], count: 0 };
      entry.count += 1;
      counts.set(key, entry);
      total += 1;
    }
  }
  const edges = Array.from(counts.values(), (entry) => ({
    ...entry,
    meanPerRun: entry.count / runs.length,
    share: entry.count / total
  })).sort((a, b) => b.count - a.count);
  return { runs: runs.length, transitions: total, edges };
}

export function computeTransitionGroups(runs, codes, categoryIds) {
  return {
    resolved: computeTransitions(runs.filter((run) => run.resolved), codes, categoryIds),
    failed: computeTransitions(runs.filter((run) => !run.resolved), codes, categoryIds),
    all: computeTransitions(runs, codes, categoryIds)
  };
}

/**
 * Edges of the "all" group with their share among resolved and failed runs.
 * share is relative to each group's total transitions, so it does not depend on run length.
 */
export function compareGroups({ resolved, failed, all }) {
  const sharesOf = (group) => new Map(group.edges.map((edge) => [edgeKey(edge.from, edge.to), edge.share]));
  const resolvedShares = sharesOf(resolved);
  const failedShares = sharesOf(failed);
  return all.edges.map((edge) => {
    const key = edgeKey(edge.from, edge.to);
    const shareResolved = resolvedShares.get(key) ?? 0;
    const shareFailed = failedShares.get(key) ?? 0;
    return { ...edge, shareResolved, shareFailed, diffPoints: (shareResolved - shareFailed) * 100 };
  });
}

export function isVirtualEdge(edge) {
  return edge.from === START || edge.to === END;
}

export function classifyDifference(edge, hasBothResults) {
  if (!hasBothResults || isVirtualEdge(edge)) {
    return 'neutral';
  }
  const points = edge.diffPoints;
  if (points >= STRONG_POINTS) {
    return 'resolvedStrong';
  }
  if (points >= WEAK_POINTS) {
    return 'resolved';
  }
  if (points <= -STRONG_POINTS) {
    return 'failedStrong';
  }
  if (points <= -WEAK_POINTS) {
    return 'failed';
  }
  return 'neutral';
}

export function computeCategoryShares(runs, categories) {
  const totals = categories.map((category, index) => d3.sum(runs, (run) => run.categoryCounts[index]));
  const allCommands = d3.sum(totals);
  return new Map(categories.map((category, index) => [
    category.id,
    allCommands > 0 ? totals[index] / allCommands : 0
  ]));
}

export function findRunsWithTransition(runs, codes, categoryIds, from, to) {
  const digitOf = (categoryId) => String(categoryIds.indexOf(categoryId));
  const matches = (code) => {
    if (from === START) {
      return code.startsWith(digitOf(to));
    }
    if (to === END) {
      return code.endsWith(digitOf(from));
    }
    return code.includes(digitOf(from) + digitOf(to));
  };
  return new Set(runs.filter((run) => matches(codes[run.id])).map((run) => run.id));
}
