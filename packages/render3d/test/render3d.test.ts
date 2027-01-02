import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { Project } from '@fstg/schemas';
import { objects, species } from '@fstg/region-us-mi-se';
import {
  FALLBACK_PRESET,
  QUALITY,
  autoQuality,
  buildHouse,
  buildYard,
  nearestEdge,
  pickInfoOf,
  plantHeight,
  presetFor,
  samplePositions,
  seasonLook,
  type PickInfo,
} from '../src/index';
import { CARPET_MAX } from '../src/procedural';
import { treegenPlant, treegenPresetNames } from '../src/treegen';
import demo from '../../../apps/web/src/demo-yard.json';

it('leaves no spring beauty plants above ground after May', () => {
  const p = structuredClone(demo) as unknown as Project;
  const count = (month: number) =>
    buildYard(p, species, objects, { month, createPlant: () => new THREE.Group() }).stats
      .plantsDrawn;
  for (const month of [4, 5, 7, 10, 1]) {
    p.planting.scatter = [];
    const empty = count(month);
    p.planting.scatter = [{ id: 'corms', speciesId: 'virginia-springbeauty', points: [[2, 2]] }];
    expect(count(month)).toBe(empty + Number(month === 4 || month === 5));
  }
});

it('keeps gravel continuous around an island and leaves gaps between pickable steps', () => {
  const p = structuredClone(demo) as unknown as Project;
  p.planting.paths = [
    {
      id: 'loop',
      kind: 'gravel',
      width: 0.9,
      line: [
        [2, 2],
        [6, 2],
        [6, 6],
        [2, 6],
        [2, 2],
      ],
    },
    {
      id: 'steps',
      kind: 'stones',
      width: 0.6,
      step: 0.6,
      line: [
        [2, 9],
        [2, 10],
        [2, 12],
      ],
    },
  ];
  const { group } = buildYard(p, species, objects, { createPlant: () => new THREE.Group() });
  group.updateMatrixWorld();
  const paths = group.children.filter((o) => o.userData.pick?.kind === 'path');
  const hits = (x: number, z: number) =>
    new THREE.Raycaster(new THREE.Vector3(x, 1, z), new THREE.Vector3(0, -1, 0)).intersectObjects(
      paths,
    )[0];
  expect(paths).toHaveLength(2);
  expect(hits(4, 4)).toBeUndefined();
  for (const x of [2, 3, 5.9, 6]) expect(hits(x, 2)?.point.y).toBeCloseTo(0.012, 4);
  expect(
    (paths[0] as THREE.Mesh<THREE.ShapeGeometry, THREE.MeshStandardMaterial>).material.map,
  ).toBeTruthy();
  for (const z of [9, 9.6, 10.2, 10.8, 11.4, 12])
    expect(pickInfoOf(hits(2, z)!)?.itemId).toBe('steps');
  expect(hits(2, 9.9)).toBeUndefined();
});

it('lays mulch as one untrimmed surface with metre UVs across bends', () => {
  const p = structuredClone(demo) as unknown as Project;
  p.planting.paths = [
    {
      id: 'chips',
      kind: 'mulch',
      width: 0.9,
      line: [
        [3, 2],
        [4, 5],
        [3, 7],
        [3, 10],
      ],
    },
  ];
  const { group } = buildYard(p, species, objects, { createPlant: () => new THREE.Group() });
  group.updateMatrixWorld();
  const paths = group.children.filter((o) => o.userData.pick?.kind === 'path');
  expect(paths).toHaveLength(1);
  const path = paths[0] as THREE.Mesh<THREE.ShapeGeometry, THREE.MeshStandardMaterial>;
  expect(path.isMesh).toBe(true);
  expect(path.children).toHaveLength(0);
  expect(path.geometry.groups).toHaveLength(0);
  expect(path.material.name).toBe('woodchips');
  expect(path.material.map?.wrapS).toBe(THREE.RepeatWrapping);
  expect(path.material.bumpMap).toBe(path.material.map);
  const uv = path.geometry.getAttribute('uv');
  const position = path.geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const world = new THREE.Vector3()
      .fromBufferAttribute(position, i)
      .applyMatrix4(path.matrixWorld);
    expect(uv.getX(i)).toBeCloseTo(world.x, 5);
    expect(uv.getY(i)).toBeCloseTo(world.z, 5);
    expect(world.y).toBeCloseTo(0.022, 4);
  }
});

