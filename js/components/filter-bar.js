import { LABELS, formatRepoOption, formatRunCounter } from '../labels.js';
import { filterRuns, hasActiveFilters } from '../derive/filters.js';

const ALL_REPOS_VALUE = '';

function appendGroup(bar, legend) {
  const group = bar.append('fieldset').attr('class', 'filter-bar__group');
  group.append('legend').attr('class', 'filter-bar__group-label').text(legend);
  return group;
}

function appendToggleButtons(group, items, onToggle) {
  return group.selectAll('button')
    .data(items)
    .join('button')
    .attr('type', 'button')
    .attr('class', 'filter-bar__button')
    .attr('aria-pressed', 'false')
    .on('click', (event, item) => onToggle(item));
}

/**
 * Sticky bar with model, repo and difficulty filters plus the run counter.
 * Reads models, repo and difficultyGroups; dispatches filter actions only.
 */
export function createFilterBar(container, { data, state }) {
  const { models, repos, runs, meta } = data;
  const labels = LABELS.filterBar;
  const bar = d3.select(container).attr('aria-label', labels.ariaLabel);

  const modelButtons = appendToggleButtons(
    appendGroup(bar, labels.models),
    models,
    (model) => state.dispatch({ type: 'toggleModel', model: model.id })
  ).text((model) => model.label);

  const repoField = bar.append('label').attr('class', 'filter-bar__group');
  repoField.append('span').attr('class', 'filter-bar__group-label').text(labels.repo);
  const repoSelect = repoField.append('select')
    .attr('class', 'filter-bar__select')
    .on('change', (event) => {
      const value = event.target.value;
      state.dispatch({ type: 'setRepo', repo: value === ALL_REPOS_VALUE ? null : value });
    });
  repoSelect.selectAll('option')
    .data([{ id: ALL_REPOS_VALUE, label: labels.allRepos }]
      .concat(repos.map((repo) => ({ id: repo.id, label: formatRepoOption(repo.id, repo.count) }))))
    .join('option')
    .attr('value', (option) => option.id)
    .text((option) => option.label);

  const difficultyItems = meta.difficultyGroups.map((group, index) => ({ ...group, index }));
  const difficultyButtons = appendToggleButtons(
    appendGroup(bar, labels.difficulty),
    difficultyItems,
    (group) => state.dispatch({ type: 'toggleDifficultyGroup', group: group.index })
  );
  difficultyButtons.append('span')
    .attr('class', (group) => `filter-bar__swatch filter-bar__swatch--${group.index}`)
    .attr('aria-hidden', 'true');
  difficultyButtons.append('span').text((group) => group.label);

  const clearButton = bar.append('button')
    .attr('type', 'button')
    .attr('class', 'filter-bar__button')
    .text(labels.clear)
    .on('click', () => state.dispatch({ type: 'clearFilters' }));

  const counter = bar.append('output')
    .attr('class', 'filter-bar__counter')
    .attr('aria-live', 'polite');

  function update(currentState) {
    modelButtons.attr('aria-pressed', (model) => String(currentState.models.has(model.id)));
    difficultyButtons.attr('aria-pressed', (group) => String(currentState.difficultyGroups.has(group.index)));
    repoSelect.property('value', currentState.repo ?? ALL_REPOS_VALUE);
    clearButton.property('disabled', !hasActiveFilters(currentState) && currentState.selection.size === 0);
    counter.text(formatRunCounter(filterRuns(runs, currentState).length, runs.length));
  }

  update(state.get());
  return { update };
}
