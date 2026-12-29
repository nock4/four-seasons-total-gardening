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
import { conditionsAt } from './check';
import { compute } from './compute';

import { careEvidence } from './careEvidence';
import { createRng, hashString } from './rng';
export * from './careEvidence';
export const noMatch = 'No match in our data for this site yet';
export function careMatch(s: SpeciesTraits, p: Project, at: Vec2) {
  const e = careEvidence[s.id];
  if (
    !Object.hasOwn(careEvidence, s.id) ||
    !e ||
    !s.regionNative ||
    !s.spacing ||
    !s.spread ||
    !s.spreadHabit ||
    s.spreadHabit.aggressiveness === 'high' ||
    s.spreadHabit.mode === 'self-seed'
  )
    return -1;
  const { sunHours: h, moisture, texture } = conditionsAt(p, at);
  const d =
    p.site.soil.find((z) => contains(shapeOf(z.polygon), at))?.drainage ?? p.site.defaults.drainage;
  if (
    (h !== undefined && (h < e.sun[0]! || h > e.sun[1]!)) ||
    (texture && !e.textures.includes(texture)) ||
    (d && !e.drainage.includes(d)) ||
    (moisture && !e.moisture.includes(moisture))
  )
    return -1;
  // No reviewed species spans every light, moisture or drainage regime.
  // Don't rank a narrow specialist above an unknown site.
  if (h === undefined || !d || !moisture || !texture) return -1;
  if (s.id === 'cinnamon-fern' && moisture !== 'wet' && d === 'poor') return -1;
  return 0;
}
export function incompleteSite(d: Project['site']['defaults']) {
  return d.sunHours === undefined || !d.texture || !d.moisture || !d.drainage;
}
export const tentativeCare =
  'Tentative layout only. Answer the four questions in Site details before choosing plants.';
// Recheck after site edits, including a new zone crossing an existing fill.
export function careStillFits(p: Project, ctx: EngineContext) {
  const fits = (id: string, pt: Vec2) => {
    const t = ctx.species[id];
    return !!t && careMatch(t, p, pt) >= 0;
  };
  return (
    p.planting.scatter.every(
      (sc) => !sc.id.startsWith('nocare.') || sc.points.every((pt) => fits(sc.speciesId, pt)),
    ) &&
    p.planting.matrix.every((m) => {
      if (!m.id.startsWith('nocare.')) return true;
      return siteParts(p, m.polygon).every((part) => fits(m.speciesId, pointOnSurface(part)));
    })
  );
}
export function siteParts(p: Project, polygon: Vec2[]) {
  const s = p.site;
  let parts = [shapeOf(polygon)];
  for (const zone of [
    ...s.soil,
    ...s.sun,
    ...s.moisture,
    ...p.planting.rainGardens,
    ...s.sightZones,
  ]) {
    const z = shapeOf(zone.polygon);
    parts = parts
      .flatMap((g) => [intersection(g, z), difference(g, z)])
      .filter((g) => area(g) > 0.0001);
  }
  return parts;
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
  styleId = '',
  seed = p.seed,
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
  const parts = siteParts(p, s.lot);
  const geom = compute(p, ctx),
    blocked = union([
      geom.hard,
      geom.pathUnion,
      ...geom.objects.filter((o) => o.blocks).map((o) => o.shape),
    ]);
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
    const base = fits.find(({ t }) => careEvidence[t.id]!.width)?.t;
    if (!base) {
      gaps++;
      continue;
    }
    const width = Math.min(base.spread, careEvidence[base.id]!.width!);
    const pitch = Math.min(base.spacing, width / Math.SQRT2);
    // Renderers sample the stored outline, not the computed area net of paths.
    for (const polygon of pieces(open))
      cmds.push({
        type: 'fillMatrix',
        fill: {
          id: `nocare.floor.${cmds.length}`,
          speciesId: base.id,
          polygon,
          density: 1 / pitch ** 2,
        },
      });
    const accents = fits.filter(({ t, score }) => t !== base && score === 0);
    // Repeat loose groups inside the style's beds, not on paths or between beds.
    const patches = pl.beds
      .filter((b) => beds.includes(b.id))
      .map((b) => intersection(open, shapeOf(b.polygon)))
      .filter((g) => area(g) > 0.2);
    if (!beds.length) patches.push(open);
    const taken: Vec2[] = [];
    for (const { t } of accents.sort(
      (a, b) => Number(!!careEvidence[b.t.id]!.flower) - Number(!!careEvidence[a.t.id]!.flower),
    )) {
      const points: Vec2[] = [];
      const rng = createRng(seed ^ hashString(`${styleId}/${t.id}/${cmds.length}`));
      const flower = careEvidence[t.id]!.flower;
      for (const patch of patches) {
        const [l, top, r, b] = bbox(patch.flatMap(ringToVecs));
        const groups = Math.min(
          32,
          Math.ceil(area(patch) / (flower && styleId === 'cottage-garden' ? 3 : 10)),
        );
        for (let i = 0; i < groups; i++) {
          let center: Vec2 = pointOnSurface(patch);
          for (let j = 0; j < 24; j++) {
            const q: Vec2 = [rng.range(l, r), rng.range(top, b)];
            if (contains(patch, q)) {
              center = q;
              break;
            }
          }
          const turn = rng.range(0, 2 * Math.PI);
          for (let j = 0; j < (flower ? 7 : 4); j++) {
            const a = turn + 2.4 * j,
              radius = Math.sqrt(j) * t.spacing * 0.68;
            const q: Vec2 = [center[0] + Math.cos(a) * radius, center[1] + Math.sin(a) * radius];
            if (
              !contains(patch, q) ||
              taken.some(([x, y]) => Math.hypot(x - q[0], y - q[1]) < t.spacing * 0.64)
            )
              continue;
            points.push(q);
            taken.push(q);
          }
        }
      }
      if (points.length)
        cmds.push({ type: 'scatter', id: `nocare.layer.${cmds.length}`, speciesId: t.id, points });
    }
    notes.push(`${base.commonName}: ${careEvidence[base.id]!.why}`);
  }
  if (gaps) notes.push(noMatch);
  // A failed match must not remove an existing garden.
  if (!cmds.some((c) => c.type === 'fillMatrix'))
    return { cmds: [], notes: incompleteSite(s.defaults) ? [tentativeCare] : notes, gaps };
  return { cmds, notes, gaps };
}
