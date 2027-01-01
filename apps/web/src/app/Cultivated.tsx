import { cultivatedById } from '@fstg/region-us-mi-se';
import type { Cultivated, Project } from '@fstg/schemas';
import { run, setState, useStore } from './store';
import { usePlant } from './actions';
import './cultivated.css';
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
  'pastinaca-sativa': 'Avoid contact with sap',
};
export function cropHazards(c: Cultivated) {
  const i = c.invasiveStatus;
  const items: { text: string; urls: string[]; date: string; detail?: string }[] = [];
  function add(text: string, urls: string[] = [], date = i.checked, detail?: string) {
    if (urls.length && date) items.push({ text, urls, date, detail });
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
  if (risk)
    hazard(
      risk,
      [
        parts && !risks[c.id] && `Parts to watch: ${parts}.`,
        severity && `Poison severity: ${severity}.`,
      ]
        .filter(Boolean)
        .join(' '),
    );
  if (animals.length > 0) hazard(`Risk to ${new Intl.ListFormat('en').format(animals)}`);
  if (/dermatitis/i.test(note)) hazard('May irritate skin');
  if (note.includes('Spines/Thorns')) hazard('Sharp spines or thorns');
  if (note.includes('Weedy') && !i.warning) hazard('Can spread beyond the bed');
  if (!reviewed && c.toxic.toxic && !risk && !animals.length && !/dermatitis/i.test(note))
    hazard('Toxicity reported', parts);
  if (i.warning) add(i.warning, i.warningSources);
  if (c.midwestFlag)
    add(
      'Midwest list match: ' + i.midwestFlags.map((x) => x.name).join(', '),
      i.sources.filter((s) => s.includes('mipn.org')),
    );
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
  const flag = (text: string, urls: string[] = [], date = i.checked, detail?: string) =>
    urls.length && date ? (
      <details
        open={card && text.startsWith('Risk to ')}
        class={text.startsWith('Edible:') ? 'crop-flag food' : 'crop-flag'}
        key={text}
      >
        <summary>{text}</summary>
        {detail && <div>{detail}</div>}
        <Links urls={urls} date={date} />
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
      {cropHazards(c).map((h) => flag(h.text, h.urls, h.date, h.detail))}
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
          <p>
            Sun: {c.light.levels.join(' / ')} · Water:{' '}
            {c.moisture?.join(' / ') ?? 'Not checked yet'}
          </p>
          {s && h && (
            <>
              <p>
                <strong>Plant: </strong>
                {s.month ? name(s.month) + (s.window ? ',' : '') : ''}{' '}
                {(s.month && s.window === 'After frost' ? 'after frost' : s.window) ??
                  (!s.month ? 'Not checked yet' : '')}
              </p>
              <p>
                <strong>First harvest: </strong>
                {h.months.length ? h.months.map(name).join(' – ') : 'Month not checked yet'} ·
                {h.days ? `about ${h.days.join('–')} days` : 'Estimate'}
                {h.firstYears && ` · Years ${h.firstYears.join('–')}`}
                {h.firstMonths && ` · ${h.firstMonths} months`}
              </p>

              {h.fallMonths && <p>Fall crop: {h.fallMonths.map(name).join(' – ')}</p>}
            </>
          )}
          {!c.toxic.toxic && <p>Toxicity: Not checked yet</p>}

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
