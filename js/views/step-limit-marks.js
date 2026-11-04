import { LABELS, formatCount, formatPercentRounded } from '../labels.js';
import { X_MAX } from '../derive/step-limit-layout.js';

const X_TICKS = d3.range(0, X_MAX + 1, 50);
const Y_TICKS = [0, 0.25, 0.5, 0.75, 1];
const HIGHLIGHT_WIDTH = 2.5;
const HIT_WIDTH = 12;
const TICK_SIZE = 4;
const X_TITLE_OFFSET = 36;
const Y_TITLE_X = 12;
const K95_NUMBER_DX = -5;
const K95_NUMBER_DY = -7;
const OUTLINE_INSET = 2;

const curveKey = (curve) => curve.model;

/**
 * SVG drawing of the step-limit curves. isHighlighted(model) picks black 2.5 px over the gray 2 px.
 * Interactive marks (hit paths, end dots, k95 markers) live in interactionLayer, end labels in labelLayer.
 */
export function createStepLimitMarks(svg, theme) {
  const { color, size } = theme;
  const line = d3.line().curve(d3.curveStepAfter);

  const gridLayer = svg.append('g').attr('class', 'step-limit__grid').attr('aria-hidden', 'true');
  const xAxisLayer = svg.append('g').attr('class', 'step-limit__axis').attr('aria-hidden', 'true');
  const yAxisLayer = svg.append('g').attr('class', 'step-limit__axis').attr('aria-hidden', 'true');
  const xTitle = svg.append('text').attr('class', 'step-limit__axis-title').attr('aria-hidden', 'true');
  const yTitle = svg.append('text').attr('class', 'step-limit__axis-title').attr('aria-hidden', 'true')
    .text(LABELS.stepLimit.axis.y);
  const interactionLayer = svg.append('g').attr('class', 'step-limit__plot');
  const overlay = interactionLayer.append('rect').attr('class', 'step-limit__overlay');
  const lineLayer = interactionLayer.append('g').attr('class', 'step-limit__lines').attr('aria-hidden', 'true');
  const ruler = interactionLayer.append('line').attr('class', 'step-limit__ruler')
    .attr('stroke', color.axis).attr('visibility', 'hidden');
  const hitLayer = interactionLayer.append('g').attr('class', 'step-limit__hits').attr('aria-hidden', 'true');
  const markerLayer = interactionLayer.append('g').attr('class', 'step-limit__markers').attr('aria-hidden', 'true');
  const labelLayer = svg.append('g').attr('class', 'step-limit__labels');
  const outline = svg.append('rect').attr('class', 'step-limit__outline').attr('visibility', 'hidden');

  let layout = null;

  function points(curve) {
    return d3.range(0, curve.maxObserved + 1).map((k) => [layout.x(k), layout.y(curve.rate[k])]);
  }

  function renderAxes(measure) {
    const { x, y, plotLeft, plotRight, plotTop, plotBottom } = layout;
    gridLayer.selectAll('line')
      .data(Y_TICKS)
      .join('line')
      .attr('x1', plotLeft).attr('x2', plotRight)
      .attr('y1', y).attr('y2', y)
      .attr('stroke', color.grid);
    xAxisLayer.attr('transform', `translate(0,${plotBottom})`)
      .call(d3.axisBottom(x).tickValues(X_TICKS).tickFormat(formatCount).tickSize(TICK_SIZE).tickSizeOuter(0));
    yAxisLayer.attr('transform', `translate(${plotLeft},0)`)
      .call(d3.axisLeft(y).tickValues(Y_TICKS).tickFormat(formatPercentRounded).tickSize(TICK_SIZE).tickSizeOuter(0));
    xTitle.attr('x', (plotLeft + plotRight) / 2).attr('y', plotBottom + X_TITLE_OFFSET)
      .text(LABELS.stepLimit.axis.x[measure]);
    yTitle.attr('transform', `translate(${Y_TITLE_X},${(plotTop + plotBottom) / 2}) rotate(-90)`);
    overlay.attr('x', plotLeft).attr('y', plotTop)
      .attr('width', plotRight - plotLeft).attr('height', plotBottom - plotTop);
    ruler.attr('y1', plotTop).attr('y2', plotBottom);
  }

  function renderCurves(curves) {
    lineLayer.selectAll('path')
      .data(curves, curveKey)
      .join('path')
      .attr('class', 'step-limit__line')
      .attr('d', (curve) => line(points(curve)));
    hitLayer.selectAll('path')
      .data(curves, curveKey)
      .join('path')
      .attr('class', 'step-limit__hit')
      .attr('stroke-width', HIT_WIDTH)
      .attr('d', (curve) => line(points(curve)));

    const markers = markerLayer.selectAll('g')
      .data(curves, curveKey)
      .join((enter) => {
        const group = enter.append('g').attr('class', 'step-limit__marker');
        group.append('circle').attr('class', 'step-limit__end-dot');
        group.append('circle').attr('class', 'step-limit__k95');
        group.append('text').attr('class', 'step-limit__k95-number text-halo');
        return group;
      });
    markers.select('.step-limit__end-dot')
      .attr('cx', (curve) => layout.x(curve.maxObserved)).attr('cy', (curve) => layout.y(curve.finalRate))
      .attr('r', size.pointSize / 2);
    markers.select('.step-limit__k95')
      .attr('cx', (curve) => layout.x(curve.k95)).attr('cy', (curve) => layout.y(curve.rate[curve.k95]))
      .attr('r', size.pointSize / 2)
      .attr('fill', color.surface)
      .attr('stroke-width', size.lineWidth);
    // above-left of a point on a rising step curve is clear of the curve itself
    markers.select('.step-limit__k95-number')
      .attr('x', (curve) => layout.x(curve.k95) + K95_NUMBER_DX)
      .attr('y', (curve) => layout.y(curve.rate[curve.k95]) + K95_NUMBER_DY)
      .text((curve) => formatCount(curve.k95));
  }

  function renderLabels(curves, labelText) {
    labelLayer.selectAll('text')
      .data(curves, curveKey)
      .join('text')
      .attr('class', 'step-limit__end-label text-halo')
      .attr('x', (curve) => layout.labels.get(curve.model).x)
      .attr('y', (curve) => layout.labels.get(curve.model).y)
      .attr('text-anchor', (curve) => layout.labels.get(curve.model).anchor)
      .text(labelText);
  }

  return {
    // writes the label texts first so the layout can size the right margin from their real widths
    measureLabels(curves, labelText) {
      const widths = new Map();
      labelLayer.selectAll('text')
        .data(curves, curveKey)
        .join('text')
        .attr('class', 'step-limit__end-label text-halo')
        .text(labelText)
        .each(function measure(curve) {
          widths.set(curve.model, this.getComputedTextLength());
        });
      return widths;
    },

    render(nextLayout, curves, { measure, labelText }) {
      layout = nextLayout;
      svg.attr('width', layout.width).attr('height', layout.height);
      renderAxes(measure);
      renderCurves(curves);
      renderLabels(curves, labelText);
    },

    recolor(isHighlighted) {
      const stroke = (curve) => (isHighlighted(curve.model) ? color.text : color.axis);
      lineLayer.selectAll('path')
        .attr('stroke', stroke)
        .attr('stroke-width', (curve) => (isHighlighted(curve.model) ? HIGHLIGHT_WIDTH : size.lineWidth))
        .filter((curve) => isHighlighted(curve.model))
        .raise();
      const markers = markerLayer.selectAll('.step-limit__marker');
      markers.select('.step-limit__end-dot').attr('fill', stroke);
      markers.select('.step-limit__k95').attr('stroke', stroke);
      markers.classed('is-active', (curve) => isHighlighted(curve.model))
        .filter((curve) => isHighlighted(curve.model))
        .raise();
      labelLayer.selectAll('text').classed('is-active', (curve) => isHighlighted(curve.model));
    },

    showRuler(k) {
      ruler.attr('visibility', k === null ? 'hidden' : 'visible');
      if (k !== null) {
        ruler.attr('x1', layout.x(k)).attr('x2', layout.x(k));
      }
    },

    showOutline(box) {
      outline.attr('visibility', box ? 'visible' : 'hidden');
      if (box) {
        outline
          .attr('x', box.x0 - OUTLINE_INSET).attr('y', box.y0 - OUTLINE_INSET)
          .attr('width', box.x1 - box.x0 + 2 * OUTLINE_INSET).attr('height', box.y1 - box.y0 + 2 * OUTLINE_INSET);
      }
    },

    labelBox(model) {
      const node = labelLayer.selectAll('text').filter((curve) => curve.model === model).node();
      if (!node) {
        return null;
      }
      const { x, y, width, height } = node.getBBox();
      return { x0: x, y0: y, x1: x + width, y1: y + height };
    },

    interactionLayer,
    labelLayer
  };
}
