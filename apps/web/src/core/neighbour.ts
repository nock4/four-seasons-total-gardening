import {
  bbox,
  bufferLine,
  compute,
  contains,
  difference,
  distanceToLine,
  intersection,
  area,
  outerRings,
  shapeOf,
  pointOnSurface,
  union,
  type EngineContext,
} from '@fstg/engine';
import { species } from '@fstg/region-us-mi-se';
import records from '@fstg/region-us-mi-se/rules/municipal.json';
import type { Project, Command, Vec2 } from '@fstg/schemas';
import { plantFit, spotConditions } from './plants';
export const cities = records.map((r) =>
  r.sourceType === 'guidance'
    ? {
        ...r,
        height: `City guidance says ${r.height.startsWith('Keep ') ? 'to ' : ''}${r.height[0]!.toLowerCase()}${r.height.slice(1)}`,
      }
    : r,
);
export const advice = 'This is not legal advice. Check the current ordinance or call your city.';
export const unchecked = 'Not checked yet — check with your city.';
export const rulesFor = (name: string) => cities.find((r) => r.city === name);
export const references = {
  'Nassauer (1995)': 'https://doi.org/10.3368/lj.14.2.161',
  'Wild Ones': 'https://wildones.org/cues-to-care-the-language-of-neighborly-landscaping',
  'Master Gardeners': 'https://mgnv.org/sustainable-landscaping/cues-to-care',
};
// These preferences stay out of project exports and links. Only a listed city can reach a review.
export function preferences(p: Project) {
  const key = `fstg.neighbour.${p.id}.`;
  return {
    key,
    city: rulesFor(globalThis.localStorage?.getItem(key + 'city') ?? ''),
    limit: Number(globalThis.localStorage?.getItem(key + 'limit')) || 0,
  };
}
function street(p: Project): Vec2[] {
  const [x, , r, y] = bbox(p.site.lot);
  return (
    p.site.roadEdge ??
    p.site.hardscape.find((h) => h.kind === 'street')?.polygon ?? [
      [x, y],
      [r, y],
    ]
  );
}
function facing(poly: Vec2[], road: Vec2[]) {
  return poly
    .map((a, i) => {
      const b = poly[(i + 1) % poly.length]!;
      const mid: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      return {
        a,
        b,
        mid,
        d: distanceToLine(mid, road),
        length: Math.hypot(b[0] - a[0], b[1] - a[1]),
      };
    })
    .filter((e) => e.length > 0.01)
    .sort((a, b) => a.d - b.d)[0]!;
}
export function neighbourCheck(p: Project, ctx: EngineContext, opts = preferences(p)) {
  const road = street(p),
    home = p.site.house,
    c = compute(p, ctx);
  const walks = p.site.hardscape.filter((h) => h.kind === 'walk');
  const has = (...types: string[]) => p.objects.some((o) => types.includes(o.typeId));
  const fronts = p.planting.beds
    .map((b, i) => ({ bed: i + 1, edge: facing(b.polygon, road), shape: shapeOf(b.polygon) }))
    .filter(
      (b) =>
        b.edge &&
        (!home || b.edge.d <= distanceToLine(pointOnSurface(shapeOf(home.footprint)), road)),
    );
  const plants = [...c.matrix, ...c.drifts].filter((g) => g.count);
  const points = [...c.points, ...p.planting.woody];
  const rows = fronts.flatMap(({ bed, edge, shape }) => {
    const band = intersection(shape, bufferLine([edge.a, edge.b], 0.6096));
    const groups = plants.flatMap((g) => {
      const part = intersection(band, g.shape);
      return area(part) > 0 ? [{ speciesId: g.speciesId, at: pointOnSurface(part) }] : [];
    });
    return [...groups, ...points.filter((q) => contains(band, q.at))].map(({ speciesId, at }) => {
      const height = ctx.species[speciesId]?.maxHeight;
      const inches = height ? Math.round((height / 0.0254) * 10) / 10 : null;
      return {
        bed,
        speciesId,
        inches,
        over: !!(opts.limit && inches && inches > opts.limit),
        position: Math.min(1, Math.hypot(at[0] - edge.a[0], at[1] - edge.a[1]) / edge.length),
      };
    });
  });
  const trim =
    has('edging') ||
    p.planting.paths.some(
      (path) =>
        path.kind === 'mown' &&
        path.line.some(
          (pt) =>
            fronts.some((f) => distanceToLine(pt, [f.edge.a, f.edge.b]) < 1) ||
            walks.some((w) => distanceToLine(pt, w.polygon) < 1),
        ),
    );
  const door = home?.doors
    .slice()
    .sort((a, b) => distanceToLine(a.at, road) - distanceToLine(b.at, road))[0];
  const sight =
    door && walks.find((w) => distanceToLine(door.at, [...w.polygon, w.polygon[0]!]) < 0.6);
  const clear =
    sight &&
    !plants.some((g) => area(intersection(g.shape, shapeOf(sight.polygon))) > 0) &&
    !points.some((q) => contains(shapeOf(sight.polygon), q.at)) &&
    !p.objects.some((o) => contains(shapeOf(sight.polygon), o.at));
  const cues = [
    { name: 'Crisp edge', seen: trim, try: 'Add low edging' },
    {
      name: 'Path or border',
      seen:
        !!walks.length ||
        !!p.planting.paths.length ||
        has('gravel-path', 'stepping-stones', 'edging'),
      try: 'Mark a path to the door',
    },
    { name: 'Fence or low edge', seen: has('fence', 'edging'), try: 'Frame the bed with edging' },
    { name: 'Garden sign', seen: has('sign'), try: 'Add a garden sign' },
    {
      name: 'Open walk at the door',
      seen: !!clear,
      try: 'Check the view to the front door on site',
    },
  ];
  return {
    cues,
    rows,
    limitInches: opts.limit,
    streetAssumed: !p.site.roadEdge && !p.site.hardscape.some((h) => h.kind === 'street'),
    localRules: opts.city ? { ...opts.city, advice } : undefined,
    references,
  };
}
export function proposal(
  p: Project,
  ctx: EngineContext,
  index: number,
  kind: 'sign' | 'edging' | 'border',
  walk = false,
): Command[] {
  const bed = p.planting.beds[index];
  if (!bed) return [];
  const line = walk ? p.site.hardscape.find((h) => h.kind === 'walk')?.polygon : street(p);
  if (!line) return [];
  const e = facing(bed.polygon, walk ? [...line, line[0]!] : line);
  if (!e) return [];
  const id = `neat-${crypto.randomUUID()}`;
  if (kind !== 'border')
    return [
      {
        type: 'placeObject',
        object: {
          id,
          typeId: kind,
          at: e.mid,
          rotation: -Math.atan2(e.b[1] - e.a[1], e.b[0] - e.a[0]),
          ...(kind === 'edging'
            ? { params: { length: Math.max(0.3, Math.min(40, e.length)) } }
            : {}),
        },
      },
    ];
  const c = compute(p, ctx);
  const mask = shapeOf(bed.polygon);
  const band = intersection(mask, bufferLine([e.a, e.b], 0.6));
  const free = difference(band, union([...c.drifts.map((g) => g.shape), c.hard]));
  const polygon = outerRings(free).sort((a, b) => area(shapeOf(b)) - area(shapeOf(a)))[0];
  if (!polygon || area(shapeOf(polygon)) < 0.4 || area(difference(shapeOf(polygon), free)) > 0.001)
    return [];
  const fits = species.filter(
    (s) =>
      s.form.unit === 'plug' &&
      s.nativity.regionNative &&
      !s.toxic.toxic &&
      !s.cautions?.length &&
      s.size.height > 0 &&
      plantFit(s, spotConditions(p, pointOnSurface(shapeOf(polygon)))).level !== 'poor',
  );
  const low = fits
    .sort((a, b) => a.size.maxHeight - b.size.maxHeight)
    .find((s) => ctx.species[s.id]!.maxHeight <= 0.46);
  if (!low) return [];
  const commands: Command[] = [{ type: 'drawDrift', id, polygon, speciesId: low.id }];
  if (!c.matrix.some((g) => area(intersection(mask, g.shape)))) {
    const middle = fits.find((s) => s.size.height > 0.46 && s.size.height < 1.1);
    if (middle)
      commands.push({
        type: 'fillMatrix',
        fill: { id: `${id}-fill`, polygon: bed.polygon, speciesId: middle.id },
      });
  }
  return commands;
}
