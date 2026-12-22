import { it, expect } from 'vitest';
import { species } from '@fstg/region-us-mi-se';
import foliage from '../../../regions/us-mi-se/render/foliage.json';
import { monthLook } from '../src/look';
import { carpetColour } from '../src/procedural';
const by = (id: string) => species.find((s) => s.id === id)!;
it('keeps July orange and separates prairie stems from documented January heads', () => {
  expect(monthLook(by('butterfly-milkweed'), 7).flower).toBe('#ef8a2c');
  for (const id of [
    'wild-bergamot',
    'orange-coneflower',
    'culvers-root',
    'golden-alexanders',
    'new-england-aster',
    'showy-goldenrod',
    'rattlesnake-master',
  ])
    expect(monthLook(by(id), 1).heads).toBe(false);
  expect(monthLook(by('prairie-dropseed'), 1).heads).toBe(true);
  expect(monthLook(by('little-bluestem'), 1).heads).toBe(true);
  expect(monthLook(by('pennsylvania-sedge'), 1).heads).toBe(false);
  const iris = by('blue-flag-iris');
  expect(monthLook(iris, 7).flower).toBe(iris.bloom.months.includes(7) ? iris.bloom.colour : null);
  expect(monthLook({ ...iris, bloom: { ...iris.bloom, months: [5, 6] } }, 7).flower).toBeNull();
});
it('separates early flowers from leaf-out', () => {
  expect(monthLook(by('golden-alexanders'), 5).leaf).toBe(foliage['golden-alexanders'].july);
  expect(monthLook(by('red-maple'), 3)).toMatchObject({ leaf: null, flower: '#b8322a' });
});
it('validates the foliage schema and regional keys', () => {
  for (const [id, row] of Object.entries(foliage)) {
    expect(by(id)).toBeDefined();
    expect(
      Object.keys(row).every((k) =>
        ['july', 'holdBloom', 'greenMonths', 'source', 'estimate'].includes(k),
      ),
    ).toBe(true);
    expect(row.july).toMatch(/^#[0-9a-f]{6}$/i);
    if ('holdBloom' in row) expect(row.holdBloom).toMatch(/^#[0-9a-f]{6}$/i);
    expect(
      ('estimate' in row && row.estimate === true) ||
        ('source' in row && new URL(row.source).protocol === 'https:'),
    ).toBe(true);
  }
});
const cards =
  `golden-alexanders prairie-dropseed orange-coneflower virginia-mountain-mint new-england-aster wild-bergamot culvers-root nodding-onion fox-sedge rattlesnake-master prairie-alumroot showy-goldenrod foxglove-beardtongue smooth-aster wild-columbine heart-leaved-aster wild-geranium pennsylvania-sedge zigzag-goldenrod swamp-milkweed butterfly-milkweed little-bluestem christmas-fern red-maple pagoda-dogwood ninebark`.split(
    ' ',
  );
it.each(cards)('%s separates foliage, flowers and heads for all twelve months', (id) => {
  const s = by(id);
  for (let m = 1; m <= 12; m++) {
    const state = monthLook(s, m);
    expect(state.inBloom).toBe(s.bloom.months.includes(m));
    if (!state.inBloom) expect(state.flower).toBeNull();
    if (state.heads) {
      expect([12, 1, 2]).toContain(m);
      expect(s.appearance.winterInterest).toBe('standing stems and seed heads');
    }
    if (id === 'butterfly-milkweed')
      expect(state.flower).toBe(m >= 6 && m <= 8 ? s.bloom.colour : null);
    if (id.endsWith('-aster') && m < 9) expect(state.flower).toBeNull();
    if (m === 7) expect(state.leaf).not.toBeNull();
  }
});
it('July blades are not straw or inflorescences', () => {
  for (const id of ['prairie-dropseed', 'little-bluestem'] as const) {
    const s = by(id);
    expect(carpetColour(s, 'summer')).toBe(foliage[id].july);
    expect(monthLook(s, 7)).toMatchObject({ heads: false, inBloom: false, flower: null });
    expect(monthLook(s, 8)).toMatchObject({ leaf: foliage[id].july, flower: s.bloom.colour });
    expect(monthLook(s, 9).tint).not.toBe(s.appearance.winterColour);
  }
  expect(monthLook(by('prairie-dropseed'), 4)).toMatchObject({
    heads: false,
    leaf: null,
    flower: null,
  });
});
