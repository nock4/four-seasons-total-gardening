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
      Include non-native plants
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
    <span>
      {' '}
      {Array.from(new Set(urls)).map((url) => (
        <a key={url} href={url} target="_blank" rel="noopener noreferrer">
          {new URL(url).hostname.replace(/^www\./, '')}
        </a>
      ))}{' '}
      · Checked {date}
    </span>
  );
}
export function Warnings({ c }: { c: Cultivated }) {
  const i = c.invasiveStatus;
  const flag = (text: string, urls: string[] = [], date = i.checked) =>
    urls.length && date ? (
      <details class="crop-flag" key={text}>
        <summary>{text}</summary>
        <Links urls={urls} date={date} />
      </details>
    ) : null;
  const evidence = c.nativity.evidence.flatMap((e) => e.url ?? []);
  return (
    <div class="crop-flags">
      {flag('Not native', evidence, c.nativity.evidence[0]?.accessed)}
      {i.warning && flag(i.warning, i.warningSources)}
      {c.midwestFlag &&
        flag(
          'Midwest list match: ' + i.midwestFlags.map((x) => x.name).join(', '),
          i.sources.filter((s) => s.includes('mipn.org')),
        )}
      {c.cautions
        .filter((x) => x.kind !== 'spread')
        .map((x) =>
          flag(x.text, c.fieldCitations?.['toxic.toxic']?.citations?.map((t) => t.url) ?? []),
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
          <Warnings c={c} />
          <p>
            {c.category} · {c.light.levels.join(' / ')} sun · Water:{' '}
            {c.moisture?.join(' / ') ?? 'Not checked yet'}
          </p>
          {s && h && (
            <>
              <p>
                <strong>Plant: </strong>
                {s.month ? name(s.month) + (s.window ? ' · ' : '') : ''}{' '}
                {s.window ?? (!s.month ? 'Not checked yet' : '')}
              </p>
              <p>
                <strong>First harvest: </strong>
                {h.months.length ? h.months.map(name).join(' – ') : 'Month not checked yet'}{' '}
                {h.monthScope} {h.days && `(${h.days.join('–')} days)`}
                {h.firstYears && ` · Years ${h.firstYears.join('–')}`}
                {h.firstMonths && ` · ${h.firstMonths} months`}
              </p>
              {h.basis && <p>{h.basis}</p>}
              {h.fallMonths && <p>Fall crop: {h.fallMonths.map(name).join(' – ')}</p>}
            </>
          )}
          <p>{!c.toxic.toxic && 'Toxicity: Not checked yet · '} Edible parts: Not checked yet</p>
          <p>Price not included in totals.</p>
          <Links urls={c.sources} date={c.invasiveStatus.checked} />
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
