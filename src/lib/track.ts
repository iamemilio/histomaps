// The timeline's sizes, all in pixels. The track can be wider than the screen:
// the marker then travels to the middle, stays there while the track slides
// under it, and travels on once the track reaches its end.

const clamp = (value: number, most: number) => Math.min(most, Math.max(0, value));

/** Room for each stop: enough to read and to press, stretched to fill a wide screen. */
export function stopWidth(view: number, count: number) {
  return Math.max(view / count, Math.min(64, Math.max(52, view / 12)));
}

/** How far the track has slid to the left, with stop `index` selected. */
export function slide(index: number, stop: number, count: number, view: number) {
  return clamp((index + 0.5) * stop - view / 2, Math.max(0, count * stop - view));
}

/** The stop reached by dragging `distance` from stop `from`. */
export function dragged(from: number, distance: number, stop: number, count: number) {
  return clamp(from + Math.round(distance / stop), count - 1);
}
