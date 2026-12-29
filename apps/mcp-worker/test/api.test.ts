import { test, expect } from 'vitest';
import worker from '../src/index';
const plan = 'plan?w=12&d=8&unit=ft&sun=full&soil=loam&water=medium&budget=150&goal=pollinators';
function get(path: string, success = true, method = 'GET') {
  return worker.fetch(new Request(new URL(path, 'https://worker.example/api/'), { method }), {
    LIMIT: { limit: async () => ({ success }) },
  });
}
test('GET plan round trip without cookies', async () => {
  const response = await get(plan);
  expect(response.headers.get('cache-control')).toBe('no-store');
  const data = await response.json();
  expect(data.shopping.length).toBeGreaterThan(2);
  expect(data.cost.high).toBeLessThanOrEqual(150);
  expect(await (await get(data.picture)).text()).toMatch(/^<svg/);
  const arg = 'plan=' + encodeURIComponent(data.link);
  expect(await (await get('review?' + arg)).json()).toHaveProperty('findings');
  expect(await (await get('style?style=prairie-garden&' + arg)).text()).toMatch(
    /preview|larger empty bed/,
  );
  expect(await (await get('plants?q=aster')).text()).toContain('aster');
});
test('only bounded, public, rate limited GETs', async () => {
  expect((await get(plan, false)).status).toBe(429);
  expect((await get(plan, true, 'POST')).status).toBe(405);
  for (const path of [
    plan + '&address=private',
    plan + '&w=2',
    'review?d=bad',
    'plants?q=123%20Main',
  ])
    expect((await get(path)).status).toBe(400);
});
