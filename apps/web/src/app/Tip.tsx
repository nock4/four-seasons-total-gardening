import { useState, useEffect } from 'preact/hooks';
import { showTip, remember } from '../core/lesson';
const tips = {
  showcase:
    'Showcase: Compare July with October. The same grass ties the beds together as the flowers change.',
  winter:
    'This shows your garden in January. Dark shapes are plants likely to keep stems, seedheads or leaves through winter.',
  phases: 'Set a yearly budget to split the planting over time.',
  neighbour: 'Pick your city to see which local rules to check.',
  prep: 'Choose what covers the bed now to compare ways to clear it.',
  log: 'Pick a plant and record what you saw today.',
};
export function Tip({ feature }: { feature: keyof typeof tips }) {
  const [open, setOpen] = useState(() => showTip(feature));
  useEffect(() => {
    if (open) remember(feature, '1');
  }, [open, feature]);
  return open ? (
    <div class="first-tip no-print">
      {tips[feature]}
      <button class="ghost" aria-label="Dismiss tip" onClick={() => setOpen(false)}>
        ×
      </button>
    </div>
  ) : null;
}
