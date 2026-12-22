import { test, expect } from 'vitest';
import { execute, executeAll } from '@fstg/engine';
import type { Project, Command } from '@fstg/schemas';
import { data, invoke, replyText } from '../src/tools';
import { decodeLink } from '../../web/src/core/links';
const request = {
  goal: 'Pets',
  sun: 'full',
  soil: 'loam',
  budget: 200,
  size: { width: 10, depth: 6 },
};
test('feet convert once and text previews retain the link and warnings', async () => {
  const plan = await invoke('make_plan', { ...request, unit: 'ft' });
  const lot = (await decodeLink(String(plan.link))).payload.lot!;
  expect(lot[0]).toBeCloseTo(3.048);
  expect(lot[1]).toBeCloseTo(1.8288);
  const text = replyText('make_plan', plan);
  expect(text).toContain(plan.link);
  expect(text).toMatch(/not checked for toxicity/);
  expect(text).not.toMatch(/pet.safe|not toxic|<svg/i);
  for (const line of plan.safetyLines as string[]) expect(text).toContain(line);
  for (const unit of ['yards', 'ft', 'm'])
    await expect(
      invoke('make_plan', { ...request, unit, size: { width: 51, depth: 2 } }),
    ).rejects.toThrow(/Invalid/);
});
test('placement replay preserves step boundaries, validation and repairs', async () => {
  const { garden, commands } = await invoke('make_plan', request);
  const plant = (commands as Command[]).find((c) => c.type === 'placePlant')!;
  const steps = ['first', 'second'].map((note) => ({ note, commands: [{ ...plant, id: note }] }));
  const session = { garden, intent: { goal: 'Extend' }, steps };
  const result = await invoke('finish_session', { session });
  expect(result.planning).toMatchObject({ steps: steps.map(({ note }) => ({ note, count: 1 })) });
  expect(result.commands).toEqual(steps.flatMap((s) => s.commands));
  await expect(
    invoke('finish_session', {
      session: { ...session, intent: { goal: 'Extend', constraints: { budget: 0 } } },
    }),
  ).rejects.toThrow(/Over budget/);
  steps[1]!.commands[0]!.id = 'first';
  const fixed = await invoke('finish_session', { session });
  expect((fixed.commands as { id: string }[])[1]?.id).not.toBe('first');
  steps[1]!.commands[0]!.id = 'second';
  Object.assign(steps[1]!.commands[0]!, { at: 'invalid' });
  await expect(invoke('finish_session', { session })).rejects.toThrow(/Step 2 stopped/);
});
test('rating filters are exact and do not relax silently', async () => {
  for (const filters of [{ deer: 'high' }, { salt: 'medium' }]) {
    const hits = await invoke('search_plants', filters);
    const plants = hits.plants as { id: string }[];
    expect(plants.length).toBeGreaterThan(0);
    for (const p of plants) expect(p).toMatchObject(filters);
    const plan = await invoke('make_plan', { ...request, ...filters });
    for (const p of (plan.garden as Project).planting.plants)
      expect(plants.some((q) => q.id === p.speciesId)).toBe(true);
  }
  const hosts = await invoke('search_plants', { keystone: true });
  expect(replyText('search_plants', hosts)).toContain('not a caterpillar count');
  expect(replyText('search_plants', { plants: [] })).toMatch(/No matching/);
});
test('placement batches preserve sequential reports, undo and atomic rejection', async () => {
  const base = (await invoke('make_plan', request)).garden as Project;
  const commands: Command[] = Array.from({ length: 60 }, (_, i) => ({
    type: 'placePlant',
    speciesId: base.planting.plants[0]!.speciesId,
    id: `new-${i}`,
    at: [i % 10, Math.floor(i / 10)],
  }));
  const batch = executeAll(base, commands, data.ctx);
  expect(batch.ok).toBe(true);
  const last = commands.reduce((p, c) => execute(p, c, data.ctx).project, base);
  expect(batch.project).toEqual(last);
  expect(batch.report).toEqual(executeAll(last, [], data.ctx).report);
  expect(executeAll(batch.project, batch.inverse, data.ctx).project).toEqual(base);
  const duplicate = executeAll(base, [...commands, commands[0]!], data.ctx);
  expect(duplicate.ok).toBe(false);
  expect(duplicate.project).toEqual(base);
});
