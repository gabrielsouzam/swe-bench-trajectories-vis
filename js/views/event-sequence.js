import {
  LABELS, formatBlockHeader, formatCommandPosition, formatCount, formatResult, formatSampleNotice,
  formatSequenceRowAria, formatSequenceRowLabel, formatSequenceSummary
} from '../labels.js';
import { MODEL_ORDER, loadCommandBlock } from '../data.js';
import {
  LABEL_WIDTH, buildSequenceBlocks, computeReservedHeight, computeSequenceLayout, countCommandsByStage, findCellAt,
  sampleRuns
} from '../derive/event-sequence.js';
import { createLegend } from '../components/legend.js';
import { createTableView } from '../components/table-view.js';
import { createTooltip } from '../components/tooltip.js';
import { createSequenceMarks } from './event-sequence-marks.js';

const MAX_SEQUENCE_ROWS = 50;
const SAMPLE_SEED = 61;
const LABEL_GAP = 8;
const AXIS_TICKS = 10;
const FOCUS_INSET = 1;
// d3 axis default: 6 px tick plus 3 px padding, so the title shares the tick labels' baseline
const AXIS_LABEL_Y = -9;

/**
 * One row per selected run, one rectangle per command colored by stage. Reads selection and focus;
 * writes focus (hover) and clears the selection on a background click.
 */
