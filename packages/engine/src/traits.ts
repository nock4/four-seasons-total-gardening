import type { ObjectType, RegionRule, Species, Starter, Style, UserPlant } from '@fstg/schemas';

/** The subset of species data the engine needs. All lengths in metres. */
export interface SpeciesTraits {
  id: string;
  commonName: string;
  unit: 'plug' | 'bulb' | 'shrub' | 'tree';
  spacing: number;
  spread: number;
  /** Mature height (used for overhead-wire checks). */
  height: number;
  /** Tallest in flower (used for sight-zone and road-edge checks). */
  maxHeight: number;
  costLow: number;
  costHigh: number;
  wetlandIndicator?: string | null;
  lightLevels?: string[];
  minSunHours?: number;
  waterLevels?: string[];
  textures?: string[];
  drainage?: string[];
  clayNeedsGoodDrainage?: boolean;
  spreadHabit?: Species['spreadHabit'];
  bloomMonths: number[];
  regionNative: boolean;
  nativityStatus?: string;
  nativityLabel?: string;
  /** Design role from the species form (matrix, structure, groundcover...). */
  role?: string;
  /** Salt tolerance (null = not checked yet). */
  salt?: 'low' | 'medium' | 'high' | null;
  drought?: 'low' | 'medium' | 'high';
  /** Toxic per the data (null = not checked yet). */
  toxic?: boolean | null;
}

export interface EngineContext {
  cultivated?: Record<string, SpeciesTraits>;
  species: Record<string, SpeciesTraits>;
  rules: RegionRule[];
  /** Species ids allowed even though not region-native (still labelled). */
  allowNonNative?: string[];
  /** Region styles by id (needed for applyStyle generation). */
  styles?: Record<string, Style>;
  /** Region object types by id (footprints for placed objects). */
  objects?: Record<string, ObjectType>;
  /** Region starter plans by id (needed for applyStarter). */
  starters?: Record<string, Starter>;
}

export function traitsFromSpecies(s: Species): SpeciesTraits {
  return {
    id: s.id,
    commonName: s.commonName,
    unit: s.form.unit,
    spacing: s.size.spacing,
    spread: s.size.spread,
    height: s.size.height,
    maxHeight: s.size.maxHeight,
    costLow: s.cost.low,
    costHigh: s.cost.high,
    wetlandIndicator: s.water.wetlandIndicator ?? null,
    lightLevels: [...s.light.levels],
    minSunHours: s.light.minSunHours,
    waterLevels: [...s.water.levels],
    textures: [...s.soil.textures],
    drainage: [...s.soil.drainage],
    clayNeedsGoodDrainage: s.soil.clayNeedsGoodDrainage,
    spreadHabit: s.spreadHabit,
    bloomMonths: [...s.bloom.months],
    regionNative: s.nativity.regionNative,
    nativityStatus: s.nativity.status,
    nativityLabel: s.nativity.label,
    role: s.form.role,
    salt: s.soil.salt,
    drought: s.water.drought,
    toxic: s.toxic.toxic,
  };
}

/** The label every plant a gardener added carries (never "native"). */
export const USER_PLANT_LABEL = 'Your entry · not reviewed';

/** Engine traits for a plant the gardener added: their numbers, never native, safety unknown. */
export function traitsFromUserPlant(u: UserPlant): SpeciesTraits {
  const unit: SpeciesTraits['unit'] =
    u.kind === 'tree'
      ? 'tree'
      : u.kind === 'shrub' || u.kind === 'berry'
        ? 'shrub'
        : u.kind === 'bulb'
          ? 'bulb'
          : 'plug';
  const spread = Math.max(0.05, u.spread);
  // rough nursery prices by size, shown as estimates like any other missing cost
  const cost = { plug: [4, 9], bulb: [1, 2], shrub: [25, 60], tree: [60, 200] }[unit];
  return {
    id: u.id,
    commonName: u.commonName,
    unit,
    spacing: unit === 'plug' || unit === 'bulb' ? Math.max(0.15, spread * 0.9) : spread,
    spread,
    height: u.height,
    maxHeight: u.height,
    costLow: cost[0]!,
    costHigh: cost[1]!,
    wetlandIndicator: null,
    lightLevels: [...u.light],
    minSunHours: u.light.includes('shade') ? 0 : u.light.includes('part') ? 3 : 6,
    waterLevels: [...u.water],
    textures: u.soil.length ? [...u.soil] : ['sand', 'loam', 'clay'],
    bloomMonths: [...u.bloomMonths],
    regionNative: false,
    nativityStatus: 'uncertain',
    nativityLabel: USER_PLANT_LABEL,
    role: 'your plant',
    salt: null,
    toxic: null,
  };
}

/** The context plus the project's own plants (the same object when it has none). */
export function withUserPlants(
  ctx: EngineContext,
  p: {
    userPlants?: UserPlant[] | undefined;
    options?: { includeNonNative?: boolean | undefined };
    planting?: import('@fstg/schemas').Project['planting'];
  },
): EngineContext {
  // Resolve saved IDs even after opting out. Never put these in the base suggestion pool.
  if (ctx.cultivated && p.planting) {
    const { woody, plants, scatter, matrix, drifts } = p.planting;
    const used = new Set(
      [...woody, ...plants, ...scatter, ...matrix, ...drifts].map((x) => x.speciesId),
    );
    const included = p.options?.includeNonNative
      ? ctx.cultivated
      : Object.fromEntries(
          [...used]
            .filter((id) => Object.hasOwn(ctx.cultivated!, id))
            .map((id) => [id, ctx.cultivated![id]!]),
        );
    if (Object.keys(included).length) ctx = { ...ctx, species: { ...ctx.species, ...included } };
  }
  const up = p.userPlants;
  if (!up?.length) return ctx;
  const species = { ...ctx.species };
  for (const u of up) species[u.id] = traitsFromUserPlant(u);
  return { ...ctx, species };
}

export function contextFromPack(
  species: Species[],
  rules: RegionRule[],
  styles: Style[] = [],
  objects: ObjectType[] = [],
  starters: Starter[] = [],
  crops: readonly import('@fstg/schemas').Cultivated[] = [],
): EngineContext {
  return {
    ...(crops.length
      ? {
          cultivated: Object.fromEntries(
            crops.map((c) => [
              c.id,
              {
                id: c.id,
                commonName: c.commonName,
                unit: c.form.unit,
                spacing: c.size.spacing,
                spread: c.size.spread,
                height: c.size.height,
                maxHeight: c.size.maxHeight ?? c.size.height,
                costLow: 0,
                costHigh: 0,
                lightLevels: c.light.levels,
                minSunHours: c.light.minSunHours,
                waterLevels: c.moisture ?? [],
                textures: c.soil.textures ?? [],
                bloomMonths: c.bloom.months,
                regionNative: false,
                nativityStatus: 'introduced',
                nativityLabel: c.nativity.label,
                toxic: c.toxic.toxic,
              } satisfies SpeciesTraits,
            ]),
          ),
        }
      : {}),
    species: Object.fromEntries(species.map((s) => [s.id, traitsFromSpecies(s)])),
    rules,
    styles: Object.fromEntries(styles.map((s) => [s.id, s])),
    objects: Object.fromEntries(objects.map((o) => [o.id, o])),
    starters: Object.fromEntries(starters.map((o) => [o.id, o])),
  };
}
