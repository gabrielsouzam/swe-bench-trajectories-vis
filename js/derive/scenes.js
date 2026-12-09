import { findRunsWithTransition } from './transitions.js';
import { matchesInstanceFilters } from './filters.js';

const OPUS = 'claude-4-5-opus-high';
const LONGEST_DIFFICULTY_GROUP = 2;

/**
 * Guided scenes, one per section finding. `filters` replaces the three filter
 * dimensions; `runSelector` (optional) picks the selection among the runs of one model.
 */
export const SCENES = [
  {
    id: 'p1',
    sectionId: 'p1',
    targetViewId: 'view-repo-bars',
    filters: { models: [OPUS], repo: null, difficultyGroups: [] },
    runSelector: null
  },
  {
    id: 'p2',
    sectionId: 'p2',
    targetViewId: 'view-scatter',
    filters: { models: [], repo: null, difficultyGroups: [] },
    runSelector: { kind: 'minSteps', model: OPUS, min: 50 }
  },
  {
    id: 'p3',
    sectionId: 'p3',
    targetViewId: 'view-step-limit',
    filters: { models: [OPUS], repo: null, difficultyGroups: [] },
    runSelector: null
  },
  {
    id: 'p4',
    sectionId: 'p4',
    targetViewId: 'view-transitions',
    filters: { models: [], repo: null, difficultyGroups: [] },
    runSelector: { kind: 'transition', model: OPUS, from: 'execute', to: 'execute' }
  },
  {
    id: 'p5',
    sectionId: 'p5',
    targetViewId: 'view-heatmap',
    filters: { models: [], repo: null, difficultyGroups: [LONGEST_DIFFICULTY_GROUP] },
    runSelector: null
  }
];

function selectRunIds(selector, { runs, sequences, categoryIds }) {
  if (selector === null) {
    return new Set();
  }
  const modelRuns = runs.filter((run) => run.model === selector.model);
  if (selector.kind === 'minSteps') {
    return new Set(modelRuns.filter((run) => run.steps >= selector.min).map((run) => run.id));
  }
  return findRunsWithTransition(modelRuns, sequences.codes, categoryIds, selector.from, selector.to);
}

/**
 * Turns a scene definition into the concrete filters and run ids to apply.
 * @param {{ runs: object[], sequences: { codes: string[] }, categoryIds: string[] }} context
 */
export function resolveScene(scene, context) {
  return {
    models: new Set(scene.filters.models),
    repo: scene.filters.repo,
    difficultyGroups: new Set(scene.filters.difficultyGroups),
    runIds: selectRunIds(scene.runSelector, context)
  };
}

function sameSet(a, b) {
  return a.size === b.size && [...a].every((value) => b.has(value));
}

export function isSceneActive(resolved, state) {
  return sameSet(resolved.models, state.models)
    && resolved.repo === state.repo
    && sameSet(resolved.difficultyGroups, state.difficultyGroups)
    && sameSet(resolved.runIds, state.selection);
}

/**
 * Number shown in the scene caption: selected runs when the scene selects, otherwise
 * the instances left by the filters (the outcome matrix counts instances, not runs).
 */
export function countSceneItems(scene, resolved, instances) {
  return scene.runSelector === null
    ? instances.filter((instance) => matchesInstanceFilters(instance, resolved)).length
    : resolved.runIds.size;
}
