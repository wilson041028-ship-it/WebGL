// Letter coordinates use a 2D XY plane with positive Y pointing up. Extrusion
// adds Z coordinates, creating a closed solid from each outline. Small numeric
// tolerances keep almost-collinear points from being mistaken for convex ears.
const EPSILON = 0.000001;

/** Shoelace formula: positive signed area means counterclockwise (CCW).
 * Consistent winding gives the front a +Z normal and makes wall orientation
 * predictable. Reversing a contour does not change its shape.
 */
function polygonArea(points) {
  let area = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  return area * 0.5;
}

function counterClockwise(points) {
  return polygonArea(points) >= 0 ? points : [...points].reverse();
}

function cross2(a, b, c) {
  // The Z component of (b-a) x (c-a). Positive means a left/CCW turn.
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function pointInTriangle(point, a, b, c) {
  // A point inside a CCW triangle is on the left of all three directed edges.
  return cross2(a, b, point) >= -EPSILON &&
    cross2(b, c, point) >= -EPSILON &&
    cross2(c, a, point) >= -EPSILON;
}

/** Ear clipping for a simple polygon, including concave W/V/E outlines.
 * An ear is a convex corner whose triangle contains no other active vertex.
 * Emit it, remove the corner, and repeat until only one triangle remains.
 * A valid n-vertex outline produces n-2 front triangles. Holes are handled
 * separately by addRing(); this routine is not a general polygon-with-holes
 * triangulator. Invalid contours fail explicitly instead of losing faces.
 */
function triangulate(points) {
  const contour = counterClockwise(points);
  const remaining = contour.map((_, index) => index);
  const triangles = [];
  let guard = contour.length * contour.length;

  while (remaining.length > 3 && guard > 0) {
    guard -= 1;
    let foundEar = false;

    for (let i = 0; i < remaining.length; i += 1) {
      const previous = remaining[(i - 1 + remaining.length) % remaining.length];
      const current = remaining[i];
      const next = remaining[(i + 1) % remaining.length];
      const a = contour[previous];
      const b = contour[current];
      const c = contour[next];

      if (cross2(a, b, c) <= EPSILON) continue;
      const containsOtherPoint = remaining.some(index => {
        if (index === previous || index === current || index === next) return false;
        return pointInTriangle(contour[index], a, b, c);
      });
      if (containsOtherPoint) continue;

      triangles.push([a, b, c]);
      remaining.splice(i, 1);
      foundEar = true;
      break;
    }
    if (!foundEar) throw new Error("Unable to triangulate a letter outline.");
  }

  if (remaining.length !== 3) throw new Error("Incomplete letter triangulation.");
  triangles.push(remaining.map(index => contour[index]));
  return triangles;
}

function createBuilder() {
  const positions = [];
  const normals = [];
  const accents = [];

  function addTriangle(a, b, c, accent) {
    // Cross two triangle edges to obtain a perpendicular face normal, then
    // normalize it: n = ((b-a) x (c-a)) / length((b-a) x (c-a)). Winding controls
    // its sign. Vertices are duplicated per face to preserve sharp, flat edges.
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const normal = [
      ab[1] * ac[2] - ab[2] * ac[1],
      ab[2] * ac[0] - ab[0] * ac[2],
      ab[0] * ac[1] - ab[1] * ac[0]
    ];
    const length = Math.hypot(normal[0], normal[1], normal[2]) || 1;
    for (let i = 0; i < 3; i += 1) normal[i] /= length;

    for (const point of [a, b, c]) {
      positions.push(point[0], point[1], point[2]);
      normals.push(normal[0], normal[1], normal[2]);
      accents.push(accent);
    }
  }

  function addWalls(points, frontZ, backZ, reverse = false) {
    // One outline edge becomes a quad between front/back planes, represented
    // by two triangles. An inner hole needs the opposite winding so its wall
    // normal points into the empty opening rather than into the solid letter.
    for (let i = 0; i < points.length; i += 1) {
      const a2 = points[i];
      const b2 = points[(i + 1) % points.length];
      const a = [a2[0], a2[1], frontZ];
      const b = [b2[0], b2[1], frontZ];
      const c = [b2[0], b2[1], backZ];
      const d = [a2[0], a2[1], backZ];
      if (reverse) {
        addTriangle(a, b, c, 1);
        addTriangle(a, c, d, 1);
      } else {
        // A CCW contour keeps the solid to its left; walls face to its right.
        addTriangle(a, c, b, 1);
        addTriangle(a, d, c, 1);
      }
    }
  }

  function addPolygon(points, frontZ, backZ, frontAccent = 0) {
    // Reuse the 2D triangulation on both planes. Reverse back-face vertex order
    // to point its normals toward -Z, then connect all outline edges with walls.
    const contour = counterClockwise(points);
    for (const triangle of triangulate(contour)) {
      const front = triangle.map(point => [point[0], point[1], frontZ]);
      const back = triangle.map(point => [point[0], point[1], backZ]);
      addTriangle(front[0], front[1], front[2], frontAccent);
      addTriangle(back[0], back[2], back[1], frontAccent);
    }
    addWalls(contour, frontZ, backZ);
  }

  function addRing(outerPoints, innerPoints, frontZ, backZ) {
    // O uses matching outer/inner 12-point contours. Each corresponding pair
    // of edges forms a strip, keeping the center genuinely open. This method
    // assumes equal point counts and matching angular order in both contours.
    const outer = counterClockwise(outerPoints);
    const inner = counterClockwise(innerPoints);
    for (let i = 0; i < outer.length; i += 1) {
      const next = (i + 1) % outer.length;
      const oa = outer[i];
      const ob = outer[next];
      const ia = inner[i];
      const ib = inner[next];

      addTriangle([oa[0], oa[1], frontZ], [ob[0], ob[1], frontZ], [ib[0], ib[1], frontZ], 0);
      addTriangle([oa[0], oa[1], frontZ], [ib[0], ib[1], frontZ], [ia[0], ia[1], frontZ], 0);
      addTriangle([oa[0], oa[1], backZ], [ib[0], ib[1], backZ], [ob[0], ob[1], backZ], 0);
      addTriangle([oa[0], oa[1], backZ], [ia[0], ia[1], backZ], [ib[0], ib[1], backZ], 0);
    }
    addWalls(outer, frontZ, backZ);
    addWalls(inner, frontZ, backZ, true);
  }

  return {
    addPolygon,
    addRing,
    finish() {
      // Keep triangle diagonals in wireframe so the tessellation is visible.
      const lines = [];
      const edges = new Set();
      // Shared triangle edges are stored only once. This reduces duplicate
      // lines while retaining the diagonals that explain the triangulation.
      const minimum = [Infinity, Infinity, Infinity];
      const maximum = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < positions.length; i += 3) {
        for (let axis = 0; axis < 3; axis += 1) {
          minimum[axis] = Math.min(minimum[axis], positions[i + axis]);
          maximum[axis] = Math.max(maximum[axis], positions[i + axis]);
        }
      }
      for (let i = 0; i < positions.length; i += 9) {
        const triangle = [positions.slice(i, i + 3), positions.slice(i + 3, i + 6), positions.slice(i + 6, i + 9)];
        for (let edge = 0; edge < 3; edge += 1) {
          const a = triangle[edge];
          const b = triangle[(edge + 1) % 3];
          const key = [a.join(","), b.join(",")].sort().join("|");
          if (!edges.has(key)) {
            edges.add(key);
            lines.push(...a, ...b);
          }
        }
      }
      return {
        positions: new Float32Array(positions),
        normals: new Float32Array(normals),
        accents: new Float32Array(accents),
        vertexCount: positions.length / 3,
        linePositions: new Float32Array(lines),
        lineVertexCount: lines.length / 3,
        bounds: { minimum, maximum }
      };
    }
  };
}

