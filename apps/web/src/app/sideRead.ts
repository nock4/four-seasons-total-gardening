import { months } from '@fstg/engine';
import type { Project } from '@fstg/schemas';
import { profile, type Span } from '../core/profile';
import { ctx, getState, speciesById } from './store';

// Recompute after edits. Only distances along the line and pack names leave the view.
export function sideView(p: Project) {
  const { session, profileCut } = getState();
  if (!profileCut || session?.project !== p) return;
  const view = profile(p, ctx, speciesById, profileCut);
  if (!view) return;
  const range = ({ left, right }: Span) => `${left.toFixed(2)}–${right.toFixed(2)}`;
  const rows = view.items.map(
    (i) =>
      `${range(i)} ${i.species && !i.species.id.startsWith('user:') ? i.species.commonName : i.kind}: ${i.height ?? 'unknown'} (${i.state})`,
  );
  return `Side view in ${months[view.month - 1]}, metres from A, ±${view.band} m. Mature heights or recorded sizes; patches are areas. ${rows.join('; ')}. Open above 0.5 m: ${view.gaps.map(range).join(', ') || 'none'}.`;
}
