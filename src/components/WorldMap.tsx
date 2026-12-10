import L from 'leaflet';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { GeoJSON, MapContainer, Marker, Pane, Polyline, useMap, useMapEvents, ZoomControl } from 'react-leaflet';
import { colorFor, empires, isOutOfDate, type Realm, type Snapshot } from '../lib/data';

export interface Focus {
  at: [number, number];
}

interface Props {
  snapshot?: Snapshot;
  year: number;
  selected: string;
  focus?: Focus;
  showDetail: boolean;
  onSelect: (name: string) => void;
  onSelectDetail: (name: string) => void;
}

const graticule: [number, number][][] = [
  ...Array.from({ length: 13 }, (_, i): [number, number][] => [[90, i * 30 - 180], [-90, i * 30 - 180]]),
  ...Array.from({ length: 7 }, (_, i): [number, number][] => [[i * 30 - 90, -180], [i * 30 - 90, 180]]),
];

/** Names of the largest realms in view, skipping any that would overlap. */
function Labels({ features }: { features: Realm[] }) {
  const map = useMap();
  const [view, setView] = useState(0);
  useMapEvents({ moveend: () => setView((v) => v + 1), resize: () => setView((v) => v + 1) });

  const labels = useMemo(() => {
    const bounds = map.getBounds().pad(0.05);
    const degreesWide = map.getBounds().getEast() - map.getBounds().getWest();
    const size = Math.min(15, Math.max(11, map.getSize().x / 70));
    const taken: L.Bounds[] = [];
    const named = new Set<string>();
    return features
      .filter(({ properties: { name, label, area = 0 } }) =>
        name && label && Math.sqrt(area) / degreesWide > 0.05 && bounds.contains([label[1], label[0]]))
      .sort((a, b) => b.properties.area! - a.properties.area!)
      .slice(0, 60)
      .flatMap((feature) => {
        const { name, label } = feature.properties;
        const position: [number, number] = [label![1], label![0]];
        const point = map.latLngToContainerPoint(position);
        const half = L.point((name.length * size * 0.56) / 2, (size * 1.15) / 2);
        const box = L.bounds(point.subtract(half), point.add(half));
        // one label per realm, on its largest piece that has room
        if (named.has(name) || taken.some((other) => other.intersects(box))) return [];
        taken.push(box);
        named.add(name);
        // textContent, so a name from a data file is never read as HTML
        const text = document.createElement('span');
        text.textContent = name;
        text.style.fontSize = `${size}px`;
        return [{ key: `${name} ${position}`, position, icon: L.divIcon({ html: text, className: 'map-label', iconSize: [0, 0] }) }];
      });
  }, [features, map, view]);

  return labels.map(({ key, position, icon }) => (
    <Marker key={key} position={position} icon={icon} interactive={false} keyboard={false} />
  ));
}

function FocusOn({ focus }: { focus?: Focus }) {
  const map = useMap();
  useEffect(() => {
    if (focus) map.panTo(focus.at);
  }, [focus, map]);
  return null;
}

export default function WorldMap({ snapshot, year, selected, focus, showDetail, onSelect, onSelectDetail }: Props) {
  const overlay = showDetail ? snapshot?.overlay : undefined;
  const borders = useMemo(() => {
    if (!snapshot) return undefined;
    const features = snapshot.borders.features.filter((f) => f.properties.name !== overlay?.replaces || !overlay);
    return { ...snapshot.borders, features };
  }, [snapshot, overlay]);

  const key = `${snapshot?.year} ${!!overlay}`;

  // Restyling thousands of shapes on every playback tick would stutter, so the
  // style only changes when the set of faded realms or the selection does.
  const faded = JSON.stringify([...empires.keys()].filter((name) => isOutOfDate(name, year)));
  const style = useCallback(
    (feature?: Realm): L.PathOptions => {
      const name = feature?.properties.name ?? '';
      const chosen = !!name && name === selected;
      const old = (JSON.parse(faded) as string[]).includes(name);
      return {
        className: 'realm',
        color: chosen ? 'var(--color-base-content)' : 'var(--border)',
        weight: chosen ? 2.5 : 0.6,
        fillColor: name ? colorFor(name) : 'var(--land)',
        fillOpacity: chosen ? 1 : old ? 0.3 : 0.85,
        dashArray: old ? '4 3' : '',
      };
    },
    [selected, faded],
  );

  return (
    <MapContainer
      className="h-full w-full"
      crs={L.CRS.EPSG4326}
      bounds={[[-15, -30], [75, 150]]}
      minZoom={0}
      maxZoom={6}
      zoomSnap={0.25}
      wheelPxPerZoomLevel={100}
      maxBounds={[[-110, -200], [110, 200]]}
      zoomControl={false}
      attributionControl={false}
    >
      <ZoomControl position="topright" />
      <Pane name="graticule" style={{ zIndex: 350 }}>
        <Polyline positions={graticule} interactive={false} pathOptions={{ color: 'var(--graticule)', weight: 1 }} />
      </Pane>
      {borders && (
        <GeoJSON
          key={key}
          data={borders}
          style={style as L.StyleFunction}
          onEachFeature={(feature, layer) => layer.on('click', () => onSelect(feature.properties.name))}
        />
      )}
      {overlay && (
        <GeoJSON
          key={`detail ${key}`}
          data={overlay}
          style={(feature) => ({ className: 'realm', color: 'var(--border)', weight: 0.5, fillColor: feature?.properties.color, fillOpacity: 1 })}
          onEachFeature={(feature, layer) => layer.on('click', () => onSelectDetail(feature.properties.name))}
        />
      )}
      {borders && <Labels features={borders.features} />}
      <FocusOn focus={focus} />
    </MapContainer>
  );
}
