import { it, expect } from 'vitest';
import { species } from '@fstg/region-us-mi-se';
import { rankSwaps, safety } from '../src/core/swaps';
const base = species.find((s) => s.id === 'wild-bergamot')!;
const match = { ...base, id: 'new', toxic: { ...base.toxic, toxic: null }, cautions: [] };
it('prioritises shared silhouette, height band and bloom in order', () => {
  const other = { ...match, id: 'other', form: species.find((s) => s.id === 'culvers-root')!.form };
  const tall = { ...match, id: 'tall', size: { ...match.size, height: match.size.height * 2 } };
  const late = { ...match, id: 'late', bloom: { ...match.bloom, months: [12] } };
  expect(rankSwaps(base, [other, tall, late, match], [{}]).map((x) => x.id)).toEqual([
    'new',
    'late',
    'tall',
    'other',
  ]);
});
it('excludes site conflicts and flagged toxicity; preserves cautions and unknowns', () => {
  const toxic = { ...match, toxic: { ...match.toxic, toxic: true, note: 'All parts' } };
  expect(safety(toxic)).toContain('All parts');
  expect(rankSwaps(base, [toxic], [{}])).toEqual([]);
  for (const spot of [{ sunHours: 0 }, { texture: 'sand' as const }, { moisture: 'wet' as const }])
    expect(
      rankSwaps(
        base,
        [
          {
            ...match,
            soil: { ...match.soil, textures: ['loam'] },
            water: { ...match.water, levels: ['medium'] },
            light: { ...match.light, minSunHours: 5 },
          },
        ],
        [{}, spot],
      ),
    ).toEqual([]);
  expect(
    rankSwaps(
      base,
      [{ ...match, cautions: [{ kind: 'spread', text: 'Spreads rapidly', src: 'estimate' }] }],
      [{}],
    )[0]?.safety,
  ).toMatch(/not checked.*Spreads rapidly/);
});