describe('TreeGen adapter', () => {
  const names = treegenPresetNames();

  it('every region species maps to a preset in the pinned TreeGen catalog', () => {
    const missing = species
      .map((s) => [s.id, presetFor(s).preset])
      .filter(([, p]) => !names.has(p!));
    expect(missing).toEqual([]);
  });

  it('fallback presets exist', () => {
    for (const p of Object.values(FALLBACK_PRESET)) expect(names.has(p), p).toBe(true);
  });

  it('proxies are labelled', () => {
    const proxies = species.filter((s) => presetFor(s).proxy);
    expect(proxies.length).toBeGreaterThan(0);
    for (const s of proxies) expect(presetFor(s).note.length, s.id).toBeGreaterThan(0);
  });

  it('TreeGen builds a plant mesh in Node', () => {
    const o = treegenPlant('Prairie Dropseed', 1);
    const box = new THREE.Box3().setFromObject(o);
    expect(box.max.y - box.min.y).toBeGreaterThan(0);
  });
});

describe('scene builder', () => {
  it('samples positions deterministically inside a polygon', () => {
    const sq: [number, number][] = [
      [0, 0],
      [4, 0],
      [4, 2],
      [0, 2],
    ];
    const a = samplePositions(sq, 0.5, 100, 7);
    expect(a).toEqual(samplePositions(sq, 0.5, 100, 7));
    expect(a.length).toBe(32);
    expect(samplePositions(sq, 0.5, 10, 7)).toHaveLength(10);
  });

  it('builds the demo yard with a house, plants and objects', () => {
    const stub = () => new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
    const { group, stats } = buildYard(demo as unknown as Project, species, objects, {
      createPlant: stub,
    });
    expect(group.getObjectByName('house')).toBeDefined();
    expect(stats.plantsDrawn).toBeGreaterThan(100);
    expect(stats.prototypes).toBeGreaterThan(5);
    const objectsDrawn: string[] = [];
    group.traverse((o) => {
      if (o.userData.objectId) objectsDrawn.push(o.userData.objectId as string);
    });
    expect(objectsDrawn.sort()).toEqual(['bench-1', 'birdbath-1']);
    const bench = group.children.find((m) => m.userData.objectId === 'bench-1')!;
    expect(bench.children.length).toBeGreaterThanOrEqual(12);
    expect(bench.children.every((m) => m.castShadow && m.receiveShadow)).toBe(true);
    expect(bench.children.every((m) => m.userData.pick.itemId === 'bench-1')).toBe(true);
  });
});

