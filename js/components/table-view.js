import { LABELS } from '../labels.js';

/**
 * Toggleable table with the same data as a chart. The table is only built while open.
 * columns: [{ label, value(row), numeric }]; value returns the text shown in the cell.
 */
export function createTableView(container, { id, caption, columns }) {
  let rows = [];
  let isOpen = false;

  const root = d3.select(container).append('div').attr('class', 'table-view');

  const toggle = root.append('button')
    .attr('type', 'button')
    .attr('class', 'table-view__toggle')
    .attr('aria-expanded', 'false')
    .attr('aria-controls', id)
    .text(LABELS.tableView.show)
    .on('click', () => {
      isOpen = !isOpen;
      toggle.attr('aria-expanded', String(isOpen))
        .text(isOpen ? LABELS.tableView.hide : LABELS.tableView.show);
      panel.property('hidden', !isOpen);
      render();
    });

  const panel = root.append('div')
    .attr('id', id)
    .attr('class', 'table-view__panel')
    .property('hidden', true);

  const table = panel.append('table').attr('class', 'table-view__table');
  table.append('caption').text(caption);
  table.append('thead').append('tr')
    .selectAll('th')
    .data(columns)
    .join('th')
    .attr('scope', 'col')
    .classed('table-view__cell--numeric', (column) => column.numeric)
    .text((column) => column.label);
  const body = table.append('tbody');

  function render() {
    if (!isOpen) {
      return;
    }
    body.selectAll('tr')
      .data(rows)
      .join('tr')
      .selectAll('td')
      .data((row) => columns.map((column) => ({ column, text: column.value(row) })))
      .join('td')
      .classed('table-view__cell--numeric', (cell) => cell.column.numeric)
      .text((cell) => cell.text);
  }

  return {
    update(nextRows) {
      rows = nextRows;
      render();
    }
  };
}
