import { LABELS, formatPercent } from '../labels.js';

const THRESHOLD_MAX_PERCENT = 3;
const THRESHOLD_STEP_PERCENT = 0.1;

/**
 * Model selector and minimum-share slider of the transition graph. Both are local to the view.
 */
export function createGraphControls(container, {
  models, initialThreshold, onModelChange, onThresholdChange
}) {
  const labels = LABELS.transitions;
  const root = d3.select(container).append('div').attr('class', 'transition-graph__controls');

  const modelGroup = root.append('div')
    .attr('class', 'filter-bar__group')
    .attr('role', 'group')
    .attr('aria-labelledby', 'transition-graph-model-label');
  modelGroup.append('span')
    .attr('id', 'transition-graph-model-label')
    .attr('class', 'filter-bar__group-label')
    .text(labels.modelSelector);
  const modelButtons = modelGroup.selectAll('button')
    .data(models)
    .join('button')
    .attr('type', 'button')
    .attr('class', 'filter-bar__button')
    .text((model) => model.label)
    .on('click', (event, model) => onModelChange(model.id));

  const threshold = root.append('label').attr('class', 'transition-graph__threshold');
  threshold.append('span').text(labels.threshold);
  const output = threshold.append('output').attr('class', 'transition-graph__threshold-value');
  threshold.insert('input', 'output')
    .attr('type', 'range')
    .attr('min', 0)
    .attr('max', THRESHOLD_MAX_PERCENT)
    .attr('step', THRESHOLD_STEP_PERCENT)
    .attr('aria-label', labels.thresholdAria)
    .property('value', initialThreshold * 100)
    .on('input', (event) => {
      const value = Number(event.target.value) / 100;
      output.text(formatPercent(value));
      onThresholdChange(value);
    });
  output.text(formatPercent(initialThreshold));

  return {
    setModel(modelId, disabledModels) {
      modelButtons
        .attr('aria-pressed', (model) => String(model.id === modelId))
        .property('disabled', (model) => disabledModels.has(model.id));
    }
  };
}
