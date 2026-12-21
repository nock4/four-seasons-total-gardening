import { it, expect } from 'vitest';
import { contextFromPack, startPlan } from '@fstg/engine';
import type { Project } from '@fstg/schemas';
import { species, rules, styles, objects } from '@fstg/region-us-mi-se';
import demo from '../src/demo-yard.json';
import { addStep, replay, finish } from '../src/agent/planning';
const ctx = contextFromPack(species, rules, styles, objects);
const data = { ctx, species, styles, objectTypes: objects };
const p = demo as unknown as Project;
const goal = 'More flowers';
const plant = species.find((v) => v.toxic.toxic === true)!.id;
const step = (id: string) => ({
  note: id,
  commands: [{ type: 'placePlant', id, speciesId: plant, at: [5, 12] }],
});
it('rejects overages, protected geometry, flagged plants and site facts without mutating scratch', () => {
  for (const [constraints, error] of [
    [{ budget: 0 }, /Over budget/],
    [{ keepZones: ['front-bed'] }, /unchanged/],
    [{ kidPetSafe: true }, /toxicity/],
    [{ avoid: [plant] }, /Leave out/],
  ] satisfies [import('@fstg/engine').Constraints, RegExp][]) {
    const s = startPlan(
      p,
      {
        goal,
        constraints: {
          ...constraints,
          ...('keepZones' in constraints ? { keepZones: ['front-bed'] } : {}),
          ...('avoid' in constraints ? { avoid: [plant] } : {}),
        },
      },
      ctx,
    );
    expect(() => addStep(s, step('one'), data)).toThrow(error);
    expect(s.steps).toHaveLength(0);
  }
  expect(() =>
    replay(
      p,
      { goal },
      [step('one'), { note: 'site', commands: [{ type: 'setSiteFact' }] }, null],
      data,
    ),
  ).toThrow(/Step 2 stopped/);
});
it('reviews the scratch result and replays just a selected prefix', () => {
  const steps = [step('one'), step('two')];
  const full = replay(p, { goal }, steps, data);
  expect(finish(full, data).review.calendar).toHaveLength(12);
  const part = replay(p, full, full.steps.slice(0, 1), data);
  expect(part.project.planting.plants).toHaveLength(p.planting.plants.length + 1);
  expect(full.project.planting.plants).toHaveLength(p.planting.plants.length + 2);
});

it('charges only the increase over the starting garden', () => {
  const session = replay(p, { goal }, [step('one')], data);
  const { budgetUsed } = finish(session, data);
  expect(finish(session, data).audit.map((a) => a.label)).toContain(
    `New plants: +$${budgetUsed.toLocaleString('en-US')} (high estimate)`,
  );
  expect(
    finish({ ...session, constraints: { budget: 800 } }, data).audit.map((a) => a.label),
  ).toContain(`New plants: +$${budgetUsed.toLocaleString('en-US')} (high estimate) of your $800`);
  expect(budgetUsed).toBeGreaterThan(0);
  expect(budgetUsed).toBeLessThan(session.report.totals!.cost.high);
  expect(
    replay(p, { goal, constraints: { budget: budgetUsed } }, [step('one')], data).steps,
  ).toHaveLength(1);
  const unchecked = species.find((x) => x.toxic.toxic == null)!;
  expect(() =>
    replay(
      p,
      { goal, constraints: { kidPetSafe: true } },
      [{ note: 'check', commands: [{ ...step('one').commands[0], speciesId: unchecked.id }] }],
      data,
    ),
  ).toThrow(/\? not checked/);
});
