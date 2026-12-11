import { useEffect, useRef } from 'react';
import type { Realm } from '../lib/change';
import { reportLink } from '../lib/report';

/** Where the map was right-clicked, and what was there. */
export interface Click {
  x: number;
  y: number;
  /** A shape that can be edited */
  realm?: Realm;
  /** The name of whatever was clicked, editable or not */
  name: string;
}

interface Props {
  click: Click;
  year: string;
  onSuggest: (realm?: Realm) => void;
  onClose: () => void;
}

export default function ContextMenu({ click: { x, y, realm, name }, year, onSuggest, onClose }: Props) {
  const menu = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const element = menu.current!;
    // keep the whole menu on the map
    const space = element.offsetParent as HTMLElement;
    element.style.left = `${Math.max(4, Math.min(x, space.clientWidth - element.offsetWidth - 4))}px`;
    element.style.top = `${Math.max(4, Math.min(y, space.clientHeight - element.offsetHeight - 4))}px`;
    element.querySelector<HTMLElement>('button, a')?.focus({ preventScroll: true });

    const outside = (event: Event) => !element.contains(event.target as Node) && onClose();
    const escape = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    addEventListener('pointerdown', outside, true);
    addEventListener('keydown', escape);
    return () => {
      removeEventListener('pointerdown', outside, true);
      removeEventListener('keydown', escape);
    };
  }, [x, y, onClose]);

  const choose = (target?: Realm) => {
    onClose();
    onSuggest(target);
  };

  return (
    <ul ref={menu} className="menu menu-sm bg-base-100 border-base-300 rounded-box absolute z-[1003] w-60 border shadow-xl" style={{ left: x, top: y }}>
      {(name || realm) && <li className="menu-title">{name || 'Unnamed area'}</li>}
      {realm && (
        <li>
          <button onClick={() => choose(realm)}>{name ? 'Suggest an edit' : 'Name this area'}</button>
        </li>
      )}
      <li>
        <button onClick={() => choose()}>Add a missing realm</button>
      </li>
      <li>
        <a href={reportLink(`${name || 'Map'}, ${year}`, 'Map menu')} target="_blank" rel="noopener noreferrer" onClick={onClose}>
          Report an issue
        </a>
      </li>
    </ul>
  );
}
