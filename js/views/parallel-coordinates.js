import {
  LABELS, formatCount, formatResult, formatSelectionHint, formatSelectionSummary
} from '../labels.js';
import { filterRuns, matchesFilters } from '../derive/filters.js';
import { seededOffsets, seededShuffle } from '../derive/seeded-random.js';
import {
  computeAxisDomains, computeRunY, createAxisScale, createParallelAxes, findNearestRun
} from '../derive/parallel-axes.js';
import { selectRunsByIntervals } from '../derive/brush-selection.js';
import { summarizeSelection } from '../derive/selection-summary.js';
import { createLegend } from '../components/legend.js';
import { createTableView } from '../components/table-view.js';
import { createTooltip } from '../components/tooltip.js';
import { createAxesLayer } from './parallel-coordinates-axes.js';

const HEIGHT = 440;
const MARGIN = { top: 64, right: 64, bottom: 16, left: 96 };
const LINE_ALPHA = 0.15;
const SELECTED_ALPHA = 0.6;
const FOCUS_HALO_WIDTH = 4;
const HOVER_DISTANCE = 5;
const DRAW_ORDER_SEED = 20261027;
const JITTER_SEED = 12;
const FILTER_KEYS = ['models', 'repo', 'difficultyGroups'];

function setupCanvas(selection, width) {
  const ratio = window.devicePixelRatio || 1;
  const canvas = selection.node();
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(HEIGHT * ratio);
  selection.style('width', `${width}px`).style('height', `${HEIGHT}px`);
  const context = canvas.getContext('2d');
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  return context;
}

/**
 * One line per filtered run across eight axes. Reads filters, selection and focus;
 * writes selection (axis brushes, intersected) and focus (hover).
 */
