// Another suggestion's border drawn over the one being edited.
import { GeoJSON } from 'react-leaflet';
import { fingerprint, toGeometry, type Polygons } from '../lib/change';
import type { SideBySide } from '../lib/compare';
import type { Realm } from '../lib/data';

/** The editable border's own orange, a blue that stands off it, and grey for the map as it is. */
export const MINE = '#e8590c';
export const THEIRS = '#1d4ed8';
export const NOW = '#6b7280';

export const asFeature = (shape: Polygons): Realm => ({ type: 'Feature', properties: { name: '' }, geometry: toGeometry(shape) });

export default function SideBySideLayers({ now, theirs, onlyTheirs, onlyMine }: SideBySide) {
  const layers = [
    // where only one of the two has the land is filled in, so a small difference still shows
    { id: 'mine', shape: onlyMine, look: { stroke: false, fillColor: MINE, fillOpacity: 0.65 } },
    { id: 'theirs', shape: onlyTheirs, look: { stroke: false, fillColor: THEIRS, fillOpacity: 0.5 } },
    { id: 'now', shape: now ?? [], look: { color: NOW, weight: 1.5, fill: false } },
    { id: 'outline', shape: theirs, look: { color: THEIRS, weight: 3, dashArray: '6 5', fill: false } },
  ];
  return layers.map(
    ({ id, shape, look }) =>
      shape.length > 0 && <GeoJSON key={`${id} ${fingerprint(shape)}`} data={asFeature(shape)} interactive={false} pathOptions={look} />,
  );
}
