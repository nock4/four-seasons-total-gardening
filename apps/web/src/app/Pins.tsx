/**
 * Check pins (desktop): each problem in Checks shows as a small pin at the bed or plant it
 * is about. Clicking a pin selects that thing (its details open on the right); the pin's
 * tooltip lists the problems. Pins are view only: they never change the project.
 */
import type { Vec2 } from '@fstg/schemas';
import type { PinCluster } from '../core/pins';
import { setState, useStore } from './store';

export function CheckPins(props: {
  phone: boolean;
  walks: readonly (readonly number[])[];
  pins: readonly PinCluster[];
  view: { tx: number; ty: number; k: number };
  size: { w: number; h: number };
}) {
  const st = useStore();
  const { k, tx, ty } = props.view;
  const pins = props.pins;
  const toPx = (w: Vec2) => [tx + w[0] * k, ty + w[1] * k] as const;
  // Walking paths can push several pins to the same spot even at close zoom.
  const placed: { x: number; y: number; p: PinCluster }[] = [];
  for (const p of pins) {
    const [anchor, y] = toPx(p.at);
    // Keep the whole pin off walks, even when the anchor is inside one.
    const x = [anchor, ...props.walks.flatMap(([l, , r]) => [l! - 18, r! + 18])]
      .sort((a, b) => Math.abs(a - anchor) - Math.abs(b - anchor))
      .find(
        (px) =>
          px >= 8 &&
          px <= props.size.w - 8 &&
          props.walks.every(
            ([l, t, r, b]) => px + 16 < l! || px - 16 > r! || y + 6 < t! || y - 30 > b!,
          ),
      );
    if (x === undefined) continue;
    if (x < 8 || y < 8 || x > props.size.w - 8 || y > props.size.h - 8) continue;
    const near = props.phone && placed.find((q) => Math.hypot(q.x - x, q.y - y) < 40);
    if (near) {
      near.p.itemIds.push(...p.itemIds);
      near.p.messages = [...new Set([...near.p.messages, ...p.messages])];
      if (p.severity === 'error') near.p.severity = 'error';
    } else placed.push({ x, y, p: { ...p, itemIds: [...p.itemIds] } });
  }
  return (
    <div class="check-pins" role="group" aria-label="Problems on the plan">
      {placed.map(({ x, y, p }) => {
        const n = p.messages.length;
        const many = p.itemIds.length > 1;
        const what = many
          ? `${p.itemIds.length} items to check: ${p.messages.join(' ')}`
          : n === 1
            ? p.messages[0]!
            : `${n} things to check: ${p.messages.join(' ')}`;
        return (
          <button
            key={p.itemIds.join(' ')}
            class={`check-pin ${p.severity}${many ? ' cluster' : ''}${st.multi.includes(p.itemId) ? ' on' : ''}`}
            data-testid="check-pin"
            data-item={p.itemId}
            data-items={p.itemIds.join(' ')}
            style={{
              transform: `translate3d(${Math.round(x - 11)}px, ${Math.round(y - 24)}px, 0)`,
            }}
            title={what}
            aria-label={
              many
                ? `Select the items with problems: ${what}`
                : `Select the item with a problem: ${what}`
            }
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() =>
              setState({ multi: [...p.itemIds], panel: 'details', sheetOpen: true, tool: 'select' })
            }
          >
            {many ? p.itemIds.length : n > 1 ? n : '!'}
          </button>
        );
      })}
    </div>
  );
}
