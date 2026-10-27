import { formatMoveAxisLabel } from '../labels.js';
import { logTickValues } from '../derive/parallel-axes.js';
import { intervalFromPixels, pixelsFromInterval } from '../derive/brush-selection.js';

const TICK_SIZE = 4;
const BRUSH_HALF_WIDTH = 12;
const TITLE_GAP = 16;
const TITLE_LINE_HEIGHT = 14;
const TITLE_WRAP_LENGTH = 14;

function splitTitle(text) {
  if (text.length <= TITLE_WRAP_LENGTH || !text.includes(' ')) {
    return [text];
  }
  const spaces = Array.from(text.matchAll(/ /g), (match) => match.index);
  const cut = d3.least(spaces, (index) => Math.abs(index - text.length / 2));
  return [text.slice(0, cut), text.slice(cut + 1)];
}

function isEmptyInterval(interval) {
  return interval.groups !== undefined && interval.groups.size === 0;
}

/**
 * SVG layer of the parallel coordinates: axes, per-axis brushes and draggable titles.
 * Brush intervals are reported in data units; axis order changes are reported, not applied.
 */
export function createAxesLayer(svg, {
  axes, scales, titles, top, bottom, formatTick, onBrush, onAxisDrag, onReorder
}) {
  const intervals = new Map();
  const brushes = new Map();
  let layout = null;
  let dragOrder = null;

  const root = svg.append('g').attr('class', 'parallel-coordinates__axes');
  const groups = root.selectAll('g')
    .data(axes, (axis) => axis.id)
    .join('g')
    .attr('class', 'parallel-coordinates__axis');

  groups.append('g')
    .attr('aria-hidden', 'true')
    .each(function drawAxis(axis) {
      const scale = scales.get(axis.id);
      const generator = d3.axisLeft(scale)
        .tickSize(TICK_SIZE)
        .tickFormat((value) => formatTick(axis, value));
      if (axis.kind === 'log') {
        generator.tickValues(logTickValues(scale.domain()));
      }
      d3.select(this).call(generator)
        .selectAll('.tick text')
        .classed('text-halo', true);
    });

  function handleBrush(event, axis, node) {
    if (!event.sourceEvent) {
      return;
    }
    const scale = scales.get(axis.id);
    const interval = event.selection && intervalFromPixels(axis, scale, event.selection);
    if (interval && !isEmptyInterval(interval)) {
      intervals.set(axis.id, interval);
    } else {
      intervals.delete(axis.id);
    }
    if (event.type === 'end' && axis.kind === 'ordinal' && event.selection) {
      const snapped = intervals.has(axis.id) ? pixelsFromInterval(axis, scale, interval) : null;
      d3.select(node).call(brushes.get(axis.id).move, snapped);
    }
    onBrush(new Map(intervals));
  }

  groups.append('g')
    .attr('class', 'parallel-coordinates__brush')
    .each(function attachBrush(axis) {
      const node = this;
      const brush = d3.brushY()
        .extent([[-BRUSH_HALF_WIDTH, top], [BRUSH_HALF_WIDTH, bottom]])
        .on('start brush end', (event) => handleBrush(event, axis, node));
      brushes.set(axis.id, brush);
      d3.select(node).call(brush);
    });

  function moveAxisBy(axisId, step) {
    const order = layout.order.slice();
    const index = order.indexOf(axisId);
    const target = index + step;
    if (target < 0 || target >= order.length) {
      return;
    }
    [order[index], order[target]] = [order[target], order[index]];
    onReorder(order);
  }

  const drag = d3.drag()
    .container(root.node())
    .subject((event, axis) => ({ x: layout.xById.get(axis.id), y: 0 }))
    .on('start', function startDrag() {
      d3.select(this.parentNode).raise().classed('is-dragging', true);
    })
    .on('drag', (event, axis) => {
      const { slots } = layout;
      const positions = new Map(layout.xById);
      positions.set(axis.id, Math.max(slots[0], Math.min(slots[slots.length - 1], event.x)));
      dragOrder = layout.order.slice().sort((a, b) => positions.get(a) - positions.get(b));
      // neighbours snap to the slot of their new rank while the dragged axis follows the pointer
      dragOrder.forEach((id, rank) => {
        if (id !== axis.id) {
          positions.set(id, slots[rank]);
        }
      });
      groups.attr('transform', (d) => `translate(${positions.get(d.id)},0)`);
      onAxisDrag(dragOrder, positions);
    })
    .on('end', function endDrag() {
      d3.select(this.parentNode).classed('is-dragging', false);
      if (dragOrder) {
        onReorder(dragOrder);
        dragOrder = null;
      }
    });

  const titleLines = (axis) => splitTitle(titles[axis.id]);
  groups.append('text')
    .attr('class', 'parallel-coordinates__title text-halo')
    .attr('tabindex', 0)
    .attr('role', 'button')
    .attr('aria-label', (axis) => formatMoveAxisLabel(titles[axis.id]))
    .attr('y', (axis) => top - TITLE_GAP - (titleLines(axis).length - 1) * TITLE_LINE_HEIGHT)
    .call(drag)
    .on('keydown', (event, axis) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (step) {
        event.preventDefault();
        moveAxisBy(axis.id, step);
      }
    })
    .selectAll('tspan')
    .data(titleLines)
    .join('tspan')
    .attr('x', 0)
    .attr('dy', (line, index) => (index === 0 ? 0 : TITLE_LINE_HEIGHT))
    .text((line) => line);

  return {
    render(nextLayout) {
      layout = nextLayout;
      groups.attr('transform', (axis) => `translate(${layout.xById.get(axis.id)},0)`);
    },
    clearBrushes() {
      intervals.clear();
      groups.select('.parallel-coordinates__brush')
        .each(function removeBrush(axis) {
          d3.select(this).call(brushes.get(axis.id).move, null);
        });
    }
  };
}
