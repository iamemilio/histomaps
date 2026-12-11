import L from 'leaflet';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { GeoJSON, MapContainer, Pane, Polyline, useMap, useMapEvents, ZoomControl } from 'react-leaflet';
import ContextMenu, { type Click } from './ContextMenu';
import EditLayer from './EditLayer';
import Labels from './Labels';
import SideBySideLayers from './SideBySide';
import { toGeometry, type Polygons } from '../lib/change';
import type { SideBySide } from '../lib/compare';
import { colorFor, empires, formatYear, isOutOfDate, type Realm, type Snapshot } from '../lib/data';

/** Shapes to fly to. A new object each time, so picking the same realm again works. */
export interface Focus {
  features: Realm[];
  /** A panel covers part of the map, so aim clear of it: its right, or its bottom on a phone */
  beside?: boolean;
  /** How close to go, for something small */
  maxZoom?: number;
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
  /** Set while a suggestion is being made: one shape becomes editable. */
  editing?: { original?: Realm; initial?: Polygons; onShape: (shape?: Polygons) => void; onNote: (note: string) => void };
  /** Changes when the shapes of the same year do, so they are drawn again */
  version?: string;
  /** Land gained and lost by the suggestion under review, drawn over the map */
  highlights?: { shape: Polygons; color: string }[];
  /** Another suggestion's border, while it is compared with the one being edited */
  compare?: SideBySide;
  onSelect: (name: string, realm: Realm) => void;
  onSelectDetail: (name: string) => void;
  /** Absent when suggestions cannot be started, such as while reviewing one */
  onSuggest?: (realm?: Realm) => void;
}

// Leaflet only draws a thin margin around the screen, so dragging showed blank sea
// until the pointer was let go. Draw most of a screen further in every direction.
L.Renderer.mergeOptions({ padding: 0.75 });

const graticule: [number, number][][] = [
  ...Array.from({ length: 13 }, (_, i): [number, number][] => [[90, i * 30 - 180], [-90, i * 30 - 180]]),
  ...Array.from({ length: 7 }, (_, i): [number, number][] => [[i * 30 - 90, -180], [i * 30 - 90, 180]]),
];

const clickAt = (event: L.LeafletMouseEvent, name: string, realm?: Realm): Click => {
  L.DomEvent.preventDefault(event.originalEvent);
  L.DomEvent.stopPropagation(event);
  return { x: event.containerPoint.x, y: event.containerPoint.y, name, realm };
};

/** Right-click (or press and hold) on the sea, and close the menu when the map moves. */
function MapClicks({ onClick }: { onClick: (click?: Click) => void }) {
  useMapEvents({
    contextmenu: (event) => onClick(clickAt(event, '')),
    movestart: () => onClick(undefined),
    zoomstart: () => onClick(undefined),
  });
  return null;
}

function FocusOn({ focus }: { focus?: Focus }) {
  const map = useMap();
  useEffect(() => {
    if (!focus?.features.length) return;
    const bounds = L.geoJSON(focus.features).getBounds();
    const { x, y } = map.getSize();
    const wide = x >= 640;
    const edge = wide ? 60 : 24;
    map.flyToBounds(bounds, {
      maxZoom: focus.maxZoom ?? 3,
      paddingTopLeft: [edge, edge],
      paddingBottomRight: [edge + (focus.beside && wide ? 340 : 0), edge + (focus.beside && !wide ? y * 0.55 : 0)],
      duration: 0.8,
    });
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

export default function WorldMap({ snapshot, year, selected, focus, showDetail, showNames, isMuted, editing, version = '', highlights, compare, onSelect, onSelectDetail, onSuggest }: Props) {
  const [click, setClick] = useState<Click>();
  const closeMenu = useCallback(() => setClick(undefined), []);
  const menus = !!onSuggest && !editing;
  const overlay = showDetail && !editing && !version ? snapshot?.overlay : undefined;
  const edited = editing?.original;
  const borders = useMemo(() => {
    if (!snapshot) return undefined;
    const features = snapshot.borders.features.filter((f) => f !== edited && (f.properties.name !== overlay?.replaces || !overlay));
    return { ...snapshot.borders, features };
  }, [snapshot, overlay, edited]);

  const key = `${snapshot?.year} ${!!overlay} ${!!editing} ${version}`;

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
    () => (showNames && !editing ? borders?.features.filter((f) => !isMuted(f)) : undefined),
    [borders, showNames, isMuted, editing],
  );

  return (
    <>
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
            interactive={!editing}
            onEachFeature={(feature, layer) => {
              if (editing) return;
              addTooltip(layer, feature.properties.name);
              layer.on('click', () => onSelect(feature.properties.name, feature as Realm));
              layer.on('contextmenu', (event) => setClick(clickAt(event as L.LeafletMouseEvent, feature.properties.name, feature as Realm)));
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
              // detail shapes come from another file and are not editable yet
              layer.on('contextmenu', (event) => setClick(clickAt(event as L.LeafletMouseEvent, feature.properties.name)));
            }}
          />
        )}
        <Pane name="changes" style={{ zIndex: 450 }}>
          {highlights?.map(({ shape, color }) => (
            <GeoJSON
              key={`${color} ${key}`}
              data={{ type: 'Feature', properties: {}, geometry: toGeometry(shape) } as Realm}
              interactive={false}
              pathOptions={{ color, weight: 2, fillColor: color, fillOpacity: 0.6, dashArray: '5 3' }}
            />
          ))}
        </Pane>
        <Pane name="compare" style={{ zIndex: 460 }}>
          {compare && <SideBySideLayers {...compare} />}
        </Pane>
        {labelled && <Labels features={labelled} selected={selected} />}
        <FocusOn focus={focus} />
        {menus && <MapClicks onClick={setClick} />}
        {editing && snapshot && <EditLayer initial={editing.initial} land={snapshot.borders.features} onShape={editing.onShape} onNote={editing.onNote} />}
      </MapContainer>
      {menus && click && snapshot && (
        <ContextMenu click={click} year={formatYear(snapshot.year)} onSuggest={onSuggest} onClose={closeMenu} />
      )}
    </>
  );
}
