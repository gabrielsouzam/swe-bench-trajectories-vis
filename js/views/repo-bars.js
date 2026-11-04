import {
  LABELS, MODEL_SHORT_LABELS, formatCount, formatInterval, formatOverallRateLabel, formatPercent,
  formatRepoBarSentence, formatRepoBarTitle, formatRepoLabelCursor, formatResolvedOf, formatSmallReposNote
} from '../labels.js';
import { MODEL_ORDER } from '../data.js';
import { filterRuns } from '../derive/filters.js';
import {
  MIN_CHART_INSTANCES, computeModelRates, computeRepoOrder, computeRepoRates, splitReposByMinInstances
} from '../derive/repo-rates.js';
import { BAR_HEIGHT, REPO_LABEL_WIDTH, computeRepoBarsLayout } from '../derive/repo-bars-layout.js';
import { createLegend } from '../components/legend.js';
import { createTableView } from '../components/table-view.js';
import { createTooltip } from '../components/tooltip.js';
import { createRepoBarMarks } from './repo-bars-marks.js';

const NO_FILTERS = { models: new Set(), repo: null, difficultyGroups: new Set() };

/**
 * Resolution rate per repo and model (P1). Recomputes with the difficulty filter only; the model and
 * repo filters highlight instead of removing. Writes models and repo; never writes focus.
 */
