import {
  compute,
  bbox,
  contains,
  shapeOf,
  pointOnSurface,
  ringToVecs,
  type EngineContext,
  type Shape,
} from '@fstg/engine';
import type { Project, Species, Vec2 } from '@fstg/schemas';
import { plantKey } from './key';
export function plantingRecord(p: Project, ctx: EngineContext, species: Map<string, Species>) {
  const c = compute(p, ctx);
  const key = plantKey(p, null, species);
  const beds = p.planting.beds.map((b, i) => ({
    id: b.id,
    name: `Bed ${i + 1} · ${b.label || b.id}`,
    polygon: b.polygon,
  }));
  beds.push({ id: '', name: 'Outside the beds', polygon: [] });
  const rows = beds.map((b) => ({
    ...b,
    landmark: landmark(b.polygon, p),
    groups: key.map((k) => {
      const sp = species.get(k.id);
      return {
        ...k,
        latin: sp?.scientificName ?? '',
        safety:
          sp?.toxic.toxic || sp?.cautions?.some((c) => c.kind === 'toxicity')
            ? 'Toxicity warning'
            : sp?.toxic.toxic == null
              ? 'Toxicity not checked'
              : '',
        background: false,
        points: [] as Vec2[],
        areas: [] as Vec2[][][],
        anchors: [] as Vec2[],
      };
    }),
  }));
  function add(id: string, at: Vec2, n: number, shape?: Shape, background = false) {
    const bed = rows.find((b) => b.id && contains(shapeOf(b.polygon), at)) ?? rows.at(-1)!;
    const g = bed.groups.find((k) => k.id === id)!;
    g.count += n * (g.bulb ? 3 : 1);
    if (shape) {
      g.background ||= background;
      g.areas.push(shape.map(ringToVecs));
      if (!background) g.anchors.push(at);
    } else g.points.push(at);
  }
  for (const d of [...c.matrix, ...c.drifts])
    if (d.count && d.shape.length)
      add(
        d.speciesId,
        pointOnSurface(d.shape),
        d.count,
        d.shape,
        c.matrix.some((m) => m === d),
      );
  for (const q of [...c.points, ...p.planting.woody]) add(q.speciesId, q.at, 1);
  return rows
    .map((b) => ({ ...b, groups: b.groups.filter((g) => g.count) }))
    .filter((b) => b.id || b.groups.length);
}

function landmark(poly: Vec2[], p: Project) {
  const home = p.site.house?.footprint;
  if (!poly.length || !home)
    return p.site.roadEdge
      ? 'Street on plan: ' + direction(p.site.lot, p.site.roadEdge)
      : 'Street side assumed ↓';
  return 'House ' + direction(poly, home);
}
function direction(from: Vec2[], to: Vec2[]) {
  const [a, b, c, d] = bbox(from),
    [x, y, r, t] = bbox(to);
  return ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'][
    (Math.round((Math.atan2(y + t - b - d, x + r - a - c) * 4) / Math.PI) + 8) % 8
  ];
}
