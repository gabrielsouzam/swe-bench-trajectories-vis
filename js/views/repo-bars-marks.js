import { MODEL_SHORT_LABELS, formatPercent, formatPercentRounded, formatRepoOption } from '../labels.js';
import {
  BAR_GAP, BAR_HEIGHT, MODEL_LABEL_WIDTH, REPO_LABEL_WIDTH, TICK_OVERHANG, VALUE_LABEL_WIDTH
} from '../derive/repo-bars-layout.js';

const LABEL_GAP = 6;
const VALUE_GAP = 4;
const CAP_HEIGHT = 6;
const CASING_EXTRA = 2;
const OUTLINE_INSET = 1.5;
const X_TICKS = [0, 0.25, 0.5, 0.75, 1];

const barKey = (bar) => `${bar.repo}|${bar.model}`;

/**
 * Drawing of the grouped bars. Emphasis is one of 'neutral' (no model or repo filter),
 * 'active' or 'dimmed'; it picks the bar fill and the colors that must contrast with it.
 */
export function createRepoBarMarks(svg, theme) {
  const { color } = theme;
  const palette = {
    neutral: { bar: color.axis, inner: color.surface, outer: color.textSecondary, tick: color.text },
    active: { bar: color.text, inner: color.surface, outer: color.textSecondary, tick: color.text },
    dimmed: { bar: color.grid, inner: color.axis, outer: color.axis, tick: color.axis }
  };

  const gridLayer = svg.append('g').attr('class', 'repo-bars__grid').attr('aria-hidden', 'true');
  const axisLayer = svg.append('g').attr('class', 'repo-bars__axis').attr('aria-hidden', 'true');
  const repoLayer = svg.append('g').attr('class', 'repo-bars__repos');
  const barLayer = svg.append('g').attr('class', 'repo-bars__bars');
  const outline = svg.append('rect').attr('class', 'repo-bars__outline').attr('visibility', 'hidden');

  function renderAxis(layout) {
    gridLayer.selectAll('line')
      .data(X_TICKS)
      .join('line')
      .attr('x1', layout.x).attr('x2', layout.x)
      .attr('y1', layout.plotTop).attr('y2', layout.plotBottom)
      .attr('stroke', color.grid);
    axisLayer
      .attr('transform', `translate(0,${layout.plotTop - 4})`)
      .call(d3.axisTop(layout.x).tickValues(X_TICKS).tickFormat(formatPercentRounded).tickSize(4).tickSizeOuter(0));
  }

  function renderRepos(layout) {
    repoLayer.selectAll('text')
      .data(layout.groups, (group) => group.repo)
      .join('text')
      .attr('class', 'repo-bars__repo-label')
      .attr('x', 0)
      .attr('y', (group) => group.y + group.height / 2)
      .text((group) => formatRepoOption(group.repo, group.n));
  }

  function appendBar(enter) {
    const bar = enter.append('g').attr('class', 'repo-bars__bar');
    bar.append('rect').attr('class', 'repo-bars__hit');
    bar.append('rect').attr('class', 'repo-bars__fill');
    bar.append('line').attr('class', 'repo-bars__ci repo-bars__ci--inner');
    bar.append('line').attr('class', 'repo-bars__ci repo-bars__ci--outer');
    bar.append('line').attr('class', 'repo-bars__cap repo-bars__cap--lower');
    bar.append('line').attr('class', 'repo-bars__cap repo-bars__cap--upper');
    bar.append('line').attr('class', 'repo-bars__tick-casing');
    bar.append('line').attr('class', 'repo-bars__tick');
    bar.append('text').attr('class', 'repo-bars__model-label');
    bar.append('text').attr('class', 'repo-bars__value');
    return bar;
  }

  function renderBars(layout, modelRates) {
    const { x, plotLeft, plotRight } = layout;
    const middle = BAR_HEIGHT / 2;
    const bars = barLayer.selectAll('.repo-bars__bar')
      .data(layout.bars, barKey)
      .join(appendBar)
      .attr('transform', (bar) => `translate(0,${bar.y})`);

    // the hit target spans the whole row, so a 0% bar (no rectangle) still takes hover and click
    bars.select('.repo-bars__hit')
      .attr('x', plotLeft).attr('y', -BAR_GAP / 2)
      .attr('width', plotRight - plotLeft + VALUE_LABEL_WIDTH).attr('height', BAR_HEIGHT + BAR_GAP);
    bars.select('.repo-bars__fill')
      .attr('x', plotLeft).attr('y', 0)
      .attr('width', (bar) => x(bar.rate) - plotLeft).attr('height', BAR_HEIGHT);
    bars.select('.repo-bars__ci--inner')
      .attr('x1', (bar) => x(bar.lower)).attr('x2', (bar) => x(bar.rate))
      .attr('y1', middle).attr('y2', middle)
      .attr('visibility', (bar) => (bar.rate > bar.lower ? 'visible' : 'hidden'));
    bars.select('.repo-bars__ci--outer')
      .attr('x1', (bar) => x(bar.rate)).attr('x2', (bar) => x(bar.upper))
      .attr('y1', middle).attr('y2', middle)
      .attr('visibility', (bar) => (bar.upper > bar.rate ? 'visible' : 'hidden'));
    bars.select('.repo-bars__cap--lower')
      .attr('x1', (bar) => x(bar.lower)).attr('x2', (bar) => x(bar.lower))
      .attr('y1', middle - CAP_HEIGHT / 2).attr('y2', middle + CAP_HEIGHT / 2);
    bars.select('.repo-bars__cap--upper')
      .attr('x1', (bar) => x(bar.upper)).attr('x2', (bar) => x(bar.upper))
      .attr('y1', middle - CAP_HEIGHT / 2).attr('y2', middle + CAP_HEIGHT / 2);
    bars.selectAll('.repo-bars__tick, .repo-bars__tick-casing')
      .attr('x1', (bar) => x(modelRates.get(bar.model))).attr('x2', (bar) => x(modelRates.get(bar.model)))
      .attr('y1', -TICK_OVERHANG).attr('y2', BAR_HEIGHT + TICK_OVERHANG);
    bars.select('.repo-bars__tick-casing')
      .attr('stroke', color.surface)
      .attr('stroke-width', theme.size.lineWidth + CASING_EXTRA);
    bars.select('.repo-bars__tick')
      .attr('stroke-width', theme.size.lineWidth);
    bars.select('.repo-bars__model-label')
      .attr('x', REPO_LABEL_WIDTH + MODEL_LABEL_WIDTH - LABEL_GAP).attr('y', middle)
      .text((bar) => MODEL_SHORT_LABELS[bar.model]);
    bars.select('.repo-bars__value')
      .attr('x', (bar) => x(bar.upper) + VALUE_GAP).attr('y', middle)
      .text((bar) => formatPercent(bar.rate));
  }

  return {
    render(layout, modelRates) {
      svg.attr('width', layout.width).attr('height', layout.height);
      renderAxis(layout);
      renderRepos(layout);
      renderBars(layout, modelRates);
    },

    recolor(emphasisOf, isRepoFiltered) {
      const bars = barLayer.selectAll('.repo-bars__bar');
      const colors = (bar) => palette[emphasisOf(bar)];
      bars.classed('is-dimmed', (bar) => emphasisOf(bar) === 'dimmed');
      bars.select('.repo-bars__fill').attr('fill', (bar) => colors(bar).bar);
      bars.select('.repo-bars__ci--inner').attr('stroke', (bar) => colors(bar).inner);
      bars.select('.repo-bars__ci--outer').attr('stroke', (bar) => colors(bar).outer);
      bars.select('.repo-bars__tick').attr('stroke', (bar) => colors(bar).tick);
      bars.select('.repo-bars__cap--lower')
        .attr('stroke', (bar) => (bar.rate > bar.lower ? colors(bar).inner : colors(bar).outer));
      bars.select('.repo-bars__cap--upper')
        .attr('stroke', (bar) => (bar.upper > bar.rate ? colors(bar).outer : colors(bar).inner));
      repoLayer.selectAll('text').classed('is-dimmed', (group) => !isRepoFiltered(group.repo));
    },

    showOutline(box) {
      outline.attr('visibility', box ? 'visible' : 'hidden');
      if (box) {
        outline
          .attr('x', box.x - OUTLINE_INSET).attr('y', box.y - OUTLINE_INSET)
          .attr('width', box.width + 2 * OUTLINE_INSET).attr('height', box.height + 2 * OUTLINE_INSET);
      }
    },

    barLayer,
    repoLayer
  };
}
