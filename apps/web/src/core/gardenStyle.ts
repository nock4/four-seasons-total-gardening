import {
  area,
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
export const layouts: Record<string, Layout> = {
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
        [0.72, 0.53],
        [0.36, 0.59],
        [0.08, 0.47],
      ],
    ],
    walk: [
      [0.52, 0.08],
      [0.44, 0.16],
      [0.4, 0.24],
    ],
    surface: 'stones',
    width: 0.95,
    kept: [50, 72],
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
    ...[...g.beds, ...g.rainGardens, ...g.drifts, ...g.matrix, ...g.lawn]
      .filter((b) => b.id !== scope)
      .map((b) => shapeOf(b.polygon)),
    ...[...g.plants, ...g.woody].map((t) =>
      disk(t.at, Math.max(0.4, (ctx.species[t.speciesId]?.spread ?? 1) / 2)),
    ),
    ...g.scatter.flatMap((q) => q.points.map((v) => disk(v, 0.4))),
  ]);
}
export function outline(
  p: Project,
  ctx: EngineContext,
  card: GardenStyle,
  scope: string,
  seed: number,
) {
  const recipe = layouts[card.id];
  if (!recipe || !card.preview || card.fidelity < 2) return null;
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
  const offset = ((seed % 5) - 1) * 0.012;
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
  let prefix = `try-${seed.toString(36)}-`;
  while ([...used].some((id) => id.startsWith(prefix))) prefix += 'x';
  const path: GardenPath = {
    id: prefix + 'walk',
    kind: recipe.surface,
    width: Math.min(recipe.width, w * 0.12),
    line: [start],
  };
  for (const q of recipe.walk) {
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
  const route = union(paths.map((q) => bufferLine(q.line, q.width / 2)));
  let remaining = difference(
    buffer(free, -0.08),
    buffer(route, card.id === 'cottage-garden' ? 0.01 : 0.12),
  );
  const beds: Bed[] = [];
  for (const contour of recipe.masses) {
    const mass = contour.map(point);
    const pocket =
      card.id === 'shade-garden' ? shapeOf(panel(0.32, 0.235, 0.48, 0.33).map(point)) : [];
    const clipped = difference(intersection(remaining, shapeOf(mass)), pocket);
    if (hasHoles(clipped)) continue;
    for (const polygon of outerRings(clipped)) {
      if (
        !isSimple(polygon) ||
        area(shapeOf(polygon)) < 2 ||
        area(buffer(shapeOf(polygon), -0.35)) < 0.3
      )
        continue;
      beds.push({ id: prefix + beds.length, polygon, label: card.name });
    }
    remaining = difference(remaining, clipped);
  }
  if (!beds.length) return null;
  const accents: Record<string, [string, number, number][]> = {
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
            ? { diameter: 1.65 }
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
  // Split at each pocket centre: site polygons have no interior rings.
  const gravel: Project['site']['hardscape'] = [];
  if (card.id === 'gravel-garden') {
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
          [0.73, 0.32],
          [0.28, 0.445],
        ];
    for (const spot of spots)
      plant(
        point(spot),
        shade ? ['pagoda-dogwood'] : ['pagoda-dogwood', 'serviceberry', 'pawpaw', 'chokecherry'],
      );
  }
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
  const kept = Math.round(
    (100 *
      area(difference(free, union([ground, route, ...gravel.map((g) => shapeOf(g.polygon))])))) /
      area(free),
  );
  return { beds, paths, selected, features, kept, gravel, crowns };
}
// Restrict the engine's fallback as well as its first choices. These are
// candidates, never a substitute for the regional pack or its site checks.
const palettes: Record<string, [string, string, string]> = {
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
    'marginal-woodfern pennsylvania-sedge big-leaved-aster sensitive-fern wild-ginger solomons-seal',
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
  const recipe = layouts[id];
  if (!card || !base || !recipe || !Number.isSafeInteger(seed) || seed < 0) return null;
  const layout = outline(p, ctx, card, scope, seed);
  if (!layout) return null;
  const { beds, paths, selected, kept, features } = layout;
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
  const shade = id === 'shade-garden' || id === 'woodland';
  const palette = palettes[id];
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
      (id !== 'gravel-garden' || t.waterLevels.includes('dry')),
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
    'shade-garden': ['christmas-fern', 'wild-ginger', 'pennsylvania-sedge', 'marginal-woodfern'],
    'new-perennial-planting': [
      'prairie-dropseed',
      'rattlesnake-master',
      'culvers-root',
      'prairie-dropseed',
      'prairie-dropseed',
      'rattlesnake-master',
    ],
  };
  const rhythm = sweeps[id];
  const generated = beds.flatMap((bed, i) => {
    const dominant = rhythm?.[i % rhythm.length];
    return planStyle(
      draft,
      plantingContext,
      dominant
        ? {
            ...style,
            matrixSpecies: [dominant, ...style.matrixSpecies],
            fractions: { ...style.fractions, matrix: 0.86, drifts: 0.14 },
          }
        : style,
      [bed.id],
      {
        compact: true,
        layered: id === 'mixed-planting' || id === 'courtyard-garden' || id === 'cottage-garden',
        matrixSpacingCap: id === 'cottage-garden' ? 0.31 : undefined,
        strictSoil: true,
        upkeep: id === 'cottage-garden' ? 'high' : 'medium',
        drought: id === 'gravel-garden',
      },
    ).cmds;
  });
  if (!generated.length) return null;
  commands.push(...generated);
  return {
    commands,
    note: `${card.name}: ${kept}% open ground kept · ${beds.length} new bed${beds.length === 1 ? '' : 's'} · ${paths.length ? (recipe.surface === 'mown' ? 'mown path' : recipe.surface === 'mulch' ? 'woodchip path' : recipe.surface === 'stones' ? 'stepping stones' : layout.gravel.length ? 'gravel ground' : 'gravel path') : 'no new path'}`,
    layout,
  };
}
