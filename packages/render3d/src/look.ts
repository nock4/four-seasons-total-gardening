import border from '../../../regions/us-mi-se/render/border.json';
/** Season, age and quality settings for the 3D view (pure; no three.js). */
import type { Species } from '@fstg/schemas';

import stock from '../../../regions/us-mi-se/render/growth.json';
import foliage from '../../../regions/us-mi-se/render/foliage.json';
export type Season = 'march' | 'spring' | 'summer' | 'september' | 'fall' | 'november' | 'winter';
export type Age = 'year1' | 'year2' | 'year3' | 'mature';
export type QualityName = 'low' | 'medium' | 'high';

/** Day of year used for TreeGen's Michigan phenology calendar. */
export const SEASON_DAY: Record<Season, number> = {
  march: 74,
  spring: 135, // mid May
  summer: 200, // mid July
  september: 258,
  november: 319,
  fall: 290, // mid October
  winter: 15, // mid January
};
export const MONTH: Record<Season, number> = {
  march: 3,
  spring: 5,
  summer: 7,
  september: 9,
  november: 11,
  fall: 10,
  winter: 1,
};

const WOODY = new Set(['tree', 'shrub', 'berry', 'vine']);
export const isWoody = (s: Species): boolean => WOODY.has(s.form.kind);

/** Illustrative stock sizes in metres, not survival or flowering predictions.
 * Year two progresses separately along each axis toward the pack's year three. */
export function growth(s: Species, age: Age) {
  const size = s.size,
    h = size.heightYr3 || size.height,
    w = size.spreadYr3 || size.spread;
  if (age === 'mature') return { height: Math.max(size.height, h), width: size.spread, shoots: 1 };
  if (age === 'year3') return { height: h, width: w, shoots: 1 };
  const start = s.form.kind === 'tree' ? stock.tree : isWoody(s) ? stock.container : stock.plug;
  const plug = stock.plug;
  const height =
    start === plug ? Math.min(plug.maxHeightM, plug.heightM + h * plug.heightShare) : start.heightM;
  const width =
    start === plug ? Math.min(plug.maxWidthM, plug.widthM + w * plug.widthShare) : start.widthM;
  const between = (from: number, to: number, progress: number) =>
    Math.min(from, to) + Math.max(0, to - from) * (age === 'year2' ? progress : 0);
  return {
    height: between(height, h, stock.year2.heightProgress),
    width: Math.min(
      w,
      age === 'year1' ? width : Math.max(width, w * Math.sqrt(stock.year2.areaShare)),
    ),
    shoots: between(start.shoots, 1, stock.year2.shootProgress),
  };
}
export function plantHeight(s: Species, age: Age) {
  return growth(s, age).height;
}

/** Resolve evidence once per species, not per plug. Unknown is a grey silhouette. */
export function monthLook(s: Species, month: number) {
  const snapshot = s.seasons.find((x) => x.month === month)?.look;
  const winter = month === 1 || month === 2 || month === 12;
  const interest = winter ? s.appearance.winterInterest : undefined;
  const inBloom = s.bloom.months.includes(month);
  const flower = inBloom ? s.bloom.colour : null;
  const plants: Record<
    string,
    { green: string; greenMonths: number[]; fall: Record<number, string>; dormant: number | null }
  > = foliage.plants;
  const colours: Record<string, string> = foliage.colours;
  const entry = plants[s.id];
  // The first green month is leaf-out. A fall blade can persist after summer green.
  const green = entry?.greenMonths.includes(month);
  const fall = entry?.fall[month];
  const dormant = !!entry && !green && !fall;
  const woody = isWoody(s);
  const bare =
    snapshot === 'bare' ||
    snapshot === 'collapsed' ||
    (woody && (entry ? dormant : winter && !snapshot && !s.form.evergreen));
  // Estimated persistence, only until leaf-out. A direct March observation wins.
  const retained =
    border.march.retainDormantStanding &&
    month === 3 &&
    !snapshot &&
    dormant &&
    !woody &&
    !bare &&
    !inBloom &&
    s.seasons.some((x) => x.month === 1 && x.look === 'dormant-standing');
  const heads =
    !bare &&
    !inBloom &&
    (snapshot === 'seedheads' ||
      (retained ? s.appearance.winterInterest : interest) === 'standing stems and seed heads');
  const standing =
    heads ||
    retained ||
    snapshot === 'dormant-standing' ||
    (dormant &&
      !bare &&
      entry.dormant !== null &&
      month >= entry.dormant &&
      (month === 11 ||
        (month === 12 &&
          (s.id.endsWith('-aster') ||
            s.id === 'boneset' ||
            s.id === 'showy-goldenrod' ||
            s.id === 'zigzag-goldenrod'))) &&
      s.seasons.some((x) => x.month === 1 && x.look === 'dormant-standing'));
  const leafy =
    snapshot === 'leafy' ||
    snapshot === 'evergreen' ||
    (snapshot === 'flowering' && inBloom) ||
    s.form.evergreen ||
    interest === 'evergreen foliage';
  const spring = month <= 5 && entry?.dormant != null && entry.green === 'green';
  const swatch = fall ?? (green ? (spring ? 'fresh green' : entry.green) : undefined);
  const leaf =
    bare || standing
      ? null
      : swatch
        ? (colours[swatch] ?? null)
        : !entry && leafy
          ? winter
            ? '#3e593a'
            : '#587740'
          : null;
  // Missing observations without a persistence estimate stay neutral.
  const unknown = month === 3 ? '#a08b71' : '#88877c';
  // Flattened spring litter is a ground material, not the standing winter plant.
  const litter = !woody && (bare || ((winter || dormant) && !leaf && !standing && !inBloom));
  const material =
    (litter || retained) && month === 3 && s.id !== 'prairie-dropseed'
      ? foliage.colours.tan
      : s.appearance.winterColour;
  const tint = leaf ?? (standing || bare || dormant ? material : unknown);
  return {
    litter,
    inBloom,
    flower,
    heads,
    bare,
    standing,
    leaf,
    tint,
  };
}
export function seasonLook(s: Species, season: Season, month = MONTH[season]) {
  const state = monthLook(s, month);
  const height = isWoody(s)
    ? 1
    : state.litter
      ? 0.08
      : state.standing
        ? 0.8
        : season === 'spring' && !state.inBloom && !(s.id === 'wild-ginger' && month === 5)
          ? 0.5
          : 1;
  return { ...state, height };
}

