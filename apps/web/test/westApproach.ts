import { rectPoly } from '../src/core/projectFile';
import { sample } from './houses';

export function westApproach(loop: boolean) {
  const p = sample('ranch');
  p.site.lot = rectPoly(0, 0, 34, 23);
  p.site.roadEdge = [
    [0, 0],
    [0, 23],
  ];
  p.site.house = {
    footprint: rectPoly(17, 3, 14, 15),
    doors: [{ id: 'front-door', at: [17, 9.2], colour: '#783e30' }],
    windows: [
      { id: 'left', at: [17, 5] },
      { id: 'right', at: [17, 13] },
    ],
    step: 'stoop',
  };
  p.site.hardscape = [
    { id: 'front-walk', kind: 'walk', polygon: rectPoly(15.6, 10, 1.4, 5) },
    { id: 'drive', kind: 'drive', polygon: rectPoly(0, 15, 23, 5.5) },
  ];
  p.planting.beds = [{ id: 'border', polygon: rectPoly(0, 0, 15.6, 15) }];
  p.planting.paths = [
    {
      id: 'route',
      kind: 'mulch',
      width: loop ? 0.9 : 0.8,
      line: loop
        ? [
            [15.6, 13],
            [7.8, 7.5],
            [11, 2.8],
            [15.7, 8.8],
          ]
        : [
            [8, 14.8],
            [10, 11],
            [9.1, 7.5],
            [11, 5],
            [15.7, 9.4],
          ],
    },
  ];
  return p;
}
