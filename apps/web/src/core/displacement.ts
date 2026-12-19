import {
  compute,
  intersection,
  area,
  ringToVecs,
  speciesOf,
  withUserPlants,
  type EngineContext,
} from '@fstg/engine';
import type { Project } from '@fstg/schemas';

/** Matrix plugs are estimates, not individual items. Hold the new planting fixed and
 * compare it with and without newly placed blockers, so other edits don't get blamed. */
export function displacement(before: Project, after: Project, ctx: EngineContext) {
  const prior = new Map(before.objects.map((o) => [o.id, o]));
  const added = after.objects.filter(
    (o) =>
      JSON.stringify(prior.get(o.id)) !== JSON.stringify(o) &&
      ctx.objects?.[o.typeId]?.blocksPlanting,
  );
  if (!added.length || !after.planting.matrix.length) return null;
  const base = compute({ ...after, objects: after.objects.filter((o) => !added.includes(o)) }, ctx);
  const next = compute(after, ctx);
  const names = new Set<string>();
  let count = 0;
  const rings = base.matrix.flatMap((m, i) => {
    const delta = m.count - next.matrix[i]!.count;
    if (delta <= 0) return [];
    count +=
      delta *
      (after.options.bulbTrios && speciesOf(withUserPlants(ctx, after), m.speciesId).unit === 'bulb'
        ? 3
        : 1);
    return next.objects
      .filter((o) => added.some((a) => a.id === o.id))
      .flatMap((o) => {
        const overlap = intersection(m.shape, o.shape);
        if (!area(overlap)) return [];
        names.add(ctx.objects![o.typeId]!.name.toLowerCase());
        return overlap.map(ringToVecs);
      });
  });
  return count && rings.length ? { count, rings, names: [...names] } : null;
}
