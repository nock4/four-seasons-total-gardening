import { usePhaseFilter } from './Phases';
import { calendarStart } from '../core/phases';
import { GardenName } from './GardenName';
import { carePlan, plantsInPlan } from '../core/care';
import { prepBeds, type PrepBed } from '../core/prep';

/**
 * Care calendar: this month's jobs in the Inspector's Garden view, and a full-screen sheet
 * (one printed page per season) with an .ics file to add to your own calendar. Built on
 * this device from the plan's plants; no server, no reminders sent.
 */
import { useMemo, useState } from 'preact/hooks';
import {
  bloomLine,
  careFor,
  SEASONS,
  careYears,
  sources,
  stages,
  yearsLabel,
  type CarePlan,
  type CareTask,
} from '../core/care';
import { careIcs } from '../core/ics';
import { downloadText } from './download';
import { setState, speciesById, toast, useStore } from './store';
import './care.css';

const thisMonth = () => new Date().getMonth() + 1;

function useCare(): CarePlan {
  const st = useStore();
  const p = st.session!.project;
  return useMemo(() => careFor(p, speciesById), [p]);
}

function slug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'garden'
  );
}

/** Download the three-year care calendar as an .ics file. */
export function downloadCareIcs(
  plan: CarePlan,
  name: string,
  id: string,
  date: string,
  prep: PrepBed[] = [],
): void {
  const now = new Date();
  const text = careIcs(plan, {
    prep,
    startYear: Number(date.slice(0, 4)),
    startMonth: Number(date.slice(5, 7)),
    garden: name.trim() || 'My garden',
    uid: id,
    notice: id === DEMO_ID ? 'This is the demo yard.' : undefined,
    now,
  });
  downloadText(`${slug(name)}-care.ics`, text, 'text/calendar');
  toast('Calendar file saved. Open it to add the dates to your calendar.');
}

function Task({ t }: { t: CareTask }) {
  const yl = yearsLabel(t);
  return (
    <li class={`care-task care-${t.kind}`}>
      <strong>{t.title}</strong>
      {yl && <span class="care-yr">{yl}</span>}
      <span class="care-detail">{t.detail}</span>
      {t.plants.length > 0 && <span class="care-plants">{t.plants.join(', ')}</span>}
    </li>
  );
}

/** The Garden view's Care section: this month and what's in bloom. */
export function CareSection({ month }: { month: number }) {
  const plan = useCare();
  if (!plan.plantCount) return null;
  const m = plan.months[(month || thisMonth()) - 1]!;
  const current = !month || month === thisMonth();
  return (
    <section
      class="care-now"
      aria-label={current ? 'Care this month' : `Care in ${m.name}`}
      data-testid="care-section"
    >
      <h3 class="insp-sub">
        Care in {m.name}
        {current ? ' (this month)' : ''}
      </h3>
      <ul class="care-list">
        {m.tasks.slice(0, 4).map((t, i) => (
          <li key={i}>
            {t.title}
            {yearsLabel(t) && <span class="care-yr">{yearsLabel(t)}</span>}
          </li>
        ))}
      </ul>
      <p class="small muted">{bloomLine(m) || 'Nothing in bloom this month.'}</p>
      <button data-testid="care-open" onClick={() => setState({ dialog: 'care' })}>
        Year one · Care calendar
      </button>
    </section>
  );
}

import { RecordPages, Guide } from './Record';
import { plantingRecord } from '../core/record';
import { ctx } from './store';

