import {
  area,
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

// Normalized planting masses, from the house out toward the street. Negative
// radii denote straight edges; the open space between masses is intentional.
type Mass = [number, number, number, number];
type Layout = {
  masses: Mass[];
  walk: Vec2[];
  surface: GardenPath['kind'];
  width: number;
  woody: number;
  kept: [number, number];
};
export const layouts: Record<string, Layout> = {
  'cottage-garden': {
    masses: [
      [0.31, 0.45, 0.18, 0.41],
      [0.68, 0.54, 0.17, 0.4],
      [0.14, 0.15, 0.13, 0.12],
    ],
    walk: [
      [0.47, 0.31],
      [0.54, 0.64],
      [0.48, 0.98],
    ],
    surface: 'stones',
    width: 0.85,
    woody: 0,
    kept: [40, 80],
  },
  'mixed-planting': {
    masses: [
      [0.17, 0.5, 0.14, 0.46],
      [0.6, 0.17, -0.29, 0.13],
      [0.86, 0.6, 0.11, 0.29],
    ],
    walk: [
      [0.52, 0.4],
      [0.7, 0.4],
      [0.7, 0.94],
    ],
    surface: 'stones',
    width: 1,
    woody: 0.25,
    kept: [35, 80],
  },
  'prairie-garden': {
    masses: [
      [0.29, 0.28, 0.29, 0.25],
      [0.63, 0.68, 0.36, 0.28],
      [0.17, 0.78, 0.15, 0.18],
    ],
    walk: [
      [0.66, 0.3],
      [0.35, 0.61],
      [0.44, 0.97],
    ],
    surface: 'gravel',
    width: 1.35,
    woody: 0,
    kept: [25, 75],
  },
  meadow: {
    masses: [[0.5, 0.49, 0.49, 0.45]],
    walk: [
      [0.32, 0.32],
      [0.28, 0.68],
      [0.63, 0.97],
    ],
    surface: 'gravel',
    width: 1.8,
    woody: 0,
    kept: [15, 60],
  },
  'new-perennial-planting': {
    masses: [
      [0.43, 0.19, 0.39, 0.14],
      [0.57, 0.5, 0.4, 0.14],
      [0.43, 0.81, 0.39, 0.14],
    ],
    walk: [
      [0.58, 0.52],
      [0.78, 0.98],
    ],
    surface: 'gravel',
    width: 1,
    woody: 0.04,
    kept: [30, 75],
  },
  woodland: {
    masses: [
      [0.24, 0.34, 0.21, 0.31],
      [0.69, 0.25, 0.28, 0.22],
      [0.74, 0.72, 0.24, 0.23],
    ],
    walk: [
      [0.41, 0.24],
      [0.59, 0.56],
      [0.21, 0.86],
    ],
    surface: 'stones',
    width: 1,
    woody: 0.35,
    kept: [30, 80],
  },
  'shade-garden': {
    masses: [
      [0.5, 0.21, 0.46, 0.16],
      [0.23, 0.55, 0.19, 0.18],
      [0.43, 0.8, 0.16, 0.14],
    ],
    walk: [
      [0.7, 0.29],
      [0.6, 0.62],
      [0.65, 0.88],
    ],
    surface: 'stones',
    width: 0.75,
    woody: 0,
    kept: [45, 85],
  },
  'wildlife-garden': {
    masses: [
      [0.15, 0.22, 0.13, 0.18],
      [0.19, 0.66, 0.15, 0.24],
      [0.51, 0.82, 0.17, 0.15],
      [0.82, 0.65, 0.14, 0.21],
    ],
    walk: [
      [0.42, 0.22],
      [0.66, 0.41],
      [0.49, 0.66],
    ],
    surface: 'gravel',
    width: 1,
    woody: 0.28,
    kept: [45, 85],
  },
  'gravel-garden': {
    masses: [
      [0.22, 0.3, 0.15, 0.13],
      [0.73, 0.42, 0.18, 0.21],
      [0.39, 0.75, 0.2, 0.13],
    ],
    walk: [
      [0.37, 0.32],
      [0.62, 0.64],
      [0.7, 0.94],
    ],
    surface: 'gravel',
    width: 2.55,
    woody: 0,
    kept: [45, 85],
  },
  'courtyard-garden': {
    masses: [
      [0.15, 0.5, -0.11, 0.45],
      [0.85, 0.5, -0.11, 0.45],
      [0.5, 0.84, -0.21, 0.11],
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
    woody: 0.18,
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
  const point = ([u, v]: Vec2): Vec2 => [left + w * u, y + depth * v];
  const start = door ?? point([0.5, 0.025]);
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
    const line = [...path.line, point(q)];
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
  let remaining = difference(buffer(free, -0.08), buffer(route, 0.12));
  const beds: Bed[] = [];
  for (const [u, v, r, h] of recipe.masses) {
    const [x, z] = point([u, v]);
    const ry = Math.abs(depth) * h;
    const mass =
      r < 0
        ? rectPoly(x + r * w, z - ry, -2 * r * w, 2 * ry)
        : Array.from({ length: 24 }, (_, j): Vec2 => {
            const a = (j * Math.PI) / 12;
            return [
              x + r * w * Math.cos(a) * (card.family === 'matrix' ? 1 + 0.12 * Math.sin(a * 3) : 1),
              z + ry * Math.sin(a),
            ];
          });
    const clipped = intersection(remaining, shapeOf(mass));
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
    ],
    'wildlife-garden': [
      ['birdbath', 0.51, 0.49],
      ['boulder', 0.58, 0.51],
    ],
    'gravel-garden': [
      ['boulder', 0.26, 0.49],
      ['boulder', 0.32, 0.52],
      ['boulder', 0.2, 0.51],
      ['boulder', 0.78, 0.73],
    ],
    'shade-garden': [['bench', 0.86, 0.49]],
    'cottage-garden': [['birdbath', 0.5, 0.86]],
    'mixed-planting': [['bench', 0.48, 0.74]],
  };
  const features: Project['objects'] = [];
  let available = difference(free, union([route, ...beds.map((b) => shapeOf(b.polygon))]));
  for (const [typeId, u, v] of accents[card.id] ?? []) {
    const obj = {
      id: prefix + 'feature-' + features.length,
      typeId,
      at: point([u, v]),
      rotation: 0,
    };
    const footprint = shapeOf(objectFootprint(obj, ctx.objects?.[typeId]));
    if (area(difference(footprint, available)) > 0.001) continue;
    features.push(obj);
    available = difference(available, footprint);
  }
  const kept = Math.round(
    (100 * area(difference(free, union([route, ...beds.map((b) => shapeOf(b.polygon))])))) /
      area(free),
  );
  return { beds, paths, kept, selected, features };
}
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
  for (const path of paths)
    for (const [j, [x, y]] of path.line.slice(1).entries()) {
      const [a, b] = path.line[j]!;
      commands.push({
        type: 'placeObject',
        object: {
          id: `${path.id}-${j}`,
          typeId: path.kind === 'stones' ? 'stepping-stones' : 'gravel-path',
          at: [(x + a) / 2, (y + b) / 2],
          rotation: Math.atan2(b - y, x - a),
          params: { length: Math.hypot(x - a, y - b), depth: path.width },
        },
      });
    }
  const matrix = card.rules.matrixPct / 100,
    woody = recipe.woody;
  const style = {
    ...base,
    id,
    fractions: { ...base.fractions, matrix, woody, drifts: 1 - matrix - woody },
    matrixSpecies: [...new Set([...(card.roles.matrix ?? []), ...base.matrixSpecies])],
    pools: [
      {
        ...base.pools[0]!,
        weight: 8,
        species: [...new Set(Object.values(card.roles).flat())].filter(
          (sid) => id !== 'woodland' || ctx.species[sid]?.unit !== 'shrub',
        ),
      },
      ...base.pools.map((pool) => ({
        ...pool,
        species: pool.species.filter(
          (sid) =>
            ctx.species[sid]?.unit === 'plug' &&
            card.family !== 'woods' &&
            card.family !== 'mineral',
        ),
      })),
    ],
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
  // Keep the engine's site checks and native fallback within the design lens.
  const eligible = Object.entries(ctx.species).filter(
    ([, s]) =>
      s.regionNative &&
      (card.family !== 'woods' || s.lightLevels?.some((l) => l !== 'full')) &&
      (card.family !== 'mineral' || s.waterLevels?.includes('dry')),
  );
  const plantingContext = { ...ctx, species: Object.fromEntries(eligible) };
  const result = planStyle(
    draft,
    plantingContext,
    style,
    beds.map((b) => b.id),
    {
      compact: true,
      layered: card.family !== 'matrix',
      strictSoil: true,
      upkeep: id === 'cottage-garden' ? 'high' : 'medium',
      drought: id === 'gravel-garden',
    },
  );
  if (!result.cmds.length) return null;
  commands.push(...result.cmds);
  return {
    commands,
    note: `${card.name}: ${kept}% open ground kept · ${beds.length} new beds · ${paths.length ? (recipe.surface === 'stones' ? 'stepping stones' : 'gravel path') : 'no new path'}`,
    layout,
  };
}
