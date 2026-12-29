import { useState } from 'preact/hooks';
import { todo, todoIcs } from '../core/todo';
import { sources } from '../core/care';
import { placedCrops, cropHazards } from './Cultivated';
import { downloadText } from './download';
import { setState, speciesById, useStore } from './store';
import './todo.css';

export function Todo() {
  const p = useStore().session!.project;
  const now = new Date();
  const crops = placedCrops(p);
  const keyDate = `fstg.record.${p.id}.date`;
  const [date, change] = useState(localStorage.getItem(keyDate) || '');
  const list = todo(p, speciesById, crops, now, date);
  const groups = new Map<string, { name: string; urls: string[]; date: string }[]>();
  for (const c of crops)
    for (const h of cropHazards(c)) {
      const key = [h.text, h.detail].filter(Boolean).join(' · ');
      const group = groups.get(key) ?? [];
      group.push({ name: c.commonName, urls: h.urls, date: h.date });
      groups.set(key, group);
    }
  const rows: ((typeof list.months)[number] & { end?: string })[] = [];
  for (const m of list.months) {
    const prev = rows.at(-1);
    if (
      prev &&
      ((!m.jobs.length && !prev.jobs.length) ||
        (p.site.defaults.noCare &&
          prev.year === m.year &&
          JSON.stringify(prev.jobs) === JSON.stringify(m.jobs)))
    )
      prev.end = m.name.slice(0, 3);
    else rows.push({ ...m });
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
      {!active && !list.missing.length && (
        <p>
          {p.site.defaults.noCare && p.planting.matrix.length
            ? 'No routine care scheduled. Leave stems standing.'
            : 'Add plants to your plan to see their monthly jobs.'}
        </p>
      )}
      {active &&
        rows.map((m) => (
          <section data-month={m.month}>
            <h2>
              {m.end ? `${m.name.slice(0, 3)}–${m.end}` : m.name}{' '}
              {!m.end && <small>{m.year}</small>}
            </h2>
            {m.jobs.length ? (
              <ul>
                {m.jobs.map((j) => (
                  <li>
                    <strong>{j.title}</strong>
                    {j.plants.length > 0 && (
                      <div class="todo-names">
                        {j.plants.length > 10 ? (
                          <ul class="todo-columns">
                            {j.plants.map((name) => (
                              <li>{name}</li>
                            ))}
                          </ul>
                        ) : (
                          j.plants.join(', ')
                        )}
                      </div>
                    )}
                    {j.detail && (
                      <div>
                        {j.detail}{' '}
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
      {list.missing.length > 0 && <p>No care calendar yet: {list.missing.join(', ')}</p>}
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
                        {item.name} (not native)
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
              {c.commonName} (not native){' '}
              {c.sources.map((url) => (
                <a href={url} target="_blank" rel="noreferrer">
                  {new URL(url).hostname}
                </a>
              ))}
            </p>
          ))}
        </details>
      )}
    </main>
  );
}
