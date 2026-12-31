import { expect, it } from 'vitest';
import { Box3, Vector3 } from 'three';
import { cultivated, objects, species } from '@fstg/region-us-mi-se';
import { buildYard, growth } from '@fstg/render3d';
import { treegenPlant } from '@fstg/render3d/treegen';
import { newProject } from '../src/core/projectFile';
import { plantModels } from '../src/view3d/plantModels';

it('builds a nonempty, correctly sized plant for every cultivated id in season', () => {
  const p = newProject();
  p.options.includeNonNative = true;
  const remaining = new Set(cultivated);
  // Spring bulbs and short-season crops need not be visible in July.
  for (const month of [7, 5, 4, 6, 8, 9, 3, 10, 11, 2, 1, 12]) {
    if (!remaining.size) break;
    p.planting.woody = [];
    p.planting.plants = [];
    for (const crop of remaining) {
      const layer = crop.form.lifespan === 'woody' ? p.planting.woody : p.planting.plants;
      layer.push({ id: crop.id, speciesId: crop.id, at: [4, 4] });
    }
    const { models, garden, specimenIds } = plantModels(p.planting, species, month, 'year1');
    const { group } = buildYard(p, models, objects, {
      month,
      season: month < 6 ? 'spring' : 'summer',
      age: 'year1',
      garden,
      specimenIds,
      createPlant: treegenPlant,
    });
    for (const crop of remaining) {
      const model = models.find((s) => s.id === crop.id);
      if (!model) continue;
      expect(model.form.kind).toBe(crop.form.kind);
      expect(model.size).toEqual(crop.size);
      for (const age of ['year1', 'year3'] as const) {
        const { height, width } = growth(model, age);
        expect(Math.min(height, width), crop.id).toBeGreaterThan(0);
      }
      const obj =
        group.getObjectByName(`plant:${crop.id}`) ?? group.getObjectByName(`carpet:${crop.id}`);
      expect(obj, crop.id).toBeDefined();
      const size = new Box3().setFromObject(obj!).getSize(new Vector3());
      expect(Math.min(size.x, size.y, size.z), crop.id).toBeGreaterThan(0);
      remaining.delete(crop);
    }
  }
  expect([...remaining].map((c) => c.id)).toEqual([]);
}, 20000);
