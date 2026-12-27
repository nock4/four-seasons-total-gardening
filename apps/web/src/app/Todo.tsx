import { todo, todoIcs } from '../core/todo';
import { sources } from '../core/care';
import { placedCrops, Warnings } from './Cultivated';
import { downloadText } from './download';
import { setState, speciesById, useStore } from './store';
import './todo.css';

export function Todo() {
  const p = useStore().session!.project;
  const now = new Date();
  const crops = placedCrops(p);
  const list = todo(p, speciesById, crops, now);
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
      {!active && !list.missing.length && <p>Add plants to your plan to see their monthly jobs.</p>}
      {active && (
        <details>
          <summary>Sources</summary>
          {Object.entries(sources).map(([label, url]) => (
            <a href={url} target="_blank" rel="noreferrer">
              {label}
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
      <div class="todo-risks">
        {crops.map((c) => (
          <div class="todo-risk">
            <strong>{c.commonName} (not native)</strong>
            <Warnings c={c} hazardsOnly />
          </div>
        ))}
      </div>
      {active &&
        list.months.map((m) => (
          <section data-month={m.month}>
            <h2>
              {m.name} <small>{m.year}</small>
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
                    {j.detail && <div>{j.detail}</div>}
                  </li>
                ))}
              </ul>
            ) : (
              <p>No jobs listed.</p>
            )}
          </section>
        ))}
      {list.missing.length > 0 && <p>No care calendar yet: {list.missing.join(', ')}</p>}
    </main>
  );
}
