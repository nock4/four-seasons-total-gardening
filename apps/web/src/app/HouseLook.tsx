import { useStore } from './store';
import { useEffect, useRef, useState } from 'preact/hooks';
import { houseLook, type House, type Vec2 } from '@fstg/schemas';
import { autoWindows, pointOnSurface, bbox, contains, shapeOf } from '@fstg/engine';
import { updateSelectedSite } from './actions';
import './house.css';
function Preview({ house }: { house: House }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const current = useRef(house);
  current.current = house;
  const view = useRef<ReturnType<typeof import('./HousePreview').preview>>();
  const [failed, fail] = useState(false);
  useEffect(() => {
    let active = true;
    import('./HousePreview')
      .then(({ preview }) => {
        if (active && ref.current) {
          view.current = preview(ref.current);
          view.current.draw(current.current);
        }
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
      view.current?.dispose();
    };
  }, []);
  useEffect(() => view.current?.draw(house), [house]);
  return failed ? <p>3D preview unavailable.</p> : <canvas ref={ref} aria-label="House preview" />;
}
export function HouseLook({ house: h }: { house: House }) {
  const [open, toggle] = useState(false);
  const look = houseLook(h);
  const units = useStore().units;
  const unit = units === 'ft' ? 0.3048 : 1;
  const patch = (change: Partial<House>) => updateSelectedSite(change, 'Change house appearance');
  const garage = h.garage;
  const chimney = h.chimneys?.[0];
  const [x, y, r, b] = bbox(h.footprint);
  const select = <T extends string>(
    label: string,
    value: string,
    list: readonly T[],
    change: (v: T) => void,
  ) => (
    <label>
      {label}
      <select value={value} onChange={(e) => change(e.currentTarget.value as T)}>
        {list.map((v) => (
          <option value={v}>{v[0]!.toUpperCase() + v.slice(1).replace('-', ' ')}</option>
        ))}
      </select>
    </label>
  );
  const paint = (label: string, value: string, change: (v: string) => void) => (
    <label>
      {label}
      <input
        type="color"
        style={{ backgroundColor: value, padding: 2 }}
        value={value}
        onChange={(e) => change(e.currentTarget.value)}
      />
    </label>
  );
  return (
    <details class="house-look" onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>How it looks</summary>
      {open && (
        <>
          <Preview house={h} />
          {select(
            'Roof shape',
            look.style,
            ['hip', 'gable', 'flat', 'low-slope', 'shed'] as const,
            (style) => patch({ roof: { ...h.roof, style } }),
          )}
          <label>
            Overhang ({units})
            <input
              type="number"
              step="any"
              min="0"
              max={2 / unit}
              value={Number((look.overhang / unit).toFixed(2))}
              onChange={(e) => {
                const n = e.currentTarget.valueAsNumber * unit;
                if (n >= 0 && n <= 2) patch({ roof: { ...h.roof, overhang: n } });
              }}
            />
          </label>
          {paint('Roof color', look.roof, (colour) => patch({ roof: { ...h.roof, colour } }))}{' '}
          <label>
            Chimney
            <input
              type="checkbox"
              checked={!!chimney}
              onChange={() =>
                patch({ chimneys: chimney ? [] : [{ at: pointOnSurface(shapeOf(h.footprint)) }] })
              }
            />
          </label>
          {chimney && (
            <>
              <span>Drag the dot to move the chimney.</span>
              <svg
                aria-label="Drag chimney"
                viewBox={`${x - 1} ${y - 1} ${r - x + 2} ${b - y + 2}`}
                onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
                onPointerUp={(e) => {
                  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
                    e.currentTarget.getScreenCTM()!.inverse(),
                  );
                  const at: Vec2 = [p.x, p.y];
                  if (contains(shapeOf(h.footprint), at))
                    patch({ chimneys: [{ ...chimney, at }, ...h.chimneys!.slice(1)] });
                }}
              >
                <polygon
                  points={h.footprint.join(' ')}
                  stroke="#72674f"
                  stroke-width=".12"
                  fill="#ded5bf"
                />
                {h.doors.map((d) => (
                  <rect
                    x={d.at[0] - 0.45}
                    y={d.at[1] - 0.2}
                    width={0.9}
                    height={0.4}
                    fill="#304434"
                  />
                ))}
                <circle cx={chimney.at[0]} cy={chimney.at[1]} r={(r - x) * 0.05} fill="#854635" />
              </svg>
            </>
          )}{' '}
          {select(
            'Stories',
            String(h.storeys ?? Math.min(3, Math.max(1, Math.round(look.eave / 2.9)))),
            ['1', '2', '3'],
            (n) => patch({ storeys: Number(n), eaveHeight: undefined }),
          )}
          {select(
            'Walls',
            look.material,
            ['siding', 'painted-brick', 'brick', 'stucco', 'stone', 'wood'] as const,
            (material) => patch({ walls: { material } }),
          )}
          {paint('Wall color', look.wall, (colour) => patch({ walls: { ...h.walls, colour } }))}
          {paint('Trim', look.trim, (trimColour) => patch({ trimColour }))}
          {select(
            'Windows',
            h.windows[0]?.kind ?? 'standard',
            ['standard', 'picture', 'bay', 'clerestory'] as const,
            (kind) =>
              patch({
                windows: (h.windows.length ? h.windows : autoWindows(h)).map((w) => ({
                  ...('frameColour' in w ? { frameColour: w.frameColour } : {}),
                  id: w.id,
                  at: w.at,
                  kind,
                  ...(w.sill && w.sill > 2.6 ? { sill: w.sill } : {}),
                })),
              }),
          )}
          {select(
            'Garage',
            garage?.end ?? (garage ? 'right' : 'none'),
            ['none', 'left', 'right'] as const,
            (end) => patch({ garage: end === 'none' ? undefined : { ...garage, end } }),
          )}
          {garage && (
            <>
              {select('Parking', garage.kind ?? 'garage', ['garage', 'carport'] as const, (kind) =>
                patch({ garage: { ...garage, kind } }),
              )}
              {garage.kind !== 'carport' && (
                <>
                  {select('Garage doors', String(garage.doors ?? 1), ['1', '2', '3'], (n) =>
                    patch({ garage: { ...garage, doors: Number(n) } }),
                  )}
                  {paint('Door color', garage.doorColour ?? look.trim, (doorColour) =>
                    patch({ garage: { ...garage, doorColour } }),
                  )}
                </>
              )}
            </>
          )}
        </>
      )}
    </details>
  );
}
