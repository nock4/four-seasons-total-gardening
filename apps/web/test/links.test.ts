import { it, expect } from 'vitest';
import { deflateRawSync } from 'node:zlib';
import { encodeLink, decodeLink } from '../src/core/links';
const p = {
  revision: 'r1',
  note: 'Flowers 🌱 <script>alert(1)</script>',
  commands: [{ type: 'removeItem', id: 'old' }],
};
const raw = (obj: unknown) =>
  '#/propose?v=1&d=' + deflateRawSync(JSON.stringify(obj)).toString('base64url');
it('round trips raw DEFLATE with no query or padding', async () => {
  const url = await encodeLink(p);
  expect(new URL(url).search).toBe('');
  expect(url).toMatch(/#\/propose\?v=1&d=[\w-]+$/);
  expect((await decodeLink(url)).payload).toEqual(p);
});
it('bounds URL and decompressed bytes independently', async () => {
  await expect(decodeLink(raw({ ...p, note: 'a'.repeat(90000) }))).rejects.toThrow(/too long/);
  await expect(decodeLink('a'.repeat(8193))).rejects.toThrow(/too long/);
  await expect(encodeLink({ ...p, note: 'a'.repeat(70000) })).rejects.toThrow(/too long/);
});
it('rejects prototype keys, huge arrays, site details and invalid versions', async () => {
  for (const value of [
    { ...p, site: {} },
    { ...p, commands: Array(61).fill({}) },
    { ...p, commands: [{ points: Array(2000).fill(0) }] },
    ...['__proto__', 'prototype', 'constructor'].map((key) => ({ ...p, commands: [{ [key]: 1 }] })),
  ])
    await expect(decodeLink(raw(value))).rejects.toThrow();
  await expect(decodeLink(raw(p).replace('v=1', 'v=2'))).rejects.toThrow();
  await expect(
    decodeLink(raw({ ...p, revision: undefined }).replace('propose', 'plan')),
  ).rejects.toThrow();
});
