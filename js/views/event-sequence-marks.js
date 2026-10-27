const CANVAS_THRESHOLD = 2000;

function setupCanvas(selection, width, height) {
  const ratio = window.devicePixelRatio || 1;
  const canvas = selection.node();
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  selection.style('width', `${width}px`).style('height', `${height}px`);
  const context = canvas.getContext('2d');
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  return context;
}

// points down and touches the top of the command it marks
function trianglePoints(cell, { width, height }) {
  const centerX = cell.x + cell.width / 2;
  const bottom = cell.y;
  return [[centerX - width / 2, bottom - height], [centerX + width / 2, bottom - height], [centerX, bottom]];
}

/**
 * Command rectangles and error triangles: SVG up to CANVAS_THRESHOLD rectangles, canvas above that.
 * Labels, axis and pointer handling stay in the SVG overlay owned by the view.
 */
export function createSequenceMarks({ canvas, group }, theme) {
  function clearCanvas() {
    canvas.property('hidden', true);
    setupCanvas(canvas, 0, 0);
  }

  function drawSvg(layout) {
    clearCanvas();
    group.selectAll('rect')
      .data(layout.cells)
      .join('rect')
      .attr('x', (cell) => cell.x)
      .attr('y', (cell) => cell.y)
      .attr('width', (cell) => cell.width)
      .attr('height', (cell) => cell.height)
      .attr('fill', (cell) => theme.color.stage[cell.stage]);
    group.selectAll('path')
      .data(layout.cells.filter((cell) => cell.failed))
      .join('path')
      .attr('d', (cell) => `M${trianglePoints(cell, layout.triangle).join('L')}Z`)
      .attr('fill', theme.color.text);
  }

  function drawCanvas(layout) {
    group.selectAll('*').remove();
    canvas.property('hidden', false);
    const context = setupCanvas(canvas, layout.width, layout.height);
    for (const [stage, cells] of d3.group(layout.cells, (cell) => cell.stage)) {
      context.fillStyle = theme.color.stage[stage];
      for (const cell of cells) {
        context.fillRect(cell.x, cell.y, cell.width, cell.height);
      }
    }
    context.fillStyle = theme.color.text;
    context.beginPath();
    for (const cell of layout.cells.filter((item) => item.failed)) {
      const [first, ...rest] = trianglePoints(cell, layout.triangle);
      context.moveTo(...first);
      rest.forEach((point) => context.lineTo(...point));
      context.closePath();
    }
    context.fill();
  }

  return {
    draw(layout) {
      if (layout.cells.length > CANVAS_THRESHOLD) {
        drawCanvas(layout);
      } else {
        drawSvg(layout);
      }
    }
  };
}
