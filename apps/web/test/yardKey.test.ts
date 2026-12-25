import { expect, it, vi } from 'vitest';
import { askWithKey, BYO_DEFAULT } from '../src/core/ai';
it('sends images only to supported vision settings', async () => {
  const send = vi.fn(async () => Response.json({ choices: [{ message: { content: 'reply' } }] }));
  const settings = { ...BYO_DEFAULT, key: 'test' };
  const images = ['data:image/jpeg;base64,AA=='];
  await expect(
    askWithKey({ ...settings, baseUrl: 'https://example.test' }, 'brief', send, images),
  ).rejects.toThrow();
  expect(send).not.toHaveBeenCalled();
  expect(await askWithKey(settings, 'brief', send, images)).toBe('reply');
  expect(JSON.stringify(send.mock.calls)).toContain('image_url');
});
