import type { Species } from '@fstg/schemas';
import type { Session } from './session';
import type { Feature } from './programs';

export function programFeatures(
  { project: p, report }: Session,
  plants: ReadonlyMap<string, Species>,
  baseline?: number,
) {
  const features = new Set<Feature>();
  const t = report.totals;
  if (
    p.planting.rainGardens.length ||
    p.starter?.id === 'rain-garden' ||
    p.styleId === 'rain-wet-prairie'
  )
    features.add('rain');
  if (p.planting.woody.some((w) => plants.get(w.speciesId)?.form.unit === 'tree'))
    features.add('tree');
  if (t && baseline !== undefined && t.areas.lawn < baseline) features.add('lawn');
  let native = 0,
    total = 0,
    unknown = 0;
  for (const [id, count] of Object.entries(t?.quantities ?? {})) {
    if (!count) continue;
    const s = plants.get(id);
    const n = count * (s?.form.unit === 'bulb' && p.options.bulbTrios ? 3 : 1);
    total += n;
    if (s?.nativity.regionNative) native += n;
    else if (!s || s.nativity.status === 'uncertain' || id.startsWith('user:')) unknown += n;
    if (s?.wildlife.pollinators === 'high') features.add('pollinator');
    if (['butterfly-milkweed', 'swamp-milkweed', 'common-milkweed'].includes(id))
      features.add('milkweed');
  }
  if (native) features.add('native');
  return {
    features: [...features],
    share: total ? Math.round((100 * native) / total) : null,
    unknown,
  };
}
