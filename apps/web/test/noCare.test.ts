import { todo } from '../src/core/todo';
import { it, expect } from 'vitest';
import {
  contextFromPack,
  executeAll,
  planNoCare,
  careMatch,
  careStillFits,
  careEvidence,
  area,
  shapeOf,
  compute,
  pointOnSurface,
} from '@fstg/engine';
import { species, rules, styles } from '@fstg/region-us-mi-se';
import { newProject } from '../src/core/projectFile';
const ctx = contextFromPack(species, rules, styles);
// Site in primary profile unless noted. Require positive evidence of behaviour
// with heads left on and unsupported growth, not absence of a maintenance flag.
const audit = {
  'prairie-dropseed': [
    'sporobolus-heterolepis',
    'NC: clump, infrequent seedlings. Minnesota: leave tops until winter cut.',
  ],
  'little-bluestem': [
    'schizachyrium-scoparium',
    'Illinois: slow clumps. Minnesota: leave tops until winter cut.',
  ],
  'june-grass': [
    'koeleriamacrantha',
    'West Coast Plant Project: non-spreading. Utah State: erect panicles dry in place.',
  ],
  'prairie-smoke': [
    'geum-triflorum',
    'Wisconsin: very gradual rhizomes; stems rise unassisted with fruit retained for weeks.',
  ],
  'pennsylvania-sedge': [
    'carex-pensylvanica',
    'USFS: clay and loam. Mt Cuba trial: spreading, winter trim.',
  ],
  'tussock-sedge': [
    'carex-stricta',
    'Mt Cuba: clump, winter trim. New Moon: wet clay, erect stalks mature to brown seed clusters.',
  ],
  'grays-sedge': [
    'carex-grayi',
    'Mt Cuba: clumping; trial with winter trim and fruit held for months.',
  ],
  'marginal-woodfern': [
    'dryopteris-marginalis',
    'NC: non-spreading erect crown, leathery arching fronds, spores not flowers.',
  ],
  'cinnamon-fern': [
    'osmundastrum-cinnamomeum',
    'Tennessee: soils. PlantNative: slow clumps. NC: stiff upright fertile fronds, spores not flowers.',
  ],
  'wild-geranium': [
    'geranium-maculatum',
    'Cornell: non-aggressive, erect stalks, leave seed heads to develop.',
  ],
  'swamp-milkweed': [
    'asclepias-incarnata',
    'Iron Creek: clumping not running, can seed, no deadheading. American Meadows: no stakes in sun.',
  ],
};
it('requires review for every eligible native, including accents', () => {
  expect(Object.keys(careEvidence).sort()).toEqual(Object.keys(audit).sort());
  for (const [id, [slug, reason]] of Object.entries(audit)) {
    const e = careEvidence[id]!;
    expect(e.url, reason).toContain(slug);
    expect(ctx.species[id]?.regionNative).toBe(true);
    expect([e.url, ...e.refs].every((url) => url.startsWith('https://'))).toBe(true);
    expect(e.sun.length).toBe(2);
    for (const field of [e.textures, e.moisture, e.drainage])
      expect(field.length).toBeGreaterThan(0);
  }
});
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

        const m = compute(r.project, ctx).matrix;
        if (texture === 'sand' && drainage === 'poor' && sunHours === 8) {
          expect(m).toHaveLength(0);
          expect(planNoCare(p, ctx, ['bed']).gaps).toBe(1);
          return;
        }
        expect(r.project.planting.lawn).toEqual([]);
        expect(m).toHaveLength(1);
        const layers = r.project.planting.scatter;
        if (texture === 'clay' && sunHours === 2 && drainage === 'well') {
          expect(
            careMatch(ctx.species['cinnamon-fern']!, p, pointOnSurface(shapeOf(polygon))),
          ).toBe(-1);
          expect(new Set([...layers, ...m].map((f) => f.speciesId))).toEqual(
            new Set(['marginal-woodfern', 'pennsylvania-sedge', 'wild-geranium']),
          );
        }
        if (texture === 'sand' && sunHours === 8)
          expect(new Set([...layers, ...m].map((f) => f.speciesId)).size).toBeGreaterThanOrEqual(4);
        for (const layer of layers)
          for (const pt of layer.points)
            expect(careMatch(ctx.species[layer.speciesId]!, p, pt)).toBeGreaterThanOrEqual(0);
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

it('schedules two years of establishment, then only the sourced cut', () => {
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
  expect(careStillFits(r.project, ctx)).toBe(true);
  const changed = structuredClone(r.project);
  delete changed.site.defaults.sunHours;
  expect(careStillFits(changed, ctx)).toBe(false);
  expect(planNoCare(changed, ctx, []).cmds).toEqual([]);
  changed.site.defaults.sunHours = 2;
  expect(careStillFits(changed, ctx)).toBe(false);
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
  expect(jobs(2028).map((j) => j.title)).toEqual(Array(2).fill('Each year at the end of winter'));
  expect(new Set(jobs(2026).map((j) => j.title))).toEqual(
    new Set(['Year 1', 'Year 2', 'Each year at the end of winter']),
  );
  const wet = newProject({ name: 'wet' });
  wet.site.defaults = {
    sunHours: 7,
    texture: 'clay',
    moisture: 'wet',
    drainage: 'poor',
    noCare: true,
  };
  const w = executeAll(wet, planNoCare(wet, ctx, []).cmds, ctx);
  if (!w.ok) throw Error(w.error);
  expect(w.project.planting.scatter.map((s) => s.speciesId)).toEqual(
    expect.arrayContaining(['tussock-sedge', 'swamp-milkweed']),
  );
  const list = todo(w.project, new Map(species.map((s) => [s.id, s])), [], new Date());
  expect(list.months).toHaveLength(0);
  expect(list.relative?.map((j) => j.title)).toContain('Year 2');
  expect(JSON.stringify(list)).not.toMatch(/drought/);
});
