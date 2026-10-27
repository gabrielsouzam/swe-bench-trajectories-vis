import {
  LABELS, formatCount, formatDecimal, formatEdgeTitle, formatGraphBase, formatHiddenEdges,
  formatPercent, formatPercentRounded, formatPoints, formatSelectionMissesModel
} from '../labels.js';
import { MODEL_ORDER } from '../data.js';
import { filterRuns } from '../derive/filters.js';
import {
  END, START, classifyDifference, compareGroups, computeCategoryShares, computeTransitionGroups,
  findRunsWithTransition
} from '../derive/transitions.js';
import { computeNodeLayout } from '../derive/graph-layout.js';
import { computeEdgeLayout } from '../derive/graph-edges.js';
import { createLegend } from '../components/legend.js';
import { createTableView } from '../components/table-view.js';
import { createTooltip } from '../components/tooltip.js';
import { createGraphControls } from './transition-graph-controls.js';

const DEFAULT_MODEL = 'claude-4-5-opus-high';
const DEFAULT_THRESHOLD = 0.01;
const WIDTH_RANGE = [1, 12];
const HIT_WIDTH = 12;
const OUTLINE_EXTRA = 3;
const CLASS_ORDER = ['resolvedStrong', 'resolved', 'neutral', 'failed', 'failedStrong'];
const WIDTH_LEGEND_VALUES = [1, 5, 10];
const WIDTH_LEGEND_STEP = 40;
const FILTER_KEYS = ['models', 'repo', 'difficultyGroups'];
// slider steps are decimal fractions; keep an edge exactly at the threshold
const THRESHOLD_EPSILON = 1e-9;

/**
 * Transitions between command categories for one model at a time. Reads filters and selection;
 * writes selection (runs containing a clicked transition).
 */
