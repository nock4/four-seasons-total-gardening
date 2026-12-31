import { useStore } from './store';
import { useEffect, useRef, useState } from 'preact/hooks';
import { houseLook, type House, type Vec2 } from '@fstg/schemas';
import { facade, autoWindows, pointOnSurface, bbox, contains, shapeOf } from '@fstg/engine';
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
          <option value={v}>
            {v === 'peaked' ? 'Peak' : v[0]!.toUpperCase() + v.slice(1).replace('-', ' ')}
          </option>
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
  const roof = (change: House['roof']) => patch({ roof: { ...h.roof, ...change } });
  const stack = (change: Partial<NonNullable<House['chimneys']>[number]>) => {
    if (chimney) patch({ chimneys: [{ ...chimney, ...change }, ...h.chimneys!.slice(1)] });
  };
  const measure = (
    label: string,
    value: number,
    min: number,
    max: number,
    set: (n: number) => void,
    suffix: string = units,
  ) => {
    const scale = suffix === units ? unit : 1;
    const display = Number((value / scale).toFixed(2));
    return (
      <label>
        {label}
        {suffix && ` (${suffix})`}
        <input
          type="number"
          min={min / scale}
          max={max / scale}
          step={suffix === '' ? 1 : 'any'}
          value={display}
          onChange={(e) => {
            const n = e.currentTarget.valueAsNumber * scale;
            if (n >= min && n <= max && (suffix !== '' || Number.isInteger(n))) set(n);
            else e.currentTarget.value = String(display);
          }}
        />
      </label>
    );
  };
  const check = (label: string, on: boolean, set: (v: boolean) => void) => (
    <label>
      {label}
      <input type="checkbox" checked={on} onChange={() => set(!on)} />
    </label>
  );
  const garden = h.gardenWalls ?? [];
  const face = facade(h);
  const corner = (dx: number, dz: number): Vec2 => [
    face.right[0] * (face.l + dx) + face.normal[0] * (face.front + dz),
    face.right[1] * (face.l + dx) + face.normal[1] * (face.front + dz),
  ];
  return (
    <details class="house-look" onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>How it looks</summary>
      {open && (
        <>
          <Preview house={h} />
          {select(
            'Roof shape',
            look.style,
            ['hip', 'gable', 'flat', 'low-slope', 'shed', 'peaked', 'arched'] as const,
            (style) => patch({ roof: { ...h.roof, style } }),
          )}
          {(look.style === 'arched' || look.style === 'peaked') && (
            <>
              {measure('Rise', h.roof?.rise ?? 0.5, 0.01, 2, (rise) => roof({ rise }))}
              {measure(
                'Peak from left',
                (h.roof?.crown ?? 0.5) * 100,
                0,
                100,
                (n) => roof({ crown: n / 100 }),
                '%',
              )}
            </>
          )}
          {measure('Overhang', look.overhang, 0, 2, (overhang) => roof({ overhang }))}
          <details>
            <summary>Eaves and fascia</summary>
            {(['left', 'front', 'right', 'back'] as const).map((side) =>
              measure(
                side[0]!.toUpperCase() + side.slice(1),
                h.roof?.overhangs?.[side] ?? look.overhang,
                0,
                2,
                (n) => roof({ overhangs: { ...h.roof?.overhangs, [side]: n } }),
              ),
            )}
            {h.roof?.overhangs && (
              <button type="button" onClick={() => roof({ overhangs: undefined })}>
                Use one overhang
              </button>
            )}
            {measure(
              'Fascia depth',
              h.roof?.fasciaDepth ?? (look.style === 'low-slope' ? 0.275 : 0.17),
              0.03,
              0.8,
              (fasciaDepth) => roof({ fasciaDepth }),
            )}
            {check('Exposed rafters', !!h.roof?.rafterSpacing, (on) =>
              roof({ rafterSpacing: on ? 0.8 : undefined }),
            )}
            {h.roof?.rafterSpacing &&
              measure('Rafter spacing', h.roof.rafterSpacing, 0.25, 3, (rafterSpacing) =>
                roof({ rafterSpacing }),
              )}
          </details>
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
              {measure('Chimney width', chimney.width ?? 0.8, 0.1, 3, (width) => stack({ width }))}
              {paint('Chimney color', chimney.colour ?? look.wall, (colour) => stack({ colour }))}
              {select(
                'Chimney band',
                chimney.bandColour ? (chimney.bandPosition ?? 'top') : 'none',
                ['none', 'base', 'top'] as const,
                (v) =>
                  stack({
                    bandColour: v === 'none' ? undefined : (chimney.bandColour ?? '#191816'),
                    bandPosition: v === 'none' ? undefined : v,
                  }),
              )}
              {chimney.bandColour &&
                paint('Band color', chimney.bandColour, (bandColour) => stack({ bandColour }))}
              {measure('Chimney pots', chimney.pots ?? 0, 0, 6, (pots) => stack({ pots }), '')}
              {!!chimney.pots &&
                paint('Pot color', chimney.potColour ?? '#af5032', (potColour) =>
                  stack({ potColour }),
                )}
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
          {h.doors.map((door, index) => {
            const fixtures = door.fixtures ?? [];
            const set = (next: typeof fixtures) =>
              patch({ doors: h.doors.map((d, i) => (i === index ? { ...d, fixtures: next } : d)) });
            return (
              <details key={door.id}>
                <summary>
                  {h.doors.length > 1 ? `Door ${index + 1} fixtures` : 'Entry fixtures'}
                </summary>
                {fixtures.map((f, i) => {
                  const change = (delta: Partial<typeof f>) =>
                    set(fixtures.map((v, j) => (j === i ? { ...v, ...delta } : v)));
                  return (
                    <fieldset key={i}>
                      <legend>Fixture {i + 1}</legend>
                      {select(
                        'Type',
                        f.kind,
                        ['number-plate', 'mailbox', 'lantern', 'sconce'] as const,
                        (kind) => change({ kind }),
                      )}
                      {f.kind === 'number-plate' &&
                        select(
                          'Layout',
                          f.orientation ?? 'vertical',
                          ['vertical', 'horizontal'] as const,
                          (orientation) => change({ orientation }),
                        )}
                      {select(
                        'Facing the door',
                        f.offset < 0 ? 'left' : 'right',
                        ['left', 'right'] as const,
                        (side) =>
                          change({ offset: (side === 'left' ? -1 : 1) * Math.abs(f.offset) }),
                      )}
                      {measure('From door center', Math.abs(f.offset), 0, 30, (n) =>
                        change({ offset: f.offset < 0 ? -n : n }),
                      )}
                      {paint('Color', f.colour ?? '#191919', (colour) => change({ colour }))}
                      <button type="button" onClick={() => set(fixtures.filter((_, j) => i !== j))}>
                        Remove fixture
                      </button>
                    </fieldset>
                  );
                })}
                {fixtures.length < 8 && (
                  <button
                    type="button"
                    onClick={() =>
                      set([
                        ...fixtures,
                        {
                          kind: 'lantern',
                          offset: (door.width ?? 0.9) / 2 + 0.4 + fixtures.length * 0.5,
                        },
                      ])
                    }
                  >
                    Add fixture
                  </button>
                )}
              </details>
            );
          })}
          <details>
            <summary>Windows</summary>
            {(h.windows.length ? h.windows : (autoWindows(h) as House['windows'])).map((w, i) => {
              const change = (delta: Partial<typeof w>) =>
                patch({
                  windows: (h.windows.length ? h.windows : autoWindows(h)).map((v, j) =>
                    i === j ? { ...v, ...delta } : v,
                  ),
                });
              return (
                <details key={w.id}>
                  <summary>
                    Window {i + 1}: {w.kind ?? 'standard'}
                  </summary>
                  {select(
                    'Style',
                    w.kind ?? 'standard',
                    ['standard', 'picture', 'bay', 'clerestory'] as const,
                    (kind) => change({ kind }),
                  )}
                  {select(
                    'Panes',
                    w.panes ?? 'auto',
                    ['auto', 'single', 'slider', 'stacked', 'grid'] as const,
                    (v) => change({ panes: v === 'auto' ? undefined : v }),
                  )}
                  {w.kind === 'clerestory' &&
                    check('Follow roof', !!w.followRoof, (followRoof) => change({ followRoof }))}
                  {paint('Frame color', w.frameColour ?? look.trim, (frameColour) =>
                    change({ frameColour }),
                  )}
                </details>
              );
            })}
          </details>
          <details>
            <summary>Garden walls</summary>
            {garden.map((wall, i) => {
              const change = (delta: Partial<typeof wall>) =>
                patch({ gardenWalls: garden.map((w, j) => (j === i ? { ...wall, ...delta } : w)) });
              return (
                <div>
                  <strong>Wall {i + 1}</strong>
                  {measure('Height', wall.height, 0.1, 3, (height) => change({ height }))}
                  {select(
                    'Material',
                    wall.material ?? 'siding',
                    ['siding', 'painted-brick', 'brick', 'stucco', 'stone', 'wood'] as const,
                    (material) => change({ material }),
                  )}
                  {paint('Color', houseLook({ ...h, walls: wall }).wall, (colour) =>
                    change({ colour }),
                  )}
                  <span>Tap the map to move the wall.</span>
                  <svg
                    aria-label="Move garden wall"
                    viewBox={`${Math.min(x, ...wall.polygon.map((p) => p[0])) - 3} ${Math.min(y, ...wall.polygon.map((p) => p[1])) - 3} ${Math.max(r, ...wall.polygon.map((p) => p[0])) - Math.min(x, ...wall.polygon.map((p) => p[0])) + 6} ${Math.max(b, ...wall.polygon.map((p) => p[1])) - Math.min(y, ...wall.polygon.map((p) => p[1])) + 6}`}
                    onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
                    onPointerUp={(e) => {
                      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
                        e.currentTarget.getScreenCTM()!.inverse(),
                      );
                      const [l, t, u, v] = bbox(wall.polygon);
                      change({
                        polygon: wall.polygon.map(([x, y]) => [
                          x + p.x - (l + u) / 2,
                          y + p.y - (t + v) / 2,
                        ]),
                      });
                    }}
                  >
                    <polygon points={h.footprint.join(' ')} fill="#ded5bf" />
                    <polygon
                      points={wall.polygon.join(' ')}
                      fill="#854635"
                      stroke="#854635"
                      stroke-width=".2"
                    />
                  </svg>
                  <button
                    type="button"
                    onClick={() => patch({ gardenWalls: garden.filter((_, j) => i !== j) })}
                  >
                    Remove wall
                  </button>
                </div>
              );
            })}
            {garden.length < 16 && (
              <button
                type="button"
                onClick={() =>
                  patch({
                    gardenWalls: [
                      ...garden,
                      {
                        polygon: [
                          corner(-2.5, -0.25),
                          corner(0, -0.25),
                          corner(0, 0),
                          corner(-2.5, 0),
                        ],
                        height: 1.2,
                        material: look.material,
                        colour: look.wall,
                      },
                    ],
                  })
                }
              >
                Add garden wall
              </button>
            )}
          </details>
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
                  {measure(
                    'Panels per door',
                    garage.panels ?? 5,
                    1,
                    12,
                    (panels) => patch({ garage: { ...garage, panels } }),
                    '',
                  )}
                  {check(
                    'Vertical panels above doors',
                    !!garage.verticalPaneling,
                    (verticalPaneling) => patch({ garage: { ...garage, verticalPaneling } }),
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
