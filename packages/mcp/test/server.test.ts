import { afterEach, beforeEach, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import {
  writeFileSync,
  readFileSync,
  rmSync,
  mkdtempSync,
  symlinkSync,
  readdirSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { gardenServer } from '../src/server';
import demo from '../../../apps/web/src/demo-yard.json';
import { decodeLink } from '../../../apps/web/src/core/links';

const path = 'yard.fstg.json';
const privateData = /Private Street|secret-photo|42\.987654/;
const source = JSON.stringify({
  ...demo,
  site: {
    ...demo.site,
    address: '100 Private Street',
    backdrop: { kind: 'aerial', image: 'secret-photo', geo: { lat: 42.987654 } },
  },
});
const change = {
  note: 'A seat',
  commands: [
    { type: 'placeObject', object: { id: 'seat-test', typeId: 'bench', at: [2, 3], rotation: 0 } },
  ],
};
const makeClient = () => new Client({ name: 'garden-test', version: '1' });
let folder: string, client: Client;
const read = (name: string) => readFileSync(join(folder, name), 'utf8');
beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'garden-'));
  writeFileSync(join(folder, path), source);
  const [a, b] = InMemoryTransport.createLinkedPair();
  await gardenServer(folder).connect(b);
  client = makeClient();
  await client.connect(a);
});
afterEach(async () => {
  await client.close();
  rmSync(folder, { recursive: true, force: true });
});
async function call(name: string, args: Record<string, unknown> = {}, error = false, c = client) {
  const result = await c.callTool({ name, arguments: args });
  expect(JSON.stringify(result)).not.toMatch(privateData);
  expect(!!result.isError, `${name}: ${JSON.stringify(result).slice(0, 180)}`).toBe(error);
  const [first, image] = result.content as { text: string; data?: string; mimeType?: string }[];
  return { data: JSON.parse(first!.text), image };
}
it('reads the browser reports and catalog with safety fields', async () => {
  expect((await client.listTools()).tools).toHaveLength(24);
  expect((await call('get_plant_research_brief', { name: 'Cotinus' })).data.brief).toContain(
    'addUserPlant',
  );
  expect(
    (await call('list_programs', { location: { county: 'Washtenaw' }, features: ['rain'] })).data
      .programs[0].id,
  ).toBe('mi-45');
  expect((await call('get_yard_photo_brief')).data.brief).toContain('crownDiameter');
  await call('get_checks', {}, true);
  expect((await call('list_gardens', { dir: '.' })).data.gardens).toEqual([path]);
  expect((await call('open_garden', { path })).data.opened).toBe(path);
  expect((await call('get_plan_summary')).data.summary).toContain('Beds:');
  expect((await call('get_checks')).data.issues).toBeInstanceOf(Array);
  expect((await call('get_totals')).data.totals.cost).toBeDefined();
  expect((await call('review_plan')).data.findings.length).toBeGreaterThan(0);
  expect((await call('get_design_review')).data.records[0].toxicity).toBeTruthy();
  expect((await call('list_plants', { text: 'bergamot' })).data.plants[0].cautions).toBeInstanceOf(
    Array,
  );
  expect((await call('get_allowed_commands')).data.limit).toBe(60);
  expect((await call('find_swaps', { itemId: 'drift-bergamot' })).data.candidates).toBeInstanceOf(
    Array,
  );
  expect((await call('suggest_rhythms', { bedId: 'front-bed' })).data.alternatives).toBeInstanceOf(
    Array,
  );
});
it('finishes a scratch plan with images and a separate proposal', async () => {
  await call('open_garden', { path });
  await call('start_plan_session', { goal: 'A resting spot', todo: ['Seat'] });
  await call('add_step', change);
  expect((await call('get_session_state')).data.completed).toEqual([change.note]);
  const { data, image } = await call('finish_session');
  expect(image?.mimeType).toBe('image/png');
  expect(data.after.image.imageNumber).toBe(2);
  expect(read(data.saved)).toContain('seat-test');
  expect(read(path)).toBe(source);
  expect(data.link).toContain('#/propose');
  expect(data.review.calendar).toHaveLength(12);
});
it('renders the identical PNG with or without private fields', async () => {
  await call('open_garden', { path });
  const a = await call('render_plan_png', { view: 'month', month: 7 });
  expect(a.image?.mimeType).toBe('image/png');
  expect(a.image?.data).toMatch(/^iVBOR/);
  writeFileSync(join(folder, path), JSON.stringify(demo));
  await call('open_garden', { path });
  expect(
    (await call('render_plan_png', { view: 'month', month: 7 })).image?.data === a.image?.data,
  ).toBe(true);
  await call('render_plan_png', { view: 'winter-ink' });
});
it('round trips links through the app and writes new, clean proposals only', async () => {
  await call('open_garden', { path });
  const link = (await call('make_proposal_link', change)).data.link;
  const decoded = await decodeLink(link);
  expect(decoded.payload).toMatchObject(change);
  expect(JSON.stringify(decoded)).not.toMatch(privateData);
  for (const name of ['apply_commands', 'make_proposal_link']) {
    for (const commands of [
      [{ type: 'setLot', polygon: demo.site.lot }],
      Array(61).fill(change.commands[0]),
      [{ type: 'removeItem', id: demo.site.hardscape[0]?.id }],
    ])
      await call(name, { ...change, commands }, true);
  }
  expect(readdirSync(folder)).toEqual([path]);
  const proposal = (await call('apply_commands', change)).data;
  expect(proposal.saved).toBe('yard.proposal-1.fstg.json');
  expect(proposal.diff.added.length).toBeGreaterThan(0);
  expect(read(proposal.saved)).not.toMatch(privateData);
  expect(read(proposal.saved)).toContain('seat-test');
  await call('open_garden', { path });
  expect((await call('apply_commands', change)).data.saved).toBe('yard.proposal-2.fstg.json');
  for (const args of [
    { path },
    { path, overwrite: true },
    { path, overwrite: true, confirmation: 'yes' },
    { path: '../bad.fstg.json' },
    { path: 'wrong.txt' },
  ])
    await call('save_as', args, true);
  expect(read(path)).toBe(source);
  await call('save_as', { path, overwrite: true, confirmation: `OVERWRITE ${path}` });
  expect(read(path)).not.toMatch(privateData);
  await call('save_as', { path: 'copy.fstg.json' });
  expect(read('copy.fstg.json')).toEqual(read(path));
});
it('rejects links, traversal and malformed gardens without exposing their contents', async () => {
  symlinkSync(join(folder, path), join(folder, 'alias.fstg.json'));
  writeFileSync(join(folder, 'bad.fstg.json'), 'secret-photo');
  await call('list_gardens', { dir: '..' }, true);
  for (const file of ['alias.fstg.json', 'bad.fstg.json', '../outside.fstg.json'])
    await call('open_garden', { path: file }, true);
});
it('talks to a real stdio server over the SDK', async () => {
  const remote = makeClient();
  const entry = process.env.FSTG_MCP_ENTRY;
  const args = entry ? [resolve(entry)] : ['--import', 'tsx', resolve('packages/mcp/src/index.ts')];
  await remote.connect(
    new StdioClientTransport({ command: process.execPath, args: [...args, folder] }),
  );
  try {
    const opened = await call('open_garden', { path }, false, remote);
    const checks = await call('get_checks', {}, false, remote);
    const png = await call('render_plan_png', { view: 'whole' }, false, remote);
    expect(png.image?.data).toMatch(/^iVBOR/);
    if (process.env.FSTG_SMOKE_PNG) {
      writeFileSync(process.env.FSTG_SMOKE_PNG, Buffer.from(png.image!.data!, 'base64'));
      console.log({ opened: opened.data, issues: checks.data.issues.length, png: png.data.image });
    }
  } finally {
    await remote.close();
  }
}, 20000);

import reply from '../../../apps/web/test/research-reply.txt?raw';
it('accepts the fresh smoketree proposal', async () => {
  const fresh = JSON.parse(reply);
  await call('open_garden', { path });
  expect((await call('make_proposal_link', fresh)).data.link).toContain('#/propose');
  await call('apply_commands', fresh);
  expect(read(path)).toBe(source);
});
