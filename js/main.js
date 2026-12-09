import { loadData } from './data.js';
import { createState } from './state.js';
import { LABELS } from './labels.js';
import { readTheme } from './theme.js';
import { SCENES } from './derive/scenes.js';
import { createFilterBar } from './components/filter-bar.js';
import { createSceneButton } from './components/scene-button.js';
import { createRepoBars } from './views/repo-bars.js';
import { createModelCostBars, createModelStepsBars } from './views/model-bars.js';
import { createScatterPlot } from './views/scatter-plot.js';
import { createParallelCoordinates } from './views/parallel-coordinates.js';
import { createStepLimit } from './views/step-limit.js';
import { createTransitionGraph } from './views/transition-graph.js';
import { createEventSequence } from './views/event-sequence.js';
import { createOutcomeMatrix } from './views/outcome-matrix.js';
import { createIntroExamples } from './views/intro-examples.js';

function showLoadError(error) {
  console.error(error);
  d3.select('.page')
    .insert('p', '#filter-bar')
    .attr('class', 'load-error')
    .attr('role', 'alert')
    .text(LABELS.loadError);
}

async function start() {
  const data = await loadData();
  const state = createState({
    runById: data.runById,
    repos: data.repos.map((repo) => repo.id),
    difficultyGroupIds: data.meta.difficultyGroups.map((group) => group.id)
  });

  const theme = readTheme();
  const context = { data, state, theme };

  const views = [
    createFilterBar(document.querySelector('#filter-bar'), context),
    createRepoBars(document.querySelector('#view-repo-bars'), context),
    createModelCostBars(document.querySelector('#view-model-cost'), context),
    createModelStepsBars(document.querySelector('#view-model-steps'), context),
    createScatterPlot(document.querySelector('#view-scatter'), context),
    createParallelCoordinates(document.querySelector('#view-parallel'), context),
    createStepLimit(document.querySelector('#view-step-limit'), context),
    createTransitionGraph(document.querySelector('#view-transitions'), context),
    createEventSequence(document.querySelector('#view-sequence'), context),
    createOutcomeMatrix(document.querySelector('#view-heatmap'), context),
    createIntroExamples(document.querySelector('#intro-examples'), context),
    ...SCENES.map((scene) => createSceneButton(document.querySelector(`#scene-${scene.id}`), context, scene))
  ];

  state.subscribe((currentState, changedKeys) => {
    for (const view of views) {
      view.update(currentState, changedKeys);
    }
  });

  document.addEventListener('keydown', (event) => {
    // Esc inside a form control belongs to it (closing the repo list), not to the selection
    if (event.key === 'Escape' && !event.target.closest('select, input')) {
      state.dispatch({ type: 'clearSelection' });
    }
  });
}

start().catch(showLoadError);