describe('3D layer (pass 1C)', () => {
  const stub: Parameters<typeof buildYard>[3]['createPlant'] = () =>
    new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial());
  const project = demo as unknown as Project;
  it('keeps measured trees, including unlabelled and repeated trees, across seasons', () => {
    const p = structuredClone(project);
    p.site.existingTrees = ['red-maple', undefined, 'missing', 'red-maple', 'red-maple'].map(
      (speciesId, i) => ({
        id: `site${i}`,
        at: [i, 5],
        speciesId,
        height: 11,
        crownDiameter: 13,
        remove: i === 4,
      }),
    );
    const buildAt = (month: number) =>
      buildYard(p, species, objects, {
        createPlant: stub,
        month,
        quality: QUALITY.low,
        triangleBudget: 36000,
      }).group;
    const summer = buildAt(7),
      winter = buildAt(1);
    for (let i = 0; i < 4; i++) {
      const tree = summer.getObjectByName(`existing:site${i}`) as THREE.Mesh;
      expect(tree.userData.pick.itemId).toBe(`site${i}`);
      const size = new THREE.Box3().setFromObject(tree).getSize(new THREE.Vector3());
      expect(size.x).toBeCloseTo(13);
      expect(size.y).toBeCloseTo(11);
      const count = tree.geometry.getAttribute('position').count;
      expect(count / 3).toBeLessThanOrEqual(12500);
      expect(
        (winter.getObjectByName(tree.name) as THREE.Mesh).geometry.getAttribute('position').count,
      ).toBeLessThan(count);
    }
    expect(summer.getObjectByName('existing:site4')).toBeUndefined();
  });

  const build = (o: Partial<Parameters<typeof buildYard>[3]> = {}) =>
    buildYard(project, species, objects, { createPlant: stub, ...o });

  it('shows July leaf colour through mature gravel drifts, not brown mulch', () => {
    const p = structuredClone(project);
    const ids = ['prairie-smoke', 'prairie-alumroot', 'june-grass', 'little-bluestem'];
    p.planting.matrix = ids.map((speciesId) => ({
      id: `try-${speciesId}`,
      speciesId,
      polygon: [
        [0, 0],
        [2, 0],
        [2, 2],
        [0, 2],
      ],
    }));
    const { group } = buildYard(p, species, objects, {
      createPlant: stub,
      season: 'summer',
      age: 'mature',
    });
    for (const id of ids) {
      const ground = group.children.find(
        (o) => o.userData.pick?.itemId === `try-${id}`,
      ) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
      expect(ground.material.color.getHexString()).toBe(
        id === 'little-bluestem' ? '638571' : '587740',
      );
    }
  });

  it('instances herbaceous plants and wraps woody plants in LODs', () => {
    const { group, stats } = build();
    const inst: THREE.InstancedMesh[] = [];
    group.traverse((o) => {
      if ((o as THREE.InstancedMesh).isInstancedMesh && /^plant:/.test(o.name))
        inst.push(o as THREE.InstancedMesh);
    });
    expect(inst.length).toBe(stats.instancedMeshes);
    expect(inst.length).toBeGreaterThan(3);
    expect(inst.reduce((n, m) => n + m.count, 0)).toBeGreaterThan(50);
    for (const m of inst) expect((m.userData.picks as PickInfo[]).length).toBe(m.count);
    expect(stats.woodyLods).toBeGreaterThan(0);
    const lods: THREE.LOD[] = [];
    group.traverse((o) => (o as THREE.LOD).isLOD && lods.push(o as THREE.LOD));
    expect(lods.every((l) => l.levels.length === 2)).toBe(true);
  });

  it('every plant and object is pickable back to a project item', () => {
    const { group } = build();
    const ids = new Set<string>();
    group.traverse((o) => {
      const im = o as THREE.InstancedMesh;
      if (im.isInstancedMesh) for (const p of im.userData.picks as PickInfo[]) ids.add(p.itemId);
      else if (o.userData.pick) ids.add((o.userData.pick as PickInfo).itemId);
    });
    for (const d of project.planting.drifts) expect(ids.has(d.id), d.id).toBe(true);
    for (const o of project.objects) expect(ids.has(o.id), o.id).toBe(true);
    expect(ids.has('house')).toBe(true);
  });

  it('raycast through an instanced plant resolves to its drift and species', () => {
    const { group } = build();
    group.updateMatrixWorld(true);
    const d = project.planting.drifts[0]!;
    const [x0, z0, x1, z1] = [
      Math.min(...d.polygon.map((p) => p[0])),
      Math.min(...d.polygon.map((p) => p[1])),
      Math.max(...d.polygon.map((p) => p[0])),
      Math.max(...d.polygon.map((p) => p[1])),
    ];
    const ray = new THREE.Raycaster();
    let found: PickInfo | null = null;
    for (let i = 0; i < 40 && !found; i++) {
      const x = x0 + ((i % 7) + 0.5) * ((x1 - x0) / 7);
      const z = z0 + (Math.floor(i / 7) + 0.5) * ((z1 - z0) / 6);
      ray.set(new THREE.Vector3(x, 30, z), new THREE.Vector3(0, -1, 0));
      const hit = ray.intersectObject(group, true).find((h) => pickInfoOf(h)?.kind === 'plant');
      if (hit) found = pickInfoOf(hit);
    }
    expect(found).not.toBeNull();
    expect(found!.speciesId).toBeDefined();
  });

  it('house massing has walls, a roof and a door', () => {
    const house = buildHouse(project.site.house!);
    expect(house.getObjectByName('estimated-trim')).toBeDefined();
    const plain = buildHouse({ ...project.site.house!, doors: [], windows: [] }, 6, false);
    expect(plain.getObjectByName('estimated-trim')).toBeUndefined();
    expect(plain.children.some((c) => /^(window|door):/.test(c.name))).toBe(false);
    expect(house.getObjectByName('house-walls')).toBeDefined();
    expect(house.getObjectByName('house-roof')).toBeDefined();
    expect(house.children.some((c) => c.name.startsWith('door:'))).toBe(
      project.site.house!.doors.length > 0,
    );
    expect(house.children.some((c) => c.name.startsWith('window:'))).toBe(true);
  });

  it('age changes plant heights; season changes the look', () => {
    const s = species.find((x) => x.form.kind === 'flower' && x.size.heightYr3 > 0.5)!;
    expect(plantHeight(s, 'year1')).toBeLessThan(plantHeight(s, 'year3'));
    expect(plantHeight(s, 'year3')).toBeLessThanOrEqual(plantHeight(s, 'mature'));
    const tree = species.find((x) => x.form.kind === 'tree')!;
    expect(plantHeight(tree, 'year1')).toBeLessThan(plantHeight(tree, 'mature') / 3);
    expect(seasonLook(s, 'summer').inBloom).toBe(s.bloom.months.includes(7));
    expect(seasonLook(s, 'winter').tint).toBe(s.appearance.winterColour);
    const winterTris = build({ season: 'winter' }).stats;
    const y1 = build({ age: 'year1' }).group;
    const box = (g: THREE.Object3D) => new THREE.Box3().setFromObject(g).max.y;
    expect(box(y1)).toBeLessThan(box(build({ age: 'mature' }).group) + 1e-6);
    expect(winterTris.plantsDrawn).toBeGreaterThan(0);
  });

  it('quality presets thin plants on low', () => {
    const low = build({ quality: QUALITY.low }).stats.plantsDrawn;
    const high = build({ quality: QUALITY.high }).stats.plantsDrawn;
    expect(low).toBeLessThan(high);
    expect(autoQuality({ width: 390, height: 844, touch: true })).toBe('low');
    expect(autoQuality({ width: 1440, height: 900, touch: false, cores: 10 })).toBe('high');
  });

  it('vines climb a nearby fence through the extras hook, else fall back', () => {
    const vine = species.find((x) => x.form.kind === 'vine')!;
    const p = structuredClone(project);
    p.objects.push({ id: 'fence-t', typeId: 'fence', at: [5, 2], rotation: 0 });
    p.planting.plants.push({ id: 'vine-t', speciesId: vine.id, at: [5, 2.3] });
    const calls: string[] = [];
    const { stats } = buildYard(p, species, objects, {
      createPlant: stub,
      extras: {
        vine: (a) => {
          calls.push(`${a.id}:${a.support.width}`);
          return new THREE.Group();
        },
      },
    });
    expect(calls).toEqual(['vine-t:3']);
    expect(stats.extras).toContain('vine:vine-t');
    const none = buildYard(p, species, objects, {
      createPlant: stub,
      extras: { vine: () => null },
    });
    expect(none.stats.extras).toEqual([]);
  });

  it('vines climb a fence or a house wall with the built-in model, else sprawl', () => {
    const vine = species.find((x) => x.form.kind === 'vine')!;
    const p = structuredClone(project);
    p.objects.push({ id: 'fence-t', typeId: 'fence', at: [5, 2], rotation: 0 });
    p.planting.plants.push({ id: 'vine-t', speciesId: vine.id, at: [5, 2.3] });
    const fp = p.site.house!.footprint;
    const e = nearestEdge(fp, [fp[0]![0] + 0.5, fp[0]![1] + 0.5]);
    const wallAt: [number, number] = [
      e.a[0] + e.dir[0] * (e.len / 2) + e.normal[0] * 0.4,
      e.a[1] + e.dir[1] * (e.len / 2) + e.normal[1] * 0.4,
    ];
    p.planting.plants.push({ id: 'vine-w', speciesId: vine.id, at: wallAt });
    p.planting.plants.push({ id: 'vine-s', speciesId: vine.id, at: [-50, -50] });
    const { group, stats } = buildYard(p, species, objects, { createPlant: stub });
    expect(stats.vines).toBe(3);
    const vines: THREE.Object3D[] = [];
    group.traverse((o) => /^vine(-sprawl)?:/.test(o.name) && vines.push(o));
    expect(vines.map((v) => v.name.split(':')[0]).sort()).toEqual(['vine', 'vine', 'vine-sprawl']);
    // the fence vine stands up against the fence: leaves within 0.4 m of its face, up to ~fence height
    group.updateMatrixWorld(true);
    const fenceVine = vines.find(
      (v) => v.name.startsWith('vine:') && Math.abs(v.position.z - 2) < 0.5,
    )!;
    const box = new THREE.Box3().setFromObject(fenceVine);
    expect(box.max.y).toBeGreaterThan(0.9);
    // leaves hug both faces of the fence (it reads as growing on it, not in front of it)
    expect(box.max.z - box.min.z).toBeLessThan(0.5);
    expect(box.min.z).toBeLessThan(2 - 0.02);
    expect(box.min.z).toBeGreaterThan(2 - 0.3);
    expect(box.max.z).toBeLessThan(2 + 0.3);
    // the wall vine sits outside the house on the planting side
    const wall = vines.find((v) => v !== fenceVine && v.name.startsWith('vine:'))!;
    const wb = new THREE.Box3().setFromObject(wall);
    expect(wb.max.y).toBeGreaterThan(1.5);
    // every vine part is pickable back to its plant
    for (const v of vines) expect((v.userData.pick as PickInfo).kind).toBe('plant');
    // no columnar far-LOD placeholder for vines any more
    const lods: string[] = [];
    group.traverse((o) => (o as THREE.LOD).isLOD && lods.push(o.name));
    expect(lods.filter((n) => n === `plant:${vine.id}`)).toEqual([]);
  });

  it('keeps mature native cover in separate pickable summer bunches', () => {
    const p = structuredClone(project);
    p.planting.matrix = [
      {
        id: 'nocare.floor.1',
        polygon: [
          [0, 0],
          [6, 0],
          [6, 4],
          [0, 4],
        ],
        speciesId: 'prairie-dropseed',
      },
    ];
    const { group } = buildYard(p, species, objects, {
      createPlant: stub,
      quality: QUALITY.low,
      age: 'mature',
      season: 'summer',
    });
    const clumps = group.getObjectByName('carpet:prairie-dropseed') as THREE.InstancedMesh;
    expect(clumps.count).toBeGreaterThan(20);
    expect(clumps.userData.picks[0].itemId).toBe('nocare.floor.1');
    clumps.computeBoundingBox();
    expect(clumps.boundingBox!.max.y).toBeGreaterThan(0.4);
  });
  it('covers the exposed walk-side gap with existing dropseed crowns', () => {
    const p = structuredClone(demo) as unknown as Project;
    p.planting.matrix = [];
    p.planting.drifts = [
      {
        id: 'sample',
        speciesId: 'prairie-dropseed',
        count: 48,
        polygon: [
          [5, 10.5],
          [11, 10.5],
          [11, 13.5],
          [5, 13.5],
        ],
      },
    ];
    const { group } = buildYard(p, species, objects, {
      createPlant: stub,
      quality: QUALITY.low,
      age: 'mature',
      season: 'summer',
      month: 7,
    });
    const grass = group.getObjectByName('carpet:prairie-dropseed') as THREE.InstancedMesh;
    const roots: THREE.Vector3[] = [];
    grass.userData.picks.forEach((pick: PickInfo, i: number) => {
      if (pick.itemId !== 'sample') return;
      const m = new THREE.Matrix4();
      grass.getMatrixAt(i, m);
      roots.push(new THREE.Vector3().setFromMatrixPosition(m));
    });
    expect(roots).toHaveLength(48);
    // Ground intersection of the exposed patch at eye height.
    expect(Math.min(...roots.map((v) => Math.hypot(v.x - 8.04, v.z - 13.45)))).toBeLessThan(0.5);
  });
  it('keeps the full dropseed drift in one foliage batch and respects August inside summer', () => {
    const p = structuredClone(demo) as unknown as Project;
    p.planting.matrix = [];
    p.planting.drifts = [
      {
        id: 'fountain',
        speciesId: 'prairie-dropseed',
        count: 40,
        polygon: [
          [6, 10],
          [10, 10],
          [10, 14],
          [6, 14],
        ],
      },
    ];
    const top = (month: number) => {
      const { group } = buildYard(p, species, objects, {
        createPlant: stub,
        quality: QUALITY.low,
        age: 'mature',
        season: 'summer',
        month,
      });
      const crowns = group.getObjectByName('carpet:prairie-dropseed') as THREE.InstancedMesh;
      expect(crowns.userData.picks.filter((x: PickInfo) => x.itemId === 'fountain')).toHaveLength(
        40,
      );
      expect(group.getObjectByName('plant:prairie-dropseed:detail')).toBeUndefined();
      const sizes: number[] = [];
      const roots: THREE.Vector3[] = [];
      crowns.userData.picks.forEach((pick: PickInfo, i: number) => {
        if (pick.itemId !== 'fountain') return;
        const m = new THREE.Matrix4();
        crowns.getMatrixAt(i, m);
        const root = new THREE.Vector3().setFromMatrixPosition(m);
        expect(root.x).toBeGreaterThanOrEqual(6);
        expect(root.x).toBeLessThanOrEqual(10);
        expect(root.z).toBeGreaterThanOrEqual(10);
        expect(root.z).toBeLessThanOrEqual(14);
        roots.push(root);
        sizes.push(new THREE.Vector3().setFromMatrixScale(m).x);
      });
      expect(Math.min(...sizes)).toBeGreaterThan(1.18);
      expect(Math.max(...sizes) - Math.min(...sizes)).toBeGreaterThan(0.25);
      // Each mature skirt should meet at least one neighbour.
      for (const root of roots)
        expect(roots.some((other) => other !== root && root.distanceTo(other) < 0.91)).toBe(true);
      return crowns.geometry.boundingBox!.max.y;
    };
    expect(top(5)).toBeLessThan(top(7) * 0.7);
    expect(top(6)).toBeCloseTo(0.503, 2);
    expect(top(8)).toBeCloseTo(0.914, 2);
  });
  it.each(['spring', 'summer'] as const)(
    'uses regional bloom months for no-care accents in %s',
    (season) => {
      const p = structuredClone(project);
      const ids = ['prairie-smoke', 'wild-geranium', 'swamp-milkweed'];
      p.planting.scatter = ids.map((speciesId, i) => ({
        id: `nocare.layer.${i}`,
        speciesId,
        points: [[i + 1, 2]],
      }));
      const { group } = buildYard(p, species, objects, {
        createPlant: stub,
        quality: QUALITY.low,
        age: 'mature',
        season,
      });
      for (const id of ids) {
        const plant = species.find((x) => x.id === id)!;
        const heads = group.getObjectByName(`${id}:flowers`) as THREE.InstancedMesh | undefined;
        expect(!!heads).toBe(plant.bloom.months.includes(season === 'summer' ? 7 : 5));
        if (heads)
          expect((heads.material as THREE.MeshBasicMaterial).color.getHexString()).toBe(
            plant.bloom.colour.slice(1),
          );
      }
      expect(!!group.getObjectByName('prairie-smoke:plumes')).toBe(season === 'summer');
    },
  );
  it.each(['sedge', 'prairie-dropseed'])(
    '%s matrix fills draw as a closed carpet at species height',
    (id) => {
      const sedge = species.find((x) => (id === 'sedge' ? x.form.kind === 'sedge' : x.id === id))!;
      const p = structuredClone(project);
      p.planting.matrix = [
        {
          id: 'mx-t',
          speciesId: sedge.id,
          polygon: [
            [0, 0],
            [6, 0],
            [6, 4],
            [0, 4],
          ],
        },
      ];
      const { group, stats } = buildYard(p, species, objects, {
        createPlant: stub,
        quality: QUALITY.low,
      });
      expect(stats.carpets).toBe(1);
      function greenShare(scene: THREE.Group) {
        const base = scene.children.find((o) => o.userData.pick?.itemId === 'mx-t') as THREE.Mesh<
          THREE.BufferGeometry,
          THREE.MeshStandardMaterial
        >;
        const pixels = (base.material.map as THREE.DataTexture).image.data as Uint8Array;
        let green = 0;
        for (let i = 0; i < pixels.length; i += 4) if (pixels[i + 1]! > pixels[i]!) green++;
        return (4 * green) / pixels.length;
      }
      expect(greenShare(group)).toBe(1);
      const share = (age: 'year1' | 'year2') =>
        greenShare(
          buildYard(p, species, objects, { createPlant: stub, quality: QUALITY.low, age }).group,
        );
      expect(share('year1')).toBe(0);
      expect(share('year2')).toBeCloseTo(0.45, 1);
      const carpet = group.getObjectByName(`carpet:${sedge.id}`) as THREE.InstancedMesh;
      expect(carpet.count).toBeGreaterThan(24 / (sedge.size.spacing * sedge.size.spacing) / 2);
      expect(carpet.count).toBeLessThanOrEqual(CARPET_MAX.low);
      const box = new THREE.Box3().setFromObject(carpet);
      const h = plantHeight(sedge, 'year3') * seasonLook(sedge, 'summer').height;
      if (sedge.id === 'prairie-dropseed') {
        expect(box.max.y).toBeGreaterThan(h * 0.55);
        expect(box.max.y).toBeLessThan(h * 0.67);
      } else {
        expect(box.max.y).toBeGreaterThan(h * 0.8);
        expect(box.max.y).toBeLessThan(h * 1.25);
      }
      expect((carpet.userData.picks as PickInfo[])[0]!.itemId).toBe('mx-t');
    },
  );

  it('nearestEdge gives an outward normal', () => {
    const sq: [number, number][] = [
      [0, 0],
      [4, 0],
      [4, 2],
      [0, 2],
    ];
    const e = nearestEdge(sq, [2, 2.1]);
    expect(e.normal[1]).toBeCloseTo(1);
  });
});

