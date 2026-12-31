import { describe, expect, it } from 'vitest';
import { contains, shapeOf } from '@fstg/engine';
import { species } from '@fstg/region-us-mi-se';
import type { Project, Vec2 } from '@fstg/schemas';
import demo from '../src/demo-yard.json';
import { rectPoly } from '../src/core/projectFile';
import { sample } from './houses';

describe('ranch approach', () => {
  const start = (p: Project) =>
    spawnPoint(
      p,
      (q) => contains(shapeOf(p.site.lot), q) && !contains(shapeOf(p.site.house!.footprint), q),
    );
  it('keeps the lawn approach without a path', () => {
    const p = sample('ranch');
    p.planting.lawn = [{ id: 'grass', polygon: rectPoly(0, 18, 30, 18) }];
    expect(start(p)).toEqual({ at: [15, 34.5], yaw: 0, pitch: -0.065 });
  });
  it('faces down the street end of a reversed gravel line between planted beds', () => {
    const p = sample('ranch');
    p.planting.paths = [
      {
        id: 'entry',
        kind: 'gravel',
        width: 0.9,
        line: [
          [15, 18],
          [14, 29],
          [15, 35],
        ],
      },
    ];
    p.planting.beds = [
      { id: 'left', polygon: rectPoly(0, 18, 13.5, 18) },
      { id: 'right', polygon: rectPoly(15.45, 18, 14, 18) },
    ];
    p.planting.plants = [{ id: 'edge', at: [15.5, 35], speciesId: 'prairie-dropseed' }];
    const s = start(p);
    expect(s.at).toEqual([15, 35]);
    expect(s.yaw).toBeCloseTo(Math.atan2(1, 6));
  });
  it('steps off the drive past a trunk onto the stone run', () => {
    const p = sample('ranch');
    p.site.hardscape = [{ id: 'drive', kind: 'drive', polygon: rectPoly(19, 18, 5, 18) }];
    p.site.existingTrees = [{ id: 'tree', at: [19, 32], crownDiameter: 5 }];
    p.planting.paths = [
      {
        id: 'steps',
        kind: 'stones',
        width: 0.6,
        step: 0.6,
        line: [
          [20, 34],
          [15, 24],
          [15, 18],
        ],
      },
    ];
    const s = start(p);
    expect(s.at[0]).toBeLessThan(18.8);
    expect(s.at[1]).toBeCloseTo(2 * s.at[0] - 6);
    expect(s.yaw).toBeCloseTo(Math.atan2(1, 2));
  });
  it('starts at the outer bend of a loop, looking back along the returning leg', () => {
    const p = sample('ranch');
    p.planting.paths = [
      {
        id: 'loop',
        kind: 'gravel',
        width: 0.9,
        line: [
          [15, 19],
          [11, 28],
          [15, 33],
          [15, 19],
        ],
      },
    ];
    const s = start(p);
    expect(s.at).toEqual([15, 33]);
    expect(s.yaw).toBeCloseTo(0);
  });
});
import { distToOutline, spawnPoint } from '../src/view3d/engine';

const project = demo as unknown as Project;
const spread = new Map(species.map((s) => [s.id, s.size.spread]));
const spreadOf = (id: string) => spread.get(id) ?? 0.6;
const lot = shapeOf(project.site.lot);
const house = shapeOf(project.site.house!.footprint);
const free = (q: Vec2) => contains(lot, q) && !contains(house, q);

function planted(p: Project): Vec2[][] {
  const pl = p.planting;
  return [
    ...pl.beds.map((b) => b.polygon),
    ...pl.drifts.map((d) => d.polygon),
    ...pl.matrix.map((m) => m.polygon),
  ];
}

describe('walk spawn', () => {
  it('stands on open ground at the edge of the main bed, facing it', () => {
    const project = structuredClone(demo) as unknown as Project;
    delete project.site.house;
    const s = spawnPoint(project, free, spreadOf);
    for (const poly of planted(project)) expect(contains(shapeOf(poly), s.at)).toBe(false);
    const bed = project.planting.beds[0]!.polygon;
    const edge = distToOutline(s.at, bed);
    expect(edge).toBeGreaterThanOrEqual(2);
    expect(edge).toBeLessThanOrEqual(4);
    // facing the bed: the bed's middle is in front (within 30 degrees of the view)
    const xs = bed.map((q) => q[0]);
    const ys = bed.map((q) => q[1]);
    const mid: Vec2 = [
      (Math.min(...xs) + Math.max(...xs)) / 2,
      (Math.min(...ys) + Math.max(...ys)) / 2,
    ];
    const fwd: Vec2 = [-Math.sin(s.yaw), -Math.cos(s.yaw)];
    const to = [mid[0] - s.at[0], mid[1] - s.at[1]];
    const cos = (fwd[0] * to[0]! + fwd[1] * to[1]!) / Math.hypot(to[0]!, to[1]!);
    expect(cos).toBeGreaterThan(Math.cos(Math.PI / 6));
  });

  it('approaches the door from the street without standing in a bed', () => {
    const s = spawnPoint(project, free, spreadOf);
    const [x, z] = project.site.house!.doors[0]!.at;
    expect(s.at[1]).toBeGreaterThan(z + 4);
    expect(s.yaw).toBeCloseTo(Math.atan2(s.at[0] - x, s.at[1] - z));
    for (const poly of planted(project)) expect(contains(shapeOf(poly), s.at)).toBe(false);
  });
  it('keeps clear of plant crowns, shrubs and objects', () => {
    // put single plants and a bench right where the first choice would be
    const first = spawnPoint(project, free, spreadOf).at;
    const crowded: Project = structuredClone(project);
    crowded.planting.plants = [
      { id: 'p-a', speciesId: 'prairie-dropseed', at: first },
      { id: 'p-b', speciesId: 'prairie-dropseed', at: [first[0] + 0.5, first[1]] },
    ];
    const s = spawnPoint(crowded, free, spreadOf);
    for (const pl of crowded.planting.plants)
      expect(Math.hypot(s.at[0] - pl.at[0], s.at[1] - pl.at[1])).toBeGreaterThanOrEqual(
        spreadOf(pl.speciesId) / 2 + 0.6 - 1e-9,
      );
    for (const w of crowded.planting.woody)
      expect(Math.hypot(s.at[0] - w.at[0], s.at[1] - w.at[1])).toBeGreaterThanOrEqual(
        (w.crownDiameter ?? spreadOf(w.speciesId)) / 2 + 0.6 - 1e-9,
      );
    for (const poly of planted(crowded)) expect(contains(shapeOf(poly), s.at)).toBe(false);
  });

  it('distToOutline measures to the nearest edge', () => {
    const sq: Vec2[] = [
      [0, 0],
      [4, 0],
      [4, 4],
      [0, 4],
    ];
    expect(distToOutline([2, 2], sq)).toBeCloseTo(2);
    expect(distToOutline([6, 2], sq)).toBeCloseTo(2);
    expect(distToOutline([5, 5], sq)).toBeCloseTo(Math.SQRT2);
  });
});
