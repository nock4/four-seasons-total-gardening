import { cultivatedById } from '@fstg/region-us-mi-se';
import type { Cultivated, Project } from '@fstg/schemas';
import { run, setState, useStore } from './store';
import { usePlant } from './actions';
import './cultivated.css';
import { CardPhoto } from './CardPhoto';
export function Inclusion() {
  const st = useStore();
  return (
    <label class="crop-option">
      <input
        type="checkbox"
        checked={!!st.session?.project.options.includeNonNative}
        onChange={(e) => {
          const enabled = e.currentTarget.checked;
          if (
            run([{ type: 'setNonNative', enabled }], 'Plant selection') &&
            !enabled &&
            st.plantId &&
            cultivatedById.has(st.plantId)
          )
            setState({ plantId: null });
        }}
      />
      Include plants marked (not native)
    </label>
  );
}
export function placedCrops(p: Project) {
  const g = p.planting;
  return [
    ...new Set(
      [...g.matrix, ...g.drifts, ...g.plants, ...g.woody, ...g.scatter].map((x) => x.speciesId),
    ),
  ].flatMap((id) => cultivatedById.get(id) ?? []);
}
function Links({ urls, date }: { urls: string[]; date: string }) {
  return (
    <span class="crop-links">
      {Array.from(new Set(urls)).map((url) => {
        const host = new URL(url).hostname.replace(/^www\./, '');
        const label: Record<string, string> = {
          'plants.ces.ncsu.edu': 'NC State Extension',
          'extension.missouri.edu': 'Missouri Extension',
          'canr.msu.edu': 'MSU Extension',
          'extension.usu.edu': 'Utah State Extension',
          'extension.umn.edu': 'Minnesota Extension',
          'misin.msu.edu': 'MISIN',
          'michigan.gov': 'State of Michigan',
          'mipn.org': 'Midwest Invasive Plant Network',
          'dec.ny.gov': 'New York DEC',
          'aspca.org': 'ASPCA',
          'fda.gov': 'FDA',
        };
        return (
          <a key={url} href={url} target="_blank" rel="noopener noreferrer">
            {label[host] ?? host}
          </a>
        );
      })}
      <time dateTime={date}>Checked {date}</time>
    </span>
  );
}
const risks: Record<string, string> = {
  'solanum-lycopersicum': 'Leaves and stems are toxic',
  'solanum-melongena': 'Only the fruit is edible',
  'solanum-tuberosum': 'Avoid green tubers and sprouts',
  'asparagus-officinalis': 'Berries can upset the stomach',
  'physalis-philadelphica': 'Only ripe fruit is edible',
  'phaseolus-coccineus': 'Cook beans thoroughly',
  'spinacia-oleracea': 'Large amounts can affect calcium uptake',
  'rheum-rhabarbarum': 'Leaves and roots are toxic',
  'prunus-avium': 'Keep pits out of food',
  'prunus-persica': 'Keep pits out of food',
  'prunus-armeniaca': 'Leaves, seeds and stems are toxic',
  'sambucus-nigra': 'Avoid leaves, roots, seeds and stems',
  'morus-alba': 'Avoid unripe berries and sap',
  'lilium-regale': 'Eating this lily can cause vomiting in people',
};
export function cropHazards(c: Cultivated) {
  const i = c.invasiveStatus;
  const items: {
    text: string;
    urls: string[];
    date: string;
    detail?: string;
    spread: boolean;
    followUp?: { text: string; url: string; date: string };
  }[] = [];
  let spread = false;
  function add(text: string, urls: string[] = [], date = i.checked, detail?: string) {
    if (urls.length && date) items.push({ text, urls, date, detail, spread });
  }
  // Keep each reviewed exposure with its own evidence, ahead of any cutting advice.
  for (const key of ['hazards.people', 'hazards.pets']) {
    const claim = c.fieldCitations?.[key];
    if (claim)
      add(
        claim.text,
        claim.citations.map((s) => s.url),
        claim.citations[0]?.accessed,
      );
  }
  if (c.id === 'pastinaca-sativa' && items[0] && c.fieldCitations?.['hazards.people']) {
    // Separate check date: don't re-date the Michigan warning or the animal risk.
    items[0].followUp = {
      text: 'Wash sap off with soap and water. Keep the skin covered and out of sunlight for at least 48 hours.',
      url: 'https://dec.ny.gov/nature/animals-fish-plants/wild-parsnip',
      date: '2027-01-01',
    };
  }
  const reviewed = items.length > 0;
  const note = c.toxic.note ?? '';
  const citation = c.fieldCitations?.['toxic.toxic']?.citations?.[0];
  const animals = ['Cats', 'Dogs', 'Horses']
    .filter((a) => note.includes('Problem for ' + a))
    .map((a) => a.toLowerCase());
  const parts = note.split('Parts flagged: ')[1]?.toLowerCase();
  const severity = note.match(/Poison severity: (\w+)/)?.[1]?.toLowerCase();
  const hazard = (text: string, detail?: string) =>
    citation && add(text, [citation.url], citation.accessed, detail);
  const risk =
    risks[c.id] ??
    (note.startsWith('Toxic to')
      ? note
      : note.includes('Poisonous to Humans') || note.includes('Problem for Children')
        ? 'Harmful if eaten'
        : undefined);
  if (risk && !c.fieldCitations?.['hazards.people'])
    hazard(
      risk,
      [
        parts && (!risks[c.id] || c.id === 'lilium-regale') && `Parts to watch: ${parts}.`,
        severity && `Poison severity: ${severity}.`,
      ]
        .filter(Boolean)
        .join(' '),
    );
  if (animals.length > 0) hazard(`Risk to ${new Intl.ListFormat('en').format(animals)}`);
  if (/dermatitis/i.test(note)) hazard('May irritate skin');
  if (note.includes('Spines/Thorns')) hazard('Sharp spines or thorns');
  if (!reviewed && c.toxic.toxic && !risk && !animals.length && !/dermatitis/i.test(note))
    hazard('Toxicity reported', parts);
  spread = true;
  // MIPN includes genus-wide and subspecies entries. A match isn't a state ban.
  const list = c.midwestFlag
    ? i.sources.filter((url) => new URL(url).hostname.endsWith('mipn.org'))
    : [];
  if (list.length) {
    const entry = i.midwestFlags[0]?.name ?? '';
    const scope = /spp\./i.test(entry)
      ? `The ${c.scientificName.split(' ')[0]} genus is on`
      : /ssp\./.test(entry)
        ? 'One subspecies is on'
        : c.id === 'daucus-carota-subsp-sativus'
          ? 'The parent species is on'
          : 'On';
    const label = `${scope} MIPN’s Midwest Invasive Plant List`;
    if (i.warning) {
      const [action, seedRule] = i.warning.split(/ (?=Michigan (?:limits|lists) )/);
      add(
        `${action!.replace(/([^.!?])$/, '$1.')} ${label}.`,
        [...(i.warningSources ?? []), ...list],
        i.checked,
        seedRule,
      );
    } else if (note.includes('Weedy') && citation) {
      add('Can spread beyond the bed', [citation.url], citation.accessed);
      const row = items.at(-1);
      if (row) row.followUp = { text: label + '.', url: list[0]!, date: i.checked };
    } else add(label, list);
  } else if (i.warning) add(i.warning, i.warningSources);
  else if (note.includes('Weedy')) hazard('Can spread beyond the bed');
  return items;
}
export function Warnings({
  c,
  card = false,
  hazardsOnly = false,
}: {
  c: Cultivated;
  card?: boolean;
  hazardsOnly?: boolean;
}) {
  const i = c.invasiveStatus;
  const flag = (
    text: string,
    urls: string[] = [],
    date = i.checked,
    detail?: string,
    row?: ReturnType<typeof cropHazards>[number],
  ) =>
    urls.length && date ? (
      <details
        class={
          text.startsWith('Edible:')
            ? 'crop-flag food'
            : row?.spread
              ? 'crop-flag spread'
              : 'crop-flag exposure'
        }
        key={text}
      >
        <summary>{text}</summary>
        {detail && <div>{detail}</div>}
        <Links urls={urls} date={date} />
        {row?.followUp && (
          <div>
            {row.followUp.text}
            <Links urls={[row.followUp.url]} date={row.followUp.date} />
          </div>
        )}
      </details>
    ) : null;
  const e = c.nativity.evidence[0];
  const origin = e?.claim?.replace(/^Origin or selection basis: /, '');
  const range =
    card && origin && !/hybrid|selection|crosses|cultivar|unknown|not checked/i.test(origin)
      ? origin
      : null;
  const food = c.food;
  return (
    <div class="crop-flags">
      {!hazardsOnly &&
        food &&
        flag(`Edible: ${food.parts.toLowerCase()}`, [food.url], food.checked)}
      {card && !food && c.category !== 'ornamental' && <p>Food use not checked yet.</p>}
      {cropHazards(c).map((h) => flag(h.text, h.urls, h.date, h.detail, h))}
      {!hazardsOnly && e?.url && (
        <details class="crop-flag origin">
          <summary>
            <span>Not native</span>
            {range && ` · from ${range}`}
          </summary>
          <Links urls={[e.url]} date={e.accessed ?? i.checked} />
        </details>
      )}
    </div>
  );
}
const name = (m: number) =>
  'January February March April May June July August September October November December'.split(
    ' ',
  )[m - 1];
