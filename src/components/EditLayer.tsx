import L from 'leaflet';
import { useEffect, useRef } from 'react';
import { useMap } from 'react-leaflet';
import { toPolygons, type Point, type Polygons, type Realm } from '../lib/change';
import { addPoint, crossings, grip, keepOnLand, movePoint, prepareLand, removePoint, tidy, trimToLand, type Grip } from '../lib/geometry';

const look: L.PathOptions = { color: '#d9480f', weight: 2.5, fillColor: '#f76707', fillOpacity: 0.35, interactive: false };

const toLatLng = ([x, y]: Point) => L.latLng(y, x);

interface Props {
  initial?: Polygons;
  /** Every shape on this map, which together are the land a realm can own */
  land: Realm[];
  onShape: (shape?: Polygons) => void;
  /** Says what was done to a shape, or why it was not accepted */
  onNote: (note: string) => void;
}

const NO_LAND = 'There is no land to keep inside that outline.';
const CROSSED = 'A border cannot cross itself.';
const TRIMMED = 'Trimmed to the coast: only the land inside was kept.';

/**
 * The one shape being edited. Its border line can be dragged anywhere along its
 * length. With no starting shape, the contributor draws one first.
 */
export default function EditLayer({ initial, land, onShape, onNote }: Props) {
  const map = useMap();
  const start = useRef({ initial, land });
  const report = useRef(onShape);
  report.current = onShape;
  const tell = useRef(onNote);
  tell.current = onNote;

  useEffect(() => {
    const box = map.getContainer();
    const ground = prepareLand(start.current.land.map((f) => toPolygons(f.geometry)));
    let shape = start.current.initial;
    let corners: Point[] = [];
    let drag: { held: Grip; from: L.Point; moved: boolean; before: Polygons } | undefined;

    const outline = L.polygon([], look).addTo(map);
    const sketch = L.polyline([], { ...look, fill: false, dashArray: '6 4' }).addTo(map);
    const dot = L.circleMarker([0, 0], { radius: 6, color: '#d9480f', weight: 2, fillColor: '#fff', fillOpacity: 1, interactive: false });
    const draw = () => outline.setLatLngs(shape ? shape.map((rings) => rings.map((ring) => ring.slice(0, -1).map(toLatLng))) : []);
    const show = (point?: Point) => (point ? dot.setLatLng(toLatLng(point)).addTo(map) : dot.remove());

    const project = ([x, y]: Point): Point => {
      const { x: px, y: py } = map.latLngToContainerPoint([y, x]);
      return [px, py];
    };
    const under = (event: MouseEvent): Point => {
      const { lat, lng } = map.mouseEventToLatLng(event);
      return tidy([lng, lat]);
    };
    /**
     * Takes up a changed shape, with any open water cut out of the piece that
     * changed. Returns why not, if it cannot be accepted.
     */
    const settle = (next: Polygons, piece: number, before?: Polygons) => {
      const part = [next[piece]];
      // a border that cuts across itself has no clear inside
      if (crossings(next[piece]) > (before ? crossings(before[piece]) : 0)) return CROSSED;
      let trimmed: Polygons | undefined;
      try {
        trimmed = trimToLand(part, ground);
      } catch {
        // the clipping library can give up on awkward outlines
        return 'That outline is too awkward to trim to the coast.';
      }
      if (!trimmed) return NO_LAND;
      // anything split off goes at the end, so the pieces already there keep their places
      shape = [...next.slice(0, piece), trimmed[0], ...next.slice(piece + 1), ...trimmed.slice(1)];
      tell.current(trimmed === part ? '' : TRIMMED);
      draw();
      report.current(shape);
      return '';
    };
    const gripAt = (event: MouseEvent) => {
      if (!shape || (event.target as Element).closest('.leaflet-control')) return undefined;
      const { x, y } = map.mouseEventToContainerPoint(event);
      const touch = (event as PointerEvent).pointerType === 'touch';
      return grip(shape, [x, y], project, touch ? 20 : 10);
    };

    // ---- drawing a new shape, one corner per click
    const closes = (at: L.Point) => corners.length > 2 && at.distanceTo(map.latLngToContainerPoint(toLatLng(corners[0]))) <= 12;
    const click = (event: L.LeafletMouseEvent) => {
      if (shape) return;
      if (closes(event.containerPoint)) {
        const refused = settle([[[...corners, corners[0]]]], 0);
        if (refused) return tell.current(`${refused} Right-click to undo points.`);
        corners = [];
        sketch.setLatLngs([]);
        show();
        return;
      }
      tell.current('');
      corners.push(under(event.originalEvent));
      sketch.setLatLngs(corners.map(toLatLng));
      show(corners[0]);
    };

    // ---- dragging the line of a finished shape
    const down = (event: PointerEvent) => {
      const held = event.button === 0 && event.isPrimary ? gripAt(event) : undefined;
      if (!held) return;
      event.preventDefault();
      map.dragging.disable();
      box.setPointerCapture(event.pointerId);
      drag = { held, from: map.mouseEventToContainerPoint(event), moved: false, before: shape! };
      show(held.point);
    };

    const move = (event: PointerEvent) => {
      if (!shape) {
        if (corners.length) sketch.setLatLngs([...corners, under(event)].map(toLatLng));
        return;
      }
      if (!drag) {
        const held = event.pointerType === 'mouse' ? gripAt(event) : undefined;
        box.style.cursor = held ? 'grab' : '';
        show(held?.point);
        return;
      }
      if (!drag.moved) {
        // a click that goes nowhere should not leave a point behind
        if (map.mouseEventToContainerPoint(event).distanceTo(drag.from) < 3) return;
        const made = addPoint(shape, drag.held);
        shape = made.shape;
        drag = { ...drag, held: made.held, moved: true };
        box.style.cursor = 'grabbing';
      }
      const to = tidy(keepOnLand(under(event), ground));
      shape = movePoint(shape, drag.held, to);
      draw();
      show(to);
    };

    const up = () => {
      if (!drag) return;
      const { moved, held, before } = drag;
      drag = undefined;
      box.style.cursor = '';
      map.dragging.enable();
      if (!moved) return;
      show();
      const refused = settle(shape!, held.piece, before);
      if (!refused) return;
      shape = before;
      draw();
      tell.current(`${refused} Your last drag was undone.`);
    };

    // right-click, or press and hold: take a point away
    const menu = (event: MouseEvent) => {
      event.preventDefault();
      if (!shape) {
        corners.pop();
        sketch.setLatLngs(corners.map(toLatLng));
        show(corners[0]);
        return;
      }
      if (drag?.moved) return;
      up();
      const held = gripAt(event);
      const next = held && removePoint(shape, held);
      if (!next) return;
      show();
      const refused = settle(next, held.piece, shape);
      if (refused) tell.current(`${refused} The point was kept.`);
    };

    draw();
    box.style.touchAction = 'none';
    map.doubleClickZoom.disable();
    map.on('click', click);
    box.addEventListener('pointerdown', down, true);
    box.addEventListener('pointermove', move);
    box.addEventListener('pointerup', up);
    box.addEventListener('pointercancel', up);
    box.addEventListener('contextmenu', menu);

    return () => {
      map.off('click', click);
      box.removeEventListener('pointerdown', down, true);
      box.removeEventListener('pointermove', move);
      box.removeEventListener('pointerup', up);
      box.removeEventListener('pointercancel', up);
      box.removeEventListener('contextmenu', menu);
      box.style.touchAction = '';
      box.style.cursor = '';
      map.dragging.enable();
      map.doubleClickZoom.enable();
      outline.remove();
      sketch.remove();
      dot.remove();
    };
  }, [map]);

  return null;
}
