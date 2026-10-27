import { seededShuffle } from './seeded-random.js';

export const LABEL_WIDTH = 210;
const RIGHT_PADDING = 8;
const AXIS_HEIGHT = 28;
const HEADER_HEIGHT = 26;
const HEADER_BASELINE = 18;
const BLOCK_GAP = 10;
const MIN_PITCH = 2;
const MAX_PITCH = 10;
// each row: error triangle resting on the command rectangle, then a gap wider than the triangle,
// so an error mark is never closer to the row above than to its own row
const TRIANGLE_HEIGHT = 4;
const ROW_RECT_HEIGHT = 10;
const LANE_RECT_HEIGHT = 8;
const ROW_GAP = 5;
const LANE_GAP = 3;
const ROW_PITCH = TRIANGLE_HEIGHT + ROW_RECT_HEIGHT + ROW_GAP;
const LANE_PITCH = TRIANGLE_HEIGHT + LANE_RECT_HEIGHT + LANE_GAP;
const EXPANDED_PADDING = 6;

/**
 * Up to maxRows runs. Larger sets get a seeded sample stratified by result,
 * so the resolved/failed proportion of the sample matches the selection.
 */
export function sampleRuns(runs, maxRows, seed) {
  if (runs.length <= maxRows) {
    return runs;
  }
  const byId = runs.slice().sort((a, b) => a.id - b.id);
  const resolved = byId.filter((run) => run.resolved);
  const failed = byId.filter((run) => !run.resolved);
  const lowest = resolved.length > 0 ? 1 : 0;
  const highest = Math.min(resolved.length, maxRows - (failed.length > 0 ? 1 : 0));
  const resolvedQuota = Math.max(lowest, Math.min(highest, Math.round(maxRows * resolved.length / runs.length)));
  return [
    ...seededShuffle(resolved, seed).slice(0, resolvedQuota),
    ...seededShuffle(failed, seed + 1).slice(0, maxRows - resolvedQuota)
  ];
}

function compareRows(modelOrder) {
  return (a, b) => d3.ascending(a.run.commands, b.run.commands)
    || d3.ascending(a.run.instanceName, b.run.instanceName)
    || d3.ascending(modelOrder.indexOf(a.run.model), modelOrder.indexOf(b.run.model));
}

/**
 * Blocks of rows, resolved first, each sorted by number of commands.
 * total counts the selected runs of that result; rows holds only the shown ones.
 */
export function buildSequenceBlocks(selectedRuns, shownRuns, { sequences, categories, modelOrder }) {
  return [true, false]
    .map((resolved) => ({
      result: resolved ? 'resolved' : 'failed',
      total: selectedRuns.filter((run) => run.resolved === resolved).length,
      rows: shownRuns
        .filter((run) => run.resolved === resolved)
        .map((run) => {
          const categoryIndexes = Array.from(sequences.codes[run.id], Number);
          return {
            run,
            categoryIndexes,
            stages: categoryIndexes.map((index) => categories[index].stage),
            failed: new Set(sequences.failed[run.id])
          };
        })
        .sort(compareRows(modelOrder))
    }))
    .filter((block) => block.total > 0);
}

export function countCommandsByStage(run, categories) {
  const counts = new Map();
  categories.forEach((category, index) => {
    counts.set(category.stage, (counts.get(category.stage) ?? 0) + run.categoryCounts[index]);
  });
  return counts;
}

function layoutRow(row, top, { expanded, plotLeft, pitch, categoryCount }) {
  const height = expanded ? ROW_PITCH + categoryCount * LANE_PITCH + EXPANDED_PADDING : ROW_PITCH;
  const laneTop = (lane) => top + ROW_PITCH + lane * LANE_PITCH;
  const cells = row.categoryIndexes.map((category, position) => ({
    runId: row.run.id,
    position,
    category,
    stage: row.stages[position],
    failed: row.failed.has(position),
    x: plotLeft + position * pitch,
    y: (expanded ? laneTop(category) : top) + TRIANGLE_HEIGHT,
    width: pitch - 1,
    height: expanded ? LANE_RECT_HEIGHT : ROW_RECT_HEIGHT
  }));
  return {
    runId: row.run.id,
    run: row.run,
    expanded,
    y: top,
    height,
    labelY: top + TRIANGLE_HEIGHT + ROW_RECT_HEIGHT / 2,
    lanes: expanded
      ? d3.range(categoryCount).map((category) => ({
        category,
        top: laneTop(category),
        centerY: laneTop(category) + TRIANGLE_HEIGHT + LANE_RECT_HEIGHT / 2
      }))
      : [],
    cells
  };
}

/**
 * Height of the tallest collapsed sequence: maxRows rows split into two blocks. The view reserves it
 * so filling or clearing the selection never moves the views below.
 */
export function computeReservedHeight(maxRows) {
  return AXIS_HEIGHT + 2 * (HEADER_HEIGHT + BLOCK_GAP) + maxRows * ROW_PITCH;
}

/**
 * Pixel geometry for every row and command. The x scale is shared by all rows: a fixed integer pitch
 * per command, so rectangles keep the same width and a 1 px gap whatever the run length.
 */
export function computeSequenceLayout(blocks, { width, expandedRunId, categoryCount }) {
  const maxCommands = d3.max(blocks, (block) => d3.max(block.rows, (row) => row.run.commands)) ?? 1;
  const plotLeft = LABEL_WIDTH;
  const pitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH,
    Math.floor((width - plotLeft - RIGHT_PADDING) / maxCommands)));
  const plotRight = plotLeft + maxCommands * pitch;

  const headers = [];
  const rows = [];
  let y = AXIS_HEIGHT;
  for (const block of blocks) {
    headers.push({ result: block.result, total: block.total, shown: block.rows.length, y: y + HEADER_BASELINE });
    y += HEADER_HEIGHT;
    for (const row of block.rows) {
      const laidOut = layoutRow(row, y, {
        expanded: row.run.id === expandedRunId, plotLeft, pitch, categoryCount
      });
      rows.push(laidOut);
      y += laidOut.height;
    }
    y += BLOCK_GAP;
  }

  return {
    width: Math.max(width, plotRight + RIGHT_PADDING),
    height: y,
    plotLeft,
    plotRight,
    pitch,
    cellWidth: pitch - 1,
    triangle: { width: Math.max(4, Math.min(6, pitch)), height: TRIANGLE_HEIGHT },
    // positions are shown from 1; ticks point at the center of the command rectangle
    axis: {
      y: AXIS_HEIGHT - 4,
      domain: [1, maxCommands],
      range: [plotLeft + (pitch - 1) / 2, plotLeft + (maxCommands - 1) * pitch + (pitch - 1) / 2]
    },
    headers,
    rows,
    cells: rows.flatMap((row) => row.cells)
  };
}

/**
 * Row under (x, y) and, when the pointer is over a command, that command. The 1 px gap belongs to the
 * command on its left; in an expanded row only the lane of the command's own category counts.
 */
export function findCellAt(layout, x, y) {
  const row = layout.rows.find((candidate) => y >= candidate.y && y < candidate.y + candidate.height);
  if (!row) {
    return null;
  }
  const position = Math.floor((x - layout.plotLeft) / layout.pitch);
  const cell = row.cells[position];
  if (!cell) {
    return { row };
  }
  if (row.expanded) {
    const lane = row.lanes[cell.category];
    return y >= lane.top && y < lane.top + LANE_PITCH ? { row, cell } : { row };
  }
  return { row, cell };
}
