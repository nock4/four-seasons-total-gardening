import { readFileSync } from 'node:fs';
const css = readFileSync(new URL('../src/app/app.css', import.meta.url), 'utf8');
import { expect, it } from 'vitest';
import { PLAN_PALETTE } from '../src/core/key';

function luminance(hex: string) {
  return [0.2126, 0.7152, 0.0722].reduce((total, weight, i) => {
    const v = parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16) / 255;
    return total + weight * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  }, 0);
}
it('keeps a visible edge on every plan fill and legible plant numbers', () => {
  const token = (name: string) => css.match(new RegExp(`--${name}: (#[a-f0-9]{6})`))![1]!;
  const ratio = (a: string, b: string) => {
    const x = luminance(a) + 0.05,
      y = luminance(b) + 0.05;
    return Math.max(x / y, y / x);
  };
  const ink = token('ink'),
    field = token('field');
  expect(ratio(ink, field)).toBeGreaterThanOrEqual(4.5);
  for (const fill of [...PLAN_PALETTE, token('sage'), token('accent'), token('poor')]) {
    expect(Math.max(ratio(ink, fill), ratio(field, fill)), fill).toBeGreaterThanOrEqual(3);
  }
});
