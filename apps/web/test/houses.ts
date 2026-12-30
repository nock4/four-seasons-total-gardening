import type { House } from '@fstg/schemas';
import { rectPoly, newProject } from '../src/core/projectFile';
export function sample(name: string) {
  const p = newProject({ name, id: name, width: 30, depth: 36 });
  const ranch = name === 'ranch',
    colonial = name === 'colonial';
  const h: House = {
    footprint: rectPoly(ranch ? 6 : 9, 10, ranch ? 18 : 12, 8),
    doors: [{ id: 'front-door', at: [15, 18], colour: '#783e30', sidelight: ranch }],
    windows: [],
    storeys: colonial ? 2 : 1,
    roof: { style: ranch ? 'low-slope' : colonial ? 'gable' : 'hip', overhang: ranch ? 1 : 0.5 },
    walls: { material: ranch ? 'painted-brick' : colonial ? 'siding' : 'brick' },
    trimColour: '#ffffff',
    step: !ranch && !colonial ? 'porch' : 'stoop',
  };
  if (ranch) {
    h.chimneys = [{ at: [13.6, 17.6], colour: '#fdf8eb', width: 1, height: 1.4 }];
    h.garage = { end: 'right', doors: 1, width: 4.4, doorColour: '#ffffff' };
    h.windows.push({
      id: 'high',
      at: [15, 18],
      sill: 2.2,
      height: 0.34,
      width: 1.7,
      kind: 'clerestory',
      frameColour: '#222222',
    });
  }
  for (const x of ranch ? [8.2, 11.6, 17.4] : colonial ? [10.5, 12.75, 17.25, 19.5] : [11.6, 18.4])
    h.windows.push({
      at: [x, 18],
      id: `front-${x}`,
      kind: colonial ? 'standard' : 'picture',
      width: colonial ? 1 : 2.6,
      frameColour: ranch ? '#151515' : '#fffaf0',
    });
  for (const y of [12, 15.6]) h.windows.push({ id: `side-${y}`, at: [ranch ? 6 : 9, y] });
  if (colonial)
    for (const w of [...h.windows, ...h.doors])
      h.windows.push({ id: `upper-${w.id}`, at: w.at, sill: 3.65 });
  p.site.house = h;
  return p;
}
