import type { Profile, Silhouette } from '../core/profile';

// Use the same stalk centres for the painting and its leaders. A patch can
// have an even number of stalks, or only its far end in the current window.
export function stalks(item: Silhouette, scale: number) {
  const width = (item.right - item.left) * scale;
  const size = item.kind === 'patch' && item.spread ? Math.min(width, item.spread * scale) : width;
  const count = size ? Math.min(150, Math.ceil(width / size)) : 1;
  const step = (width - size) / Math.max(1, count - 1);
  return { size, count, step };
}

type Target = { number: number; anchor: number; tip: number };
export function labelRail(
  p: Profile,
  x: (m: number) => number,
  scale: number,
  width: number,
  ground: number,
) {
  const targets: Target[] = [];
  let y = -26;
  for (const [i, item] of p.items.entries()) {
    const left = x(item.left),
      right = x(item.right);
    if (right < 0 || left > width) continue;
    const { size, count, step } = stalks(item, scale);
    const first = left + size / 2;
    const middle = (Math.max(0, left) + Math.min(width, right)) / 2;
    const index = step ? Math.min(count - 1, Math.max(0, Math.round((middle - first) / step))) : 0;
    const anchor = Math.max(0, Math.min(width, first + step * index));
    const tip = item.state === 'collapsed' ? -2 : item.height === null ? -16 : -item.height * scale;
    y = Math.min(y, tip - 26);
    targets.push({ number: i + 1, anchor, tip });
  }
  // Stagger only when one row is full. Beyond two rows, keep consecutive
  // list numbers together and retain a separate leader for every crossing.
  const grouped = targets.length > 1 + Math.floor((width - 28) / 13);
  const inset = grouped ? 25 : 14;
  const available = width - 2 * inset;
  const groupPitch = 50;
  const capacity = Math.max(1, 1 + Math.floor(available / groupPitch));
  const batch = grouped ? Math.ceil(targets.length / capacity) : 1;
  const placed = [];
  for (let i = 0; i < targets.length; i += batch) {
    const ends = targets.slice(i, i + batch);
    const a = ends[0]!.number,
      b = ends.at(-1)!.number;
    const at = ends.reduce((sum, t) => sum + t.anchor, 0) / ends.length;
    placed.push({ ends, text: a === b ? String(a) : `${a}–${b}`, at, y: 0 });
  }
  const stagger =
    !grouped &&
    ((placed.length - 1) * 34 > available ||
      placed.some((l, i, row) => i > 1 && l.at - row[i - 2]!.at < 38));
  const pitch = grouped ? groupPitch : stagger ? 13 : 26;
  y = Math.max(16 - ground, y - (stagger ? 22 : 0));
  // Centre each colliding run, reserving room for all later badges at B.
  let start = 0;
  while (start < placed.length) {
    let end = start;
    let sum = placed[start]!.at;
    const min = start ? placed[start - 1]!.at + pitch : inset;
    let at: number;
    for (;;) {
      at = Math.max(
        min,
        Math.min(
          width - inset - (placed.length - start - 1) * pitch,
          sum / (end - start + 1) - ((end - start) * pitch) / 2,
        ),
      );
      if (end + 1 === placed.length || placed[end + 1]!.at >= at + (end - start + 1) * pitch) break;
      sum += placed[++end]!.at;
    }
    for (let j = start; j <= end; j++) {
      placed[j]!.at = at + (j - start) * pitch;
      placed[j]!.y = y + (stagger && j % 2 ? 22 : 0);
    }
    start = end + 1;
  }
  return placed;
}
