import { test, expect } from 'vitest';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { data, definitions, invoke, replyText } from '../src/tools';
import { resource } from '../src/card';
import worker from '../src/index';
import { decodeLink } from '../../web/src/core/links';
import { parseReply, previewCommands } from '../../web/src/core/ai';
import { publicPlants } from '../../web/src/core/agentCatalog';
import { replay } from '../../web/src/agent/planning';
import type { Project } from '@fstg/schemas';
const request = {
  goal: 'Pollinators',
  size: { width: 4, depth: 3 },
  sun: 'full',
  soil: 'loam',
  budget: 100,
};
test('front walk retains requested lot and names bloom months', async () => {
  const plan = await invoke('make_plan', {
    ...request,
    goal: 'pollinator bed by the front walk',
    water: 'medium',
    size: { width: 4, depth: 2.5 },
    budget: 150,
  });
  expect((await decodeLink(String(plan.link))).payload.lot).toEqual([4, 2.5]);
  expect((plan.garden as Project).site.lot).toContainEqual([4, 2.5]);
  expect(plan.checks).not.toContainEqual(
    expect.objectContaining({ message: 'Nothing blooms from April to June.' }),
  );
});
test('reports missing and invalid fields without repeating values', async () => {
  await expect(invoke('make_plan', { ...request, size: { width: 4 } })).rejects.toThrow(
    /size.depth/,
  );
  await expect(
    invoke('make_plan', { goal: 'Test', sun: 'full', soil: 'loam', size: request.size }),
  ).rejects.toThrow('Missing budget.');
  await expect(invoke('make_plan', { ...request, size: { width: -1, depth: 3 } })).rejects.toThrow(
    'Invalid size.width.',
  );
});
const change = {
  note: 'Add a seat',
  commands: [
    { type: 'placeObject', object: { id: 'seat', typeId: 'bench', at: [2, 2.6], rotation: 0 } },
  ],
};
test('lessons, instructions, starters, allowed commands and public plant safety', async () => {
  expect((await invoke('get_lessons', {})).cards).toBeTruthy();
  expect((await invoke('how_to_use', {})).instructions).toMatch(/Apply/);
  expect((await invoke('list_starters', {})).starters).toBeTruthy();
  expect((await invoke('get_allowed_commands', {})).limit).toBe(60);
  const plants = publicPlants();
  const p = plants.find((p) => p.bloomMonths.length)!;
  expect((await invoke('get_plant', { id: p.id })).plant).toEqual(p);
  const { plants: filtered } = await invoke('search_plants', {
    sun: p.light[0],
    water: p.moisture[0],
    soil: p.soil[0],
    height: p.height,
    bloomMonth: p.bloomMonths[0],
    text: p.common,
  });
  expect(filtered).toContainEqual(expect.objectContaining(p));
  const trees = await invoke('search_plants', { keystone: true });
  expect(trees.plants).toContainEqual(
    expect.objectContaining({
      keystone: true,
      latin: 'Rudbeckia hirta',
      wildlifeEvidence: expect.objectContaining({
        keystone: expect.objectContaining({ lepidoptera: { count: 20, scope: 'genus count' } }),
      }),
    }),
  );
});
test('garden, review, render, proposal and caller-held planning replay', async () => {
  const plan = await invoke('make_plan', request);
  const { garden, link, cost, safety } = plan;
  expect(plan.beds).toEqual(['11 × 8 ft']);
  expect(plan.estimate).toMatch(/^About \$\d+–\$\d+ in plants \(estimate\)$/);
  expect(plan.legend).toContainEqual({ name: expect.any(String), colour: expect.any(String) });
  expect(cost).toMatchObject({ high: expect.any(Number) });
  expect((cost as { high: number }).high).toBeLessThanOrEqual(100);
  expect((await invoke('get_checks', { garden })).safety).toEqual(safety);
  expect((await invoke('review_plan', { garden: link })).findings).toBeTruthy();
  expect((await invoke('get_design_review', { garden: link })).review).toBeTruthy();
  expect((await invoke('render_plan', { garden })).svg).toMatch(/^<svg/);
  const { session } = await invoke('start_plan_session', { garden: link, goal: 'Rest' });
  const next = await invoke('add_step', { session, ...change });
  await expect(invoke('finish_session', { session })).rejects.toThrow();
  const finished = await invoke('finish_session', { session: next.session });
  expect(finished.link).toMatch(/#\/propose/);
  expect((await invoke('propose_changes', { garden, ...change })).costDelta).toBeTruthy();
});
test('rejects private, invalid, oversized, forbidden and over-budget input', async () => {
  for (const key of ['aerial', 'backdrop', 'streetAddress'])
    await expect(invoke('get_checks', { garden: { site: { [key]: 'secret' } } })).rejects.toThrow(
      /Remove/,
    );
  await expect(invoke('get_checks', { garden: 'x'.repeat(8193) })).rejects.toThrow();
  await expect(invoke('make_plan', { ...request, budget: 0 })).rejects.toThrow();
  const { garden } = await invoke('make_plan', request);
  for (const commands of [Array(61).fill(change.commands[0]), [{ type: 'setLot' }]])
    await expect(invoke('propose_changes', { garden, note: 'No', commands })).rejects.toThrow();
});
test('bounds streaming requests, rejects foreign origins and enforces rate limits', async () => {
  const call = (body: string, origin: string, success = true) =>
    worker.fetch(
      new Request('https://example.org/mcp', {
        method: 'POST',
        body,
        headers: { origin, 'Content-Type': 'application/json' },
      }),
      { LIMIT: { limit: async () => ({ success }) } },
    );
  expect((await call('{}', 'https://example.net')).status).toBe(403);
  expect((await call('{}', 'https://claude.ai', false)).status).toBe(429);
  expect((await call('x'.repeat(262145), 'https://claude.ai')).status).toBe(413);
});
test('real workerd HTTP brings the official client from initialize to a replayable preview', async () => {
  const { outputFiles } = await build({
    entryPoints: ['apps/mcp-worker/src/index.ts'],
    bundle: true,
    format: 'esm',
    write: false,
    minify: true,
  });
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: outputFiles[0]!.text,
      compatibilityDate: '2026-12-17',
      ratelimits: { LIMIT: { namespace_id: '4348', simple: { limit: 120, period: 60 } } },
    }),
  );
  const client = new Client({ name: 'garden-test', version: '1' });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL('/mcp', await mf.ready)));
    expect((await client.listTools()).tools.map((t) => t.name)).toEqual(
      definitions.map((t) => t.name),
    );
    expect((await client.readResource({ uri: resource.uri })).contents[0]?.mimeType).toBe(
      resource.mimeType,
    );
    const call = async (name: string, args: Record<string, unknown>) => {
      const result = await client.callTool({ name, arguments: args });
      expect(result.isError, JSON.stringify(result.content).slice(0, 300)).toBeFalsy();
      expect(JSON.stringify(result.content)).not.toMatch(/warning:|month\(s\)/i);
      return result.structuredContent as { garden: Project; link: string };
    };
    const made = await call('make_plan', request);
    expect((await decodeLink(made.link)).plan).toBe(true);
    const proposed = await call('propose_changes', { garden: made.link, ...change });
    expect(proposed).toMatchObject({ svg: expect.stringContaining('#826045') });
    const { payload } = await decodeLink(proposed.link);
    const parsed = parseReply(JSON.stringify(payload), made.garden, data);
    expect(parsed.ok).toBe(true);
    expect(parsed.stale).toBe(false);
    expect(previewCommands(made.garden, parsed.commands, data.ctx)?.project.objects).toEqual(
      proposed.garden.objects,
    );
    expect(
      replay(
        made.garden,
        { goal: payload.note },
        [{ note: payload.planning!.steps[0]!.note, commands: parsed.commands }],
        data,
      ).project.objects,
    ).toEqual(proposed.garden.objects);
  } finally {
    await client.close();
    await mf.dispose();
  }
}, 30000);

