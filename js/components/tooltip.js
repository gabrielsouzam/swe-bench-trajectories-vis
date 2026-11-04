const POINTER_OFFSET = 14;
const VIEWPORT_MARGIN = 8;

/**
 * Floating tooltip positioned next to the pointer. Content is written with textContent only.
 * note: optional free text shown below the rows (e.g. a command line).
 * showBeside places it beside an anchor instead, for keyboard cursors that must not cover the marks under
 * the pointer position. align: 'center' (default) centers it on the anchor; 'bottom' puts its bottom edge there.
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
    clampToViewport(left, top);
  }

  function clampToViewport(left, top) {
    element.style('left', `${Math.max(VIEWPORT_MARGIN, left)}px`)
      .style('top', `${Math.max(VIEWPORT_MARGIN, top)}px`);
  }

  function placeBeside({ clientX, clientY, side, align = 'center' }) {
    const { width, height } = element.node().getBoundingClientRect();
    const left = side === 'left' ? clientX - POINTER_OFFSET - width : clientX + POINTER_OFFSET;
    const top = align === 'bottom' ? clientY - height : clientY - height / 2;
    clampToViewport(
      Math.min(left, window.innerWidth - VIEWPORT_MARGIN - width),
      Math.min(top, window.innerHeight - VIEWPORT_MARGIN - height)
    );
  }

  function fill({ title, rows, note }) {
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
  }

  function show(event, content) {
    fill(content);
    place(event);
  }

  function showBeside(anchor, content) {
    fill(content);
    placeBeside(anchor);
  }

  function hide() {
    element.property('hidden', true);
  }

  return { show, showBeside, hide };
}
