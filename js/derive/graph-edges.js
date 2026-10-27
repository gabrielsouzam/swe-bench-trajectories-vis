const NODE_RADIUS = 6;
// adjacent columns only need the port offset to separate A→B from B→A; longer edges bend more
const CURVATURE_NEAR = 0;
const CURVATURE_FAR = 0.18;
// the second edge of a back-and-forth pair bends further so the two form nested arcs
const CURVATURE_NESTING = 0.08;
const NEAR_COLUMN_FACTOR = 2;
const PORT_GAP = 3;
const SKIP_REACH = 20;
const SKIP_OUTER_EXTRA = 16;
const ARROW_BASE_LENGTH = 6;
const ARROW_BASE_HALF_WIDTH = 3;
const CURVE_SAMPLES = 24;

const SIDE_FRAMES = {
  top: { out: [0, -1], along: [1, 0] },
  bottom: { out: [0, 1], along: [-1, 0] },
  right: { out: [1, 0], along: [0, 1] },
  left: { out: [-1, 0], along: [0, -1] }
};

// loop size grows with stroke width so wide loops keep an open center
const loopHalfSpan = (strokeWidth) => 7 + strokeWidth / 3;
const loopSpread = (strokeWidth) => 12 + strokeWidth * 0.75;
const loopReach = (strokeWidth) => 20 + strokeWidth * 0.75;
// how far the loop curve spreads along its side, measured from the side's center
const loopAlongExtent = (strokeWidth) => Math.max(loopHalfSpan(strokeWidth), 0.6 * loopSpread(strokeWidth));

const isStacked = (source, target) => source.column === target.column && Math.abs(source.x - target.x) < 1;

// where the ray from origin (inside the node) toward aim leaves the node box
function exitPoint(node, origin, aim) {
  const dx = aim.x - origin.x;
  const dy = aim.y - origin.y;
  const tx = dx === 0 ? Infinity : (node.x + Math.sign(dx) * (node.width / 2) - origin.x) / dx;
  const ty = dy === 0 ? Infinity : (node.y + Math.sign(dy) * (node.height / 2) - origin.y) / dy;
  const t = Math.min(tx, ty);
  const side = tx < ty ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'bottom' : 'top');
  return { x: origin.x + dx * t, y: origin.y + dy * t, side };
}

function cornerPort(node, side, direction, strokeWidth) {
  const inset = NODE_RADIUS + PORT_GAP + strokeWidth / 2;
  if (side === 'left' || side === 'right') {
    const sideSign = side === 'right' ? 1 : -1;
    return {
      x: node.x + sideSign * (node.width / 2 - inset),
      y: node.y + direction * (node.height / 2),
      side: direction < 0 ? 'top' : 'bottom'
    };
  }
  const sideSign = side === 'bottom' ? 1 : -1;
  return {
    x: node.x + direction * (node.width / 2),
    y: node.y + sideSign * (node.height / 2 - inset),
    side: direction < 0 ? 'left' : 'right'
  };
}

/**
 * Moves a port out of the stretch of the border taken by the node's own loop. When the loop fills
 * the whole side, the port goes to the neighbouring side next to the corner.
 */
function avoidLoop(node, point, normal, strokeWidth, loopWidth) {
  if (loopWidth === null || point.side !== node.loopSide) {
    return point;
  }
  const horizontalSide = point.side === 'top' || point.side === 'bottom';
  const axis = horizontalSide ? 'x' : 'y';
  const center = node[axis];
  const halfLength = (horizontalSide ? node.width : node.height) / 2 - NODE_RADIUS / 2;
  const reserved = loopAlongExtent(loopWidth) + loopWidth / 2 + PORT_GAP + strokeWidth / 2;
  const offset = point[axis] - center;
  if (Math.abs(offset) >= reserved) {
    return point;
  }
  const direction = Math.sign(offset) || Math.sign(horizontalSide ? normal[0] : normal[1]) || 1;
  if (reserved > halfLength) {
    return cornerPort(node, point.side, direction, strokeWidth);
  }
  return { ...point, [axis]: center + direction * reserved };
}

/**
 * Border point of an edge end. The ray starts at the node center shifted to the right of the edge
 * by half its width plus a gap, so A→B and B→A run in separate parallel lanes; the point lands
 * exactly on the border.
 */
function portPoint(node, aim, normal, strokeWidth, loopWidth) {
  const lane = PORT_GAP + strokeWidth / 2;
  const origin = { x: node.x + normal[0] * lane, y: node.y + normal[1] * lane };
  return avoidLoop(node, exitPoint(node, origin, aim), normal, strokeWidth, loopWidth);
}

