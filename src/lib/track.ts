// The timeline's sums, all in pixels.

const clamp = (value: number, most: number) => Math.min(most, Math.max(0, value));

/** The stop under the needle of a wheel turned this far. */
export function nearest(turned: number, stop: number, count: number) {
  return clamp(Math.round(turned / stop), count - 1);
}

/**
 * Where to scroll a strip so that stop `index` is in the middle, or nothing if
 * it is already in view with a stop to spare on each side.
 */
export function reveal(index: number, stop: number, count: number, view: number, scrolled: number) {
  const left = index * stop;
  if (left - stop >= scrolled && left + 2 * stop <= scrolled + view) return undefined;
  return clamp(left + stop / 2 - view / 2, Math.max(0, count * stop - view));
}
