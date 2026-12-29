// Positive eligibility comes only from these reviewed profiles, never a regional
// default, missing flag or maintenance rating. Width in metres for matrix species.
export const careChecked = '2026-12-28';
export const fernSoil = 'https://tnyards.utk.edu/osmunda-cinnamomea-osmundastrum-cinnamomeum';
export const grassCare =
  'https://blog-yard-garden-news.extension.umn.edu/2016/02/early-spring-its-time-to-cut-back.html';
export const sedgeCare = 'https://mtcubacenter.org/trials/carex-for-the-mid-atlantic-region';
export function carePublisher(url: string) {
  const host = new URL(url).hostname;
  const names: Record<string, string> = {
    'ironcreeknursery.com': 'Iron Creek Nursery',
    'americanmeadows.com': 'American Meadows',
    'www.canr.msu.edu': 'MSU Extension',
    'arboretum.wisc.edu': 'UW Arboretum',
    'gardening.cornell.edu': 'Cornell',
    'extension.illinois.edu': 'Illinois Extension',
    'newmoonnursery.com': 'New Moon Nursery',
    'plantnative.org': 'PlantNative',
    'tnyards.utk.edu': 'University of Tennessee',
    'research.fs.usda.gov': 'US Forest Service',
    'plantproject.ca': 'West Coast Plant Project',
  };
  return url === grassCare
    ? 'Minnesota Extension'
    : host === 'mtcubacenter.org'
      ? 'Mt. Cuba Center'
      : (names[host] ?? host);
}
const nc = (slug: string) => `https://plants.ces.ncsu.edu/plants/${slug}/`;
interface Profile {
  url: string;
  refs: string[];
  why: string;
  width?: number;
  flower?: boolean;
  cut?: string;
  sun: number[];
  textures: string[];
  moisture: string[];
  drainage: string[];
}
const sunny = { sun: [6, 24], textures: ['sand', 'loam', 'clay'], drainage: ['well'] };
const woodland = {
  sun: [0, 5.99],
  textures: ['loam', 'clay'],
  drainage: ['well'],
  moisture: ['medium'],
};
export const careEvidence: Record<string, Profile> = {
  'prairie-dropseed': {
    ...sunny,
    moisture: ['dry', 'medium'],
    width: 0.61,
    cut: grassCare,
    url: nc('sporobolus-heterolepis'),
    refs: [grassCare],
    why: 'Slow clumps for sunny, well-drained ground. Rarely seeds itself.',
  },
  'little-bluestem': {
    ...sunny,
    moisture: ['dry'],
    cut: grassCare,
    url: nc('schizachyrium-scoparium'),
    refs: [
      'https://extension.illinois.edu/blogs/garden-scoop/2020-06-13-landscaping-native-grasses',
      grassCare,
    ],
    why: 'Upright clumps that spread slowly in dry sun.',
  },
  'june-grass': {
    ...sunny,
    textures: ['sand', 'loam'],
    moisture: ['dry'],
    cut: grassCare,
    url: 'https://cwelwnp.usu.edu/westernnativeplants/plantlist_view.php?id=83&name=koeleriamacrantha',
    refs: ['https://plantproject.ca/species-koeleria-macrantha.html', grassCare],
    why: 'Short tufts with early seed heads for dry ground.',
  },
  'prairie-smoke': {
    ...sunny,
    moisture: ['dry', 'medium'],
    flower: true,
    url: 'https://hort.extension.wisc.edu/articles/prairie-smoke-geum-triflorum/',
    refs: [],
    why: 'Slowly spreading spring flowers with feathery seed heads. Needs spring moisture.',
  },
  'pennsylvania-sedge': {
    ...woodland,
    textures: sunny.textures,
    moisture: ['dry', 'medium'],
    width: 0.305,
    cut: sedgeCare,
    url: nc('carex-pensylvanica'),
    refs: [
      'https://research.fs.usda.gov/feis/species-reviews/carpes',
      sedgeCare,
      'https://mtcubacenter.org/plants/pennsylvania-sedge',
    ],
    why: 'Low cover that spreads by rhizomes in well-drained shade.',
  },
  'marginal-woodfern': {
    ...woodland,
    width: 0.61,
    url: nc('dryopteris-marginalis'),
    refs: [],
    why: 'A single evergreen crown for sheltered shade.',
  },
  'wild-geranium': {
    ...woodland,
    sun: [2, 5.99],
    flower: true,
    url: nc('geranium-maculatum'),
    refs: ['https://gardening.cornell.edu/homegardening/scenef462.html'],
    why: 'Spring flowers on upright stems in woodland shade.',
  },
  'cinnamon-fern': {
    ...woodland,
    textures: sunny.textures,
    moisture: ['medium', 'wet'],
    drainage: ['moderate', 'poor'],
    width: 0.61,
    url: nc('osmundastrum-cinnamomeum'),
    refs: [
      fernSoil,
      'https://plantnative.org/native-plants/cinnamon-fern-osmundastrum-cinnamomeum.htm',
    ],
    why: 'Tall, slowly expanding clumps for damp shade.',
  },
  'grays-sedge': {
    sun: [2, 24],
    textures: ['loam', 'clay'],
    moisture: ['wet'],
    drainage: ['poor', 'moderate'],
    width: 0.43,
    cut: sedgeCare,
    url: nc('carex-grayi'),
    refs: [
      sedgeCare,
      'https://mtcubacenter.org/trials/carex-for-the-mid-atlantic-region/carex-grayi-grays-sedge/',
    ],
    why: 'Clumps with star-shaped seed heads for wet soil.',
  },
  'tussock-sedge': {
    sun: [6, 24],
    textures: ['clay'],
    moisture: ['wet'],
    drainage: ['poor'],
    cut: sedgeCare,
    url: 'https://mtcubacenter.org/trials/carex-for-the-mid-atlantic-region/carex-stricta',
    refs: [sedgeCare, 'https://newmoonnursery.com/nursery-plants/carex-stricta'],
    why: 'Raised clumps with brown seed heads in wet clay. Can spread underground.',
  },
  'swamp-milkweed': {
    sun: [6, 24],
    textures: ['loam', 'clay'],
    moisture: ['wet'],
    drainage: ['poor', 'moderate'],
    flower: true,
    url: nc('asclepias-incarnata'),
    refs: [
      'https://ironcreeknursery.com/plant/Asclepias',
      'https://americanmeadows.com/content/resources/meadowscaping/how-to-grow-milkweed',
    ],
    why: 'Sturdy summer flowers for wet ground in sun. Can seed itself.',
  },
};