test('a filled border passes through text clients as JSON and link', async () => {
  const plan = await invoke('make_plan', {
    ...request,
    water: 'medium',
    unit: 'ft',
    size: { width: 12, depth: 8 },
    budget: 150,
  });
  const plants = (plan.garden as Project).planting.plants;
  expect(plants.length).toBeGreaterThanOrEqual(20);
  expect(new Set(plants.map((p) => p.at[1])).size).toBeGreaterThanOrEqual(3);
  expect(
    new Set((plan.shopping as { bloomMonths: number[] }[]).flatMap((p) => p.bloomMonths)),
  ).toEqual(new Set([4, 5, 6, 7, 8, 9, 10]));
  for (const garden of [plan.garden, plan.link]) {
    for (const name of ['review_plan', 'render_plan', 'get_checks', 'get_design_review'])
      expect(replyText(name, await invoke(name, { garden }))).toMatch(/estimate/i);
    try {
      expect(
        (await invoke('preview_style', { garden, styleId: 'prairie-garden' })).svg,
      ).toBeTruthy();
    } catch (e) {
      expect(String(e)).toContain('larger empty bed');
    }
  }
});

import demo from '../../web/src/demo-yard.json';
import reply from '../../web/test/research-reply.txt?raw';
test('accepts the fresh smoketree proposal', async () => {
  const fresh = JSON.parse(reply);
  expect((await invoke('get_plant_research_brief', { name: 'Cotinus' })).brief).toContain(
    'addUserPlant',
  );
  expect((await invoke('propose_changes', { garden: demo, ...fresh })).link).toContain('#/propose');
});