import { Finish } from './Tour';
import { DEMO_ID } from '../core/demo';
export function CareSheet() {
  const st = useStore();
  const p = st.session!.project;
  const { phase, filter } = usePhaseFilter();
  const all = useCare();
  const ids = new Set(phase?.beds.flatMap((b) => b.groups.map((g) => g.id)));
  const plan = phase
    ? carePlan(
        plantsInPlan(p, speciesById).filter((x) => ids.has(x.id)),
        { roadSalt: !!p.site.defaults.roadSalt },
      )
    : all;
  const beds = useMemo(() => plantingRecord(p, ctx, speciesById), [p]).filter(
    (b) => !phase || phase.beds.some((a) => a.id === b.id),
  );
  const tabs = ['Calendar', 'Planting record', 'Seedling guide', 'Plant tags'];
  const [tab, show] = useState(0),
    [year, select] = useState(0);
  const prefix = `fstg.record.${p.id}.`;
  const [customDate, setDate] = useState(() => localStorage.getItem(prefix + 'date') || '');
  const date = phase ? phase.date + '-05-15' : customDate;
  const start = calendarStart(p, date);
  const prep = prepBeds(p, date)
    .filter((b) => b.info && (!phase || phase.beds.some((a) => a.id === b.id)))
    .sort((a, b) => a.start.localeCompare(b.start));
  const months = careYears(plan, Number(start.slice(5, 7)))[year]!.months;
  const safety = new Map(
    beds
      .flatMap((b) => b.groups)
      .filter((g) => g.safety === 'Toxicity warning')
      .map((g) => [g.id, g.name]),
  );
  const sections: typeof SEASONS = [];
  for (const { month } of months) {
    const season = SEASONS.find((s) => s.months.includes(month))!;
    if (sections.at(-1)?.id !== season.id) sections.push({ ...season, months: [] });
    sections.at(-1)!.months.push(month);
  }
  return (
    <div class="print-sheet care-sheet" data-testid="care-sheet">
      <Finish />
      {p.id === DEMO_ID && st.lesson === undefined && !tab && !date && (
        <p class="demo-calendar">Set a planting date for your schedule.</p>
      )}
      <div class="print-bar no-print">
        <button class="ghost" onClick={() => setState({ dialog: null })}>
          ← Back to the plan
        </button>
        <button onClick={() => window.print()}>
          {tab === 3 ? 'Print plant tags' : tab === 1 ? 'Print record' : 'Print or save as PDF'}
        </button>
        {!tab && (
          <button
            data-testid="care-ics"
            disabled={!plan.plantCount && !prep.some((b) => b.start)}
            onClick={() => downloadCareIcs(plan, p.name, p.id, start, prep)}
          >
            Add to my calendar (.ics)
          </button>
        )}
      </div>
      <header class="kit">
        <h1 class={phase ? undefined : 'tab-heading'}>
          {tabs[tab]}
          {phase && ' · Year ' + phase.year}
        </h1>
        {filter}
        <button class="no-print" onClick={() => setState({ dialog: 'observations' })}>
          Observations
        </button>
        <nav class="no-print" aria-label="Year one">
          {tabs.map((t, i) => (
            <button aria-pressed={i === tab} onClick={() => show(i)}>
              {t}
            </button>
          ))}
        </nav>
        {tab !== 2 && (
          <label class="no-print">
            Planting date{' '}
            <input
              type="date"
              disabled={!!phase}
              min="1900-01-01"
              max="9996-12-31"
              value={date}
              onChange={(e) => {
                const d = e.currentTarget;
                if (d.validity.valid) {
                  setDate(d.value);
                  localStorage.setItem(prefix + 'date', d.value);
                }
              }}
            />
          </label>
        )}
        <p class="small">
          {p.name.trim() !== tabs[tab] && (
            <span class="garden-heading" title={p.name}>
              <GardenName name={p.name} />
            </span>
          )}
          {date && `Planting date: ${date}`}
        </p>
      </header>
      {!tab && !year && prep.length > 0 && (
        <section class="kit prep-calendar">
          <h2>Before planting · Site prep</h2>
          {prep.map((b) => (
            <article>
              <b>
                {b.start || 'Set a planting date'} · {b.name} · {b.info?.[0]}
              </b>
              <p>
                {b.info?.[3]} {b.warning}
              </p>
            </article>
          ))}
          <p class="small">Dates are rules of thumb.</p>
          <button class="no-print" onClick={() => setState({ dialog: 'prep', prepBed: undefined })}>
            Get the ground ready
          </button>
        </section>
      )}
      {!plan.plantCount ? (
        <p>Plant a bed to see its care schedule.</p>
      ) : tab === 2 ? (
        <Guide beds={beds} open={() => show(1)} />
      ) : tab ? (
        <RecordPages beds={beds} prefix={prefix} tags={tab === 3} date={date} />
      ) : (
        <>
          <div class="kit">
            <nav class="no-print">
              {stages.map((_, i) => (
                <button aria-pressed={i === year} onClick={() => select(i)}>
                  Year {i + 1}
                </button>
              ))}
            </nav>
            <h2>
              <span class="sr-only">Year {year + 1} · </span>
              {stages[year]}
            </h2>
            <p>Growth and bloom times vary.</p>
            <p class="small no-print">
              {!date && 'Preview starts in May. '}Calendar: all three years, on the first of each
              month. Print: one year.
            </p>
            {safety.size > 0 && (
              <aside class="care-alert small">
                <strong>Toxicity warning</strong>
                <br />
                Harmful if eaten — keep pets and children from chewing them.
                <div>
                  {[...safety].map(([id, name]) => (
                    <button class="ghost" onClick={() => setState({ dialog: null, infoId: id })}>
                      {name}
                    </button>
                  ))}
                </div>
              </aside>
            )}
            <details>
              <summary>Sources checked Dec 2026</summary>
              <p class="small">
                {Object.entries(sources).map(([name, url]) => (
                  <a href={url} target="_blank" rel="noreferrer">
                    {name}{' '}
                  </a>
                ))}
              </p>
            </details>
          </div>
          {sections.map((s) => (
            <section class="sheet care-season" data-testid={`care-${s.id}`}>
              <header class="sheet-head">
                <h1>{s.name} care</h1>
              </header>
              {s.months.map((n) => {
                const m = months.find((a) => a.month === n)!;
                return (
                  <article class="care-month" aria-label={m.name}>
                    <h2>
                      {m.name}{' '}
                      {Number(start.slice(0, 4)) + year + Number(n < Number(start.slice(5, 7)))}
                      {n === thisMonth() && <span class="care-nowtag">This month</span>}
                    </h2>
                    <ul class="care-tasks">
                      {m.tasks.map((t) => (
                        <Task t={t} />
                      ))}
                    </ul>
                    {!m.tasks.length && <p>No scheduled jobs.</p>}
                    {m.blooming.length > 0 && <p class="care-bloom small">{bloomLine(m)}</p>}
                  </article>
                );
              })}
            </section>
          ))}
          <section class="sheet">
            <h2>First flowers</h2>
            {plan.flowers.map((f) => (
              <p>
                <strong>
                  <GardenName name={f.name} />
                </strong>{' '}
                · {f.usualStart || 'Month unknown'} · {f.first}
              </p>
            ))}
          </section>
        </>
      )}
    </div>
  );
}
