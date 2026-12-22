import { useState } from 'preact/hooks';
import { neighbourCheck, proposal, cities, preferences, unchecked } from '../core/neighbour';
import { careFor, plantsInPlan, sources } from '../core/care';
import { previewCommands, diffPlans } from '../core/ai';
import { safety } from '../core/swaps';
import { useStore, setState, allSpecies, speciesById, ctx } from './store';

import './neighbour.css';
const tabs = ['Looks intentional', 'Local rules', 'Yard sign', 'About this garden'];
export function Neighbour() {
  const st = useStore(),
    session = st.session!,
    p = session.project;
  const [tab, show] = useState(0),
    [index, pick] = useState(0),
    [size, resize] = useState(0),
    [walk, side] = useState(false),
    [message, say] = useState('');
  const [opts, update] = useState(() => preferences(p));
  function save(key: string, value: string) {
    localStorage.setItem(opts.key + key, value);
    update(preferences(p));
  }
  const { city, limit } = opts;
  const check = neighbourCheck(p, ctx, opts);
  const high = Math.max(1, limit, ...check.rows.map((r) => r.inches ?? 0));
  const plants = plantsInPlan(p, speciesById);
  const jobs = careFor(p, speciesById).months.flatMap((m) => m.tasks);
  function preview(kind: 'sign' | 'edging' | 'border') {
    const commands = proposal(p, ctx, index, kind, walk);
    const after = commands.length && previewCommands(p, commands, ctx);
    if (!after) return say('No clear stretch or matching low plant here. Try another side or bed.');
    const plant = commands[0]?.type === 'drawDrift' ? speciesById.get(commands[0].speciesId) : null;
    setState({
      dialog: null,
      selected: null,
      sheetOpen: false,
      view: 'plan',
      panel: 'details',
      tool: 'select',
      toast: null,
      aiPreview: {
        ...after,
        commands,
        note: plant
          ? `Neat edge, wild middle · ${plant.commonName}`
          : kind === 'sign'
            ? 'Garden sign'
            : 'Low steel edging',
        neighbour: true,
        swapSafety: plant ? safety(plant) + ' Check soil and light before planting.' : undefined,
        fixes: [],
        stale: false,
        diff: diffPlans(session, after, allSpecies, ctx),
      },
    });
  }
  return (
    <div class="print-sheet neighbour">
      <div class="print-bar no-print">
        <button class="ghost" onClick={() => setState({ dialog: null })}>
          ← Back to the plan
        </button>
        {tab >= 2 && (
          <button class="primary" onClick={() => window.print()}>
            Print or save as PDF
          </button>
        )}
      </div>
      <div class="nb-page">
        <header class="no-print">
          <nav>
            {tabs.map((t, i) => (
              <button aria-pressed={tab === i} onClick={() => show(i)}>
                {t}
              </button>
            ))}
          </nav>
        </header>
        {tab === 0 && (
          <>
            <h1 class="tab-heading">Looks intentional</h1>

            {check.cues.map((c) => (
              <div class="nb-line">
                <strong>{c.name}</strong>
                <span>{c.seen ? 'On the plan' : c.try}</span>
              </div>
            ))}
            <p class="small">
              Check the actual sightline from the street. A clear walk is only a clue.
            </p>
            {p.planting.beds.length ? (
              <section class="nb-frame">
                <p>A low native border leaves the middle loose.</p>
                <nav>
                  <select
                    aria-label="Bed"
                    value={index}
                    onChange={(e) => {
                      pick(+e.currentTarget.value);
                      say('');
                    }}
                  >
                    {p.planting.beds.map((b, i) => (
                      <option value={i}>
                        Bed {i + 1} · {b.label || b.id}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Side"
                    value={walk ? 'walk' : 'street'}
                    onChange={(e) => {
                      side(e.currentTarget.value === 'walk');
                      say('');
                    }}
                  >
                    <option value="street">Street side</option>
                    {p.site.hardscape.some((h) => h.kind === 'walk') && (
                      <option value="walk">Walk side</option>
                    )}
                  </select>
                </nav>
                <nav>
                  <button class="primary" onClick={() => preview('border')}>
                    Preview border
                  </button>
                  <button onClick={() => preview('edging')}>Preview low edging</button>
                  <button onClick={() => preview('sign')}>Preview sign</button>
                </nav>
                <div role="status">{message}</div>
              </section>
            ) : (
              <p>Draw a bed to preview a border.</p>
            )}
            <h2>From the street</h2>
            <p>First 2 ft of each front bed. {check.streetAssumed && 'Street assumed south.'}</p>
            <label>
              Height limit{' '}
              <select value={limit} onChange={(e) => save('limit', e.currentTarget.value)}>
                {[0, 6, 8, 12, 18, 24, 30, 36, 48, 60].map((n) => (
                  <option value={n}>{n ? `${n} in` : 'None'}</option>
                ))}
              </select>
            </label>
            {Array.from(new Set(check.rows.map((r) => r.bed))).map((b) => {
              const rows = check.rows.filter((r) => r.bed === b);
              return (
                <section>
                  <h3>
                    Bed {b} · up to {Math.max(...rows.map((r) => r.inches ?? 0))} in
                  </h3>
                  <svg viewBox="0 0 320 65" role="img" aria-label={`Bed ${b} street elevation`}>
                    {rows.map((r) => (
                      <path
                        d={`M${10 + 300 * r.position} 63 v-${(58 * (r.inches ?? 0)) / high}`}
                        stroke={r.over ? '#92472b' : '#52694c'}
                        stroke-width="9"
                      />
                    ))}
                    {limit > 0 && (
                      <path
                        d={`M0 ${63 - (58 * limit) / high}h320`}
                        stroke="currentColor"
                        stroke-dasharray="4 3"
                      />
                    )}
                  </svg>
                  {Array.from(new Map(rows.map((r) => [r.speciesId, r])).values()).map((r) => (
                    <div class="small">
                      {r.over && <strong>Over · </strong>}
                      {speciesById.get(r.speciesId)?.commonName ?? r.speciesId} ·{' '}
                      {r.inches ? `${r.inches} in` : 'not checked'}
                    </div>
                  ))}
                </section>
              );
            })}
            {!check.rows.length && <p>No front-edge plants found.</p>}
            <p class="small">
              Design sources · checked Dec 2026
              <br />
              {Object.entries(check.references).map(([k, url]) => (
                <a target="_blank" rel="noreferrer" href={url}>
                  {k}{' '}
                </a>
              ))}
            </p>
          </>
        )}
        {tab === 1 && (
          <>
            <h1 class="tab-heading">Local rules</h1>
            <label>
              Michigan city{' '}
              <select
                value={city?.city ?? ''}
                onChange={(e) => save('city', e.currentTarget.value)}
              >
                <option value="">Other / not sure</option>
                {cities.map((c) => (
                  <option>{c.city}</option>
                ))}
              </select>
            </label>
            <section class="nb-frame">
              {city ? (
                <>
                  <h2>{city.city}</h2>
                  <strong>{city.height}</strong>
                  <p>{city.exemption}</p>
                  <a href={city.url} target="_blank" rel="noreferrer">
                    {city.sourceTitle}
                  </a>
                  {city.additional && (
                    <>
                      {' '}
                      ·{' '}
                      <a href={city.additional} target="_blank" rel="noreferrer">
                        {city.city === 'Ann Arbor'
                          ? 'MLive'
                          : city.city === 'Livonia'
                            ? 'Committee minutes'
                            : 'City guidance'}
                      </a>
                    </>
                  )}{' '}
                  · checked{' '}
                  <time dateTime={city.checked}>
                    {new Date(city.checked).toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                      timeZone: 'UTC',
                    })}
                  </time>
                </>
              ) : (
                unchecked
              )}
              <p>Not legal advice. Check the current ordinance or call your city.</p>
            </section>
            <p>
              The Michigan{' '}
              <a href="https://legislature.mi.gov/Laws/MCL?objectName=mcl-247-62">
                Noxious Weeds Act
              </a>{' '}
              names 11 plants.{' '}
              <a href="https://legislature.mi.gov/documents/2023-2024/publicact/archive/2024-PA-0013.pdf">
                2024 PA 13
              </a>{' '}
              excluded milkweed effective April 2, 2025. Local governments can add plants.
            </p>
            <p class="small">State sources checked Dec 2026</p>
          </>
        )}
        {tab === 2 && (
          <>
            <nav class="no-print">
              {['Letter', '12 × 18 in', 'Square · 6 in'].map((label, i) => (
                <button aria-pressed={size === i} onClick={() => resize(i)}>
                  {label}
                </button>
              ))}
            </nav>
            <style>{`@page { size: ${['8.5in 11in', '12in 18in', '6in 6in'][size]}; margin:0; }`}</style>
            <article class={`yard-sign ${['letter', 'tall', 'square'][size]}`}>
              <svg viewBox="0 0 240 110" aria-hidden="true">
                {[45, 120, 195].map((x, i) => (
                  <g transform={`translate(${x} ${i === 1 ? 30 : 54})`} stroke="currentColor">
                    <path
                      d="M0 0V56Q-25 54 -28 31Q-5 34 0 56Q3 31 28 31Q24 54 0 56"
                      fill="#a9b7a0"
                    />
                    {Array.from({ length: 9 }, (_, j) => (
                      <ellipse
                        ry="13"
                        rx="6"
                        cy="-15"
                        transform={`rotate(${j * 40})`}
                        fill={i === 1 ? '#e3b7ae' : '#b9c8d3'}
                      />
                    ))}
                    <circle r="9" fill="#d1a93a" />
                  </g>
                ))}
              </svg>
              <h1>Native garden</h1>
              <p>Bees & birds</p>
            </article>
          </>
        )}
        {tab === 3 && (
          <article class="nb-about">
            <h1 class="tab-heading">About this garden</h1>
            <p>
              Flowers can feed{' '}
              <a href="https://grandrapidsmi.gov/Government/Departments/Sustainability/Climate-Change/Pollinator-Guide">
                pollinators
              </a>
              . A <a href="https://www.epa.gov/soakuptherain/soak-rain-rain-gardens">rain garden</a>{' '}
              can help runoff soak into the soil.
            </p>
            <h2>What’s planted</h2>
            <p>{plants.map((s) => s.commonName).join(' · ') || 'No plants yet.'}</p>
            <p class="small">
              Toxicity not checked unless noted.{' '}
              {plants
                .filter((s) => s.toxic.toxic || s.cautions?.length)
                .map((s) => (
                  <div>
                    <strong>{s.commonName}</strong>: {safety(s)}
                  </div>
                ))}
            </p>
            <h2>First-year care</h2>
            {['water', 'weed', 'leaves'].map((k) => {
              const job = jobs.find((t) => t.kind === k);
              return (
                job && (
                  <p>
                    {job.title}. {job.detail}
                  </p>
                )
              );
            })}
            <p class="small">
              Grand Rapids · US EPA · <a href={sources['MSU planting']}>MSU Extension</a> · checked
              Dec 2026
            </p>
            <h2>Contact __________________</h2>
          </article>
        )}
      </div>
    </div>
  );
}
