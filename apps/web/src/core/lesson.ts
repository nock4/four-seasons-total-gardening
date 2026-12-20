export const steps = ['plant', 'july', 'checks', '3d', 'apply', 'care'] as const;
export const lessons = {
  plant: ['Plan basics', 'Match a number to the plant growing there.'],
  showcase: [
    'Showcase garden',
    'Follow the path through prairie dropseed. Look for the same flower shapes on both sides, then switch to Winter ink to see what stands.',
  ],
  winter: [
    'Months & Winter ink',
    'Winter ink shows your garden in January. Dark shapes mark plants likely to keep stems, seedheads or leaves.',
  ],
  checks: ['Things to check', 'Find plants that may need more sun or space.'],
  '3d': ['3D', 'See how tall your garden could grow.'],
  ai: ['Ask AI', 'Copy and paste a request, connect your assistant or use your own key.'],
  care: ['Year one kit', 'Check what to do each month after planting.'],
  neighbour: ['Good-neighbour kit', 'Look up local rules and print a garden sign.'],
  prep: ['Get the ground ready', 'Compare ways to clear a bed before planting.'],
  phases: ['Phase it', 'Spread the cost of planting over several years.'],
  log: ['Log what I see', 'Record when a plant blooms in your yard.'],
} as const;
export type Step = (typeof steps)[number];
export function advance(index: number, action: Step) {
  return steps[index] === action ? index + 1 : index;
}
export function remember(key: string, value: string) {
  try {
    localStorage.setItem(`fstg.learn.${key}`, value);
  } catch {
    /* Private browsing */
  }
}
export function recall(key: string) {
  try {
    return localStorage.getItem(`fstg.learn.${key}`);
  } catch {
    return null;
  }
}
export function resume() {
  const n = Number(recall('step'));
  return Number.isInteger(n) && steps[n] ? n : 0;
}
export function skip(index: number) {
  remember('step', String(index));
  remember('dismissed', '1');
}
export const tipsOff = () => recall('tipsOff') === '1';
export const showTip = (feature: string) => !tipsOff() && !recall(feature);
