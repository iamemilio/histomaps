import { colorFor, empires, formatYear, isOutOfDate, realmYears, type RealmCollection } from '../lib/data';

/** What is being shown, over the top left of the map. */
export function YearCard({ year }: { year: number }) {
  return (
    <div className="card bg-base-100/90 pointer-events-none absolute top-3 left-3 z-[1000] px-4 py-2 shadow">
      <p className="text-3xl font-bold tabular-nums" data-testid="year">{formatYear(year)}</p>
    </div>
  );
}

interface Props {
  borders?: RealmCollection;
  year: number;
  selected: string;
  detail: string;
  onClose: () => void;
  onSuggest: () => void;
  /** Where an edit of one's own stands */
  note?: string;
}

/** Card over the map describing the selected realm. */
export function RealmCard({ borders, year, selected, detail, onClose, onSuggest, note }: Props) {
  const name = detail || selected;
  if (!name) return null;

  const found = borders?.features.find((f) => f.properties.name === selected);
  const empire = empires.get(selected);
  const onMaps = realmYears.get(selected);
  // placeholders left from the first prototype are not worth showing
  const sources = empire?.sources.filter((source) => !source.startsWith('TODO')) ?? [];

  return (
    <aside className="card bg-base-100/95 absolute bottom-3 left-3 z-[1001] max-h-[60%] w-72 max-w-[calc(100%-1.5rem)] overflow-auto shadow-lg">
      <div className="card-body gap-1 p-3 text-sm">
        <div className="flex items-start gap-2">
          {!detail && <span className="mt-1.5 size-3 shrink-0 rounded-full" style={{ background: colorFor(name) }} />}
          <h2 className="card-title flex-1 text-base">{name}</h2>
          <button className="btn btn-circle btn-ghost btn-xs" aria-label="Close" onClick={onClose}>✕</button>
        </div>
        {detail ? (
          <p>Imperial territory, c. {formatYear(year)}</p>
        ) : (
          <>
            {found?.properties.partOf && <p>Under {found.properties.partOf}</p>}
            <p className="text-base-content/70">
              {found ? 'Borders' : 'Not on the map'} c. {formatYear(year)}
            </p>
            {empire?.valid && (
              <p>Existed {empire.valid.map(([from, to]) => `${formatYear(from)} to ${formatYear(to)}`).join(', ')}</p>
            )}
            {found && isOutOfDate(selected, year) && (
              <div className="alert alert-warning py-1">⚠ Not valid in {formatYear(year)}</div>
            )}
            {empire?.summary && <p>{empire.summary}</p>}
            {onMaps && (
              <p className="text-base-content/70">
                {onMaps.length === 1
                  ? `Only on the ${formatYear(onMaps[0])} map`
                  : `On ${onMaps.length} maps, ${formatYear(onMaps[0])} to ${formatYear(onMaps[onMaps.length - 1])}`}
              </p>
            )}
            {sources.length > 0 && <p className="text-base-content/70 text-xs break-words">Sources: {sources.join('; ')}</p>}
            {note && <p className="bg-base-200 rounded-box p-2 text-xs">{note}</p>}
            {found && (
              <button className="btn btn-sm mt-1" onClick={onSuggest}>
                Suggest an edit
              </button>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
