import { todo } from '../src/core/todo';
import { it, expect } from 'vitest';
import {
  contextFromPack,
  executeAll,
  planNoCare,
  careMatch,
  area,
  shapeOf,
  compute,
  pointOnSurface,
} from '@fstg/engine';
import { species, rules, styles } from '@fstg/region-us-mi-se';
import { newProject } from '../src/core/projectFile';
const ctx = contextFromPack(species, rules, styles);
for (const sunHours of [2, 8])
  for (const texture of ['sand', 'loam', 'clay'] as const)
    for (const drainage of ['well', 'poor'] as const)
      it(`${sunHours}h ${texture} ${drainage}`, () => {
        const p = newProject({ name: 'Test' });
        const polygon = p.site.lot;
        p.planting.lawn = [{ id: 'grass', polygon }];
        p.planting.beds = [{ id: 'bed', polygon }];
        p.site.defaults = {
          noCare: true,
          sunHours,
          texture,
          drainage,
          moisture: drainage === 'poor' ? 'wet' : texture === 'sand' ? 'dry' : 'medium',
        };
        const r = executeAll(
          p,
          [{ type: 'applyStyle', beds: ['bed'], styleId: styles[0]!.id }],
          ctx,
        );
        if (!r.ok) throw Error(r.error);
        expect(r.project.planting.lawn).toEqual([]);
        const m = compute(r.project, ctx).matrix;
        if (
          (texture === 'sand' && drainage === 'poor') ||
          (sunHours === 8 && texture === 'clay' && drainage === 'well')
        ) {
          expect(m).toHaveLength(0);
          expect(planNoCare(p, ctx, ['bed']).gaps).toBe(1);
          return;
        }
        expect(m).toHaveLength(1);
        for (const f of m) {
          const s = ctx.species[f.speciesId]!;
          expect(f.area).toBeCloseTo(area(shapeOf(polygon)));
          expect(f.density * s.spread ** 2).toBeGreaterThanOrEqual(1.99);
          expect(s.spreadHabit?.aggressiveness).not.toBe('high');
          expect(s.spreadHabit?.mode).not.toBe('self-seed');
          expect(careMatch(s, p, pointOnSurface(f.shape))).toBeGreaterThanOrEqual(0);
        }
      });
it('leaves a wet sand island open rather than crossing zones', () => {
  const p = newProject({ name: 'Island' });
  p.site.defaults = { sunHours: 8, texture: 'sand', drainage: 'well', moisture: 'dry' };
  p.site.moisture.push({
    id: 'pond',
    moisture: 'wet',
    polygon: [
      [1, 1],
      [2, 1],
      [2, 2],
      [1, 2],
    ],
  });
  const plan = planNoCare(p, ctx, []);
  expect(plan.gaps).toBe(1);
  const r = executeAll(p, plan.cmds, ctx);
  if (!r.ok) throw Error(r.error);
  expect(compute(r.project, ctx).matrix.reduce((a, b) => a + b.area, 0)).toBeCloseTo(
    area(shapeOf(p.site.lot)) - 1,
  );
});

it('schedules only the first two years for native cover', () => {
  const p = newProject({ name: 'Care' });
  p.site.defaults = {
    noCare: true,
    sunHours: 7,
    texture: 'sand',
    moisture: 'dry',
    drainage: 'well',
  };
  const r = executeAll(p, planNoCare(p, ctx, []).cmds, ctx);
  if (!r.ok) throw Error(r.error);
  const jobs = (year: number) =>
    todo(
      r.project,
      new Map(species.map((s) => [s.id, s])),
      [],
      new Date(year, 4, 1),
      '2026-05-01',
    ).months.flatMap((m) => m.jobs);
  expect(jobs(2026).length).toBeGreaterThan(0);
  expect(jobs(2027).length).toBeGreaterThan(0);
  expect(jobs(2028)).toEqual([]);
});
