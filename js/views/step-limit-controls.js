import { LABELS } from '../labels.js';
import { MEASURES } from '../derive/step-limit.js';

/**
 * Steps/commands selector of the step-limit chart. The measure is local to the view.
 */
export function createMeasureControls(container, { initialMeasure, onChange }) {
  const labels = LABELS.stepLimit;
  const root = d3.select(container).append('div')
    .attr('class', 'step-limit__controls filter-bar__group')
    .attr('role', 'group')
    .attr('aria-labelledby', 'step-limit-measure-label');
  root.append('span')
    .attr('id', 'step-limit-measure-label')
    .attr('class', 'filter-bar__group-label')
    .text(labels.measureGroup);
  const buttons = root.selectAll('button')
    .data(MEASURES)
    .join('button')
    .attr('type', 'button')
    .attr('class', 'filter-bar__button')
    .text((measure) => labels.measures[measure])
    .on('click', (event, measure) => onChange(measure));

  function setMeasure(measure) {
    buttons.attr('aria-pressed', (value) => String(value === measure));
  }

  setMeasure(initialMeasure);
  return { setMeasure };
}
