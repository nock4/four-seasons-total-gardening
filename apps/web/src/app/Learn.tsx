import { useRef, useLayoutEffect } from 'preact/hooks';
import { lessons, resume } from '../core/lesson';
import { openDemo, openShowcase } from './files';
import { setState, getState } from './store';
import { begin } from './Tour';
import './learn.css';

export async function lessonDemo(id?: keyof typeof lessons) {
  if (getState().aiPreview && !confirm('Leave this preview and open the demo yard?')) return;
  if (id === 'showcase') return openShowcase();
  await openDemo();
  setState({ view: 'plan', sheetOpen: false, sunStudy: null });
  if (!id) return begin();
  switch (id) {
    case 'plant':
      return begin(0);
    case 'winter':
      return setState({ winterBed: 0 });
    case 'checks':
      return setState({ panel: 'checks', sheetOpen: true });
    case '3d':
      return setState({ view: '3d' });
    case 'ai':
      return setState({ panel: 'ai', sheetOpen: true });
    default:
      return setState({ dialog: id });
  }
}

const art = {
  showcase:
    'M8 47Q14 36 28 47Q34 26 50 47M19 44L11 24M22 44L26 12M28 45L42 19M38 43L52 29M22 15L26 21L31 16M36 21L39 26L46 25',
  plant: 'M12 9H52V48H12Z M17 32Q30 12 47 30V42H17Z M27 28v10m-3 0h6',
  winter: 'M31 49V11m-13 8 13 12 14-15M24 45l-7-10m22 9 9-13M11 50H53',
  checks: 'M14 8H50V48H14Z M20 19l4 4 6-8m-10 18 4 4 6-8M35 20h9m-9 14h9',
  '3d': 'M7 21 31 9 55 21 31 33Z M7 21V36L31 49 55 36V21M31 33V49',
  ai: 'M9 10H53V38H32L20 48V38H9ZM17 19H45M17 27H35',
  care: 'M10 13H52V47H10ZM10 23H52M21 8V17M41 8V17M19 31H24M31 31H36M19 39H24',
  neighbour: 'M5 46V24L19 11 33 24V46ZM33 24L45 13 58 24V46H33M15 46V33H23V46',
  prep: 'M41 7L23 35M34 7L45 14 48 8M15 28L32 38Q31 49 11 49Q7 37 15 28Z',
  phases: 'M7 47V36H22V25H37V14H53V47ZM22 36V47M37 25V47',
  log: 'M11 9H42V48H11ZM7 17H15M7 29H15M7 40H15M23 39L27 29 50 6 56 12 33 35Z',
};
export function Learn() {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} class="learn" aria-label="Learn" onClose={() => setState({ dialog: null })}>
      <header>
        <button class="link" onClick={() => setState({ dialog: 'help' })}>
          How it works
        </button>
        <button onClick={() => ref.current?.close()}>Close</button>
      </header>
      <button class="primary" onClick={() => void lessonDemo()}>
        {resume() ? 'Resume tour' : 'Take the 2-minute tour'}
      </button>
      <div class="learn-grid">
        {(Object.keys(lessons) as (keyof typeof lessons)[]).map((id) => {
          const [title, copy] = lessons[id];
          return (
            <article key={id} class={id === 'showcase' ? 'prairie-lesson' : ''}>
              <svg viewBox="0 0 64 56" aria-hidden="true" width="56" height="49">
                <circle cx="32" cy="28" r="26" />
                <path
                  d={art[id]}
                  transform="translate(32 28) scale(.7) translate(-32 -28)"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linejoin="round"
                />
              </svg>
              <h2>{title}</h2>
              <p id={`lesson-${id}`}>{copy}</p>
              <button
                class="link"
                aria-describedby={`lesson-${id}`}
                aria-label={`Show me: ${title}`}
                onClick={() => void lessonDemo(id)}
              >
                Show me <span aria-hidden="true">›</span>
              </button>
            </article>
          );
        })}
      </div>
    </dialog>
  );
}
