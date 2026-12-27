import { nextGardenName } from '../core/storage';
import { saveTime } from '../core/saveTime';
import { DriveActions } from './Drive';
import { GardenWalk, StartWithAI } from './Landing';
/**
 * Start screen: two big ways in ("Design my yard", "Pick a ready-made plan"), small links
 * for a file, the demo yard and how it works, and the gardens on this device (shown first
 * when there are any).
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { deleteProject, type SavedProjectMeta } from '../core/storage';
import { newProject } from '../core/projectFile';
import { parseLen, toDisplay, type UnitSystem } from '../core/units';
import { Learn } from './Learn';
import { importFile, listProjects, openDemo, openSaved, openShowcase } from './files';
import { getState, openProject, setState, toast, useStore } from './store';
import { saveProject } from '../core/storage';
import { AboutSheet, HelpSheet } from './Welcome';

export function Start() {
  const st = useStore();
  const [saved, setSaved] = useState<SavedProjectMeta[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [more, setMore] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const refresh = () =>
    listProjects()
      .then(setSaved)
      .catch(() => setSaved([]));
  useEffect(() => {
    void refresh();
  }, []);
  const returning = !!saved?.length;

  const gardens = returning && (
    <section class="saved-list" aria-labelledby="saved-h">
      <h2 id="saved-h">Gardens in this browser</h2>
      <ul>
        {saved!.map((p) => (
          <li key={p.id}>
            <button class="link big" onClick={() => void openSaved(p.id)}>
              {p.name.trim() || 'My garden'}
            </button>
            <span class="muted small">edited {saveTime(p.updatedAt)}</span>
            <button
              class="ghost small"
              aria-label={`Delete ${p.name.trim() || 'My garden'}`}
              onClick={() => {
                if (confirm(`Delete “${p.name}” from this device? This can't be undone.`))
                  void deleteProject(p.id).then(refresh);
              }}
            >
              Delete
            </button>
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <div class={`start cover landing${returning ? ' returning' : ''}`}>
      <GardenWalk />
      <main class="start-inner landing-inner">
        <header class="hero">
          <h1>
            Four Seasons <br />
            Total Gardening
          </h1>
          <p class="small">Free. No account. Gardens save in this browser by default.</p>
        </header>
        {gardens}
        {creating ? (
          <NewForm units={st.units} onCancel={() => setCreating(false)} />
        ) : (
          <>
            <div class="start-actions two">
              <button
                class="card-btn primary go"
                data-testid="design-my-yard"
                onClick={() => setState({ screen: 'firstrun' })}
              >
                <strong>Design my yard</strong>

                <i class="chev" aria-hidden="true">
                  ›
                </i>
              </button>
              <button class="card-btn go outline" onClick={() => setState({ screen: 'starters' })}>
                <strong>Pick a ready-made plan</strong>

                <i class="chev" aria-hidden="true">
                  ›
                </i>
              </button>
              <StartWithAI />
            </div>
            <nav class="start-links" aria-label="Other ways to start">
              {!more && (
                <button
                  class="link"
                  aria-label="Explore the demo yard"
                  onClick={() => void openDemo()}
                >
                  Demo yard
                </button>
              )}
              <button
                class="link"
                aria-expanded={more}
                aria-controls="start-more"
                onClick={() => setMore(!more)}
              >
                {returning ? 'More options' : 'Open a saved garden'}
              </button>
              <button class="link" onClick={() => setState({ dialog: 'learn' })}>
                How it works
              </button>
              <button
                class="link"
                aria-label="About and credits"
                onClick={() => setState({ dialog: 'about' })}
              >
                About
              </button>
              <a class="link" href="/privacy">
                Privacy
              </a>
            </nav>
            {more && (
              <nav id="start-more" class="start-links more" aria-label="More ways to start">
                <button class="link" onClick={() => void openShowcase()}>
                  Explore the showcase garden
                </button>
                <button class="link" onClick={() => fileRef.current?.click()}>
                  Open a file
                </button>
                <DriveActions />
                <button class="link" onClick={() => setCreating(true)}>
                  Blank garden
                </button>
                <button class="link" onClick={() => setState({ screen: 'wizard' })}>
                  Advanced setup
                </button>
              </nav>
            )}
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              hidden
              data-testid="start-import-input"
              onChange={(e) => {
                const f = (e.target as HTMLInputElement).files?.[0];
                if (f) void importFile(f);
                (e.target as HTMLInputElement).value = '';
              }}
            />
          </>
        )}
      </main>
      {st.dialog === 'learn' && <Learn />}
      {st.dialog === 'help' && <HelpSheet />}
      {st.dialog === 'about' && <AboutSheet />}
    </div>
  );
}

function NewForm({ units, onCancel }: { units: UnitSystem; onCancel: () => void }) {
  const [name, setName] = useState('');
  const [w, setW] = useState(String(toDisplay(15.24, units)));
  const [d, setD] = useState(String(toDisplay(36.576, units)));
  const [err, setErr] = useState('');
  const submit = async (e: Event, fromAddress = false) => {
    e.preventDefault();
    const wm = parseLen(w, units);
    const dm = parseLen(d, units);
    if (!wm || !dm) return setErr('Enter the lot width and depth, like 50 and 120.');
    if (wm > 500 || dm > 500) return setErr('That is bigger than this app handles well (500 m).');
    const p = newProject({ name: name.trim() || (await nextGardenName()), width: wm, depth: dm });
    await saveProject(p);
    openProject(p);
    if (fromAddress) {
      // find the yard on an aerial photo first, then trace the lot and house over it
      setState({ mode: 'site', dialog: 'aerial' });
      return;
    }
    setState({ mode: 'site' });
    toast('Lot added. Next: draw your house, then mark sun and soil.');
  };
  return (
    <form class="new-form" onSubmit={(e) => void submit(e)} aria-labelledby="new-h">
      <h2 id="new-h">New garden</h2>
      <label class="field">
        Name
        <input
          value={name}
          placeholder="My garden"
          onInput={(e) => setName((e.target as HTMLInputElement).value)}
          autoFocus
        />
      </label>
      <div class="row">
        <label class="field">
          Lot width ({units})
          <input
            inputMode="decimal"
            value={w}
            onInput={(e) => setW((e.target as HTMLInputElement).value)}
          />
        </label>
        <label class="field">
          Lot depth ({units})
          <input
            inputMode="decimal"
            value={d}
            onInput={(e) => setD((e.target as HTMLInputElement).value)}
          />
        </label>
      </div>
      <div class="seg units" role="radiogroup" aria-label="Units">
        <button
          type="button"
          role="radio"
          aria-checked={units === 'ft'}
          onClick={() => setState({ units: 'ft' })}
        >
          Feet
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={units === 'm'}
          onClick={() => setState({ units: 'm' })}
        >
          Metres
        </button>
      </div>
      <p class="muted small">You can trace the real shape later.</p>
      {err && <p class="error">{err}</p>}
      <div class="row end">
        <button type="button" class="ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" onClick={(e) => void submit(e, true)}>
          Start from your address
        </button>
        <button type="submit" class="primary">
          Create garden
        </button>
      </div>
    </form>
  );
}

export const _g = getState;
