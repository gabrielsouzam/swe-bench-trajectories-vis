import { LABELS, formatCount } from '../labels.js';

export const PANEL_HEIGHT = 300;
// 232 px of plot height gives ~7.6 px per failed command: integer rows stay apart in the dense 0–8 band
const MARGIN = { top: 28, right: 12, bottom: 40, left: 44 };
const X_DOMAIN = [5, 256];
// below zero because the jitter pushes zero-error runs down to −0.3
const Y_DOMAIN = [-0.5, 30];
const X_TICKS = [8, 16, 32, 64, 128, 256];
const Y_TICKS = [0, 10, 20, 30];
const POINT_OPACITY = 0.6;
const HOVER_RADIUS = 8;
const CROSS_ARM = 7;
const FOCUS_HALO_EXTRA = 2;

const CROSS_PATH = `M${-CROSS_ARM},0H${CROSS_ARM}M0,${-CROSS_ARM}V${CROSS_ARM}`;

/**
 * One model's panel: axes, points, median crosses, brush and focus ring. Owns no shared state;
 * reports brushing and hover through the callbacks and is redrawn by the scatter plot.
 */
export function createScatterPanel(parent, { model, title, theme, positions, drawRank, callbacks }) {
  const x = d3.scaleLog().domain(X_DOMAIN);
  const y = d3.scaleLinear().domain(Y_DOMAIN).range([PANEL_HEIGHT - MARGIN.bottom, MARGIN.top]);
  const pointRadius = theme.size.pointSize / 2;
  const colorOf = (run) => (run.resolved ? theme.color.resolved : theme.color.failed);

  let width = 0;
  let runs = [];
  let medians = null;
  let status = 'ok';
  let selection = new Set();
  let focusRun = null;
  let rect = null;
  let delaunay = null;

  const root = d3.select(parent).append('div').attr('class', 'scatter-plot__panel');
  const svg = root.append('svg').attr('class', 'scatter-plot__svg').attr('aria-hidden', 'true')
    .attr('height', PANEL_HEIGHT);
  const titleText = svg.append('text').attr('class', 'scatter-plot__title')
    .attr('x', MARGIN.left).attr('y', MARGIN.top - 12).text(title);
  const frame = svg.append('rect').attr('class', 'scatter-plot__frame');
  const xAxis = svg.append('g').attr('class', 'scatter-plot__axis');
  const yAxis = svg.append('g').attr('class', 'scatter-plot__axis')
    .attr('transform', `translate(${MARGIN.left},0)`);
  const xTitle = svg.append('text').attr('class', 'scatter-plot__axis-title')
    .attr('y', PANEL_HEIGHT - 4).attr('text-anchor', 'end').text(LABELS.scatter.axes.steps);
  svg.append('text').attr('class', 'scatter-plot__axis-title')
    .attr('transform', `translate(12,${(MARGIN.top + PANEL_HEIGHT - MARGIN.bottom) / 2}) rotate(-90)`)
    .attr('text-anchor', 'middle').text(LABELS.scatter.axes.failedCommands);
  const pointLayer = svg.append('g');
  const medianLayer = svg.append('g');
  const focusHalo = svg.append('circle').attr('class', 'scatter-plot__focus-halo')
    .attr('r', pointRadius + FOCUS_HALO_EXTRA).attr('fill', 'none').attr('stroke', theme.color.surface);
  const focusRing = svg.append('circle').attr('class', 'scatter-plot__focus')
    .attr('r', pointRadius).attr('stroke', theme.color.text);
  const message = svg.append('text').attr('class', 'scatter-plot__message').attr('text-anchor', 'middle')
    .attr('y', (MARGIN.top + PANEL_HEIGHT - MARGIN.bottom) / 2);
  const brushLayer = svg.append('g').attr('class', 'scatter-plot__brush');
  const medianText = root.append('p').attr('class', 'scatter-plot__medians');

  const px = (runId) => x(positions.get(runId).x);
  const py = (runId) => y(positions.get(runId).y);

  function toDataRect([[left, top], [right, bottom]]) {
    return { x0: x.invert(left), x1: x.invert(right), y0: y.invert(bottom), y1: y.invert(top) };
  }

  function toPixels({ x0, x1, y0, y1 }) {
    return [[x(x0), y(y1)], [x(x1), y(y0)]];
  }

  const brush = d3.brush()
    .on('start', (event) => {
      if (event.sourceEvent) {
        callbacks.onBrushStart(model);
      }
    })
    .on('brush end', (event) => {
      if (!event.sourceEvent) {
        return;
      }
      rect = event.selection ? toDataRect(event.selection) : null;
      callbacks.onBrush(model, rect, event.type === 'end');
    });

  function hitRunAt(event) {
    if (!delaunay || runs.length === 0) {
      return null;
    }
    const [mx, my] = d3.pointer(event, svg.node());
    const index = delaunay.find(mx, my);
    const run = runs[index];
    return Math.hypot(px(run.id) - mx, py(run.id) - my) <= HOVER_RADIUS ? run.id : null;
  }

  brushLayer
    .on('pointermove', (event) => callbacks.onHover(event, hitRunAt(event)))
    .on('pointerleave', () => callbacks.onLeave());

  function drawPoints() {
    pointLayer.selectAll('circle')
      .data(runs, (run) => run.id)
      .join('circle')
      .attr('class', 'scatter-plot__point')
      .attr('r', pointRadius)
      .attr('stroke', theme.color.surface)
      .attr('cx', (run) => px(run.id))
      .attr('cy', (run) => py(run.id));
    delaunay = d3.Delaunay.from(runs, (run) => px(run.id), (run) => py(run.id));
    recolor(selection);
  }

  function drawMedians() {
    const crosses = status === 'ok' && medians
      ? ['resolved', 'failed'].filter((key) => medians[key]).map((key) => ({ key, ...medians[key] }))
      : [];
    const groups = medianLayer.selectAll('g')
      .data(crosses, (cross) => cross.key)
      .join((enter) => {
        const group = enter.append('g').attr('class', 'scatter-plot__median');
        group.append('path').attr('class', 'scatter-plot__median-halo').attr('stroke', theme.color.surface);
        group.append('path').attr('class', 'scatter-plot__median-outline').attr('stroke', theme.color.text);
        group.append('path').attr('class', 'scatter-plot__median-fill')
          .attr('stroke', (cross) => (cross.key === 'resolved' ? theme.color.resolved : theme.color.failed));
        group.selectAll('path').attr('d', CROSS_PATH);
        return group;
      });
    // failed medians are drawn as × so they stay distinct from the resolved + where they touch
    groups.attr('transform', (cross) => `translate(${x(cross.steps)},${y(cross.failedCommands)})`
      + (cross.key === 'failed' ? ' rotate(45)' : ''));
  }

  function drawFocus() {
    const visible = status === 'ok' && focusRun !== null;
    focusHalo.attr('display', visible ? null : 'none');
    focusRing.attr('display', visible ? null : 'none');
    if (visible) {
      focusHalo.attr('cx', px(focusRun.id)).attr('cy', py(focusRun.id));
      focusRing.attr('cx', px(focusRun.id)).attr('cy', py(focusRun.id)).attr('fill', colorOf(focusRun));
    }
  }

  function drawStatus() {
    titleText.classed('is-inactive', status === 'outOfFilter');
    message.text(status === 'ok' ? '' : LABELS.scatter.panel[status]);
    brushLayer.style('display', status === 'ok' ? null : 'none');
  }

  function recolor(nextSelection) {
    selection = nextSelection;
    const hasSelection = selection.size > 0;
    const isSelected = (run) => selection.has(run.id);
    pointLayer.selectAll('circle')
      .attr('fill', (run) => (hasSelection && !isSelected(run) ? theme.color.grid : colorOf(run)))
      .attr('fill-opacity', (run) => (hasSelection && !isSelected(run) ? 1 : POINT_OPACITY))
      .sort((a, b) => (isSelected(a) - isSelected(b)) || (drawRank.get(a.id) - drawRank.get(b.id)));
  }

  function resize(nextWidth) {
    width = nextWidth;
    x.range([MARGIN.left, width - MARGIN.right]);
    svg.attr('width', width);
    frame.attr('x', MARGIN.left).attr('y', MARGIN.top)
      .attr('width', width - MARGIN.left - MARGIN.right)
      .attr('height', PANEL_HEIGHT - MARGIN.top - MARGIN.bottom);
    xAxis.attr('transform', `translate(0,${PANEL_HEIGHT - MARGIN.bottom})`)
      .call(d3.axisBottom(x).tickValues(X_TICKS).tickFormat(formatCount).tickSizeOuter(0));
    yAxis.call(d3.axisLeft(y).tickValues(Y_TICKS).tickFormat(formatCount).tickSizeOuter(0));
    xTitle.attr('x', width - MARGIN.right);
    message.attr('x', (MARGIN.left + width - MARGIN.right) / 2);
    brush.extent([[MARGIN.left, MARGIN.top], [width - MARGIN.right, PANEL_HEIGHT - MARGIN.bottom]]);
    brushLayer.call(brush);
    brushLayer.call(brush.move, rect ? toPixels(rect) : null);
    drawPoints();
    drawMedians();
    drawFocus();
  }

  new ResizeObserver(([entry]) => {
    const nextWidth = Math.floor(entry.contentRect.width);
    if (nextWidth > 0 && nextWidth !== width) {
      resize(nextWidth);
    }
  }).observe(root.node());

  return {
    model,
    render(next) {
      ({ runs, medians, status } = next);
      medianText.text(next.medianText);
      drawStatus();
      if (width > 0) {
        drawPoints();
        drawMedians();
        drawFocus();
      }
    },
    recolor,
    showFocus(run) {
      focusRun = run;
      if (width > 0) {
        drawFocus();
      }
    },
    clearBrush() {
      rect = null;
      if (width > 0) {
        brushLayer.call(brush.move, null);
      }
    }
  };
}
