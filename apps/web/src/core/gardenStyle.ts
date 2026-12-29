import { rowPanels, rowStyles, plantRows } from './cropRows';
import cropMap from './cultivatedStyles.json';
const cropRoles: Record<string, string[]> = cropMap;
import {
  area,
  executeAll,
  planNoCare,
  careEvidence,
  careChecked,
  careMatch,
  incompleteSite,
  tentativeCare,
  pointOnSurface,
  conditionsAt,
  fitsHere,
  soilOk,
  bbox,
  buffer,
  bufferLine,
  difference,
  disk,
  hasHoles,
  intersection,
  isSimple,
  objectFootprint,
  outerRings,
  planStyle,
  shapeOf,
  union,
  type EngineContext,
} from '@fstg/engine';
import type { Bed, Command, GardenPath, GardenStyle, Project, Vec2 } from '@fstg/schemas';
import { gardenStyles } from '@fstg/region-us-mi-se';
import { allIds } from './edit';
import { rectPoly } from './projectFile';

// Templates run from the house to the street. Reflect the whole composition,
// not individual beds, so the walk and its planting always move together.
type Layout = {
  masses: Vec2[][];
  walk: Vec2[];
  surface: GardenPath['kind'];
  width: number;
  kept: [number, number];
  cross?: number[];
  trim?: Vec2[][];
  water?: Vec2[][];
  edge?: boolean;
  gravel?: boolean;
  focal?: number;
};
const panel = (x: number, y: number, r: number, b: number): Vec2[] => [
  [x, y],
  [r, y],
  [r, b],
  [x, b],
];
const bend = (amplitude: number): Vec2[] =>
  Array.from({ length: 16 }, (_, i) => {
    const t = (i + 1) / 16;
    return [0.5 + amplitude * Math.sin(t * 2 * Math.PI), t * 0.99];
  });
