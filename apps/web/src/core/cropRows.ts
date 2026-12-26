import { bbox, type EngineContext } from '@fstg/engine';
import type { Bed, Command, Vec2 } from '@fstg/schemas';

const vegetables = [
  'solanum-lycopersicum',
  'brassica-oleracea-cabbage-group',
  'capsicum-annuum',
  'brassica-oleracea-kale-group',
  'solanum-melongena',
  'solanum-tuberosum',
  'asparagus-officinalis',
  'rheum-rhabarbarum',
];
const herbs = [
  'salvia-officinalis',
  'anethum-graveolens',
  'ocimum-basilicum',
  'lavandula-angustifolia',
  'origanum-vulgare',
  'matricaria-chamomilla',
  'petroselinum-crispum',
  'thymus-vulgaris',
];
const flowers = ['salvia-nemorosa', 'dianthus-gratianopolitanus'];
const cutting = ['paeonia-lactiflora-sarah-bernhardt', ...flowers, 'delphinium-elatum'];
export const rowStyles = new Set(['kitchen-garden', 'potager', 'herb-garden', 'cutting-garden']);

// Work in metres, not proportions of the lot. Leave room to reach both sides.
export function rowPanels(id: string, w: number, d: number): Vec2[][] {
  const herb = id === 'herb-garden',
    potager = id === 'potager',
    cut = id === 'cutting-garden';
  const lanes = herb ? 2 : 1;
  const length = Math.min(herb ? 2 : cut ? 5 : 4, (w / 2 - 1 - (lanes - 1) * 0.8) / lanes);
  const pitch = potager ? 2.25 : 1.98;
  const n = Math.min(herb || cut ? 4 : 5, Math.floor(d / pitch));
  const out: Vec2[][] = [];
  if (length < 1.7) return out;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < lanes; j++)
      for (const side of [-1, 1]) {
        const y = d / 2 + (i - (n - 1) / 2) * pitch;
        const x = w / 2 + side * (0.85 + j * (length + 0.8) + length / 2);
        const vertical = potager && i % 2 === 1;
        const dx = vertical ? 0.6 : length / 2,
          dy = vertical ? length / 2 : 0.6;
        // Turn the middle pair into short crosswise blocks without crossing the aisle.
        const half = vertical ? Math.min(dy, pitch - 1.2) : dy;
        const count = vertical ? Math.floor((length + 0.65) / 1.85) : 1;
        for (let k = 0; k < count; k++) {
          const a = x + (k - (count - 1) / 2) * 1.85;
          out.push([
            [(a - dx) / w, (y - half) / d],
            [(a + dx) / w, (y - half) / d],
            [(a + dx) / w, (y + half) / d],
            [(a - dx) / w, (y + half) / d],
          ]);
        }
      }
  return out;
}

// Keep each straight run as explicit points so planning, counts and picking agree.
export function plantRows(
  ctx: EngineContext,
  id: string,
  bed: Bed,
  i: number,
  native = false,
): Command[] {
  const list = id === 'cutting-garden' ? cutting : id === 'herb-garden' ? herbs : vegetables;
  const main = native ? (i % 2 ? 'wild-strawberry' : 'black-raspberry') : list[i % list.length]!;
  const perennial = main === 'asparagus-officinalis' || main === 'rheum-rhabarbarum';
  const edge =
    native || perennial || list === cutting
      ? undefined
      : id === 'potager'
        ? i % 3 === 2
          ? 'ocimum-basilicum'
          : flowers[i % 2]
        : list === herbs
          ? undefined
          : i % 2
            ? 'petroselinum-crispum'
            : 'ocimum-basilicum';
  const [x, y, r, b] = bbox(bed.polygon);
  const vertical = b - y > r - x;
  const length = Math.max(r - x, b - y),
    width = Math.min(r - x, b - y);
  const commands: Command[] = [];
  let remaining = width;
  for (const speciesId of [edge, main]) {
    if (!speciesId) continue;
    const t = native ? ctx.species[speciesId] : ctx.cultivated?.[speciesId];
    if (!t) return [];
    const pitch = t.spacing;
    const rows = speciesId === edge ? 1 : Math.floor(remaining / pitch);
    const n = Math.floor(length / pitch);
    for (let j = 0; j < rows; j++) {
      const across =
        speciesId === edge ? width - pitch / 2 : remaining / 2 + (j - (rows - 1) / 2) * pitch;
      const points = Array.from({ length: n }, (_, k): Vec2 => {
        const along = length / 2 + (k - (n - 1) / 2) * pitch;
        return vertical ? [x + across, y + along] : [x + along, y + across];
      });
      // The mobile renderer samples eight plants per scatter group.
      for (let k = 0; k < n; k += 8)
        commands.push({
          type: 'scatter',
          speciesId,
          id: `${bed.id}-row-${commands.length}`,
          points: points.slice(k, k + 8),
        });
    }
    if (speciesId === edge) remaining -= pitch;
  }
  return commands;
}
