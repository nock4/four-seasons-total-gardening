import { it, expect, beforeAll } from 'vitest';
import {
  area,
  buffer,
  union,
  intersection,
  roundHalfEven,
  minRotatedRect,
  compute,
  contains,
  shapeOf,
  contextFromPack,
  validate,
} from '@fstg/engine';
import { objects, rules, species, styles, starters } from '@fstg/region-us-mi-se';
import { showcase } from '../src/core/showcase';
import { buildYard, updatePlants } from '@fstg/render3d';
import { InstancedMesh, Matrix4, Mesh, BoxGeometry, PerspectiveCamera, Vector3 } from 'three';
import { seasonRoute } from '../src/view3d/route';
import { previewCommands } from '../src/core/ai';
import { openStarter, plantedStarter } from '../src/core/starters';
const ctx = contextFromPack(species, rules, styles, objects, starters);
// Both distribution checks inspect the same seven-island plan. Build it just once;
// the larger editable planting can exceed five seconds on a shared CI runner.
let garden: ReturnType<typeof showcase>;
beforeAll(() => {
  garden = showcase(ctx);
}, 20_000);
it('keeps perennial instances in the season walk frame through winter', () => {
  const route = seasonRoute(garden, objects);
  for (const [season, t] of [
    ['summer', 0.375],
    ['fall', 0.75],
    ['winter', 1],
  ] as const) {
    const { group } = buildYard(garden, species, objects, {
      season,
      age: 'year3',
      snow: season === 'winter',
      field: { seconds: { value: 0 }, warmth: { value: 0 }, bearing: { value: new Vector3() } },
      createPlant: () => new Mesh(new BoxGeometry(1, 1, 1)),
    });
    group.updateMatrixWorld();
    for (const [fov, aspect] of [
      [62, 1],
      [78, 9 / 16],
    ] as const) {
      const { eye, aim } = route(t);
      const camera = new PerspectiveCamera(fov, aspect, 0.05, 100);
      camera.position.copy(eye);
      camera.lookAt(aim);
      camera.updateMatrixWorld();
      updatePlants(group, camera);
      let visible = 0;
      const m = new Matrix4();
      group.traverseVisible((mesh) => {
        if (!(mesh instanceof InstancedMesh) || !mesh.name.startsWith('plant:')) return;
        mesh.geometry.computeBoundingBox();
        for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, m);
          const p = mesh.geometry
            .boundingBox!.getCenter(new Vector3())
            .applyMatrix4(m)
            .applyMatrix4(mesh.matrixWorld)
            .project(camera);
          if (Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) <= 1) visible++;
        }
      });
      // Whole-yard stats stay constant even when the camera sees only the bench.
      expect(visible, `${season} at aspect ${aspect}`).toBeGreaterThan(30);
    }
  }
}, 20000);
it('repeats distinct blocks and emergents on both banks', () => {
  const p = garden,
    c = compute(p, ctx);
  expect(
    validate(p, ctx).issues.filter(
      (i) => i.severity === 'error' || ['W_LIGHT', 'W_WATER'].includes(i.code),
    ),
  ).toEqual([]);
  const ids = new Set(
    [...p.planting.scatter, ...p.planting.matrix, ...p.planting.drifts, ...p.planting.woody].map(
      (d) => d.speciesId,
    ),
  );
  expect(ids.size).toBeGreaterThanOrEqual(20);
  for (const id of ids) expect(species.find((s) => s.id === id)?.nativity.regionNative).toBe(true);
  expect(p.planting.matrix).toHaveLength(4);
  expect(p.planting.beds).toHaveLength(7);
  const front = p.planting.beds.filter((b) => b.polygon[0]![1] > 24);
  expect(front).toHaveLength(3);
  expect(
    front.some((b) => b.polygon.some(([x]) => x < 10) && b.polygon.some(([x]) => x > 10)),
  ).toBe(true);
  for (const m of c.matrix) {
    expect(m.density).toBeCloseTo(1 / ctx.species['prairie-dropseed']!.spacing ** 2);
    expect(m.count).toBe(roundHalfEven(area(m.shape) * m.density) - m.scatter);
  }
  const copy = structuredClone(p);
  copy.planting.scatter = copy.planting.scatter.filter(
    (s) => ctx.species[s.speciesId]?.unit !== 'bulb',
  );
  expect(compute(copy, ctx).matrix.map((m) => m.count)).toEqual(c.matrix.map((m) => m.count));
  for (const s of p.planting.scatter) {
    if (!s.id.endsWith('.mix')) expect(s.points.length).toBeGreaterThanOrEqual(3);
    expect(s.points.length).toBeLessThanOrEqual(12);
  }
  const share =
    c.matrix.reduce((n, m) => n + area(m.shape), 0) /
    p.planting.beds.reduce((n, b) => n + area(shapeOf(b.polygon)), 0);
  expect(share).toBeGreaterThan(0.22);
  expect(share).toBeLessThan(0.65);
  expect(p.planting.scatter.flatMap((s) => s.points).some((q) => contains(c.driftUnion, q))).toBe(
    true,
  );
  for (const bed of p.planting.beds) {
    const patches = p.planting.drifts.filter((d) => d.id.startsWith(bed.id + '.'));
    const shapes = patches.map((d) => shapeOf(d.polygon));
    if (p.planting.matrix.some((m) => m.id === bed.id + '.m')) {
      const ys = bed.polygon.map((q) => q[1]);
      const depth = p.planting.scatter
        .filter((s) => s.id.startsWith(bed.id + '.accent'))
        .flatMap((s) =>
          s.points.map((q) => (q[1] - Math.min(...ys)) / (Math.max(...ys) - Math.min(...ys))),
        );
      expect(new Set(depth.map((y) => Math.floor(y * 5))).size).toBe(5);
      shapes.forEach((a, i) => {
        const grown = buffer(a, 0.01);
        for (const b of shapes.slice(i + 1)) expect(area(intersection(grown, b))).toBe(0);
      });
    } else {
      expect(area(union(shapes))).toBeCloseTo(area(shapeOf(bed.polygon)), 2);
      const mix = p.planting.scatter.find(
        (s) => s.id.startsWith(bed.id + '.') && s.id.endsWith('.mix'),
      )!;
      expect(mix).toBeDefined();
      for (const d of patches) {
        const mixed = mix.id === d.id + '.mix';
        const shape = shapeOf(d.polygon);
        expect(d.count).toBe(
          roundHalfEven((area(shape) * (mixed ? 0.8 : 1)) / ctx.species[d.speciesId]!.spacing ** 2),
        );
        if (mixed) {
          expect(mix.speciesId).not.toBe(d.speciesId);
          expect(mix.points.every((q) => contains(shape, q))).toBe(true);
          expect(mix.points.length).toBe(
            roundHalfEven((area(shape) * 0.2) / ctx.species[mix.speciesId]!.spacing ** 2),
          );
        }
      }
    }
    expect(patches.length).toBe(bed.id.endsWith('-grass') ? 4 : 10);
    expect(
      patches.some((d) => {
        const [l, w] = minRotatedRect(shapeOf(d.polygon));
        return l > 1.5 * w;
      }),
    ).toBe(true);
  }
  expect(
    contains(shapeOf(p.site.hardscape.find((h) => h.id === 'landing')!.polygon), [10, 1.4]),
  ).toBe(true);
});
it.each([1, 19, 66])(
  'shuffles the three prairie islands without losing the seasonal palette (%i)',
  (seed) => {
    const p = plantedStarter(
      starters.find((st) => st.id === 'prairie-matrix')!,
      ctx,
      {},
      { seed },
    );
    expect(validate(p, ctx).issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(p.planting.beds).toHaveLength(3);
    expect(p.planting.matrix).toHaveLength(2);
    expect(p.planting.scatter.some((s) => s.id.endsWith('.mix'))).toBe(true);
    expect(p.planting.drifts.map((d) => d.speciesId)).toEqual(
      expect.arrayContaining(['wild-bergamot', 'new-england-aster', 'showy-goldenrod']),
    );
  },
);
it('previews the prairie on another empty bed without importing any site facts', () => {
  const { site, bedIds } = openStarter(starters[0]!, ctx);
  const before = structuredClone(site.site);
  const preview = previewCommands(
    site,
    [{ type: 'applyStarter', starterId: 'prairie-matrix', beds: bedIds }],
    ctx,
  );
  expect(preview?.project.site).toEqual(before);
  expect(site.planting.matrix).toHaveLength(0);
  expect(preview?.project.planting.matrix[0]?.speciesId).toBe('prairie-dropseed');
});

it('breaks reflection and congruence while holding a clear path between adjacent islands', () => {
  const beds = garden.planting.beds.map((b) => shapeOf(b.polygon));
  expect(new Set(beds.map((b) => area(b).toFixed(2))).size).toBe(beds.length);
  const areas = beds.map((b) => area(b));
  expect(Math.max(...areas) / Math.min(...areas)).toBeGreaterThan(1.2);
  const ratios = garden.planting.beds
    .filter((b) => b.id.endsWith('-tile'))
    .map((b) => {
      const tiles = garden.planting.drifts.filter((d) => d.id.startsWith(b.id + '.'));
      const sizes = tiles.map((d) => area(shapeOf(d.polygon)));
      const banks = b.polygon.map((p) => p.join(','));
      expect(
        tiles.some(
          (d) =>
            d.polygon.some((p) => banks.slice(8, 16).includes(p.join(','))) &&
            d.polygon.some((p) => banks.slice(34, 42).includes(p.join(','))),
        ),
      ).toBe(true);
      return Math.max(...sizes) / Math.min(...sizes);
    });
  expect(Math.min(...ratios)).toBeGreaterThan(3);
  expect(Math.max(...ratios)).toBeLessThan(10);
  beds.forEach((b, i) => {
    const larger = buffer(b, 0.82);
    for (const other of beds.slice(i + 1)) expect(area(intersection(larger, other))).toBe(0);
  });
  const starts = garden.planting.beds.map((b) => Math.min(...b.polygon.map((p) => p[1])));
  expect(
    new Set(starts.map((y) => (y - (y > 20 ? 24 : 1.8)).toFixed(1))).size,
  ).toBeGreaterThanOrEqual(6);
});
it.each([1, 19, 66])('trims a fresh pair to a gardener’s edited outlines (%i)', (seed) => {
  const site = structuredClone(garden);
  site.seed = seed;
  site.planting = {
    ...site.planting,
    matrix: [],
    drifts: [],
    scatter: [],
    beds: [
      {
        id: 'west',
        polygon: [
          [1, 3],
          [4, 3],
          [4, 11],
          [1, 11],
          [1.22, 8],
        ],
      },
      {
        id: 'east',
        polygon: [
          [12, 3],
          [15.5, 3],
          [15.5, 12],
          [12.3, 12],
          [12, 7],
        ],
      },
    ],
  };
  const preview = previewCommands(
    site,
    [{ type: 'applyStyle', styleId: 'naturalistic-matrix', beds: ['west', 'east'] }],
    ctx,
  )!.project;
  expect(preview.planting.matrix.map((m) => m.id)).toEqual(['west.m']);
  expect(preview.planting.drifts.some((d) => d.id.startsWith('west.float'))).toBe(true);
  const tiles = preview.planting.drifts.filter((d) => d.id.startsWith('east.tile'));
  expect(area(union(tiles.map((d) => shapeOf(d.polygon))))).toBeCloseTo(
    area(shapeOf(site.planting.beds[1]!.polygon)),
    2,
  );
  expect(validate(preview, ctx).issues.filter((i) => i.severity === 'error')).toEqual([]);
});
