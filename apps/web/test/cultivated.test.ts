import { it, expect, vi } from 'vitest';
import { cultivated, objects, styles, starters, rules, species } from '@fstg/region-us-mi-se';
import { contextFromPack, executeAll } from '@fstg/engine';
import { cropStage } from '@fstg/schemas';
import { newProject } from '../src/core/projectFile';
import { proposeStyle } from '../src/core/gardenStyle';
import { createAgent } from '../src/agent/tools';
import { openSession } from '../src/core/session';
const ctx = contextFromPack(species, rules, styles, objects, starters, cultivated);
const p = newProject({ id: 'open', name: 'Open', width: 15.24, depth: 36.576, seed: 1 });
it('keeps existing crop IDs without allowing new placements or tool suggestions', async () => {
  let s = openSession(p, ctx);
  const call = createAgent({
    session: () => s,
    data: { species, objectTypes: objects, ctx, styles },
    review: vi.fn(),
    requestUndo: vi.fn(),
  });
  const tomato = () => call('list_plants', { text: 'solanum-lycopersicum' });
  expect(await tomato()).toMatchObject({ plants: [] });
  const enabled = executeAll(p, [{ type: 'setNonNative', enabled: true }], ctx);
  if (!enabled.ok) throw Error(enabled.error);
  s = openSession(enabled.project, ctx);
  expect(await tomato()).toMatchObject({ plants: [{ common: 'Tomato' }] });
  for (const id of ['kitchen-garden', 'potager', 'herb-garden', 'cutting-garden']) {
    const plan = proposeStyle(s.project, ctx, id, 'yard', 1)!;
    const after = executeAll(s.project, plan.commands, ctx);
    if (!after.ok) throw Error(after.error);
    expect(after.project.planting.scatter.some((d) => ctx.cultivated?.[d.speciesId])).toBe(true);
    for (const bed of plan.layout.beds) {
      const xs = bed.polygon.map((q) => q[0]),
        ys = bed.polygon.map((q) => q[1]);
      expect(
        Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)),
      ).toBeCloseTo(1.2, 3);
      const runs = after.project.planting.scatter.filter((s) => s.id.startsWith(bed.id + '-row-'));
      expect(runs.length).toBeGreaterThan(0);
      for (const run of runs)
        for (const [i, [x, y]] of run.points.entries()) {
          expect(
            x > Math.min(...xs) &&
              x < Math.max(...xs) &&
              y > Math.min(...ys) &&
              y < Math.max(...ys),
          ).toBe(true);
          if (i)
            expect(Math.hypot(x - run.points[i - 1]![0], y - run.points[i - 1]![1])).toBeCloseTo(
              ctx.cultivated![run.speciesId]!.spacing,
              4,
            );
        }
    }
    const off = executeAll(after.project, [{ type: 'setNonNative', enabled: false }], ctx);
    if (!off.ok) throw Error(off.error);
    expect(off.project.planting).toEqual(after.project.planting);
    expect(
      executeAll(
        off.project,
        [
          {
            type: 'placePlant',
            id: 'more',
            speciesId: after.project.planting.scatter[0]!.speciesId,
            at: [1, 1],
          },
        ],
        ctx,
      ).ok,
    ).toBe(false);
  }
});
it('keeps unknown months unknown and does not promise early fruit', () => {
  const c = cultivated.find((c) => c.id === 'solanum-lycopersicum')!;
  expect(cropStage({ ...c, sowing: null, harvest: null }, 7)).toBe('unknown');
  expect(
    cropStage({ ...c, annual: false, harvest: { ...c.harvest!, firstYears: [3, 5] } }, 7, 1),
  ).not.toBe('harvest');
  for (const plant of cultivated) {
    expect(plant.nativity.evidence[0]?.url).toMatch(/^https?:/);
    if (plant.cautions.some((c) => c.kind !== 'spread'))
      expect(plant.fieldCitations?.['toxic.toxic']?.citations?.[0]?.url).toMatch(/^https?:/);
  }
});

it('cites a specific edible part for every food crop', () => {
  for (const c of cultivated.filter((c) => c.category !== 'ornamental')) {
    expect(c.food?.parts).toBeTruthy();
    expect(c.food?.url).toMatch(/^https:/);
    expect(c.food?.checked).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  }
});

it('keeps fern, sedge and broad-leaf sweeps under the shade canopy with either palette', () => {
  for (const includeNonNative of [false, true]) {
    const yard = { ...p, options: { ...p.options, includeNonNative } };
    const plan = proposeStyle(yard, ctx, 'shade-garden', 'yard', 1)!;
    const after = executeAll(yard, plan.commands, ctx);
    if (!after.ok) throw Error(after.error);
    expect(after.project.planting.matrix.map((m) => m.speciesId)).toEqual(
      Array(3).fill('wild-ginger'),
    );
    expect(after.project.planting.drifts.some((d) => /fern|sedge/.test(d.speciesId))).toBe(true);
  }
});
