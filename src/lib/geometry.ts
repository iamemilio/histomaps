// Reshaping a border: what the pointer grabs, moving it, and keeping it on land.
// Pure, so it can be tested without a map.
import * as polygonClipping from 'polyclip-ts';
import type { Point, Polygons } from './change.ts';

const round = (value: number, limit: number) => Math.round(Math.min(limit, Math.max(-limit, value)) * 100) / 100;

/** The precision the map files are kept in. */
export const tidy = ([x, y]: Point): Point => [round(x, 180), round(y, 90)];

const same = (a: Point, b: Point) => a[0] === b[0] && a[1] === b[1];
const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** How far along the line from a to b the closest point to p is, from 0 to 1. */
function along(p: Point, [ax, ay]: Point, [bx, by]: Point) {
  const dx = bx - ax;
  const dy = by - ay;
  const length = dx * dx + dy * dy;
  return length ? Math.min(1, Math.max(0, ((p[0] - ax) * dx + (p[1] - ay) * dy) / length)) : 0;
}

const between = ([ax, ay]: Point, [bx, by]: Point, t: number): Point => [ax + (bx - ax) * t, ay + (by - ay) * t];

/** A place on the border that can be dragged. */
export interface Grip {
  piece: number;
  ring: number;
  /** The point to move or, if there is none there yet, the one a new point goes after */
  at: number;
  isNew: boolean;
  point: Point;
}

/**
 * What the pointer would take hold of: an existing point if one is within reach,
 * otherwise a new one on the line. `pointer` and `reach` are in screen pixels,
 * and `project` puts a map point there.
 */
export function grip(shape: Polygons, pointer: Point, project: (p: Point) => Point, reach: number): Grip | undefined {
  let corner: Grip | undefined;
  let edge: Grip | undefined;
  let toCorner = reach;
  let toEdge = reach;
  shape.forEach((rings, piece) =>
    rings.forEach((points, ring) => {
      const screen = points.map(project);
      for (let at = 0; at < points.length - 1; at++) {
        const near = distance(pointer, screen[at]);
        if (near <= toCorner) {
          toCorner = near;
          corner = { piece, ring, at, isNew: false, point: points[at] };
        }
        const t = along(pointer, screen[at], screen[at + 1]);
        const off = distance(pointer, between(screen[at], screen[at + 1], t));
        if (off <= toEdge) {
          toEdge = off;
          edge = { piece, ring, at, isNew: true, point: tidy(between(points[at], points[at + 1], t)) };
        }
      }
    }),
  );
  return corner ?? edge;
}

/** Applies a change to one ring, given without its repeated last point. */
function reshape(shape: Polygons, { piece, ring }: Grip, change: (open: Point[]) => void): Polygons {
  const open = shape[piece][ring].slice(0, -1);
  change(open);
  return shape.map((rings, p) => (p === piece ? rings.map((points, r) => (r === ring ? [...open, open[0]] : points)) : rings));
}

/** Positions of a point and of any copies of it right beside it, which move as one. */
function stack(open: Point[], at: number) {
  const found = new Set([at % open.length]);
  for (const step of [1, -1]) {
    for (let i = at + step; found.size < open.length; i += step) {
      const index = ((i % open.length) + open.length) % open.length;
      if (!same(open[index], open[at % open.length])) break;
      found.add(index);
    }
  }
  return found;
}

/** Makes the point a new grip stands for, and returns a grip on it. */
export function addPoint(shape: Polygons, held: Grip): { shape: Polygons; held: Grip } {
  if (!held.isNew) return { shape, held };
  return {
    shape: reshape(shape, held, (open) => open.splice(held.at + 1, 0, held.point)),
    held: { ...held, at: held.at + 1, isNew: false },
  };
}

export function movePoint(shape: Polygons, held: Grip, to: Point): Polygons {
  return reshape(shape, held, (open) => {
    for (const i of stack(open, held.at)) open[i] = to;
  });
}

/** Nothing happens if the ring would be left with fewer than three points. */
export function removePoint(shape: Polygons, held: Grip): Polygons | undefined {
  const open = shape[held.piece][held.ring].slice(0, -1);
  const gone = stack(open, held.at);
  if (held.isNew || open.length - gone.size < 3) return undefined;
  return reshape(shape, held, (points) => points.splice(0, points.length, ...open.filter((_, i) => !gone.has(i))));
}

