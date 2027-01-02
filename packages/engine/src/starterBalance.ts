import type { Command, Project, Vec2 } from '@fstg/schemas';
import { compute } from './compute';
import { bbox, contains } from './geom';
import type { EngineContext } from './traits';
import { genPrefix } from './style';

/** Count actual plugs after paving, drifts and scatter have displaced the ground layer.
 * Only rebalance generated planting, never hand-placed plants or another bed's fill. */
export function balanceStarter(p: Project, ctx: EngineContext, beds: string[]): Command[] {
  const belongs = (x: { id: string }) => beds.some((b) => x.id.startsWith(genPrefix(b)));
  const c = compute(p, ctx);
  const fills = c.matrix.filter(belongs);
  const counts = new Map<string, number>();
  let total = 0;
  for (const item of [
    ...fills,
    ...c.drifts.filter(belongs),
    ...c.points.filter(belongs),
    ...p.planting.woody.filter(belongs),
  ]) {
    const n = 'count' in item ? item.count : 1;
    counts.set(item.speciesId, (counts.get(item.speciesId) ?? 0) + n);
    total += n;
  }
  const dominant = [...counts].find(([, n]) => 2 * n > total);
  if (!dominant) return [];
  const [id, n] = dominant;
  let excess = 2 * n - total;
  const cmds: Command[] = [];
  for (const m of fills
    .filter((x) => x.speciesId === id && x.count > 0)
    .sort((a, b) => b.count - a.count)) {
    if (excess <= 0) break;
    const fill = p.planting.matrix[m.index]!;
    const bed = beds.find((b) => m.id.startsWith(genPrefix(b)))!;
    // Repeat an already selected flower from this bed, not a new, untested species.
    const partner = c.drifts
      .filter(
        (d) =>
          d.id.startsWith(genPrefix(bed)) &&
          d.speciesId !== id &&
          ctx.species[d.speciesId]?.unit === 'plug',
      )
      .sort((a, b) => ctx.species[a.speciesId]!.maxHeight - ctx.species[b.speciesId]!.maxHeight)[0];
    let replaced = 0;
    if (partner) {
      const spacing = ctx.species[partner.speciesId]!.spacing;
      const step = Math.max(spacing, 1 / Math.sqrt(m.density));
      const [l, t, r, b] = bbox(fill.polygon);
      const spots: Vec2[] = [];
      for (let y = t + step / 2; y < b; y += step)
        for (let x = l + step / 2; x < r; x += step) {
          if (
            contains(m.shape, [x, y]) &&
            !c.points.some((q) => Math.hypot(q.at[0] - x, q.at[1] - y) < step)
          )
            spots.push([x, y]);
        }
      replaced = Math.min(
        spots.length,
        Math.ceil(excess / 2),
        Math.floor(m.count / 2),
        Math.floor(total / 2) - (counts.get(partner.speciesId) ?? 0),
      );
      counts.set(partner.speciesId, (counts.get(partner.speciesId) ?? 0) + replaced);
      if (replaced)
        cmds.push({
          type: 'scatter',
          id: m.id + '.companions',
          speciesId: partner.speciesId,
          points: Array.from(
            { length: replaced },
            (_, i) => spots[Math.floor(((i + 0.5) * spots.length) / replaced)]!,
          ),
        });
      excess -= 2 * replaced;
    }
    // When there isn't room for companions, widen the spacing instead of inflating the order.
    const cut = Math.min(excess, m.count - replaced);
    if (cut > 0) {
      const remaining = m.count - cut;
      cmds.push(
        remaining === 0
          ? { type: 'removeItem', id: m.id }
          : { type: 'updateItem', id: m.id, set: { density: (remaining + m.scatter) / m.area } },
      );
      excess -= cut;
    }
  }
  return cmds;
}
