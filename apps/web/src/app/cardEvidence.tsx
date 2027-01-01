import type { Species } from '@fstg/schemas';

// Card references for older, estimated safety notes. Never change a pack verdict or
// upgrade its confidence. Use the field's own evidence as soon as it has any.
const nc = (slug: string) => `https://plants.ces.ncsu.edu/plants/${slug}/`;
const references: Record<string, { urls: string[]; text?: string }> = {
  boneset: {
    urls: [nc('eupatorium-perfoliatum')],
    text: 'Large doses can cause vomiting. Keep out of livestock feed.',
  },
  buttonbush: {
    urls: [
      'https://taes.tennessee.edu/recs/forestry/plants-buttonbush.htm',
      nc('cephalanthus-occidentalis'),
    ],
    text: 'Leaves are poisonous to cattle. Eating the bark can cause vomiting in people.',
  },
  'cardinal-flower': {
    urls: [nc('lobelia-cardinalis')],
    text: 'All parts can be toxic if eaten in large amounts.',
  },
  'wild-columbine': { urls: ['https://site.extension.uga.edu/kbb/columbine/'] },
  'american-elderberry': { urls: [nc('sambucus-canadensis')] },
  'wild-ginger': { urls: [nc('asarum-canadense')] },
  'blue-flag-iris': { urls: [nc('iris-versicolor')] },
  'creeping-juniper': {
    urls: ['https://forwardplant.com/care/toxic/juniperus-horizontalis'],
    text: 'Avoid eating the berries. Toxicity not confirmed.',
  },
  'great-blue-lobelia': { urls: [nc('lobelia-siphilitica')] },
  'red-maple': { urls: ['https://extension.uconn.edu/publication/red-maple-toxicity-horse/'] },
  'swamp-milkweed': { urls: [nc('asclepias-incarnata')] },
  'michigan-lily': {
    urls: [
      'https://www.fda.gov/animal-veterinary/animal-health-literacy/lovely-lilies-and-curious-cats-dangerous-combination',
    ],
  },
  pawpaw: {
    urls: [nc('asimina-triloba')],
    text: 'Eat only the ripe flesh. Avoid the seeds, skin, bark, stems and leaves.',
  },
  'american-plum': { urls: [nc('prunus-americana')] },
  'culvers-root': {
    urls: [nc('veronicastrum-virginicum')],
    text: 'Avoid eating the roots. The plant can have a laxative effect.',
  },
  'solomons-seal': { urls: [nc('polygonatum')] },
  'sensitive-fern': {
    urls: [
      'https://poisonousplants.ansci.cornell.edu/php/plants.php?action=indiv&byname=common&keynum=61',
    ],
    text: 'Leaves are poisonous to livestock, especially horses.',
  },
  'northern-white-cedar': {
    urls: ['https://extension.uga.edu/publications/detail.html?number=C957'],
  },
  'southern-blue-flag': { urls: [nc('iris-virginica')] },
  winterberry: {
    urls: [
      nc('ilex-verticillata'),
      'https://weekand.com/home-garden/article/winterberry-poisonous-18068030.php',
    ],
  },
  'golden-alexanders': {
    urls: ['https://practicalplants.org/plants/zizia-aurea'],
    text: 'Roots may be toxic. Do not eat them.',
  },
};
export function cardRisk(s: Species) {
  const cited = s.fieldCitations?.['toxic.toxic']?.citations;
  const fallback =
    !cited?.length && s.toxic.toxic && s.toxic.src === 'estimate' ? references[s.id] : undefined;
  return {
    text: fallback?.text ?? s.toxic.note?.replace(/^./, (x) => x.toUpperCase()),
    citations: fallback ? fallback.urls.map((url) => ({ url, accessed: '2027-01-01' })) : cited,
  };
}
export function Evidence({ s, caution = false }: { s: Species; caution?: boolean }) {
  const citations = caution ? s.fieldCitations?.cautions?.citations : cardRisk(s).citations;
  if (!citations?.length) return null;
  return (
    <span class="card-evidence">
      {citations.map(({ url, accessed }) => (
        <a key={url} href={url} target="_blank" rel="noopener noreferrer">
          {new URL(url).hostname.replace(/^www\./, '')} · checked {accessed}
        </a>
      ))}
    </span>
  );
}
