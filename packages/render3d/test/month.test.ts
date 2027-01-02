import { it, expect } from 'vitest';
import { species } from '@fstg/region-us-mi-se';
import foliage from '../../../regions/us-mi-se/render/foliage.json';
import { monthLook } from '../src/look';
import { carpetColour } from '../src/procedural';
const by = (id: string) => species.find((s) => s.id === id)!;
const { plants, colours } = foliage;
const palette: Record<string, string> = colours;
it('distinguishes woodland summer greens from October boneset bronze', () => {
  expect(monthLook(by('big-leaved-aster'), 7).leaf).toBe(colours['dark green']);
  expect(monthLook(by('boneset'), 9).leaf).toBe(colours.green);
  expect(monthLook(by('boneset'), 10).leaf).toBe(colours['muted bronze']);
  expect(monthLook(by('boneset'), 11).leaf).toBeNull();
});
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
  expect(monthLook(by('golden-alexanders'), 5).leaf).toBe(colours['fresh green']);
  expect(monthLook(by('red-maple'), 3)).toMatchObject({ leaf: null, flower: '#b8322a' });
  expect(monthLook(by('red-maple'), 5).leaf).toBe(colours['dark green']);
  expect(monthLook(by('red-maple'), 9).leaf).toBe(colours['dark green']);
  expect(monthLook(by('red-maple'), 10).leaf).toBe(colours.red);
  expect(monthLook(by('red-maple'), 11).bare).toBe(true);
  expect(monthLook(by('little-bluestem'), 11).tint).toBe(colours['reddish bronze']);
  const grass = by('prairie-dropseed');
  expect(grass.soil.textures).toContain('clay');
  expect(monthLook(grass, 6).tint).toBe(grass.render.summerColour);
  for (const m of [10, 11]) expect(monthLook(grass, m).tint).toBe(colours['deep orange']);
  for (const m of [12, 1, 2, 3])
    expect(monthLook(grass, m).tint).toBe(grass.appearance.winterColour);
  expect(monthLook(by('little-bluestem'), 3)).toMatchObject({
    litter: false,
    standing: true,
    heads: true,
    tint: colours.tan,
  });
  expect(monthLook(by('orange-coneflower'), 3)).toMatchObject({ standing: true, heads: false });
  expect(monthLook(by('sweet-black-eyed-susan'), 3).standing).toBe(false);
  expect(
    monthLook(
      {
        ...by('prairie-dropseed'),
        seasons: [
          { name: 'January', month: 1, look: 'dormant-standing' },
          { name: 'March', month: 3, look: 'collapsed' },
        ],
      },
      3,
    ),
  ).toMatchObject({ standing: false, heads: false });
  expect(monthLook(by('trout-lily'), 7).litter).toBe(true);
  expect(monthLook({ ...by('red-maple'), id: 'unlisted' }, 9).tint).toBe('#88877c');
});
it('validates the foliage schema and regional keys', () => {
  for (const hex of Object.values(colours)) expect(hex).toMatch(/^#[0-9a-f]{6}$/i);
  for (const [id, row] of Object.entries(plants)) {
    expect(by(id)).toBeDefined();
    expect(
      Object.keys(row).every((k) =>
        [
          'sources',
          'estimate',
          'habit',
          'green',
          'greenMonths',
          'fall',
          'dormant',
          'basis',
        ].includes(k),
      ),
    ).toBe(true);
    expect(row.sources.length).toBeGreaterThan(0);
    for (const url of row.sources) expect(new URL(url).protocol).toBe('https:');
    expect(row.estimate).toBe(true);
    expect(['seasonal', 'semi-evergreen', 'evergreen']).toContain(row.habit);
    expect(row.dormant === null).toBe(row.habit === 'evergreen');
    for (const name of [row.green, ...Object.values(row.fall)])
      expect(Object.keys(colours)).toContain(name);
    const start = row.greenMonths[0]!;
    expect(start).toBeGreaterThanOrEqual(1);
    if (row.habit === 'evergreen') expect(start).toBe(1);
    const end = row.dormant ?? 13;
    expect(end).toBeLessThanOrEqual(13);
    expect(
      [...row.greenMonths, ...Object.keys(row.fall).map(Number)].sort((a, b) => a - b),
    ).toEqual(Array.from({ length: end - start }, (_, i) => start + i));
  }
});
// The whole pack includes all seven starter plans, demo (including existing trees) and showcase.
it.each(species)('$id has a resolved leaf or dormant state every month', (s) => {
  const row = plants[s.id as keyof typeof plants];
  expect(row).toBeDefined();
  const fall: Record<number, string> = row.fall;
  for (let month = 1; month <= 12; month++) {
    const state = monthLook(s, month);
    expect(['#88877c', '#a08b71']).not.toContain(state.tint);
    expect(state.flower).toBe(s.bloom.months.includes(month) ? s.bloom.colour : null);
    const name = fall[month];
    if (name) expect(state.leaf).toBe(palette[name]);
    else if (row.greenMonths.includes(month)) expect(state.leaf).toBeTruthy();
    else expect(state.leaf).toBeNull();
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
      expect([12, 1, 2, 3]).toContain(m);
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
    const july = palette[plants[id].green];
    expect(carpetColour(s, 'summer')).toBe(july);
    expect(monthLook(s, 7)).toMatchObject({ heads: false, inBloom: false, flower: null });
    expect(monthLook(s, 8)).toMatchObject({ leaf: july, flower: s.bloom.colour });
    expect(monthLook(s, 9).tint).not.toBe(s.appearance.winterColour);
  }
  expect(monthLook(by('prairie-dropseed'), 4)).toMatchObject({
    heads: false,
    leaf: null,
    flower: null,
  });
});
