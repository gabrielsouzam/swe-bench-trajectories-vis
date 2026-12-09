import { LABELS, MODEL_SHORT_LABELS, formatSceneCaption } from '../labels.js';
import { countSceneItems, isSceneActive, resolveScene } from '../derive/scenes.js';

const SCROLL_GAP = 16;

function scrollToView(viewId) {
  const target = document.getElementById(viewId);
  const filterBar = document.getElementById('filter-bar');
  if (!target) {
    return;
  }
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // the filter bar is sticky and would otherwise cover the top of the view
  const top = target.getBoundingClientRect().top + window.scrollY - filterBar.offsetHeight - SCROLL_GAP;
  window.scrollTo({ top, behavior: reduceMotion ? 'auto' : 'smooth' });
}

/**
 * "Ver o achado" button of one section. Applies the scene in a single action and scrolls
 * to its first view; the caption is visible only while the state still matches the scene.
 */
export function createSceneButton(container, { data, state }, scene) {
  const categoryIds = data.meta.categories.map((category) => category.id);
  const categoryLabels = new Map(data.meta.categories.map((category) => [category.id, category.label]));
  const resolved = resolveScene(scene, { runs: data.runs, sequences: data.sequences, categoryIds });
  const selector = scene.runSelector;
  const modelId = selector?.model ?? scene.filters.models[0];

  const caption = formatSceneCaption(scene.id, {
    modelLabel: MODEL_SHORT_LABELS[modelId],
    count: countSceneItems(scene, resolved, data.instances),
    min: selector?.min,
    fromLabel: categoryLabels.get(selector?.from),
    toLabel: categoryLabels.get(selector?.to)
  });

  const root = d3.select(container);
  root.append('button')
    .attr('type', 'button')
    .attr('class', 'scene__button')
    .text(LABELS.scenes.button)
    .on('click', () => {
      state.dispatch({
        type: 'applyScene',
        models: [...resolved.models],
        repo: resolved.repo,
        difficultyGroups: [...resolved.difficultyGroups],
        runIds: [...resolved.runIds]
      });
      scrollToView(scene.targetViewId);
    });
  const status = root.append('output')
    .attr('class', 'scene__status')
    .attr('aria-live', 'polite')
    .attr('hidden', '');

  function update(currentState) {
    const active = isSceneActive(resolved, currentState);
    status.attr('hidden', active ? null : '').text(active ? caption : '');
  }

  update(state.get());
  return { update };
}