function clippedOval(cx, cy, rx, ry, scale = 1, count = 12) {
  return Array.from({ length: count }, (_, index) => {
    const angle = Math.PI / 12 + index * Math.PI * 2 / count;
    return [cx + Math.cos(angle) * rx * scale, cy + Math.sin(angle) * ry * scale];
  });
}

export function buildWoveGeometry(extrusionDepth = 0.35) {
  // Split depth around Z=0 so changing thickness does not move the word's
  // center. W/V/E are hand-defined; O is a procedurally sampled polygonal ring.
  const builder = createBuilder();
  const frontZ = Math.max(0.05, extrusionDepth) / 2;
  const backZ = -frontZ;
  const gap = 0.14;
  const glyphs = [
    {
      width: 1.10,
      polygon: [
        [0, 0.62], [0.22, 0.62], [0.36, -0.10], [0.55, 0.38],
        [0.74, -0.10], [0.88, 0.62], [1.10, 0.62], [0.91, -0.62],
        [0.69, -0.62], [0.55, -0.18], [0.41, -0.62], [0.19, -0.62]
      ],
      frontAccent: 0
    },
    {
      width: 1.00,
      outer: clippedOval(0.5, 0, 0.5, 0.62),
      inner: clippedOval(0.5, 0, 0.5, 0.62, 0.53),
      ring: true
    },
    {
      width: 1.06,
      polygon: [[0, 0.62], [0.24, 0.62], [0.53, -0.22], [0.82, 0.62], [1.06, 0.62], [0.68, -0.62], [0.38, -0.62]],
      frontAccent: 1
    },
    {
      width: 0.94,
      polygon: [
        [0, 0.62], [0.94, 0.62], [0.94, 0.39], [0.27, 0.39],
        [0.27, 0.11], [0.82, 0.11], [0.82, -0.11], [0.27, -0.11],
        [0.27, -0.39], [0.94, -0.39], [0.94, -0.62], [0, -0.62]
      ],
      frontAccent: 0
    }
  ];

  // Lay out using each glyph's own width, then center the complete word.
  const wordWidth = glyphs.reduce((sum, glyph) => sum + glyph.width, 0) + gap * 3;
  let cursor = -wordWidth / 2;

  for (const glyph of glyphs) {
    const offset = cursor;
    const move = points => points.map(([x, y]) => [x + offset, y]);
    if (glyph.ring) {
      builder.addRing(move(glyph.outer), move(glyph.inner), frontZ, backZ);
    } else {
      builder.addPolygon(move(glyph.polygon), frontZ, backZ, glyph.frontAccent);
    }
    cursor += glyph.width + gap;
  }

  return builder.finish();
}