interface Piece {
  rings: Point[][];
  min: Point;
  max: Point;
}

/** All the land on a map, ready to be searched while dragging. */
export function prepareLand(shapes: Polygons[]): Piece[] {
  return shapes.flat().map((rings) => {
    const xs = rings[0].map(([x]) => x);
    const ys = rings[0].map(([, y]) => y);
    return { rings, min: [Math.min(...xs), Math.min(...ys)], max: [Math.max(...xs), Math.max(...ys)] };
  });
}

function inside([x, y]: Point, { rings, min, max }: Piece) {
  if (x < min[0] || x > max[0] || y < min[1] || y > max[1]) return false;
  let odd = false;
  for (const points of rings) {
    for (let i = 0; i < points.length - 1; i++) {
      const [ax, ay] = points[i];
      const [bx, by] = points[i + 1];
      if (ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * (bx - ax)) odd = !odd;
    }
  }
  return odd;
}

/** The point itself if it is on land, otherwise the nearest coast. */
export function keepOnLand(point: Point, land: Piece[]): Point {
  if (land.some((piece) => inside(point, piece))) return point;
  let best = point;
  let toBest = Infinity;
  for (const { rings, min, max } of land) {
    // skip land whose bounding box is already farther than the best found
    const box: Point = [Math.min(max[0], Math.max(min[0], point[0])), Math.min(max[1], Math.max(min[1], point[1]))];
    if (distance(point, box) >= toBest) continue;
    for (const points of rings) {
      for (let i = 0; i < points.length - 1; i++) {
        const near = between(points[i], points[i + 1], along(point, points[i], points[i + 1]));
        const away = distance(point, near);
        if (away < toBest) {
          toBest = away;
          best = near;
        }
      }
    }
  }
  return best;
}

/**
 * Water patches smaller than this, in square degrees (about 600 km² at the
 * equator), are left alone: gaps between neighbouring shapes and small lakes.
 */
const SMALL_WATER = 0.05;
/** Specks of land left over after trimming that are not worth keeping */
const SPECK = 0.01;

/** Twice the area of a ring, positive when it runs anticlockwise. */
const winding = (points: Point[]) =>
  points.reduce((sum, [x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length];
    return sum + x * ny - nx * y;
  }, 0);

const area = ([outline, ...holes]: Point[][]) =>
  holes.reduce((left, hole) => left - Math.abs(winding(hole)) / 2, Math.abs(winding(outline)) / 2);

/** The patches of open water inside a shape. */
export function openWater(shape: Polygons, land: Piece[]): Polygons {
  const xs = shape.flatMap(([outline]) => outline.map(([x]) => x));
  const ys = shape.flatMap(([outline]) => outline.map(([, y]) => y));
  const [left, right, bottom, top] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const near = land.filter(({ min, max }) => min[0] <= right && max[0] >= left && min[1] <= top && max[1] >= bottom);
  const water = near.length ? (polygonClipping.difference(shape, ...near.map(({ rings }) => rings)) as Polygons) : shape;
  return water.filter((piece) => area(piece) >= SMALL_WATER);
}

/** Whether the ring turns straight back at p, give or take the rounding, so the tip encloses nothing. */
function turnsBack([ax, ay]: Point, [px, py]: Point, [bx, by]: Point) {
  const [ux, uy, vx, vy] = [ax - px, ay - py, bx - px, by - py];
  const longest = Math.max(Math.hypot(ux, uy), Math.hypot(vx, vy));
  return ux * vx + uy * vy > 0 && Math.abs(ux * vy - uy * vx) < 0.01 * longest;
}

/** Takes out hairlines, where a ring runs out to a point and straight back. */
function despike(points: Point[]): Point[] {
  const open = points.slice(0, -1);
  for (let i = 0; open.length > 2 && i < open.length; i++) {
    const before = open[(i + open.length - 1) % open.length];
    const after = open[(i + 1) % open.length];
    if (same(before, after) || same(before, open[i]) || turnsBack(before, open[i], after)) {
      open.splice(i, 1);
      i = Math.max(-1, i - 2);
    }
  }
  return [...open, open[0]];
}

