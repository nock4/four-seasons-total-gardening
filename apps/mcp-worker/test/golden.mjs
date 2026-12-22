// From apps/mcp-worker, run `pnpm build && node test/golden.mjs record /tmp/garden.json`
// on the baseline, then rebuild and use `check` instead of `record`. Keep the pack
// fixed between runs. The golden includes the raw JSON-RPC bodies, links and SVGs.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

const [, , mode, path] = process.argv;
assert(path && ['record', 'check'].includes(mode));
const mf = new Miniflare(
  convertV4MiniflareOptions({
    modules: true,
    script: readFileSync('dist/worker.js', 'utf8'),
    compatibilityDate: '2026-12-17',
    ratelimits: { LIMIT: { namespace_id: '4348', simple: { limit: 120, period: 60 } } },
  }),
);
const calls = [];
const names = new Set();
async function call(name, args = {}) {
  const id = calls.length + 1;
  const body = JSON.stringify({
    jsonrpc: '2.0',
    id,
    method: 'tools/call',
    params: { name, arguments: args },
  });
  const response = await mf.dispatchFetch('http://localhost/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body,
  });
  assert.equal(response.status, 200);
  const text = await response.text();
  const { result } = JSON.parse(text);
  assert(result && !result.isError, `${id}: ${name}`);
  calls.push({ body, text });
  names.add(name);
  return result.structuredContent;
}
const req = { sun: 'full', soil: 'loam', size: { width: 10, depth: 7 }, budget: 200 };
const object = (id, typeId, at) => ({
  type: 'placeObject',
  object: { id, typeId, at, rotation: 0 },
});
const edits = [object('seat', 'bench', [4, 5.6]), object('walk', 'gravel-path', [4, 4.6])];
async function scenarios() {
  await call('how_to_use');
  await call('get_lessons');
  for (const [goal, options, filter] of [
    [
      'Shade under a maple, 10 by 6 feet, $200',
      { sun: 'shade', unit: 'ft', size: { width: 10, depth: 6 } },
      { sun: 'shade' },
    ],
    [
      'Rain garden at the downspout in wet clay',
      { water: 'wet', soil: 'clay' },
      { water: 'wet', soil: 'clay' },
    ],
    ['Road salt on a hellstrip', { salt: 'medium' }, { salt: 'medium' }],
    ['Keystone trees for caterpillars and a pollinator bed', {}, { keystone: true }],
    ['Pet-safe front border? My dog chews plants.', {}, { sun: 'full', height: 0.5 }],
    ['Deer-heavy yard', { deer: 'high' }, { deer: 'high' }],
    ['Add a bench and path to my flower plan', {}, null],
    ['Plan a seating area in two steps', {}, null],
  ]) {
    if (options.water) await call('list_starters');
    if (filter) {
      const { plants } = await call('search_plants', filter);
      if (plants.length) await call('get_plant', { id: plants[0].id });
    }
    const { link: garden } = await call('make_plan', { ...req, goal, ...options });
    await call('get_checks', { garden });
    if (options.water) await call('get_design_review', { garden });
    if (filter) continue;
    await call('get_allowed_commands');
    await call('render_plan', { garden });
    if (goal.includes('bench'))
      await call('propose_changes', { garden, note: goal, commands: edits });
    else {
      let { session } = await call('start_plan_session', {
        garden,
        goal,
        constraints: { budget: 200 },
      });
      for (const command of edits)
        ({ session } = await call('add_step', {
          session,
          note: command.object.id,
          commands: [command],
        }));
      await call('finish_session', { session });
    }
  }
  const { garden, commands: starter } = await call('make_plan', {
    ...req,
    size: { width: 50, depth: 30 },
    goal: 'Pollinators',
  });
  for (const name of ['get_checks', 'get_design_review', 'render_plan'])
    await call(name, { garden });
  const goal = 'Extend the planting';
  let { session } = await call('start_plan_session', { garden, goal });
  const commands = Array.from({ length: 60 }, (_, i) => ({
    type: 'placePlant',
    id: 'extra-' + i,
    speciesId: starter[1].speciesId,
    at: [10 + (i % 10), 10 + Math.floor(i / 10)],
  }));
  await call('propose_changes', { garden, note: goal, commands });
  for (let i = 0; i < 12; i++)
    ({ session } = await call('add_step', {
      session,
      note: 'Group ' + i,
      commands: commands.slice(i * 5, i * 5 + 5),
    }));
  await call('finish_session', { session });
}
try {
  await scenarios();
  assert.equal(names.size, 14);
  if (mode === 'record') writeFileSync(path, JSON.stringify(calls), { flag: 'wx' });
  else {
    const golden = JSON.parse(readFileSync(path, 'utf8'));
    assert.equal(calls.length, golden.length);
    for (const [i, { body, text }] of calls.entries()) {
      assert(body === golden[i].body, `Request ${i + 1} changed`);
      assert(text === golden[i].text, `Response ${i + 1} changed`);
    }
  }
  process.stdout.write(`${mode}: ${calls.length} calls across ${names.size} tools\n`);
} finally {
  await mf.dispose();
}
