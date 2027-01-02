import type { Species, WildlifeEvidence } from '@fstg/schemas';

// Selected facts for genera in this pack from NWF's published regional PDF,
// not ZIP results from Native Plant Finder. Tallamy (hosts), Fowler (bees).
const reviewed = { checked: '2026-12-28', reviewer: 'vivi-auto' } as const;
const regional = {
  ...reviewed,
  source: 'National Wildlife Federation · Keystone Native Plants',
  ecoregion: 'Eastern Temperate Forests (8)',
  url: 'https://nwf.org/-/media/Documents/PDFs/Garden-for-Wildlife/Keystone-Plants/NWF-GFW-keystone-plant-list-ecoregion-8-eastern-temperate-forests.pdf',
};
const counts = new Map(
  Object.entries({
    Acer: 238,
    Amelanchier: 92,
    Betula: 284,
    Cornus: 98,
    Coreopsis: 7,
    Corylus: 108,
    Larix: 110,
    Prunus: 340,
    Quercus: 436,
    Rosa: 102,
    Rubus: 127,
    Rudbeckia: 20,
    Solidago: 104,
    Symphyotrichum: 100,
    Vaccinium: 217,
  }),
);
const bees = new Set([
  'Solidago',
  'Symphyotrichum',
  'Rudbeckia',
  'Coreopsis',
  'Vaccinium',
  'Cornus',
]);
// Exact names only. Do not turn genus counts or legacy estimates into species records.
const hosts = new Set([
  'Asclepias tuberosa',
  'Asclepias syriaca',
  'Asclepias incarnata',
  'Carex pensylvanica',
  'Rudbeckia hirta',
]);
const susan: WildlifeEvidence['birdFood'] = {
  ...reviewed,
  source: 'University of Missouri · Rudbeckia',
  url: 'https://ipm.missouri.edu/meg/2008/3/Rudbeckia',
  food: 'seed',
  seasons: ['fall', 'winter'],
};
const birds = new Map<string, WildlifeEvidence['birdFood']>([
  ['Rudbeckia hirta', susan],
  ['Rudbeckia fulgida', susan],
  [
    'Ilex verticillata',
    {
      ...reviewed,
      source: 'University of Maine Extension · Winterberry',
      url: 'https://extension.umaine.edu/publications/2571e',
      food: 'fruit',
      seasons: ['winter'],
    },
  ],
  [
    'Parthenocissus quinquefolia',
    {
      ...reviewed,
      source: 'Wisconsin Extension · Virginia creeper',
      url: 'https://hort.extension.wisc.edu/articles/virginia-creeper-parthenocissus-quinquefolia/',
      food: 'fruit',
      seasons: ['winter'],
    },
  ],
]);
export function withWildlife(s: Species): Species {
  if (!s.nativity.regionNative) return s;
  if (s.commonName === 'Blackeyed Susan')
    s = { ...s, commonName: 'Black-eyed Susan', synonyms: [...s.synonyms, s.commonName] };
  const name = s.scientificName;
  const genus = name.split(' ')[0]!;
  const count = counts.get(genus);
  const birdFood = birds.get(name);
  const evidence: WildlifeEvidence = {};
  if (count)
    evidence.keystone = {
      ...regional,
      checked: genus === 'Quercus' ? '2027-01-02' : regional.checked,
      genus,
      lepidoptera: { count, scope: 'genus count' },
      ...(bees.has(genus) ? { specialistBees: true } : {}),
    };
  if (hosts.has(name))
    evidence.caterpillarHost = {
      ...reviewed,
      source: `NC State Extension · ${name}`,
      url: `https://plants.ces.ncsu.edu/plants/${name.toLowerCase().replace(' ', '-')}/`,
    };
  if (birdFood) evidence.birdFood = birdFood;
  return Object.keys(evidence).length ? { ...s, wildlifeEvidence: evidence } : s;
}
