import { END, START } from './transitions.js';

const NODE_HEIGHT = 30;
const MAX_NODE_WIDTH = 150;
// leaves room for the right-side loops of the verification column
const NODE_SIDE_GAP = 36;
const TITLE_Y = 14;
const TITLE_GAP = 22;
// the gap between rows only holds straight back-and-forth arrows; loops sit on the outer sides
const ROW_SPACING = NODE_HEIGHT + 48;
const BAND_GAP = 10;
const BOTTOM_PADDING = 8;
// largest loop reach (see graph-edges.js) so a bottom loop of the band stays inside the svg
const LOOP_ALLOWANCE = 29;
const BOTTOM_STAGE = 'other';
const BAND_COLUMNS = ['modification', 'verification'];

/**
 * Loops face away from the column: up and down at the ends of a short column, to the right in the
 * tall verification column, and on any side for lone nodes (chosen later by clearance).
 */
function loopOptionsFor(columnSize, index) {
  if (columnSize >= 3) {
    return ['right'];
  }
  if (columnSize === 2) {
    return [index === 0 ? 'top' : 'bottom'];
  }
  return ['top', 'bottom', 'left', 'right'];
}

/**
 * Fixed layout: one column per stage between start and end, the "other" stage in a band below.
 * Node boxes are centered on (x, y).
 */
export function computeNodeLayout(meta, width) {
  const mainStages = meta.stages.filter((stage) => stage.id !== BOTTOM_STAGE);
  const bottomStage = meta.stages.find((stage) => stage.id === BOTTOM_STAGE);
  const columns = [
    { id: START, nodes: [START] },
    ...mainStages.map((stage) => ({ id: stage.id, label: stage.label, nodes: stage.categories })),
    { id: END, nodes: [END] }
  ];

  const nodeWidth = Math.min(
    MAX_NODE_WIDTH,
    (width - (columns.length - 1) * NODE_SIDE_GAP) / columns.length
  );
  const x = d3.scalePoint()
    .domain(columns.map((column) => column.id))
    .range([nodeWidth / 2 + 1, width - nodeWidth / 2 - 1]);

  const tallest = d3.max(columns, (column) => column.nodes.length);
  const firstRowY = TITLE_Y + TITLE_GAP + NODE_HEIGHT / 2;
  const centerY = firstRowY + ((tallest - 1) * ROW_SPACING) / 2;
  const bandY = firstRowY + tallest * ROW_SPACING + BAND_GAP;

  const nodes = new Map();
  const box = (column, row, y, loopOptions, xColumn = column) => ({
    x: x(xColumn),
    y,
    width: nodeWidth,
    height: NODE_HEIGHT,
    column,
    row,
    inBand: column === BOTTOM_STAGE,
    loopOptions,
    loopSide: loopOptions[0]
  });
  for (const column of columns) {
    column.nodes.forEach((nodeId, row) => {
      const y = centerY + (row - (column.nodes.length - 1) / 2) * ROW_SPACING;
      nodes.set(nodeId, box(column.id, row, y, loopOptionsFor(column.nodes.length, row)));
    });
  }
  bottomStage.categories.forEach((nodeId, index) => {
    nodes.set(nodeId, box(BOTTOM_STAGE, index, bandY, ['bottom'], BAND_COLUMNS[index % BAND_COLUMNS.length]));
  });

  return {
    nodes,
    nodeWidth,
    centerY,
    stageTitles: columns.filter((column) => column.label)
      .map((column) => ({ id: column.id, label: column.label, x: x(column.id), y: TITLE_Y })),
    bandTitle: { label: bottomStage.label, x: x(START), y: bandY },
    height: bandY + NODE_HEIGHT / 2 + LOOP_ALLOWANCE + BOTTOM_PADDING
  };
}
