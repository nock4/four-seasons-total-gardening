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

/** Estimated illustration colours, not catalogue traits or flowering dates. */
const accents: Record<
  string,
  { foliage: number; flower?: number; habit?: 'umbel' | 'silver' | 'mat' | 'basil' | 'mound' }
> = {
  'salvia-officinalis': { foliage: 0xacc4b8, flower: 0x9162c6, habit: 'silver' },
  'anethum-graveolens': { foliage: 0x86ac56, flower: 0xffd23b, habit: 'umbel' },
  'ocimum-basilicum': { foliage: 0x70b537, habit: 'basil' },
  'coriandrum-sativum': { foliage: 0x519454, flower: 0xfff9e7 },
  'origanum-vulgare': { foliage: 0x769461, flower: 0xd68cae },
  'matricaria-chamomilla': { foliage: 0x8faa41, flower: 0xfffcef },
  'petroselinum-crispum': { foliage: 0x317549 },
  'thymus-vulgaris': { foliage: 0x557f72, flower: 0xc682de, habit: 'mat' },
  'lavandula-angustifolia': { foliage: 0x92ac95, flower: 0x895aba },
  'salvia-nemorosa': { foliage: 0x708652, flower: 0x8454b3 },
  'dianthus-gratianopolitanus': { foliage: 0x719e95, flower: 0xda5888, habit: 'mound' },
  'paeonia-lactiflora-sarah-bernhardt': { foliage: 0x49874a, flower: 0xf3a8bc, habit: 'mound' },
  'delphinium-elatum': { foliage: 0x6a8958, flower: 0x597ccf },
};
export function gardenAccent(c: Cultivated, month: number) {
  const ink = accents[c.id];
  if (!ink) return undefined;
  return { ...ink, flower: !month || gardenBloom(c, month) ? ink.flower : undefined };
}

/** Drawing recipes, not traits. A trained specimen keeps its item id on save. */
export function gardenForm(c: Cultivated, item = ''): GardenForm | undefined {
  if (item.includes('-clip-')) return 'hedge';
  switch (c.id) {
    case 'salvia-nemorosa':
    case 'delphinium-elatum':
    case 'dianthus-gratianopolitanus':
    case 'paeonia-lactiflora-sarah-bernhardt':
      return 'herb';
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
