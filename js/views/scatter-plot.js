import {
  LABELS, formatCount, formatResult, formatScatterMedians, formatSelectionHint, formatSelectionSummary
} from '../labels.js';
import { MODEL_ORDER } from '../data.js';
import { filterRuns, matchesFilters } from '../derive/filters.js';
import { seededShuffle } from '../derive/seeded-random.js';
import { computeJitter, computeOutcomeMedians, selectRunsInRect } from '../derive/scatter-points.js';
import { summarizeSelection } from '../derive/selection-summary.js';
import { createLegend } from '../components/legend.js';
import { createTableView } from '../components/table-view.js';
import { createTooltip } from '../components/tooltip.js';
import { createScatterPanel } from './scatter-plot-panel.js';

const JITTER_SEED_X = 31;
const JITTER_SEED_Y = 47;
// same seed as the parallel coordinates, so both views stack runs in the same order
const DRAW_ORDER_SEED = 20261027;
const FILTER_KEYS = ['models', 'repo', 'difficultyGroups'];

/**
 * Steps × failed commands, one panel per model in the fixed order (P2). Reads filters, selection and
 * focus; writes selection (one rectangle brush at a time, across panels) and focus (hover).
 */
export function createScatterPlot(container, { data, state, theme }) {
  const { runs, meta, models } = data;
  const labels = LABELS.scatter;
  const modelLabels = new Map(models.map((model) => [model.id, model.label]));
  const positions = computeJitter(runs, JITTER_SEED_X, JITTER_SEED_Y);
  const drawOrder = seededShuffle(runs, DRAW_ORDER_SEED);
  const drawRank = new Map(drawOrder.map((run, index) => [run.id, index]));
  const modelRank = (run) => MODEL_ORDER.indexOf(run.model);
  const tableOrder = runs.slice().sort((a, b) => d3.ascending(modelRank(a), modelRank(b))
    || d3.ascending(a.instanceName, b.instanceName));
  const difficultyLabel = (run) => meta.difficultyGroups[run.difficultyGroup].label;

  let currentState = state.get();
  let visibleRuns = [];
  let brushed = null;
  let ownSelection = null;
  let isDispatching = false;
  let isBrushing = false;
  let brushFrame = null;

  const root = d3.select(container).classed('scatter-plot', true);
  const header = root.append('div').attr('class', 'view-header');
  const summary = header.append('p')
    .attr('class', 'view-header__summary')
    .attr('aria-live', 'polite');
  createLegend(header.node(), [
    { label: LABELS.result.resolved, color: theme.color.resolved, shape: 'circle' },
    { label: LABELS.result.failed, color: theme.color.failed, shape: 'circle' },
    { label: labels.legend.medianResolved, color: theme.color.text, shape: 'plus' },
    { label: labels.legend.medianFailed, color: theme.color.text, shape: 'cross' }
  ]);

  const panelGrid = root.append('div').attr('class', 'scatter-plot__panels');

  const tooltip = createTooltip();
  const tableLabels = labels.table;
  const table = createTableView(container, {
    id: 'scatter-plot-table',
    caption: tableLabels.caption,
    columns: [
      { label: LABELS.tableView.instance, value: (run) => run.instanceName },
      { label: LABELS.tableView.model, value: (run) => modelLabels.get(run.model) },
      { label: LABELS.tableView.result, value: (run) => formatResult(run.resolved) },
      { label: tableLabels.steps, numeric: true, value: (run) => formatCount(run.steps) },
      { label: tableLabels.commands, numeric: true, value: (run) => formatCount(run.commands) },
      { label: tableLabels.failedCommands, numeric: true, value: (run) => formatCount(run.failedCommands) },
      { label: tableLabels.difficulty, value: difficultyLabel },
      {
        label: LABELS.tableView.selected,
        value: (run) => (currentState.selection.has(run.id) ? LABELS.tableView.yes : LABELS.tableView.no)
      }
    ]
  });

  function showRunTooltip(event, run) {
    tooltip.show(event, {
      title: run.instanceName,
      rows: [
        { label: LABELS.tableView.model, value: modelLabels.get(run.model) },
        { label: LABELS.tableView.result, value: formatResult(run.resolved) },
        { label: labels.tooltip.steps, value: formatCount(run.steps) },
        { label: labels.tooltip.commands, value: formatCount(run.commands) },
        { label: labels.tooltip.failedCommands, value: formatCount(run.failedCommands) },
        { label: labels.tooltip.difficulty, value: difficultyLabel(run) }
      ]
    });
  }

  function dispatchBrushSelection() {
    isDispatching = true;
    if (brushed === null) {
      state.dispatch({ type: 'clearSelection' });
    } else {
      const panelRuns = visibleRuns.filter((run) => run.model === brushed.model);
      state.dispatch({ type: 'setSelection', runIds: selectRunsInRect(panelRuns, positions, brushed.rect) });
    }
    isDispatching = false;
    ownSelection = state.get().selection;
  }

  function scheduleDispatch() {
    if (brushFrame === null) {
      // at most one dispatch per frame keeps live brushing smooth for every subscribed view
      brushFrame = requestAnimationFrame(() => {
        brushFrame = null;
        dispatchBrushSelection();
      });
    }
  }

  const callbacks = {
    onBrushStart(model) {
      isBrushing = true;
      tooltip.hide();
      state.dispatch({ type: 'setFocus', runId: null });
      for (const panel of panels) {
        if (panel.model !== model) {
          panel.clearBrush();
        }
      }
    },
    onBrush(model, rect, isEnd) {
      brushed = rect ? { model, rect } : null;
      if (isEnd) {
        isBrushing = false;
      }
      scheduleDispatch();
    },
    onHover(event, runId) {
      if (isBrushing) {
        return;
      }
      state.dispatch({ type: 'setFocus', runId });
      if (runId === null) {
        tooltip.hide();
      } else {
        showRunTooltip(event, data.runById.get(runId));
      }
    },
    onLeave() {
      if (isBrushing) {
        return;
      }
      tooltip.hide();
      state.dispatch({ type: 'setFocus', runId: null });
    }
  };

  const panels = models.map((model) => createScatterPanel(panelGrid.node(), {
    model: model.id,
    title: model.label,
    theme,
    positions,
    drawRank,
    callbacks
  }));

  function isModelFilteredOut(model) {
    return currentState.models.size > 0 && !currentState.models.has(model);
  }

  function panelStatus(model, panelRuns) {
    if (isModelFilteredOut(model)) {
      return 'outOfFilter';
    }
    return panelRuns.length === 0 ? 'noRuns' : 'ok';
  }

  function renderPanels() {
    const byModel = d3.group(visibleRuns, (run) => run.model);
    const medians = computeOutcomeMedians(visibleRuns, MODEL_ORDER);
    for (const panel of panels) {
      const panelRuns = byModel.get(panel.model) ?? [];
      const status = panelStatus(panel.model, panelRuns);
      panel.render({
        runs: panelRuns,
        medians: medians.get(panel.model),
        status,
        medianText: status === 'ok' ? formatScatterMedians(medians.get(panel.model)) : ''
      });
    }
  }

  function recolorPanels() {
    for (const panel of panels) {
      panel.recolor(currentState.selection);
    }
  }

  function renderFocus() {
    const run = data.runById.get(currentState.focus);
    const shown = run && matchesFilters(run, currentState) ? run : null;
    for (const panel of panels) {
      panel.showFocus(shown && shown.model === panel.model ? shown : null);
    }
  }

  function renderSummary() {
    const stats = summarizeSelection(visibleRuns, currentState.selection);
    summary.text(stats.selectedCount > 0 ? formatSelectionSummary(stats) : formatSelectionHint(stats, labels));
  }

  function clearOwnBrush() {
    if (brushed !== null) {
      panels.find((panel) => panel.model === brushed.model).clearBrush();
      brushed = null;
    }
  }

  function update(nextState, changedKeys) {
    currentState = nextState;
    const filtersChanged = changedKeys.some((key) => FILTER_KEYS.includes(key));
    const selectionChanged = changedKeys.includes('selection');

    if (filtersChanged) {
      visibleRuns = filterRuns(drawOrder, currentState);
      if (brushed !== null) {
        if (isModelFilteredOut(brushed.model)) {
          clearOwnBrush();
        }
        // widening a filter must bring back runs inside the rectangle; dispatch after this notification
        queueMicrotask(dispatchBrushSelection);
      }
      renderPanels();
    } else if (selectionChanged && !isDispatching && currentState.selection !== ownSelection) {
      clearOwnBrush();
    }

    if (filtersChanged || selectionChanged) {
      recolorPanels();
      renderSummary();
      table.update(filterRuns(tableOrder, currentState));
    }
    if (filtersChanged || changedKeys.includes('focus')) {
      renderFocus();
    }
  }

  visibleRuns = filterRuns(drawOrder, currentState);
  renderPanels();
  recolorPanels();
  renderSummary();
  table.update(filterRuns(tableOrder, currentState));

  return { update };
}