function arrowAt(tip, from, strokeWidth) {
  const length = ARROW_BASE_LENGTH + strokeWidth;
  const halfWidth = ARROW_BASE_HALF_WIDTH + strokeWidth / 2;
  const distance = Math.hypot(tip.x - from.x, tip.y - from.y);
  const ux = (tip.x - from.x) / distance;
  const uy = (tip.y - from.y) / distance;
  const base = { x: tip.x - ux * length, y: tip.y - uy * length };
  const points = [
    [tip.x, tip.y],
    [base.x - uy * halfWidth, base.y + ux * halfWidth],
    [base.x + uy * halfWidth, base.y - ux * halfWidth]
  ];
  return { base, polygon: points.map((point) => point.join(',')).join(' ') };
}

/**
 * Curve points [start, ...controls, end]; the stroke ends at the arrow base so that the arrow tip,
 * not the line, touches the target border.
 */
function withArrow(start, controls, tip, strokeWidth) {
  const arrow = arrowAt(tip, controls[controls.length - 1], strokeWidth);
  const curve = [start, ...controls, arrow.base];
  const command = controls.length === 1 ? 'Q' : 'C';
  const [first, ...rest] = curve.map((point) => `${point.x},${point.y}`);
  return { path: `M${first}${command}${rest.join(' ')}`, arrow: arrow.polygon, curve, tip };
}

/**
 * Same-column edge that skips a row: leaves and enters through the side opposite to the loops and
 * arcs around the node in between. The downward edge is the inner arc and the upward one the outer,
 * with nested endpoints, so the pair never crosses.
 */
function computeSkipEdgeGeometry(source, target, strokeWidth) {
  const away = source.loopSide === 'right' ? -1 : 1;
  const sideX = source.x + away * (source.width / 2);
  const direction = Math.sign(target.y - source.y);
  const isOuter = direction < 0;
  const portOffset = Math.min(source.height / 2 - NODE_RADIUS / 2, PORT_GAP + strokeWidth / 2 + 2);
  const nest = isOuter ? -1 : 1;
  const start = { x: sideX, y: source.y + nest * direction * portOffset };
  const tip = { x: sideX, y: target.y - nest * direction * portOffset };
  const reach = away * (SKIP_REACH + (isOuter ? SKIP_OUTER_EXTRA + strokeWidth : strokeWidth / 2));
  return withArrow(start, [{ x: sideX + reach, y: start.y }, { x: sideX + reach, y: tip.y }], tip, strokeWidth);
}

/**
 * Long edges of the main area bend away from its center row, where the lone modification node and
 * its loop sit; both edges of a pair bend that way, the one whose ports already lie outside going
 * further. Other edges bend slightly to the right of their direction.
 */
function computeBend(source, target, normal, centerY) {
  const isFar = Math.abs(target.x - source.x) >= source.width * NEAR_COLUMN_FACTOR;
  const awaySign = Math.sign((source.y + target.y) / 2 - centerY);
  if (!isFar) {
    return { direction: normal, curvature: CURVATURE_NEAR };
  }
  if (source.inBand || target.inBand || awaySign === 0) {
    return { direction: normal, curvature: CURVATURE_FAR };
  }
  const pointsAway = Math.sign(normal[1]) === awaySign;
  return {
    direction: pointsAway ? normal : [-normal[0], -normal[1]],
    curvature: pointsAway ? CURVATURE_FAR + CURVATURE_NESTING : CURVATURE_FAR
  };
}

/**
 * Quadratic curve between two nodes; straight between neighbours of one column.
 * Both ends sit exactly on the node borders.
 */
function computeEdgeGeometry(source, target, strokeWidth, { loopWidths, centerY }) {
  if (isStacked(source, target) && Math.abs(target.row - source.row) > 1) {
    return computeSkipEdgeGeometry(source, target, strokeWidth);
  }
  const dx = target.x - source.x;
  const dy = target.y - source.y;
  const distance = Math.hypot(dx, dy);
  const normal = [-dy / distance, dx / distance];
  const { direction, curvature } = computeBend(source, target, normal, centerY);
  const control = isStacked(source, target) || curvature === 0 ? null : {
    x: (source.x + target.x) / 2 + direction[0] * curvature * distance,
    y: (source.y + target.y) / 2 + direction[1] * curvature * distance
  };
  const sourceLoopWidth = loopWidths.get(source.id) ?? null;
  const targetLoopWidth = loopWidths.get(target.id) ?? null;
  const lane = PORT_GAP + strokeWidth / 2;
  const shifted = (node) => ({ x: node.x + normal[0] * lane, y: node.y + normal[1] * lane });
  const start = portPoint(source, control ?? shifted(target), normal, strokeWidth, sourceLoopWidth);
  const tip = portPoint(target, control ?? shifted(source), normal, strokeWidth, targetLoopWidth);
  const bend = control ?? { x: (start.x + tip.x) / 2, y: (start.y + tip.y) / 2 };
  return withArrow(start, [bend], tip, strokeWidth);
}

