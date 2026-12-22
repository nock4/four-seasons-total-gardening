import { useMemo, useState } from 'preact/hooks';
import { bbox } from '@fstg/engine';
import {
  prepLabel,
  phaseBeds,
  phaseCommand,
  savedSchedule,
  moveBed,
  split,
  validLimits,
  springYear,
  type Schedule,
} from '../core/phases';
import { costRange } from '../core/units';
import { ctx, speciesById, useStore, run, setState, getState } from './store';
import './phases.css';

export const tint = (year: number) =>
  ['#e5ad38', '#739cc3', '#db837b', '#71ae91', '#ac90c2'][(year - 1) % 5]!;
export function useYears() {
  const p = useStore().session!.project;
  return useMemo(() => {
    const s = savedSchedule(p);
    return s ? split(phaseBeds(p, ctx, speciesById), s).years : [];
  }, [p]);
}
export function usePhaseFilter(buy = false) {
  const years = useYears(),
    [n, set] = useState(0);
  const phase = years.find((y) => y.year === n);
  return {
    phase,
    filter: years.length > 0 && (
      <label class="phase-filter no-print">
        Phase{' '}
        <select value={n} onChange={(e) => set(+e.currentTarget.value)}>
          <option value={0}>All years</option>
          {years.map((y) => (
            <option value={y.year}>
              {buy ? 'Buy for ' : ''}Year {y.year} only
            </option>
          ))}
        </select>
      </label>
    ),
  };
}
export function Phases() {
  const p = useStore().session!.project;
  const beds = useMemo(() => phaseBeds(p, ctx, speciesById), [p]);
  const [s, set] = useState<Schedule>(
    () =>
      savedSchedule(p) ?? {
        startYear: springYear(),
        budget: 1000,
        hours: 0,
        priority: 'front',
        moves: [],
      },
  );
  const { years } = split(beds, s),
    valid = validLimits(s);
  const [x, y, r, t] = bbox(p.site.lot);
  function field(k: 'budget' | 'hours' | 'startYear', text: string) {
    return (
      <label>
        {text}
        <input
          type="number"
          min="0"
          value={s[k] || ''}
          placeholder="No limit"
          onInput={(e) => set({ ...s, [k]: Number(e.currentTarget.value), moves: [] })}
        />
      </label>
    );
  }
  const colour = (id: string) =>
    tint(years.find((a) => a.beds.some((b) => b.id === id))?.year ?? 0);
  return (
    <div class="print-sheet phase-sheet">
      <div class="print-bar no-print">
        <button onClick={() => setState({ dialog: null })}>Back</button>
        <button
          class="primary"
          disabled={!valid || !beds.length}
          onClick={() => {
            if (run([phaseCommand(s)], 'Phase plan'))
              setState({
                dialog: null,
                view: 'plan',
                phaseMode: true,
                sheetOpen: false,
                fitRev: getState().fitRev + 1,
                fitTo: 'lot',
              });
          }}
        >
          Save & show phases
        </button>
        <button disabled={!valid || !beds.length} onClick={() => window.print()}>
          Print phase plan
        </button>
      </div>
      <main>
        <section>
          <h1>Phase it</h1>
          <div class="phase-fields no-print">
            {field('budget', 'Yearly budget ($)')}
            {field('hours', 'Hours per year')}
            {field('startYear', 'Planting starts')}
            <label>
              First bed
              <select
                value={s.priority}
                onChange={(e) =>
                  set({
                    ...s,
                    priority: e.currentTarget.value === 'front' ? 'front' : 'impact',
                    moves: [],
                  })
                }
              >
                <option value="front">Street side</option>
                <option value="impact">Largest area</option>
              </select>
            </label>
          </div>
          {s.moves.length > 0 && (
            <p class="no-print">Changing these settings resets your bed moves.</p>
          )}
          <p>
            The budget uses the high end of the range. Prep materials count only when you choose a
            prep method.
          </p>
          <details>
            <summary>How we estimate hours</summary>Allow 2 hours per 100 sq ft for prep, then 5
            minutes per small plant, 20 per shrub and 60 per tree. Round up per bed. No paid labor
            or upkeep included.
          </details>
          {valid && years.length > 1 && (
            <svg
              class="phase-map"
              viewBox={`${x - 1} ${y - 1} ${r - x + 2} ${t - y + 2}`}
              aria-label="Phase plan"
            >
              <polygon
                points={p.site.lot.join(' ')}
                fill="none"
                stroke="currentColor"
                stroke-width="0.15"
              />
              {p.site.house && <polygon points={p.site.house.footprint.join(' ')} fill="#d4cabe" />}
              {p.planting.beds.map((b) => (
                <polygon
                  points={b.polygon.join(' ')}
                  fill={colour(b.id) ?? '#ddd'}
                  stroke="currentColor"
                  stroke-width="0.08"
                />
              ))}
            </svg>
          )}
        </section>
        <section>
          {!valid ? (
            <p>Enter a budget or hours and a year from 2000 to 2200.</p>
          ) : !beds.length ? (
            <p>Plant a bed or choose a prep method first.</p>
          ) : (
            <>
              {years.map((a) => (
                <article
                  key={a.year}
                  style={{ borderColor: tint(a.year) }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const id = e.dataTransfer?.getData('application/x-bed');
                    if (beds.some((b) => b.id === id)) set(moveBed(s, id!, a.year));
                  }}
                >
                  <h3>
                    Year {a.year} · {a.date}
                  </h3>
                  <b>
                    {costRange(a.low, a.high)} · {a.hours.toLocaleString('en-US')} h estimated
                  </b>
                  <small class="phase-cost">
                    {a.beds.some((b) => b.method)
                      ? 'Plants and selected prep materials. Labour excluded.'
                      : 'Plants only. Excludes labour and prep materials.'}
                  </small>
                  <p>
                    {a.count.toLocaleString('en-US')} plants in the plan ·{' '}
                    {Math.round(a.ft).toLocaleString('en-US')} sq ft · Plant May–June
                  </p>
                  {a.over && (
                    <p class="phase-over">
                      {s.budget > 0 && a.high > s.budget && (
                        <strong>
                          ${Math.ceil(a.high - s.budget).toLocaleString('en-US')} over your $
                          {s.budget.toLocaleString('en-US')} limit (high estimate)
                        </strong>
                      )}
                      {s.hours > 0 && a.hours > s.hours && (
                        <strong>
                          {(a.hours - s.hours).toLocaleString('en-US')} h over your{' '}
                          {s.hours.toLocaleString('en-US')} h limit
                        </strong>
                      )}
                      {a.beds.some((b) => b.over) &&
                        'Beds stay together. Draw smaller beds or raise the limit.'}
                    </p>
                  )}
                  {a.beds.map((b) => (
                    <div
                      draggable
                      key={b.id}
                      onDragStart={(e) => e.dataTransfer?.setData('application/x-bed', b.id)}
                    >
                      <span>
                        <span class="phase-bed-name" title={b.name}>
                          {b.name}
                        </span>
                        <small>{prepLabel(b.start, b.method)}</small>
                      </span>
                      <select
                        class="no-print"
                        aria-label={`Move ${b.name}`}
                        value={a.year}
                        onChange={(e) => set(moveBed(s, b.id, +e.currentTarget.value))}
                      >
                        {Array.from({ length: Math.min(1000, years.at(-1)!.year + 1) }, (_, i) => (
                          <option value={i + 1}>Year {i + 1}</option>
                        ))}
                      </select>
                    </div>
                  ))}
                </article>
              ))}
            </>
          )}
        </section>
      </main>
    </div>
  );
}
