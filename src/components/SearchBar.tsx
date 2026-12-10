import { useState, type KeyboardEvent } from 'react';
import { colorFor, formatYear, largestRealms, realmYears, searchRealms, type RealmCollection } from '../lib/data';

interface Props {
  query: string;
  borders?: RealmCollection;
  year: number;
  onQuery: (query: string) => void;
  onPick: (name: string) => void;
}

/** Typing highlights matches on the map; picking a result goes to it, on whichever map has it. */
export default function SearchBar({ query, borders, year, onQuery, onPick }: Props) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const typed = query.trim();
  const results = !open ? [] : typed ? searchRealms(typed) : borders ? largestRealms(borders) : [];

  const pick = (name: string) => {
    setOpen(false);
    onPick(name);
  };

  const keys = (event: KeyboardEvent) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      const move = event.key === 'ArrowDown' ? 1 : -1;
      setActive((i) => (i + move + results.length) % (results.length || 1));
    } else if (event.key === 'Enter' && results[active]) {
      pick(results[active]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
      onQuery('');
    }
  };

  return (
    <div className="relative w-full">
      <label className="input input-lg w-full text-base">
        <svg className="size-5 opacity-50" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-4-4" />
        </svg>
        <input
          type="search"
          role="combobox"
          aria-label="Search realms"
          aria-expanded={results.length > 0}
          aria-controls="search-results"
          aria-activedescendant={results[active] ? `result-${active}` : undefined}
          placeholder="Search any empire, kingdom or people, across every year"
          value={query}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={keys}
          onChange={(event) => {
            setOpen(true);
            setActive(0);
            onQuery(event.target.value);
          }}
        />
      </label>

      {open && (typed || results.length > 0) && (
        <ul
          id="search-results"
          role="listbox"
          className="menu bg-base-100 border-base-300 rounded-box absolute bottom-full z-20 mb-2 w-full flex-nowrap border shadow-lg"
        >
          <li className="menu-title">{typed ? 'All maps' : 'Largest on this map'}</li>
          {results.length === 0 && <li className="px-3 py-1">No matches</li>}
          {results.map((name, i) => {
            const on = realmYears.get(name)!;
            return (
              <li key={name} id={`result-${i}`} role="option" aria-selected={i === active}>
                <button
                  className={i === active ? 'menu-active' : ''}
                  // keeps the input focused, so the list does not close before the click lands
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => pick(name)}
                >
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: colorFor(name) }} />
                  <span className="flex-1">{name}</span>
                  <span className="text-xs opacity-60">
                    {on.includes(year)
                      ? 'on this map'
                      : on.length === 1
                        ? formatYear(on[0])
                        : `${formatYear(on[0])} – ${formatYear(on[on.length - 1])}`}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
