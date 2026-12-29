import { useState } from 'preact/hooks';
import type { Program, ProgramInput } from '@fstg/schemas';
import {
  matches,
  notice,
  programArea,
  published,
  regionalCities,
  nurseries,
} from '../core/programs';
import { programFeatures } from '../core/programFeatures';
import { useStore, setState, speciesById } from './store';
import './Programs.css';

const counties =
  'Alcona|Alger|Allegan|Alpena|Antrim|Arenac|Baraga|Barry|Bay|Benzie|Berrien|Branch|Calhoun|Cass|Charlevoix|Cheboygan|Chippewa|Clare|Clinton|Crawford|Delta|Dickinson|Eaton|Emmet|Genesee|Gladwin|Gogebic|Grand Traverse|Gratiot|Hillsdale|Houghton|Huron|Ingham|Ionia|Iosco|Iron|Isabella|Jackson|Kalamazoo|Kalkaska|Kent|Keweenaw|Lake|Lapeer|Leelanau|Lenawee|Livingston|Luce|Mackinac|Macomb|Manistee|Marquette|Mason|Mecosta|Menominee|Midland|Missaukee|Monroe|Montcalm|Montmorency|Muskegon|Newaygo|Oakland|Oceana|Ogemaw|Ontonagon|Osceola|Oscoda|Otsego|Ottawa|Presque Isle|Roscommon|Saginaw|Sanilac|Schoolcraft|Shiawassee|St. Clair|St. Joseph|Tuscola|Van Buren|Washtenaw|Wayne|Wexford'.split(
    '|',
  );
function checked(date: string) {
  return new Date(date + 'T12:00:00Z').toLocaleDateString('en-US', {
    dateStyle: 'medium',
    timeZone: 'UTC',
  });
}
function Card({ p }: { p: Program }) {
  return (
    <article tabIndex={-1} data-program={p.id}>
      <strong>{p.name}</strong>
      <small>
        {p.operator}
        {programArea(p) === 'National' && ' · National'}
      </small>
      <p>{p.amount}</p>
      <p>
        <b>Who:</b> {p.eligibility}
      </p>
      <p>
        <b>When:</b> {p.timing}
      </p>
      <div class="program-source">
        <a href={p.url} target="_blank" rel="noreferrer">
          Official page ↗ · {new URL(p.url).hostname}
        </a>
        <small>Checked {checked(p.checked)}</small>
      </div>
      <details>
        <summary>Requirements</summary>
        <p>{p.requirements}</p>
        {p.tenure !== 'Not listed' && <p>Renters and owners: {p.tenure}</p>}
        {p.boundary !== 'Not listed' && <p>Service area: {p.boundary}</p>}
        <p>{p.apply}</p>
        {p.sources
          .filter((s) => s.url !== p.url)
          .map((s) => (
            <p key={s.id}>
              <a href={s.url} target="_blank" rel="noreferrer">
                {s.id === 4
                  ? 'July 2026 FAQ'
                  : s.id === 23
                    ? 'Rain garden guide'
                    : new URL(s.url).hostname}
              </a>
            </p>
          ))}
      </details>
    </article>
  );
}
export function ProgramsPanel() {
  const st = useStore();
  const session = st.session!;
  const { features, share, unknown } = programFeatures(session, speciesById, st.programLawn);
  const lawn = session.report.totals?.areas.lawn;
  const [all, setAll] = useState(false);
  const [audience, setAudience] = useState<NonNullable<ProgramInput['audience']>>('general');
  const location = st.programLocation ?? {};
  const county = location.county?.replace(/ County$/i, '') ?? '';
  const cities = new Set(
    published()
      .filter((p) => !county || (p.counties ?? [p.area]).includes(county))
      .flatMap((p) => p.municipalities),
  );
  for (const [city, area] of Object.entries(regionalCities))
    if (!county || county === area) cities.add(city);
  const growers = nurseries(location);
  if (location.municipality) cities.add(location.municipality);
  const list = matches({ location, features, audience });
  const hint = features
    .map((f) =>
      list.find((p) => p.features.includes(f) && p.window === 'listed' && p.type !== 'sale'),
    )
    .find(Boolean);
  const visible = all ? list : list.slice(0, 3);
  const reason =
    hint?.id === 'mi-45'
      ? 'Free design visit · Washtenaw County'
      : hint && `${hint.amount} · ${programArea(hint)}`;
  return (
    <div class="programs">
      {hint && (
        <a class="program-hint" href={hint.url} target="_blank" rel="noreferrer">
          <span>{hint.name} ↗</span>
          <small>{reason}</small>
        </a>
      )}
      <details>
        <summary>Programs</summary>
        {!county && !location.municipality && (
          <p>Set your address or choose a county for local programs.</p>
        )}
        <label>
          Michigan county
          <select
            value={county}
            onChange={(e) => {
              setAll(false);
              setState({ programLocation: { county: e.currentTarget.value } });
            }}
          >
            <option value="">Statewide</option>
            {counties.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        {!!cities.size && (
          <label>
            City or township
            <select
              value={location.municipality ?? ''}
              onChange={(e) =>
                setState({ programLocation: { county, municipality: e.currentTarget.value } })
              }
            >
              <option value="">Not listed or unsure</option>
              {[...cities].sort().map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        )}
        <label>
          Programs for
          <select
            value={audience}
            onChange={(e) => setAudience(e.currentTarget.value as typeof audience)}
          >
            <option value="general">Home gardens</option>
            <option value="organization">Schools and groups</option>
            <option value="producer">Farms and forests</option>
          </select>
        </label>
        {share !== null && (
          <p>
            Michigan natives: {share}% by plant count{unknown ? ` (${unknown} not checked)` : ''}
          </p>
        )}
        {!!lawn && st.programLawn === undefined && (
          <button onClick={() => setState({ programLawn: lawn })}>
            Use this lawn as the starting size
          </button>
        )}
        {growers.length > 0 && (
          <section class="growers">
            <h4>Native plant nurseries</h4>
            {growers.map((g) => (
              <p key={g.url}>
                <a href={g.url} target="_blank" rel="noreferrer">
                  {g.name}
                </a>{' '}
                · {g.town}
                <small>
                  {new URL(g.url).hostname} · Checked {checked(g.checked)}
                </small>
              </p>
            ))}
          </section>
        )}
        {!list.length ? (
          <p>No reviewed matches yet.</p>
        ) : (
          <>
            {(['local', 'billing', 'classes'] as const).map((group) => {
              const rows = visible.filter(
                (p) =>
                  (p.window === 'automatic'
                    ? 'billing'
                    : ['training', 'sale'].includes(p.type)
                      ? 'classes'
                      : 'local') === group,
              );
              return rows.length ? (
                <div key={group}>
                  {group !== 'local' && (
                    <h4>{group === 'billing' ? 'Already on the bill' : 'Classes and sales'}</h4>
                  )}
                  {rows.map((p) => (
                    <Card key={p.id} p={p} />
                  ))}
                </div>
              ) : null;
            })}
            {list.length > 3 && (
              <button onClick={() => setAll(!all)}>
                {all ? 'Show fewer' : `All programs (${list.length})`}
              </button>
            )}
            <small>{notice}</small>
          </>
        )}
      </details>
    </div>
  );
}
