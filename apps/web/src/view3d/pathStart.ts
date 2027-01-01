import { centroid, contains, distanceToLine, distanceToShape, shapeOf } from '@fstg/engine';
import type { Project, Vec2 } from '@fstg/schemas';

const distance = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const degree = Math.PI / 180;
// 62° vertical at 390×844 gives ±15.5°. Leave space for the door frame.
const framed = 12 * degree;

function approachYaw(at: Vec2, aim: Vec2, heading: number, wide: boolean) {
  const target = Math.atan2(at[0] - aim[0], at[1] - aim[1]);
  const turn = Math.atan2(Math.sin(target - heading), Math.cos(target - heading));
  // Keep an already framed approach aligned with the path (especially stones).
  if (Math.abs(turn) <= framed) return heading;
  if (Math.abs(turn) > Math.PI / 2) return target;
  // Keep the near leg in view rather than looking across the bed.
  if (wide) return target - Math.sign(turn) * Math.min(Math.abs(turn), 20 * degree);
  // Prefer a 35° limit. On tighter bends turn just enough farther to keep
  // the door in portrait, where both constraints can't be met at once.
  const limit = Math.max(35 * degree, Math.abs(turn) - framed);
  return heading + Math.sign(turn) * Math.min(Math.abs(turn), limit);
}

/** Prefer a path that actually reaches the entry. Walk its centreline inward
 * until both feet are off any driveway or street at the start. */
export function pathStart({ site, planting }: Project, safe: (at: Vec2) => boolean) {
  const paths = planting.paths.filter((p) => p.kind !== 'swale' && p.line.length > 1);
  if (!paths.length) return;
  const doors = site.house?.doors ?? [];
  const door = doors.find((d) => /front|entry/i.test(d.id)) ?? doors[0];
  const aim = door?.at ?? centroid(shapeOf(site.house?.footprint ?? site.lot));
  const road = site.roadEdge;
  const outward = (q: Vec2) =>
    !site.house && road?.length ? -distanceToLine(q, road) : distance(q, aim);
  const paving = site.hardscape
    .filter((h) => h.kind === 'drive' || h.kind === 'street')
    .map((h) => shapeOf(h.polygon));
  const walks = site.hardscape.filter((h) => h.kind === 'walk').map((h) => shapeOf(h.polygon));
  const trunks = [...site.existingTrees.filter((t) => !t.remove), ...planting.woody];
  paths.sort((a, b) => distanceToLine(aim, a.line) - distanceToLine(aim, b.line));
  for (const path of paths) {
    const line = path.line;
    const last = line.length - 1;
    let start = outward(line[0]!) >= outward(line[last]!) ? 0 : last;
    let direction = start === 0 ? 1 : -1;
    // An open line can still make a loop via the front walk. Distance to
    // the door peaks at a vertex, not necessarily the one nearest the road.
    const ends = [line[0]!, line[last]!];
    const returns = walks.some((walk) => {
      const meetsWalk = (q: Vec2) => distanceToShape(walk, q) <= path.width / 2;
      // The return leg may stop at the stoop, just short of the paving.
      return (
        ends.some(meetsWalk) &&
        ends.every((q) => meetsWalk(q) || (door && distance(q, door.at) <= 2))
      );
    });
    if (returns || distance(line[0]!, line[last]!) <= Math.max(path.width, 0.5)) {
      for (let i = 1; i < last; i++) if (outward(line[i]!) > outward(line[start]!)) start = i;
      if (start > 0 && start < last) {
        const q = line[start]!;
        const inward = (v: Vec2) =>
          ((v[0] - q[0]) * (aim[0] - q[0]) + (v[1] - q[1]) * (aim[1] - q[1])) /
          (distance(q, v) || 1);
        direction = inward(line[start + 1]!) >= inward(line[start - 1]!) ? 1 : -1;
      }
    }
    const directions = start > 0 && start < last ? [direction, -direction] : [direction];
    for (const step of directions) {
      for (let i = start; line[i + step]; i += step) {
        const a = line[i]!,
          b = line[i + step]!;
        const len = distance(a, b);
        if (!len) continue;
        const dx = (b[0] - a[0]) / len,
          dz = (b[1] - a[1]) / len;
        for (let d = 0; d < len; d += 0.15) {
          const at: Vec2 = [a[0] + d * dx, a[1] + d * dz];
          if (trunks.some((t) => distance(t.at, at) < 1.2)) continue;
          if (!safe(at) || paving.some((s) => contains(s, at))) continue;
          const heading = Math.atan2(-dx, -dz);
          const wide = !!door && planting.beds.some((b) => contains(shapeOf(b.polygon), at));
          return {
            at,
            yaw: site.house ? approachYaw(at, aim, heading, wide) : heading,
            pitch: wide ? -0.34 : -0.21,
            wide,
          };
        }
      }
    }
  }
}
