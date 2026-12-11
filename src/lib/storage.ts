import { fingerprint, toPolygons } from './change.ts';
import type { Draft, Session } from './draft.ts';

// Kept in the browser, so nothing is lost if signing in to GitHub drops the page.
const draftKey = ({ year, index, original }: Session) =>
  `histomaps-draft:${year}:${original ? `${index}:${fingerprint(toPolygons(original.geometry))}` : 'new'}`;

export function loadDraft(session: Session): Draft | undefined {
  try {
    return JSON.parse(localStorage.getItem(draftKey(session)) ?? 'null') ?? undefined;
  } catch {
    return undefined;
  }
}

export function saveDraft(session: Session, draft: Draft | undefined) {
  try {
    if (draft) localStorage.setItem(draftKey(session), JSON.stringify(draft));
    else localStorage.removeItem(draftKey(session));
  } catch {
    // private browsing can refuse storage; the suggestion can still be sent
  }
}
