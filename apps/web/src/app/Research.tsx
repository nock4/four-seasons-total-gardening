import type { UserPlant } from '@fstg/schemas';
import { suggestion } from '../core/userPlants';
import { MONTHS } from '../core/plants';
import { fmtFtIn } from '../core/units';
import { toast, useStore } from './store';
import './addplant.css';

// Name the supplied swatch, not a new botanical claim.
function bloomName(hex: string) {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const palette: Record<string, number[]> = {
    White: [255, 255, 255],
    Cream: [255, 246, 204],
    Yellow: [255, 235, 0],
    Orange: [255, 140, 0],
    Red: [230, 30, 30],
    Pink: [255, 170, 194],
    Magenta: [220, 40, 160],
    Purple: [135, 55, 175],
    Lavender: [185, 160, 230],
    Blue: [50, 95, 230],
    'Light blue': [140, 205, 250],
    Green: [95, 150, 55],
    Brown: [140, 85, 45],
    Burgundy: [120, 20, 60],
    Grey: [145, 145, 145],
    Black: [0, 0, 0],
  };
  const distance = (sample: number[]) => sample.reduce((sum, v, i) => sum + (v - rgb[i]!) ** 2, 0);
  return Object.entries(palette).reduce((best, entry) =>
    distance(entry[1]) < distance(best[1]) ? entry : best,
  )[0];
}

