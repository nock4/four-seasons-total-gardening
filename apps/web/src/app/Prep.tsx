import { Tip } from './Tip';
import type { Phase } from '../core/phases';
import { useState } from 'preact/hooks';
import { Label } from './Catalogue';
import { setState, useStore } from './store';
import { costRange } from '../core/units';
import {
  prepBeds,
  prepSources,
  methods,
  ground,
  shopping,
  dateKey,
  prepKey,
  type Settings,
  type PrepBed,
} from '../core/prep';
import './prep.css';

const pretty = (d: string) =>
  new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
function Sources() {
  return (
    <p class="small prep-links">
      Checked Dec 2026 ·{' '}
      {Object.entries(prepSources).map(([name, url]) => (
        <a href={url} target="_blank" rel="noreferrer">
          {name}
        </a>
      ))}
    </p>
  );
}
function Volume({ name, yards, bags }: { name: string; yards: number; bags: number }) {
  return yards > 0 ? (
    <p>
      <b>{name}</b> · {yards.toFixed(2)} cu yd or {bags} × 2 cu ft bags
    </p>
  ) : null;
}
function Details({ bed: b }: { bed: PrepBed }) {
  const q = b.items;
  if (!b.info || !q) return <p>Choose a method in Get the ground ready.</p>;
  return (
    <div class="prep-details">
      <h2>{b.info[0]}</h2>
      <p>
        <b>{b.info[1]}.</b> {b.info[2]}
      </p>
      {b.warning && <p class="prep-warning">{b.warning}</p>}
      {b.s.ground === 'Existing garden' && (
        <p class="prep-warning">Mark plants to keep. Leave them uncovered and undisturbed.</p>
      )}
      <p>{b.info[3]}</p>
      <div class="prep-time">
        <strong>
          {b.start
            ? `${b.s.method === 'herb' ? 'Read the label' : 'Start'} by ${pretty(b.start)}`
            : 'Set a planting date in Year one'}
        </strong>
        {b.start && (
          <div>Plant {pretty(b.date)} · Timing is a rule of thumb. Check for regrowth first.</div>
        )}
      </div>
      {b.start && new Date(b.start + 'T23:59:59') < new Date() && (
        <p class="prep-warning">
          That start date has passed. If you haven’t started, compare methods or move the planting
          date.
        </p>
      )}
      <h3>Materials for {b.ft.toFixed(1)} sq ft</h3>
      {q.cardboard > 0 && (
        <p>
          <b>Cardboard</b> · {q.cardboard} sq ft including {b.s.overlap}% extra for overlap. Allow
          about 50% for 8–10 in seams, more for small boxes.
        </p>
      )}
      <Volume name={`Mulch at ${b.s.depth} in`} {...q.mulch} />
      <Volume name={`Compost at ${b.s.compost} in`} {...q.compost} />
      <p class="small">
        Estimated bulk cost: ${q.cost.toFixed(2)} · Cardboard, mulch and compost only.
      </p>
    </div>
  );
}
export function Prep() {
  const st = useStore(),
    p = st.session!.project;
  const [id, pick] = useState(st.prepBed),
    [beds, refresh] = useState(() => prepBeds(p));
  const b = beds.find((v) => v.id === id) ?? beds[0];
  function update(change: Partial<Settings>) {
    if (!b) return;
    localStorage.setItem(prepKey(p, b.id), JSON.stringify({ ...b.s, ...change }));
    refresh(prepBeds(p));
  }
  function number(key: 'cardPrice' | 'mulchPrice' | 'compostPrice' | 'overlap', label: string) {
    return (
      <label>
        {label}
        <input
          type="number"
          min="0"
          step="any"
          value={b?.s[key]}
          onChange={(e) => {
            const n = e.currentTarget;
            if (n.value && n.validity.valid) update({ [key]: n.valueAsNumber });
            else n.value = String(b?.s[key]);
          }}
        />
      </label>
    );
  }
  return (
    <div class="print-sheet prep">
      <div class="print-bar">
        <button class="ghost" onClick={() => setState({ dialog: null })}>
          ← Back to the plan
        </button>
        <button onClick={() => setState({ dialog: 'care' })}>Year one</button>
        <button class="primary" onClick={() => setState({ dialog: 'print' })}>
          Install sheet
        </button>
      </div>
      <section class="sheet">
        <Label title="Site prep" />
        <h1>Get the ground ready</h1>
        <Tip feature="prep" />
        {!b ? (
          <p>Draw a bed on the plan first.</p>
        ) : (
          <>
            <div class="prep-inputs">
              <label>
                Bed
                <select value={b.id} onChange={(e) => pick(e.currentTarget.value)}>
                  {beds.map((v) => (
                    <option value={v.id}>{v.name}</option>
                  ))}
                </select>
              </label>
              <label>
                Planting date · Year one
                <input
                  type="date"
                  min="1900-01-01"
                  max="9996-12-31"
                  value={b.date}
                  onChange={(e) => {
                    if (e.currentTarget.validity.valid) {
                      localStorage.setItem(dateKey(p), e.currentTarget.value);
                      refresh(prepBeds(p));
                    }
                  }}
                />
              </label>
            </div>
            <h3>What’s there now?</h3>
            <div class="prep-options">
              {ground.map((g) => (
                <button
                  aria-pressed={g === b.s.ground}
                  onClick={() => update({ ground: g, method: g === b.s.ground ? b.s.method : '' })}
                >
                  {g}
                </button>
              ))}
            </div>
            <div class="prep-cols">
              <div>
                <h3>
                  Method · {b.light} · {b.ft.toFixed(1)} sq ft
                </h3>
                {Object.entries(methods).map(([k, m]) => (
                  <button
                    class="prep-choice"
                    disabled={!b.s.ground}
                    aria-pressed={b.s.method === k}
                    onClick={() =>
                      update({
                        method: k as Settings['method'],
                        depth: k === 'sheet' ? Math.max(3, b.s.depth) : b.s.depth,
                      })
                    }
                  >
                    {m[0]}
                    <small>{m[1]}</small>
                  </button>
                ))}
              </div>
              <div aria-live="polite">
                {b.info ? (
                  <>
                    <Details bed={b} />
                    <div class="prep-inputs">
                      {(['depth', 'compost'] as const).map((key) => (
                        <label>
                          {key === 'depth' ? 'Mulch' : 'Compost'} depth
                          <select
                            value={b.s[key]}
                            onChange={(e) => update({ [key]: Number(e.currentTarget.value) })}
                          >
                            {(key === 'compost'
                              ? [0, 1, 2]
                              : b.s.method === 'sheet'
                                ? [3, 4]
                                : [0, 2, 3, 4]
                            ).map((n) => (
                              <option value={n}>{n ? `${n} in` : 'None'}</option>
                            ))}
                          </select>
                        </label>
                      ))}
                    </div>
                    <details>
                      <summary>
                        Edit price estimates{b.s.method === 'sheet' ? ' and overlap' : ''}
                      </summary>
                      <div class="prep-inputs">
                        {b.s.method === 'sheet' && (
                          <>
                            {number('overlap', 'Extra cardboard (%)')}
                            {number('cardPrice', 'Cardboard ($/sq ft)')}
                          </>
                        )}
                        {number('mulchPrice', 'Mulch ($/cu yd)')}
                        {number('compostPrice', 'Compost ($/cu yd)')}
                      </div>
                    </details>
                  </>
                ) : (
                  <p>
                    Choose {b.s.ground ? 'a method' : 'the ground cover and a method'} to see when
                    to start and how much to buy.
                  </p>
                )}
              </div>
            </div>
            <Sources />
            <p class="muted small">
              Saved on this device for this plan. The planting date applies to all beds.
            </p>
          </>
        )}
      </section>
    </div>
  );
}
export function PrepPages() {
  const p = useStore().session!.project;
  return (
    <>
      {prepBeds(p).map((b) => (
        <section class="sheet prep-page">
          <Label title="Site prep" />
          <h1>{b.name}</h1>
          <p>
            {b.s.ground || 'Ground not checked'} · {b.light} · {b.ft.toFixed(1)} sq ft
          </p>
          <Details bed={b} />
          <Sources />
          <button class="no-print" onClick={() => setState({ dialog: 'prep', prepBed: b.id })}>
            Get the ground ready
          </button>
        </section>
      ))}
    </>
  );
}
export function PrepShopping({ phase }: { phase?: Phase | undefined }) {
  const session = useStore().session!,
    q = shopping(
      prepBeds(session.project).filter((b) => !phase || phase.beds.some((a) => a.id === b.id)),
    ),
    cost = session.report.totals?.cost;
  if (!q.mulch && !q.cardboard && !q.compost) return null;
  return (
    <div class="prep-shopping">
      <h3>Site prep · ${q.cost.toFixed(2)} estimate</h3>
      {q.cardboard > 0 && <p>Cardboard · {q.cardboard} sq ft</p>}
      {q.mulch > 0 && <p>Mulch · {q.mulch.toFixed(2)} cu yd</p>}
      {q.compost > 0 && <p>Compost · {q.compost.toFixed(2)} cu yd</p>}
      {cost && (
        <b>
          Plants and materials ·{' '}
          {costRange(phase?.low ?? cost.low + q.cost, phase?.high ?? cost.high + q.cost)}
        </b>
      )}
    </div>
  );
}