export function createParallelCoordinates(container, { data, state, theme }) {
  const { runs, meta } = data;
  const axes = createParallelAxes(meta);
  const domains = computeAxisDomains(axes, runs);
  const scales = new Map(axes.map((axis) => [
    axis.id,
    createAxisScale(axis, domains.get(axis.id), [HEIGHT - MARGIN.bottom, MARGIN.top])
  ]));
  const offsets = seededOffsets(runs.map((run) => run.id), JITTER_SEED);
  const runY = new Map(runs.map((run) => [
    run.id,
    Object.fromEntries(axes.map((axis) => [
      axis.id,
      computeRunY(axis, scales.get(axis.id), run, offsets.get(run.id))
    ]))
  ]));
  const drawOrder = seededShuffle(runs, DRAW_ORDER_SEED);
  const modelLabels = new Map(meta.models.map((model) => [model.id, model.label]));
  const axisTitles = LABELS.parallel.axes;

  const formatValue = (axis, value) => (axis.kind === 'ordinal'
    ? meta.difficultyGroups[value].label
    : formatCount(value));

  let currentState = state.get();
  let visibleRuns = [];
  let order = axes.map((axis) => axis.id);
  let xById = new Map();
  let intervals = new Map();
  let ownSelection = null;
  let isDispatching = false;
  let brushFrame = null;
  let width = 0;

  const root = d3.select(container).classed('parallel-coordinates', true);
  const header = root.append('div').attr('class', 'view-header');
  const summary = header.append('p')
    .attr('class', 'view-header__summary')
    .attr('aria-live', 'polite');
  createLegend(header.node(), [
    { label: LABELS.result.resolved, color: theme.color.resolved, shape: 'line' },
    { label: LABELS.result.failed, color: theme.color.failed, shape: 'line' }
  ]);

  const plot = root.append('div')
    .attr('class', 'parallel-coordinates__plot')
    .style('height', `${HEIGHT}px`);
  const linesCanvas = plot.append('canvas').attr('aria-hidden', 'true');
  const focusCanvas = plot.append('canvas').attr('aria-hidden', 'true');
  const svg = plot.append('svg').attr('class', 'parallel-coordinates__overlay');
  const hitArea = svg.append('rect').attr('class', 'parallel-coordinates__hit-area');
  let linesContext = null;
  let focusContext = null;

  const tooltip = createTooltip();
  const table = createTableView(container, {
    id: 'parallel-coordinates-table',
    caption: LABELS.parallel.tableCaption,
    columns: [
      { label: LABELS.tableView.instance, value: (run) => run.instanceName },
      { label: LABELS.tableView.model, value: (run) => modelLabels.get(run.model) },
      { label: LABELS.tableView.result, value: (run) => formatResult(run.resolved) },
      ...axes.map((axis) => ({
        label: axisTitles[axis.id],
        numeric: axis.kind === 'log',
        value: (run) => formatValue(axis, axis.value(run))
      })),
      {
        label: LABELS.tableView.selected,
        value: (run) => (currentState.selection.has(run.id) ? LABELS.tableView.yes : LABELS.tableView.no)
      }
    ]
  });

  function traceRun(context, run, positions) {
    const ys = runY.get(run.id);
    context.beginPath();
    order.forEach((axisId, index) => {
      const x = positions.get(axisId);
      if (index === 0) {
        context.moveTo(x, ys[axisId]);
      } else {
        context.lineTo(x, ys[axisId]);
      }
    });
  }

  function drawLines(positions = xById) {
    const context = linesContext;
    const { selection } = currentState;
    context.clearRect(0, 0, width, HEIGHT);
    context.lineWidth = 1;
    const colorOf = (run) => (run.resolved ? theme.color.resolved : theme.color.failed);

    if (selection.size === 0) {
      context.globalAlpha = LINE_ALPHA;
      for (const run of visibleRuns) {
        traceRun(context, run, positions);
        context.strokeStyle = colorOf(run);
        context.stroke();
      }
      return;
    }

    context.globalAlpha = 1;
    context.strokeStyle = theme.color.grid;
    for (const run of visibleRuns) {
      if (!selection.has(run.id)) {
        traceRun(context, run, positions);
        context.stroke();
      }
    }
    context.globalAlpha = SELECTED_ALPHA;
    for (const run of visibleRuns) {
      if (selection.has(run.id)) {
        traceRun(context, run, positions);
        context.strokeStyle = colorOf(run);
        context.stroke();
      }
    }
  }

  function drawFocus(positions = xById) {
    const context = focusContext;
    context.clearRect(0, 0, width, HEIGHT);
    const run = data.runById.get(currentState.focus);
    if (!run || !matchesFilters(run, currentState)) {
      return;
    }
    traceRun(context, run, positions);
    context.globalAlpha = 1;
    context.lineJoin = 'round';
    context.strokeStyle = theme.color.surface;
    context.lineWidth = FOCUS_HALO_WIDTH;
    context.stroke();
    context.strokeStyle = theme.color.text;
    context.lineWidth = theme.size.lineWidth;
    context.stroke();
  }

  function renderSummary() {
    const stats = summarizeSelection(visibleRuns, currentState.selection);
    summary.text(stats.selectedCount > 0 ? formatSelectionSummary(stats) : formatSelectionHint(stats, LABELS.parallel));
  }

  function dispatchBrushSelection() {
    isDispatching = true;
    if (intervals.size === 0) {
      state.dispatch({ type: 'clearSelection' });
    } else {
      state.dispatch({ type: 'setSelection', runIds: selectRunsByIntervals(visibleRuns, axes, intervals) });
    }
    isDispatching = false;
    ownSelection = state.get().selection;
  }

  const axesLayer = createAxesLayer(svg, {
    axes,
    scales,
    titles: axisTitles,
    top: MARGIN.top,
    bottom: HEIGHT - MARGIN.bottom,
    formatTick: formatValue,
    onBrush(nextIntervals) {
      intervals = nextIntervals;
      if (brushFrame === null) {
        // at most one dispatch per frame keeps live brushing smooth for every subscribed view
        brushFrame = requestAnimationFrame(() => {
          brushFrame = null;
          dispatchBrushSelection();
        });
      }
    },
    onAxisDrag(dragOrder, positions) {
      order = dragOrder;
      drawLines(positions);
      drawFocus(positions);
    },
    onReorder(nextOrder) {
      order = nextOrder;
      layout();
    }
  });

  function layout() {
    const slots = d3.scalePoint().domain(order).range([MARGIN.left, width - MARGIN.right]);
    xById = new Map(order.map((axisId) => [axisId, slots(axisId)]));
    axesLayer.render({ order, xById, slots: order.map((axisId) => slots(axisId)) });
    drawLines();
    drawFocus();
  }

  function resize(nextWidth) {
    width = nextWidth;
    linesContext = setupCanvas(linesCanvas, width);
    focusContext = setupCanvas(focusCanvas, width);
    svg.attr('width', width).attr('height', HEIGHT);
    hitArea.attr('width', width).attr('height', HEIGHT);
    layout();
  }

  function nearestRunAt(event) {
    const [x, y] = d3.pointer(event, svg.node());
    const xs = order.map((axisId) => xById.get(axisId));
    const lines = visibleRuns.map((run) => ({ id: run.id, ys: order.map((axisId) => runY.get(run.id)[axisId]) }));
    return findNearestRun(lines, xs, x, y, HOVER_DISTANCE);
  }

  function showRunTooltip(event, run) {
    tooltip.show(event, {
      title: run.instanceName,
      rows: [
        { label: LABELS.tableView.model, value: modelLabels.get(run.model) },
        { label: LABELS.tableView.result, value: formatResult(run.resolved) },
        ...axes.map((axis) => ({ label: axisTitles[axis.id], value: formatValue(axis, axis.value(run)) }))
      ]
    });
  }

  hitArea
    .on('pointermove', (event) => {
      const runId = nearestRunAt(event);
      state.dispatch({ type: 'setFocus', runId });
      if (runId === null) {
        tooltip.hide();
      } else {
        showRunTooltip(event, data.runById.get(runId));
      }
    })
    .on('pointerleave', () => {
      tooltip.hide();
      state.dispatch({ type: 'setFocus', runId: null });
    })
    .on('click', () => {
      intervals = new Map();
      axesLayer.clearBrushes();
      dispatchBrushSelection();
    });

  function update(nextState, changedKeys) {
    currentState = nextState;
    const filtersChanged = changedKeys.some((key) => FILTER_KEYS.includes(key));
    const selectionChanged = changedKeys.includes('selection');

    if (filtersChanged) {
      visibleRuns = filterRuns(drawOrder, currentState);
      if (intervals.size > 0) {
        // widening a filter must bring back runs inside the brushes; dispatch after this notification
        queueMicrotask(dispatchBrushSelection);
      }
    } else if (selectionChanged && !isDispatching && currentState.selection !== ownSelection) {
      intervals = new Map();
      axesLayer.clearBrushes();
    }

    if (filtersChanged || selectionChanged) {
      drawLines();
      renderSummary();
      table.update(filterRuns(runs, currentState));
    }
    if (filtersChanged || changedKeys.includes('focus')) {
      drawFocus();
    }
  }

  visibleRuns = filterRuns(drawOrder, currentState);
  resize(container.clientWidth);
  renderSummary();
  table.update(filterRuns(runs, currentState));

  new ResizeObserver(([entry]) => {
    const nextWidth = Math.floor(entry.contentRect.width);
    if (nextWidth > 0 && nextWidth !== width) {
      resize(nextWidth);
    }
  }).observe(container);

  return { update };
}
