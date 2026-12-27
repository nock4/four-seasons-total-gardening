import { expect, it } from 'vitest';
import { area, contextFromPack, executeAll, intersection, shapeOf } from '@fstg/engine';
import { species, objects, styles, starters, rules, gardenStyles } from '@fstg/region-us-mi-se';
import { layouts, outline, proposeStyle } from '../src/core/gardenStyle';
import { newProject, rectPoly } from '../src/core/projectFile';
const ctx = contextFromPack(species, rules, styles, objects, starters);
it('places a single deep border, a shaded retreat and visible garden features', () => {
  const yard = newProject({ id: 'open', name: 'Open', width: 15.24, depth: 36.576, seed: 1 });
  const draw = (id: string) =>
    outline(
      yard,
      ctx,
      gardenStyles.find((c) => c.id === id)!,
      'yard',
      1,
    )!;
  const roses = draw('rosarium');
  expect(new Set(roses.crowns.map((q) => q.at[0])).size).toBeGreaterThan(2);
  expect(roses.crowns.every((q) => q.radius === ctx.species['smooth-wild-rose']!.spread / 2)).toBe(
    true,
  );
  expect(draw('mediterranean-garden').beds.length).toBeGreaterThan(6);
  expect(draw('tropical-garden').crowns.length).toBeGreaterThan(4);
  const border = draw('mixed-planting');
  expect(border.beds).toHaveLength(1);
  expect(border.crowns.every((c) => c.at[0] > 7.62)).toBe(true);
  expect(border.crowns.some((c) => ctx.species[c.speciesId]?.unit === 'tree')).toBe(true);
  const shade = draw('shade-garden');
  expect(shade.crowns).toHaveLength(3);
  expect(shade.paths[0]?.kind).toBe('stones');
  expect(shade.features[0]?.typeId).toBe('bench');
  expect(draw('woodland').crowns.length).toBeGreaterThan(shade.crowns.length);
  expect(shade.kept).toBeGreaterThan(38);
  expect(shade.paths[0]!.line.every((q) => q[1] < 10)).toBe(true);
  expect(draw('courtyard-garden').features.filter((o) => o.typeId === 'fence')).toHaveLength(3);
  expect(draw('wildlife-garden').features.map((o) => o.typeId)).toEqual(['birdbath', 'log-pile']);
});
const p = newProject({ id: 'sample', name: 'Sample', width: 18, depth: 22, seed: 4 });
p.site.house = {
  footprint: rectPoly(4, 0, 10, 6),
  doors: [{ id: 'door', at: [9, 6] }],
  windows: [],
};
p.site.hardscape = [{ id: 'drive', kind: 'drive', polygon: rectPoly(16, 0, 2, 22) }];
for (const { id } of gardenStyles.filter((c) => c.preview))
  it(id, () => {
    const plan = proposeStyle(p, ctx, id, 'yard', 12)!;
    expect(plan).toBeTruthy();
    expect(proposeStyle(p, ctx, id, 'yard', 12)).toEqual(plan);
    const { beds, kept, paths } = plan.layout;
    expect(paths[0]?.line[0]).toEqual([9, 6]);
    expect(kept).toBeGreaterThanOrEqual(layouts[id]!.kept[0]);
    expect(kept).toBeLessThanOrEqual(layouts[id]!.kept[1]);
    for (const bed of beds)
      for (const poly of [p.site.house!.footprint, p.site.hardscape[0]!.polygon])
        expect(area(intersection(shapeOf(poly), shapeOf(bed.polygon)))).toBe(0);
    const r = executeAll(p, plan.commands, ctx);
    if (!r.ok) throw Error(r.error);
    const g = r.project.planting;
    const plants = [...g.plants, ...g.matrix, ...g.woody, ...g.drifts, ...g.scatter];
    if (id === 'rosarium')
      expect(plants.some((w) => w.speciesId === 'smooth-wild-rose')).toBe(true);
    expect(plan.layout.beds.every((b) => !b.label)).toBe(true);
    if (id === 'bog-garden' || id === 'water-garden' || id === 'moorish-garden')
      expect(
        plan.layout.features.some(
          (o) => o.typeId === (id === 'bog-garden' ? 'pond' : 'water-channel'),
        ),
      ).toBe(true);
    for (const t of plants) expect(ctx.species[t.speciesId]?.regionNative).toBe(true);
    expect(plants.length).toBeGreaterThan(0);
    expect(proposeStyle(p, ctx, id, 'yard', 13)?.layout.beds.map((b) => b.polygon)).not.toEqual(
      beds.map((b) => b.polygon),
    );
    if (id === 'woodland' || id === 'shade-garden') {
      for (const item of plants)
        expect(
          ctx.species[item.speciesId]?.lightLevels?.some((l) => l === 'shade' || l === 'part'),
        ).toBe(true);
      expect(
        g.woody.filter((w) => ctx.species[w.speciesId]?.unit === 'tree').length,
      ).toBeGreaterThanOrEqual(id === 'woodland' ? 2 : 1);
    }
    if (id === 'gravel-garden')
      expect(plan.layout.gravel.reduce((n, h) => n + area(shapeOf(h.polygon)), 0)).toBeGreaterThan(
        128,
      );
    if (id === 'meadow') expect(paths[0]?.kind).toBe('mown');
    if (id === 'prairie-garden') expect(g.matrix[0]?.speciesId).toBe('switchgrass');
    if (id === 'mixed-planting') expect(g.woody.length).toBeGreaterThan(4);
    for (const item of plants) expect(ctx.species[item.speciesId]?.regionNative).toBe(true);
  });

it('builds mirrored compartments, crossed water, clipped loops and edible-only beds', () => {
  const yard = newProject({ id: 'blank', name: 'Blank', width: 15.24, depth: 36.576, seed: 1 });
  const draw = (id: string) => proposeStyle(yard, ctx, id, 'yard', 1)!;
  const water = draw('chahar-bagh').layout;
  expect(water.features.filter((o) => o.typeId === 'water-channel')).toHaveLength(4);
  expect(water.features.some((o) => o.typeId === 'birdbath')).toBe(true);
  expect(water.beds).toHaveLength(4);
  expect(draw('formal').layout.clips.length).toBeGreaterThan(20);
  expect(draw('knot-garden').layout.clips.length).toBeGreaterThan(60);
  for (const id of ['kitchen-garden', 'potager']) {
    const plan = draw(id);
    expect(plan.layout.features.some((o) => o.typeId === 'edging')).toBe(true);
    const result = executeAll(yard, plan.commands, ctx);
    if (!result.ok) throw Error(result.error);
    const g = result.project.planting;
    const ids = new Set(
      [...g.matrix, ...g.woody, ...g.plants, ...g.drifts, ...g.scatter].map((x) => x.speciesId),
    );
    expect(ids.has('black-raspberry')).toBe(true);
    for (const sid of ids) expect(species.find((s) => s.id === sid)?.edible?.edible).toBe(true);
  }
});
