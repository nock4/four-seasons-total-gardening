import { Research } from './Research';
import { ReviewButton } from './ReviewButton';
import { NoCare } from './NoCare';
/**
 * "Ask an AI": copy a bounded question into any chat AI, paste the reply back, check it,
 * preview the changes on the plan, then apply them as one undoable step (or reject).
 * The app makes no network calls here unless the gardener turns on the expert
 * "use my own API key" option and presses its button.
 */
import { useMemo, useRef, useState } from 'preact/hooks';
import {
  ASK_TEMPLATES,
  BYO_DEFAULT,
  askWithKey,
  buildBrief,
  diffPlans,
  parseReply,
  previewCommands,
  type AiData,
  type ParsedReply,
} from '../core/ai';
import {
  allSpecies,
  allStarters,
  allStyles,
  ctx,
  getState,
  objectTypes,
  run,
  setState,
  toast,
  useStore,
} from './store';
import { Setup } from './Setup';
import { copyText, downloadBlob } from './download';
import { picture } from '../agent/images';
import type { Session } from '../core/session';

function Picture({ session }: { session: Session }) {
  const [message, setMessage] = useState('');
  const png = useMemo(() => {
    try {
      const { image, caption } = picture(session, ctx);
      return {
        url: `data:image/png;base64,${image.data}`,
        caption,
        blob: new Blob([Uint8Array.from(atob(image.data), (c) => c.charCodeAt(0))], {
          type: 'image/png',
        }),
      };
    } catch {
      return null;
    }
  }, [session]);
  if (!png) return <p role="status">Picture unavailable. Send just the text.</p>;
  return (
    <div class="ai-picture small">
      <img src={png.url} alt={png.caption} />
      <div>
        <div>
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.write([new ClipboardItem({ 'image/png': png.blob })]);
                setMessage('Picture copied.');
              } catch {
                setMessage('Can’t copy here. Download the picture instead.');
              }
            }}
          >
            Copy picture
          </button>
          <details>
            <summary aria-label="More picture options">⋯</summary>
            <button onClick={() => downloadBlob('garden-plan.png', png.blob)}>
              Download picture
            </button>
          </details>
        </div>
        <span role="status">{message}</span>
      </div>
    </div>
  );
}
import type { Project } from '@fstg/schemas';
import { locate } from '../core/edit';
import { objectTypeById, speciesById, type AiPreview } from './store';

import { fmtFtIn, fmtArea, localizeMessage } from '../core/units';

const fmtMoney = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;

import { sideView } from './sideRead';
export const AI_DATA: AiData = {
  sideView,
  species: allSpecies,
  objectTypes,
  styles: allStyles,
  starters: allStarters,
  ctx,
};

const BYO_KEY = 'fstg.byo';
export function loadByo(): { baseUrl: string; model: string; key: string; remember: boolean } {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(BYO_KEY) ?? 'null') as {
      baseUrl: string;
      model: string;
      key: string;
    } | null;
    if (v) return { ...v, remember: true };
  } catch {
    /* ignore */
  }
  return { ...BYO_DEFAULT, key: '', remember: false };
}

