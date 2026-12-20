import { it, expect } from 'vitest';
import {
  contextFromPack,
  executeAll,
  suggestRhythms,
  totals,
  contains,
  shapeOf,
  rhythmPreference,
} from '@fstg/engine';
import { objects, rules, species, styles } from '@fstg/region-us-mi-se';
import { buildDemo } from '../src/core/demo';
const ctx = contextFromPack(species, rules, styles, objects);
const p = buildDemo(ctx),
  bed = p.planting.beds[1]!;
it('repeats a seeded layout, with exact shopping list, spacing and bounds', () => {
  const options = suggestRhythms(p, ctx, bed.id);
  expect(options.alternatives).toHaveLength(3);
  expect(suggestRhythms(p, ctx, bed.id)).toEqual(options);
  for (const { commands, rhythm } of options.alternatives) {
    const after = executeAll(p, commands, ctx).project;
    expect(totals(after, ctx).quantities).toEqual(totals(p, ctx).quantities);
    expect(rhythmPreference(after)?.rhythm).toBe(rhythm);
    const points = after.planting.scatter
      .filter((s) => s.id.startsWith('rhythm-'))
      .flatMap((s) => s.points.map((at) => ({ at, size: ctx.species[s.speciesId]!.spacing })));
    expect(points.length).toBeGreaterThan(5);
    for (const { at, size } of points) {
      expect(contains(shapeOf(bed.polygon), at)).toBe(true);
      for (const q of points)
        if (q.at !== at)
          expect(Math.hypot(at[0] - q.at[0], at[1] - q.at[1])).toBeGreaterThanOrEqual(
            (size + q.size) / 2,
          );
    }
  }
});
it('leaves a pinned group untouched and declines tight beds', () => {
  const pin = 'culvers-root-ribbon';
  const options = suggestRhythms(p, ctx, bed.id, [pin]);
  expect(options.alternatives.length).toBeGreaterThan(0);
  for (const { commands } of options.alternatives)
    expect(commands).not.toContainEqual({ type: 'removeItem', id: pin });
  const tiny = structuredClone(p);
  tiny.planting.beds[1]!.polygon = [
    [10, 26],
    [10.3, 26],
    [10, 26.3],
  ];
  expect(suggestRhythms(tiny, ctx, bed.id).alternatives).toEqual([]);
});
