const POINTER_OFFSET = 14;
const VIEWPORT_MARGIN = 8;

/**
 * Floating tooltip positioned next to the pointer. Content is written with textContent only.
 * note: optional free text shown below the rows (e.g. a command line).
 */
export function createTooltip() {
  const element = d3.select(document.body)
    .append('div')
    .attr('class', 'tooltip')
    .attr('role', 'tooltip')
    .property('hidden', true);

  function place(event) {
    const node = element.node();
    const { width, height } = node.getBoundingClientRect();
    let left = event.clientX + POINTER_OFFSET;
    let top = event.clientY + POINTER_OFFSET;
    if (left + width > window.innerWidth - VIEWPORT_MARGIN) {
      left = event.clientX - POINTER_OFFSET - width;
    }
    if (top + height > window.innerHeight - VIEWPORT_MARGIN) {
      top = event.clientY - POINTER_OFFSET - height;
    }
    element.style('left', `${Math.max(VIEWPORT_MARGIN, left)}px`)
      .style('top', `${Math.max(VIEWPORT_MARGIN, top)}px`);
  }

  function show(event, { title, rows, note }) {
    element.selectAll('*').remove();
    element.append('p').attr('class', 'tooltip__title').text(title);
    const list = element.append('dl').attr('class', 'tooltip__rows');
    for (const { label, value } of rows) {
      list.append('dt').text(label);
      list.append('dd').text(value);
    }
    if (note) {
      element.append('p').attr('class', 'tooltip__note').text(note);
    }
    element.property('hidden', false);
    place(event);
  }

  function hide() {
    element.property('hidden', true);
  }

  return { show, hide };
}
