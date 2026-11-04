import {
  LABELS, MODEL_SHORT_LABELS, formatCount, formatCurrency, formatMedian, formatModelTotalRuns
} from '../labels.js';
import { MODEL_ORDER } from '../data.js';
import { filterRuns } from '../derive/filters.js';
import { computeModelSummary } from '../derive/model-summary.js';
import { createTableView } from '../components/table-view.js';
import { createTooltip } from '../components/tooltip.js';

const LABEL_WIDTH = 76;
const LABEL_GAP = 6;
const VALUE_GAP = 4;
// fits "US$ 376,95" at the label size
const VALUE_WIDTH = 76;
const BAR_HEIGHT = 16;
const BAR_GAP = 6;
const RECOMPUTE_KEYS = ['repo', 'difficultyGroups'];

function createModelBars(container, { data, state, theme }, { id, metric, labels, format }) {
  const { runs, models } = data;
  const modelLabels = new Map(models.map((model) => [model.id, model.label]));

  let currentState = state.get();
  let rows = [];
  let width = 0;

  const root = d3.select(container).classed('model-bars', true);
  root.append('h3').attr('class', 'model-bars__title').text(labels.title);
  const svg = root.append('svg')
    .attr('class', 'model-bars__svg')
    .attr('role', 'img')
    .attr('aria-label', labels.title);
  const tooltip = createTooltip();
  const table = createTableView(container, {
    id: `${id}-table`,
    caption: labels.tableCaption,
    columns: [
      { label: LABELS.tableView.model, value: (row) => MODEL_SHORT_LABELS[row.model] },
      { label: LABELS.modelBars.runs, numeric: true, value: (row) => formatCount(row.runs) },
      { label: labels.title, numeric: true, value: (row) => formatValue(row) }
    ]
  });

  function formatValue(row) {
    return row[metric] === null ? LABELS.modelBars.notAvailable : format(row[metric]);
  }

  function barColor(row) {
    const { models: modelFilter } = currentState;
    if (modelFilter.size === 0) {
      return theme.color.axis;
    }
    return modelFilter.has(row.model) ? theme.color.text : theme.color.grid;
  }

  function showTooltip(event, row) {
    tooltip.show(event, {
      title: modelLabels.get(row.model),
      rows: [
        { label: labels.tooltip, value: formatValue(row) },
        { label: LABELS.modelBars.runs, value: formatModelTotalRuns(row.runs) }
      ]
    });
  }

  function recolor() {
    svg.selectAll('.model-bars__fill').attr('fill', barColor);
    svg.selectAll('.model-bars__model-label')
      .classed('is-dimmed', (row) => currentState.models.size > 0 && !currentState.models.has(row.model));
    table.update(rows);
  }

  function render() {
    if (width === 0) {
      return;
    }
    const height = rows.length * BAR_HEIGHT + (rows.length - 1) * BAR_GAP;
    const plotRight = Math.max(LABEL_WIDTH + 1, width - VALUE_WIDTH);
    const maxValue = d3.max(rows, (row) => row[metric]) || 1;
    const x = d3.scaleLinear().domain([0, maxValue]).nice().range([LABEL_WIDTH, plotRight]);
    const y = (index) => index * (BAR_HEIGHT + BAR_GAP);
    svg.attr('width', width).attr('height', height);

    const bars = svg.selectAll('.model-bars__bar')
      .data(rows, (row) => row.model)
      .join((enter) => {
        const bar = enter.append('g').attr('class', 'model-bars__bar');
        bar.append('rect').attr('class', 'model-bars__hit');
        bar.append('rect').attr('class', 'model-bars__fill');
        bar.append('text').attr('class', 'model-bars__model-label');
        bar.append('text').attr('class', 'model-bars__value');
        return bar;
      })
      .attr('transform', (row, index) => `translate(0,${y(index)})`)
      .on('pointermove', showTooltip)
      .on('pointerleave', () => tooltip.hide());

    bars.select('.model-bars__hit')
      .attr('x', 0).attr('y', -BAR_GAP / 2).attr('width', width).attr('height', BAR_HEIGHT + BAR_GAP);
    bars.select('.model-bars__fill')
      .attr('x', LABEL_WIDTH).attr('y', 0)
      .attr('width', (row) => x(row[metric] ?? 0) - LABEL_WIDTH).attr('height', BAR_HEIGHT);
    bars.select('.model-bars__model-label')
      .attr('x', LABEL_WIDTH - LABEL_GAP).attr('y', BAR_HEIGHT / 2)
      .text((row) => MODEL_SHORT_LABELS[row.model]);
    bars.select('.model-bars__value')
      .attr('x', (row) => x(row[metric] ?? 0) + VALUE_GAP).attr('y', BAR_HEIGHT / 2)
      .text(formatValue);
    recolor();
  }

  function rebuild() {
    rows = computeModelSummary(filterRuns(runs, { ...currentState, models: new Set() }), MODEL_ORDER);
    tooltip.hide();
    render();
  }

  function update(nextState, changedKeys) {
    currentState = nextState;
    if (changedKeys.some((key) => RECOMPUTE_KEYS.includes(key))) {
      rebuild();
    } else if (changedKeys.includes('models')) {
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

/**
 * Total cost per model over the runs filtered by repo and difficulty; the model filter highlights.
 */
export function createModelCostBars(container, context) {
  return createModelBars(container, context, {
    id: 'model-cost', metric: 'cost', labels: LABELS.modelBars.cost, format: formatCurrency
  });
}

/**
 * Median steps per model over the runs filtered by repo and difficulty; the model filter highlights.
 */
export function createModelStepsBars(container, context) {
  return createModelBars(container, context, {
    id: 'model-steps', metric: 'medianSteps', labels: LABELS.modelBars.steps, format: formatMedian
  });
}
