declare module 'virtual:realm-index' {
  /** Name of each realm, with the years of the maps it appears on. */
  const realms: Record<string, number[]>;
  export default realms;
}

declare module 'polylabel' {
  /** The point inside a polygon that is farthest from its edges. */
  export default function polylabel(polygon: number[][][], precision?: number): [number, number] & { distance: number };
}
