import polylabel from 'polylabel';
import type { Realm } from './data';

type Rings = number[][][];

export interface Anchor {
  /** [longitude, latitude], always on the realm's own land */
  at: [number, number];
  /** Rings of the realm's largest piece: its outline, then any holes */
  rings: Rings;
  /** Width and height of that piece, in degrees */
  width: number;
  height: number;
}

const area = (ring: number[][]) =>
  Math.abs(ring.reduce((sum, [x, y], i) => sum + x * (ring[i + 1]?.[1] ?? ring[0][1]) - (ring[i + 1]?.[0] ?? ring[0][0]) * y, 0)) / 2;

function largestPiece({ geometry }: Realm): Rings {
  const pieces = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  return pieces.reduce((best, piece) => (area(piece[0]) > area(best[0]) ? piece : best));
}

const anchors = new WeakMap<Realm, Anchor>();

/** Where a realm's name belongs. Worked out once per shape. */
export function anchorFor(realm: Realm): Anchor {
  let anchor = anchors.get(realm);
  if (!anchor) {
    const rings = largestPiece(realm);
    const xs = rings[0].map(([x]) => x);
    const ys = rings[0].map(([, y]) => y);
    const [x, y] = polylabel(rings, 0.25);
    anchor = { at: [x, y], rings, width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
    anchors.set(realm, anchor);
  }
  return anchor;
}

function onLand(x: number, y: number, rings: Rings) {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, ay] = ring[i];
      const [bx, by] = ring[j];
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    }
  }
  return inside;
}

/** Share of a label box, given in degrees, that lies on the realm. */
function coverage({ at: [x, y], rings }: Anchor, width: number, height: number) {
  let hits = 0;
  for (const dx of [-0.5, -0.25, 0, 0.25, 0.5]) {
    for (const dy of [-0.4, 0, 0.4]) {
      if (onLand(x + dx * width, y + dy * height, rings)) hits++;
    }
  }
  return hits / 15;
}

/** Breaks a long name over several lines, so it fits the shape it names. */
function wrap(name: string, longest = 14) {
  const lines: string[] = [];
  for (const word of name.split(/\s+/).filter(Boolean)) {
    const last = lines[lines.length - 1];
    if (last && `${last} ${word}`.length <= longest) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

/**
 * The largest, least wrapped way of writing a name that stays mostly on its own
 * land, or nothing if the shape is too small for it at this zoom. A forced name
 * (the selected realm) is always written.
 */
export function bestFit(anchor: Anchor, name: string, size: number, perDegree: number, forced: boolean) {
  const smallest = 10.5;
  for (const [fontSize, longest] of [[size, 14], [size, 9], [smallest, 14], [smallest, 9]]) {
    const lines = wrap(name, longest);
    const width = Math.max(...lines.map((line) => line.length)) * fontSize * 0.55;
    const height = lines.length * fontSize * 1.15;
    const tooSmall = anchor.width * perDegree < width * 0.7 || anchor.height * perDegree < height * 0.7;
    if (forced || (!tooSmall && coverage(anchor, width / perDegree, height / perDegree) >= 0.65)) {
      return { lines, width, height, fontSize };
    }
  }
}
