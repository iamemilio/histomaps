declare module 'virtual:realm-index' {
  /** Name of each realm, with the years of the maps it appears on. */
  const realms: Record<string, number[]>;
  export default realms;
}

declare module 'polylabel' {
  /** The point inside a polygon that is farthest from its edges. */
  export default function polylabel(polygon: number[][][], precision?: number): [number, number] & { distance: number };
}

interface ImportMetaEnv {
  /** Stands in for GitHub's API when testing the review view */
  readonly VITE_GITHUB_API?: string;
  /** The same for the files it serves */
  readonly VITE_GITHUB_RAW?: string;
}
