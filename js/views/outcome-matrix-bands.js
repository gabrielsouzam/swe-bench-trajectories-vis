import { LABELS, formatCount } from '../labels.js';
import { LABEL_WIDTH } from '../derive/outcome-matrix.js';

const LABEL_GAP = 8;
const AXIS_GAP = 4;
const PATCH_TICKS = [1, 10, 100];

/**
 * Bands under the matrix, aligned with its columns: difficulty group and reference patch lines.
 */
export function createMatrixBands(parent, theme) {
  const labelLayer = parent.append('g');
  const difficultyLayer = parent.append('g').attr('class', 'outcome-matrix__cells');
  const patchLayer = parent.append('g').attr('class', 'outcome-matrix__cells');
  const patchAxis = parent.append('g').attr('class', 'outcome-matrix__axis');

  function renderLabels(layout) {
    const bandLabels = [
      { text: LABELS.matrix.difficultyBand, y: layout.difficulty.y + layout.difficulty.height / 2 },
      { text: LABELS.matrix.patchBand, y: layout.patch.bottom - layout.patch.height / 2 }
    ];
    labelLayer.selectAll('text')
      .data(bandLabels)
      .join('text')
      .attr('class', 'outcome-matrix__row-label outcome-matrix__band-label')
      .attr('x', LABEL_WIDTH - LABEL_GAP)
      .attr('y', (band) => band.y)
      .text((band) => band.text);
  }

  return {
    render(layout, columns) {
      renderLabels(layout);
      difficultyLayer.selectAll('rect')
        .data(columns, (column) => column.instance.id)
        .join('rect')
        .attr('x', (column, index) => layout.columnX[index])
        .attr('y', layout.difficulty.y)
        .attr('width', layout.columnWidth)
        .attr('height', layout.difficulty.height)
        .attr('fill', (column) => theme.color.difficulty[column.instance.difficultyGroup]);

      const { scale, bottom } = layout.patch;
      patchLayer.selectAll('rect')
        .data(columns, (column) => column.instance.id)
        .join('rect')
        .attr('x', (column, index) => layout.columnX[index])
        .attr('y', (column) => scale(column.instance.refLines))
        .attr('width', layout.columnWidth)
        .attr('height', (column) => bottom - scale(column.instance.refLines))
        .attr('fill', theme.color.axis);

      patchAxis
        .attr('transform', `translate(${layout.plotRight + AXIS_GAP},0)`)
        .call(d3.axisRight(scale).tickValues(PATCH_TICKS).tickFormat(formatCount).tickSize(3).tickSizeOuter(0));
    }
  };
}
