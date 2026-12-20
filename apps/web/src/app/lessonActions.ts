import { DEMO_ID } from '../core/demo';
import { advance, remember, type Step } from '../core/lesson';
import { getState, setState } from './store';
export function act(action: Step) {
  const { session, lesson } = getState();
  if (session?.project.id !== DEMO_ID || lesson === undefined) return;
  const next = advance(lesson, action);
  if (next === lesson) return;
  remember('step', String(next));
  setState({
    lesson: next,
    ...(action === '3d' ? { selected: null } : {}),
    ...(action === 'apply' ? { sheetOpen: false } : {}),
  });
}
