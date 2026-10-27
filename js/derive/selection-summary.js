export function summarizeSelection(filteredRuns, selection) {
  let filteredResolved = 0;
  let selectedCount = 0;
  let selectedResolved = 0;
  for (const run of filteredRuns) {
    if (run.resolved) {
      filteredResolved += 1;
    }
    if (selection.has(run.id)) {
      selectedCount += 1;
      if (run.resolved) {
        selectedResolved += 1;
      }
    }
  }
  return {
    selectedCount,
    selectedResolved,
    selectedRate: selectedCount > 0 ? selectedResolved / selectedCount : null,
    filteredCount: filteredRuns.length,
    filteredRate: filteredRuns.length > 0 ? filteredResolved / filteredRuns.length : null
  };
}
