import { render } from 'preact';
import { fmtLen, localizeMessage } from '../core/units';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Project } from '@fstg/schemas';
import { decodeLink, type Payload } from '../core/links';
import { diffPlans, parseReply, previewCommands } from '../core/ai';
import { openSession } from '../core/session';
import { userPlantToSpecies } from '../core/userPlants';
import { newProject } from '../core/projectFile';
import { buildDemo } from '../core/demo';
import { listProjects, loadProject, type SavedProjectMeta } from '../core/storage';
import { drawPlan, encode, affected } from '../agent/images';
import { plantKey } from '../core/key';
import { safetyLines } from '../core/safetyLines';
import { toxicityAnswer } from '../core/plants';
import { bbox } from '@fstg/engine';
import { catalog } from '../agent/review';
import { AI_DATA, changeList } from './AskAI';
import { ctx, flushSave, getState, openProject, packSpecies, run, setState } from './store';
import './links.css';
import { replay } from '../agent/planning';
import { auditPlan } from '@fstg/engine';
import { PlanReview } from './PlanReview';

function review(base: Project, payload: Payload) {
  const species = [...packSpecies, ...(base.userPlants ?? []).map(userPlantToSpecies)];
  const parsed = parseReply(JSON.stringify(payload), base, { ...AI_DATA, species });
  if (!parsed.ok) throw Error(parsed.errors.join('\n'));
  if (parsed.commands.length !== payload.commands.length)
    throw Error('A change is missing a plant name.');
  let offset = 0;
  const planning = payload.planning;
  const session = planning
    ? replay(
        base,
        { goal: payload.note, constraints: planning.constraints },
        planning.steps.map(({ note, count }) => {
          if (!Number.isInteger(count) || count < 1) throw Error('Invalid step length.');
          return { note, commands: payload.commands.slice(offset, (offset += count)) };
        }),
        AI_DATA,
      )
    : undefined;
  if (session) {
    if (offset !== payload.commands.length || auditPlan(session).some((a) => !a.ok))
      throw Error('This plan does not meet its constraints.');
    parsed.commands = session.steps.flatMap((v) => v.commands);
  }
  const after = previewCommands(base, parsed.commands, ctx);
  if (!after) throw Error('These changes cannot be made together.');
  const diff = diffPlans(openSession(base, ctx), after, species, ctx);
  const changes = changeList({ ...parsed, ...after, diff }, base);
  const [x, y, right, bottom] = bbox(after.project.site.lot);
  const rect = payload.lot
    ? { x, y, w: right - x, h: bottom - y }
    : affected(base, after.project, diff);
  const key = plantKey(after.project, after.report.totals, new Map(species.map((s) => [s.id, s])));
  const canvas = document.createElement('canvas');
  const { units } = getState();
  drawPlan(after, ctx, { rect }, canvas, undefined, units, { key, pins: [] });
  const image = encode(canvas).data;
  const safety = safetyLines(
    key.map(
      (e) => catalog.get(e.id) ?? { common: e.name, toxicity: toxicityAnswer(null), cautions: [] },
    ),
  );
  const warnings = after.report.issues.filter((i) => i.severity !== 'info').map((i) => i.message);
  const changed = new Set(diff.species.filter((s) => s.before !== s.after).map((s) => s.id));
  return {
    base,
    parsed,
    diff,
    changes,
    image,
    session,
    key: payload.lot ? key : key.filter((e) => changed.has(e.id)),
    safety,
    units,
    warnings,
  };
}
let dismiss: (() => void) | undefined;
export function showLink(link: string, pasted = false) {
  dismiss?.();
  const host = document.body.appendChild(document.createElement('div'));
  function close() {
    render(null, host);
    host.remove();
    dismiss = undefined;
  }
  dismiss = close;
  render(<LinkPreview link={link} pasted={pasted} close={close} />, host);
}
function LinkPreview({
  link,
  pasted,
  close,
}: {
  link: string;
  pasted: boolean;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [error, fail] = useState('');
  const [preview, setPreview] = useState<ReturnType<typeof review>>();
  const [choices, setChoices] = useState<SavedProjectMeta[]>([]);
  const [selected, select] = useState('');
  const [request, setRequest] = useState<Payload>();
  const [plan, setPlan] = useState(false);
  const [busy, setBusy] = useState(true);
  const current = getState().session?.project;
  async function attempt(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Could not open this link.');
    } finally {
      setBusy(false);
    }
  }
  useLayoutEffect(() => {
    ref.current!.showModal();
    void attempt(async () => {
      const { plan, payload } = await decodeLink(link);
      setPlan(plan);
      if (plan) {
        setRequest(payload);
        setPreview(
          review(
            newProject({
              name: 'Starter garden',
              width: payload.lot?.[0],
              depth: payload.lot?.[1],
            }),
            payload,
          ),
        );
        return;
      }
      if (pasted && current) {
        setPreview(review(current, payload));
        return;
      }
      const saved = await listProjects();
      const gardens = current
        ? [
            { id: current.id, name: current.name, updatedAt: Date.now() },
            ...saved.filter((g) => g.id !== current.id),
          ]
        : saved;
      setChoices(gardens);
      select(gardens[0]?.id ?? '');
      setRequest(payload);
    });
  }, []);
  function choose() {
    void attempt(async () => {
      const base = !selected
        ? buildDemo(ctx)
        : current?.id === selected
          ? current
          : await loadProject(selected);
      if (!base) throw Error('That garden is no longer available.');
      setPreview(review(base, request!));
    });
  }
  function apply(n?: number) {
    void attempt(async () => {
      if (!preview) return;
      const { base, parsed } = preview;
      if (base !== getState().session?.project) {
        await flushSave();
        if (getState().saved === 'error') throw Error('Save your open garden first.');
        const saved = await loadProject(base.id);
        if (saved && JSON.stringify(saved) !== JSON.stringify(base))
          throw Error('That garden changed. Reopen the link to check it again.');
        if (dismiss !== close) return;
        openProject(base);
      }
      const prefix =
        n && preview.session
          ? replay(base, preview.session, preview.session.steps.slice(0, n), AI_DATA)
          : null;
      if (prefix && auditPlan(prefix).some((a) => !a.ok))
        throw Error('These steps do not meet all constraints.');
      if (
        !run(
          prefix ? prefix.steps.flatMap((v) => v.commands) : parsed.commands,
          `AI: ${parsed.note}`,
        )
      )
        throw Error('Could not apply this suggestion.');
      await flushSave();
      if (dismiss === close) close();
    });
  }
  return (
    <dialog ref={ref} class="link-preview" aria-labelledby="link-title" onCancel={close}>
      <h2 id="link-title">
        {error
          ? 'Can’t open this suggestion'
          : preview
            ? plan
              ? 'New garden preview'
              : `Preview · ${preview.base.name}`
            : request
              ? 'Which garden?'
              : 'Opening suggestion…'}
      </h2>
      {error ? (
        <p role="alert">{error}</p>
      ) : preview ? (
        <>
          {preview.parsed.stale && (
            <p class="warn">
              This answer was written for a different version of your plan. Check it carefully.
            </p>
          )}
          <p>“{preview.parsed.note}”</p>
          {preview.session ? (
            <PlanReview plan={preview.session} data={AI_DATA} />
          ) : (
            <img alt="Proposed planting plan" src={`data:image/png;base64,${preview.image}`} />
          )}
          {preview.session?.steps.slice(1).map((_, i) => (
            <button disabled={busy} onClick={() => apply(i + 1)}>
              Apply only {i ? `steps 1–${i + 1}` : 'step 1'}
            </button>
          ))}
          <strong>
            {plan
              ? `${preview.diff.plants[1]} plants`
              : `Plants: ${preview.diff.plants.join(' → ')}`}
            {plan &&
              request?.lot &&
              ` · ${request.lot.map((length) => fmtLen(length, preview.units)).join(' × ')}`}
          </strong>
          {preview.key.map((e) => (
            <div class="link-key">
              <i style={{ backgroundColor: e.colour }} />
              {e.name} × {e.count}
            </div>
          ))}
          {(!plan || preview.changes.length > 0) && (
            <details open={!plan}>
              <summary>Changes ({preview.changes.length})</summary>
              {preview.changes.map(({ kind, text }) => (
                <div>
                  {{ add: 'Added', del: 'Removed', chg: 'Changed' }[kind]}: {text}
                </div>
              ))}
            </details>
          )}
          {preview.safety.map((line) => (
            <p class="small">{line}</p>
          ))}
          {preview.warnings.map((w) => (
            <p class="warn">{localizeMessage(w, preview.units)}</p>
          ))}
          {preview.parsed.fixes.map((f) => (
            <div class="small">{f}</div>
          ))}
        </>
      ) : (
        request && (
          <>
            <p>
              From a link · A shared suggestion adds: <strong>{request.note}</strong>
              {!/[.!?]$/.test(request.note) && '.'} Choose the garden to add it to.
            </p>
            {choices.length ? (
              <select
                aria-label="Garden"
                value={selected}
                onChange={(e) => select(e.currentTarget.value)}
              >
                {choices.map((g) => (
                  <option value={g.id}>{g.name}</option>
                ))}
              </select>
            ) : (
              <p>
                No gardens saved here yet. If you start one first, open this link again when you’re
                ready.
              </p>
            )}
          </>
        )
      )}
      <footer>
        <button disabled={busy} onClick={close}>
          {error ? 'Close' : preview ? 'Reject' : 'Cancel'}
        </button>
        {!error &&
          (preview
            ? preview.parsed.commands.length > 0 && (
                <button disabled={busy} class="primary" onClick={() => apply()}>
                  {plan ? 'Save as a new garden' : 'Apply'}
                </button>
              )
            : request && (
                <>
                  {!choices.length && (
                    <button
                      onClick={() => {
                        close();
                        setState({ screen: 'firstrun' });
                      }}
                    >
                      Start a garden
                    </button>
                  )}
                  <button disabled={busy} class="primary" onClick={choose}>
                    {selected ? 'Preview changes' : 'Try the demo yard'}
                  </button>
                </>
              ))}
      </footer>
    </dialog>
  );
}
