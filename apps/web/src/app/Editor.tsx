import { Todo } from './Todo';
import { sizeBanner } from '../core/yardSize';
import { Phases } from './Phases';
import { Prep } from './Prep';
/** Editor screen: top bar, tools, plan, side panel / bottom sheet, dialogs. */
import { toggleSunStudy } from './SunStudy';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Vec2 } from '@fstg/schemas';
import { canRedo, canUndo } from '../core/session';
import { bounds } from '../core/geo';
import { loadBackdropImage, pruneBackdropImages } from '../core/storage';
import { AerialDialog, migrateUnderlay } from './Backdrop';
import { parseLen, toDisplay } from '../core/units';
import { LIGHT_DEFAULT_HOURS, LIGHT_LABEL } from '../core/plants';
import { TryStyle } from './TryStyle';
import { PlanCanvas } from './PlanCanvas';
import { SeasonBar } from './Seasons';
import { RhythmCompare } from './RhythmCompare';
import { Winter } from './Winter';
import { InfoCard, Palette } from './Plants';
import { Checks, Details, Totals } from './Panels';
import { Inspector } from './Inspector';
import {
  addRectangle,
  copySelected,
  deleteSelected,
  duplicateSelected,
  finishDraft,
  LINE_TOOLS,
  nudgeSelected,
  pasteAt,
  planCursor,
  selectAll,
  POLY_TOOLS,
  rotateSelected,
  selectTool,
  TOOL_INFO,
  toolHint,
} from './actions';
import {
  closeProject,
  countIssues,
  getState,
  objectTypes,
  redo,
  run,
  setState,
  speciesById,
  undo,
  useStore,
  type ToolId,
  type Panel,
} from './store';
import { DriveActions } from './Drive';
import { importFile } from './files';
import { RestyleDialog } from './Wizard';
import { YardPhotos } from './YardPhotos';
import { PrintSheet } from './Print';
import { Poster } from './Poster';
import { Neighbour } from './Neighbour';
import { CareSheet } from './Care';
import { AddPlantForm } from './AddPlant';
import { StakeOutSheet } from './StakeOut';
import { deferred } from './deferred';
import { AskAI, PreviewSummary, unchangedPreview } from './AskAI';
import { ExportDialog } from './Export';

import { AboutSheet, HelpSheet } from './Welcome';
import { isDesktop, useDesktop } from './desktop';
import { deviceWord, saveCopy } from './Summary';
import { tipsOff, remember } from '../core/lesson';
import { Learn } from './Learn';
import { Tour, act } from './Tour';
import { DeskToolbar, LayersPanel, Resizer, setShell, showInspector, TOOL_ICON } from './Shell';
import { Icon } from './icons';
import { getSelectionAnchor } from './anchor';
import { QuickActionsHost, ShortcutSheet } from './Palette';
import { shortcutFor, togglePanels } from '../core/shell';
import { nudgeStep } from '../core/selection';

const SITE_TOOLS: ToolId[] = [
  'select',
  'lot',
  'house',
  'door',
  'window',
  'hardscape',
  'tree',
  'wire',
  'sun',
  'soil',
  'moisture',
];
const PLANT_TOOLS_UI: ToolId[] = ['select', 'bed', 'drift', 'matrix', 'scatter', 'plant', 'object'];
/** The calmer editor's tools (phone): the rest come back with "Show all tools". */
const BEGINNER_TOOLS: ToolId[] = ['select', 'plant', 'drift', 'bed'];

const Side = deferred(() => import('./Side').then((m) => m.Side));
const View3D = deferred(() => import('./View3D').then((m) => () => <m.View3D />), 'Loading 3D…');

function GardenTitle({ name }: { name: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  const [short, setShort] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current!;
    // Measure the full name, even while its qualifier is hidden.
    const measure = () => setShort(el.firstElementChild!.scrollWidth > el.clientWidth);
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    observer.observe(el.firstElementChild!);
    measure();
    return () => observer.disconnect();
  }, [name]);
  const base = name.split('(')[0]!.trim();
  return (
    <h1 ref={ref} aria-label={name} title={name}>
      <span class="title-measure" aria-hidden="true">
        {name}
      </span>
      {short && base && base !== name ? `${base}…` : name}
    </h1>
  );
}

