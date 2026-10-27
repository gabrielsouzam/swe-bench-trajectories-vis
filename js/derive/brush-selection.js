// Intervals are kept in data units, not pixels, so they survive resizing and axis reordering.

function bandsWithin(scale, [y0, y1]) {
  return scale.domain().filter((value) => {
    const start = scale(value);
    return start + scale.bandwidth() >= y0 && start <= y1;
  });
}

export function intervalFromPixels(axis, scale, [y0, y1]) {
  if (axis.kind === 'ordinal') {
    return { groups: new Set(bandsWithin(scale, [y0, y1])) };
  }
  return { min: scale.invert(y1), max: scale.invert(y0) };
}

export function pixelsFromInterval(axis, scale, interval) {
  if (axis.kind === 'ordinal') {
    const starts = Array.from(interval.groups, (value) => scale(value));
    return starts.length === 0 ? null : [d3.min(starts), d3.max(starts) + scale.bandwidth()];
  }
  return [scale(interval.max), scale(interval.min)];
}

function matchesInterval(value, interval) {
  return interval.groups ? interval.groups.has(value) : value >= interval.min && value <= interval.max;
}

/**
 * Intersection of all active intervals: a run is kept only if it falls inside every brushed axis.
 */
export function selectRunsByIntervals(runs, axes, intervals) {
  const activeAxes = axes.filter((axis) => intervals.has(axis.id));
  const selected = new Set();
  for (const run of runs) {
    if (activeAxes.every((axis) => matchesInterval(axis.value(run), intervals.get(axis.id)))) {
      selected.add(run.id);
    }
  }
  return selected;
}
