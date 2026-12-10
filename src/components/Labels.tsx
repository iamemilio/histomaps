import L from 'leaflet';
import { useMemo, useState } from 'react';
import { Marker, useMap, useMapEvents } from 'react-leaflet';
import type { Realm } from '../lib/data';
import { anchorFor, bestFit } from '../lib/placement';

/**
 * Names written on the land they belong to. A name that would mostly spill onto
 * a neighbour is left off until the map is zoomed in, and shows on hover instead.
 */
export default function Labels({ features, selected }: { features: Realm[]; selected: string }) {
  const map = useMap();
  const [view, setView] = useState(0);
  useMapEvents({ moveend: () => setView((v) => v + 1), resize: () => setView((v) => v + 1) });

  const labels = useMemo(() => {
    const bounds = map.getBounds();
    const perDegree = (512 * 2 ** map.getZoom()) / 360;
    const size = Math.min(15, Math.max(11, map.getSize().x / 75));
    const taken: L.Bounds[] = [];
    const named = new Set<string>();
    const result = [];
    // the selected realm first, then the largest
    const order = (f: Realm) => (f.properties.name === selected ? Infinity : (f.properties.area ?? 0));

    for (const feature of features.filter((f) => f.properties.name).sort((a, b) => order(b) - order(a))) {
      if (result.length === 60) break;
      const { name } = feature.properties;
      if (named.has(name)) continue;

      const anchor = anchorFor(feature);
      const fit = bestFit(anchor, name, size, perDegree, name === selected);
      if (!fit) continue;
      const { lines, width, height, fontSize } = fit;

      const position: [number, number] = [anchor.at[1], anchor.at[0]];
      if (!bounds.contains(position)) continue;
      const point = map.latLngToContainerPoint(position);
      const half = L.point(width / 2, height / 2);
      const box = L.bounds(point.subtract(half), point.add(half));
      if (taken.some((other) => other.intersects(box))) continue;
      taken.push(box);
      named.add(name);

      // textContent, so a name from a data file is never read as HTML
      const text = document.createElement('span');
      text.textContent = lines.join('\n');
      text.style.fontSize = `${fontSize}px`;
      result.push({ key: `${name} ${position}`, position, icon: L.divIcon({ html: text, className: 'map-label', iconSize: [0, 0] }) });
    }
    return result;
  }, [features, selected, map, view]);

  return labels.map(({ key, position, icon }) => (
    <Marker key={key} position={position} icon={icon} interactive={false} keyboard={false} />
  ));
}
