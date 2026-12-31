import { bulbVisible, gardenAccent, gardenBloom, gardenForm } from '../core/gardenForm';
import type { Age, GardenRecipe } from '@fstg/render3d';
import { cultivatedById } from '@fstg/region-us-mi-se';
import { cropStage, type Project, type Species } from '@fstg/schemas';

// Drawing references only. Never add proxies to the catalogue or project.
const habits: Record<string, string> = {
  'mounded-shrub': 'arrowwood-viburnum',
  'small-tree-vase': 'pagoda-dogwood',
  canopy: 'red-maple',
  conifer: 'northern-white-cedar',
  rose: 'smooth-wild-rose',
  'upright-grassy': 'prairie-dropseed',
  frond: 'christmas-fern',
  spire: 'culvers-root',
  'flower-mound': 'wild-bergamot',
};

/** The same visible species and recipes for Orbit, Walk and agent stills. */
export function plantModels(g: Project['planting'], species: Species[], month: number, age: Age) {
  const models = species.filter((s) => !cultivatedById.has(s.id));
  const garden = new Map<string, GardenRecipe>();
  const specimenIds = new Map<string, string>();
  const byId = new Map(models.map((s) => [s.id, s]));
  const year = age === 'year2' ? 2 : age === 'year3' ? 3 : 1;
  for (const id of new Set(
    [...g.plants, ...g.woody, ...g.scatter, ...g.drifts, ...g.matrix].map((x) => x.speciesId),
  )) {
    const crop = cultivatedById.get(id);
    if (!crop) continue;
    const stage = cropStage(crop, month, year);
    if (stage === 'cleared' || stage === 'absent' || !bulbVisible(crop, month)) continue;
    // A dormant rhubarb crown shouldn't borrow the summer lettuce rosette.
    if (id === 'rheum-rhabarbarum' && (month <= 3 || month >= 11)) continue;
    const shape =
      gardenForm(crop) ??
      (crop.archetype === 'succulent'
        ? 'lettuce'
        : crop.archetype === 'mat' || crop.archetype === 'broad-mound'
          ? 'herb'
          : undefined);
    if (shape)
      garden.set(id, {
        habit:
          crop.archetype === 'mat' ? 'mat' : crop.archetype === 'broad-mound' ? 'mound' : undefined,
        ...gardenAccent(crop, month),
        bean: id === 'phaseolus-coccineus',
        spike: crop.archetype === 'spire',
        form: shape,
        young: stage === 'young',
        harvest: stage === 'harvest',
        annual: !!crop.annual,
        evergreen: !!crop.form.evergreen,
        bloom: shape === 'bulb' ? gardenBloom(crop, month) : crop.bloom.months.includes(month),
      });
    const habit = habits[crop.archetype];
    const proxy =
      (habit && byId.get(habit)) ||
      species.find((s) => s.form.kind === crop.form.kind) ||
      byId.get('wild-bergamot');
    if (!proxy) continue;
    if (!shape) specimenIds.set(id, proxy.id);
    models.push({
      ...proxy,
      id,
      form: { ...crop.form, evergreen: !!crop.form.evergreen },
      size: crop.size,
      bloom: { ...proxy.bloom, months: crop.bloom.months },
    });
  }
  return { models, garden, specimenIds };
}
