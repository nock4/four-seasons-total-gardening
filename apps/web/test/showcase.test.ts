import { it, expect, beforeAll } from 'vitest';
import {
  area,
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
  expect(p.planting.matrix).toHaveLength(4);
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
