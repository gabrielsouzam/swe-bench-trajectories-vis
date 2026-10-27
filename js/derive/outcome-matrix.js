import { matchesInstanceFilters } from './filters.js';

export const LABEL_WIDTH = 104;
const AXIS_WIDTH = 36;
const GROUP_LABEL_HEIGHT = 22;
const GROUP_GAP = 4;
const MIN_COLUMN_WIDTH = 2;
const MAX_COLUMN_WIDTH = 12;
const ROW_HEIGHT = 24;
const ROW_GAP = 2;
const BAND_GAP = 8;
const DIFFICULTY_HEIGHT = 10;
const PATCH_HEIGHT = 36;
const MIN_BAR_HEIGHT = 2;
const BOTTOM_PADDING = 4;

export function runKey(instanceId, modelId) {
  return `${instanceId}|${modelId}`;
}

/**
 * Columns in matrix.json order, after the repo and difficulty filters. The model filter never removes
 * columns: it only dims rows. Results come from runs, since matrix.json lists models alphabetically.
 */
export function buildOutcomeColumns(matrixRows, { instanceById, runByKey, modelOrder, filters }) {
  return matrixRows
    .map((row) => instanceById.get(row.instance))
    .filter((instance) => matchesInstanceFilters(instance, filters))
    .map((instance) => {
      const runs = modelOrder.map((modelId) => runByKey.get(runKey(instance.id, modelId)));
      return { instance, runs, modelsResolved: runs.filter((run) => run.resolved).length };
    });
}

export function groupColumns(columns) {
  const groups = [];
  columns.forEach((column, index) => {
    const last = groups.at(-1);
    if (last && last.modelsResolved === column.modelsResolved) {
      last.end = index + 1;
      last.count += 1;
    } else {
      groups.push({ modelsResolved: column.modelsResolved, count: 1, start: index, end: index + 1 });
    }
  });
  return groups;
}

/**
 * Columns are 2 px wide as in the spec; when filters remove columns they widen up to MAX_COLUMN_WIDTH
 * to use the available width. Below that width the matrix overflows and scrolls.
 */
export function computeMatrixLayout(columns, groups, { width, rowCount, maxRefLines }) {
  const available = width - LABEL_WIDTH - AXIS_WIDTH - GROUP_GAP * Math.max(0, groups.length - 1);
  const columnWidth = Math.max(MIN_COLUMN_WIDTH,
    Math.min(MAX_COLUMN_WIDTH, Math.floor(available / Math.max(1, columns.length))));

  const columnX = [];
  let x = LABEL_WIDTH;
  const placedGroups = groups.map((group) => {
    const start = x;
    for (let index = group.start; index < group.end; index += 1) {
      columnX.push(x);
      x += columnWidth;
    }
    const placed = { ...group, x: start, width: x - start };
    x += GROUP_GAP;
    return placed;
  });
  const plotRight = groups.length > 0 ? x - GROUP_GAP : LABEL_WIDTH;

  const rows = d3.range(rowCount).map((index) => ({
    index,
    y: GROUP_LABEL_HEIGHT + index * (ROW_HEIGHT + ROW_GAP),
    height: ROW_HEIGHT
  }));
  const matrixBottom = GROUP_LABEL_HEIGHT + rowCount * (ROW_HEIGHT + ROW_GAP) - ROW_GAP;
  const difficultyY = matrixBottom + BAND_GAP;
  const patchY = difficultyY + DIFFICULTY_HEIGHT + BAND_GAP;
  const patchBottom = patchY + PATCH_HEIGHT;
  // log scale: reference patches range from 1 to 232 lines, median 7
  const patchScale = d3.scaleLog().domain([1, maxRefLines]).range([patchBottom - MIN_BAR_HEIGHT, patchY]);

  return {
    width: Math.max(width, plotRight + AXIS_WIDTH),
    height: patchBottom + BOTTOM_PADDING,
    plotLeft: LABEL_WIDTH,
    plotRight,
    columnWidth,
    columnX,
    groups: placedGroups,
    groupLabelY: GROUP_LABEL_HEIGHT - 8,
    rows,
    matrixTop: GROUP_LABEL_HEIGHT,
    matrixBottom,
    difficulty: { y: difficultyY, height: DIFFICULTY_HEIGHT },
    patch: { y: patchY, height: PATCH_HEIGHT, bottom: patchBottom, scale: patchScale }
  };
}

export function findColumnAt(layout, x) {
  const group = layout.groups.find((candidate) => x >= candidate.x && x < candidate.x + candidate.width);
  return group ? group.start + Math.floor((x - group.x) / layout.columnWidth) : null;
}

export function findRowAt(layout, y) {
  const row = layout.rows.find((candidate) => y >= candidate.y && y < candidate.y + candidate.height);
  return row ? row.index : null;
}