export function Editor() {
  const st = useStore();
  const s = st.session!;
  const fileRef = useRef<HTMLInputElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const [noTips, setNoTips] = useState(tipsOff);
  const [menu, setMenu] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const sideButton = useRef<HTMLButtonElement>(null);
  const lastDialog = useRef(st.dialog);
  const fromMenu = useRef(false);
  useLayoutEffect(() => {
    if (menu) {
      fromMenu.current = true;
      menuButton.current?.nextElementSibling
        ?.querySelector<HTMLButtonElement>('button:enabled')
        ?.focus();
    } else if (!st.dialog) {
      if (lastDialog.current === 'side') sideButton.current?.focus();
      else if (fromMenu.current) menuButton.current?.focus();
      fromMenu.current = false;
    }
    lastDialog.current = st.dialog;
  }, [st.dialog, menu]);
  const [month, choose] = useState(() =>
    s.project.id === 'demo-prairie' ? 7 : new Date().getMonth() + 1,
  );
  useLayoutEffect(() => {
    if (st.aiPreview?.rhythmBed) choose(0);
    if (st.aiPreview?.reviewMonth !== undefined) choose(st.aiPreview.reviewMonth);
    if (st.aiPreview?.winterAccent) choose(1);
  }, [st.aiPreview]);
  const previewMonth = st.view === 'plan' && !st.sunStudy ? month : 0;

  // keyboard shortcuts (a layout effect, so they work from the first frame after a reload)
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (getState().dialog === 'try-style') return;
      if (getState().dialog === 'side') {
        if (e.key === 'Escape') setState({ dialog: null });
        return;
      }
      const t = e.target as HTMLElement;
      const typing =
        t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA');
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') {
        if (typing) return;
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
        return;
      }
      if (typing || getState().infoId) return;
      const g = getState();
      // "?" opens the keyboard shortcut sheet (desktop)
      if (e.key === '?' && !mod && isDesktop() && !g.dialog) {
        e.preventDefault();
        setState({ dialog: 'shortcuts' });
        return;
      }
      // Cmd/Ctrl + D duplicate, C copy, V paste (at the cursor), A select all
      if (mod && !e.altKey && g.view === 'plan' && !g.dialog && !g.draft.length) {
        const k = e.key.toLowerCase();
        if (k === 'd' && g.selected) {
          e.preventDefault();
          duplicateSelected();
          return;
        }
        if (k === 'c' && g.selected) {
          e.preventDefault();
          copySelected();
          return;
        }
        if (k === 'v') {
          e.preventDefault();
          pasteAt(isDesktop() ? planCursor.at : null);
          return;
        }
        if (k === 'a') {
          e.preventDefault();
          selectAll();
          return;
        }
      }
      const sc = shortcutFor(e, isDesktop());
      if (sc && !g.dialog) {
        if (sc.kind === 'togglePanels') {
          e.preventDefault();
          setState({ shell: togglePanels(g.shell) });
          return;
        }
        if (sc.kind === 'fit' && g.view === 'plan') {
          e.preventDefault();
          setState({ fitRev: g.fitRev + 1, fitTo: sc.to });
          return;
        }
        // tool letters stay out of the 3D view (it walks with W A S D)
        if (sc.kind === 'tool' && g.view === 'plan' && !g.draft.length) {
          e.preventDefault();
          selectTool(sc.tool as ToolId);
          return;
        }
        // zoom keys are handled by the plan itself
        if (sc.kind === 'zoom') return;
      }
      if (e.key === 'Escape') {
        if (g.draft.length) setState({ draft: [] });
        else if (g.dialog) setState({ dialog: null });
        else setState({ selected: null, tool: 'select' });
      } else if (e.key === 'Enter' && g.draft.length) {
        e.preventDefault();
        finishDraft();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && g.draft.length) {
        e.preventDefault();
        setState({ draft: g.draft.slice(0, -1) });
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && g.selected) {
        e.preventDefault();
        deleteSelected();
      } else if (e.key.startsWith('Arrow') && g.view === '3d') {
        return; // the 3D view uses arrows to walk
      } else if (e.key.startsWith('Arrow') && g.selected) {
        e.preventDefault();
        // 1 in (Shift 1 ft); metric 2 cm (Shift 20 cm). Quick repeats undo as one step.
        const step = nudgeStep(g.units, e.shiftKey);
        const d: Record<string, Vec2> = {
          ArrowLeft: [-step, 0],
          ArrowRight: [step, 0],
          ArrowUp: [0, -step],
          ArrowDown: [0, step],
        };
        if (d[e.key]) nudgeSelected(d[e.key]!);
      } else if (e.key === '[' && g.selected) rotateSelected(15);
      else if (e.key === ']' && g.selected) rotateSelected(-15);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const desk = useDesktop();
  const saveLabel =
    st.saved === 'saved'
      ? st.driveSnapshot === s.project
        ? `Saved: ${deviceWord()} + Drive`
        : `Saved on this ${deviceWord()}`
      : st.saved === 'saving'
        ? 'Saving…'
        : "Couldn't save";

  // on opening: forget pictures this garden no longer uses, and move an older "trace over a
  // picture" image (kept outside the project) onto the picture-under-the-plan layer
  useEffect(() => {
    const p = s.project;
    const key = p.site.backdrop?.imageKey;
    void pruneBackdropImages(p.id, key ? [key] : []).catch(() => undefined);
    if (!key) void migrateUnderlay(p.id).catch(() => undefined);
  }, [s.project.id]);

  // load the picture under the plan from this device
  const bdKey = s.project.site.backdrop?.imageKey ?? null;
  useEffect(() => {
    let url: string | null = null;
    if (!bdKey) {
      setState({ backdropUrl: null });
      return;
    }
    loadBackdropImage(bdKey)
      .then((rec) => {
        if (!rec || getState().session?.project.site.backdrop?.imageKey !== bdKey) return;
        url = URL.createObjectURL(rec.blob);
        setState({ backdropUrl: { key: bdKey, url } });
      })
      .catch(() => undefined);
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [bdKey]);

  const tools = st.beginner ? BEGINNER_TOOLS : st.mode === 'site' ? SITE_TOOLS : PLANT_TOOLS_UI;
  if (st.dialog === 'side') return <Side />;
  if (st.dialog === 'print') return <PrintSheet />;
  if (st.dialog === 'poster') return <Poster close={() => setState({ dialog: null })} />;
  if (st.dialog === 'neighbour') return <Neighbour />;
  if (st.dialog === 'phases') return <Phases />;
  if (st.dialog === 'prep') return <Prep />;
  if (st.dialog === 'todo') return <Todo />;
  if (st.dialog === 'care') return <CareSheet />;
  if (st.dialog === 'stakeout') return <StakeOutSheet />;
  const plant = st.plantId ? speciesById.get(st.plantId) : null;

  return (
    <div
      class={`editor mode-${st.mode} view-${st.view} panel-${st.panel}${st.sheetOpen ? ' sheet-open' : ''}${desk ? ' desk' : ''}`}
      style={
        desk
          ? {
              '--lw': st.shell.lOpen ? `${st.shell.lw}px` : '0px',
              '--rw': st.shell.rOpen ? `${st.shell.rw}px` : '0px',
            }
          : undefined
      }
    >
      <header class="topbar">
        <button class="ghost home" onClick={closeProject} aria-label="Back to start">
          ←
        </button>
        {desk && (
          <button
            class="ghost icon pane-toggle"
            aria-pressed={st.shell.lOpen}
            aria-label={st.shell.lOpen ? 'Hide the layers panel' : 'Show the layers panel'}
            title="Layers (⌘\ or Ctrl+\ hides both panels)"
            onClick={() => setShell({ lOpen: !st.shell.lOpen })}
          >
            ◧
          </button>
        )}
        <div class="title">
          <GardenTitle name={s.project.name.trim() || 'My garden'} />
          <span
            class={`saved ${st.saved}`}
            role="status"
            aria-label={saveLabel}
            title={saveLabel}
            data-symbol={st.saved === 'saved' ? '✓' : st.saved === 'saving' ? '…' : '!'}
            data-testid="save-status"
          >
            {saveLabel}
          </span>
        </div>
        <div class="tb-actions">
          <div class="seg viewtoggle" role="radiogroup" aria-label="View">
            <button
              role="radio"
              aria-checked={st.view === 'plan'}
              onClick={() => setState({ view: 'plan' })}
            >
              Plan
            </button>
            <button
              role="radio"
              ref={sideButton}
              aria-checked="false"
              onClick={() =>
                setState({ dialog: 'side', sideMonth: st.profileCut?.month || month || 7 })
              }
            >
              Side
            </button>
            <button
              role="radio"
              aria-checked={st.view === '3d'}
              onClick={() => {
                setState({ view: '3d', draft: [], tool: 'select', sheetOpen: false });
                act('3d');
              }}
            >
              3D
            </button>
          </div>
          <button onClick={undo} disabled={!canUndo(s)} aria-label="Undo" title="Undo (Ctrl+Z)">
            ↶<span class={st.beginner ? 'undo-word' : 'wide-only'}> Undo</span>
          </button>
          <button
            class="redo-btn"
            onClick={redo}
            disabled={!canRedo(s)}
            aria-label="Redo"
            title="Redo (Ctrl+Shift+Z)"
          >
            ↷<span class="wide-only"> Redo</span>
          </button>
          <div class="seg units" role="radiogroup" aria-label="Units">
            <button
              role="radio"
              aria-checked={st.units === 'ft'}
              onClick={() => setState({ units: 'ft' })}
            >
              ft
            </button>
            <button
              role="radio"
              aria-checked={st.units === 'm'}
              onClick={() => setState({ units: 'm' })}
            >
              m
            </button>
          </div>
          {desk && (
            <button
              class={`checks-badge${countIssues(st) ? ' has' : ''}${st.beginner ? ' tips' : ''}`}
              aria-pressed={st.panel === 'checks' && st.shell.rOpen}
              onClick={() =>
                st.panel === 'checks' && st.shell.rOpen
                  ? setState({ panel: 'plants' })
                  : (showInspector('checks'), act('checks'))
              }
              title="Things to check in this plan"
            >
              Things to check
              {countIssues(st) > 0 && (
                <span class={issueClass(st)} aria-label={`, ${countIssues(st)} things to check`}>
                  {countIssues(st)}
                </span>
              )}
            </button>
          )}
          {desk && (
            <button
              class="ghost icon pane-toggle"
              aria-pressed={st.shell.rOpen}
              aria-label={st.shell.rOpen ? 'Hide the inspector' : 'Show the inspector'}
              title="Inspector (⌘\ or Ctrl+\ hides both panels)"
              onClick={() => setShell({ rOpen: !st.shell.rOpen })}
            >
              ◨
            </button>
          )}
          <div class="menu-wrap">
            <button
              ref={menuButton}
              aria-haspopup="menu"
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
              aria-label="Project menu"
            >
              ⋯
            </button>
            {menu && (
              <div
                class="menu"
                role="menu"
                aria-label="Project"
                onKeyDown={(e) => {
                  if (!['Escape', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
                  e.preventDefault();
                  e.stopPropagation();
                  if (e.key === 'Escape') {
                    setMenu(false);
                    return;
                  }
                  const items = Array.from(
                    e.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'),
                  );
                  const index = items.findIndex((item) => item === document.activeElement);
                  const next =
                    e.key === 'Home'
                      ? 0
                      : e.key === 'End'
                        ? items.length - 1
                        : index + (e.key === 'ArrowDown' ? 1 : -1);
                  items[(next + items.length) % items.length]?.focus();
                }}
              >
                <button
                  role="menuitem"
                  disabled={!!st.aiPreview}
                  onClick={() => {
                    setMenu(false);
                    setState({ dialog: 'try-style' });
                  }}
                >
                  Try a style
                </button>
                <button
                  role="menuitem"
                  data-testid="menu-save-copy"
                  onClick={() => {
                    setMenu(false);
                    saveCopy(s.project);
                  }}
                >
                  Save a copy
                </button>
                <DriveActions close={() => setMenu(false)} />
                <button
                  role="menuitem"
                  onClick={() => {
                    setMenu(false);
                    fileRef.current?.click();
                  }}
                >
                  Open a project file…
                </button>
                <button
                  role="menuitem"
                  onClick={() => {
                    setMenu(false);
                    setState({ dialog: 'print' });
                  }}
                >
                  Print / PDF: Plan sheet, plant list and install sheet
                </button>
                <button
                  role="menuitem"
                  onClick={() => {
                    setMenu(false);
                    setState({ dialog: 'export', toast: null });
                  }}
                >
                  Export pictures and TreeGen Studio scene…
                </button>
                <button
                  role="menuitem"
                  onClick={() => {
                    setMenu(false);
                    setState({ dialog: 'learn' });
                  }}
                >
                  Learn
                </button>
                <button
                  role="menuitemcheckbox"
                  aria-checked={noTips}
                  onClick={() => {
                    remember('tipsOff', noTips ? '' : '1');
                    setNoTips(!noTips);
                    setMenu(false);
                  }}
                >
                  {noTips ? '✓ ' : ''}Don’t show tips
                </button>
                <button
                  role="menuitem"
                  onClick={() => {
                    setMenu(false);
                    setState({ screen: 'summary' });
                  }}
                >
                  Plan summary
                </button>
                <button
                  role="menuitemcheckbox"
                  aria-checked={!st.beginner}
                  onClick={() => {
                    setMenu(false);
                    setState({ beginner: !st.beginner });
                  }}
                >
                  {st.beginner ? '' : '✓ '}Show all tools
                </button>
                <button
                  role="menuitem"
                  class="narrow-only"
                  onClick={() => {
                    setMenu(false);
                    setState({ units: st.units === 'ft' ? 'm' : 'ft' });
                  }}
                >
                  Show sizes in {st.units === 'ft' ? 'metres' : 'feet'}
                </button>
                <button
                  role="menuitem"
                  onClick={() => {
                    setMenu(false);
                    setState({ dialog: 'restyle', mode: 'plant' });
                  }}
                >
                  Plant beds in a style or plan…
                </button>
                <button
                  role="menuitem"
                  disabled={!st.session?.report.totals}
                  onClick={() => {
                    setMenu(false);
                    setState({ dialog: 'poster' });
                  }}
                >
                  Make a poster
                </button>
                <button
                  role="menuitem"
                  onClick={() => {
                    setMenu(false);
                    setState({ dialog: 'stakeout' });
                  }}
                >
                  Stake-out grid for planting day…
                </button>
                <button
                  role="menuitem"
                  data-testid="menu-sunstudy"
                  onClick={() => {
                    setMenu(false);
                    toggleSunStudy(true);
                  }}
                >
                  Sun and shade study
                </button>
                <button
                  role="menuitem"
                  onClick={() => {
                    setMenu(false);
                    setState({ dialog: 'todo' });
                  }}
                >
                  To do
                </button>
                <button
                  role="menuitem"
                  onClick={() => {
                    setMenu(false);
                    setState({ dialog: 'care' });
                  }}
                >
                  Year one · Care calendar…
                </button>
                <button
                  role="menuitem"
                  onClick={() => {
                    setMenu(false);
                    setState({ dialog: 'observations' });
                  }}
                >
                  Observations
                </button>
                <button
                  role="menuitem"
                  onClick={() => {
                    setMenu(false);
                    setState({ dialog: 'phases' });
                  }}
                >
                  Phase it…
                </button>
                <button
                  role="menuitem"
                  onClick={() => {
                    setMenu(false);
                    setState({ dialog: 'prep', prepBed: undefined });
                  }}
                >
                  Get the ground ready…
                </button>
                <button
                  role="menuitem"
                  onClick={() => {
                    setMenu(false);
                    setState({
                      measure: true,
                      view: 'plan',
                      tool: 'select',
                      draft: [],
                      sheetOpen: false,
                    });
                  }}
                >
                  Measure distance, area or mulch
                </button>
                <button
                  role="menuitem"
                  onClick={() => {
                    setMenu(false);
                    setState({ panel: 'ai', sheetOpen: true, view: 'plan' });
                  }}
                >
                  Ask an AI (copy and paste)…
                </button>
                <button
                  role="menuitem"
                  onClick={() => {
                    setMenu(false);
                    setState({ dialog: 'help' });
                  }}
                >
                  How to use this app
                </button>
                <button
                  role="menuitem"
                  onClick={() => {
                    setMenu(false);
                    setState({ dialog: 'about' });
                  }}
                >
                  About, credits and privacy
                </button>
                {desk && (
                  <button
                    role="menuitemcheckbox"
                    aria-checked={st.shell.labels}
                    onClick={() => {
                      setMenu(false);
                      setShell({ labels: !st.shell.labels });
                    }}
                  >
                    {st.shell.labels ? '✓ ' : ''}Show tool labels
                  </button>
                )}
                {desk && (
                  <button
                    role="menuitem"
                    onClick={() => {
                      setMenu(false);
                      setState({ dialog: 'shortcuts' });
                    }}
                  >
                    Keyboard shortcuts <kbd>?</kbd>
                  </button>
                )}
                {!desk && (
                  <button
                    role="menuitem"
                    onClick={() => {
                      setMenu(false);
                      setState({ dialog: 'yardPhotos' });
                    }}
                  >
                    Start from photos of my yard
                  </button>
                )}
                <button
                  role="menuitem"
                  onClick={() => {
                    setMenu(false);
                    setState({ dialog: 'aerial', mode: 'site' });
                  }}
                >
                  Aerial photo or your own picture…
                </button>
              </div>
            )}
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              hidden
              data-testid="import-input"
              onChange={(e) => {
                const f = (e.target as HTMLInputElement).files?.[0];
                if (f) void importFile(f);
                (e.target as HTMLInputElement).value = '';
              }}
            />
          </div>
        </div>
      </header>

      {!desk && (
        <nav
          class={`toolbar${st.beginner ? ' calm' : ''}`}
          aria-label="Tools"
          hidden={st.view === '3d'}
        >
          {!st.beginner && (
            <div class="seg modes" role="radiogroup" aria-label="Mode">
              <button
                role="radio"
                aria-checked={st.mode === 'site'}
                onClick={() =>
                  setState({ mode: 'site', tool: 'select', draft: [], selected: null })
                }
              >
                Site
              </button>
              <button
                role="radio"
                aria-checked={st.mode === 'plant'}
                onClick={() =>
                  setState({ mode: 'plant', tool: 'select', draft: [], selected: null })
                }
              >
                Plant
              </button>
            </div>
          )}
          <div class="tools" role="toolbar" ref={strip} key={st.mode}>
            {st.mode === 'site' && s.project.site.house && (
              <button
                class="tool"
                onClick={() =>
                  setState({
                    tool: 'select',
                    draft: [],
                    selected: 'house',
                    panel: 'details',
                    sheetOpen: true,
                  })
                }
              >
                House details
              </button>
            )}
            {tools.map((t) => (
              <button
                key={t}
                class="tool"
                aria-pressed={st.tool === t}
                onClick={() => selectTool(t)}
                title={TOOL_INFO[t].hint}
                data-tool={t}
              >
                <span class="ti" aria-hidden="true">
                  {TOOL_ICON[t]}
                </span>
                <span class="tl">{TOOL_INFO[t].label}</span>
              </button>
            ))}
          </div>
          {!st.beginner && (
            <button
              class="strip-more"
              aria-label="More tools"
              onClick={() => {
                const el = strip.current!;
                el.scrollLeft =
                  el.scrollLeft + el.clientWidth >= el.scrollWidth - 1
                    ? 0
                    : el.scrollLeft + el.clientWidth;
              }}
            >
              More ›
            </button>
          )}
        </nav>
      )}
      {desk && st.shell.lOpen && <LayersPanel />}

      {st.rhythmBed && <RhythmCompare bedId={st.rhythmBed} />}
      {st.winterBed !== undefined && <Winter />}
      <div class="plan-frame" data-step={st.lesson}>
        <Tour />
        {st.view === 'plan' && !st.sunStudy && (
          <SeasonBar
            project={st.aiPreview?.project ?? s.project}
            month={month}
            choose={(m) => {
              choose(m);
              if (m === 7) act('july');
            }}
          />
        )}
        {st.view === 'plan' && s.project.site.photoSurvey?.estimated && (
          <div class="yard-estimate">
            <span>{sizeBanner(s.project.site.photoSurvey.size)}</span>
            <button
              onClick={() =>
                run(
                  [
                    {
                      type: 'setSiteFact',
                      fact: 'photoSurvey',
                      value: { ...s.project.site.photoSurvey, estimated: false },
                    },
                  ],
                  'Confirm measurements',
                )
              }
            >
              Confirm measurements
            </button>
          </div>
        )}
        <main class="stage">
          {st.view === '3d' ? <View3D /> : <PlanCanvas month={st.sunStudy ? 0 : month} />}
          {/* inside the stage, so on a phone it sits at the foot of the plan, above the panel;
            a plain notice never covers an open plant card */}
          {st.toast && !(st.toast.kind === 'info' && st.infoId) && (
            <div
              class={`toast ${st.toast.kind}${desk && toastUp() ? ' toast-up' : ''}`}
              role={st.toast.kind === 'error' ? 'alert' : 'status'}
            >
              {st.toast.text}
            </div>
          )}
          {st.view === 'plan' && st.dialog !== 'restyle' && <ToolBar />}
          {desk && st.view === 'plan' && <DeskToolbar />}
          {!desk && (
            <div class="zoom" hidden={st.view === '3d'}>
              <button
                onClick={() => setState({ fitRev: st.fitRev + 1, fitTo: 'lot' })}
                aria-label="Fit to screen"
                title="Fit to screen"
              >
                <Icon name="fit" />
                <span class="map-name">Fit</span>
              </button>
              <button
                aria-pressed={st.snap}
                onClick={() => setState({ snap: !st.snap })}
                title="Snap to grid"
                aria-label="Grid"
              >
                <Icon name="grid" />
                <span class="map-name">Grid</span>
              </button>
              <button
                aria-pressed={st.showZones}
                onClick={() => setState({ showZones: !st.showZones })}
                title="Show sun, soil and wet zones"
                aria-label="Zones: sun, soil and wet areas"
              >
                <Icon name="zones" />
                <span class="map-name">Zones</span>
              </button>
            </div>
          )}
          {st.aiPreview && st.view === 'plan' && !(st.panel === 'ai' && st.sheetOpen) && (
            <div class="ai-float">
              <PreviewSummary compact />
            </div>
          )}
          {st.aiPreview &&
            !st.aiPreview.example &&
            !unchangedPreview(st.aiPreview) &&
            st.view === 'plan' &&
            st.panel === 'ai' &&
            st.sheetOpen && (
              <button
                class="ai-show-plan narrow-only"
                aria-label="Show the changes on the plan"
                onClick={() => setState({ sheetOpen: false })}
              >
                Show changes
              </button>
            )}
          {st.view === 'plan' && !s.project.site.photoSurvey?.estimated && <EmptyHint />}

          {plant && !desk && st.mode === 'plant' && st.view === 'plan' && (
            <button
              class="plant-chip"
              onClick={() => setState({ panel: 'plants', sheetOpen: true })}
              aria-label={`Planting ${plant.commonName}. Change plant`}
            >
              <span class="swatch" style={{ background: plant.bloom.colour }} /> {plant.commonName}
            </button>
          )}
        </main>
      </div>

      <aside
        class="side"
        aria-label={desk ? 'Inspector' : 'Panels'}
        hidden={desk && !st.shell.rOpen}
      >
        {desk && <Resizer side="r" />}
        <button
          class="sheet-handle"
          aria-label={st.sheetOpen ? 'Hide panel' : 'Show panel'}
          onClick={() => setState({ sheetOpen: !st.sheetOpen })}
        >
          <span />
        </button>
        <div class="tabs" role="tablist">
          {(desk
            ? // desktop: the Inspector follows the selection (Garden when nothing is
              // selected); Checks lives in the top bar badge
              ([
                ['details', st.multi.length ? 'Details' : 'Garden'],
                ['plants', 'Plants'],
                ['ai', 'Ask AI'],
              ] as [Panel, string][])
            : ([
                ['plants', 'Plants'],
                ['details', 'Details'],
                ['totals', 'Totals'],
                ['checks', 'To check'],
                ['ai', 'Ask AI'],
              ] as [Panel, string][])
          ).map(([k, label]) => (
            <button
              key={k}
              aria-label={k === 'checks' ? `Things to check ${countIssues(st)}` : undefined}
              role="tab"
              aria-selected={st.panel === k || (desk && k === 'details' && st.panel === 'totals')}
              onClick={() => {
                setState({ panel: k, sheetOpen: true });
                if (k === 'checks') act('checks');
              }}
            >
              {label}{' '}
              {k === 'checks' && countIssues(st) > 0 && (
                <span class={issueClass(st)} aria-label={`, ${countIssues(st)} things to check`}>
                  {countIssues(st)}
                </span>
              )}
            </button>
          ))}
        </div>
        <div class="panel-body" role="tabpanel" tabIndex={0}>
          {desk && st.panel === 'checks' && <h2 class="sr-only">Things to check</h2>}
          {st.panel === 'plants' && <Palette />}
          {desk && (st.panel === 'details' || st.panel === 'totals') && (
            <Inspector month={previewMonth} />
          )}
          {!desk && st.panel === 'details' && <Details />}
          {!desk && st.panel === 'totals' && <Totals month={previewMonth} />}
          {st.panel === 'checks' && <Checks />}
          {st.panel === 'ai' && <AskAI />}
        </div>
      </aside>

      <InfoCard />
      {st.plantForm && <AddPlantForm />}
      {(st.dialog === 'log' || st.dialog === 'observations') && <ObservationSheet />}
      {st.dialog === 'dims' && <DimsDialog />}
      {st.dialog === 'aerial' && <AerialDialog />}
      {st.dialog === 'yardPhotos' && <YardPhotos onClose={() => setState({ dialog: null })} />}
      {st.dialog === 'restyle' && <RestyleDialog />}
      {st.dialog === 'try-style' && <TryStyle />}
      {st.dialog === 'export' && <ExportDialog />}
      {st.dialog === 'learn' && <Learn />}
      {(st.dialog === 'help' || st.dialog === 'connector') && (
        <HelpSheet connectorOnly={st.dialog === 'connector'} />
      )}
      {st.dialog === 'about' && <AboutSheet />}
      {st.dialog === 'shortcuts' && <ShortcutSheet />}
      <QuickActionsHost />
    </div>
  );
}

function issueClass(st: ReturnType<typeof getState>) {
  return st.session?.report.issues.some((i) => i.severity === 'error')
    ? 'count hazard'
    : 'count calm';
}

/** Desktop toasts sit bottom left; they move up when the selection is down there. */
function toastUp(): boolean {
  const a = getSelectionAnchor();
  const r = document.querySelector('.stage')?.getBoundingClientRect();
  return !!a && !!r && a.y + a.h + 40 > r.bottom - 70 && a.x < r.left + 400;
}

const HINT_OFF = 'fstg.hint.off';

/** Empty plan: say what to do next, in plain words (desktop: dismissible, remembered). */
function EmptyHint() {
  const st = useStore();
  const desk = useDesktop();
  const [off, setOff] = useState(() => {
    try {
      return localStorage.getItem(HINT_OFF) === '1';
    } catch {
      return false;
    }
  });
  const p = st.session!.project;
  const pl = p.planting;
  const empty =
    !pl.drifts.length &&
    !pl.matrix.length &&
    !pl.plants.length &&
    !pl.woody.length &&
    !pl.scatter.length;
  const beds = pl.beds.length > 0;
  // only on a fresh lot, or in Plant mode before the first bed: not while drawing the site
  const fresh = !p.site.house && !p.site.hardscape.length && !beds;
  // a photo under a fresh lot: the next step is tracing over it
  const tracing = fresh && !!p.site.backdrop && !p.site.backdrop.google && !p.site.backdrop.hidden;
  const relevant = fresh || ((desk || st.mode === 'plant') && !pl.drifts.length);
  if (
    empty &&
    p.starter?.id === 'salt-tolerant-hellstrip' &&
    st.tool === 'select' &&
    !st.aiPreview &&
    !st.draft.length &&
    !st.measure &&
    !st.backdropMode &&
    st.session?.report.issues.some((i) => i.code === 'W_STARTER_FEW')
  ) {
    return (
      <div class="plan-empty" role="note">
        Not enough choices for a mix here. Check salt tolerance before planting by hand.
      </div>
    );
  }
  if (!empty || !relevant || st.tool !== 'select' || st.aiPreview || st.draft.length) return null;
  if (st.backdropMode) return null; // the photo tools have their own instruction bar
  if (st.measure) return null;
  if (desk && off) return null;
  const dismiss = () => {
    try {
      localStorage.setItem(HINT_OFF, '1');
    } catch {
      /* private mode: hide for this visit only */
    }
    setOff(true);
  };
  return (
    <div class={`plan-empty${desk ? ' first-run' : ''}`} role="note" data-testid="plan-empty">
      {desk && (
        <button class="ghost icon hint-x" aria-label="Dismiss this hint" onClick={dismiss}>
          ✕
        </button>
      )}
      <button class="link" onClick={() => setState({ dialog: 'try-style' })}>
        Try a style
      </button>{' '}
      <strong>{tracing ? 'Trace your yard.' : 'Nothing planted yet.'}</strong>{' '}
      {tracing
        ? desk
          ? 'In Site, choose Lot to trace the photo. Then add your house and paving. '
          : 'In Site, choose Lot to trace the photo. Then add your house. '
        : beds
          ? desk
            ? 'Drag a plant onto a bed, or press D to draw a group. '
            : 'Pick a plant in Plants, then tap a bed. '
          : desk
            ? p.site.house
              ? 'Press B to draw a bed, then drag a plant onto it. '
              : 'Press B to draw a bed. Add your house under Site. '
            : p.site.house
              ? 'Choose Bed under Plant to draw a bed. '
              : 'Add your house under Site, then choose Bed under Plant. '}
      {beds && (
        <>
          <button class="link" onClick={() => setState({ dialog: 'restyle', mode: 'plant' })}>
            Plant the beds in a style
          </button>
          .{' '}
        </>
      )}
      <button class="link" onClick={() => setState({ panel: 'ai', sheetOpen: true })}>
        Ask an AI
      </button>
      . New here?{' '}
      <button class="link" onClick={() => setState({ dialog: 'help' })}>
        How it works
      </button>
    </div>
  );
}

/** Tool hint + options + Done/Cancel while drawing. */
function ToolBar() {
  const st = useStore();
  if (st.tool === 'select' || st.tool === 'hand') return null;
  const o = st.opts;
  const setO = (patch: Partial<typeof o>) => setState({ opts: { ...o, ...patch } });
  const poly = POLY_TOOLS.includes(st.tool);
  const line = LINE_TOOLS.includes(st.tool);
  const canType = poly && !(st.tool === 'drift' && o.freehand);
  return (
    <div class="toolhint" role="region" aria-label="Tool options">
      <p>{toolHint(st.tool, st.plantId ? speciesById.get(st.plantId)?.commonName : null)}</p>
      <div class="row">
        {st.tool === 'hardscape' && (
          <select
            aria-label="Paving kind"
            value={o.hardscapeKind}
            onChange={(e) =>
              setO({
                hardscapeKind: (e.target as HTMLSelectElement).value as typeof o.hardscapeKind,
              })
            }
          >
            <option value="drive">Driveway</option>
            <option value="walk">Walk</option>
            <option value="patio">Patio</option>
            <option value="stoop">Stoop</option>
            <option value="gravel">Gravel</option>
            <option value="deck">Deck</option>
          </select>
        )}
        {st.tool === 'sun' && (
          <div class="seg" role="radiogroup" aria-label="Sun">
            {(['full', 'part', 'shade'] as const).map((l) => (
              <button
                key={l}
                role="radio"
                aria-checked={o.sunLevel === l}
                onClick={() => setO({ sunLevel: l, sunHours: LIGHT_DEFAULT_HOURS[l] })}
              >
                {LIGHT_LABEL[l]}
              </button>
            ))}
          </div>
        )}
        {st.tool === 'soil' && (
          <select
            aria-label="Soil type"
            value={o.texture}
            onChange={(e) =>
              setO({ texture: (e.target as HTMLSelectElement).value as typeof o.texture })
            }
          >
            <option value="sand">Sandy</option>
            <option value="loam">Loam</option>
            <option value="clay">Clay</option>
          </select>
        )}
        {st.tool === 'moisture' && (
          <div class="seg" role="radiogroup" aria-label="Moisture">
            {(['dry', 'medium', 'wet'] as const).map((m) => (
              <button
                key={m}
                role="radio"
                aria-checked={o.moisture === m}
                onClick={() => setO({ moisture: m })}
              >
                {m === 'medium' ? 'Average' : m[0]!.toUpperCase() + m.slice(1)}
              </button>
            ))}
          </div>
        )}
        {st.tool === 'drift' && (
          <label class="check">
            <input
              type="checkbox"
              checked={o.freehand}
              onChange={(e) => setO({ freehand: (e.target as HTMLInputElement).checked })}
            />{' '}
            Freehand
          </label>
        )}
        {st.tool === 'object' && (
          <select
            aria-label="Thing to place"
            value={o.objectType}
            onChange={(e) => setO({ objectType: (e.target as HTMLSelectElement).value })}
          >
            {objectTypes.map((t) => {
              const count = st.session?.project.objects.filter(
                (item) => item.typeId === t.id,
              ).length;
              return (
                <option key={t.id} value={t.id}>
                  {t.name}
                  {count ? ` (${count})` : ''}
                </option>
              );
            })}
          </select>
        )}
        {st.tool === 'scatter' && (
          <label class="check">
            How many
            <input
              type="number"
              min={1}
              max={500}
              value={o.scatterCount}
              style={{ width: '4.5em' }}
              onChange={(e) =>
                setO({
                  scatterCount: Math.max(
                    1,
                    Math.min(500, Number((e.target as HTMLInputElement).value) || 1),
                  ),
                })
              }
            />
          </label>
        )}
        {canType && st.draft.length === 0 && (
          <button onClick={() => setState({ dialog: 'dims' })}>Type the size</button>
        )}
        {(poly || line) && st.draft.length > 0 && (
          <>
            <button onClick={() => setState({ draft: st.draft.slice(0, -1) })}>Undo point</button>
            <button
              class="primary"
              onClick={() => finishDraft()}
              disabled={st.draft.length < (line ? 2 : 3)}
            >
              Done
            </button>
          </>
        )}
        <button class="ghost" onClick={() => setState({ tool: 'select', draft: [] })}>
          {st.draft.length ? 'Cancel' : 'Close'}
        </button>
      </div>
    </div>
  );
}

function viewCentre(): Vec2 {
  const p = getState().session!.project;
  const b = bounds(p.site.lot);
  return [b.x + b.w / 2, b.y + b.h / 2];
}

function DimsDialog() {
  const st = useStore();
  const lot = bounds(st.session!.project.site.lot);
  const isLot = st.tool === 'lot';
  const [w, setW] = useState(
    String(isLot ? toDisplay(lot.w, st.units) : st.units === 'm' ? 3 : 10),
  );
  const [d, setD] = useState(String(isLot ? toDisplay(lot.h, st.units) : st.units === 'm' ? 2 : 6));
  const [err, setErr] = useState('');
  const submit = (e: Event) => {
    e.preventDefault();
    const wm = parseLen(w, st.units);
    const dm = parseLen(d, st.units);
    if (!wm || !dm || wm <= 0 || dm <= 0) return setErr('Enter both sizes, like 50 or 12 ft 6 in.');
    if (addRectangle(wm, dm, viewCentre())) setState({ dialog: null });
  };
  return (
    <div class="modal-back">
      <form
        class="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dims-title"
        onSubmit={submit}
      >
        <h2 id="dims-title">{isLot ? 'Lot size' : `${TOOL_INFO[st.tool].label} size`}</h2>
        <p class="muted small">
          {isLot
            ? 'Width along the street, and depth front to back.'
            : 'It will be placed in the middle of the lot; drag it where you want it.'}
        </p>
        <label class="field">
          Width ({st.units})
          <input
            inputMode="decimal"
            value={w}
            onInput={(e) => setW((e.target as HTMLInputElement).value)}
            autoFocus
          />
        </label>
        <label class="field">
          Depth ({st.units})
          <input
            inputMode="decimal"
            value={d}
            onInput={(e) => setD((e.target as HTMLInputElement).value)}
          />
        </label>
        {err && <p class="error">{err}</p>}
        <div class="row end">
          <button type="button" class="ghost" onClick={() => setState({ dialog: null })}>
            Cancel
          </button>
          <button type="submit" class="primary">
            {isLot ? 'Set lot' : 'Add'}
          </button>
        </div>
      </form>
    </div>
  );
}

import { ObservationSheet } from './Observations';
