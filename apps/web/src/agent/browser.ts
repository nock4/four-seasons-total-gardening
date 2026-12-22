import {
  allSpecies,
  allStarters,
  allStyles,
  ctx,
  getState,
  objectTypes,
  setState,
  subscribe,
  undo,
  type AiPreview,
} from '../app/store';
import { createAgent, tools, type ToolName } from './tools';

import { sideView } from '../app/sideRead';
interface Registry {
  registerTool(definition: object, options: { signal: AbortSignal }): void | Promise<void>;
  unregisterTool?(name: string): void;
}
interface PageAgent {
  tools: typeof tools;
  callTool: ReturnType<typeof createAgent>;
}
declare global {
  interface Window {
    fstgAgent?: PageAgent;
  }
}
const stoppedKey = 'fstg.agentStopped';
const lifecycle = new AbortController();
let timer: number | undefined;
let registry: Registry | undefined;
const registered = new Set<string>();

function review(preview: AiPreview, signal?: AbortSignal): Promise<string> | null {
  const before = getState();
  if (before.aiPreview || before.draft.length || document.hidden || signal?.aborted) return null;
  return new Promise((resolve) => {
    const cancel = () => {
      if (getState().aiPreview === preview) setState({ aiPreview: null });
    };
    const off = subscribe(() => {
      const current = getState();
      if (current.aiPreview === preview) {
        if (current.screen !== 'editor' || current.session !== before.session) cancel();
        return;
      }
      off();
      signal?.removeEventListener('abort', cancel);
      lifecycle.signal.removeEventListener('abort', cancel);
      window.removeEventListener('pagehide', cancel);
      // Only the preview's Apply button passes this exact array to run().
      resolve(current.session?.past.at(-1)?.cmds === preview.commands ? 'applied' : 'rejected');
    });
    signal?.addEventListener('abort', cancel);
    lifecycle.signal.addEventListener('abort', cancel);
    window.addEventListener('pagehide', cancel);
    setState({
      aiPreview: preview,
      toast: null,
      view: 'plan',
      sheetOpen: !!preview.plan,
      panel: preview.plan ? 'ai' : 'details',
      selected: null,
      tool: 'select',
    });
  });
}
import { steps } from '../core/lesson';
import { DEMO_ID } from '../core/demo';
const invoke = createAgent({
  startLesson(id) {
    const st = getState();
    if (
      st.screen !== 'editor' ||
      st.session?.project.id !== DEMO_ID ||
      st.dialog ||
      st.aiPreview ||
      st.winterBed !== undefined
    )
      return false;
    setState({ lesson: steps.indexOf(id) });
    return true;
  },
  session: () => (getState().screen === 'editor' ? getState().session : null),
  data: {
    sideView,
    species: allSpecies,
    starters: allStarters,
    styles: allStyles,
    objectTypes,
    ctx,
  },
  review,
  requestUndo() {
    if (
      document.hidden ||
      !document.hasFocus() ||
      getState().aiPreview ||
      !window.confirm('Undo the last AI change to this garden?')
    )
      return false;
    undo();
    return true;
  },
});
async function callTool(name: ToolName, input?: unknown, signal?: AbortSignal) {
  if (lifecycle.signal.aborted) return { error: 'Agent stopped.' };
  clearTimeout(timer);
  setState({ agentConnected: true });
  timer = window.setTimeout(() => setState({ agentConnected: false }), 180000);
  return invoke(name, input, signal);
}
export function stopAgent() {
  lifecycle.abort();
  clearTimeout(timer);
  delete window.fstgAgent;
  setState({ agentConnected: false });
  try {
    sessionStorage.setItem(stoppedKey, '1');
  } catch {
    /* Storage may be disabled. */
  }
  for (const name of registered) {
    try {
      registry?.unregisterTool?.(name);
    } catch {
      /* Already removed by abort. */
    }
  }
}
export function installAgent() {
  try {
    if (sessionStorage.getItem(stoppedKey)) return;
  } catch {
    /* Keep the in-memory stop switch. */
  }
  window.fstgAgent = { tools: structuredClone(tools), callTool };
  try {
    const manager = (window as Window & { toolManager?: Registry }).toolManager;
    registry =
      manager ??
      (document as Document & { modelContext?: Registry }).modelContext ??
      (navigator as Navigator & { modelContext?: Registry }).modelContext;
    if (!registry?.registerTool) return;
    const api = registry;
    for (const { name, ...meta } of tools) {
      const execute = (input: unknown, options?: { signal?: AbortSignal }) =>
        callTool(name, input, options?.signal);
      const definition = manager
        ? {
            name,
            naturalLanguageProperties: { ...meta, outputSchema: { type: 'object' } },
            execute,
          }
        : { name, ...meta, execute };
      try {
        const result = api.registerTool(definition, { signal: lifecycle.signal });
        registered.add(name);
        void Promise.resolve(result).catch(() => registered.delete(name));
      } catch {
        /* Unsupported tool or denied by browser policy. */
      }
    }
  } catch {
    /* Experimental getters may throw in restricted contexts. */
  }
}