function computeSelfLoopGeometry(node, strokeWidth) {
  const { out, along } = SIDE_FRAMES[node.loopSide];
  const extent = node.loopSide === 'right' || node.loopSide === 'left' ? node.width / 2 : node.height / 2;
  const anchor = { x: node.x + out[0] * extent, y: node.y + out[1] * extent };
  const at = (alongOffset, outOffset) => ({
    x: anchor.x + along[0] * alongOffset + out[0] * outOffset,
    y: anchor.y + along[1] * alongOffset + out[1] * outOffset
  });
  const span = loopHalfSpan(strokeWidth);
  const spread = loopSpread(strokeWidth);
  const reach = loopReach(strokeWidth);
  return withArrow(at(-span, 0), [at(-spread, reach), at(spread, reach)], at(span, 0), strokeWidth);
}

function sampleCurve(points, samples = CURVE_SAMPLES) {
  return d3.range(samples + 1).map((step) => {
    let level = points;
    const t = step / samples;
    while (level.length > 1) {
      level = level.slice(1).map((point, index) => ({
        x: level[index].x + (point.x - level[index].x) * t,
        y: level[index].y + (point.y - level[index].y) * t
      }));
    }
    return level[0];
  });
}

function distanceToSegment(point, start, end) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0 ? 0
    : Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared));
  return Math.hypot(point.x - (start.x + t * dx), point.y - (start.y + t * dy));
}

function distanceToPolyline(point, samples) {
  let nearest = Infinity;
  for (let index = 1; index < samples.length; index += 1) {
    nearest = Math.min(nearest, distanceToSegment(point, samples[index - 1], samples[index]));
  }
  return nearest;
}

// point-to-segment in both directions, so a crossing between two samples still reads as ~0
function clearanceBetween(a, b) {
  const nearest = Math.min(
    d3.min(a.samples, (point) => distanceToPolyline(point, b.samples)),
    d3.min(b.samples, (point) => distanceToPolyline(point, a.samples))
  );
  return nearest - (a.strokeWidth + b.strokeWidth) / 2;
}

function geometryFor(nodes, edge, context) {
  const geometry = edge.from === edge.to
    ? computeSelfLoopGeometry(nodes.get(edge.from), edge.strokeWidth)
    : computeEdgeGeometry(nodes.get(edge.from), nodes.get(edge.to), edge.strokeWidth, context);
  return { ...geometry, strokeWidth: edge.strokeWidth, samples: [...sampleCurve(geometry.curve), geometry.tip] };
}

/**
 * Geometry of every visible edge. Nodes that allow more than one loop side get the side whose loop
 * keeps the largest clearance from all other edges.
 * edges: [{ key, from, to, strokeWidth }]. Returns { nodes, geometries: Map(key → { path, arrow }) }.
 */
export function computeEdgeLayout(layout, edges) {
  const context = {
    centerY: layout.centerY,
    loopWidths: new Map(edges.filter((edge) => edge.from === edge.to)
      .map((edge) => [edge.from, edge.strokeWidth]))
  };
  const nodes = new Map(Array.from(layout.nodes, ([id, node]) => [id, { ...node, id }]));

  for (const loop of edges.filter((edge) => edge.from === edge.to)) {
    const node = nodes.get(loop.from);
    if (node.loopOptions.length < 2) {
      continue;
    }
    const others = edges.filter((edge) => edge !== loop);
    const scored = node.loopOptions.map((side) => {
      const candidate = new Map(nodes).set(loop.from, { ...node, loopSide: side });
      const loopGeometry = geometryFor(candidate, loop, context);
      const clearances = others.map((edge) => clearanceBetween(loopGeometry, geometryFor(candidate, edge, context)));
      return { side, clearance: d3.min(clearances) ?? Infinity };
    });
    nodes.set(loop.from, { ...node, loopSide: d3.greatest(scored, (score) => score.clearance).side });
  }

  return {
    nodes,
    geometries: new Map(edges.map((edge) => [edge.key, geometryFor(nodes, edge, context)]))
  };
}
