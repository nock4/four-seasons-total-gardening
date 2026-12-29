import cropJson from './cultivated.json';
import type { Cultivated } from '@fstg/schemas';
import type {
  ObjectType,
  PhotoCredits,
  RegionPack,
  RegionRule,
  Species,
  Starter,
  Style,
} from '@fstg/schemas';
import manifestJson from './manifest.json';
import speciesJson from './species.json';
import stylesJson from './styles.json';
import rulesJson from './rules.json';
import objectsJson from './objects.json';
import startersJson from './starters.json';
import photoCreditsJson from './photos/credits.json';

export const manifest = manifestJson as unknown as RegionPack;
import { withWildlife } from './wildlife';
export const species = (speciesJson as unknown as Species[]).map(withWildlife);
export const styles = stylesJson as unknown as Style[];
export const rules = rulesJson as unknown as RegionRule[];
export const objects = objectsJson as unknown as ObjectType[];
export const starters = startersJson as unknown as Starter[];
/** Plant photos and their credits, by species id (files in ./photos/<id>/). */
export const photoCredits = photoCreditsJson as unknown as PhotoCredits;

export const pack = { manifest, species, styles, rules, objects, starters };
export default pack;

import catalogue from './garden-styles.json';
import type { GardenStyle } from '@fstg/schemas';
export const gardenStyles = catalogue.cards as unknown as GardenStyle[];

export const cultivated = cropJson as unknown as Cultivated[];
export const cultivatedById = new Map(cultivated.map((c) => [c.id, c]));
