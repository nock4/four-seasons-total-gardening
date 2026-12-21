import { useState, useEffect } from 'preact/hooks';
import { showTip, remember } from '../core/lesson';
const tips = {
  showcase:
    'Showcase: Compare July with October. The same grass ties the beds together as the flowers change.',
  winter:
    'This shows your garden in January. Dark shapes are plants likely to keep stems, seedheads or leaves through winter.',
  neighbour: 'Pick your city to see which local rules to check.',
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
