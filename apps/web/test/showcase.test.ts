import { it, expect, beforeAll } from 'vitest';
import {
  area,
  buffer,
  union,
  intersection,
  roundHalfEven,
  minRotatedRect,
  compute,
  contains,
  shapeOf,
  contextFromPack,
  validate,
} from '@fstg/engine';
import { objects, rules, species, styles, starters } from '@fstg/region-us-mi-se';
import { showcase } from '../src/core/showcase';
import { previewCommands } from '../src/core/ai';
import { openStarter, plantedStarter } from '../src/core/starters';
const ctx = contextFromPack(species, rules, styles, objects, starters);
// Both distribution checks inspect the same four-bank plan. Build it just once;
// the larger editable planting can exceed five seconds on a shared CI runner.
let garden: ReturnType<typeof showcase>;
beforeAll(() => {
  garden = showcase(ctx);
}, 20_000);
it('repeats distinct blocks and emergents on both banks', () => {
  const p = garden,
    c = compute(p, ctx);
  expect(
    validate(p, ctx).issues.filter(
      (i) => i.severity === 'error' || ['W_LIGHT', 'W_WATER'].includes(i.code),
    ),
  ).toEqual([]);
  const ids = new Set(
    [...p.planting.scatter, ...p.planting.matrix, ...p.planting.drifts, ...p.planting.woody].map(
      (d) => d.speciesId,
    ),
  );
  expect(ids.size).toBeGreaterThanOrEqual(20);
  for (const id of ids) expect(species.find((s) => s.id === id)?.nativity.regionNative).toBe(true);
  expect(p.planting.matrix).toHaveLength(2);
  expect(p.planting.beds).toHaveLength(4);
  for (const m of c.matrix) {
    expect(m.density).toBeCloseTo(1 / ctx.species['prairie-dropseed']!.spacing ** 2);
    expect(m.count).toBe(roundHalfEven(area(m.shape) * m.density) - m.scatter);
  }
  const copy = structuredClone(p);
  copy.planting.scatter = copy.planting.scatter.filter(
    (s) => ctx.species[s.speciesId]?.unit !== 'bulb',
  );
  expect(compute(copy, ctx).matrix.map((m) => m.count)).toEqual(c.matrix.map((m) => m.count));
  for (const s of p.planting.scatter) {
    expect(s.points.length).toBeGreaterThanOrEqual(3);
    expect(s.points.length).toBeLessThanOrEqual(12);
  }
  const share =
    c.matrix.reduce((n, m) => n + area(m.shape), 0) /
    p.planting.beds.reduce((n, b) => n + area(shapeOf(b.polygon)), 0);
  expect(share).toBeGreaterThan(0.25);
  expect(share).toBeLessThan(0.65);
  expect(p.planting.scatter.flatMap((s) => s.points).some((q) => contains(c.driftUnion, q))).toBe(
    true,
  );
  for (const bed of p.planting.beds) {
    const patches = p.planting.drifts.filter((d) => d.id.startsWith(bed.id + '.'));
    const shapes = patches.map((d) => shapeOf(d.polygon));
    if (p.planting.matrix.some((m) => m.id === bed.id + '.m'))
      shapes.forEach((a, i) => {
        const grown = buffer(a, 0.01);
        for (const b of shapes.slice(i + 1)) expect(area(intersection(grown, b))).toBe(0);
      });
    else {
      expect(area(union(shapes))).toBeCloseTo(area(shapeOf(bed.polygon)), 2);
      for (const d of patches)
        expect(d.count).toBe(
          roundHalfEven(area(shapeOf(d.polygon)) / ctx.species[d.speciesId]!.spacing ** 2),
        );
    }
    expect(patches.length).toBeGreaterThan(8);
    expect(
      patches.some((d) => {
        const [l, w] = minRotatedRect(shapeOf(d.polygon));
        return l > 1.5 * w;
      }),
    ).toBe(true);
  }
  expect(
    contains(shapeOf(p.site.hardscape.find((h) => h.id === 'landing')!.polygon), [10, 1.4]),
  ).toBe(true);
});
it('keeps the summer and fall flowers in the smaller ready-made preview', () => {
  const p = plantedStarter(
    starters.find((st) => st.id === 'prairie-matrix')!,
    ctx,
  );
  expect(p.planting.drifts.map((d) => d.speciesId)).toEqual(
    expect.arrayContaining(['wild-bergamot', 'new-england-aster', 'showy-goldenrod']),
  );
});
it('previews the prairie on another empty bed without importing any site facts', () => {
  const { site, bedIds } = openStarter(starters[0]!, ctx);
  const before = structuredClone(site.site);
  const preview = previewCommands(
    site,
    [{ type: 'applyStarter', starterId: 'prairie-matrix', beds: bedIds }],
    ctx,
  );
  expect(preview?.project.site).toEqual(before);
  expect(site.planting.matrix).toHaveLength(0);
  expect(preview?.project.planting.matrix[0]?.speciesId).toBe('prairie-dropseed');
});
