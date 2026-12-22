import { fmtLen, type UnitSystem } from '../core/units';
import {
  area,
  bbox,
  compute,
  disk,
  intersection,
  objectFootprint,
  pointOnSurface,
  ringToVecs,
  shapeOf,
  type Shape,
} from '@fstg/engine';
import { species, objects } from '@fstg/region-us-mi-se';
import type { Project, Vec2 } from '@fstg/schemas';
import type { Session } from '../core/session';
import type { AiData, PlanDiff } from '../core/ai';
import { itemPoints, locate } from '../core/edit';
import { plantKey, type KeyEntry } from '../core/key';
import { driftPath, matrixPlugs } from '../core/sketch';
import { rectPoly } from '../core/projectFile';
import { months, monthState } from '../core/seasons';
import { catalog } from './review';
import { winterState, inkSpot, type Cone } from '../core/winter';
import { winterMark, drawCone } from '../core/ink';

type Plan = Pick<Session, 'project' | 'report'>;
type Rect = { x: number; y: number; w: number; h: number };
export type PlanView = {
  view?: 'whole' | 'bed' | 'rect' | 'month' | 'winter-ink';
  bed?: number;
  rect?: Rect;
  month?: number;
};
export type Perspective = {
  vantage:
    | 'front-door'
    | 'street'
    | 'back-patio'
    | 'house-rear'
    | 'overhead'
    | { x: number; y: number; heading: number };
  month?: number;
  plantAge?: 'year1' | 'year3' | 'mature';
};
const byId = new Map(species.map((s) => [s.id, s]));
const ink = '#3a3530';
const paper = '#f8f3e7';
function frame(points: Vec2[], pad: number): Rect {
  const [x, y, r, b] = bbox(points);
  return { x: x - pad, y: y - pad, w: r - x + 2 * pad, h: b - y + 2 * pad };
}
export function affected(before: Project, after: Project, diff: PlanDiff) {
  const pts: Vec2[] = [];
  for (const p of [before, after])
    for (const id of [...diff.added, ...diff.removed, ...diff.changed]) {
      const loc = locate(p, id);
      const o = p.objects.find((o) => o.id === id);
      if (o)
        pts.push(
          ...objectFootprint(
            o,
            objects.find((t) => t.id === o.typeId),
          ),
        );
      else if (loc?.where === 'planting') pts.push(...itemPoints(loc.item));
    }
  return frame(pts.length ? pts : [...before.site.lot, ...after.site.lot], 2);
}
export function encode(canvas: HTMLCanvasElement) {
  for (;;) {
    const data = canvas.toDataURL('image/png').split(',')[1];
    if (!data) throw Error('Cannot encode picture');
    if (data.length <= 800000)
      return {
        type: 'image' as const,
        mimeType: 'image/png' as const,
        data,
        width: canvas.width,
        height: canvas.height,
      };
    if (Math.max(canvas.width, canvas.height) <= 256) throw Error('Picture too large');
    const small = document.createElement('canvas');
    small.width = Math.max(1, Math.floor(canvas.width * 0.74));
    small.height = Math.max(1, Math.floor(canvas.height * 0.74));
    small.getContext('2d')!.drawImage(canvas, 0, 0, small.width, small.height);
    canvas = small;
  }
}
// Rebuild only from local geometry and public plant colours. Never copy the editor,
// a backdrop, user labels, notes, project metadata or private plant identifiers.
export function drawPlan(
  { project: p, report }: Plan,
  ctx: AiData['ctx'],
  { bed, rect, month, view }: PlanView = {},
  canvas = document.createElement('canvas'),
  cone?: Cone,
  units: UnitSystem = 'm',
  comparison?: { key: KeyEntry[]; pins: string[] },
) {
  const winter = view === 'winter-ink';
  const c = compute(p, ctx);
  const box =
    rect ??
    frame(
      bed
        ? p.planting.beds[bed - 1]!.polygon
        : [
            ...p.site.lot,
            ...(p.site.rightOfWay ?? []),
            ...(winter ? [] : c.trees.flatMap((t) => disk(t.at, t.crown / 2).flatMap(ringToVecs))),
          ],
      comparison ? 0.1 : 0.6,
    );
  const { x, y, w, h } = box;
  const clip = shapeOf(rectPoly(x, y, w, h));
  const k = 1200 / Math.max(w, h);
  canvas.width = Math.ceil(w * k) + 32;
  canvas.height = Math.ceil(h * k) + (comparison ? 32 : 76);
  const g = canvas.getContext('2d')!;
  g.fillStyle = winter ? '#fafaf5' : paper;
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = ink;
  g.font = winter ? 'italic 27px "Xanh Mono",serif' : 'bold 23px sans-serif';
  const dimensions = `${fmtLen(w, units)} × ${fmtLen(h, units)}`;
  if (winter) canvas.setAttribute?.('aria-label', `January plan · ${dimensions}`);
  if (!comparison)
    g.fillText(
      `${winter ? 'January · Winter ink' : month ? months[month - 1] : 'Garden plan'}    ${dimensions}    ↑ N`,
      16,
      38,
      canvas.width - 32,
    );
  g.translate(16, comparison ? 16 : 60);
  g.scale(k, k);
  g.translate(-x, -y);
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  function paint(shape: Shape, fill: string, stroke = ink, width = 1) {
    g.beginPath();
    for (const ring of shape) {
      ringToVecs(ring).forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b)));
      g.closePath();
    }
    g.fillStyle = fill;
    g.fill('evenodd');
    g.lineWidth = width / k;
    g.strokeStyle = stroke;
    g.stroke();
  }
  function label([a, b]: Vec2, text: string) {
    g.save();
    g.translate(a, b);
    g.scale(1 / k, 1 / k);
    g.fillStyle = ink;
    g.beginPath();
    g.arc(0, 0, 21, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = paper;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = 'bold 21px sans-serif';
    g.fillText(text, 0, 1);
    g.restore();
  }
  const winterLabels: { at: Vec2; text: string }[] = [];
  if (winter) {
    g.save();
    g.beginPath();
    p.site.lot.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b)));
    g.closePath();
    g.clip();
  }
  paint(c.region, winter ? '#e6edf0' : '#dce6be');
  paint(c.hard, winter ? '#cbd1d2' : '#d3c9b8');
  paint(c.house, winter ? '#aca39b' : '#998778');
  paint(c.beds, winter ? '#fffdf7' : '#edd7b7');
  paint(c.rain, '#b9d6df');
  paint(c.pathUnion, '#ddd1bc');
  const marks: Vec2[] = [];
  const key = new Map((comparison?.key ?? plantKey(p, report.totals, byId)).map((e) => [e.id, e]));
  const legend = new Map<string, object>();
  const groups: { plant: string; bounds: number[]; countInGroup: number }[] = [];
  function plant(id: string, shape: Shape, count: number, canopy = false, centre?: Vec2) {
    if (winter && !count) return;
    const visible = intersection(shape, clip);
    if (!visible.length) return;
    const s = byId.get(id);
    const entry = catalog.get(id);
    const state = month ? monthState(s, month) : 'plan';
    const colour =
      {
        plan: key.get(id)?.colour ?? s?.render.summerColour,
        bloom: s?.bloom.colour,
        green: s?.render.summerColour,
        standing: s?.appearance.winterColour ?? '#b89b65',
        resting: '#d5c6b6',
        unknown: '#eeeae1',
      }[state] ?? '#eeeae1';
    const plant = entry?.id ?? 'unknown';
    legend.set(plant, {
      plant,
      colour,
      state,
      toxicity: entry?.toxicity ?? 'Not checked',
      cautions: entry?.cautions ?? 'unknown',
    });
    groups.push({ plant, bounds: bbox(visible.flatMap(ringToVecs)), countInGroup: count });
    if (winter) {
      const evidence = winterState(s);
      const unknown = evidence === 'unknown';
      const { at, clearance } = centre ? { at: centre, clearance: Infinity } : inkSpot(shape);
      marks.push(at);
      Object.assign(legend.get(plant)!, {
        state: evidence,
        colour: unknown ? '#546675' : evidence === 'collapsed' ? '#82929a' : '#29363c',
      });
      g.save();
      if (!centre) {
        paint(shape, 'transparent', '#9aafba88', 1);
        g.clip('evenodd');
        // A light ink hatch follows standing grasses, not unknown or flattened patches.
        // Keep one dark key symbol (and one counted mark) per group.
        if (s?.form.kind === 'grass' && evidence === 'seedheads') {
          g.strokeStyle = '#53637599';
          g.lineWidth = 1.2 / k;
          g.beginPath();
          for (const [x, y] of matrixPlugs(visible, Math.max(0.55, 12 / k))) {
            const lean = 0.1 * Math.sin(x * 14 + y);
            g.moveTo(x - 0.18, y - 0.14);
            g.lineTo(x, y + 0.19);
            g.lineTo(x + lean, y - 0.24);
            g.moveTo(x, y + 0.19);
            g.lineTo(x + 0.19, y - 0.12);
          }
          g.stroke();
        }
      }
      winterMark(
        g,
        s,
        at,
        Math.min((canopy ? 32 : centre ? 15 : 27) / k, Math.max(0.01, clearance)),
      );
      g.restore();
      return;
    }
    g.globalAlpha = canopy ? 0.24 : 1;
    paint(shape, colour, canopy ? '#365631' : '#594d45', canopy ? 3 : 1.3);
    g.globalAlpha = 1;
  }
  for (const m of [...c.matrix, ...c.drifts]) {
    if (!comparison) {
      plant(m.speciesId, m.shape, m.count);
      continue;
    }
    if (!m.count || !intersection(m.shape, clip).length) continue;
    const e = key.get(m.speciesId)!;
    groups.push({
      plant: m.speciesId,
      bounds: bbox(m.shape.flatMap(ringToVecs)),
      countInGroup: m.count,
    });
    if ('density' in m && typeof m.density === 'number') {
      paint(m.shape, e.colour, e.edge, 2);
      g.save();
      g.clip('evenodd');
      g.beginPath();
      const step = 1 / Math.sqrt(m.density),
        r = step * 0.37;
      if (m.count < 2500)
        for (const [a, b] of matrixPlugs(m.shape, step)) {
          g.moveTo(a - r, b);
          g.quadraticCurveTo(a, b, a, b + r);
          g.lineTo(a, b - r);
          g.moveTo(a, b + r);
          g.quadraticCurveTo(a, b, a + r, b - 0.4 * r);
        }
      g.strokeStyle = e.edge;
      g.lineWidth = 3 / k;
      g.lineCap = 'round';
      g.stroke();
      g.restore();
    } else {
      const path = new Path2D(driftPath(p.planting.drifts[m.index]!.polygon, 0.55));
      g.fillStyle = e.colour;
      g.fill(path);
      g.strokeStyle = e.edge;
      g.lineWidth = 4 / k;
      g.stroke(path);
    }
  }
  for (const q of [...c.points, ...c.shrubs])
    plant(
      q.speciesId,
      disk(
        q.at,
        Math.max(
          4 / k,
          q.id.startsWith('rhythm-group-')
            ? (byId.get(q.speciesId)?.size.spacing ?? 0.4) * 0.48
            : (byId.get(q.speciesId)?.size.spread ?? 0.4) * (q.kind === 'woody' ? 0.5 : 0.25),
        ),
      ),
      1,
      false,
      q.at,
    );
  for (const t of c.trees) plant(t.speciesId ?? '', disk(t.at, t.crown / 2), 1, true, t.at);
  if (comparison) {
    canvas.dataset.groups = JSON.stringify(groups);
    canvas.dataset.pins = String(comparison.pins.length);
    for (const id of comparison.pins) {
      const patch = [...c.drifts, ...c.matrix].find((d) => d.id === id);
      const at = patch
        ? pointOnSurface(patch.shape)
        : [...c.points, ...c.shrubs, ...c.trees].find((pt) => pt.id === id)?.at;
      if (!at) continue;
      g.save();
      g.translate(...at);
      g.scale(4 / k, 4 / k);
      g.beginPath();
      g.arc(0, 0, 11, 0, 2 * Math.PI);
      g.fillStyle = ink;
      g.fill();
      g.strokeStyle = paper;
      g.lineWidth = 1;
      g.stroke();
      g.rotate(0.45);
      g.fillStyle = paper;
      g.fill(new Path2D('M-4 -6H4L3 -4V0L6 2H1L0 8L-1 2H-6L-3 0V-4Z'));
      g.restore();
    }
  }
  const beds: number[] = [];
  p.planting.beds.forEach((b, i) => {
    const portion = intersection(shapeOf(b.polygon), clip);
    if (!area(portion)) return;
    beds.push(i + 1);
    paint(shapeOf(b.polygon), 'transparent', ink, 2);
    if (!comparison && area(portion) * k * k > 2000) {
      let at = pointOnSurface(portion);
      if (winter) {
        const [left, top, right] = bbox(portion.flatMap(ringToVecs));
        at = [
          Math.min(right - 22 / k, Math.max(x + 23 / k, left + 23 / k)),
          Math.max(y + 23 / k, top - 24 / k),
        ];
        for (const m of marks)
          if (Math.hypot(m[0] - at[0], m[1] - at[1]) * k < 52)
            at = [Math.min(right - 22 / k, at[0] + 52 / k), at[1]];
      }
      if (winter) winterLabels.push({ at, text: String(i + 1).padStart(2, '0') });
      else label(at, String(i + 1).padStart(2, '0'));
    }
  });
  const fixtures = c.objects
    .filter((o) => intersection(o.shape, clip).length)
    .map((o) => {
      paint(o.shape, '#d1a93a', ink, 3);
      return {
        kind: objects.find((t) => t.id === o.typeId)?.id ?? 'unknown',
        bounds: bbox(o.shape.flatMap(ringToVecs)),
      };
    });
  if (winter && cone)
    drawCone(g, cone, Math.hypot(w, h) + Math.hypot(x - cone.at[0], y - cone.at[1]), k);
  if (winter) {
    g.restore();
    for (const l of winterLabels) label(l.at, l.text);
    canvas.dataset.marks = String(marks.length);
  }
  const caption = `${month ? months[month - 1] : 'Plan'}, north up. ${w.toFixed(2)} × ${h.toFixed(2)} m. Beds: ${beds.join(', ') || 'none'}. Dark circles: bed numbers. Brown: house. Gold with dark outlines: objects. ${month ? 'Cream: unknown, beige: resting. Other colours follow bloom, foliage or winter interest.' : 'Plant colours match the plan key.'}`;
  return {
    caption: winter
      ? 'Winter ink, January estimates. North up. Dark: recorded structure including bare branches. Pale trace: collapsed. Dotted: no winter record yet. One mark per plant or planted group.'
      : caption,
    summary: {
      rect: box,
      beds,
      legend: [...legend.values()],
      groups,
      fixtures,
      boundsOrder:
        'west,north,east,south in local metres; counts are for entire intersecting groups',
    },
  };
}
export function picture(
  plan: Plan,
  ctx: AiData['ctx'],
  view: PlanView = {},
  units: UnitSystem = 'm',
) {
  const canvas = document.createElement('canvas');
  const info = drawPlan(plan, ctx, view, canvas, undefined, units);
  return { ...info, image: encode(canvas) };
}
export async function perspective(plan: Plan, ctx: AiData['ctx'], options: Perspective) {
  const { still } = await import('./still');
  const { canvas, season, position } = still(plan.project, options);
  const image = encode(canvas);
  const { summary } = drawPlan(plan, ctx, { month: options.month ?? 7 });
  return {
    image,
    summary: { ...summary, position },
    caption: `${typeof options.vantage === 'string' ? options.vantage : 'Custom'} estimate, ${months[(options.month ?? 7) - 1]} shown as ${season}, ${options.plantAge ?? 'year3'}. Perspective, metres. Whole-site context (including obscured beds): ${summary.beds.join(', ') || 'none'}. Plant forms are illustrative; use the month legend for recorded states.`,
  };
}
