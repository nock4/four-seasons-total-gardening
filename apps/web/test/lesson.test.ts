import { it, expect, vi, afterEach } from 'vitest';
import { advance, resume, skip, showTip, remember } from '../src/core/lesson';
afterEach(() => {
  vi.unstubAllGlobals();
});
function device() {
  const map = new Map();
  vi.stubGlobal('localStorage', { setItem: map.set.bind(map), getItem: map.get.bind(map) });
}
it('only advances on the expected action and resumes after skipping', () => {
  device();
  expect(advance(0, 'checks')).toBe(0);
  skip(advance(0, 'plant'));
  expect(resume()).toBe(1);
  skip(99);
  expect(resume()).toBe(0);
});
it('remembers individual tips and the global preference', () => {
  device();
  expect(showTip('winter')).toBe(true);
  remember('winter', '1');
  expect(showTip('winter')).toBe(false);
  expect(showTip('prep')).toBe(true);
  remember('tipsOff', '1');
  expect(showTip('prep')).toBe(false);
});
