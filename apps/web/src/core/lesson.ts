export const steps = ['plant', 'july', 'checks', '3d', 'apply', 'care'] as const;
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