/** Which side of the line from a to b the point c is on. */
const side = ([ax, ay]: Point, [bx, by]: Point, [cx, cy]: Point) => Math.sign((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));

/** How many times the outlines of a piece cut across themselves or each other. */
export function crossings(rings: Point[][]) {
  const edges = rings.flatMap((points) => points.slice(1).map((to, i) => [points[i], to]));
  let found = 0;
  for (let i = 0; i < edges.length; i++) {
    const [a, b] = edges[i];
    for (let j = i + 1; j < edges.length; j++) {
      const [c, d] = edges[j];
      if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) found++;
    }
  }
  return found;
}

/** Rounded to the map's precision, with repeated points, hairlines and emptied rings removed. */
function clean(shape: Polygons): Polygons {
  return shape
    .map((rings) =>
      rings
        .map((points) => despike(points.map(tidy)))
        .filter((points) => points.length >= 4),
    )
    .filter((rings) => rings.length && area(rings) >= SPECK);
}

/** Starts a ring where the old one did and winds it the same way, so only real differences are sent. */
function align(points: Point[], old: Point[]): Point[] {
  const turned = winding(points) * winding(old) < 0 ? [...points].reverse() : points;
  const open = turned.slice(0, -1);
  const places = new Map(open.map((point, i) => [String(point), i]));
  const start = old.map((point) => places.get(String(point))).find((i) => i !== undefined);
  if (start === undefined) return turned;
  return [...open.slice(start), ...open.slice(0, start), open[start]];
}

/**
 * The shape with open water taken out, so its border follows the coast, or
 * nothing if there is no land in it. A shape already on land comes back as it was.
 */
export function trimToLand(shape: Polygons, land: Piece[]): Polygons | undefined {
  const water = openWater(shape, land);
  if (!water.length) return shape;
  const left = clean(polygonClipping.difference(shape, water) as Polygons).sort((a, b) => area(b) - area(a));
  if (!left.length) return undefined;
  const [first, ...rest] = left;
  return shape.length === 1 ? [first.map((points, r) => (shape[0][r] ? align(points, shape[0][r]) : points)), ...rest] : left;
}

/** Below this, in square degrees, a difference is only rounding */
const NOTHING = 0.0001;

/** The land a reshaped border gained and lost, for showing a reviewer. */
export function changedAreas(before: Polygons | undefined, after: Polygons): { added: Polygons; removed: Polygons } {
  const without = (shape: Polygons, other: Polygons) => {
    if (!shape.length || !other.length) return shape;
    return (polygonClipping.difference(shape, other) as Polygons).filter((piece) => area(piece) > NOTHING);
  };
  return before ? { added: without(after, before), removed: without(before, after) } : { added: after, removed: [] };
}

const size = (shape: Polygons) => shape.reduce((sum, polygon) => sum + area(polygon), 0);
const around = (points: Point[]) => points.slice(1).reduce((sum, point, i) => sum + distance(points[i], point), 0);

/** Whether two outlines draw the same border, to the precision the map is kept in. */
export function sameOutline(a: Polygons, b: Polygons) {
  // quick for any real change: working out the difference takes a while on a large realm
  if (Math.abs(size(a) - size(b)) > 0.5) return false;
  try {
    const { added, removed } = changedAreas(a, b);
    // a sliver left by rounding a point is thinner than the map can show
    return [...added, ...removed].every((piece) => (2 * area(piece)) / around(piece[0]) < 0.01);
  } catch {
    // the clipping library can give up on awkward outlines
    return false;
  }
}
function common(a: Polygons, b: Polygons) {
  try {
    return size(polygonClipping.intersection(a, b) as Polygons);
  } catch {
    // anyone can send an outline the clipping library gives up on
    return 0;
  }
}

/** Whether two outlines cover mostly the same ground: over half of the smaller one. */
export const sameGround = (a: Polygons, b: Polygons) => common(a, b) > Math.min(size(a), size(b)) / 2;

/** How much of the ground either covers is covered by both, from 0 to 1. */
export function groundShared(a: Polygons, b: Polygons) {
  const both = common(a, b);
  return both / (size(a) + size(b) - both || 1);
}
