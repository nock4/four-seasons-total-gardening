import { contains, pointOnSurface, shapeOf } from '@fstg/engine';
import { species } from '@fstg/region-us-mi-se';
import { michiganCaution } from './card';
import type { Project, Species, Vec2 } from '@fstg/schemas';
import {
  plantFit,
  spotConditions,
  wildlifeBadges,
  safetyNote,
  type SpotConditions,
} from './plants';

export function swapItems({ planting: p }: Project) {
  return [...p.drifts, ...p.matrix, ...p.woody, ...p.plants, ...p.scatter]
    .map((item) => ({
      id: item.id,
      speciesId: item.speciesId,
      points:
        'points' in item
          ? item.points
          : ['at' in item ? item.at : pointOnSurface(shapeOf(item.polygon))],
    }))
    .filter((x) => x.points.length);
}
export function safety(s: Species) {
  return [
    (s.toxic.toxic === true ? 'Toxic: keep away from pets and children' : 'Toxicity not checked') +
      safetyNote(s.toxic.note),
    ...(s.cautions?.map((c) => michiganCaution(c.text)) ?? []),
  ].join('. ');
}
function profile(s: Species) {
  return {
    id: s.id,
    name: s.commonName,
    shape: s.form.shape,
    height: s.size.height,
    bloom: s.bloom.months,
    badges: wildlifeBadges(s),
    safety: safety(s),
  };
}
export function rankSwaps(from: Species, pack: readonly Species[], spots: SpotConditions[]) {
  const before = profile(from);
  return pack
    .filter(
      (s) =>
        s.id !== from.id &&
        s.nativity.regionNative &&
        s.form.unit === from.form.unit &&
        !s.toxic.toxic &&
        !s.cautions?.some((c) => c.kind === 'toxicity') &&
        spots.every((c) => plantFit(s, c).level === 'good'),
    )
    .map((s) => {
      const next = profile(s);
      const shared = before.shape?.tags.find((t) => next.shape?.tags.includes(t));
      const similar =
        before.height > 0 &&
        next.height >= before.height * 0.7 &&
        next.height <= before.height * 1.3;
      const overlap = next.bloom.filter((m) => before.bloom.includes(m));
      const difference = (a: typeof before, b: typeof before) =>
        a.badges.filter((x) => !b.badges.some((y) => y.key === x.key));
      return {
        ...next,
        shared,
        similar,
        overlap,
        added: difference(next, before),
        lost: difference(before, next),
        reasons: [
          shared
            ? `Keeps the ${shared}`
            : `Different form: ${next.shape?.tags.join(' / ') ?? 'unknown'}`,
          similar ? 'Within 30% of original height' : 'Height outside 30% or unknown',
          overlap.length
            ? `Shared bloom months: ${overlap.join(', ')}`
            : 'No recorded bloom overlap',
          'No conflicts with marked conditions',
        ],
      };
    })
    .sort(
      (a, b) =>
        Number(!!b.shared) - Number(!!a.shared) ||
        Number(b.similar) - Number(a.similar) ||
        b.overlap.length - a.overlap.length ||
        Math.abs(a.height - before.height) - Math.abs(b.height - before.height) ||
        a.id.localeCompare(b.id),
    );
}
const catalog = new Map(species.map((s) => [s.id, s]));
export function findSwaps(p: Project, itemId: string) {
  const items = swapItems(p),
    target = items.find((i) => i.id === itemId);
  if (!target) return;
  const from = catalog.get(target.speciesId);
  if (!from) return;
  const at = target.points[0]!;
  const bed = p.planting.beds.find((b) => contains(shapeOf(b.polygon), at));
  const distance = ([x, y]: Vec2) => Math.hypot(at[0] - x, at[1] - y);
  const near = items
    .flatMap((i) =>
      i.id === itemId
        ? []
        : i.points
            .filter((pt) => (bed ? contains(shapeOf(bed.polygon), pt) : distance(pt) <= 3))
            .map((pt) => ({ id: i.speciesId, d: distance(pt) })),
    )
    .sort((a, b) => a.d - b.d);
  const neighbours = [...new Set(near.map((n) => n.id))]
    .flatMap((id) => {
      const s = catalog.get(id);
      return s?.form.shape ? [{ name: s.commonName, shape: s.form.shape }] : [];
    })
    .slice(0, 3);
  const spots = target.points.map((pt) => spotConditions(p, pt));
  const unknown = [
    ...new Set(
      spots.flatMap((c) => [...plantFit(from, c).unknown, ...(!c.drainage ? ['drainage'] : [])]),
    ),
  ];
  return {
    itemId,
    original: profile(from),
    neighbours,
    unknown,
    candidates: rankSwaps(from, species, spots),
  };
}
