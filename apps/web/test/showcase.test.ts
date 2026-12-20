import { it, expect, beforeAll } from 'vitest';
import {
  area,
  minRotatedRect,
  compute,
  contains,
  shapeOf,
  distanceToShape,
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
it('threads a native grass matrix through repeated drifts and scattered accents', () => {
  const p = garden;
  const report = validate(p, ctx);
  expect(report.issues.filter((i) => i.severity !== 'info')).toEqual([]);
  const q = report.totals!.quantities;
  for (const id of Object.keys(q))
    expect(species.find((s) => s.id === id)?.nativity.regionNative).toBe(true);
  const share = q['prairie-dropseed']! / Object.values(q).reduce((a, b) => a + b, 0);
  expect(share).toBeGreaterThanOrEqual(0.5);
  expect(share).toBeLessThanOrEqual(0.7);
  expect(p.planting.matrix).toHaveLength(4);
  expect(p.planting.scatter).toHaveLength(8);
  const globes = p.planting.scatter
    .filter((s) => s.speciesId === 'rattlesnake-master')
    .flatMap((s) => s.points);
  expect(globes).toHaveLength(59);
  expect(p.planting.scatter.filter((s) => s.speciesId === 'culvers-root')).toHaveLength(4);
  const c = compute(p, ctx);
  const beds = p.planting.beds.reduce((sum, b) => sum + area(shapeOf(b.polygon)), 0);
  expect(c.matrix.reduce((sum, m) => sum + area(m.shape), 0) / beds).toBeGreaterThanOrEqual(0.6);
  const points = p.planting.scatter.flatMap((s) => s.points);
  const fraction = points.length / Object.values(q).reduce((a, b) => a + b, 0);
  expect(fraction).toBeGreaterThanOrEqual(0.05);
  expect(fraction).toBeLessThanOrEqual(0.1);
  expect(points.filter((pt) => contains(c.driftUnion, pt)).length).toBeGreaterThan(10);
  expect(
    points.some((pt) =>
      p.site.hardscape.some((h) => distanceToShape(shapeOf(h.polygon), pt) < 0.6),
    ),
  ).toBe(true);
  const neighbours = globes.map(
    (pt) =>
      globes.filter((other) => other !== pt && Math.hypot(pt[0] - other[0], pt[1] - other[1]) < 1)
        .length,
  );
  expect(Math.max(...neighbours)).toBe(0);
  const repeats = p.planting.drifts.filter((d) => d.speciesId === 'culvers-root');
  expect(repeats.some((d) => d.polygon[0]![1] < 15)).toBe(true);
  expect(repeats.some((d) => d.polygon[0]![1] > 24)).toBe(true);
});
it('repeats ribbons on both banks with satellites and open pockets between colonies', () => {
  const { drifts, beds, plants, scatter } = garden.planting;
  expect(drifts.length).toBeGreaterThan(34);
  const long = drifts.filter((d) => {
    const [l, w] = minRotatedRect(shapeOf(d.polygon));
    return l / w >= 3;
  });
  expect(long.length).toBeGreaterThan(drifts.length / 2);
  for (const bed of beds) {
    const bank = drifts.filter((d) => d.id.startsWith(`${bed.id}.`));
    expect(bank.filter((d) => d.speciesId === 'wild-bergamot').length).toBeGreaterThanOrEqual(3);
    const singles = plants.filter((p) => contains(shapeOf(bed.polygon), p.at));
    expect(
      singles.filter((p) =>
        bank.some(
          (d) => d.speciesId === p.speciesId && distanceToShape(shapeOf(d.polygon), p.at) < 1,
        ),
      ).length,
    ).toBeGreaterThan(3);
  }
  const points = scatter.flatMap((s) => s.points);
  const patches = beds.flatMap((b) =>
    b.polygon.map(([x, y]) => points.filter(([u, v]) => Math.hypot(u - x, v - y) < 1.8).length),
  );
  expect(Math.min(...patches)).toBe(0);
  expect(Math.max(...patches)).toBeGreaterThanOrEqual(3);
});
it('carries two ribbons across the walk and seats the bench on gravel', () => {
  const walk = shapeOf(garden.site.hardscape.find((h) => h.id === 'meadow')!.polygon);
  const pad = shapeOf(garden.site.hardscape.find((h) => h.id === 'landing')!.polygon);
  for (const x of [9.1, 10.9]) expect(contains(pad, [x, 1.4])).toBe(true);
  for (const side of ['e', 'w']) {
    const ribbons = garden.planting.drifts.filter(
      (d) => d.id.startsWith(`meadow-${side}.sweep`) && d.speciesId === 'orange-coneflower',
    );
    expect(ribbons).toHaveLength(2);
    for (const d of ribbons) {
      expect(minRotatedRect(shapeOf(d.polygon))[0]).toBeGreaterThan(3);
      expect(d.polygon.some((p) => distanceToShape(walk, p) < 0.01)).toBe(true);
    }
  }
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
