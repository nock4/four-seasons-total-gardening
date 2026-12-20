import { area, shapeOf, pointOnSurface } from '@fstg/engine';
import { M_PER_FT, type Project } from '@fstg/schemas';
import { spotConditions, lightLevelOf, LIGHT_LABEL } from './plants';

export const prepSources = {
  'Dane County':
    'https://lwrd.danecounty.gov/documents/pdfs/Native-Gardening/Site-Preparation-Methods-Handout.pdf',
  'UVM Extension': 'https://uvm.edu/extension/news/sheet-mulching-lawn-garden-conversion',
  Xerces:
    'https://xerces.org/sites/default/files/2018-05/18-002_01_XercesSoc_Organic-Site-Prep-Methods-Overview_web4pg.pdf',
  'MSU Ask Extension': 'https://ask.extension.org/kb/faq.php?id=890206',
};
export const ground = ['Lawn', 'Bare soil', 'Existing garden', 'Weedy patch'];
export const methods = {
  sheet: [
    'Sheet mulch',
    'Fall or summer',
    'Works in shade. Deep-rooted weeds can come back.',
    'Mow low. Overlap cardboard by 8–10 in, wet it, then add optional compost on top of the cardboard. Cover with 3–4 in of mulch. Pull mulch back to plant into soil.',
  ],
  solar: [
    'Solarize',
    'Summer',
    'Heat can clear weeds without digging. Cool summers make this unreliable.',
    'Cover with clear plastic for six hot weeks. Remove it and check for regrowth.',
  ],
  sod: [
    'Cut sod',
    'Spring or early fall',
    'Fast, but you have to move the sod and may expose weed seeds.',
    'Lift strips with a spade or sod cutter. Check for roots and new weeds before planting.',
  ],
  winter: [
    'Smother over winter',
    'Fall',
    'Saves digging, but ties up the bed until spring.',
    'Mow low and block the light with an opaque cover. Secure the edges. Uncover in spring and check for live grass.',
  ],
  hand: [
    'Clear by hand',
    'Spring or fall',
    'Good for open soil or working around plants. Large patches take time.',
    'Mark plants to keep. Pull weeds with their roots and check again before planting.',
  ],
  herb: [
    'Herbicide (your choice)',
    'Active growth',
    'Avoids lifting sod. Timing and planting restrictions vary.',
    'Review MSU Ask Extension first. Follow the label for precautions and when you can plant. The date here is for research only.',
  ],
} as const;
export type Method = keyof typeof methods;
export const defaults = {
  ground: '',
  method: '' as Method | '',
  depth: 3,
  compost: 0,
  overlap: 50,
  cardPrice: 0,
  mulchPrice: 40,
  compostPrice: 45,
};
export type Settings = typeof defaults;
export const prepKey = (p: Project, id: string) => `fstg.prep.${p.id}.${id}`;
export const dateKey = (p: Project) => `fstg.record.${p.id}.date`;
export function plantingDate(p: Project) {
  return globalThis.localStorage?.getItem(dateKey(p)) || '';
}
function settings(p: Project, id: string): Settings {
  try {
    const v = JSON.parse(
      globalThis.localStorage?.getItem(prepKey(p, id)) || 'null',
    ) as Settings | null;
    if (
      v &&
      ground.includes(v.ground) &&
      (!v.method || Object.hasOwn(methods, v.method)) &&
      [0, 2, 3, 4].includes(v.depth) &&
      [0, 1, 2].includes(v.compost) &&
      [v.cardPrice, v.mulchPrice, v.compostPrice, v.overlap].every(
        (n) => Number.isFinite(n) && n >= 0,
      )
    )
      return v;
  } catch {
    /* Ignore damaged device preferences. */
  }
  return defaults;
}
export function quantities(ft: number, s: Settings) {
  const volume = (depth: number) => ({
    yards: (ft * depth) / 324,
    bags: Math.ceil((ft * depth) / 24),
  });
  const cardboard = s.method === 'sheet' ? Math.ceil(ft * (1 + s.overlap / 100)) : 0;
  const mulch = volume(s.depth),
    compost = volume(s.compost);
  return {
    cardboard,
    mulch,
    compost,
    cost: cardboard * s.cardPrice + mulch.yards * s.mulchPrice + compost.yards * s.compostPrice,
  };
}
// Michigan planning allowances, not forecasts or pesticide application dates.
export function timeline(method: Method, date: string, hours?: number) {
  const warning =
    method === 'solar' && (hours === undefined || hours < 6)
      ? 'Poor fit for shade. ' +
        (hours === undefined
          ? 'Check that this bed gets full sun.'
          : `This spot gets about ${hours} hours of sun.`)
      : '';
  if (!date) return { start: '', warning };
  const d = new Date(date + 'T00:00:00Z');
  const year = d.getUTCFullYear(),
    month = d.getUTCMonth() + 1;
  if (method === 'winter' || (method === 'sheet' && month <= 6)) d.setUTCFullYear(year - 1, 9, 15);
  else if (method === 'solar') {
    d.setUTCDate(d.getUTCDate() - 42);
    if (d.getUTCMonth() < 5) d.setUTCFullYear(year - 1, 6, 1);
    else if (d.getUTCMonth() > 6) d.setUTCMonth(6, 1);
  } else d.setUTCDate(d.getUTCDate() - { sheet: 90, sod: 7, hand: 14, herb: 30 }[method]);
  return { start: d.toISOString().slice(0, 10), warning };
}
export function prepBeds(p: Project, date = plantingDate(p)) {
  return p.planting.beds.map((b, i) => {
    const s = settings(p, b.id),
      shape = shapeOf(b.polygon),
      ft = area(shape) / M_PER_FT ** 2;
    const hours = spotConditions(p, pointOnSurface(shape)).sunHours;
    const info = s.method ? methods[s.method] : null;
    return {
      id: b.id,
      name: b.label || `Bed ${i + 1}`,
      ft,
      light: hours === undefined ? 'Sun not checked' : LIGHT_LABEL[lightLevelOf(hours)],
      s,
      date,
      info,
      ...(s.method ? timeline(s.method, date, hours) : { start: '', warning: '' }),
      items: s.method ? quantities(ft, s) : null,
    };
  });
}
export type PrepBed = ReturnType<typeof prepBeds>[number];
export function shopping(beds: PrepBed[]) {
  const sum = beds.reduce(
    (a, { items: q }) => {
      if (q) {
        a.cardboard += q.cardboard;
        a.mulch += q.mulch.yards;
        a.compost += q.compost.yards;
        a.cost += q.cost;
      }
      return a;
    },
    { cardboard: 0, mulch: 0, compost: 0, cost: 0 },
  );
  return sum;
}
export function sitePrep(p: Project) {
  const beds = prepBeds(p);
  return {
    beds: beds.map(({ ft, light, s, date, info, start, warning, items }, i) => ({
      bed: i + 1,
      sqFt: ft,
      light,
      ground: s.ground,
      method: info?.[0],
      season: info?.[1],
      tradeoffs: info?.[2],
      steps: info?.[3],
      planting: date,
      estimatedStart: start,
      warning,
      items,
    })),
    estimatedMaterials: shopping(beds),
    sources: prepSources,
    checked: 'Dec 2026',
  };
}