type Trait = keyof NonNullable<UserPlant['citations']>;
export function Research({ plant: p, preview = false }: { plant: UserPlant; preview?: boolean }) {
  const unit = useStore().units;
  const dates = new Set(p.sources?.map((s) => s.accessed));
  const sharedDate = dates.size === 1 ? p.sources?.[0]?.accessed : undefined;
  const link = (i: number, warning = false) => {
    const s = p.sources?.[i];
    return (
      s && (
        <span key={i}>
          <a target="_blank" rel="noopener noreferrer" href={s.url}>
            {s.publisher || new URL(s.url).hostname}
          </a>
          {warning && ' link'}
          {!sharedDate && `, checked ${s.accessed}`}
        </span>
      )
    );
  };
  const refs = (k: Trait) => p.citations?.[k];
  const credit = (k: Trait) =>
    refs(k)?.length ? (
      <>
        from{' '}
        {refs(k)?.map((i, n) => (
          <>
            {n ? ', ' : ''}
            {link(i)}
          </>
        ))}
      </>
    ) : p.researchedBy === 'ai' && !p.edited?.includes(k) ? (
      'your AI, no source'
    ) : (
      'you entered'
    );
  const pair = (a: Trait, b: Trait) =>
    JSON.stringify(refs(a)) === JSON.stringify(refs(b)) &&
    !!p.edited?.includes(a) === !!p.edited?.includes(b);
  const size = pair('height', 'spread');
  const months = p.bloomMonths.map((m) => MONTHS[m - 1]).join(', ');
  const colour = p.bloomColour !== '#8a9a5b' || refs('bloomColour');
  const swatch = colour && (
    <span
      aria-label="Bloom colour"
      role="img"
      style={{
        display: 'inline-block',
        verticalAlign: 'middle',
        width: 18,
        height: 18,
        border: '1px solid #777',
        borderRadius: '50%',
        backgroundColor: p.bloomColour,
      }}
    />
  );
  const combined = months && colour && pair('bloomMonths', 'bloomColour');
  const native = p.nativity;
  const details = (
    <>
      {(['commonName', 'scientificName'] as const).map(
        (k) =>
          p[k] &&
          (refs(k) || p.edited?.includes(k)) && (
            <small>
              {k === 'commonName' ? 'Common' : 'Latin'} name: {credit(k)}
            </small>
          ),
      )}
      <p>
        <strong>Form</strong> {p.kind}
        <small>{credit('kind')}</small>
      </p>
      <p>
        <strong>Size</strong> {fmtFtIn(p.height, unit)} tall
        {!size && <small>{credit('height')}</small>} {size && '× '}
        {fmtFtIn(p.spread, unit)} wide<small>{credit('spread')}</small>
      </p>
      <p data-testid="light-row">
        <strong>Light</strong>{' '}
        {p.light.map((l) => ({ full: 'Full sun', part: 'Part sun', shade: 'Shade' })[l]).join(', ')}
        <small>{credit('light')}</small>
      </p>
      <p>
        <strong>Water</strong> {p.water.map((w) => (w === 'medium' ? 'average' : w)).join(', ')}
        <small>{credit('water')}</small>
      </p>
      <p>
        <strong>Soil</strong> {p.soil.join(', ') || 'not given'}
        {!!p.soil.length && <small>{credit('soil')}</small>}
      </p>
      <p>
        <strong>Blooms</strong> {months}
        {months && !combined && <small>{credit('bloomMonths')}</small>} {swatch}{' '}
        {colour && bloomName(p.bloomColour)}
        {colour ? <small>{credit('bloomColour')}</small> : !months && 'not given'}
      </p>
    </>
  );
  const { json, url, copy, warnings } = suggestion(p);
  return (
    <section class="plant-research small">
      {preview && (
        <strong>
          {p.commonName}
          {p.scientificName && ` · ${p.scientificName}`} · not reviewed
        </strong>
      )}
      <p data-testid="toxic-row">
        {p.hazards?.length ? (
          <>
            {p.hazards.map((h) => (
              <>
                <strong>{h.text}</strong> {link(h.sourceIndex)}.{' '}
              </>
            ))}
            Other safety not checked.
          </>
        ) : (
          <>Safety not checked yet. Check before planting near pets or children.</>
        )}
      </p>
      {sharedDate && <small>Sources checked {sharedDate}</small>}
      <p data-testid="user-native">
        <strong>Native to Michigan?</strong>{' '}
        {native && native.status !== 'unknown' ? (
          <>
            {p.researchedBy === 'ai' ? 'Your AI says' : 'Your entry:'}{' '}
            {
              {
                'not-native': 'not native',
                'michigan-native': 'Michigan native',
                'us-native': 'US native',
              }[native.status]
            }{' '}
            ({native.note.replace(/\.$/, '')}) · {credit('nativity')}
          </>
        ) : p.researchedBy ? (
          'Not checked.'
        ) : (
          'Not checked. This is your entry.'
        )}
      </p>
      {preview ? (
        <details>
          <summary>Plant details and sources</summary>
          <div class="plant-research">{details}</div>
        </details>
      ) : (
        <>
          {details}
          <details>
            <summary>Suggest this plant for everyone</summary>
            <p>
              You need a GitHub account to post a public suggestion. Your yard, notes, photo and
              native range notes stay private. Warnings are shared as their source links only, not
              the wording.
            </p>
            <strong>What will be shared</strong>
            <ul>
              <li>Name{p.scientificName && ' and Latin name'}, plant type and size</li>
              <li>Light, water and soil needs</li>
              <li>Bloom months and colour</li>
              {!!p.sources?.length && <li>Source links and dates</li>}
              {warnings.map(({ label, sourceIndex }) => (
                <li>
                  {label}: {link(sourceIndex, true)}
                </li>
              ))}
            </ul>
            {copy && (
              <button
                onClick={() =>
                  navigator.clipboard
                    .writeText(json)
                    .then(() => toast('Copied. Paste into the plant record.'))
                }
              >
                Copy plant record
              </button>
            )}{' '}
            <a href={url} target="_blank" rel="noopener noreferrer">
              Open GitHub form
            </a>
          </details>
          <a
            download={`${p.id.slice(5)}.fstg-plant.json`}
            href={'data:application/json;charset=utf-8,' + encodeURIComponent(json)}
          >
            Download plant file
          </a>
        </>
      )}
    </section>
  );
}