export function harvestTime(h: NonNullable<Cultivated['harvest']>) {
  const months = h.months.map(name);
  const range = months.length > 1 ? `${months[0]}–${months.at(-1)}` : months[0];
  const scope =
    h.monthScope === 'end only'
      ? 'ends around'
      : h.monthScope === 'start only'
        ? 'starts around'
        : 'around';
  return (
    [
      range && `${scope} ${range}`,
      h.days && `about ${h.days.join('–')} days`,
      h.firstYears && `about ${h.firstYears.join('–')} years`,
      h.firstMonths && `about ${h.firstMonths} months`,
    ]
      .filter(Boolean)
      .join(' · ') || 'not checked yet'
  );
}
export function CropCard({ c }: { c: Cultivated }) {
  const st = useStore();
  const close = () => setState({ infoId: null });
  const h = c.harvest,
    s = c.sowing;
  return (
    <div class="modal-back" onClick={(e) => e.target === e.currentTarget && close()}>
      <article
        class="infocard packet crop-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="info-title"
        onKeyDown={(e) => e.key === 'Escape' && close()}
      >
        <header>
          <div class="title-row">
            <h2 id="info-title">{c.commonName}</h2>
            <button class="ghost close" autoFocus aria-label="Close plant info" onClick={close}>
              ✕
            </button>
          </div>
          <em>{c.scientificName}</em>
        </header>
        <div class="crop-body">
          <Warnings c={c} card />
          <CardPhoto key={c.id} s={c} />
          <p>
            Sun: {c.light.levels.join(' / ')} · Water:{' '}
            {c.moisture?.join(' / ') ?? 'Not checked yet'}
          </p>
          {s && h && !s.month && !s.window && harvestTime(h) === 'not checked yet' ? (
            <p>
              <strong>Planting and harvest times: </strong>not checked yet
            </p>
          ) : (
            s &&
            h && (
              <>
                <p>
                  <strong>Planting time: </strong>
                  {[s.month && name(s.month), s.window].filter(Boolean).join(', ') ||
                    'not checked yet'}
                </p>
                <p>
                  <strong>{h.monthScope === 'end only' ? 'Harvest' : 'First harvest'}: </strong>
                  {harvestTime(h)}
                </p>

                {h.fallMonths && <p>Fall crop: {h.fallMonths.map(name).join(' – ')}</p>}
              </>
            )
          )}
          {!c.toxic.toxic && <p>Toxicity: not checked yet</p>}

          <details>
            <summary>Growing guides</summary>
            <Links urls={c.sources} date={c.invasiveStatus.checked} />
          </details>
        </div>
        {st.session?.project.options.includeNonNative && (
          <button
            class="primary"
            onClick={() => {
              close();
              usePlant(c.id);
            }}
          >
            Use
          </button>
        )}
      </article>
    </div>
  );
}
