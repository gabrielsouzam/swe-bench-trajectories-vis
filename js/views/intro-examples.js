import { loadCommandBlock } from '../data.js';
import { LABELS } from '../labels.js';
import { pickExampleCommands } from '../derive/intro-examples.js';

// Opus run on django__django-11066 (12 commands): locate, read, a sed -i edit, a test run and the submission
const EXAMPLE_RUN = { id: 528, positions: [0, 1, 2, 7, 11] };
const CAPTION_ID = 'intro-examples-caption';

export function createIntroExamples(container, { data, theme }) {
  const { meta, models, runById, sequences } = data;
  const run = runById.get(EXAMPLE_RUN.id);

  function render(examples) {
    if (examples.length === 0) {
      return;
    }
    const modelLabel = models.find((model) => model.id === run.model).label;
    const root = d3.select(container);

    root.append('p')
      .attr('id', CAPTION_ID)
      .attr('class', 'intro-examples__caption')
      .text(LABELS.introExamples.caption(run.instanceName, modelLabel));

    const items = root.append('ol')
      .attr('class', 'intro-examples__list')
      .attr('aria-labelledby', CAPTION_ID)
      .selectAll('li')
      .data(examples)
      .join('li')
      .attr('class', 'intro-examples__item')
      // the number shown is the command's real position in the run, not its rank in this list
      .attr('value', (example) => example.position + 1);

    items.append('code')
      .attr('class', 'intro-examples__command')
      .text((example) => example.text);

    const category = items.append('span').attr('class', 'intro-examples__category');
    category.append('span')
      .attr('class', 'intro-examples__swatch')
      .attr('aria-hidden', 'true')
      .style('background-color', (example) => theme.color.stage[example.stage]);
    category.append('span').text((example) => example.categoryLabel);
  }

  if (run) {
    // Loaded after the main data so this 375 KB block never delays the charts; on failure the intro stays without the list
    loadCommandBlock(EXAMPLE_RUN.id)
      .then((block) => render(pickExampleCommands(
        block.runs[EXAMPLE_RUN.id - block.firstRun],
        sequences.codes[EXAMPLE_RUN.id],
        meta.categories,
        EXAMPLE_RUN.positions
      )))
      .catch(() => {});
  }

  return { update() {} };
}
