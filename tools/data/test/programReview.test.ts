import { expect, test } from 'vitest';
import { reviewSource } from '../src/programReview';
test('source review preserves prior hashes across redirects and detects changes offline', async () => {
  const url = 'https://example.org/';
  const page = async () => new Response('A');
  const first = await reviewSource(url, undefined, page);
  expect(first.hash).toHaveLength(64);
  expect((await reviewSource(url, first.hash, page)).review).toBe('Unchanged');
  expect((await reviewSource(url, first.hash, async () => new Response('B'))).review).toBe(
    'Changed',
  );
  expect(await reviewSource(url, first.hash, async () => Response.redirect(url))).toMatchObject({
    previous: first.hash,
    status: 302,
  });
});
