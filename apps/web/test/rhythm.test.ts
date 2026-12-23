import { it, expect } from 'vitest';
import {
  compute,
  area,
  buffer,
  intersection,
  difference,
  union,
  bedCoverage,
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
it(
  'repeats a seeded layout, with exact shopping list, spacing and bounds',
  { timeout: 15000 },
  () => {
    const options = suggestRhythms(p, ctx, bed.id);
    expect(options.alternatives.map((a) => a.rhythm)).toEqual(['block', 'echo', 'scatter']);
    expect(suggestRhythms(p, ctx, bed.id)).toEqual(options);
    for (const { commands, rhythm } of options.alternatives) {
      const after = executeAll(p, commands, ctx).project;
      expect(totals(after, ctx).quantities).toEqual(totals(p, ctx).quantities);
      expect(rhythmPreference(after)?.rhythm).toBe(rhythm);
      expect(after.planting.scatter).toEqual(p.planting.scatter);
      const current = compute(p, ctx),
        next = compute(after, ctx);
      expect(bedCoverage(after, ctx, bed.id)).toBeGreaterThanOrEqual(
        bedCoverage(p, ctx, bed.id) - 10,
      );
      for (const group of options.groups) {
        const old = [...current.drifts, ...current.matrix].find((d) => d.id === group.id)!;
        const parts = [...next.drifts, ...next.matrix].filter(
          (d) => d.speciesId === group.speciesId && !d.id.startsWith('bend.'),
        );
        expect(
          area(difference(old.shape, union(parts.map((d) => d.shape)))),
          `${rhythm} ${group.id}`,
        ).toBeGreaterThan(0.5);
        for (const part of parts) {
          expect(area(difference(part.shape, shapeOf(bed.polygon)))).toBeLessThan(0.001);
          expect(part.area / part.count).toBeCloseTo(old.area / old.count, 2);
        }
        if (rhythm === 'scatter' && group.speciesId === 'prairie-dropseed') {
          expect(parts[0]!.area / area(shapeOf(bed.polygon))).toBeGreaterThan(0.45);
          expect(parts[0]!.count).toBe(48);
          expect(next.matrix).toContain(parts[0]);
        }
      }
    }
  },
);
it('keeps individual plugs spaced and inside the bed', () => {
  const singles = structuredClone(p);
  singles.planting.drifts = [];
  singles.planting.matrix = [];
  singles.planting.scatter = [
    {
      id: 'cluster',
      speciesId: 'culvers-root',
      points: [
        [10, 26],
        [11, 26],
        [12, 26],
        [13, 26],
        [10, 27],
        [11, 27],
      ],
    },
  ];
  const options = suggestRhythms(singles, ctx, bed.id);
  expect(options.alternatives.length).toBeGreaterThan(0);
  for (const { commands } of options.alternatives) {
    const after = executeAll(singles, commands, ctx).project;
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
it(
  'keeps species area within 10% with grass between scatter pockets, even with a pin',
  { timeout: 15000 },
  () => {
    for (const pins of [[], ['new-england-aster-ribbon']]) {
      const { groups, alternatives } = suggestRhythms(p, ctx, bed.id, pins);
      expect(alternatives).toHaveLength(3);
      const layouts = alternatives.map((a) => compute(executeAll(p, a.commands, ctx).project, ctx));
      for (const { speciesId } of groups) {
        const areas = layouts.map((c) =>
          [...c.drifts, ...c.matrix]
            .filter((d) => d.speciesId === speciesId)
            .reduce((n, d) => n + d.area, 0),
        );
        expect(Math.max(...areas)).toBeLessThanOrEqual(1.1 * Math.min(...areas));
      }
      const pockets = layouts[2]!.drifts.filter(
        (d) => d.id.startsWith('rhythm-group-') || pins.includes(d.id),
      );
      expect(pockets.length).toBeGreaterThan(8);
      pockets.forEach((a, i) => {
        for (const b of pockets.slice(i + 1))
          expect(area(intersection(buffer(a.shape, 0.4), b.shape))).toBeLessThan(0.001);
      });
    }
  },
);
it('leaves a pinned group untouched and declines tight beds', () => {
  const pin = 'culvers-root-ribbon';
  const options = suggestRhythms(p, ctx, bed.id, [pin]);
  expect(options.alternatives.length).toBeGreaterThan(0);
  for (const { commands } of options.alternatives)
    expect(commands).not.toContainEqual({ type: 'removeItem', id: pin });
  const first = suggestRhythms(p, ctx, bed.id, ['new-england-aster-ribbon']);
  expect(first.alternatives.map((a) => a.rhythm)).toEqual(['block', 'echo', 'scatter']);
  for (const { commands } of first.alternatives) {
    const after = compute(executeAll(p, commands, ctx).project, ctx);
    expect(after.drifts.find((d) => d.speciesId === 'new-england-aster')?.shape).toEqual(
      compute(p, ctx).drifts.find((d) => d.speciesId === 'new-england-aster')?.shape,
    );
    expect(
      after.drifts.filter((d) => d.id.startsWith('rhythm-group-')).length,
    ).toBeGreaterThanOrEqual(3);
  }
  const tiny = structuredClone(p);
  tiny.planting.beds[1]!.polygon = [
    [10, 26],
    [10.3, 26],
    [10, 26.3],
  ];
  expect(suggestRhythms(tiny, ctx, bed.id).alternatives).toEqual([]);
});
