import { useEffect, useState, useRef } from 'preact/hooks';
import { DEMO_ID, buildDemo } from '../core/demo';
import { allIds, locate } from '../core/edit';
import { parseReply } from '../core/ai';
import { steps, recall, remember, resume, skip } from '../core/lesson';
import { ctx, useStore, setState, getState, openProject, scheduleSave, speciesById } from './store';
import { showReply, AI_DATA } from './AskAI';
import { isDesktop } from './desktop';
import { act } from './lessonActions';
export { act };

function example() {
  const { session: s, aiPreview } = getState();
  if (!s || s.project.id !== DEMO_ID || aiPreview) return;
  const ids = allIds(s.project);
  let n = 1;
  while (ids.has(`lesson-seat-${n}`)) n++;
  const r = parseReply(
    JSON.stringify({
      note: 'Example AI reply: a patio bench.',
      commands: [
        {
          type: 'placeObject',
          object: { id: `lesson-seat-${n}`, typeId: 'bench', at: [7.5, 11], rotation: 0 },
        },
      ],
    }),
    s.project,
    AI_DATA,
  );
  if (!r.ok) return;
  showReply(s, r, true);
  setState({
    view: 'plan',
    panel: 'ai',
    sheetOpen: true,
    selected: null,
    fitTo: 'lot',
    fitRev: getState().fitRev + 1,
  });
  requestAnimationFrame(() =>
    document.querySelector('.ask-ai .ai-preview')?.scrollIntoView({ block: 'start' }),
  );
}

function Guide({ index }: { index: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const arrow = ref.current!;
    if (isDesktop()) return;
    const selector = [
      '.num-ring[data-marker]',
      '.season-strip select',
      '.tabs button:nth-child(4)',
      '.viewtoggle button:last-child',
      '.lesson-task .primary, .ai-actions .primary',
      '.lesson-task .primary',
    ][index];
    if (!selector) return;
    const place = () => {
      const box = document.querySelector(selector)?.getBoundingClientRect();
      arrow.hidden = !box?.width;
      if (!box?.width) return;
      arrow.style.left = `${box.left + box.width / 2 - 9}px`;
      const above = box.top > 55;
      arrow.style.top = `${above ? box.top - 20 : box.bottom + 4}px`;
      arrow.style.transform = above ? '' : 'rotate(180deg)';
    };
    const observer = new ResizeObserver(place);
    observer.observe(document.querySelector('.stage') ?? document.body);
    observer.observe(arrow.parentElement!);
    const frame = requestAnimationFrame(place);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [index]);
  return <span ref={ref} class="tour-pointer" hidden aria-hidden="true" />;
}
export function begin(lesson = resume()) {
  const st = getState();
  if (st.session?.project.id !== DEMO_ID) return;
  setState({
    lesson,
    view: 'plan',
    tool: 'select',
    panel: 'details',
    sheetOpen: false,
    selected: null,
    infoId: null,
    sunStudy: null,
    dialog: null,
    ...(!st.shell.numbers ? { shell: { ...st.shell, numbers: true } } : {}),
    ...(st.aiPreview?.example ? { aiPreview: null } : {}),
  });
  remember('step', String(lesson));
}

export function Tour() {
  const st = useStore();
  const { lesson: i, session: s } = st;
  const [hidden, hide] = useState(() => !!recall('dismissed'));
  const prev = useRef(st.selected);
  const selection = s && st.selected ? locate(s.project, st.selected) : null;
  const name =
    selection?.where === 'planting' && 'speciesId' in selection.item
      ? speciesById.get(String(selection.item.speciesId))?.commonName
      : null;
  useEffect(() => {
    if (name && prev.current !== st.selected) act('plant');
    prev.current = st.selected;
  }, [st.selected, name]);
  if (s?.project.id !== DEMO_ID) return null;
  if (i === undefined)
    return hidden || st.sunStudy || st.aiPreview || st.view !== 'plan' ? null : (
      <div class="lesson offer">
        <button class="link" onClick={() => begin()}>
          {resume() ? 'Resume tour' : 'Take the 2-minute tour'}
        </button>
        <button
          class="ghost"
          aria-label="Dismiss tour"
          onClick={() => {
            hide(true);
            remember('dismissed', '1');
          }}
        >
          ×
        </button>
      </div>
    );
  const step = steps[i];
  if (!step) return null;
  const prompts = {
    plant: 'Tap a gold number to identify a plant.',
    july: 'Choose July to see what blooms.',
    checks: `Open “${st.beginner ? 'Tips' : isDesktop() ? 'Things to check' : 'To check'}” for planting problems.`,
    '3d': 'Switch to 3D to compare heights.',
    apply: st.aiPreview?.example
      ? 'Review the bench before applying.'
      : 'This example stays on your device.',
    care: 'Open Year one for monthly jobs.',
  };
  return (
    <section class="lesson" data-testid="tour" aria-label="Demo tour">
      <Guide index={i} />{' '}
      <div class="progress-row">
        <b>
          {i + 1} of {steps.length}
        </b>
        <span aria-hidden="true">
          {steps.map((k, n) => (
            <i key={k} class={n <= i ? 'done' : ''} />
          ))}
        </span>
        <button class="link" disabled={!i} onClick={() => begin(i - 1)}>
          Back
        </button>
        <button
          class="link"
          onClick={() => {
            skip(i);
            hide(true);
            setState({ lesson: undefined, ...(st.aiPreview?.example ? { aiPreview: null } : {}) });
          }}
        >
          Skip
        </button>
      </div>
      <div class="lesson-task">
        <span aria-live="polite">{prompts[step]}</span>
        {step === 'apply' && !st.aiPreview && (
          <button class="primary" onClick={example}>
            Ask AI for a bench
          </button>
        )}
        {step === 'care' && (
          <button
            class="primary"
            onClick={() => {
              act('care');
              setState({ dialog: 'care' });
            }}
          >
            Year one
          </button>
        )}
      </div>
    </section>
  );
}

export function Finish() {
  const st = useStore();
  useEffect(() => {
    if (st.lesson === steps.length) {
      remember('dismissed', '1');
      remember('step', '');
      return () => {
        if (getState().lesson === steps.length) setState({ lesson: undefined });
      };
    }
  }, [st.lesson]);
  if (st.session?.project.id !== DEMO_ID || st.lesson !== steps.length) return null;
  return (
    <div class="lesson finish no-print">
      <strong role="status">Tour done.</strong>
      <button
        class="primary"
        onClick={() => setState({ lesson: undefined, dialog: null, screen: 'firstrun' })}
      >
        Start my own garden
      </button>
      <button onClick={() => setState({ lesson: undefined })}>Keep exploring</button>
      <button
        class="link"
        onClick={() => {
          if (
            getState().session?.project.id === DEMO_ID &&
            confirm('Replace all changes to the demo yard?')
          ) {
            openProject(buildDemo(ctx));
            scheduleSave();
          }
        }}
      >
        Reset demo
      </button>
    </div>
  );
}
