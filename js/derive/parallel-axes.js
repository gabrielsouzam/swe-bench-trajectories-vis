const LOG_TICK_CANDIDATES = [0, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
// in log1p units: closer than this to a domain end, a candidate tick would overlap the end label
const MIN_TICK_GAP = 0.2;
const BAND_PADDING_INNER = 0.25;
const BAND_PADDING_OUTER = 0.1;
// lines use 80% of the band so neighbouring bands stay visually separate
const BAND_SPREAD = 0.8;

/**
 * Axes in the order of visual-spec.md (ficha 4). Category counts are looked up by id
 * because runs.json stores them in meta.categories order.
 */
export function createParallelAxes(meta) {
  const categoryIndex = (id) => meta.categories.findIndex((category) => category.id === id);
  const editIndex = categoryIndex('edit');
  const executeIndex = categoryIndex('execute');
  const testIndex = categoryIndex('test');
  const environmentIndex = categoryIndex('environment');

  return [
    { id: 'difficulty', kind: 'ordinal', value: (run) => run.difficultyGroup },
    { id: 'steps', kind: 'log', value: (run) => run.steps },
    { id: 'failedCommands', kind: 'log', value: (run) => run.failedCommands },
    { id: 'edit', kind: 'log', value: (run) => run.categoryCounts[editIndex] },
    { id: 'execute', kind: 'log', value: (run) => run.categoryCounts[executeIndex] },
    { id: 'test', kind: 'log', value: (run) => run.categoryCounts[testIndex] },
    { id: 'environment', kind: 'log', value: (run) => run.categoryCounts[environmentIndex] },
    { id: 'patchLines', kind: 'log', value: (run) => run.patchLines }
  ];
}

export function computeAxisDomains(axes, runs) {
  return new Map(axes.map((axis) => {
    const values = runs.map(axis.value);
    const domain = axis.kind === 'ordinal'
      ? Array.from(new Set(values)).sort(d3.ascending)
      : d3.extent(values);
    return [axis.id, domain];
  }));
}

export function createAxisScale(axis, domain, [bottom, top]) {
  if (axis.kind === 'ordinal') {
    return d3.scaleBand()
      .domain(domain)
      .range([bottom, top])
      .paddingInner(BAND_PADDING_INNER)
      .paddingOuter(BAND_PADDING_OUTER);
  }
  return d3.scaleSymlog().constant(1).domain(domain).range([bottom, top]);
}

export function logTickValues([min, max]) {
  const nearEnd = (value) => Math.abs(Math.log1p(value) - Math.log1p(min)) < MIN_TICK_GAP
    || Math.abs(Math.log1p(value) - Math.log1p(max)) < MIN_TICK_GAP;
  const inner = LOG_TICK_CANDIDATES.filter((value) => value > min && value < max && !nearEnd(value));
  return [min, ...inner, max];
}

export function computeRunY(axis, scale, run, offset) {
  const value = axis.value(run);
  if (axis.kind === 'ordinal') {
    const bandwidth = scale.bandwidth();
    return scale(value) + bandwidth * ((1 - BAND_SPREAD) / 2 + offset * BAND_SPREAD);
  }
  return scale(value);
}

/**
 * lines: [{ id, ys }] with ys aligned to xs (axis positions, ascending).
 * Returns the id of the line vertically closest to (x, y), or null beyond maxDistance.
 */
export function findNearestRun(lines, xs, x, y, maxDistance) {
  const segment = d3.bisectRight(xs, x) - 1;
  if (segment < 0 || segment >= xs.length - 1) {
    return null;
  }
  const t = (x - xs[segment]) / (xs[segment + 1] - xs[segment]);
  let nearestId = null;
  let nearestDistance = maxDistance;
  for (const line of lines) {
    const lineY = line.ys[segment] + t * (line.ys[segment + 1] - line.ys[segment]);
    const distance = Math.abs(lineY - y);
    if (distance <= nearestDistance) {
      nearestDistance = distance;
      nearestId = line.id;
    }
  }
  return nearestId;
}