export function createEventSequence(container, { data, state, theme }) {
  const { meta, models, runById, sequences } = data;
  const labels = LABELS.sequence;
  const modelLabels = new Map(models.map((model) => [model.id, model.label]));
  const stageLabels = new Map(meta.stages.map((stage) => [stage.id, stage.label]));

  let currentState = state.get();
  let sampleIndex = 0;
  let expandedRunId = null;
  let selectedRuns = [];
  let blocks = [];
  let layout = null;
  let width = 0;
  let hovered = null;
  let lastPointerEvent = null;
  const commandsByRun = new Map();
  const commandRequests = new Map();

  const root = d3.select(container).classed('event-sequence', true);
  const header = root.append('div').attr('class', 'view-header');
  const status = header.append('div').attr('class', 'event-sequence__status').attr('aria-live', 'polite');
  const summary = status.append('p').attr('class', 'view-header__summary');
  const sampleBar = status.append('p').attr('class', 'event-sequence__sample');
  const sampleNotice = sampleBar.append('span');
  sampleBar.append('button')
    .attr('type', 'button')
    .attr('class', 'event-sequence__resample')
    .text(labels.resample)
    .on('click', () => {
      sampleIndex += 1;
      rebuild();
    });
  const legend = header.append('div').attr('class', 'event-sequence__legend');
  createLegend(legend.node(), [
    ...meta.stages.map((stage) => ({ label: stage.label, color: theme.color.stage[stage.id], shape: 'square' })),
    { label: labels.errorLegend, color: theme.color.text, shape: 'triangle' }
  ]);

  // fixed height for both states: the sequence sits above the heatmap, whose column click fills it
  const frame = root.append('div')
    .attr('class', 'event-sequence__frame')
    .style('height', `${computeReservedHeight(MAX_SEQUENCE_ROWS)}px`);
  const instruction = frame.append('p').attr('class', 'event-sequence__instruction').text(labels.instruction);
  const plot = frame.append('div').attr('class', 'event-sequence__plot');
  const canvas = plot.append('canvas').attr('class', 'event-sequence__canvas').attr('aria-hidden', 'true');
  const svg = plot.append('svg')
    .attr('class', 'event-sequence__svg')
    .attr('role', 'group')
    .attr('aria-label', labels.ariaLabel);
  const hitArea = svg.append('rect').attr('class', 'event-sequence__hit-area');
  const passiveLayer = () => svg.append('g').attr('class', 'event-sequence__passive').attr('aria-hidden', 'true');
  const laneLayer = passiveLayer();
  const marks = createSequenceMarks({ canvas, group: passiveLayer() }, theme);
  const axisLayer = passiveLayer().classed('event-sequence__axis', true);
  const headerLayer = passiveLayer();
  const rowLayer = svg.append('g');
  const focusOutline = svg.append('rect').attr('class', 'event-sequence__focus');

  const tooltip = createTooltip();
  const tableLabels = labels.table;
  const table = createTableView(container, {
    id: 'event-sequence-table',
    caption: tableLabels.caption,
    columns: [
      { label: LABELS.tableView.instance, value: (run) => run.instanceName },
      { label: LABELS.tableView.model, value: (run) => modelLabels.get(run.model) },
      { label: LABELS.tableView.result, value: (run) => formatResult(run.resolved) },
      { label: tableLabels.commands, numeric: true, value: (run) => formatCount(run.commands) },
      { label: tableLabels.failedCommands, numeric: true, value: (run) => formatCount(run.failedCommands) },
      ...meta.stages.map((stage) => ({
        label: stage.label,
        numeric: true,
        value: (run) => formatCount(countCommandsByStage(run, meta.categories).get(stage.id) ?? 0)
      }))
    ]
  });

  hitArea
    .on('pointermove', (event) => handlePointer(event))
    .on('pointerleave', () => {
      hideCommand();
      state.dispatch({ type: 'setFocus', runId: null });
    })
    .on('click', (event) => {
      const hit = findCellAt(layout, ...d3.pointer(event, svg.node()));
      if (hit) {
        toggleRow(hit.row.runId);
      } else {
        state.dispatch({ type: 'clearSelection' });
      }
    });

  function requestCommands(runId) {
    if (commandsByRun.has(runId) || commandRequests.has(runId)) {
      return;
    }
    const request = loadCommandBlock(runId)
      .then((block) => {
        commandsByRun.set(runId, block.runs[runId - block.firstRun]);
      })
      .catch(() => {
        commandsByRun.set(runId, null);
      })
      .finally(() => {
        commandRequests.delete(runId);
        if (hovered?.runId === runId) {
          showCommand(lastPointerEvent, hovered);
        }
      });
    commandRequests.set(runId, request);
  }

  function describeCommand(cell) {
    const commands = commandsByRun.get(cell.runId);
    if (commands === undefined) {
      return { returnCode: labels.tooltip.loading, text: labels.tooltip.loading };
    }
    if (commands === null) {
      return { returnCode: labels.tooltip.unavailable, text: labels.tooltip.unavailable };
    }
    const [text, returnCode] = commands[cell.position];
    return { returnCode: returnCode === null ? labels.tooltip.noCode : formatCount(returnCode), text };
  }

  function showCommand(event, cell) {
    const run = runById.get(cell.runId);
    const { returnCode, text } = describeCommand(cell);
    tooltip.show(event, {
      title: meta.categories[cell.category].label,
      rows: [
        { label: labels.tooltip.position, value: formatCommandPosition(cell.position + 1, run.commands) },
        { label: labels.tooltip.stage, value: stageLabels.get(cell.stage) },
        { label: labels.tooltip.returnCode, value: returnCode }
      ],
      note: text
    });
  }

  function hideCommand() {
    hovered = null;
    tooltip.hide();
  }

  function handlePointer(event) {
    lastPointerEvent = event;
    const hit = findCellAt(layout, ...d3.pointer(event, svg.node()));
    state.dispatch({ type: 'setFocus', runId: hit ? hit.row.runId : null });
    if (!hit?.cell) {
      hideCommand();
      return;
    }
    hovered = hit.cell;
    requestCommands(hit.cell.runId);
    showCommand(event, hit.cell);
  }

  function toggleRow(runId) {
    expandedRunId = expandedRunId === runId ? null : runId;
    hideCommand();
    render();
  }

  function renderAxis() {
    const scale = d3.scaleLinear().domain(layout.axis.domain).range(layout.axis.range);
    const ticks = scale.ticks(AXIS_TICKS).filter((tick) => Number.isInteger(tick) && tick >= 1);
    axisLayer.attr('transform', `translate(0,${layout.axis.y})`)
      .call(d3.axisTop(scale).tickValues(ticks).tickFormat(formatCount).tickSizeOuter(0));
    axisLayer.selectAll('.tick text').classed('text-halo', true);
    axisLayer.selectAll('.event-sequence__axis-title')
      .data([labels.axis])
      .join('text')
      .attr('class', 'event-sequence__axis-title')
      .attr('x', LABEL_WIDTH - LABEL_GAP)
      .attr('y', AXIS_LABEL_Y)
      .text((text) => text);
  }

  function renderLanes() {
    const lanes = layout.rows.flatMap((row) => row.lanes.map((lane) => ({ ...lane, key: `${row.runId}-${lane.category}` })));
    laneLayer.selectAll('line')
      .data(lanes, (lane) => lane.key)
      .join('line')
      .attr('class', 'event-sequence__lane')
      .attr('x1', layout.plotLeft)
      .attr('x2', layout.plotRight)
      .attr('y1', (lane) => lane.centerY)
      .attr('y2', (lane) => lane.centerY);
  }

  function renderRows() {
    const rows = rowLayer.selectAll('.event-sequence__row')
      .data(layout.rows, (row) => row.runId)
      .join((enter) => {
        const group = enter.append('g')
          .attr('class', 'event-sequence__row')
          .attr('tabindex', 0)
          .attr('role', 'button')
          .on('click', (event, row) => toggleRow(row.runId))
          .on('keydown', (event, row) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              toggleRow(row.runId);
            }
          })
          .on('pointerenter focus', (event, row) => state.dispatch({ type: 'setFocus', runId: row.runId }))
          .on('pointerleave blur', () => state.dispatch({ type: 'setFocus', runId: null }));
        group.append('rect').attr('class', 'event-sequence__row-target');
        group.append('text').attr('class', 'event-sequence__row-label');
        return group;
      });

    rows.each(function labelRow(row) {
      const rowLabel = formatSequenceRowLabel(row.run.instanceName, row.run.model);
      const group = d3.select(this)
        .attr('aria-expanded', String(row.expanded))
        .attr('aria-label', formatSequenceRowAria(rowLabel, row.run, row.expanded));
      group.select('rect')
        .attr('x', 0)
        .attr('y', row.y)
        .attr('width', LABEL_WIDTH - LABEL_GAP / 2)
        .attr('height', row.height);
      group.select('.event-sequence__row-label')
        .attr('x', LABEL_WIDTH - LABEL_GAP)
        .attr('y', row.labelY)
        .text(rowLabel);
      group.selectAll('.event-sequence__lane-label')
        .data(row.lanes)
        .join('text')
        .attr('class', 'event-sequence__lane-label')
        .attr('x', LABEL_WIDTH - LABEL_GAP)
        .attr('y', (lane) => lane.centerY)
        .text((lane) => meta.categories[lane.category].label);
    });
  }

  function renderHeaders() {
    headerLayer.selectAll('text')
      .data(layout.headers, (header) => header.result)
      .join('text')
      .attr('class', 'event-sequence__block-header')
      .attr('x', 0)
      .attr('y', (header) => header.y)
      .text((header) => formatBlockHeader(header.result, header.shown, header.total));
  }

  function renderFocus() {
    const row = layout?.rows.find((candidate) => candidate.runId === currentState.focus);
    focusOutline.attr('visibility', row ? 'visible' : 'hidden');
    if (row) {
      focusOutline
        .attr('x', FOCUS_INSET)
        .attr('y', row.y)
        .attr('width', layout.plotRight + LABEL_GAP / 2 - FOCUS_INSET)
        .attr('height', row.height - FOCUS_INSET);
    }
  }

  function render() {
    const hasSelection = selectedRuns.length > 0;
    instruction.property('hidden', hasSelection);
    plot.property('hidden', !hasSelection);
    summary.text(hasSelection ? formatSequenceSummary(selectedRuns.length) : '');
    const shownCount = d3.sum(blocks, (block) => block.rows.length);
    sampleBar.style('visibility', shownCount === selectedRuns.length ? 'hidden' : null);
    sampleNotice.text(formatSampleNotice(shownCount, selectedRuns.length));
    table.update(blocks.flatMap((block) => block.rows.map((row) => row.run)));
    if (!hasSelection || width === 0) {
      layout = null;
      return;
    }

    // the plot reserves a scrollbar gutter, so its inner width is what the rows can use
    const plotWidth = plot.node().clientWidth || width;
    layout = computeSequenceLayout(blocks, { width: plotWidth, expandedRunId, categoryCount: meta.categories.length });
    svg.attr('width', layout.width).attr('height', layout.height);
    hitArea.attr('width', layout.width).attr('height', layout.height);
    marks.draw(layout);
    renderAxis();
    renderLanes();
    renderHeaders();
    renderRows();
    renderFocus();
  }

  function rebuild() {
    const shownRuns = sampleRuns(selectedRuns, MAX_SEQUENCE_ROWS, SAMPLE_SEED + sampleIndex);
    blocks = buildSequenceBlocks(selectedRuns, shownRuns, { sequences, categories: meta.categories, modelOrder: MODEL_ORDER });
    if (!shownRuns.some((run) => run.id === expandedRunId)) {
      expandedRunId = null;
    }
    hideCommand();
    render();
  }

  function update(nextState, changedKeys) {
    currentState = nextState;
    if (changedKeys.includes('selection')) {
      selectedRuns = [...currentState.selection].map((runId) => runById.get(runId));
      sampleIndex = 0;
      rebuild();
    } else if (changedKeys.includes('focus')) {
      renderFocus();
    }
  }

  width = container.clientWidth;
  update(currentState, ['selection']);

  new ResizeObserver(([entry]) => {
    const nextWidth = Math.floor(entry.contentRect.width);
    if (nextWidth > 0 && nextWidth !== width) {
      width = nextWidth;
      render();
    }
  }).observe(container);

  return { update };
}
