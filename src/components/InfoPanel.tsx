import { colorFor, empires, formatYear, isOutOfDate, type RealmCollection } from '../lib/data';

interface Props {
  borders?: RealmCollection;
  year: number;
  snapshotYear: number;
  selected: string;
  detail: string;
  onClose: () => void;
}

function Dot({ color }: { color: string }) {
  return <span className="size-3 shrink-0 rounded-full" style={{ background: color }} />;
}

/** Card over the map describing the selected realm. */
export default function InfoPanel({ borders, year, snapshotYear, selected, detail, onClose }: Props) {
  const name = detail || selected;
  if (!name) return null;

  const found = borders?.features.find((f) => f.properties.name === selected);
  const empire = empires.get(selected);

  return (
    <aside className="card bg-base-100/95 absolute bottom-3 left-3 z-[1000] max-h-[60%] w-72 max-w-[calc(100%-1.5rem)] overflow-auto shadow-lg">
      <div className="card-body gap-1 p-3 text-sm">
        <div className="flex items-start gap-2">
          {!detail && <span className="mt-1.5"><Dot color={colorFor(name)} /></span>}
          <h2 className="card-title flex-1 text-base">{name}</h2>
          <button className="btn btn-circle btn-ghost btn-xs" aria-label="Close" onClick={onClose}>✕</button>
        </div>
        {detail ? (
          <p>Imperial territory, c. {formatYear(snapshotYear)}</p>
        ) : (
          <>
            {found?.properties.partOf && <p>Under {found.properties.partOf}</p>}
            <p className="text-base-content/70">
              {found ? 'Borders' : 'Not on the map'} c. {formatYear(snapshotYear)}
            </p>
            {found && isOutOfDate(selected, year) && (
              <div className="alert alert-warning py-1">⚠ Not valid in {formatYear(year)}</div>
            )}
            {empire?.summary && <p>{empire.summary}</p>}
          </>
        )}
      </div>
    </aside>
  );
}

/** The ten largest realms, each with the position of its biggest piece. */
function largest(borders: RealmCollection) {
  const realms = new Map<string, { total: number; biggest: number; at?: [number, number] }>();
  for (const { properties: { name, area = 0, label } } of borders.features) {
    if (!name) continue;
    const realm = realms.get(name) ?? { total: 0, biggest: 0 };
    realm.total += area;
    if (label && area > realm.biggest) {
      realm.biggest = area;
      realm.at = [label[1], label[0]];
    }
    realms.set(name, realm);
  }
  return [...realms].sort((a, b) => b[1].total - a[1].total).slice(0, 10);
}

export function LargestRealms({ borders, selected, onPick }: {
  borders?: RealmCollection;
  selected: string;
  onPick: (name: string, at: [number, number]) => void;
}) {
  return (
    <nav aria-label="Largest realms" className="flex items-center gap-2 overflow-x-auto [scrollbar-width:none] md:flex-wrap">
      <span className="text-base-content/60 shrink-0 text-xs font-semibold uppercase">Largest</span>
      {borders &&
        largest(borders).map(([name, { at }]) => (
          <button
            key={name}
            className={`btn btn-xs shrink-0 rounded-full ${name === selected ? 'btn-neutral' : ''}`}
            aria-pressed={name === selected}
            onClick={() => at && onPick(name, at)}
          >
            <Dot color={colorFor(name)} />
            {name}
          </button>
        ))}
    </nav>
  );
}
