import { useState, useEffect } from 'preact/hooks';
import { showTip, remember } from '../core/lesson';
const tips = {
  showcase: 'Compare the grasses in July and October.',
  winter: 'In January, dark shapes mark plants likely to keep stems, seedheads or leaves.',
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
