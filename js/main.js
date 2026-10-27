import { loadData } from './data.js';
import { createState } from './state.js';
import { LABELS } from './labels.js';
import { createFilterBar } from './components/filter-bar.js';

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

  const views = [
    createFilterBar(document.querySelector('#filter-bar'), { data, state })
  ];

  state.subscribe((currentState, changedKeys) => {
    for (const view of views) {
      view.update(currentState, changedKeys);
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      state.dispatch({ type: 'clearSelection' });
    }
  });
}

start().catch(showLoadError);