export function createRepoBars(container, { data, state, theme }) {
  const { runs, repos, models, meta } = data;
  const labels = LABELS.repoBars;
  const modelLabels = new Map(models.map((model) => [model.id, model.label]));
  const { charted, noted } = splitReposByMinInstances(repos, MIN_CHART_INSTANCES);
  const chartedIds = charted.map((repo) => repo.id);
  const chartedSet = new Set(chartedIds);
  const repoOrder = computeRepoOrder(runs.filter((run) => chartedSet.has(run.repo)), chartedIds, MODEL_ORDER);

  let currentState = state.get();
  let groups = [];
  let modelRates = new Map();
  let layout = null;
  let width = 0;
  let barCursor = null;
  let repoCursor = null;

  const root = d3.select(container).classed('repo-bars', true);
  const header = root.append('div').attr('class', 'view-header');
  header.append('p').attr('class', 'view-header__summary').text(labels.hint);
  createLegend(header.node(), [
    { label: labels.legend.overall, color: theme.color.text, shape: 'tick' },
    { label: labels.legend.interval, color: theme.color.textSecondary, shape: 'line' }
  ]);
  const emptyMessage = root.append('p').attr('class', 'view-header__summary').property('hidden', true)
    .text(labels.noRuns);

  const svg = root.append('svg').attr('class', 'repo-bars__svg');
  const marks = createRepoBarMarks(svg, theme);
  marks.barLayer.attr('tabindex', 0).attr('role', 'group').attr('aria-label', labels.ariaLabel);
  marks.repoLayer.attr('tabindex', 0).attr('role', 'group').attr('aria-label', labels.repoAriaLabel);
  root.append('p').attr('class', 'repo-bars__note').text(formatSmallReposNote(noted, MIN_CHART_INSTANCES));
  const announcer = root.append('p').attr('class', 'visually-hidden').attr('aria-live', 'polite');

  const tooltip = createTooltip();
  const tableLabels = labels.table;
  const table = createTableView(container, {
    id: 'repo-bars-table',
    caption: tableLabels.caption,
    columns: [
      { label: tableLabels.repo, value: (bar) => bar.repo },
      { label: LABELS.tableView.model, value: (bar) => MODEL_SHORT_LABELS[bar.model] },
      { label: tableLabels.resolved, numeric: true, value: (bar) => formatCount(bar.resolved) },
      { label: tableLabels.instances, numeric: true, value: (bar) => formatCount(bar.n) },
      { label: tableLabels.rate, numeric: true, value: (bar) => formatPercent(bar.rate) },
      { label: tableLabels.lower, numeric: true, value: (bar) => formatPercent(bar.lower) },
      { label: tableLabels.upper, numeric: true, value: (bar) => formatPercent(bar.upper) },
      { label: tableLabels.overall, numeric: true, value: (bar) => formatPercent(modelRates.get(bar.model)) },
      {
        label: tableLabels.highlighted,
        value: (bar) => (emphasisOf(bar) === 'active' ? LABELS.tableView.yes : LABELS.tableView.no)
      }
    ]
  });

  function hasHighlight() {
    return currentState.models.size > 0 || currentState.repo !== null;
  }

  function isActive(bar) {
    return (currentState.models.size === 0 || currentState.models.has(bar.model))
      && (currentState.repo === null || currentState.repo === bar.repo);
  }

  function emphasisOf(bar) {
    if (!hasHighlight()) {
      return 'neutral';
    }
    return isActive(bar) ? 'active' : 'dimmed';
  }

  function overallLabel() {
    const difficultyLabels = [...currentState.difficultyGroups].sort((a, b) => a - b)
      .map((index) => meta.difficultyGroups[index].label);
    return formatOverallRateLabel(difficultyLabels);
  }

  function showBarTooltip(event, bar) {
    tooltip.show(event, {
      title: formatRepoBarTitle(modelLabels.get(bar.model), bar.repo),
      rows: [
        { label: labels.tooltip.resolved, value: formatResolvedOf(bar.resolved, bar.n, bar.rate) },
        { label: labels.tooltip.interval, value: formatInterval(bar.lower, bar.upper) },
        { label: overallLabel(), value: formatPercent(modelRates.get(bar.model)) }
      ]
    });
  }

  function isBarFilter(bar) {
    const { models: modelFilter, repo } = currentState;
    return modelFilter.size === 1 && modelFilter.has(bar.model) && repo === bar.repo;
  }

  function clickBar(bar) {
    state.dispatch(isBarFilter(bar)
      ? { type: 'setModelsAndRepo', models: [], repo: null }
      : { type: 'setModelsAndRepo', models: [bar.model], repo: bar.repo });
  }

  function toggleRepo(repo) {
    state.dispatch({ type: 'setRepo', repo: currentState.repo === repo ? null : repo });
  }

  function pointAt(box) {
    const rect = svg.node().getBoundingClientRect();
    return { clientX: rect.left + box.x + box.width, clientY: rect.top + box.y + box.height };
  }

  function barBox(bar) {
    return { x: layout.plotLeft, y: bar.y, width: layout.x(Math.max(bar.upper, bar.rate)) - layout.plotLeft, height: BAR_HEIGHT };
  }

  function groupBox(group) {
    const label = marks.repoLayer.selectAll('text').filter((item) => item.repo === group.repo).node();
    const textWidth = label ? label.getComputedTextLength() : REPO_LABEL_WIDTH;
    return { x: 0, y: group.y + group.height / 2 - BAR_HEIGHT / 2, width: textWidth, height: BAR_HEIGHT };
  }

  function findBar(cursor) {
    return cursor && layout ? layout.bars.find((bar) => bar.repo === cursor.repo && bar.model === cursor.model) : null;
  }

  function findGroup(repo) {
    return repo && layout ? layout.groups.find((group) => group.repo === repo) : null;
  }

  function showBarCursor() {
    const bar = findBar(barCursor);
    if (!bar) {
      barCursor = null;
      marks.showOutline(null);
      tooltip.hide();
      return;
    }
    const box = barBox(bar);
    marks.showOutline(box);
    showBarTooltip(pointAt(box), bar);
    announcer.text(formatRepoBarSentence({
      modelLabel: modelLabels.get(bar.model),
      bar,
      overallLabel: overallLabel(),
      overallRate: modelRates.get(bar.model),
      emphasis: emphasisOf(bar),
      isFiltered: isBarFilter(bar)
    }));
  }

  function showRepoCursor() {
    const group = findGroup(repoCursor);
    if (!group) {
      repoCursor = null;
      marks.showOutline(null);
      return;
    }
    marks.showOutline(groupBox(group));
    announcer.text(formatRepoLabelCursor(group.repo, group.n, currentState.repo === group.repo));
  }

  function moveIndex(key, index, length) {
    const moves = {
      ArrowUp: () => Math.max(0, index - 1),
      ArrowDown: () => Math.min(length - 1, index + 1),
      Home: () => 0,
      End: () => length - 1
    };
    return moves[key] ? moves[key]() : null;
  }

  marks.barLayer
    .on('pointermove', (event) => {
      const node = event.target.closest('.repo-bars__bar');
      if (node) {
        showBarTooltip(event, d3.select(node).datum());
      }
    })
    .on('pointerleave', () => tooltip.hide())
    .on('click', (event) => {
      const node = event.target.closest('.repo-bars__bar');
      if (node) {
        clickBar(d3.select(node).datum());
      }
    })
    .on('keydown', (event) => {
      if (!layout || layout.bars.length === 0) {
        return;
      }
      const current = barCursor ? layout.bars.indexOf(findBar(barCursor)) : -1;
      const next = moveIndex(event.key, current, layout.bars.length);
      if (next !== null) {
        event.preventDefault();
        const bar = layout.bars[next];
        barCursor = { repo: bar.repo, model: bar.model };
        showBarCursor();
      } else if ((event.key === 'Enter' || event.key === ' ') && findBar(barCursor)) {
        event.preventDefault();
        clickBar(findBar(barCursor));
      }
    })
    .on('focus', (event) => {
      // keyboard focus lands on the first bar; a pointer click keeps its own target
      if (!barCursor && layout && layout.bars.length > 0 && event.target.matches(':focus-visible')) {
        barCursor = { repo: layout.bars[0].repo, model: layout.bars[0].model };
        showBarCursor();
      }
    })
    .on('blur', () => {
      barCursor = null;
      marks.showOutline(null);
      tooltip.hide();
    });

  marks.repoLayer
    .on('click', (event) => {
      const node = event.target.closest('text');
      if (node) {
        toggleRepo(d3.select(node).datum().repo);
      }
    })
    .on('keydown', (event) => {
      if (!layout || layout.groups.length === 0) {
        return;
      }
      const current = repoCursor ? layout.groups.indexOf(findGroup(repoCursor)) : -1;
      const next = moveIndex(event.key, current, layout.groups.length);
      if (next !== null) {
        event.preventDefault();
        repoCursor = layout.groups[next].repo;
        showRepoCursor();
      } else if ((event.key === 'Enter' || event.key === ' ') && findGroup(repoCursor)) {
        event.preventDefault();
        toggleRepo(repoCursor);
      }
    })
    .on('focus', (event) => {
      if (!repoCursor && layout && layout.groups.length > 0 && event.target.matches(':focus-visible')) {
        repoCursor = layout.groups[0].repo;
        showRepoCursor();
      }
    })
    .on('blur', () => {
      repoCursor = null;
      marks.showOutline(null);
    });

  function recolor() {
    marks.recolor(emphasisOf, (repo) => currentState.repo === null || currentState.repo === repo);
    table.update(groups.flatMap((group) => group.bars));
    if (barCursor) {
      showBarCursor();
    } else if (repoCursor) {
      showRepoCursor();
    }
  }

  function render() {
    emptyMessage.property('hidden', groups.length > 0);
    if (width === 0) {
      return;
    }
    layout = computeRepoBarsLayout(groups, { width });
    marks.render(layout, modelRates);
    recolor();
  }

  function rebuild() {
    const filtered = filterRuns(runs, { ...NO_FILTERS, difficultyGroups: currentState.difficultyGroups });
    modelRates = computeModelRates(filtered, MODEL_ORDER);
    groups = computeRepoRates(filtered.filter((run) => chartedSet.has(run.repo)), { repoOrder, modelOrder: MODEL_ORDER });
    tooltip.hide();
    render();
  }

  function update(nextState, changedKeys) {
    currentState = nextState;
    if (changedKeys.includes('difficultyGroups')) {
      rebuild();
    } else if (changedKeys.includes('models') || changedKeys.includes('repo')) {
      recolor();
    }
  }

  width = Math.floor(container.clientWidth);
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