export function createTransitionGraph(container, { data, state, theme }) {
  const { runs, meta, models, sequences, transitions } = data;
  const labels = LABELS.transitions;
  const categoryIds = meta.categories.map((category) => category.id);
  const modelLabels = new Map(models.map((model) => [model.id, model.label]));
  const nodeLabels = new Map([
    [START, labels.nodes.start],
    [END, labels.nodes.end],
    ...meta.categories.map((category) => [category.id, category.label])
  ]);
  // one width domain for every model and selection, so equal width always means the same mean per run
  const maxMeanPerRun = d3.max(MODEL_ORDER, (id) => d3.max(transitions.groups[id].all.edges, (edge) => edge.meanPerRun));
  const widthScale = d3.scaleLinear().domain([0, maxMeanPerRun]).range(WIDTH_RANGE).clamp(true);

  let currentState = state.get();
  let graphModel = DEFAULT_MODEL;
  let threshold = DEFAULT_THRESHOLD;
  let graph = null;
  let width = 0;

  const root = d3.select(container).classed('transition-graph', true);
  const controls = createGraphControls(container, {
    models,
    initialThreshold: DEFAULT_THRESHOLD,
    onModelChange(modelId) {
      graphModel = modelId;
      refresh();
    },
    onThresholdChange(value) {
      threshold = value;
      render();
    }
  });

  const header = root.append('div').attr('class', 'view-header');
  const context = header.append('div').attr('aria-live', 'polite');
  const baseLine = context.append('p').attr('class', 'view-header__summary');
  const notices = context.append('ul').attr('class', 'transition-graph__notices');
  const legends = root.append('div').attr('class', 'transition-graph__legends');
  const classLegend = legends.append('div').attr('class', 'transition-graph__class-legend');
  classLegend.append('span').text(labels.classLegend);
  createLegend(classLegend.node(), CLASS_ORDER.map((colorClass) => ({
    label: labels.classesShort[colorClass], color: theme.color.diff[colorClass], shape: 'square'
  })));
  drawWidthLegend(legends);

  const svg = root.append('svg').attr('class', 'transition-graph__svg');
  const background = svg.append('rect')
    .attr('class', 'transition-graph__background')
    .on('click', () => state.dispatch({ type: 'clearSelection' }));
  const titleLayer = svg.append('g').attr('aria-hidden', 'true');
  const edgeLayer = svg.append('g');
  const nodeLayer = svg.append('g').attr('aria-hidden', 'true');

  const tooltip = createTooltip();
  const tableLabels = labels.table;
  const table = createTableView(container, {
    id: 'transition-graph-table',
    caption: tableLabels.caption,
    columns: [
      { label: tableLabels.from, value: (edge) => nodeLabels.get(edge.from) },
      { label: tableLabels.to, value: (edge) => nodeLabels.get(edge.to) },
      { label: tableLabels.meanPerRun, numeric: true, value: (edge) => formatDecimal(edge.meanPerRun) },
      { label: tableLabels.resolvedShare, numeric: true, value: (edge) => formatShare(edge, 'resolved') },
      { label: tableLabels.failedShare, numeric: true, value: (edge) => formatShare(edge, 'failed') },
      { label: tableLabels.difference, numeric: true, value: formatDifference },
      { label: tableLabels.colorClass, value: (edge) => labels.classes[edge.colorClass] }
    ]
  });

  function drawWidthLegend(parent) {
    const item = parent.append('div').attr('class', 'transition-graph__width-legend');
    item.append('span').text(labels.widthLegend);
    const sample = item.append('svg')
      .attr('width', WIDTH_LEGEND_STEP * WIDTH_LEGEND_VALUES.length)
      .attr('height', 20)
      .attr('role', 'img')
      .attr('aria-label', WIDTH_LEGEND_VALUES.map(formatCount).join(', '));
    WIDTH_LEGEND_VALUES.forEach((value, index) => {
      const x = index * WIDTH_LEGEND_STEP;
      sample.append('line')
        .attr('x1', x).attr('x2', x + 24).attr('y1', 10).attr('y2', 10)
        .attr('stroke', theme.color.axis)
        .attr('stroke-width', widthScale(value));
      sample.append('text').attr('x', x + 28).attr('y', 14).text(formatCount(value));
    });
  }

  function formatShare(edge, outcome) {
    const key = outcome === 'resolved' ? 'shareResolved' : 'shareFailed';
    return graph.groups[outcome].runs > 0 ? formatPercent(edge[key]) : labels.tooltip.notAvailable;
  }

  function formatDifference(edge) {
    return graph.hasBothResults ? formatPoints(edge.diffPoints) : labels.tooltip.notAvailable;
  }

  function computeGraph() {
    const modelRuns = filterRuns(runs, currentState).filter((run) => run.model === graphModel);
    const selectedRuns = modelRuns.filter((run) => currentState.selection.has(run.id));
    const fromSelection = selectedRuns.length > 0;
    const baseRuns = fromSelection ? selectedRuns : modelRuns;
    const usesPrecomputed = !fromSelection && currentState.repo === null && currentState.difficultyGroups.size === 0;
    const groups = usesPrecomputed
      ? transitions.groups[graphModel]
      : computeTransitionGroups(baseRuns, sequences.codes, categoryIds);
    const hasBothResults = groups.resolved.runs > 0 && groups.failed.runs > 0;
    return {
      modelRuns,
      baseRuns,
      groups,
      fromSelection,
      hasBothResults,
      selectionMissesModel: currentState.selection.size > 0 && !fromSelection,
      shares: computeCategoryShares(baseRuns, meta.categories),
      edges: compareGroups(groups).map((edge) => ({
        ...edge,
        key: `${edge.from}>${edge.to}`,
        colorClass: classifyDifference(edge, hasBothResults)
      }))
    };
  }

  function renderContext(hiddenCount) {
    const { baseRuns, groups } = graph;
    baseLine.text(baseRuns.length === 0 ? labels.noRuns : formatGraphBase({
      count: baseRuns.length,
      resolved: groups.resolved.runs,
      failed: groups.failed.runs,
      modelLabel: modelLabels.get(graphModel),
      fromSelection: graph.fromSelection
    }));
    const messages = [
      formatHiddenEdges(hiddenCount, threshold),
      baseRuns.length > 0 && !graph.hasBothResults ? labels.singleResult : null,
      graph.selectionMissesModel ? formatSelectionMissesModel(modelLabels.get(graphModel)) : null
    ].filter(Boolean);
    notices.selectAll('li').data(messages).join('li').text((message) => message);
  }

  function showEdgeTooltip(event, edge) {
    const tooltipLabels = labels.tooltip;
    tooltip.show(event, {
      title: formatEdgeTitle(nodeLabels.get(edge.from), nodeLabels.get(edge.to)),
      rows: [
        { label: tooltipLabels.resolvedShare, value: formatShare(edge, 'resolved') },
        { label: tooltipLabels.failedShare, value: formatShare(edge, 'failed') },
        { label: tooltipLabels.difference, value: formatDifference(edge) },
        { label: tooltipLabels.meanPerRun, value: formatDecimal(edge.meanPerRun) },
        { label: tooltipLabels.count, value: formatCount(edge.count) }
      ]
    });
  }

  function selectEdge(edge) {
    tooltip.hide();
    state.dispatch({
      type: 'setSelection',
      runIds: findRunsWithTransition(graph.modelRuns, sequences.codes, categoryIds, edge.from, edge.to)
    });
  }

  function enterEdge(enter) {
    const group = enter.append('g')
      .attr('class', 'transition-graph__edge')
      .attr('tabindex', 0)
      .attr('role', 'button');
    group.append('path').attr('class', 'transition-graph__edge-outline');
    group.append('path').attr('class', 'transition-graph__edge-line');
    group.append('polygon').attr('class', 'transition-graph__edge-arrow');
    group.append('path').attr('class', 'transition-graph__edge-hit');
    return group
      .on('pointerenter pointermove', showEdgeTooltip)
      .on('pointerleave blur', () => tooltip.hide())
      .on('focus', function showFocusedEdge(event, edge) {
        const box = this.getBoundingClientRect();
        showEdgeTooltip({ clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 }, edge);
      })
      .on('click', (event, edge) => selectEdge(edge))
      .on('keydown', (event, edge) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          selectEdge(edge);
        }
      });
  }

  function drawEdge(group, edge, geometry) {
    const { strokeWidth } = geometry;
    const color = theme.color.diff[edge.colorClass];
    group.attr('aria-label', `${formatEdgeTitle(nodeLabels.get(edge.from), nodeLabels.get(edge.to))}. ${labels.edgeAria}`);
    group.select('.transition-graph__edge-outline')
      .attr('d', geometry.path)
      .attr('stroke-width', strokeWidth + OUTLINE_EXTRA);
    group.select('.transition-graph__edge-line')
      .attr('d', geometry.path)
      .attr('stroke', color)
      .attr('stroke-width', strokeWidth);
    group.select('.transition-graph__edge-arrow').attr('points', geometry.arrow).attr('fill', color);
    group.select('.transition-graph__edge-hit')
      .attr('d', geometry.path)
      .attr('stroke-width', Math.max(HIT_WIDTH, strokeWidth + 6));
  }

  function nodeText(nodeId) {
    const label = nodeLabels.get(nodeId);
    return nodeId === START || nodeId === END ? label : `${label} · ${formatPercentRounded(graph.shares.get(nodeId))}`;
  }

  function render() {
    const layout = computeNodeLayout(meta, width);
    const visibleEdges = graph.edges
      .filter((edge) => edge.share >= threshold - THRESHOLD_EPSILON)
      .sort((a, b) => b.meanPerRun - a.meanPerRun);
    const { geometries } = computeEdgeLayout(layout, visibleEdges.map((edge) => ({
      key: edge.key, from: edge.from, to: edge.to, strokeWidth: widthScale(edge.meanPerRun)
    })));

    svg.attr('width', width).attr('height', layout.height);
    background.attr('width', width).attr('height', layout.height);
    renderContext(graph.edges.length - visibleEdges.length);

    titleLayer.selectAll('text')
      .data([...layout.stageTitles, { ...layout.bandTitle, isBand: true }])
      .join('text')
      .attr('class', 'transition-graph__stage-title')
      .classed('transition-graph__stage-title--band', (title) => title.isBand)
      .attr('x', (title) => (title.isBand ? title.x - layout.nodeWidth / 2 : title.x))
      .attr('y', (title) => title.y)
      .text((title) => title.label);

    edgeLayer.selectAll('.transition-graph__edge')
      .data(visibleEdges, (edge) => edge.key)
      .join(enterEdge)
      .order()
      .each(function updateEdge(edge) {
        drawEdge(d3.select(this), edge, geometries.get(edge.key));
      });

    const nodes = nodeLayer.selectAll('.transition-graph__node')
      .data(Array.from(layout.nodes, ([id, box]) => ({ id, ...box })), (node) => node.id)
      .join((enter) => {
        const group = enter.append('g').attr('class', 'transition-graph__node');
        group.append('rect');
        group.append('text');
        return group;
      })
      .attr('transform', (node) => `translate(${node.x},${node.y})`);
    nodes.select('rect')
      .attr('x', (node) => -node.width / 2)
      .attr('y', (node) => -node.height / 2)
      .attr('width', (node) => node.width)
      .attr('height', (node) => node.height);
    nodes.select('text').attr('dy', '0.35em').text((node) => nodeText(node.id));

    table.update(visibleEdges.slice().sort((a, b) => b.share - a.share));
  }

  function syncModelWithFilter() {
    const filter = currentState.models;
    if (filter.size > 0 && !filter.has(graphModel)) {
      graphModel = MODEL_ORDER.find((id) => filter.has(id));
    }
    const disabled = new Set(filter.size > 0 ? MODEL_ORDER.filter((id) => !filter.has(id)) : []);
    controls.setModel(graphModel, disabled);
  }

  function refresh() {
    syncModelWithFilter();
    graph = computeGraph();
    render();
  }

  function update(nextState, changedKeys) {
    currentState = nextState;
    if (changedKeys.some((key) => FILTER_KEYS.includes(key) || key === 'selection')) {
      refresh();
    }
  }

  width = container.clientWidth;
  refresh();

  new ResizeObserver(([entry]) => {
    const nextWidth = Math.floor(entry.contentRect.width);
    if (nextWidth > 0 && nextWidth !== width) {
      width = nextWidth;
      render();
    }
  }).observe(container);

  return { update };
}
