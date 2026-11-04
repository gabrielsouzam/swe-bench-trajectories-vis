/**
 * items: [{ label, color, shape }] with shape 'line', 'square', 'triangle', 'circle', 'ring' (an open circle),
 * 'tick' (a vertical stroke), 'plus' or 'cross' (a plus turned 45°).
 */
export function createLegend(container, items) {
  const list = d3.select(container)
    .append('ul')
    .attr('class', 'legend');

  const entries = list.selectAll('li')
    .data(items)
    .join('li')
    .attr('class', 'legend__item');

  entries.append('span')
    .attr('class', (item) => `legend__swatch legend__swatch--${item.shape ?? 'square'}`)
    .attr('aria-hidden', 'true')
    .style('background-color', (item) => item.color);

  entries.append('span').text((item) => item.label);

  return list.node();
}
