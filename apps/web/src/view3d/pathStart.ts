import { bbox, contains, distanceToLine, shapeOf } from '@fstg/engine';
import type { Project, Vec2 } from '@fstg/schemas';

const distance = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Prefer a path that actually reaches the entry. Walk its centreline inward
 * until both feet are off any driveway or street at the start. */
export function pathStart({ site, planting }: Project, safe: (at: Vec2) => boolean) {
  const paths = planting.paths.filter((p) => p.kind !== 'swale' && p.line.length > 1);
  if (!paths.length) return;
  const doors = site.house?.doors ?? [];
  const door = doors.find((d) => /front|entry/i.test(d.id)) ?? doors[0];
  const [left, top, right, bottom] = bbox(site.house?.footprint ?? site.lot);
  const aim: Vec2 = door?.at ?? [(left + right) / 2, (top + bottom) / 2];
  const road = site.roadEdge;
  const outward = (q: Vec2) =>
    !site.house && road?.length ? -distanceToLine(q, road) : distance(q, aim);
  const paving = site.hardscape
    .filter((h) => h.kind === 'drive' || h.kind === 'street')
    .map((h) => shapeOf(h.polygon));
  paths.sort((a, b) => distanceToLine(aim, a.line) - distanceToLine(aim, b.line));
  for (const path of paths) {
    const line = path.line;
    const last = line.length - 1;
    let start = outward(line[0]!) >= outward(line[last]!) ? 0 : last;
    let direction = start === 0 ? 1 : -1;
    // When both ends meet at the house, use the outside bend. Of the
    // two legs take the one that heads more directly back to the door.
    if (distance(line[0]!, line[last]!) <= Math.max(path.width, 0.5)) {
      const outside = (q: Vec2) =>
        road?.length ? -distanceToLine(q, road) - 0.01 * distance(q, aim) : outward(q);
      for (let i = 1; i < last; i++) if (outside(line[i]!) > outside(line[start]!)) start = i;
      if (start > 0 && start < last) {
        const q = line[start]!;
        const inward = (v: Vec2) =>
          ((v[0] - q[0]) * (aim[0] - q[0]) + (v[1] - q[1]) * (aim[1] - q[1])) /
          (distance(q, v) || 1);
        direction = inward(line[start + 1]!) >= inward(line[start - 1]!) ? 1 : -1;
      }
    }
    for (let i = start; line[i + direction]; i += direction) {
      const a = line[i]!,
        b = line[i + direction]!;
      const len = distance(a, b);
      if (!len) continue;
      const dx = (b[0] - a[0]) / len,
        dz = (b[1] - a[1]) / len;
      for (let d = 0; d < len; d += 0.15) {
        const at: Vec2 = [a[0] + d * dx, a[1] + d * dz];
        if (!safe(at) || paving.some((s) => contains(s, at))) continue;
        return { at, yaw: Math.atan2(-dx, -dz), pitch: -0.21 };
      }
    }
  }
}
