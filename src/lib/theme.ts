// Light, dark, or whatever the device is set to. index.html applies the saved
// choice before the page is drawn, using the same key and theme names.
export type Appearance = 'device' | 'light' | 'dark';

const KEY = 'histomaps-theme';

export function loadAppearance(): Appearance {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === 'light' || saved === 'dark' ? saved : 'device';
  } catch {
    return 'device';
  }
}

export function setAppearance(choice: Appearance) {
  const root = document.documentElement;
  if (choice === 'device') delete root.dataset.theme;
  else root.dataset.theme = choice === 'dark' ? 'dim' : 'nord';
  try {
    if (choice === 'device') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, choice);
  } catch {
    // private browsing can refuse storage; the choice still applies until reload
  }
}
