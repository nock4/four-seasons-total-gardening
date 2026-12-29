import { bounds } from '../core/geo';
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
    const pic = picture(
      { project, report: validate(project, ctx) },
      ctx,
      { rect: bounds(project.site.lot) },
      getState().units,
    );
    render(<SharedGarden project={project} image={pic.image.data} />, root);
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
function SharedGarden({ project, image }: { project: Project; image: string }) {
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
        <div class="seg">
          <button aria-pressed={!three} onClick={() => set(false)}>
            Plan
          </button>
          <button aria-pressed={three} onClick={() => set(true)}>
            3D
          </button>
        </div>
        <button class="primary" disabled={saving} onClick={copy}>
          Make your own copy
        </button>
        {error && <span role="alert">Couldn’t save a copy on this device.</span>}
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
