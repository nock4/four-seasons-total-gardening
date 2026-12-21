import { expect, test, vi } from 'vitest';
import { COUNTY, STATE } from '../src/core/geo/imagery';
import { keepAerial, sessionView } from '../src/core/geo/session';
import { saveBackdropImage } from '../src/core/storage';

vi.mock('../src/core/storage', () => ({ saveBackdropImage: vi.fn() }));

test('view-only imagery bypasses persistent storage; county photos still save', async () => {
  const picture = { key: 'state', projectId: 'test', blob: new Blob(['test']), credit: STATE };
  await keepAerial(picture);
  expect(saveBackdropImage).not.toHaveBeenCalled();
  expect(sessionView('state')?.url).toMatch(/^blob:/);
  const local = { ...picture, key: 'local', credit: COUNTY };
  await keepAerial(local);
  expect(saveBackdropImage).toHaveBeenCalledWith(local);
  expect(sessionView('local')).toBeUndefined();
});
