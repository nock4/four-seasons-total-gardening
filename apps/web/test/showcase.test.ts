import { it, expect } from 'vitest';
import {
  area,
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
it('threads a native grass matrix through repeated drifts and scattered accents', () => {
  const p = showcase(ctx);
  const report = validate(p, ctx);
  expect(report.issues.filter((i) => i.severity !== 'info')).toEqual([]);
  const q = report.totals!.quantities;
  for (const id of Object.keys(q))
    expect(species.find((s) => s.id === id)?.nativity.regionNative).toBe(true);
  const share = q['prairie-dropseed']! / Object.values(q).reduce((a, b) => a + b, 0);
  expect(share).toBeGreaterThanOrEqual(0.5);
  expect(share).toBeLessThanOrEqual(0.7);
  expect(p.planting.matrix).toHaveLength(4);
  expect(p.planting.scatter).toHaveLength(4);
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
  const neighbours = points.map(
    (pt) =>
      points.filter((other) => other !== pt && Math.hypot(pt[0] - other[0], pt[1] - other[1]) < 1)
        .length,
  );
  expect(neighbours).toEqual(expect.arrayContaining([0, 1, 2]));
  const repeats = p.planting.drifts.filter((d) => d.speciesId === 'culvers-root');
  expect(repeats.some((d) => d.polygon[0]![1] < 15)).toBe(true);
  expect(repeats.some((d) => d.polygon[0]![1] > 24)).toBe(true);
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