import { PlanReview } from './PlanReview';
import { combined, replay } from '../agent/planning';
import { auditPlan, contains, shapeOf } from '@fstg/engine';
import { extractJson } from '../core/ai';
import { act } from './lessonActions';
export function showReply(s: Session, r: ReturnType<typeof parseReply>, example = false) {
  const after = previewCommands(s.project, r.commands, ctx);
  if (!after) return setState({ aiPreview: null });
  setState({
    aiPreview: {
      example,
      project: after.project,
      report: after.report,
      commands: r.commands,
      note: r.note,
      diff: diffPlans(s, after, allSpecies, ctx),
      fixes: r.fixes,
      stale: r.stale,
    },
  });
}
export function AskAI() {
  const [big, setBig] = useState(false);
  const [budget, setBudget] = useState('');
  const [keepZones, setKeep] = useState<string[]>([]);
  const [safe, setSafe] = useState(false);
  const [low, setLow] = useState(false);
  const constraints = {
    budget: budget ? Number(budget) : undefined,
    keepZones,
    kidPetSafe: safe,
    upkeep: low ? ('low' as const) : undefined,
  };
  const st = useStore();
  const s = st.session!;
  const [ask, setAsk] = useState('');
  const [reply, setReply] = useState('');
  const [parsed, setParsed] = useState<ParsedReply | null>(null);
  const [copied, setCopied] = useState<'no' | 'yes' | 'select'>('no');
  const step3Ref = useRef<HTMLDivElement>(null);
  const [fixCopied, setFixCopied] = useState(false);
  const [byo, setByo] = useState(loadByo);
  const [busy, setBusy] = useState(false);
  const briefRef = useRef<HTMLTextAreaElement>(null);
  const [short, setShort] = useState(false);

  const simple = useMemo(
    () => buildBrief(ask, s.project, s.report, AI_DATA, short),
    [ask, s.project, s.report, short],
  );
  const brief = big
    ? `${simple}\n\nPLAN A BIGGER CHANGE. Replace the normal reply format (including rule 1) with one JSON object: {"goal":${JSON.stringify(ask)},"steps":[{"note":"Explain this step","commands":[]}]}. Give 1–12 ordered steps with at least one command each, 60 commands total at most. Check each step against ${JSON.stringify(constraints)}. Budget is the high estimate in USD for new plants (positive quantity changes per species). Leave keepZones unchanged. Review hazards and the goal before replying. I will decide what to apply.`
    : simple;
  const preview = st.aiPreview;

  const check = (text = reply) => {
    if (big) {
      setFixCopied(false);
      try {
        const value = extractJson(text) as { goal?: unknown; steps?: unknown };
        if (typeof value?.goal !== 'string' || !ask.trim())
          throw Error('Add your goal and paste one JSON reply with goal and steps.');
        const plan = replay(s.project, { goal: ask, constraints }, value.steps, AI_DATA);
        setParsed(null);
        setState({ aiPreview: combined(plan, AI_DATA), toast: null });
      } catch (e) {
        setState({ aiPreview: null });
        setParsed({
          ...parseReply('', s.project, AI_DATA),
          errors: (e as Error).message.split('\n'),
        });
      }
      requestAnimationFrame(() =>
        document
          .querySelector('.ask-ai .ai-preview, .ask-ai .ai-errors')
          ?.scrollIntoView({ block: 'start' }),
      );
      return;
    }
    if (/^(https?:\/\/[^#]+)?#\/(propose|plan)\b/.test(text.trim()))
      return void import('./LinkPreview').then((m) => m.showLink(text.trim(), true));
    const r = parseReply(text, s.project, AI_DATA);
    setParsed(r);
    setFixCopied(false);
    setState({ toast: null }); // no stale toasts over the preview
    if (!r.ok) return setState({ aiPreview: null });
    showReply(s, r);
    if (r.commands.some((c) => c.type === 'addUserPlant')) setReply('');
    // bring the preview (and its Apply / Reject) into view
    requestAnimationFrame(() =>
      document.querySelector('.ask-ai .ai-preview')?.scrollIntoView({ block: 'start' }),
    );
  };

  const fixMessage = parsed?.errors.length
    ? `Your last answer had problems:\n- ${parsed.errors.join('\n- ')}\nPlease answer my original request again with just one complete JSON object, using only the listed ids.`
    : '';

  const copy = async () => {
    setState({ toast: null });
    const ok = await copyText(brief, briefRef.current);
    setCopied(ok ? 'yes' : 'select');
    if (!ok && briefRef.current) {
      const d = briefRef.current.closest('details');
      if (d) d.open = true;
      briefRef.current.select();
    }
    // the paste box (step 3) comes into view right after copying
    requestAnimationFrame(() => step3Ref.current?.scrollIntoView({ block: 'nearest' }));
  };

  if (preview?.commands.some((c) => c.type === 'addUserPlant'))
    return !st.sheetOpen ? null : (
      <section class="ask-ai">
        <PreviewSummary />
      </section>
    );
  if (preview?.example)
    return (
      <section class="ask-ai" aria-label="Example AI reply">
        <PreviewSummary />
      </section>
    );
  return (
    <section class="ask-ai" aria-label="Ask an AI">
      <h2 class="sr-only">Ask an AI</h2>
      <ReviewButton />
      <NoCare />
      {import.meta.env.REMOTE_MCP_URL && (
        <button class="ghost connector-link" onClick={() => setState({ dialog: 'connector' })}>
          Use it inside Claude or ChatGPT
        </button>
      )}

      <button
        aria-pressed={big}
        class="ai-mode"
        onClick={() => {
          setBig(!big);
          setCopied('no');
          setParsed(null);
          setState({ aiPreview: null });
        }}
      >
        Plan a bigger change
      </button>
      {!big && (
        <div class="ai-templates" role="group" aria-label="Common requests">
          {ASK_TEMPLATES.map((t) => (
            <button
              key={t.id}
              class="chip"
              aria-pressed={ask === t.ask}
              onClick={() => {
                setAsk(t.ask);
                setCopied('no');
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}
      <textarea
        id="ai-ask"
        class="ai-ask"
        rows={3}
        value={ask}
        aria-label="Your request"
        placeholder="Try: Add flowers for late summer"
        onInput={(e) => {
          setAsk((e.target as HTMLTextAreaElement).value);
          setCopied('no');
        }}
      />

      {big && (
        <div
          class="plan-form small"
          onChange={() => {
            setCopied('no');
            setState({ aiPreview: null });
          }}
        >
          <label>
            Most you’d spend on new plants ($){' '}
            <input
              inputMode="numeric"
              placeholder="Optional"
              value={budget ? Number(budget).toLocaleString('en-US') : ''}
              onInput={(e) => setBudget(e.currentTarget.value.replace(/\D/g, '').slice(0, 9))}
            />
          </label>
          <strong>Keep unchanged</strong>
          {[...s.project.planting.beds, ...s.project.planting.lawn].map((b, i) => (
            <label>
              <input
                type="checkbox"
                checked={keepZones.includes(b.id)}
                onChange={(e) =>
                  setKeep(
                    e.currentTarget.checked
                      ? [...keepZones, b.id]
                      : keepZones.filter((id) => id !== b.id),
                  )
                }
              />
              {i < s.project.planting.beds.length
                ? `Bed ${String(i + 1).padStart(2, '0')} · ${s.project.planting.beds[i]?.label || b.id}`
                : `Lawn · ${b.id}`}
            </label>
          ))}
          <strong>Plant choices</strong>
          <label>
            <input
              type="checkbox"
              checked={low}
              onChange={(e) => setLow(e.currentTarget.checked)}
            />
            Low upkeep for generated beds
          </label>
          <label>
            <input
              type="checkbox"
              checked={safe}
              onChange={(e) => setSafe(e.currentTarget.checked)}
            />
            Avoid plants that are toxic or not yet safety-checked
          </label>
        </div>
      )}
      <div class="ai-step">
        <div>
          <div class="ai-row">
            <button class="primary" disabled={!ask.trim()} onClick={() => void copy()}>
              <span aria-hidden="true">1. </span>Copy request
            </button>
            {copied === 'yes' && (
              <span class="ai-copied" role="status">
                ✓ Copied
              </span>
            )}
            {copied === 'select' && (
              <span class="warn small" role="status">
                Select the text below and copy it.
              </span>
            )}
          </div>
          <details class="ai-brief">
            <summary>Preview text</summary>
            <textarea ref={briefRef} readOnly rows={8} value={brief} data-testid="ai-brief" />
            <p class="muted small">Plan sizes in metres. Leave out names and addresses.</p>
          </details>
        </div>
      </div>

      <div class="ai-step">
        <p class="small">
          {short ? '2. Paste into your project or Gem' : '2. Paste into a new chat'}
        </p>
        <Picture session={s} />
      </div>
      <div class="ai-step" ref={step3Ref}>
        <div>
          <label class="small ai-step-t" for="ai-reply">
            3. Paste the reply or garden link here
          </label>
          <textarea
            id="ai-reply"
            class="ai-reply"
            rows={4}
            value={reply}
            aria-label="Paste the AI reply"

            onInput={(e) => {
              setReply((e.target as HTMLTextAreaElement).value);
              setParsed(null);
            }}
          />
          <button class="primary" disabled={!reply.trim()} onClick={() => check()}>
            Check the changes
          </button>
        </div>
      </div>

      {parsed && !parsed.ok && (
        <div class="ai-errors" role="alert">
          <strong>{big ? 'Constraint check' : 'That reply can’t be used yet.'}</strong>
          <ul>
            {parsed.errors.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
          {parsed.unknownPlants.length > 0 && (
            <p class="ai-row" data-testid="ai-unknown-plants">
              Not in the plant list: add it?{' '}
              {parsed.unknownPlants.map((n) => (
                <button
                  key={n}
                  class="ghost small"
                  onClick={() => setState({ plantForm: { name: n } })}
                >
                  Add “{n}”…
                </button>
              ))}
            </p>
          )}
          <div class="ai-row">
            <button class="ghost" onClick={() => void copyText(fixMessage).then(setFixCopied)}>
              Copy a fix-it message for the AI
            </button>
            {fixCopied && (
              <span class="ai-copied" role="status">
                ✓ Copied. Paste it into the same chat.
              </span>
            )}
          </div>
        </div>
      )}

      {preview && <PreviewSummary />}

      <Setup
        short={short}
        onShort={(value) => {
          setShort(value);
          setCopied('no');
        }}
      />
      <details class="ai-byo">
        <summary>Use a desktop AI app</summary>

        <a href="/agents/LOCAL-MCP.md" target="_blank" rel="noopener noreferrer">
          Set up the desktop connection
        </a>
      </details>
      <details class="ai-byo">
        <summary>Use a browser agent</summary>
        <p>It can read this plan and suggest changes. You decide what to apply.</p>
      </details>
      <details class="ai-byo">
        <summary>Expert: use my own API key</summary>
        <p class="warn small">
          Only for people who have an API key and know what it costs. The key stays in this browser
          and is sent only to the address below when you press the button. Anyone using this device
          could use it. Leave this off if unsure; copy and paste works without it.
        </p>
        <label>
          Service address (OpenAI-compatible)
          <input
            value={byo.baseUrl}
            onInput={(e) => setByo({ ...byo, baseUrl: (e.target as HTMLInputElement).value })}
          />
        </label>
        <label>
          Model
          <input
            value={byo.model}
            onInput={(e) => setByo({ ...byo, model: (e.target as HTMLInputElement).value })}
          />
        </label>
        <label>
          API key
          <input
            type="password"
            autocomplete="off"
            value={byo.key}
            onInput={(e) => setByo({ ...byo, key: (e.target as HTMLInputElement).value })}
          />
        </label>
        <label class="check">
          <input
            type="checkbox"
            checked={byo.remember}
            onChange={(e) => setByo({ ...byo, remember: (e.target as HTMLInputElement).checked })}
          />
          Remember on this device
        </label>
        <button
          disabled={!byo.key || !ask.trim() || busy || !/^https:\/\//.test(byo.baseUrl)}
          onClick={async () => {
            if (byo.remember)
              localStorage.setItem(
                BYO_KEY,
                JSON.stringify({ baseUrl: byo.baseUrl, model: byo.model, key: byo.key }),
              );
            else localStorage.removeItem(BYO_KEY);
            setBusy(true);
            try {
              const text = await askWithKey(byo, buildBrief(ask, s.project, s.report, AI_DATA));
              setReply(text);
              check(text);
            } catch (e) {
              toast(`Couldn't ask: ${(e as Error).message}`, 'error');
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? 'Asking…' : 'Ask with my key'}
        </button>
      </details>
    </section>
  );
}

type Kind = 'add' | 'del' | 'chg';

/** Every change in plain words, with its colour (no "and N more": nothing is hidden). */
export function changeList(p: AiPreview, before: Project): { kind: Kind; text: string }[] {
  const label = (proj: Project, id: string): string => {
    const loc = locate(proj, id);
    if (!loc) return id;
    if (loc.where !== 'planting') return 'part of the site';
    const it = loc.item as { speciesId?: string; typeId?: string; label?: string };
    const custom = proj.userPlants?.find((x) => x.id === it.speciesId);
    const point = p.commands.find((c) => c.type === 'placePlant' && c.id === id);
    if (custom && point?.type === 'placePlant') {
      const bed = proj.planting.beds.find((b) => contains(shapeOf(b.polygon), point.at));
      const door = proj.site.house?.doors[0]?.at;
      const [x, y] = point.at;
      const distance = (m: number) => fmtFtIn(Math.abs(m), getState().units);
      const where = door
        ? `, ${distance(x - door[0])} to the ${x < door[0] ? 'left' : 'right'} of the front door on the plan and ${distance(y - door[1])} ${y >= door[1] ? 'below' : 'above'} it`
        : '';
      return `1 ${custom.commonName} ${bed ? `in ${bed.label || 'a bed'}` : 'outside the beds'}${where}`;
    }
    const sp =
      custom?.commonName ??
      (it.speciesId ? (speciesById.get(it.speciesId)?.commonName ?? 'plant') : null);
    switch (loc.collection) {
      case 'objects':
        return objectTypeById.get(it.typeId ?? '')?.name ?? 'thing';
      case 'planting.beds':
        return it.label ? `Bed “${it.label}”` : 'Bed';
      case 'planting.drifts':
        return `${sp} drift`;
      case 'planting.matrix':
        return `${sp} matrix (even fill)`;
      case 'planting.scatter':
        return `${sp} scattered`;
      default:
        return sp ?? id;
    }
  };
  return [
    ...p.diff.added.map((id) => ({ kind: 'add' as const, text: label(p.project, id) })),
    ...p.diff.removed.map((id) => ({ kind: 'del' as const, text: label(before, id) })),
    ...p.diff.changed.map((id) => ({ kind: 'chg' as const, text: label(p.project, id) })),
  ];
}

const KIND_WORD: Record<Kind, string> = { add: 'Added', del: 'Removed', chg: 'Changed' };

function sign(n: number, f: (x: number) => string = String): string {
  return n > 0 ? `+${f(n)}` : n < 0 ? `−${f(-n)}` : '0';
}

function costDelta(c: [[number, number], [number, number]]): string {
  const lo = Math.round(c[1][0] - c[0][0]);
  const hi = Math.round(c[1][1] - c[0][1]);
  if (!lo && !hi) return '0';
  if (lo === hi) return sign(lo, fmtMoney);
  return `${sign(lo, fmtMoney)} to ${sign(hi, fmtMoney)}`;
}

/** Before -> after rows for the totals that matter. */
function DeltaTable({ p }: { p: AiPreview }) {
  const u = useStore().units;
  const d = p.diff;
  const money = (c: [number, number]) =>
    Math.round(c[0]) === Math.round(c[1]) ? fmtMoney(c[0]) : `${fmtMoney(c[0])}–${fmtMoney(c[1])}`;
  const rows: [string, string, string, string][] = [
    ['Plants', String(d.plants[0]), String(d.plants[1]), sign(d.plants[1] - d.plants[0])],
    ['Cost estimate', money(d.cost[0]), money(d.cost[1]), costDelta(d.cost)],
    [
      'Planted area',
      fmtArea(d.area[0], u),
      fmtArea(d.area[1], u),
      Math.abs(d.area[1] - d.area[0]) < 0.05
        ? '0'
        : sign(d.area[1] - d.area[0], (x) => fmtArea(x, u)),
    ],
    [
      'Lawn',
      fmtArea(d.lawn[0], u),
      fmtArea(d.lawn[1], u),
      Math.abs(d.lawn[1] - d.lawn[0]) < 0.05
        ? '0'
        : sign(d.lawn[1] - d.lawn[0], (x) => fmtArea(x, u)),
    ],
    ['Things to check', String(d.checks[0]), String(d.checks[1]), sign(d.checks[1] - d.checks[0])],
  ];
  return (
    <table class="ai-delta small" data-testid="ai-delta">
      <thead>
        <tr>
          <th scope="col">
            <span class="sr-only">Total</span>
          </th>
          <th scope="col">Now</th>
          <th scope="col">After</th>
          <th scope="col" class="ai-dd">
            Change
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([k, a, b, c]) => (
          <tr key={k}>
            <th scope="row">{k}</th>
            <td>{a}</td>
            <td>
              <strong>{b}</strong>
            </td>
            <td
              class={`ai-dd${k === 'Things to check' && d.checks[1] > d.checks[0] ? ' warn' : ''}`}
            >
              {c}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function unchangedPreview({ plan, diff, commands }: AiPreview) {
  return (
    !commands.some((c) => c.type === 'addUserPlant') &&
    !plan &&
    !diff.added.length &&
    !diff.removed.length &&
    !diff.changed.length
  );
}

/** What the pasted reply would change, with Apply / Reject. */
export function PreviewSummary({ compact = false }: { compact?: boolean }) {
  const st = useStore();
  const p = st.aiPreview;
  const [limit, setLimit] = useState(1);
  if (!p) return null;
  const plan = p.plan;
  const count = plan ? Math.min(limit, plan.steps.length - 1) : 0;
  const prefix =
    !compact && plan && count > 0
      ? replay(plan.base, plan, plan.steps.slice(0, count), AI_DATA)
      : null;
  const d = p.diff;
  const nothing = unchangedPreview(p);
  const blocked = p.plan && auditPlan(p.plan).some((a) => !a.ok);
  const research = p.commands.some((c) => c.type === 'addUserPlant');
  const losses = research ? d.species.filter((x) => x.before > x.after) : [];
  const fewer = losses.reduce((sum, x) => sum + x.before - x.after, 0);
  const changes = changeList(p, st.session!.project);
  return (
    <div
      class={`ai-preview${compact ? ' compact' : ''}`}
      role="region"
      aria-label="AI changes preview"
    >
      <div class={p.plan && !compact ? 'plan-scroll' : undefined}>
        {!compact &&
          p.commands.map((c) => c.type === 'addUserPlant' && <Research preview plant={c.plant} />)}
        {p.rhythmBed && compact ? (
          <strong>{p.note}</strong>
        ) : (
          <>
            <strong>
              {p.reviewFix
                ? p.note
                : p.neighbour
                  ? `Preview: ${p.note}`
                  : p.swapSafety
                    ? `Swap preview: ${p.note}`
                    : p.winterAccent
                      ? 'Winter accent preview'
                      : nothing
                        ? 'Your plan already matches this'
                        : p.example
                          ? p.note
                          : 'Preview of the AI’s changes'}
            </strong>
            {p.reviewFix && (
              <div class="small">
                {p.loss && <div>You’d lose: {p.loss}</div>}
                {p.heightChange && <div>Mature height: {p.heightChange}</div>}
                {p.heightChange && d.plants[0] !== d.plants[1] && (
                  <div>Different spacing changes the plant count.</div>
                )}
                {p.detail && (
                  <details>
                    <summary>Details</summary>
                    {p.detail}
                  </details>
                )}
              </div>
            )}
            {p.plan && !compact && <PlanReview plan={p.plan} data={AI_DATA} />}
            {p.winterAccent && (
              <p class="small">
                Toxicity not checked.
                {d.plants[1] <= d.plants[0]
                  ? ` Estimated fill drops by ${1 + d.plants[0] - d.plants[1]} to make room.`
                  : ''}
              </p>
            )}
            {p.swapSafety && (
              <p class="small">
                <strong>{p.swapSafety}</strong>
                {d.plants[0] !== d.plants[1] && ' · Spacing changes the count.'}
              </p>
            )}
            {!p.reviewFix && !p.swapSafety && !research && !p.example && p.note && !compact && (
              <p class="ai-note">“{p.note}”</p>
            )}
            {p.stale && (
              <p class="warn small">
                This answer was written for an earlier version of your plan. Check it carefully.
              </p>
            )}
            {!research && !nothing && (
              <p class="ai-counts small" data-testid="ai-counts">
                {[
                  d.added.length ? `${d.added.length} added` : '',
                  d.removed.length ? `${d.removed.length} removed` : '',
                  d.changed.length ? `${d.changed.length} changed` : '',
                  d.displaced
                    ? `${d.displaced.count} groundcover ${d.displaced.count === 1 ? 'plant' : 'plants'} fewer (estimated)`
                    : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )}
            {!research && !nothing && !p.reviewFix && !p.swapSafety && (
              <p class="ai-legend small" data-testid="ai-legend">
                On the plan:{' '}
                <span class="nw">
                  <span class="lg lg-add" /> green = added
                </span>{' '}
                <span class="nw">
                  <span class="lg lg-del" /> red = removed
                </span>{' '}
                <span class="nw">
                  <span class="lg lg-chg" /> amber = changed
                </span>{' '}
                {d.displaced && (
                  <span class="nw">
                    <span
                      class="lg"
                      style={{
                        background:
                          'repeating-linear-gradient(125deg,#d99414 0 2px,transparent 2px 5px)',
                      }}
                    />{' '}
                    stripes = cleared area
                  </span>
                )}
              </p>
            )}
            {!nothing && !p.reviewFix && (
              <div class="ai-changes small" data-testid="ai-changes">
                {(['add', 'del', 'chg'] as const).map((k) => {
                  const items = changes.filter((c) => c.kind === k);
                  if (!items.length) return null;
                  return (
                    <p key={k}>
                      <span class={`diff-${k}`}>{KIND_WORD[k]}:</span>{' '}
                      {items.map((c, i) => (
                        <span key={i} data-change={k}>
                          {c.text}
                          {i < items.length - 1 ? ', ' : ''}
                        </span>
                      ))}
                    </p>
                  );
                })}
              </div>
            )}
            {d.displaced && (
              <p class="small diff-del">
                {d.displaced.count} fewer groundcover {d.displaced.count === 1 ? 'plant' : 'plants'}{' '}
                under the {d.displaced.names.join(' and ')} (estimated).
              </p>
            )}
            {research && fewer > 0 && !d.displaced && (
              <p class="small">
                {fewer} fewer:{' '}
                {losses
                  .slice(0, 3)
                  .map((x) => `${x.name} ${x.before - x.after}`)
                  .join(', ')}
                {losses.length > 3 && ` and ${losses.length - 3} more kinds`}.
              </p>
            )}
            {!p.example && !nothing && <DeltaTable p={p} />}
          </>
        )}
        {!compact && (
          <>
            {d.species.length > 0 && (
              <details class="small">
                <summary>Plant counts by species ({d.species.length})</summary>
                <ul class="ai-species">
                  {d.species.map((x) => (
                    <li key={x.id}>
                      {x.name}: {x.before} → {x.after}
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {d.newWarnings.length > 0 && (
              <div class="small">
                <strong>New things to check:</strong>
                <ul>
                  {d.newWarnings.map((w, i) => (
                    <li key={i}>{localizeMessage(w, st.units)}</li>
                  ))}
                </ul>
              </div>
            )}
            {d.clearedWarnings.length > 0 && (
              <p class="small ok">
                Clears {d.clearedWarnings.length} earlier thing
                {d.clearedWarnings.length === 1 ? '' : 's'} to check.
              </p>
            )}
            {p.fixes.length > 0 && (
              <details class="small">
                <summary>How we read the reply ({p.fixes.length})</summary>
                <ul>
                  {p.fixes.map((f, i) => (
                    <li key={i}>{f}</li>
                  ))}
                </ul>
              </details>
            )}
          </>
        )}
      </div>
      <div class="ai-actions">
        <button
          class="primary"
          hidden={nothing}
          disabled={nothing || blocked}
          onClick={() => {
            const cur = getState().aiPreview;
            if (!cur || cur !== p) return;
            if (
              run(
                cur.commands,
                `${cur.reviewFix ? 'Review' : cur.neighbour ? 'Border' : cur.swapSafety ? 'Swap' : 'AI'}: ${cur.note || 'changes'}`.slice(
                  0,
                  80,
                ),
              )
            ) {
              if (cur.example) act('apply');
              const added = cur.commands.find((c) => c.type === 'addUserPlant');
              if (added?.type === 'addUserPlant') {
                const id = added.plant.id;

                setState({ infoId: id });
              } else toast('Applied.');
            }
          }}
        >
          Apply changes
        </button>
        {prefix && plan && (
          <>
            {plan.steps.length > 2 && (
              <select
                aria-label="Steps to apply"
                value={count}
                onChange={(e) => setLimit(Number(e.currentTarget.value))}
              >
                {plan.steps.slice(1).map((_, i) => (
                  <option value={i + 1}>{i ? `Steps 1–${i + 1}` : 'Step 1'}</option>
                ))}
              </select>
            )}
            <button
              disabled={auditPlan(prefix).some((a) => !a.ok)}
              onClick={() => {
                if (getState().aiPreview === p)
                  run(
                    prefix.steps.flatMap((v) => v.commands),
                    `AI: ${p.note}`,
                  );
              }}
            >
              Apply only {count === 1 ? 'step 1' : `steps 1–${count}`}
            </button>
          </>
        )}
        <button
          onClick={() => {
            setState({ aiPreview: null });
            if (!nothing) toast('Kept your plan as it was.');
          }}
        >
          {nothing || p.reviewFix ? 'Dismiss' : 'Reject'}
        </button>
        {compact && (
          <button class="ghost" onClick={() => setState({ panel: 'ai', sheetOpen: true })}>
            Details
          </button>
        )}
      </div>
    </div>
  );
}
