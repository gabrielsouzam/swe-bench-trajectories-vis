import { clipSelection, hasActiveFilters } from './derive/filters.js';

const STATE_KEYS = ['models', 'repo', 'difficultyGroups', 'selection', 'focus'];
const FILTER_KEYS = ['models', 'repo', 'difficultyGroups'];

const MODEL_URL_KEYS = {
  'claude-4-5-opus-high': 'opus',
  'deepseek-3-2-high': 'deepseek',
  'claude-4-5-haiku-high': 'haiku',
  'gpt-5-mini': 'gpt5mini'
};

function createEmptyState() {
  return {
    models: new Set(),
    repo: null,
    difficultyGroups: new Set(),
    selection: new Set(),
    focus: null
  };
}

function toggleInSet(set, value) {
  const next = new Set(set);
  if (next.has(value)) {
    next.delete(value);
  } else {
    next.add(value);
  }
  return next;
}

function sameSet(a, b) {
  return a.size === b.size && [...a].every((value) => b.has(value));
}

function applyFilterChange(state, changes, runById) {
  const next = { ...state, ...changes };
  const clipped = clipSelection(state.selection, runById, next);
  next.selection = clipped.size === state.selection.size ? state.selection : clipped;
  return next;
}

/**
 * Pure transition function. Returns the same object when nothing changes,
 * so subscribers can compare keys by reference.
 */
export function reduce(state, action, runById) {
  switch (action.type) {
    case 'toggleModel':
      return applyFilterChange(state, { models: toggleInSet(state.models, action.model) }, runById);
    case 'setModels':
      return applyFilterChange(state, { models: new Set(action.models) }, runById);
    case 'setModelsAndRepo': {
      const models = new Set(action.models);
      const sameModels = sameSet(models, state.models);
      if (sameModels && action.repo === state.repo) {
        return state;
      }
      return applyFilterChange(state, {
        models: sameModels ? state.models : models,
        repo: action.repo
      }, runById);
    }
    case 'applyScene': {
      const filters = {
        models: sameSet(new Set(action.models), state.models) ? state.models : new Set(action.models),
        repo: action.repo,
        difficultyGroups: sameSet(new Set(action.difficultyGroups), state.difficultyGroups)
          ? state.difficultyGroups
          : new Set(action.difficultyGroups)
      };
      const next = { ...state, ...filters };
      const selection = clipSelection(new Set(action.runIds), runById, next);
      next.selection = sameSet(selection, state.selection) ? state.selection : selection;
      return FILTER_KEYS.every((key) => next[key] === state[key]) && next.selection === state.selection
        ? state
        : next;
    }
    case 'setRepo':
      return action.repo === state.repo
        ? state
        : applyFilterChange(state, { repo: action.repo }, runById);
    case 'toggleDifficultyGroup':
      return applyFilterChange(
        state,
        { difficultyGroups: toggleInSet(state.difficultyGroups, action.group) },
        runById
      );
    case 'clearFilters':
      // also drops the selection: guided scenes like P2 select runs without any filter,
      // and the button must still bring the page back to its initial state
      return hasActiveFilters(state) || state.selection.size > 0
        ? {
          ...state,
          models: state.models.size === 0 ? state.models : new Set(),
          repo: null,
          difficultyGroups: state.difficultyGroups.size === 0 ? state.difficultyGroups : new Set(),
          selection: state.selection.size === 0 ? state.selection : new Set()
        }
        : state;
    case 'setSelection':
      return { ...state, selection: clipSelection(action.runIds, runById, state) };
    case 'clearSelection':
      return state.selection.size === 0 ? state : { ...state, selection: new Set() };
    case 'setFocus':
      return action.runId === state.focus ? state : { ...state, focus: action.runId };
    default:
      throw new Error(`Unknown action: ${action.type}`);
  }
}

function splitParam(params, key) {
  const value = params.get(key);
  return value ? value.split(',') : [];
}

function readFiltersFromUrl(search, { repos, difficultyGroupIds }) {
  const params = new URLSearchParams(search);
  const modelBySlug = new Map(Object.entries(MODEL_URL_KEYS).map(([id, slug]) => [slug, id]));
  const knownRepos = new Set(repos);
  const repo = params.get('repo');

  return {
    models: new Set(splitParam(params, 'models').filter((slug) => modelBySlug.has(slug))
      .map((slug) => modelBySlug.get(slug))),
    repo: knownRepos.has(repo) ? repo : null,
    difficultyGroups: new Set(splitParam(params, 'difficulty')
      .map((id) => difficultyGroupIds.indexOf(id))
      .filter((index) => index >= 0))
  };
}

function writeFiltersToUrl({ models, repo, difficultyGroups }, { difficultyGroupIds }) {
  const entries = [];
  if (models.size > 0) {
    entries.push(['models', Object.keys(MODEL_URL_KEYS)
      .filter((id) => models.has(id))
      .map((id) => MODEL_URL_KEYS[id])]);
  }
  if (repo !== null) {
    entries.push(['repo', [repo]]);
  }
  if (difficultyGroups.size > 0) {
    entries.push(['difficulty', [...difficultyGroups].sort((a, b) => a - b).map((index) => difficultyGroupIds[index])]);
  }

  // built by hand so the comma separator stays readable instead of %2C
  const query = entries
    .map(([key, values]) => `${key}=${values.map(encodeURIComponent).join(',')}`)
    .join('&');
  const url = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`;
  window.history.replaceState(null, '', url);
}

/**
 * @param {{ runById: Map, repos: string[], difficultyGroupIds: string[] }} context
 */
export function createState(context) {
  const { runById } = context;
  const listeners = new Set();
  let current = { ...createEmptyState(), ...readFiltersFromUrl(window.location.search, context) };

  function dispatch(action) {
    const next = reduce(current, action, runById);
    const changedKeys = STATE_KEYS.filter((key) => next[key] !== current[key]);
    if (changedKeys.length === 0) {
      return;
    }
    current = next;
    if (changedKeys.some((key) => FILTER_KEYS.includes(key))) {
      writeFiltersToUrl(current, context);
    }
    for (const listener of listeners) {
      listener(current, changedKeys);
    }
  }

  function subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  return {
    get: () => current,
    dispatch,
    subscribe
  };
}
