import { fitBounds } from './PlanCanvas';
import { plantKey, type KeyEntry } from '../core/key';
import { species, cultivatedById } from '@fstg/region-us-mi-se';
import { render } from 'preact';
import { useState } from 'preact/hooks';
import { validate } from '@fstg/engine';
import type { Project } from '@fstg/schemas';
import { picture } from '../agent/images';
import { readGarden } from '../core/shareGarden';
import { makeProjectId } from '../core/projectFile';
import { saveProject } from '../core/storage';
import { ctx, getState } from './store';
import { View3D } from './View3D';
export async function showGarden(hash: string) {
  const root = document.getElementById('app')!;
  try {
    const project = await readGarden(hash);
    const report = validate(project, ctx);
    const entries = plantKey(project, report.totals, new Map(species.map((s) => [s.id, s])));
    const pic = picture(
      { project, report },
      ctx,
      { rect: fitBounds(project, innerWidth >= 900 ? 'auto' : 'lot', true) },
      getState().units,
    );
    render(<SharedGarden entries={entries} project={project} image={pic.image.data} />, root);
  } catch {
    render(
      <main style={{ padding: 24 }}>
        This garden link is incomplete or unsupported. Ask for the project file instead.{' '}
        <a href="/">Home</a>
      </main>,
      root,
    );
  }
}
function SharedGarden({
  project,
  image,
  entries,
}: {
  entries: KeyEntry[];
  project: Project;
  image: string;
}) {
  const [three, set] = useState(false),
    [saving, save] = useState(false),
    [error, fail] = useState(false);
  async function copy() {
    save(true);
    try {
      const id = makeProjectId();
      await saveProject({ ...project, id, name: 'Garden copy' });
      location.replace('/#/p/' + id);
      location.reload();
    } catch {
      save(false);
      fail(true);
    }
  }
  return (
    <main style={{ display: 'flex', flexDirection: 'column', height: '100dvh' }}>
      <header
        style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10, padding: 14 }}
      >
        <strong style={{ marginRight: 'auto' }}>Shared garden · Read only</strong>
        <div class="seg shared-view">
          <button aria-pressed={!three} onClick={() => set(false)}>
            Plan
          </button>
          <button aria-pressed={three} onClick={() => set(true)}>
            3D
          </button>
        </div>
        {!three && entries.length > 0 && (
          <details style={{ position: 'relative', zIndex: 2 }}>
            <summary style={{ cursor: 'pointer', padding: 10 }}>
              Plant key ({entries.length})
            </summary>
            <div
              style={{
                position: 'fixed',
                right: 10,
                background: '#fffdf5',
                padding: 14,
                maxHeight: '55dvh',
                overflow: 'auto',
                maxWidth: '90vw',
              }}
            >
              {entries.map((e) => (
                <div style={{ padding: 4 }}>
                  <span
                    style={{ background: e.colour, display: 'inline-block', width: 16, height: 16 }}
                  />{' '}
                  {e.name}
                  {cultivatedById.has(e.id) ? ' (not native)' : ''}
                </div>
              ))}
            </div>
          </details>
        )}
        <button class="primary" disabled={saving} onClick={copy}>
          Make your own copy
        </button>
        {error && <span role="alert">Couldn’t save a copy in this browser.</span>}
      </header>
      <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
        {three ? (
          <View3D preview={project} />
        ) : (
          <img
            alt="Shared planting plan"
            style={{ width: '100%', height: '100%', objectFit: 'contain' }}
            src={'data:image/png;base64,' + image}
          />
        )}
      </div>
    </main>
  );
}
