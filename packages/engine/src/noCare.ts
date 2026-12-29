import type { Command, Project, Vec2 } from '@fstg/schemas';
import type { SpeciesTraits, EngineContext } from './traits';
import {
  area,
  bbox,
  contains,
  difference,
  intersection,
  outerRings,
  pointOnSurface,
  ringToVecs,
  shapeOf,
  union,
  type Shape,
} from './geom';
import { conditionsAt, fitsHere } from './check';
import { compute } from './compute';

// Reviewed subset, not a deduction from missing maintenance flags. NC Extension's
// Low maintenance + clumping (or slow cover), site, width and culture notes.
// Restrict to the overlap with the regional pack. Wet species only where the
// ground itself stays wet. Space at or below the documented mature width.
export const careChecked = '2026-12-28';
export const fernSoil = 'https://tnyards.utk.edu/osmunda-cinnamomea-osmundastrum-cinnamomeum';
function profile(slug: string, width: number, why: string) {
  return { url: `https://plants.ces.ncsu.edu/plants/${slug}/`, width, why };
}
export const careEvidence: Record<string, ReturnType<typeof profile>> = {
  'prairie-dropseed': profile(
    'sporobolus-heterolepis',
    0.762,
    'Drought-tolerant clumps that rarely self-seed.',
  ),
  'little-bluestem': profile('schizachyrium-scoparium', 0.61, 'Upright clumps for dry sun.'),
  'grays-sedge': profile('carex-grayi', 0.43, 'Clumps for ground that stays wet.'),
  'swamp-milkweed': profile('asclepias-incarnata', 0.61, 'Tall clumps for wet ground in sun.'),
  'pennsylvania-sedge': profile(
    'carex-pensylvanica',
    0.3048,
    'Slow cover for sandy shade. Leave it at its natural height.',
  ),
  'christmas-fern': profile(
    'polystichum-acrostichoides',
    0.4572,
    'Evergreen clumps for moist shade.',
  ),
  'marginal-woodfern': profile(
    'dryopteris-marginalis',
    0.61,
    'A single crown that stays in place in shade.',
  ),
  'cinnamon-fern': profile('osmundastrum-cinnamomeum', 0.61, 'Clumps for damp shade.'),
};
export function careMatch(s: SpeciesTraits, p: Project, at: Vec2) {
  const c = conditionsAt(p, at),
    d =
      p.site.soil.find((z) => contains(shapeOf(z.polygon), at))?.drainage ??
      p.site.defaults.drainage;
  const h = c.sunHours;
  if (
    !Object.hasOwn(careEvidence, s.id) ||
    !s.regionNative ||
    !s.spreadHabit ||
    s.spreadHabit.aggressiveness === 'high' ||
    s.spreadHabit.mode === 'self-seed' ||
    !s.lightLevels?.length ||
    !s.waterLevels?.length ||
    !s.textures?.length ||
    !s.drainage?.length ||
    !s.spacing ||
    !s.spread
  )
    return -1;
  if (
    !fitsHere(s, c) ||
    (h !== undefined && !s.lightLevels.includes(h >= 6 ? 'full' : h >= 3 ? 'part' : 'shade')) ||
    (d && !s.drainage.includes(d)) ||
    (c.texture && !s.textures.includes(c.texture))
  )
    return -1;
  if (['grays-sedge', 'swamp-milkweed'].includes(s.id) && c.moisture !== 'wet') return -1;
  if (s.id === 'pennsylvania-sedge' && c.texture === 'loam') return -1;
  if (s.id === 'cinnamon-fern' && !c.moisture) return -1;
  return (
    (h === undefined ? s.lightLevels.length : 0) +
    (!c.texture ? s.textures.length : 0) +
    (!d ? s.drainage.length : 0) +
    (!c.moisture ? s.waterLevels.length : 0)
  );
}
// A matrix mask has no holes. Slice through interior rings rather than
// accidentally planting over an unmatched island inside another zone.
function pieces(g: Shape): Vec2[][] {
  if (!g.length) return [];
  const rings = outerRings(g);
  if (rings.length === g.length) return rings;
  const hole = g
    .map(ringToVecs)
    .find((r) => !rings.some((o) => o[0]?.[0] === r[0]?.[0] && o[0]?.[1] === r[0]?.[1]));
  if (!hole) return [];
  const [a, b, c, d] = bbox(g.flatMap(ringToVecs)),
    [l, , r] = bbox(hole),
    x = (l + r) / 2;
  if (x <= a || x >= c) return [];
  const half = shapeOf([
    [a, b],
    [x, b],
    [x, d],
    [a, d],
  ]);
  return [...pieces(intersection(g, half)), ...pieces(difference(g, half))];
}
export function planNoCare(
  p: Project,
  ctx: EngineContext,
  beds: string[],
  allow: (s: SpeciesTraits) => boolean = () => true,
) {
  const cmds: Command[] = [],
    notes: string[] = [],
    pl = p.planting;
  const replacing = (v: { id: string }) =>
    v.id.startsWith('nocare.') || beds.some((id) => v.id.startsWith(id + '.'));
  for (const item of [
    ...pl.lawn,
    ...[...pl.matrix, ...pl.scatter, ...pl.drifts, ...pl.woody, ...pl.plants].filter(replacing),
  ])
    cmds.push({ type: 'removeItem', id: item.id });
  pl.paths.forEach((path, index) => {
    if (path.kind === 'mown')
      cmds.push(
        { type: 'removeItem', id: path.id },
        {
          type: 'restoreItem',
          collection: 'planting.paths',
          index,
          item: { ...path, kind: 'mulch' },
        },
      );
  });
  const s = p.site;
  let parts = [shapeOf(s.lot)];
  for (const zone of [...s.soil, ...s.sun, ...s.moisture, ...pl.rainGardens, ...s.sightZones]) {
    const z = shapeOf(zone.polygon);
    parts = parts
      .flatMap((g) => [intersection(g, z), difference(g, z)])
      .filter((g) => area(g) > 0.0001);
  }
  const geom = compute(p, ctx),
    blocked = union([geom.hard, geom.pathUnion]);
  const pool = Object.values(ctx.species).filter(
    (t) => Object.hasOwn(careEvidence, t.id) && allow(t),
  );
  let gaps = 0;
  for (const polygon of parts.flatMap(pieces)) {
    const open = difference(shapeOf(polygon), blocked);
    if (area(open) < 0.01) continue;
    const at = pointOnSurface(open);
    const fits = pool
      .map((t) => ({ t, score: careMatch(t, p, at) }))
      .filter(
        ({ t, score }) =>
          score >= 0 &&
          s.sightZones.every(
            (z) => !contains(shapeOf(z.polygon), at) || t.maxHeight <= z.maxHeight,
          ),
      )
      .sort(
        (a, b) =>
          b.score - a.score ||
          Number(a.t.id === 'swamp-milkweed') - Number(b.t.id === 'swamp-milkweed') ||
          a.t.height - b.t.height,
      );
    const base = fits[0]?.t;
    if (!base) {
      gaps++;
      continue;
    }
    const width = Math.min(base.spread, careEvidence[base.id]!.width);
    const pitch = Math.min(base.spacing, width / Math.SQRT2);
    cmds.push({
      type: 'fillMatrix',
      fill: {
        id: `nocare.floor.${cmds.length}`,
        speciesId: base.id,
        polygon,
        density: 1 / pitch ** 2,
      },
    });
    const accent = fits.find(({ t, score }) => t.id !== base.id && score === fits[0]!.score)?.t;
    if (accent) {
      const points: Vec2[] = [];
      for (const bed of pl.beds.filter((b) => beds.includes(b.id))) {
        const patch = intersection(open, shapeOf(bed.polygon));
        if (area(patch) < 1) continue;
        const [x, y] = pointOnSurface(patch);
        for (const dx of [-1, 0, 1]) {
          const pt: Vec2 = [x + dx * accent.spacing, y];
          if (contains(patch, pt)) points.push(pt);
        }
      }
      if (points.length)
        cmds.push({
          type: 'scatter',
          id: `nocare.layer.${cmds.length}`,
          speciesId: accent.id,
          points,
        });
    }
    notes.push(`${base.commonName}: ${careEvidence[base.id]!.why}`);
  }
  if (gaps)
    notes.push('Some ground has no verified match. Check the site details before planting.');
  return { cmds, notes, gaps };
}
