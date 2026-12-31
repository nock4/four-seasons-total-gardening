import type { House } from '@fstg/schemas';
import { rectPoly, newProject } from '../src/core/projectFile';
export function sample(name: string) {
  const p = newProject({ name, id: name, width: 30, depth: 36 });
  if (name === 'mcm-arched' || name === 'mcm-peak') {
    const white = '#fffdf8',
      black = '#171616';
    p.site.house = {
      footprint: rectPoly(8, 10, 15, 8),
      eaveHeight: 2.55,
      roof: {
        style: 'arched',
        rise: 0.5,
        crown: 0.4,
        overhangs: { left: 1.4, right: 0.3, front: 0.8 },
        colour: '#302e2c',
        fasciaDepth: 0.25,
        rafterSpacing: 0.85,
      },
      walls: { material: 'painted-brick', colour: white },
      trimColour: white,
      gardenWalls: [
        {
          polygon: rectPoly(5.5, 17.75, 2.5, 0.25),
          height: 1.275,
          material: 'painted-brick',
          colour: white,
        },
      ],
      chimneys: [
        {
          at: [11.7, 16.5],
          width: 1.4,
          height: 1.55,
          colour: white,
          bandColour: black,
          bandPosition: 'top',
          pots: 2,
          potColour: '#b85732',
        },
      ],
      doors: [{ id: 'front-door', at: [14, 18], colour: black, width: 1 }],
      step: 'stoop',
      windows: [
        {
          id: 'fixed',
          at: [13, 18],
          width: 0.8,
          sill: 0.23,
          height: 1.91,
          kind: 'picture',
          panes: 'single',
          frameColour: black,
        },
        {
          id: 'high-left',
          at: [13, 18],
          width: 0.8,
          sill: 2.27,
          kind: 'clerestory',
          followRoof: true,
          panes: 'single',
          frameColour: black,
        },
        {
          id: 'high-right',
          at: [14, 18],
          width: 1,
          sill: 2.27,
          kind: 'clerestory',
          followRoof: true,
          panes: 'single',
          frameColour: black,
        },
        {
          id: 'slider',
          at: [16.9, 18],
          width: 2.65,
          height: 1.32,
          sill: 0.82,
          kind: 'picture',
          panes: 'slider',
          frameColour: white,
        },
      ],
      garage: { kind: 'garage', end: 'right', width: 3.4, doors: 1, doorColour: white, panels: 5 },
    };
    if (name === 'mcm-peak') {
      const h = p.site.house;
      h.roof!.style = 'peaked';
      h.chimneys![0]!.width = 1.8;
      h.doors[0] = {
        id: 'front-door',
        at: [14, 18],
        colour: '#ad5b2a',
        width: 1,
        sidelight: true,
        fixtures: [
          { kind: 'number-plate', orientation: 'vertical', offset: -1.18, colour: black },
          { kind: 'lantern', offset: 0.87, colour: black },
          { kind: 'mailbox', offset: 0.87, colour: black },
          { kind: 'sconce', offset: 4.25, colour: black },
        ],
      };
      h.windows = [
        {
          id: 'fixed',
          at: [12.15, 18],
          width: 0.78,
          sill: 0.25,
          height: 1.8,
          kind: 'picture',
          panes: 'single',
          frameColour: white,
        },
        {
          id: 'high-left',
          at: [12.15, 18],
          width: 0.78,
          sill: 2.23,
          kind: 'clerestory',
          followRoof: true,
          panes: 'single',
        },
        {
          id: 'high-right',
          at: [13.78, 18],
          width: 1.44,
          sill: 2.23,
          kind: 'clerestory',
          followRoof: true,
          panes: 'single',
        },
        {
          id: 'right',
          at: [16.9, 18],
          width: 1.15,
          height: 0.95,
          sill: 1.1,
          kind: 'standard',
          panes: 'single',
          frameColour: white,
        },
      ];
      h.garage = { ...h.garage, panels: 4, verticalPaneling: true };
    }
    return p;
  }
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
