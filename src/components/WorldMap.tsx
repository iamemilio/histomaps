import L from 'leaflet';
import { useCallback, useEffect, useMemo } from 'react';
import { GeoJSON, MapContainer, Pane, Polyline, useMap, ZoomControl } from 'react-leaflet';
import Labels from './Labels';
import { colorFor, empires, isOutOfDate, type Realm, type Snapshot } from '../lib/data';

/** Shapes to fly to. A new object each time, so picking the same realm again works. */
export interface Focus {
  features: Realm[];
}

interface Props {
  snapshot?: Snapshot;
  year: number;
  selected: string;
  focus?: Focus;
  showDetail: boolean;
  showNames: boolean;
  /** Muted realms stay on the map as plain land. */
  isMuted: (realm: Realm) => boolean;
  onSelect: (name: string) => void;
  onSelectDetail: (name: string) => void;
}

const graticule: [number, number][][] = [
  ...Array.from({ length: 13 }, (_, i): [number, number][] => [[90, i * 30 - 180], [-90, i * 30 - 180]]),
  ...Array.from({ length: 7 }, (_, i): [number, number][] => [[i * 30 - 90, -180], [i * 30 - 90, 180]]),
];

function FocusOn({ focus }: { focus?: Focus }) {
  const map = useMap();
  useEffect(() => {
    if (!focus?.features.length) return;
    const bounds = L.geoJSON(focus.features).getBounds();
    map.flyToBounds(bounds, { maxZoom: 3, padding: [60, 60], duration: 0.8 });
  }, [focus, map]);
  return null;
}

/** Name on hover. An element rather than a string, so data is never read as HTML. */
function addTooltip(layer: L.Layer, name: string) {
  if (!name) return;
  const text = document.createElement('span');
  text.textContent = name;
  layer.bindTooltip(text, { sticky: true });
}

export default function WorldMap({ snapshot, year, selected, focus, showDetail, showNames, isMuted, onSelect, onSelectDetail }: Props) {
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
      const muted = !!feature && isMuted(feature);
      return {
        className: 'realm',
        color: chosen ? 'var(--color-base-content)' : 'var(--map-border)',
        weight: chosen ? 2.5 : 0.6,
        fillColor: name && !muted ? colorFor(name) : 'var(--map-land)',
        fillOpacity: chosen ? 1 : old && !muted ? 0.3 : 0.85,
        dashArray: old && !muted ? '4 3' : '',
      };
    },
    [selected, faded, isMuted],
  );

  // Detail shapes stay coloured if they, or the realm they stand in for, pass the filters.
  const replaced = snapshot?.borders.features.find((f) => f.properties.name === overlay?.replaces);
  const detailStyle = useCallback(
    (feature?: Realm): L.PathOptions => {
      const muted = !!feature && isMuted(feature) && !!replaced && isMuted(replaced);
      return {
        className: 'realm',
        color: 'var(--map-border)',
        weight: 0.5,
        fillColor: muted ? 'var(--map-land)' : feature?.properties.color,
        fillOpacity: 1,
      };
    },
    [isMuted, replaced],
  );

  const labelled = useMemo(
    () => (showNames ? borders?.features.filter((f) => !isMuted(f)) : undefined),
    [borders, showNames, isMuted],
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
        <Polyline positions={graticule} interactive={false} pathOptions={{ color: 'var(--map-graticule)', weight: 1 }} />
      </Pane>
      {borders && (
        <GeoJSON
          key={key}
          data={borders}
          style={style as L.StyleFunction}
          onEachFeature={(feature, layer) => {
            addTooltip(layer, feature.properties.name);
            layer.on('click', () => onSelect(feature.properties.name));
          }}
        />
      )}
      {overlay && (
        <GeoJSON
          key={`detail ${key}`}
          data={overlay}
          style={detailStyle as L.StyleFunction}
          onEachFeature={(feature, layer) => {
            addTooltip(layer, feature.properties.name);
            layer.on('click', () => onSelectDetail(feature.properties.name));
          }}
        />
      )}
      {labelled && <Labels features={labelled} selected={selected} />}
      <FocusOn focus={focus} />
    </MapContainer>
  );
}
