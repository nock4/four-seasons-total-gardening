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