// Normalized panels share the same clipping, species fit and command path as
// organic beds. Pair each panel before moving to the next planting block.
function pairs(...left: Vec2[][]): Vec2[][] {
  return left.flatMap((poly) => [poly, poly.map(([x, y]): Vec2 => [1 - x, y])]);
}
function rows(n: number, x: number, right: number, start = 0.08, end = 0.92, gap = 0.04) {
  const pitch = (end - start + gap) / n;
  return pairs(
    ...Array.from({ length: n }, (_, i) =>
      panel(x, start + i * pitch, right, start + (i + 1) * pitch - gap),
    ),
  );
}
function axial(masses: Vec2[][], options: Partial<Layout> = {}): Layout {
  return { masses, walk: [[0.5, 0.96]], surface: 'gravel', width: 1.45, kept: [0, 65], ...options };
}
const quarters = rows(2, 0.08, 0.39, 0.09, 0.91, 0.12);
const canal = [panel(0.46, 0.11, 0.54, 0.455), panel(0.46, 0.545, 0.54, 0.89)];
const lozenge: Vec2[] = [
  [0.08, 0.28],
  [0.25, 0.09],
  [0.42, 0.28],
  [0.25, 0.45],
];
// Two repeated pairs of interlocking loops.
const braid: Vec2[][] = [0.285, 0.715].flatMap((y) =>
  pairs(
    Array.from({ length: 33 }, (_, i): Vec2 => {
      const t = (i * Math.PI) / 16;
      return [0.37 + 0.23 * Math.cos(t), y + 0.175 * Math.sin(t)];
    }),
  ),
);
// Offset islands share a contour, scaled to the available frame before clipping.
function island(x: number, y: number, w: number, h: number): Vec2[] {
  return Array.from({ length: 14 }, (_, i) => {
    const a = (i * Math.PI) / 7;
    return [x + w * Math.cos(a) * (1 + 0.16 * Math.sin(3 * a)), y + h * Math.sin(a)];
  });
}
function sweep(masses: Vec2[][], walk: Vec2[], surface: Layout['surface'] = 'stones'): Layout {
  return { masses, walk, surface, width: 0.94, kept: [0, 100], gravel: surface === 'gravel' };
}
const rim: Vec2[] = [
  [0.22, 0.08],
  [0.1, 0.23],
  [0.09, 0.65],
  [0.23, 0.86],
  [0.5, 0.94],
];
const flank = [island(0.2, 0.23, 0.155, 0.19), island(0.78, 0.76, 0.17, 0.19)];
export const layouts: Record<string, Layout> = {
  'japanese-garden': sweep(
    [...flank, island(0.76, 0.24, 0.13, 0.1), island(0.21, 0.8, 0.15, 0.09)],
    [
      [0.57, 0.16],
      [0.43, 0.33],
      [0.38, 0.54],
      [0.52, 0.68],
      [0.47, 0.86],
    ],
    'gravel',
  ),
  'mediterranean-garden': sweep(
    [
      island(0.22, 0.14, 0.15, 0.08),
      island(0.69, 0.22, 0.18, 0.095),
      island(0.32, 0.32, 0.105, 0.05),
      island(0.83, 0.39, 0.075, 0.045),
      island(0.16, 0.5, 0.1, 0.09),
      island(0.65, 0.55, 0.14, 0.065),
      island(0.29, 0.71, 0.155, 0.09),
      island(0.76, 0.8, 0.17, 0.105),
      island(0.15, 0.87, 0.08, 0.04),
    ],
    bend(0.06),
    'gravel',
  ),
  'rock-garden': sweep(
    [0.14, 0.37, 0.6, 0.83].flatMap((y, i) => [
      island(0.19 + (i % 2) * 0.1, y, 0.081, 0.046),
      island(0.72 + (i % 2) * 0.09, y + 0.045, 0.076, 0.049),
    ]),
    bend(0.075),
    'gravel',
  ),
  'bog-garden': {
    water: [
      panel(0.365, 0.405, 0.665, 0.59),
      panel(0.26, 0.4, 0.37, 0.51),
      panel(0.2, 0.52, 0.31, 0.61),
      panel(0.76, 0.67, 0.91, 0.76),
    ],
    ...sweep(
      [
        island(0.5, 0.255, 0.31, 0.147),
        island(0.246, 0.49, 0.11, 0.19),
        island(0.8, 0.5, 0.125, 0.21),
        island(0.5, 0.735, 0.31, 0.144),
      ],
      rim,
    ),
  },
  'water-garden': {
    ...sweep(
      [
        panel(0.2, 0.22, 0.33, 0.74),
        panel(0.73, 0.22, 0.87, 0.74),
        island(0.53, 0.155, 0.27, 0.06),
        island(0.53, 0.797, 0.26, 0.055),
      ],
      rim,
    ),
    water: [panel(0.335, 0.22, 0.725, 0.74)],
  },
  'english-landscape-garden': sweep(
    [...flank, island(0.77, 0.16, 0.18, 0.12), island(0.18, 0.83, 0.13, 0.1)],
    bend(0.22),
    'mown',
  ),
  'tropical-garden': sweep(
    [
      island(0.22, 0.32, 0.21, 0.29),
      island(0.75, 0.36, 0.22, 0.31),
      island(0.24, 0.76, 0.22, 0.18),
      island(0.78, 0.81, 0.17, 0.15),
    ],
    bend(0.09),
    'mulch',
  ),
  'moorish-garden': axial(rows(3, 0.06, 0.315, 0.11, 0.89, 0.06), {
    water: [panel(0.405, 0.13, 0.595, 0.87)],
    walk: [
      [0.5, 0.07],
      [0.36, 0.07],
      [0.36, 0.93],
      [0.64, 0.93],
      [0.64, 0.07],
      [0.5, 0.07],
    ],
    width: 0.78,
    gravel: true,
    edge: true,
  }),
  rosarium: axial(rows(2, 0.09, 0.41, 0.09, 0.91, 0.045), {
    edge: true,
    cross: [0.346, 0.654],
    kept: [0, 100],
  }),
  'woodland-edge': sweep(
    [
      island(0.27, 0.22, 0.24, 0.18),
      island(0.21, 0.49, 0.18, 0.26),
      island(0.29, 0.77, 0.25, 0.19),
    ],
    [
      [0.61, 0.14],
      [0.57, 0.32],
      [0.47, 0.49],
      [0.63, 0.79],
      [0.55, 0.96],
    ],
    'mulch',
  ),
  formal: axial(rows(2, 0.14, 0.425, 0.08, 0.82, 0.075), {
    trim: rows(2, 0.145, 0.39, 0.085, 0.81, 0.09).map((line) => [...line, line[0]!]),
    gravel: true,
    walk: [[0.5, 0.84]],
    focal: 0.89,
    width: 2,
  }),
  'colonial-garden': axial(rows(3, 0.09, 0.435, 0.115, 0.91, 0.07), {
    cross: [0.93],
    edge: true,
  }),
  'dutch-garden': axial(rows(7, 0.07, 0.37, 0.08, 0.92, 0.026), {
    water: [panel(0.445, 0.15, 0.555, 0.85)],
    walk: [
      [0.5, 0.085],
      [0.407, 0.085],
      [0.407, 0.92],
      [0.593, 0.92],
      [0.593, 0.085],
      [0.5, 0.085],
    ],
    width: 0.8,
    gravel: true,
  }),
  'islamic-garden': axial(rows(2, 0.1, 0.35, 0.08, 0.92, 0.16), {
    water: canal,
    walk: [
      [0.5, 0.065],
      [0.39, 0.065],
      [0.39, 0.935],
      [0.61, 0.935],
      [0.61, 0.065],
      [0.5, 0.065],
    ],
    focal: 0.5,
    width: 1,
    trim: pairs(
      [
        [0.13, 0.1],
        [0.13, 0.39],
      ],
      [
        [0.13, 0.61],
        [0.13, 0.9],
      ],
    ),
  }),
  'chahar-bagh': axial(quarters, {
    water: [...canal, ...pairs(panel(0.06, 0.48, 0.38, 0.52))],
    walk: [
      [0.5, 0.06],
      [0.43, 0.06],
      [0.43, 0.94],
      [0.57, 0.94],
      [0.57, 0.06],
      [0.5, 0.06],
    ],
    focal: 0.5,
    width: 0.85,
    gravel: true,
  }),
  'knot-garden': axial([panel(0.12, 0.08, 0.88, 0.47), panel(0.12, 0.53, 0.88, 0.92)], {
    trim: braid,
    walk: [[0.5, 0.05]],
    gravel: true,
  }),
  parterre: axial(
    pairs(
      lozenge,
      lozenge.map(([x, y]) => [x, 1 - y]),
    ),
    {
      trim: pairs(
        [...lozenge, lozenge[0]!],
        [...lozenge, lozenge[0]!].map(([x, y]) => [x, 1 - y]),
      ),
      gravel: true,
      cross: [0.5],
    },
  ),
  potager: axial(
    [
      ...pairs(panel(0.06, 0.08, 0.44, 0.24), panel(0.06, 0.76, 0.44, 0.92)),
      ...pairs(panel(0.06, 0.3, 0.215, 0.7), panel(0.275, 0.3, 0.41, 0.7)),
    ],
    { edge: true, walk: [[0.5, 0.445]], focal: 0.5, gravel: true },
  ),
  'kitchen-garden': axial(rows(5, 0.11, 0.44, 0.07, 0.93, 0.055), {
    // Fixed-width berry beds leave more ground open on large lots.
    kept: [50, 90],
    edge: true,
    width: 1.1,
  }),
  'herb-garden': axial(
    [...rows(4, 0.07, 0.235, 0.07, 0.79, 0.035), ...rows(4, 0.265, 0.43, 0.07, 0.79, 0.035)],
    {
      walk: [[0.5, 0.78]],
      focal: 0.84,
      cross: [0.4025],
      edge: true,
      kept: [43, 70],
    },
  ),
  'cutting-garden': axial(
    pairs(
      panel(0.06, 0.06, 0.15, 0.94),
      panel(0.2, 0.06, 0.29, 0.94),
      panel(0.34, 0.06, 0.43, 0.94),
    ),
    { gravel: true, width: 1 },
  ),
  'cottage-garden': {
    masses: [
      [
        [0.18, 0.04],
        [0.76, 0.035],
        [0.87, 0.2],
        [0.75, 0.37],
        [0.85, 0.6],
        [0.73, 0.86],
        [0.23, 0.88],
        [0.11, 0.72],
        [0.22, 0.49],
        [0.12, 0.24],
      ],
    ],
    walk: [[0.5, 0.95]],
    surface: 'stones',
    width: 1.15,
    kept: [30, 55],
  },
  'mixed-planting': {
    masses: [
      [
        [0.4, 0.04],
        [0.97, 0.03],
        [0.97, 0.94],
        [0.4, 0.96],
        [0.36, 0.83],
        [0.44, 0.72],
        [0.42, 0.64],
        [0.35, 0.54],
        [0.31, 0.46],
        [0.33, 0.35],
        [0.39, 0.24],
        [0.52, 0.16],
      ],
    ],
    walk: [
      [0.24, 0.14],
      [0.16, 0.45],
      [0.29, 0.65],
      [0.18, 0.95],
    ],
    surface: 'stones',
    width: 1,
    kept: [30, 60],
  },
  'prairie-garden': {
    masses: [panel(0.01, 0.01, 0.99, 0.99)],
    walk: [
      [0.78, 0.28],
      [0.81, 0.7],
      [0.7, 0.99],
    ],
    surface: 'gravel',
    width: 1.1,
    kept: [0, 12],
  },
  meadow: {
    masses: [panel(0.045, 0.04, 0.955, 0.96)],
    walk: bend(0.16),
    surface: 'mown',
    width: 1.65,
    kept: [6, 25],
  },
  'new-perennial-planting': {
    masses: [
      [
        [0.04, 0.08],
        [0.69, 0.02],
        [0.94, 0.15],
        [0.72, 0.29],
        [0.38, 0.22],
        [0.08, 0.32],
      ],
      [
        [0.12, 0.36],
        [0.38, 0.26],
        [0.78, 0.34],
        [0.97, 0.29],
        [0.9, 0.56],
        [0.58, 0.64],
        [0.19, 0.54],
      ],
      [
        [0.03, 0.57],
        [0.45, 0.67],
        [0.76, 0.65],
        [0.91, 0.9],
        [0.62, 0.96],
        [0.09, 0.88],
      ],
    ],
    walk: [
      [0.42, 0.24],
      [0.61, 0.59],
      [0.48, 0.98],
    ],
    surface: 'gravel',
    width: 1.2,
    kept: [25, 52],
  },
  woodland: {
    masses: [panel(0.03, 0.04, 0.97, 0.95)],
    walk: bend(-0.12),
    surface: 'mulch',
    width: 1.05,
    kept: [5, 26],
  },
  'shade-garden': {
    masses: [
      [
        [0.08, 0.08],
        [0.34, 0.03],
        [0.51, 0.06],
        [0.36, 0.25],
        [0.12, 0.31],
      ],
      [
        [0.51, 0.06],
        [0.78, 0.03],
        [0.94, 0.13],
        [0.88, 0.39],
        [0.62, 0.35],
        [0.36, 0.25],
      ],
      [
        [0.12, 0.31],
        [0.36, 0.25],
        [0.62, 0.35],
        [0.88, 0.39],
        [0.8, 0.68],
        [0.36, 0.735],
        [0.06, 0.56],
      ],
    ],
    walk: [
      [0.52, 0.08],
      [0.44, 0.16],
      [0.4, 0.24],
    ],
    surface: 'stones',
    width: 0.95,
    kept: [38, 68],
  },
  'wildlife-garden': {
    masses: [
      panel(0.02, 0.03, 0.22, 0.92),
      panel(0.22, 0.74, 0.92, 0.95),
      [
        [0.58, 0.05],
        [0.96, 0.05],
        [0.96, 0.58],
        [0.74, 0.65],
        [0.54, 0.42],
      ],
    ],
    walk: [
      [0.36, 0.25],
      [0.37, 0.57],
    ],
    surface: 'mulch',
    width: 1,
    kept: [20, 55],
  },
  'gravel-garden': {
    masses: [
      [
        [0.09, 0.14],
        [0.3, 0.09],
        [0.39, 0.27],
        [0.17, 0.33],
      ],
      [
        [0.6, 0.32],
        [0.86, 0.24],
        [0.79, 0.59],
        [0.63, 0.52],
      ],
      [
        [0.13, 0.65],
        [0.42, 0.54],
        [0.55, 0.86],
        [0.32, 0.8],
      ],
      panel(0.73, 0.78, 0.86, 0.9),
    ],
    walk: [
      [0.51, 0.41],
      [0.56, 0.66],
      [0.66, 0.97],
    ],
    surface: 'gravel',
    width: 1,
    kept: [0, 12],
  },
  'courtyard-garden': {
    masses: [
      panel(0.04, 0.05, 0.26, 0.95),
      panel(0.74, 0.05, 0.96, 0.95),
      panel(0.29, 0.73, 0.71, 0.95),
    ],
    walk: [
      [0.5, 0.3],
      [0.69, 0.3],
      [0.69, 0.64],
      [0.31, 0.64],
      [0.31, 0.3],
      [0.5, 0.3],
    ],
    surface: 'stones',
    width: 1.2,
    kept: [25, 75],
  },
};
function obstacles(p: Project, ctx: EngineContext, scope: string) {
  const { site: s, planting: g } = p;
  return union([
    shapeOf(s.house?.footprint),
    ...s.hardscape.filter((h) => h.kind !== 'walk').map((h) => shapeOf(h.polygon)),
    ...s.utilities.flatMap((u) => [u.line ? bufferLine(u.line, 1) : [], u.at ? disk(u.at, 1) : []]),
    ...s.existingTrees.map((t) => disk(t.at, Math.max(0.8, t.crownDiameter / 2))),
    ...p.objects.map((o) => shapeOf(objectFootprint(o, ctx.objects?.[o.typeId]))),
    ...g.paths.map((q) => bufferLine(q.line, q.width / 2)),
    ...[
      ...g.beds,
      ...g.rainGardens,
      ...g.drifts,
      ...g.matrix,
      ...(p.site.defaults.noCare ? [] : g.lawn),
    ]
      .filter((b) => b.id !== scope)
      .map((b) => shapeOf(b.polygon)),
    ...[...g.plants, ...g.woody].map((t) =>
      disk(t.at, Math.max(0.4, (ctx.species[t.speciesId]?.spread ?? 1) / 2)),
    ),
    ...g.scatter.flatMap((q) => q.points.map((v) => disk(v, 0.4))),
  ]);
}
const adaptations: Record<string, string> = {
  topiary: 'formal',
  espalier: 'dutch-garden',
  'pleaching-and-pollarding': 'colonial-garden',
  'american-garden': 'woodland',
  'succulent-planting': 'gravel-garden',
};
// Rank layouts, not unverified plant lists. The actual proposal still checks
// every planting zone. Rain garden is a starter, not a Try a style card.
export function careStyles(p: Project, ctx: EngineContext, scope: string): string[] {
  if (!p.site.defaults.noCare || incompleteSite(p.site.defaults)) return [];
  const at = pointOnSurface(
    shapeOf(p.planting.beds.find((b) => b.id === scope)?.polygon ?? p.site.lot),
  );
  const fits = Object.values(ctx.species).filter((s) => careMatch(s, p, at) >= 0);
  if (fits.length < 2 || !fits.some((s) => careEvidence[s.id]?.width)) return [];
  const c = conditionsAt(p, at);
  if (c.moisture === 'wet') return ['bog-garden'];
  return c.sunHours! < 6
    ? ['woodland', 'shade-garden', 'woodland-edge']
    : ['prairie-garden', 'gravel-garden', 'meadow'];
}
export function styleAvailable(p: Project, c: GardenStyle) {
  return c.preview || !!(p.options.includeNonNative && adaptations[c.id]);
}
function recipeFor(p: Project, id: string) {
  return layouts[id] ?? (p.options.includeNonNative ? layouts[adaptations[id] ?? ''] : undefined);
}
export function outline(
  p: Project,
  ctx: EngineContext,
  card: GardenStyle,
  scope: string,
  seed: number,
) {
  const recipe = recipeFor(p, card.id);
  if (!recipe || !styleAvailable(p, card)) return null;
  const g = p.planting,
    s = p.site;
  const selected = g.beds.find((b) => b.id === scope);
  if (!selected && scope !== 'yard') return null;
  const door = selected ? undefined : s.house?.doors[0]?.at;
  const boundary = selected?.polygon ?? s.lot;
  const [left, top, right, bottom] = bbox(boundary);
  const y = door?.[1] ?? top;
  const depth =
    door && s.house && y < (bbox(s.house.footprint)[1] + bbox(s.house.footprint)[3]) / 2
      ? top - y
      : bottom - y;
  const w = right - left;
  const flip = seed % 2 === 0;
  const rowsOn =
    card.id === 'kitchen-garden' || (p.options.includeNonNative && rowStyles.has(card.id));
  const offset = rowsOn ? 0 : ((seed % 5) - 1) * 0.012;
  const point = ([u, v]: Vec2): Vec2 => [
    left + w * (flip ? 1 - u : u),
    y + depth * (v + offset * Math.sin(Math.PI * v)),
  ];
  const start = door ?? point([0.5, 0]);
  const zone = intersection(
    shapeOf(boundary),
    shapeOf(rectPoly(left, Math.min(y, y + depth), w, Math.abs(depth))),
  );
  const blocked = obstacles(p, ctx, scope);
  const open = difference(zone, blocked);
  const free = difference(open, union(s.hardscape.map((h) => shapeOf(h.polygon))));
  if (area(free) < 3) return null;
  const used = allIds(p);
  let prefix = `try-${card.id === 'bog-garden' ? 'bog-' : ''}${seed.toString(36)}-`;
  while ([...used].some((id) => id.startsWith(prefix))) prefix += 'x';
  // Keep a continuous tread visible between mature sedges, even in the orbit view.
  const bogWalk = p.site.defaults.noCare && card.id === 'bog-garden';
  const path: GardenPath = {
    id: prefix + 'walk',
    kind: bogWalk ? 'mulch' : recipe.surface,
    width: bogWalk ? Math.min(1.35, w * 0.15) : Math.min(recipe.width, w * 0.12),
    line: [start],
  };
  for (const q of rowsOn ? ([[0.5, 0.96]] as Vec2[]) : recipe.walk) {
    const end = point(q);
    if (card.id === 'cottage-garden') end[0] = start[0];
    const line = [...path.line, end];
    const strip = intersection(bufferLine(line, path.width / 2), zone);
    if (
      area(intersection(strip, blocked)) > 0.001 ||
      area(difference(bufferLine(line, 0.01), zone)) > 0.005
    )
      break;
    path.line = line;
  }
  const paths = path.line.length > 1 ? [path] : [];
  for (const v of rowsOn ? [] : (recipe.cross ?? [])) {
    const line = [point([0.055, v]), point([0.945, v])];
    const width = Math.min(0.95, Math.abs(depth) * 0.042);
    if (area(difference(bufferLine(line, width / 2), free)) < 0.001)
      paths.push({ ...path, id: prefix + 'cross-' + paths.length, line, width });
  }
  const route = union(paths.map((q) => bufferLine(q.line, q.width / 2)));
  let remaining = difference(
    buffer(free, -0.08),
    buffer(route, card.id === 'cottage-garden' ? 0.01 : 0.12),
  );
  const beds: Bed[] = [];
  for (const contour of rowsOn ? rowPanels(card.id, w, Math.abs(depth)) : recipe.masses) {
    const mass = contour.map(([u, v]) => point([u, rowsOn ? v + ((seed % 5) - 1) * 0.005 : v]));
    const pocket =
      card.id === 'shade-garden' ? shapeOf(panel(0.32, 0.235, 0.48, 0.33).map(point)) : [];
    const clipped = difference(intersection(remaining, shapeOf(mass)), pocket);
    if (rowsOn && area(difference(shapeOf(mass), remaining)) > 0.00001) continue;
    if (hasHoles(clipped)) continue;
    for (const polygon of outerRings(clipped)) {
      if (
        !isSimple(polygon) ||
        area(shapeOf(polygon)) < 2 ||
        area(buffer(shapeOf(polygon), -0.35)) < 0.3
      )
        continue;
      beds.push({ id: prefix + beds.length, polygon });
    }
    remaining = difference(remaining, clipped);
  }
  if (!beds.length) return null;
  const accents: Record<string, [string, number, number][]> = {
    'japanese-garden': [
      ['boulder', 0.67, 0.47],
      ['boulder', 0.77, 0.49],
      ['boulder', 0.7, 0.53],
      ['bench', 0.48, 0.92],
    ],
    // Cluster stones just beyond the planting pockets. The footprint check
    // below drops individual stones where a narrow yard cannot take the group.
    'rock-garden': [0.14, 0.37, 0.6, 0.83].flatMap((y, i) => {
      const x = 0.19 + (i % 2) * 0.1,
        r = 0.72 + (i % 2) * 0.09;
      const group: [string, number, number][] = [
        ['boulder', x, y + 0.063],
        ['boulder', x + 0.067, y + 0.052],
        ['boulder', x - 0.068, y + 0.055],
        ['boulder', x + 0.11, y + 0.019],
        ['boulder', x - 0.03, y + 0.092],
        ['boulder', r, y - 0.024],
        ['boulder', r - 0.067, y - 0.017],
        ['boulder', r + 0.066, y - 0.012],
        ['boulder', r - 0.107, y + 0.014],
        ['boulder', r - 0.108, y + 0.046],
      ];
      return group;
    }),
    'mediterranean-garden': [
      ['bench', 0.5, 0.984],
      ['boulder', 0.35, 0.15],
      ['boulder', 0.65, 0.15],
    ],
    rosarium: [
      ['garden-arch', 0.5, 0.05],
      ['garden-arch', 0.5, 0.95],
    ],
    'english-landscape-garden': [['bench', 0.49, 0.87]],
    'colonial-garden': [['garden-arch', 0.5, 0.06]],
    'courtyard-garden': [
      ['stone-patio', 0.5, 0.47],
      ['bench', 0.5, 0.55],
      ['fence', 0.02, 0.5],
      ['fence', 0.98, 0.5],
      ['fence', 0.5, 0.975],
    ],
    'wildlife-garden': [
      ['birdbath', 0.49, 0.53],
      ['log-pile', 0.55, 0.66],
    ],
    'gravel-garden': [
      ['boulder', 0.26, 0.49],
      ['boulder', 0.32, 0.52],
      ['boulder', 0.2, 0.51],
      ['boulder', 0.78, 0.73],
    ],
    'shade-garden': [['bench', 0.4, 0.28]],
    'cottage-garden': [['garden-arch', 0.5, 0.917]],
    'mixed-planting': [['bench', 0.11, 0.66]],
  };
  if (!rowsOn && recipe.focal) accents[card.id] = [['birdbath', 0.5, recipe.focal]];
  const features: Project['objects'] = [];
  let available = difference(free, union([route, ...beds.map((b) => shapeOf(b.polygon))]));
  for (const [typeId, u, v] of accents[card.id] ?? []) {
    const obj: Project['objects'][number] = {
      id: prefix + 'feature-' + features.length,
      typeId,
      at: typeId === 'garden-arch' ? ([start[0], point([u, v])[1]] as Vec2) : point([u, v]),
      rotation: typeId === 'fence' && u !== 0.5 ? Math.PI / 2 : 0,
      params:
        typeId === 'fence'
          ? { length: Math.min(40, 0.94 * (u === 0.5 ? w : Math.abs(depth))), height: 1.85 }
          : typeId === 'birdbath'
            ? { diameter: recipe.water ? Math.min(1.65, w * 0.08, Math.abs(depth) * 0.08) : 1.65 }
            : typeId === 'log-pile'
              ? { length: 3.6 }
              : undefined,
    };
    if (typeof obj.params?.length === 'number' && obj.params.length < 0.5) continue;
    const footprint = shapeOf(objectFootprint(obj, ctx.objects?.[typeId]));
    if (
      area(
        difference(
          footprint,
          typeId === 'garden-arch'
            ? difference(free, union(beds.map((b) => shapeOf(b.polygon))))
            : available,
        ),
      ) > 0.001
    )
      continue;
    features.push(obj);
    available = difference(available, footprint);
  }
  for (const channel of p.site.defaults.noCare ? [] : (recipe.water ?? [])) {
    const [l, t, r, b] = bbox(channel.map(point));
    const footprint = shapeOf(rectPoly(l, t, r - l, b - t));
    if (
      Math.min(r - l, b - t) < 0.25 ||
      Math.max(r - l, b - t) > 40 ||
      area(difference(footprint, available)) > 0.001
    )
      continue;
    features.push({
      id: prefix + 'water-' + features.length,
      typeId: card.id === 'bog-garden' ? 'pond' : 'water-channel',
      at: [(l + r) / 2, (t + b) / 2],
      rotation: 0,
      params: { width: r - l, depth: b - t },
    });
    if (card.id === 'bog-garden') break;
    available = difference(available, footprint);
  }
  if (rowsOn || recipe.edge)
    for (const { polygon } of beds)
      polygon.forEach(([x, y], i) => {
        const [a, b] = polygon[(i + 1) % polygon.length]!;
        const length = Math.hypot(x - a, y - b);
        if (length < 0.5 || length > 40) return;
        features.push({
          typeId: 'edging',
          id: prefix + 'edge-' + features.length,
          at: [(x + a) / 2, (y + b) / 2],
          rotation: Math.atan2(y - b, a - x),
          params: { length },
        });
      });
  // Split at each pocket centre: site polygons have no interior rings.
  const gravel: Project['site']['hardscape'] = [];
  if (card.id === 'gravel-garden' || recipe.gravel) {
    const field = difference(free, union(beds.map((b) => shapeOf(b.polygon))));
    const cuts = [
      left,
      ...beds.map((b) => {
        const [x, , r] = bbox(b.polygon);
        return (x + r) / 2;
      }),
      right,
    ].sort((a, b) => a - b);
    for (let i = 1; i < cuts.length; i++) {
      const x = cuts[i - 1]!,
        span = cuts[i]! - x;
      if (span < 0.01) continue;
      const strip = intersection(field, shapeOf(rectPoly(x, top, span, bottom - top)));
      if (hasHoles(strip)) continue;
      for (const polygon of outerRings(strip))
        if (isSimple(polygon) && area(shapeOf(polygon)) > 0.02)
          gravel.push({ kind: 'gravel', id: prefix + 'stone-' + gravel.length, polygon });
    }
  }
  const crowns: { at: Vec2; speciesId: string; radius: number }[] = [];
  const grove = card.id === 'woodland',
    shade = card.id === 'shade-garden',
    hedge = card.id === 'wildlife-garden',
    border = card.id === 'mixed-planting';
  const ground = union(beds.map((b) => shapeOf(b.polygon)));
  function plant(at: Vec2, ids: string[]) {
    for (const speciesId of ids) {
      const t = ctx.species[speciesId],
        c = conditionsAt(p, at);
      if (!t?.regionNative || !fitsHere(t, c) || !soilOk(t, c)) continue;
      const radius = t.spread / 2;
      if (
        s.sightZones.some(
          (z) =>
            t.maxHeight > z.maxHeight &&
            area(intersection(disk(at, radius), shapeOf(z.polygon))) > 0,
        )
      )
        continue;
      if (
        area(difference(disk(at, radius * 0.55), ground)) > 0.001 ||
        area(difference(disk(at, radius), free)) > 0.001 ||
        crowns.some(
          (q) => Math.hypot(q.at[0] - at[0], q.at[1] - at[1]) < 0.88 * (radius + q.radius),
        )
      )
        continue;
      crowns.push({ speciesId, at, radius });
      break;
    }
  }
  const groups: Record<string, [string[], Vec2[]]> = {
    'english-landscape-garden': [
      ['red-maple', 'serviceberry', 'pagoda-dogwood'],
      [
        [0.2, 0.23],
        [0.78, 0.76],
        [0.77, 0.16],
        [0.18, 0.83],
      ],
    ],
    'woodland-edge': [
      ['pagoda-dogwood', 'serviceberry'],
      [
        [0.27, 0.22],
        [0.21, 0.49],
        [0.29, 0.77],
      ],
    ],
    'japanese-garden': [
      ['pagoda-dogwood'],
      [
        [0.2, 0.23],
        [0.78, 0.76],
      ],
    ],
    'tropical-garden': [
      ['pawpaw'],
      [
        [0.22, 0.17],
        [0.75, 0.21],
        [0.23, 0.47],
        [0.74, 0.51],
        [0.22, 0.32],
        [0.75, 0.36],
        [0.24, 0.76],
        [0.78, 0.81],
      ],
    ],
  };
  const group = groups[card.id];
  if (group) for (const spot of group[1]) plant(point(spot), group[0]);
  if (card.id === 'rosarium')
    for (const bed of beds) {
      const [x, y, r, b] = bbox(bed.polygon),
        rose = ctx.species['smooth-wild-rose'];
      if (!rose) continue;
      // Pack complete crowns symmetrically across the bed as well as along it.
      const pitch = Math.max(rose.spacing, rose.spread * 0.9);
      const centres = (lo: number, hi: number) => {
        const n = Math.max(1, 1 + Math.floor((hi - lo - rose.spread) / pitch));
        return Array.from({ length: n }, (_, i) => (lo + hi) / 2 + (i - (n - 1) / 2) * pitch);
      };
      for (const u of centres(x, r)) for (const v of centres(y, b)) plant([u, v], [rose.id]);
    }
  if (grove || shade) {
    const spots: Vec2[] = grove
      ? [
          [0.2, 0.23],
          [0.73, 0.27],
          [0.29, 0.7],
          [0.8, 0.77],
          [0.19, 0.47],
          [0.84, 0.52],
        ]
      : [
          [0.24, 0.2],
          [0.74, 0.23],
          [0.32, 0.51],
        ];
    for (const spot of spots)
      plant(
        point(spot),
        shade ? ['pagoda-dogwood'] : ['pagoda-dogwood', 'serviceberry', 'pawpaw', 'chokecherry'],
      );
  }
  if (!rowsOn && card.id === 'potager')
    for (const x of [0.18, 0.82]) plant(point([x, 0.155]), ['black-chokeberry']);
  if (border) {
    plant(point([0.77, 0.29]), ['serviceberry', 'pawpaw']);
    const bays: Vec2[] = [
      [0.81, 0.12],
      [0.69, 0.47],
      [0.84, 0.56],
      [0.77, 0.8],
      [0.58, 0.85],
      [0.63, 0.16],
      [0.52, 0.4],
      [0.73, 0.68],
      [0.84, 0.37],
      [0.61, 0.54],
    ];
    for (const spot of bays) plant(point(spot), ['ninebark', 'gray-dogwood', 'black-chokeberry']);
  }
  if (hedge || grove) {
    const shrubs = hedge
      ? ['arrowwood-viburnum', 'winterberry', 'black-chokeberry']
      : ['american-hazelnut', 'northern-bush-honeysuckle'];
    for (let i = 0; i < 13; i++) {
      const t = 0.1 + i * 0.065;
      plant(point([0.12, t]), shrubs);
      if (hedge) plant(point([t, 0.84]), shrubs);
    }
  }
  const clips: { at: Vec2; speciesId: string; diameter: number }[] = [];
  for (const line of recipe.trim ?? []) {
    const points = line.map(point);
    const diameter = Math.min(0.95, w * 0.064, Math.abs(depth) * 0.06);
    if (diameter < 0.45) continue;
    for (let i = 1; i < points.length; i++) {
      const [x, y] = points[i - 1]!,
        [a, b] = points[i]!;
      const steps = Math.ceil(Math.hypot(a - x, b - y) / diameter);
      for (let j = 0; j <= steps; j++) {
        const at: Vec2 = [x + ((a - x) * j) / steps, y + ((b - y) * j) / steps];
        if (clips.some((c) => Math.hypot(at[0] - c.at[0], at[1] - c.at[1]) < diameter * 0.62))
          continue;
        const square = shapeOf(
          rectPoly(at[0] - diameter / 2, at[1] - diameter / 2, diameter, diameter),
        );
        if (area(difference(square, free)) > 0.001 || area(intersection(square, route)) > 0.001)
          continue;
        const cond = conditionsAt(p, at);
        const speciesId = ['creeping-juniper', 'northern-bush-honeysuckle'].find((id) => {
          const t = ctx.species[id];
          return (
            t?.regionNative &&
            fitsHere(t, cond) &&
            soilOk(t, cond) &&
            !s.sightZones.some(
              (z) =>
                t.maxHeight > z.maxHeight && area(intersection(square, shapeOf(z.polygon))) > 0,
            )
          );
        });
        if (speciesId) clips.push({ at, speciesId, diameter });
      }
    }
  }
  const kept = Math.round(
    (100 *
      area(difference(free, union([ground, route, ...gravel.map((g) => shapeOf(g.polygon))])))) /
      area(free),
  );
  return { beds, paths, selected, features, kept, gravel, crowns, clips };
}
// Restrict the engine's fallback as well as its first choices. These are
// candidates, never a substitute for the regional pack or its site checks.
const palettes: Record<string, [string, string, string]> = {
  formal: ['prairie-dropseed', 'foxglove-beardtongue', ''],
  'colonial-garden': ['wild-strawberry', 'wild-bergamot blackeyed-susan', ''],
  'dutch-garden': ['prairie-alumroot', 'marsh-blazing-star orange-coneflower', ''],
  'islamic-garden': ['pennsylvania-sedge', 'woodland-phlox wild-geranium', ''],
  'chahar-bagh': ['prairie-dropseed', 'wild-bergamot marsh-blazing-star', ''],
  'knot-garden': ['wild-strawberry', 'common-blue-violet', ''],
  parterre: ['prairie-alumroot', 'woodland-phlox', ''],
  potager: ['wild-strawberry', 'black-raspberry', ''],
  'kitchen-garden': ['wild-strawberry', 'black-raspberry', ''],
  'herb-garden': ['wild-bergamot', 'virginia-mountain-mint wild-mint', ''],
  'cutting-garden': ['marsh-blazing-star', 'orange-coneflower smooth-aster', ''],
  'courtyard-garden': [
    'wild-strawberry common-blue-violet',
    'woodland-phlox prairie-alumroot wild-geranium',
    '',
  ],
  meadow: [
    'prairie-dropseed june-grass canada-wildrye bluejoint',
    'wild-strawberry prairie-smoke blackeyed-susan golden-alexanders',
    '',
  ],
  'prairie-garden': [
    'switchgrass little-bluestem bluejoint',
    'marsh-blazing-star wild-bergamot showy-goldenrod orange-coneflower common-milkweed culvers-root sky-blue-aster',
    'rattlesnake-master',
  ],
  'new-perennial-planting': [
    'prairie-dropseed fox-sedge',
    'rattlesnake-master foxglove-beardtongue culvers-root orange-coneflower smooth-aster',
    'marsh-blazing-star wild-columbine',
  ],
  'cottage-garden': [
    'orange-coneflower wild-strawberry common-blue-violet',
    'wild-bergamot blackeyed-susan orange-coneflower marsh-blazing-star',
    'marsh-blazing-star',
  ],
  'mixed-planting': [
    'prairie-dropseed pennsylvania-sedge canada-wildrye',
    'wild-bergamot marsh-blazing-star orange-coneflower golden-alexanders wild-strawberry',
    'marsh-blazing-star',
  ],
  woodland: [
    'pennsylvania-sedge wild-ginger bristleleaf-sedge',
    'woodland-phlox solomons-seal wild-geranium zigzag-goldenrod big-leaved-aster sensitive-fern',
    'trout-lily',
  ],
  'shade-garden': [
    'christmas-fern cinnamon-fern wild-ginger bristleleaf-sedge pennsylvania-sedge',
    'christmas-fern pennsylvania-sedge marginal-woodfern pennsylvania-sedge',
    'trout-lily',
  ],
  'wildlife-garden': [
    'canada-wildrye fox-sedge prairie-dropseed',
    'common-milkweed wild-bergamot virginia-mountain-mint showy-goldenrod wild-strawberry golden-alexanders',
    'wild-columbine',
  ],
  'gravel-garden': [
    'june-grass little-bluestem',
    'prairie-smoke prairie-alumroot hairy-beardtongue prairie-dropseed',
    '',
  ],
};
export function proposeStyle(
  p: Project,
  ctx: EngineContext,
  id: string,
  scope: string,
  seed: number,
) {
  const card = gardenStyles.find((c) => c.id === id);
  const base = ctx.styles?.['oudolf-meadow'];
  const recipe = recipeFor(p, id);
  if (!card || !base || !recipe || !Number.isSafeInteger(seed) || seed < 0) return null;
  const layout = outline(p, ctx, card, scope, seed);
  if (!layout) return null;
  const { beds, paths, selected, kept, features } = layout;
  if (p.site.defaults.noCare) {
    layout.crowns = [];
    layout.clips = [];
    for (const path of paths) if (path.kind === 'mown') path.kind = 'mulch';
  }
  const commands: Command[] = features.map((object) => ({ type: 'placeObject', object }));
  if (selected) commands.push({ type: 'removeItem', id: selected.id });
  for (const bed of beds) commands.push({ type: 'addBed', bed });
  if (layout.gravel.length)
    commands.push({
      type: 'setSiteFact',
      fact: 'hardscape',
      value: [...p.site.hardscape, ...layout.gravel],
    });
  for (const [i, { at, speciesId }] of layout.crowns.entries())
    commands.push({ type: 'placePlant', speciesId, at, id: beds[0]!.id + '-crown-' + i });
  for (const [i, { at, speciesId, diameter }] of layout.clips.entries())
    commands.push({
      type: 'placePlant',
      id: beds[0]!.id + '-clip-' + i,
      speciesId,
      at,
      crownDiameter: diameter,
    });
  for (const path of paths)
    for (const [j, [x, y]] of path.line.slice(1).entries()) {
      const [a, b] = path.line[j]!;
      commands.push({
        type: 'placeObject',
        object: {
          id: `${path.id}-${j}`,
          typeId: path.kind === 'stones' ? 'stepping-stones' : `${path.kind}-path`,
          at: [(x + a) / 2, (y + b) / 2],
          rotation: Math.atan2(b - y, x - a),
          params: { length: Math.hypot(x - a, y - b), depth: path.width },
        },
      });
    }
  if (p.site.defaults.noCare) {
    const built = executeAll(p, commands, ctx);
    if (!built.ok) return null;
    const plan = planNoCare(
      built.project,
      ctx,
      beds.map((b) => b.id),
      undefined,
      id,
      seed,
    );
    const chosen = [
      ...new Set(
        plan.cmds.flatMap((c) =>
          c.type === 'fillMatrix' || c.type === 'scatter'
            ? [c.type === 'fillMatrix' ? c.fill.speciesId : c.speciesId]
            : [],
        ),
      ),
    ];
    const note = incompleteSite(p.site.defaults)
      ? tentativeCare
      : plan.gaps
        ? 'No match in our data for this site yet' + (chosen.length ? ' in some areas.' : '.')
        : !careStyles(p, ctx, scope).includes(id)
          ? `${card.name} layout only. Too few matching plants here.`
          : `${card.name} · ${chosen.length} native species${id === 'woodland' ? ' · Understory only' : ''}`;
    const cover = plan.cmds.find((c) => c.type === 'fillMatrix');
    return {
      commands: [...commands, ...plan.cmds],
      layout,
      note:
        cover?.type === 'fillMatrix' && !plan.gaps && !incompleteSite(p.site.defaults)
          ? `${note} · ${ctx.species[cover.fill.speciesId]!.commonName} ground cover`
          : note,
      care: {
        checked: careChecked,
        chosen: chosen.map((id) => ({ id, ...careEvidence[id] })),
        missingData: Object.keys(ctx.species).filter((id) => !Object.hasOwn(careEvidence, id)),
        notSelected: Object.keys(careEvidence).filter((id) => !chosen.includes(id)),
      },
    };
  }
  const shade = id === 'shade-garden' || id === 'woodland';
  // Keep the native understory even when the optional ornamental palette is on.
  // Single-species ornamental drifts are sampled as isolated specimens in 3D.
  const crops =
    p.options.includeNonNative && id !== 'shade-garden' && !card.roles.drift
      ? (cropRoles[id] ?? []).filter((sid) => ctx.cultivated?.[sid])
      : [];
  const palette =
    palettes[id] ??
    (card.roles.matrix && card.roles.drift
      ? [card.roles.matrix.join(' '), card.roles.drift.join(' '), '']
      : undefined);
  const [matrixSpecies, pool, scatterSpecies] = palette
    ? palette.map((list) => list.split(' ').filter(Boolean))
    : [card.roles.floor ?? [], Object.values(card.roles).flat(), []];
  const ids = new Set([...matrixSpecies!, ...pool!, ...scatterSpecies!]);
  const eligible = Object.entries(ctx.species).filter(
    ([sid, t]) =>
      ids.has(sid) &&
      t.regionNative &&
      t.lightLevels?.length &&
      t.waterLevels?.length &&
      (!shade || t.lightLevels.includes('shade')) &&
      (card.family !== 'mineral' || t.waterLevels.includes('dry')) &&
      (card.family !== 'water' || t.waterLevels.includes('wet')),
  );
  const plantingContext = { ...ctx, species: Object.fromEntries(eligible) };
  const matrix =
    id === 'cottage-garden'
      ? 0.55
      : id === 'shade-garden'
        ? 0.7
        : id === 'meadow'
          ? 0.91
          : id === 'prairie-garden'
            ? 0.84
            : card.rules.matrixPct / 100;
  const woody = 0;
  const style: typeof base = {
    ...base,
    id,
    drifts: {
      ...base.drifts,
      shape:
        id === 'new-perennial-planting'
          ? 'bands'
          : id === 'prairie-garden'
            ? 'ribbons'
            : 'clusters',
    },
    fractions: { ...base.fractions, matrix, woody, drifts: 1 - matrix - woody },
    matrixSpecies: matrixSpecies!,
    scatterSpecies: scatterSpecies!,
    pools: [{ ...base.pools[0]!, species: pool! }],
  };
  const g = p.planting;
  const draft = {
    ...p,
    seed,
    planting: {
      ...g,
      beds: [...g.beds.filter((b) => b !== selected), ...beds],
      paths: [...g.paths, ...paths],
    },
  };
  // Give each sweep a dominant species. Restrict the candidate list, not the
  // engine's light, soil or sight-line checks.
  const sweeps: Record<string, string[]> = {
    'shade-garden': ['wild-ginger'],
    'mediterranean-garden': [
      'prairie-smoke',
      'prairie-alumroot',
      'june-grass',
      'little-bluestem',
      'prairie-smoke',
      'prairie-alumroot',
    ],
    'tropical-garden': ['cinnamon-fern', 'big-leaved-aster', 'sensitive-fern', 'cinnamon-fern'],
    'new-perennial-planting': [
      'prairie-dropseed',
      'rattlesnake-master',
      'culvers-root',
      'prairie-dropseed',
      'prairie-dropseed',
      'rattlesnake-master',
    ],
  };
  const ordered = ['axis', 'pattern', 'grid'].includes(card.family);
  const rhythm = ordered ? [...matrixSpecies!, ...pool!] : sweeps[id];
  const generated = beds.flatMap<Command>((bed, i) => {
    if (id === 'kitchen-garden' && !p.options.includeNonNative)
      return plantRows(ctx, id, bed, i, true);
    if (p.options.includeNonNative && rowStyles.has(id)) return plantRows(ctx, id, bed, i);
    if ((id === 'formal' || id === 'topiary') && crops.length >= 2) {
      // Repeat clipped pairs across the axis instead of putting a full-sized tree in one quadrant.
      const [x, y, r, b] = bbox(bed.polygon);
      const patch = shapeOf(bed.polygon);
      const marks = id === 'formal' ? [0.5] : [0.24, 0.5, 0.76];
      return marks.flatMap<Command>((f, j) => {
        const at: Vec2 = [(x + r) / 2, y + (b - y) * f];
        const speciesId = crops[j % 2]!;
        const radius = ctx.cultivated![speciesId]!.spacing / 2;
        if (
          area(difference(disk(at, radius), patch)) > 0.001 ||
          layout.clips.some(
            (c) => Math.hypot(c.at[0] - at[0], c.at[1] - at[1]) < radius + c.diameter / 2,
          )
        )
          return [];
        return [{ type: 'placePlant', at, speciesId, id: `${bed.id}-trim-${j}` }];
      });
    }
    const crop =
      id === 'mediterranean-garden' &&
      p.options.includeNonNative &&
      i % 4 >= 2 &&
      ctx.cultivated?.['lavandula-angustifolia']
        ? 'lavandula-angustifolia'
        : crops[i % crops.length];
    if (crop) {
      const t = ctx.cultivated![crop]!;
      if (t.unit === 'tree' || t.unit === 'shrub') {
        const at = bed.polygon.reduce<Vec2>(
          (v, q) => [v[0] + q[0] / bed.polygon.length, v[1] + q[1] / bed.polygon.length],
          [0, 0],
        );
        return [
          {
            type: 'placePlant' as const,
            id: bed.id + (id === 'espalier' ? '-espalier' : '-specimen'),
            at,
            speciesId: crop,
          },
        ];
      }
      return [
        { type: 'drawDrift' as const, id: bed.id + '-crop', polygon: bed.polygon, speciesId: crop },
      ];
    }
    const dominant = rhythm?.[(ordered ? Math.floor(i / 2) : i) % rhythm.length];
    return planStyle(
      draft,
      (ordered || id === 'mediterranean-garden') && dominant && plantingContext.species[dominant]
        ? { ...plantingContext, species: { [dominant]: plantingContext.species[dominant]! } }
        : plantingContext,
      dominant
        ? {
            ...style,
            matrixSpecies: [dominant, ...style.matrixSpecies],
            fractions: {
              ...style.fractions,
              matrix: id === 'shade-garden' ? 0.7 : 0.86,
              drifts: id === 'shade-garden' ? 0.3 : 0.14,
            },
          }
        : style,
      [bed.id],
      {
        compact: true,
        layered: id === 'mixed-planting' || id === 'courtyard-garden' || id === 'cottage-garden',
        matrixSpacingCap:
          id === 'cottage-garden' ? 0.31 : id === 'shade-garden' ? 0.255 : undefined,
        strictSoil: true,
        upkeep: id === 'cottage-garden' ? 'high' : 'medium',
        drought: id === 'gravel-garden',
      },
    ).cmds;
  });
  if (
    (recipe.water &&
      ['water-garden', 'moorish-garden'].includes(id) &&
      !features.some((f) => f.typeId === 'water-channel')) ||
    (id === 'rosarium' && !layout.crowns.length) ||
    !generated.length ||
    (id === 'knot-garden' && !layout.clips.length)
  )
    return null;
  commands.push(...generated);
  return {
    commands,
    note: `${card.name}: ${kept}% open ground kept · ${beds.length} new bed${beds.length === 1 ? '' : 's'} · ${paths.length ? (recipe.surface === 'mown' ? 'mown path' : recipe.surface === 'mulch' ? 'woodchip path' : recipe.surface === 'stones' ? 'stepping stones' : layout.gravel.length ? 'gravel ground' : 'gravel path') : 'no new path'}`,
    layout,
  };
}
