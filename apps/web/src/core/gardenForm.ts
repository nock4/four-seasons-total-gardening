import type { Cultivated } from '@fstg/schemas';
import type { GardenForm } from '@fstg/render3d';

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
