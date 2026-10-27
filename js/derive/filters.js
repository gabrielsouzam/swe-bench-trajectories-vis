export function hasActiveFilters({ models, repo, difficultyGroups }) {
  return models.size > 0 || repo !== null || difficultyGroups.size > 0;
}

export function matchesFilters(run, { models, repo, difficultyGroups }) {
  return (models.size === 0 || models.has(run.model))
    && (repo === null || run.repo === repo)
    && (difficultyGroups.size === 0 || difficultyGroups.has(run.difficultyGroup));
}

export function filterRuns(runs, filters) {
  return runs.filter((run) => matchesFilters(run, filters));
}

export function clipSelection(selection, runById, filters) {
  const clipped = new Set();
  for (const runId of selection) {
    const run = runById.get(runId);
    if (run && matchesFilters(run, filters)) {
      clipped.add(runId);
    }
  }
  return clipped;
}

// instance-level views (the outcome matrix) filter columns by repo and difficulty only
export function matchesInstanceFilters(instance, { repo, difficultyGroups }) {
  return (repo === null || instance.repo === repo)
    && (difficultyGroups.size === 0 || difficultyGroups.has(instance.difficultyGroup));
}