describe('WeedsJS adapter (trial)', () => {
  it('maps grasses/sedges, bee balms/Rudbeckias and the creeper; builds static meshes', async () => {
    const { weedsExtras, weedsModelFor } = await import('../src/weeds');
    const by = (id: string) => species.find((s) => s.id === id)!;
    expect(weedsModelFor(by('fox-sedge'), 'matrix')).toBe('sedge');
    expect(weedsModelFor(by('little-bluestem'), 'matrix')).toBe('meadow');
    expect(weedsModelFor(by('wild-bergamot'), 'drift')).toBe('brownKnapweed');
    expect(weedsModelFor(by('virginia-creeper'), 'vine')).toBe('virginiaCreeper');
    expect(weedsModelFor(by('butterfly-milkweed'), 'drift')).toBeNull();
    const x = weedsExtras();
    const m = x.matrix!({
      id: 'm',
      polygon: [
        [0, 0],
        [3, 0],
        [3, 2],
        [0, 2],
      ],
      species: by('fox-sedge'),
      height: 0.6,
      season: 'summer',
      seed: 1,
      quality: QUALITY.low,
    }) as THREE.Mesh;
    expect(m.isMesh).toBe(true);
    expect(m.geometry.index!.count).toBeGreaterThan(0);
    const v = x.vine!({
      id: 'v',
      species: by('virginia-creeper'),
      height: 2,
      season: 'fall',
      seed: 3,
      support: { at: [5, 2], rotation: 0, width: 3, height: 1.2, depth: 0.1 },
      at: [5, 2.3],
    })!;
    const box = new THREE.Box3().setFromObject(v);
    expect(box.max.y).toBeGreaterThan(0.8);
    expect(box.min.x).toBeGreaterThanOrEqual(3.49999);
    expect(box.max.x).toBeLessThanOrEqual(6.50001);
  }, 30000);
});
