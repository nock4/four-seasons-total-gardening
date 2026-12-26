import type { Cultivated } from '@fstg/schemas';
import type { GardenForm } from '@fstg/render3d';

/** Render estimates only. Specific months take precedence over broad seasons. */
export function gardenBloom(c: Cultivated, month: number) {
  if (c.bloom.months.length) return c.bloom.months.includes(month);
  return month === 4 || month === 5
    ? c.bloomSeason.includes('Spring')
    : month >= 6 && month <= 8 && c.bloomSeason.includes('Summer');
}

export function bulbVisible(c: Cultivated, month: number) {
  if (c.archetype !== 'bulb-spike') return true;
  const months = c.bloom.months;
  if (months.length)
    return (
      month >= Math.min(...months) - 1 &&
      month <= Math.max(...months) + 1 &&
      (month >= 3 || months.includes(month))
    );
  if (c.bloomSeason.includes('Summer'))
    return month >= (c.bloomSeason.includes('Spring') ? 3 : 5) && month <= 9;
  if (c.bloomSeason.includes('Spring')) return month >= 3 && month <= 6;
  return month >= 4 && month <= 10;
}

/** Drawing recipes, not traits. A trained specimen keeps its item id on save. */
export function gardenForm(c: Cultivated, item = ''): GardenForm | undefined {
  if (item.includes('-clip-')) return 'hedge';
  switch (c.id) {
    case 'solanum-lycopersicum':
      return 'tomato';
    case 'zea-mays':
      return 'corn';
    case 'lavandula-angustifolia':
      return 'lavender';
    case 'buxus-green-velvet':
      return 'ball';
    case 'buxus-green-mountain':
      return 'cone';
  }
  switch (c.archetype) {
    case 'clipped-box':
      return 'hedge';
    case 'row-crop':
    case 'herb-tuft':
      return 'herb';
    case 'rosette-leafy':
      return c.id.includes('cabbage') ? 'cabbage' : 'lettuce';
    case 'bulb-spike':
      return 'bulb';
    case 'trailing':
      return 'runner';
    case 'vining-trellised':
      return c.annual ? 'trellis' : 'arbour';
    case 'orchard':
      return item.endsWith('-espalier') ? 'espalier' : 'orchard';
  }
}