export const GROUND_COLOURS: Record<Season, { lawn: string; lot: string; bed: string }> = {
  // Neutral planting surface; only explicit lawn polygons get turf.
  march: { lawn: '#989a76', lot: '#acb7aa', bed: '#7d6a56' },
  spring: { lawn: '#79b257', lot: '#acb7aa', bed: '#7a6046' },
  summer: { lawn: '#6f9e4c', lot: '#acb7aa', bed: '#806449' },
  september: { lawn: '#819558', lot: '#acb7aa', bed: '#806449' },
  november: { lawn: '#a79c70', lot: '#acb7aa', bed: '#7d6a56' },
  fall: { lawn: '#86984f', lot: '#acb7aa', bed: '#806449' },
  winter: { lawn: '#b09b76', lot: '#acb7aa', bed: '#7d6a56' },
};

export interface Quality {
  name: QualityName;
  /** Max plants drawn per drift / scatter (counts in the plan are unaffected). */
  maxPerItem: number;
  maxPerMatrix: number;
  triangleBudget: number;
  /** Distance (m) where trees and shrubs switch to a simple crown. */
  woodyLod: number;
  shadows: boolean;
  shadowMap: number;
  pixelRatio: number;
  antialias: boolean;
}

export const QUALITY: Record<QualityName, Quality> = {
  low: {
    name: 'low',
    maxPerItem: 8,
    maxPerMatrix: 30,
    triangleBudget: 350_000,
    woodyLod: 14,
    shadows: false,
    shadowMap: 512,
    // with MSAA on, 1.5x keeps grass edges clean on phones without the 3x fill cost
    pixelRatio: 1.5,
    // Apple's tile GPUs make MSAA cheap; jagged bed edges looked broken on phones
    antialias: true,
  },
  medium: {
    name: 'medium',
    maxPerItem: 16,
    maxPerMatrix: 60,
    triangleBudget: 900_000,
    woodyLod: 24,
    shadows: true,
    shadowMap: 1024,
    pixelRatio: 1.75,
    antialias: true,
  },
  high: {
    name: 'high',
    maxPerItem: 28,
    maxPerMatrix: 110,
    triangleBudget: 2_400_000,
    woodyLod: 45,
    shadows: true,
    shadowMap: 1024,
    pixelRatio: 2,
    antialias: true,
  },
};

/** Pick a preset from the device: phones and small/low-core devices start low. */
export function autoQuality(d: {
  width: number;
  height: number;
  touch: boolean;
  cores?: number;
  memoryGb?: number;
}): QualityName {
  const small = Math.min(d.width, d.height) < 600;
  if ((d.cores ?? 8) <= 4 || (d.memoryGb ?? 8) <= 3) return 'low';
  if (small && d.touch) return 'low';
  if (small || d.touch) return 'medium';
  return 'high';
}
