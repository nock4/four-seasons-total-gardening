import { expect, it } from 'vitest';
import { area, contextFromPack, executeAll, intersection, shapeOf } from '@fstg/engine';
import { species, objects, styles, starters, rules, gardenStyles } from '@fstg/region-us-mi-se';
import { layouts, proposeStyle } from '../src/core/gardenStyle';
import { newProject, rectPoly } from '../src/core/projectFile';
const ctx = contextFromPack(species, rules, styles, objects, starters);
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
    expect(plants.length).toBeGreaterThan(0);
    for (const item of plants) expect(ctx.species[item.speciesId]?.regionNative).toBe(true);
  });
