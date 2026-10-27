import {
  LABELS, MODEL_SHORT_LABELS, formatCount, formatInstanceCounter, formatMatrixCursor, formatMatrixGroup,
  formatMatrixGroupShort, formatModelOutcome, formatResult
} from '../labels.js';
import { MODEL_ORDER } from '../data.js';
import {
  LABEL_WIDTH, buildOutcomeColumns, computeMatrixLayout, findColumnAt, findRowAt, groupColumns, runKey
} from '../derive/outcome-matrix.js';
import { createLegend } from '../components/legend.js';
import { createTableView } from '../components/table-view.js';
import { createTooltip } from '../components/tooltip.js';
import { createMatrixBands } from './outcome-matrix-bands.js';

const LABEL_GAP = 8;
const OUTLINE_INSET = 0.75;
const COLUMN_KEYS = ['repo', 'difficultyGroups'];
const COLOR_KEYS = ['models', 'selection'];

/**
 * Transposed heatmap: one row per model, one column per instance. Reads filters, selection and focus;
 * writes selection (the four runs of a clicked column) and focus (the run under the pointer).
 */
export function createOutcomeMatrix(container, { data, state, theme }) {
  const { matrix, meta, models, runs, instanceById } = data;
  const labels = LABELS.matrix;
  const runByKey = new Map(runs.map((run) => [runKey(run.instance, run.model), run]));
  const maxRefLines = d3.max(data.instances, (instance) => instance.refLines);
  const modelLabels = new Map(models.map((model) => [model.id, model.label]));
  const difficultyLabels = meta.difficultyGroups.map((group) => group.label);

  let currentState = state.get();
  let columns = [];
  let layout = null;
  let width = 0;
  let activeColumn = null;
  let keyboardColumn = null;

  const root = d3.select(container).classed('outcome-matrix', true);
  const header = root.append('div').attr('class', 'view-header');
  const summary = header.append('p').attr('class', 'view-header__summary').attr('aria-live', 'polite');
  const legends = header.append('div').attr('class', 'outcome-matrix__legends');
  createLegend(legends.node(), [
    { label: LABELS.result.resolved, color: theme.color.resolved, shape: 'square' },
    { label: LABELS.result.failed, color: theme.color.failed, shape: 'square' }
  ]);
  const difficultyLegend = legends.append('div').attr('class', 'outcome-matrix__legend-group');
  difficultyLegend.append('span').text(labels.difficultyLegend);
  createLegend(difficultyLegend.node(), difficultyLabels.map((label, index) => ({
    label, color: theme.color.difficulty[index], shape: 'square'
  })));
  legends.append('span').attr('class', 'outcome-matrix__legend-note').text(labels.patchLegend);

  const plot = root.append('div').attr('class', 'outcome-matrix__plot');
  const svg = plot.append('svg')
    .attr('class', 'outcome-matrix__svg')
    .attr('tabindex', 0)
    .attr('role', 'group')
    .attr('aria-label', labels.ariaLabel);
  const background = svg.append('rect')
    .attr('class', 'outcome-matrix__background')
    .on('click', () => state.dispatch({ type: 'clearSelection' }));
  const passive = svg.append('g').attr('class', 'outcome-matrix__passive').attr('aria-hidden', 'true');
  const groupLabelLayer = passive.append('g');
  const rowLabelLayer = passive.append('g');
  const cellLayer = passive.append('g').attr('class', 'outcome-matrix__cells');
  const bands = createMatrixBands(passive, theme);
  const columnOutline = passive.append('rect').attr('class', 'outcome-matrix__outline');
  const focusOutline = passive.append('rect').attr('class', 'outcome-matrix__outline');
  const hitArea = svg.append('rect').attr('class', 'outcome-matrix__hit-area');
  const announcer = root.append('p').attr('class', 'visually-hidden').attr('aria-live', 'polite');

  const tooltip = createTooltip();
  const tableLabels = labels.table;
  const table = createTableView(container, {
    id: 'outcome-matrix-table',
    caption: tableLabels.caption,
    columns: [
      { label: LABELS.tableView.instance, value: (column) => column.instance.name },
      { label: tableLabels.repo, value: (column) => column.instance.repo },
      { label: tableLabels.difficulty, value: (column) => difficultyLabels[column.instance.difficultyGroup] },
      { label: tableLabels.refLines, numeric: true, value: (column) => formatCount(column.instance.refLines) },
      ...MODEL_ORDER.map((modelId, index) => ({
        label: MODEL_SHORT_LABELS[modelId],
        value: (column) => formatResult(column.runs[index].resolved)
      })),
      { label: tableLabels.modelsResolved, numeric: true, value: (column) => formatCount(column.modelsResolved) },
      {
        label: LABELS.tableView.selected,
        value: (column) => (column.runs.some((run) => currentState.selection.has(run.id))
          ? LABELS.tableView.yes : LABELS.tableView.no)
      }
    ]
  });

  hitArea
    .on('pointermove', (event) => {
      const [x, y] = d3.pointer(event, svg.node());
      const index = findColumnAt(layout, x);
      if (index === null) {
        leaveColumn();
        return;
      }
      const row = findRowAt(layout, y);
      state.dispatch({ type: 'setFocus', runId: row === null ? null : columns[index].runs[row].id });
      showColumn(index, event);
    })
    .on('pointerleave', leaveColumn)
    .on('click', (event) => {
      const index = findColumnAt(layout, d3.pointer(event, svg.node())[0]);
      if (index === null) {
        state.dispatch({ type: 'clearSelection' });
      } else {
        selectColumn(index);
      }
    });

  svg
    .on('keydown', (event) => {
      if (columns.length === 0) {
        return;
      }
      const moves = {
        ArrowLeft: (index) => Math.max(0, index - 1),
        ArrowRight: (index) => Math.min(columns.length - 1, index + 1),
        Home: () => 0,
        End: () => columns.length - 1
      };
      if (moves[event.key]) {
        event.preventDefault();
        keyboardColumn = moves[event.key](keyboardColumn ?? -1);
        showKeyboardColumn();
      } else if ((event.key === 'Enter' || event.key === ' ') && keyboardColumn !== null) {
        event.preventDefault();
        selectColumn(keyboardColumn);
      }
    })
    .on('blur', () => {
      keyboardColumn = null;
      leaveColumn();
    });

  function selectColumn(index) {
    state.dispatch({ type: 'setSelection', runIds: columns[index].runs.map((run) => run.id) });
  }

  function leaveColumn() {
    activeColumn = null;
    tooltip.hide();
    renderOutlines();
    state.dispatch({ type: 'setFocus', runId: null });
  }

  function showColumn(index, event) {
    activeColumn = index;
    const { instance, runs: columnRuns } = columns[index];
    tooltip.show(event, {
      title: instance.name,
      rows: [
        { label: labels.tooltip.repo, value: instance.repo },
        { label: labels.tooltip.difficulty, value: difficultyLabels[instance.difficultyGroup] },
        { label: labels.tooltip.refLines, value: formatCount(instance.refLines) },
        ...columnRuns.map((run) => ({ label: modelLabels.get(run.model), value: formatModelOutcome(run.resolved) }))
      ]
    });
    renderOutlines();
  }

  function showKeyboardColumn() {
    const x = layout.columnX[keyboardColumn];
    const scroller = plot.node();
    if (x < scroller.scrollLeft + LABEL_WIDTH || x > scroller.scrollLeft + scroller.clientWidth - LABEL_GAP) {
      scroller.scrollLeft = x - scroller.clientWidth / 2;
    }
    const box = svg.node().getBoundingClientRect();
    showColumn(keyboardColumn, { clientX: box.left + x + layout.columnWidth, clientY: box.top + layout.matrixBottom });
    const { instance, runs: columnRuns } = columns[keyboardColumn];
    announcer.text(formatMatrixCursor(instance.name, columnRuns.map((run) => ({
      model: MODEL_SHORT_LABELS[run.model], resolved: run.resolved
    }))));
  }

  function cellColor(run) {
    const { models: modelFilter, selection } = currentState;
    if ((modelFilter.size > 0 && !modelFilter.has(run.model)) || (selection.size > 0 && !selection.has(run.id))) {
      return theme.color.grid;
    }
    return run.resolved ? theme.color.resolved : theme.color.failed;
  }

  function recolor() {
    cellLayer.selectAll('rect').attr('fill', (cell) => cellColor(cell.run));
    rowLabelLayer.selectAll('.outcome-matrix__model-label')
      .classed('is-dimmed', (modelId) => currentState.models.size > 0 && !currentState.models.has(modelId));
    table.update(columns);
  }

  function outlineBox(selection, box) {
    selection.attr('visibility', box ? 'visible' : 'hidden');
    if (box) {
      selection
        .attr('x', box.x - OUTLINE_INSET)
        .attr('y', box.y - OUTLINE_INSET)
        .attr('width', box.width + 2 * OUTLINE_INSET)
        .attr('height', box.height + 2 * OUTLINE_INSET);
    }
  }

  function renderOutlines() {
    if (!layout) {
      return;
    }
    const columnBox = (index) => ({
      x: layout.columnX[index], width: layout.columnWidth, y: layout.matrixTop, height: layout.patch.bottom - layout.matrixTop
    });
    outlineBox(columnOutline, activeColumn === null ? null : columnBox(activeColumn));

    const focusRun = data.runById.get(currentState.focus);
    const focusIndex = focusRun ? columns.findIndex((column) => column.instance.id === focusRun.instance) : -1;
    const focusRow = focusRun ? MODEL_ORDER.indexOf(focusRun.model) : -1;
    outlineBox(focusOutline, focusIndex < 0 ? null : {
      x: layout.columnX[focusIndex], width: layout.columnWidth, ...layout.rows[focusRow]
    });
  }

  function renderGroupLabels() {
    groupLabelLayer.selectAll('text')
      .data(layout.groups, (group) => group.modelsResolved)
      .join('text')
      .attr('class', 'outcome-matrix__group-label')
      .attr('x', (group) => group.x)
      .attr('y', layout.groupLabelY)
      .each(function fitLabel(group) {
        const text = d3.select(this).attr('visibility', 'visible');
        text.text(formatMatrixGroup(group.modelsResolved, group.count));
        if (this.getComputedTextLength() > group.width) {
          text.text(formatMatrixGroupShort(group.count));
        }
        if (this.getComputedTextLength() > group.width) {
          text.attr('visibility', 'hidden');
        }
      });
  }

  function renderRows() {
    rowLabelLayer.selectAll('.outcome-matrix__model-label')
      .data(MODEL_ORDER)
      .join('text')
      .attr('class', 'outcome-matrix__row-label outcome-matrix__model-label')
      .attr('x', LABEL_WIDTH - LABEL_GAP)
      .attr('y', (modelId, index) => layout.rows[index].y + layout.rows[index].height / 2)
      .text((modelId) => MODEL_SHORT_LABELS[modelId]);

    const cells = columns.flatMap((column, index) => column.runs.map((run, row) => ({ run, index, row })));
    cellLayer.selectAll('rect')
      .data(cells, (cell) => cell.run.id)
      .join('rect')
      .attr('x', (cell) => layout.columnX[cell.index])
      .attr('y', (cell) => layout.rows[cell.row].y)
      .attr('width', layout.columnWidth)
      .attr('height', (cell) => layout.rows[cell.row].height);
  }

  function render() {
    summary.text(formatInstanceCounter(columns.length, matrix.rows.length));
    if (width === 0) {
      return;
    }
    layout = computeMatrixLayout(columns, groupColumns(columns), {
      width, rowCount: MODEL_ORDER.length, maxRefLines
    });
    svg.attr('width', layout.width).attr('height', layout.height);
    background.attr('width', layout.width).attr('height', layout.height);
    hitArea
      .attr('x', layout.plotLeft)
      .attr('y', layout.matrixTop)
      .attr('width', Math.max(0, layout.plotRight - layout.plotLeft))
      .attr('height', layout.patch.bottom - layout.matrixTop);
    renderGroupLabels();
    renderRows();
    bands.render(layout, columns);
    recolor();
    renderOutlines();
  }

  function rebuild() {
    columns = buildOutcomeColumns(matrix.rows, {
      instanceById, runByKey, modelOrder: MODEL_ORDER, filters: currentState
    });
    activeColumn = null;
    keyboardColumn = null;
    tooltip.hide();
    render();
  }

  function update(nextState, changedKeys) {
    currentState = nextState;
    if (changedKeys.some((key) => COLUMN_KEYS.includes(key))) {
      rebuild();
    } else if (changedKeys.some((key) => COLOR_KEYS.includes(key))) {
      recolor();
    }
    if (changedKeys.includes('focus')) {
      renderOutlines();
    }
  }

  width = container.clientWidth;
  rebuild();

  new ResizeObserver(([entry]) => {
    const nextWidth = Math.floor(entry.contentRect.width);
    if (nextWidth > 0 && nextWidth !== width) {
      width = nextWidth;
      render();
    }
  }).observe(container);

  return { update };
}
