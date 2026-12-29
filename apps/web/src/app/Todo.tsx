import {
  careChecked as checkedISO,
  careEvidence,
  carePublisher,
  incompleteSite,
  tentativeCare,
  careStillFits,
} from '@fstg/engine';
import { useState } from 'preact/hooks';
import { frostNote, todo, todoIcs } from '../core/todo';
import { plantsInPlan, sources } from '../core/care';
import { placedCrops, cropHazards } from './Cultivated';
import { downloadText } from './download';
import { ctx, setState, speciesById, useStore } from './store';
import './todo.css';
const careChecked = new Date(checkedISO).toLocaleDateString('en-US', {
  dateStyle: 'medium',
  timeZone: 'UTC',
});

export function Todo() {
  const p = useStore().session!.project;
  const now = new Date();
  const crops = placedCrops(p);
  const keyDate = `fstg.record.${p.id}.date`;
  const [date, change] = useState(localStorage.getItem(keyDate) || '');
  const covered = plantsInPlan(p, speciesById);
  const list = todo(p, speciesById, crops, now, date);
  const groups = new Map<string, { name: string; urls: string[]; date: string }[]>();
  for (const c of crops)
    for (const h of cropHazards(c)) {
      const key = [h.text, h.detail].filter(Boolean).join(' · ');
      const group = groups.get(key) ?? [];
      group.push({ name: c.commonName, urls: h.urls, date: h.date });
      groups.set(key, group);
    }
  const rows: ((typeof list.months)[number] & { end?: string; endYear?: number })[] = [];
  for (const m of list.months) {
    const prev = rows.at(-1);
    if (
      prev &&
      ((!m.jobs.length && !prev.jobs.length) ||
        (p.site.defaults.noCare &&
          prev.year === m.year &&
          JSON.stringify(prev.jobs) === JSON.stringify(m.jobs)))
    ) {
      prev.end = m.name.slice(0, 3);
      prev.endYear = m.year;
    } else rows.push({ ...m });
  }
  const seen = new Set<string>();
  function firstMention(name: string) {
    if (seen.has(name)) return name.replace(/ \(not native\)$/, '');
    seen.add(name);
    return name;
  }
  const active = list.months.some((m) => m.jobs.length);
  return (
    <main class="print-sheet todo">
      <div class="print-bar">
        <button onClick={() => setState({ dialog: null })}>← Back</button>
        {active && (
          <>
            <button
              class="primary"
              onClick={() =>
                downloadText('garden-to-do.ics', todoIcs(list, p, now), 'text/calendar')
              }
            >
              Calendar (.ics)
            </button>
            <button onClick={() => window.print()}>Print</button>
          </>
        )}
      </div>
      <h1>To do · {p.name}</h1>
      {p.site.defaults.noCare && (
        <label>
          Planting date{' '}
          <input
            type="date"
            value={date}
            onChange={(e) => {
              change(e.currentTarget.value);
              localStorage.setItem(keyDate, e.currentTarget.value);
            }}
          />
        </label>
      )}
      {p.site.defaults.noCare && (
        <>
          {incompleteSite(p.site.defaults) ? (
            <p>{tentativeCare}</p>
          ) : (
            !careStillFits(p, ctx) && (
              <p>Site conditions changed. Recheck the planting. Usual care is shown below.</p>
            )
          )}
          {!!covered.length && (
            <>
              <p>Plants covered: {covered.map((s) => s.commonName).join(', ')}</p>
              <p>
                Occasional weeding may still be needed after establishment.{' '}
                <a href={sources['MSU planting']} target="_blank" rel="noreferrer">
                  MSU Extension · {careChecked}
                </a>
              </p>
              {covered.some((s) => s.id === 'prairie-smoke') && (
                <p>
                  Prairie smoke needs spring moisture.{' '}
                  <a href={careEvidence['prairie-smoke']!.url} target="_blank" rel="noreferrer">
                    UW Extension · {careChecked}
                  </a>
                </p>
              )}
            </>
          )}
        </>
      )}
      {list.relative && <p>Enter the planting date to add these jobs to your calendar.</p>}
      {list.relative?.map((j) => (
        <section>
          <h2>{j.title}</h2>
          <div>
            <p>
              {j.title.startsWith('Each year') && j.plants.join(', ') + ': '}
              {j.detail}
            </p>
            {j.refs.map((url) => (
              <a href={url} target="_blank" rel="noreferrer">
                {carePublisher(url)} · {careChecked}{' '}
              </a>
            ))}
          </div>
        </section>
      ))}
      {!list.relative && !active && !list.missing.length && (
        <p>
          {p.site.defaults.noCare
            ? p.planting.matrix.length
              ? 'No routine care scheduled. Leave stems standing.'
              : 'Add plants to see seasonal and yearly jobs.'
            : 'Add plants to your plan to see their monthly jobs.'}
        </p>
      )}
      {crops.some((c) => c.sowing?.indoors) && <p>{frostNote}</p>}
      {active &&
        rows.map((m) => (
          <section data-month={m.month}>
            <h2>
              {m.end
                ? `${m.name.slice(0, 3)}${m.endYear !== m.year ? ` ${m.year}` : ''}–${m.end}`
                : m.name}{' '}
              <small>{m.endYear ?? m.year}</small>
            </h2>
            {m.jobs.length ? (
              <ul>
                {m.jobs.map((j, i) => (
                  <li>
                    {m.jobs[i - 1]?.title !== j.title && <strong>{j.title}</strong>}
                    {j.plants.length > 0 && (
                      <div class="todo-names">
                        {j.plants.length > 10 ? (
                          <ul class="todo-columns">
                            {j.plants.map((name) => (
                              <li>{firstMention(name)}</li>
                            ))}
                          </ul>
                        ) : (
                          j.plants.map(firstMention).join(', ')
                        )}
                      </div>
                    )}
                    {j.detail && (
                      <div>
                        {j.detail}{' '}
                        {p.site.defaults.noCare &&
                          !j.msu &&
                          j.title.startsWith('Each year') &&
                          j.refs.map((url) => (
                            <a href={url} target="_blank" rel="noreferrer">
                              {carePublisher(url)} · {careChecked}{' '}
                            </a>
                          ))}
                        {j.msu && (
                          <a href={j.msu} target="_blank" rel="noreferrer">
                            MSU Extension
                          </a>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p>Nothing to do.</p>
            )}
          </section>
        ))}
      {list.missing.length > 0 && (
        <p>No care calendar yet: {list.missing.map(firstMention).join(', ')}</p>
      )}
      {groups.size > 0 && (
        <section>
          <h2>Plant safety</h2>
          <ul class="todo-risks">
            {[...groups].map(([text, items]) => (
              <li>
                <strong>{text}</strong>
                {items.map((item) => (
                  <div>
                    {item.urls.map((url) => (
                      <a target="_blank" rel="noreferrer" href={url}>
                        {item.name}
                      </a>
                    ))}{' '}
                    Checked {item.date}
                  </div>
                ))}
              </li>
            ))}
          </ul>
        </section>
      )}
      {active && (
        <details>
          <summary>Sources</summary>
          {Object.entries(sources).map(([label, url]) => (
            <a href={url} target="_blank" rel="noreferrer">
              {label.replace('MSU ', 'MSU Extension: ')}
            </a>
          ))}
          {crops.map((c) => (
            <p>
              {c.commonName}{' '}
              {c.sowing?.indoors && (
                <a href={c.sowing.indoors.url} target="_blank" rel="noreferrer">
                  Indoor starts: University of Maine Extension (checked {c.sowing.indoors.checked})
                </a>
              )}
              {c.sources.map((url) => (
                <a href={url} target="_blank" rel="noreferrer">
                  {carePublisher(url)}
                </a>
              ))}
            </p>
          ))}
        </details>
      )}
    </main>
  );
}
