import {
  LABELS, MODEL_SHORT_LABELS, formatEndLabel, formatK95Sentence, formatK95SummaryItems, formatLimitCount,
  formatLimitTitle, formatLimitWithRate, formatPercent, formatStepLimitCursor, formatStepLimitLabelCursor
} from '../labels.js';
import { MODEL_ORDER } from '../data.js';
import { MEASURES, rateAt, selectStepLimitCurves } from '../derive/step-limit.js';
import { X_MAX, computeStepLimitLayout } from '../derive/step-limit-layout.js';
import { createLegend } from '../components/legend.js';
import { createTooltip } from '../components/tooltip.js';
import { createStepLimitMarks } from './step-limit-marks.js';
import { createMeasureControls } from './step-limit-controls.js';
import { createStepLimitTable } from './step-limit-table.js';

const KEYBOARD_START_K = 50;
const SHIFT_STEP = 10;
const TOOLTIP_AXIS_GAP = 4;

/**
 * Resolution rate under a step (or command) limit (P3). Recomputes with the repo and difficulty filters;
 * the model filter highlights instead of removing. Writes models only; ignores selection and focus.
 */
export function createStepLimit(container, { data, state, theme }) {
  const labels = LABELS.stepLimit;
  const modelLabels = new Map(data.models.map((model) => [model.id, model.label]));

  let currentState = state.get();
  let measure = MEASURES[0];
  let curves = [];
  let layout = null;
  let width = 0;
  let hoveredModel = null;
  let cursorK = null;
  let labelCursor = null;

  const root = d3.select(container).classed('step-limit', true);

  const controls = createMeasureControls(container, { initialMeasure: measure, onChange: setMeasure });

  const header = root.append('div').attr('class', 'view-header');
  header.append('p').attr('class', 'view-header__summary').text(labels.hint);
  createLegend(header.node(), [
    { label: labels.legend.end, color: theme.color.axis, shape: 'circle' },
    { label: labels.legend.k95, color: theme.color.surface, shape: 'ring' }
  ]);
  const k95Summary = root.append('p').attr('class', 'view-header__summary step-limit__k95-summary');
  const emptyMessage = root.append('p').attr('class', 'view-header__summary').property('hidden', true)
    .text(labels.noRuns);

  const svg = root.append('svg').attr('class', 'step-limit__svg');
  const marks = createStepLimitMarks(svg, theme);
  marks.interactionLayer.attr('tabindex', 0).attr('role', 'group').attr('aria-label', labels.ariaLabel);
  marks.labelLayer.attr('tabindex', 0).attr('role', 'group').attr('aria-label', labels.labelsAriaLabel);
  root.append('p').attr('class', 'step-limit__note').text(labels.note);
  const announcer = root.append('p').attr('class', 'visually-hidden').attr('aria-live', 'polite');

  const tooltip = createTooltip();
  const table = createStepLimitTable(container, {
    modelLabels, measure, isFiltered: (model) => currentState.models.has(model)
  });

  function isHighlighted(model) {
    return currentState.models.has(model) || hoveredModel === model;
  }

  function labelText(curve) {
    return formatEndLabel(modelLabels.get(curve.model), curve.finalRate);
  }

  function findCurve(model) {
    return curves.find((curve) => curve.model === model) ?? null;
  }

  function toggleModel(model) {
    state.dispatch({ type: 'toggleModel', model });
  }

  function renderK95Summary() {
    k95Summary.selectAll('*').remove();
    const items = formatK95SummaryItems(curves.map((curve) => ({
      shortLabel: MODEL_SHORT_LABELS[curve.model], k95: curve.k95
    })), measure);
    k95Summary.text(labels.k95Prefix);
    items.forEach((text, index) => {
      if (index > 0) {
        k95Summary.append('span').text(', ');
      }
      k95Summary.append(isHighlighted(curves[index].model) ? 'strong' : 'span').text(text);
    });
    k95Summary.append('span').text('.');
  }

  // beside the ruler, resting on the x axis: below 54% there are only line segments, no labels or markers
  function rulerAnchor(k) {
    const rect = svg.node().getBoundingClientRect();
    return {
      clientX: rect.left + layout.x(k),
      clientY: rect.top + layout.plotBottom - TOOLTIP_AXIS_GAP,
      side: k > X_MAX / 2 ? 'left' : 'right',
      align: 'bottom'
    };
  }

  function rulerEntries(k) {
    return curves.map((curve) => ({ shortLabel: MODEL_SHORT_LABELS[curve.model], curve, rate: rateAt(curve, k) }));
  }

  function rulerTooltipContent(k) {
    return {
      title: formatLimitTitle(k, measure),
      rows: rulerEntries(k).map(({ curve, rate }) => ({ label: modelLabels.get(curve.model), value: formatPercent(rate) }))
    };
  }

  function showMarkerTooltip(event, curve) {
    tooltip.show(event, {
      title: modelLabels.get(curve.model),
      rows: [
        { label: labels.tooltip.k95, value: formatLimitWithRate(curve.k95, measure, curve.rate[curve.k95]) },
        { label: labels.tooltip.k90, value: formatLimitWithRate(curve.k90, measure, curve.rate[curve.k90]) },
        { label: labels.tooltip.finalRate, value: formatPercent(curve.finalRate) },
        { label: labels.tooltip.maxObserved, value: formatLimitCount(curve.maxObserved, measure) }
      ],
      note: formatK95Sentence(curve.k95, measure)
    });
  }

  function setHovered(model) {
    if (model !== hoveredModel) {
      hoveredModel = model;
      recolor();
    }
  }

  function clampK(k) {
    return Math.min(X_MAX, Math.max(0, Math.round(k)));
  }

  function showKeyboardCursor() {
    marks.showRuler(cursorK);
    marks.showOutline({ x0: layout.plotLeft, y0: layout.plotTop, x1: layout.plotRight, y1: layout.plotBottom });
    tooltip.showBeside(rulerAnchor(cursorK), rulerTooltipContent(cursorK));
    announcer.text(formatStepLimitCursor(cursorK, measure, rulerEntries(cursorK)));
  }

  function showLabelCursor() {
    const curve = findCurve(labelCursor);
    const box = curve ? marks.labelBox(curve.model) : null;
    if (!box) {
      labelCursor = null;
      marks.showOutline(null);
      return;
    }
    marks.showOutline(box);
    announcer.text(formatStepLimitLabelCursor({
      modelLabel: modelLabels.get(curve.model),
      curve,
      measure,
      isFiltered: currentState.models.has(curve.model)
    }));
  }

  function hidePointer() {
    marks.showRuler(null);
    tooltip.hide();
    setHovered(null);
  }

  // the hit paths sit over the overlay, so the group (not the overlay) tracks the pointer
  marks.interactionLayer
    .on('pointermove', (event) => {
      if (!layout) {
        return;
      }
      const [px] = d3.pointer(event, svg.node());
      const k = clampK(layout.x.invert(px));
      marks.showRuler(k);
      const target = event.target.closest('.step-limit__hit, .step-limit__marker');
      setHovered(target ? d3.select(target).datum().model : null);
      if (event.target.closest('.step-limit__k95')) {
        showMarkerTooltip(event, d3.select(target).datum());
      } else {
        tooltip.show(event, rulerTooltipContent(k));
      }
    })
    .on('pointerleave', hidePointer)
    .on('click', (event) => {
      const target = event.target.closest('.step-limit__hit, .step-limit__marker');
      if (target) {
        toggleModel(d3.select(target).datum().model);
      }
    })
    .on('keydown', (event) => {
      if (!layout || curves.length === 0) {
        return;
      }
      const step = event.shiftKey ? SHIFT_STEP : 1;
      const moves = {
        ArrowLeft: () => cursorK - step,
        ArrowRight: () => cursorK + step,
        Home: () => 0,
        End: () => X_MAX
      };
      if (moves[event.key]) {
        event.preventDefault();
        cursorK = clampK(moves[event.key]());
        showKeyboardCursor();
      }
    })
    .on('focus', (event) => {
      if (layout && curves.length > 0 && event.target.matches(':focus-visible')) {
        cursorK = cursorK ?? KEYBOARD_START_K;
        showKeyboardCursor();
      }
    })
    .on('blur', () => {
      cursorK = null;
      marks.showOutline(null);
      marks.showRuler(null);
      tooltip.hide();
    });

  marks.labelLayer
    .on('pointerover', (event) => {
      const node = event.target.closest('text');
      setHovered(node ? d3.select(node).datum().model : null);
    })
    .on('pointerleave', () => setHovered(null))
    .on('click', (event) => {
      const node = event.target.closest('text');
      if (node) {
        toggleModel(d3.select(node).datum().model);
      }
    })
    .on('keydown', (event) => {
      if (curves.length === 0) {
        return;
      }
      const index = labelCursor ? curves.findIndex((curve) => curve.model === labelCursor) : -1;
      const moves = {
        ArrowUp: () => Math.max(0, index - 1),
        ArrowDown: () => Math.min(curves.length - 1, index + 1),
        Home: () => 0,
        End: () => curves.length - 1
      };
      if (moves[event.key]) {
        event.preventDefault();
        labelCursor = curves[moves[event.key]()].model;
        showLabelCursor();
      } else if ((event.key === 'Enter' || event.key === ' ') && findCurve(labelCursor)) {
        event.preventDefault();
        toggleModel(labelCursor);
      }
    })
    .on('focus', (event) => {
      if (!labelCursor && curves.length > 0 && event.target.matches(':focus-visible')) {
        labelCursor = curves[0].model;
        showLabelCursor();
      }
    })
    .on('blur', () => {
      labelCursor = null;
      marks.showOutline(null);
    });

  function recolor() {
    marks.recolor(isHighlighted);
    renderK95Summary();
    table.update(curves);
    if (labelCursor) {
      showLabelCursor();
    }
  }

  function render() {
    const isEmpty = curves.length === 0;
    emptyMessage.property('hidden', !isEmpty);
    svg.style('display', isEmpty ? 'none' : null);
    k95Summary.property('hidden', isEmpty);
    if (isEmpty || width === 0) {
      layout = null;
      table.update(curves);
      return;
    }
    const widths = marks.measureLabels(curves, labelText);
    layout = computeStepLimitLayout(curves, { width, widths });
    marks.render(layout, curves, { measure, labelText });
    recolor();
    if (cursorK !== null) {
      showKeyboardCursor();
    }
  }

  function rebuild() {
    curves = selectStepLimitCurves(data, currentState, measure, MODEL_ORDER).filter(Boolean);
    tooltip.hide();
    render();
  }

  function setMeasure(id) {
    if (id === measure) {
      return;
    }
    measure = id;
    controls.setMeasure(measure);
    table.setMeasure(measure);
    rebuild();
  }

  function update(nextState, changedKeys) {
    currentState = nextState;
    if (changedKeys.includes('repo') || changedKeys.includes('difficultyGroups')) {
      rebuild();
    } else if (changedKeys.includes('models') && layout) {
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
