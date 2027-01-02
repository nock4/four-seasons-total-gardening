import { dressCrown } from './crownDetail';
import { woodchips } from './woodchips';
import {
  eaves,
  facade,
  nearestEdge,
  garageFront,
  autoWindows,
  K,
  pathStones,
  bufferLine,
  ringToVecs,
} from '@fstg/engine';
import type { GardenPath } from '@fstg/schemas';
export { nearestEdge, garageFront, autoWindows } from '@fstg/engine';
import { houseLook, type House } from '@fstg/schemas';
import { roofShell } from './roof';

import { summerBunches } from './bunch';
import { meadowPreview } from './preview';
import { fields, type FieldLight, type Patch } from './field';
/**
 * Build a three.js scene graph from an FSTG project. Plan x -> X, plan y -> Z, Y up.
 *
 * Plants come from one prototype per species, season and age (TreeGen by default).
 * Herbaceous plants are drawn as InstancedMeshes (one draw per prototype part); trees
 * and shrubs are clones inside a THREE.LOD that swaps to a simple crown far away.
 * Every drawn thing carries pick info (`userData.pick`, or `userData.picks[instanceId]`
 * for instanced plants) so the app can open plant cards and nudge items.
 */
import { meadowPlant } from './meadow';
import { gardenMesh, type GardenRecipe } from './gardenForms';
import { hasUnderstory } from './understory';
import { habitFor, specimen } from './habits';
import { cutout, detailBatch } from './plantDetail';
import { siteTree } from './siteTree';
import { MONTH } from './look';
import { feature } from './features';
import { slattedBench } from './bench';
import * as THREE from 'three';
import type { ObjectType, Project, Species, Vec2 } from '@fstg/schemas';
import { bbox, contains, createRng, hashString, shapeOf } from '@fstg/engine';
import { presetFor } from './presets';
import stock from '../../../regions/us-mi-se/render/growth.json';
import {
  buildCarpet,
  CARPET_MAX,
  buildVine,
  buildVineSprawl,
  isCarpetSpecies,
  type VineFrame,
} from './procedural';
import {
  GROUND_COLOURS,
  QUALITY,
  SEASON_DAY,
  isWoody,
  growth,
  plantHeight,
  seasonLook,
  type Age,
  type Quality,
  type Season,
} from './look';

export type PlantFactory = (
  preset: string,
  seed: number,
  opts?: { day?: number; woody?: boolean },
) => THREE.Object3D;

export type PickKind =
  'plant' | 'object' | 'house' | 'hardscape' | 'bed' | 'lawn' | 'lot' | 'path' | 'rain';
export interface PickInfo {
  kind: PickKind;
  /** Project item id (drift, matrix, plant, object, hardscape...); 'house' / 'lot' for those. */
  itemId: string;
  speciesId?: string;
}

/** Optional plug-ins (e.g. WeedsJS) for layers TreeGen does not cover. Return null to decline. */
export interface ExtraModels {
  matrix?(a: {
    id: string;
    polygon: Vec2[];
    species: Species;
    height: number;
    season: Season;
    seed: number;
    quality: Quality;
  }): THREE.Object3D | null;
  drift?(a: {
    id: string;
    points: Vec2[];
    species: Species;
    height: number;
    season: Season;
    seed: number;
    quality: Quality;
  }): THREE.Object3D | null;
  vine?(a: {
    id: string;
    species: Species;
    height: number;
    season: Season;
    seed: number;
    /** The fence (or other upright object) the vine climbs: centre, rotation, size. */
    support: { at: Vec2; rotation: number; width: number; height: number; depth: number };
    at: Vec2;
  }): THREE.Object3D | null;
}

export interface BuildOptions {
  month?: number;
  /** Reuse a mesh recipe without changing selection or inventory IDs. */
  garden?: ReadonlyMap<string, GardenRecipe>;
  specimenIds?: ReadonlyMap<string, string>;
  field?: FieldLight;
  createPlant: PlantFactory;
  season?: Season;
  age?: Age;
  quality?: Quality;
  /** Overrides of the quality preset (kept for older callers). */
  maxPerItem?: number;
  maxPerMatrix?: number;
  triangleBudget?: number;
  scenery?: boolean;
  snow?: boolean;
  lightDirection?: THREE.Vector3;
  houseHeight?: number;
  extras?: ExtraModels;
}

export interface BuildStats {
  plantsDrawn: number;
  /** Plants skipped to stay inside the triangle budget (counts are unaffected). */
  plantsThinned: number;
  triangles: number;
  prototypes: number;
  instancedMeshes: number;
  woodyLods: number;
  /** Matrix fills drawn as a procedural grass/sedge carpet. */
  carpets: number;
  /** Vines drawn as a procedural climbing mass (or ground sprawl). */
  vines: number;
  extras: string[];
  proxies: string[];
}

/** Triangles drawn by an object tree, counting instanced copies (LOD: level 0 only). */
export function countTriangles(o: THREE.Object3D): number {
  let n = 0;
  const visit = (m: THREE.Object3D) => {
    const lod = m as THREE.LOD;
    if (lod.isLOD) {
      if (lod.levels[0]) visit(lod.levels[0].object);
      return;
    }
    const g = (m as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
    if (g && (m as THREE.Mesh).visible !== false) {
      const tri = (g.index ? g.index.count : (g.attributes.position?.count ?? 0)) / 3;
      const im = m as THREE.InstancedMesh;
      n +=
        tri *
        (im.isInstancedMesh
          ? im.count
          : g instanceof THREE.InstancedBufferGeometry
            ? g.instanceCount
            : 1);
    }
    for (const c of m.children) visit(c);
  };
  visit(o);
  return n;
}

const mat = (color: string, roughness = 0.95) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, side: THREE.DoubleSide });

function mulch(color: string, cover = 0, chips = false) {
  const surface = mat(color);
  const rng = createRng(83);
  const pixels = new Uint8Array(128 * 128 * 4);
  for (let i = 0; i < pixels.length; i += 4) {
    const v = rng.range(151, 255);
    pixels.set([v, v, v, 255], i);
  }
  if (chips) {
    // Short bark fibres in the existing tile. Wrap both ends at the seam.
    for (let n = 0; n < 1800; n++) {
      const x = rng.range(0, 128),
        y = rng.range(0, 128),
        angle = rng.range(0, Math.PI * 2);
      const length = rng.range(3, 10),
        value = rng.range(55, 255);
      for (let k = 0; k < length; k++) {
        const u = Math.floor(x + k * Math.cos(angle)) & 127;
        const v = Math.floor(y + k * Math.sin(angle)) & 127;
        pixels.set([value, value * 0.88, value * 0.74], 4 * (128 * v + u));
      }
    }
    surface.name = 'bed-mulch';
  }
  if (cover) {
    // Low shoots in patches, with the original mulch between them.
    const green = new THREE.Color('#879949');
    const blocks = Array.from({ length: 16 * 16 }, () => rng.next() < cover);
    for (let i = 0; i < pixels.length; i += 4) {
      const x = (i / 4) % 128,
        y = Math.floor(i / 512);
      const index =
        Math.floor(((y + rng.range(0, 2)) % 128) / 8) * 16 +
        Math.floor(((x + rng.range(0, 2)) % 128) / 8);
      const tint = blocks[index] ? green : surface.color;
      const value = pixels[i]!;
      pixels.set([value * tint.r, value * tint.g, value * tint.b], i);
    }
    surface.color.set('white');
  }
  const map = new THREE.DataTexture(pixels, 128, 128);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  if (chips) map.repeat.setScalar(0.88);
  else map.repeat.set(0.38, 0.84);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipMapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.userData.meadow = true;
  map.needsUpdate = true;
  surface.map = map;
  return surface;
}

function gravel() {
  const surface = mat('#c8bca9');
  surface.name = 'gravel';
  const rng = createRng(31);
  const pixels = new Uint8Array(128 * 128 * 4);
  for (let i = 0; i < pixels.length; i += 4) {
    const v = rng.range(72, 248);
    pixels.set([v, v, v * rng.range(0.84, 1.02), 255], i);
  }
  const map = new THREE.DataTexture(pixels, 128, 128);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipMapLinearFilter;
  map.generateMipmaps = true;
  map.userData.meadow = true;
  map.needsUpdate = true;
  surface.map = map;
  map.repeat.set(0.42, 0.42);
  map.anisotropy = 4;
  surface.bumpMap = map;
  surface.bumpScale = 0.005;
  // Reuse the stone noise at a second, oblique scale, out of phase with the bump.
  surface.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `
      vec2 grain = mat2(1.39,.81,-.81,1.39)*vMapUv;
      vec4 stone = mix(texture2D(map,vMapUv),texture2D(map,grain),.43);
      diffuseColor.rgb *= .62 + (stone.rgb - .62) * 1.34;
    `,
    );
  };
  return surface;
}

function limestone(poly: Vec2[], bankShadow: boolean) {
  const walk = flatShape(poly, 0.02, gravel());
  if (bankShadow) {
    // The demo walk has paired bank samples. Fade contact shade into the
    // gravel over the first handspan, leaving the landing unobstructed.
    const pos: number[] = [],
      colors: number[] = [],
      indices: number[] = [];
    for (const side of [-1, 1]) {
      const start = pos.length / 3;
      for (let i = 0; i < poly.length / 2; i++) {
        const [x, z] = poly[side === 1 ? i : poly.length - 1 - i]!;
        pos.push(x, 0.003, z, x + side * 0.19, 0.003, z);
        const alpha = i === 0 || i === poly.length / 2 - 1 ? 0 : 0.38;
        colors.push(0.09, 0.07, 0.025, alpha, 0.09, 0.07, 0.025, 0);
        const k = start + 2 * i;
        if (i) indices.push(k - 2, k - 1, k, k, k - 1, k + 1);
      }
    }
    const strip = new THREE.BufferGeometry();
    strip.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    strip.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
    strip.setIndex(indices);
    const shade = new THREE.Mesh(
      strip,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    shade.userData.picks = [];
    shade.raycast = () => undefined;
    walk.add(shade);
  }
  const rng = createRng(42);
  const chips: THREE.Matrix4[] = [];
  for (const [i, [x, z]] of poly.entries()) {
    const [u, v] = poly[(i + 1) % poly.length]!;
    const length = Math.hypot(u - x, v - z);
    for (let t = 0; t < length && chips.length < 900; t += rng.range(0.022, 0.091)) {
      const chip = new THREE.Matrix4().makeRotationY(rng.next() * Math.PI);
      const r = rng.range(0.009, 0.032);
      chip.scale(new THREE.Vector3(r, 0.006, r * 0.72));
      chip.setPosition(
        x + ((u - x) * t) / length + rng.range(-0.06, 0.06),
        0,
        z + ((v - z) * t) / length + rng.range(-0.06, 0.06),
      );
      chips.push(chip);
    }
  }
  const edge = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(),
    mat('#b7a990'),
    chips.length,
  );
  chips.forEach((m, i) => {
    edge.setMatrixAt(i, m);
    edge.setColorAt(i, new THREE.Color().setScalar(rng.range(0.42, 1.3)));
  });
  edge.receiveShadow = true;
  walk.add(edge);
  return walk;
}

function flatShape(poly: Vec2[], y: number, material: THREE.Material): THREE.Mesh {
  const shape = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, z)));
  const geo = new THREE.ShapeGeometry(shape);
  // ShapeGeometry lies in XY; rotate so plan y becomes +Z
  geo.rotateX(Math.PI / 2);
  const m = new THREE.Mesh(geo, material);
  m.position.y = y;
  m.receiveShadow = true;
  return m;
}

function prism(poly: Vec2[], height: number, material: THREE.Material): THREE.Mesh {
  const shape = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, z)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, height, 0);
  const m = new THREE.Mesh(geo, material);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function gardenPath({ kind, line, width, step }: GardenPath) {
  const w = width || K.DEFAULT_PATH_WIDTH;
  const chips = kind === 'mulch';
  if (kind === 'gravel' || chips) {
    const jitter = chips ? 0.032 : 0.013;
    // One rounded footprint, including the island inside a loop. Break up
    // the long straight banks by a few millimetres rather than adding trim.
    const rng = createRng(67);
    const rings = bufferLine(line, w / 2 + (chips ? 0.018 : 0)).map((r) =>
      ringToVecs(r).flatMap(([x, z], i, pts) => {
        const [u, v] = pts[(i + 1) % pts.length]!;
        const n = Math.ceil(Math.hypot(u - x, v - z) / (chips ? 0.052 : 0.085));
        return Array.from(
          { length: n },
          (_, k) =>
            new THREE.Vector2(
              x + ((u - x) * k) / n + (k ? rng.range(-jitter, jitter) : 0),
              z + ((v - z) * k) / n + (k ? rng.range(-jitter, jitter) : 0),
            ),
        );
      }),
    );
    if (!rings.length) return new THREE.Group();
    rings.sort((a, b) => Math.abs(THREE.ShapeUtils.area(b)) - Math.abs(THREE.ShapeUtils.area(a)));
    const shape = new THREE.Shape(rings[0]);
    shape.holes = rings.slice(1).map((points) => new THREE.Path(points));
    const surface = chips ? woodchips() : gravel();
    if (!chips) surface.color.set('#ded6c7');
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2), surface);
    // ShapeGeometry UVs are plan metres, preserved as world XZ by the rotation.
    mesh.position.y = chips ? 0.022 : 0.012;
    mesh.receiveShadow = true;
    return mesh;
  }
  if (kind === 'stones') {
    const spacing = step || K.DEFAULT_STONE_STEP;
    const points = pathStones(line, spacing);
    const stones = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(1, 1, 0.04, 9),
      mat('#bdb5a5'),
      points.length,
    );
    const rng = createRng(26);
    points.forEach(([x, z], i) => {
      const a = points[i - 1] ?? points[i]!,
        b = points[i + 1] ?? points[i]!;
      const angle = Math.atan2(b[0] - a[0], b[1] - a[1]);
      const pose = new THREE.Matrix4().makeRotationY(angle + rng.range(-0.14, 0.14));
      pose
        .scale(new THREE.Vector3(w * rng.range(0.4, 0.49), 1, Math.min(w * 0.4, spacing * 0.36)))
        .setPosition(x, 0.02, z);
      stones.setMatrixAt(i, pose);
      stones.setColorAt(i, new THREE.Color().setScalar(rng.range(0.8, 1.1)));
    });
    stones.receiveShadow = true;
    stones.castShadow = true;
    return stones;
  }
  return strip(line, width, 0.025, mat('#b7ad98'));
}

function strip(line: Vec2[], width: number, y: number, material: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i + 1 < line.length; i++) {
    const [x0, z0] = line[i]!;
    const [x1, z1] = line[i + 1]!;
    const len = Math.hypot(x1 - x0, z1 - z0);
    const m = new THREE.Mesh(new THREE.BoxGeometry(len, 0.03, width), material);
    m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
    m.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
    m.receiveShadow = true;
    g.add(m);
  }
  return g;
}

export function buildHouse(
  house: NonNullable<Project['site']['house']>,
  total?: number,
  scenery = true,
): THREE.Group {
  const g = new THREE.Group();
  g.name = 'house';
  const look = houseLook({ ...house, height: house.height ?? total });
  const wallH = look.eave;
  const trimColour = look.trim;
  const face = facade(house);
  const peak = face.l + (face.r - face.l) * (house.roof?.crown ?? 0.5);
  const xs = eaves(house).map(face.across);
  const peaked = look.style === 'peaked';
  const run = Math.max(0.000001, ...xs.map((x) => Math.abs(x - peak)));
  const arc = peaked
    ? `float archLift=${(house.roof?.rise ?? 0.5).toFixed(5)}*(1.-abs(dot(wallPoint.xz,vec2(${face.right.map((n) => n.toFixed(7)).join(',')}))-(${peak.toFixed(6)}))/${run.toFixed(6)});`
    : look.style === 'arched'
      ? `float offsetX=dot(wallPoint.xz,vec2(${face.right.map((n) => n.toFixed(7)).join(',')}))-(${peak.toFixed(6)});
 float fraction=offsetX/(offsetX<0.?${Math.max(0.001, peak - Math.min(...xs)).toFixed(6)}:${Math.max(0.001, Math.max(...xs) - peak).toFixed(6)});
 float archLift=${(house.roof?.rise ?? 0.5).toFixed(4)}*(1.-fraction*fraction);`
      : 'float archLift=0.;';
  // Adapt near-white paint to the warm daylight without changing the lights or
  // coloured finishes. Test the albedo before mortar and eave shading, including
  // instance colours on the shared trim mesh. Keep shadows dark and roll off
  // the lift in full sun so the brick courses still show.
  const whiteBrick = (finish: ReturnType<typeof houseLook>) =>
    finish.material === 'painted-brick' &&
    Math.min(...new THREE.Color(finish.wall).toArray()) >= 0.9;
  function balancePaint(material: THREE.MeshStandardMaterial) {
    const compile = material.onBeforeCompile;
    const key = material.customProgramCacheKey();
    material.customProgramCacheKey = () => `white-paint:${key}`;
    material.onBeforeCompile = function (shader, renderer) {
      compile.call(this, shader, renderer);
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
 float paintWhite = smoothstep(.86, .92, min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b)));`,
        )
        .replace(
          '#include <opaque_fragment>',
          `float lightness = dot(outgoingLight, vec3(.2126, .7152, .0722));
 float balanced = lightness + lightness * max(0., 1. - lightness);
 outgoingLight = mix(outgoingLight, vec3(balanced), paintWhite * .95);
 #include <opaque_fragment>`,
        );
    };
  }
  function finishMaterial(finish: ReturnType<typeof houseLook>, shadow: boolean) {
    const siding = mat(finish.wall, 0.88);
    const brick = finish.material.includes('brick');
    const course = brick ? 0.085 : finish.material === 'stone' ? 0.32 : 0.185;
    // Filter mortar at distance; a baked occlusion band also reads in shadow-free stills.
    siding.onBeforeCompile = (shader) => {
      shader.vertexShader =
        'varying vec3 wallPoint;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nwallPoint=position;',
        );
      shader.fragmentShader =
        'varying vec3 wallPoint;\n' +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>
 ${arc}
 float row=wallPoint.y/${course.toFixed(3)};
 float joint=(wallPoint.x+wallPoint.z)/${(course * 2.7).toFixed(3)}+.5*mod(floor(row),2.);
 float line=1.-smoothstep(.01,.1,fract(row));
 ${brick || finish.material === 'stone' ? 'line=max(line,1.-smoothstep(.01,.05,fract(joint)));' : ''}
 diffuseColor.rgb*=1.-${finish.material === 'stucco' ? '0.' : '.23'}*line*(1.-smoothstep(.25,1.,fwidth(row)));
 diffuseColor.rgb*=1.-${shadow ? '.64' : '0.'}*smoothstep(${(wallH - look.overhang * 0.92 - 0.15).toFixed(3)},${wallH.toFixed(3)},wallPoint.y-archLift);`,
        );
    };
    siding.customProgramCacheKey = () =>
      JSON.stringify([finish, shadow, house.roof, house.footprint, house.doors[0]?.at]);
    if (whiteBrick(finish)) balancePaint(siding);
    return siding;
  }
  for (const w of house.gardenWalls ?? []) {
    const base = Math.min(0.32, w.height / 3);
    const plinth = prism(w.polygon, base, mat('#90887d'));
    plinth.name = 'garden-plinth';
    g.add(plinth);
    const m = prism(
      w.polygon,
      w.height - base,
      finishMaterial(houseLook({ ...house, walls: w }), false),
    );
    m.geometry.translate(0, base, 0);
    m.name = 'garden-wall';
    g.add(m);
  }
  const siding = finishMaterial(look, true);
  const walls = prism(house.footprint, wallH, siding);
  // Closed volume: casting from its back faces avoids self-shadow stripes.
  siding.shadowSide = THREE.BackSide;
  walls.name = 'house-walls';
  g.add(walls);
  const fp = house.footprint;
  // Batch the decorative profiles, keeping openings and the plan unchanged.
  const profiles: { matrix: THREE.Matrix4; color: string }[] = [];
  const profile = (
    at: Vec2,
    w: number,
    h: number,
    d: number,
    y: number,
    color: string,
    out = 0,
    depthRise = 0,
  ) => {
    if (!scenery) return;
    const { dir, normal } = nearestEdge(fp, at);
    const matrix = new THREE.Matrix4()
      .makeRotationY(-Math.atan2(dir[1], dir[0]))
      .scale(new THREE.Vector3(w, h, d))
      .setPosition(at[0] + out * normal[0], y, at[1] + out * normal[1]);
    // Local +Z can face either way depending on the polygon winding.
    if (depthRise)
      matrix.elements[9] =
        depthRise * Math.sign(matrix.elements[8] * normal[0] + matrix.elements[10] * normal[1]);
    profiles.push({ matrix, color });
  };
  fp.forEach(([x, z], i) => {
    const [u, v] = fp[(i + 1) % fp.length]!;
    const mid: Vec2 = [(x + u) / 2, (z + v) / 2];
    const length = Math.hypot(x - u, z - v);
    profile(mid, length + 0.04, 0.32, 0.06, 0.16, '#90887d');
  });
  const rise = roofShell(g, house, wallH);

  if (whiteBrick(look)) {
    const fascia = g.getObjectByName('fascia') as
      THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | undefined;
    if (fascia) balancePaint(fascia.material);
  }
  if (peaked || look.style === 'arched') {
    const ends = g.getObjectByName('gable-ends') as THREE.Mesh | undefined;
    if (ends) {
      ends.material = siding;
      siding.side = THREE.DoubleSide;
    }
  }
  const underside = look.style === 'low-slope' ? () => wallH - 0.105 : rise;
  const spacing = house.roof?.rafterSpacing;
  if (spacing)
    fp.forEach(([x, z], i) => {
      const [u, v] = fp[(i + 1) % fp.length]!;
      const edge = nearestEdge(fp, [(x + u) / 2, (z + v) / 2]);
      const d = face.depth(edge.normal);
      // Box the rake: long crosswise tails read as a second roof below the soffit.
      if (
        d < 0.08 ||
        (peaked && Math.abs(face.across(edge.normal)) > Math.abs(face.along(edge.normal)))
      )
        return;
      const count = Math.min(256, Math.floor(edge.len / spacing));
      for (let j = 0; j < count; j++) {
        const t = 0.5 + ((j - (count - 1) / 2) * spacing) / edge.len;
        const at: Vec2 = [x + t * (u - x), z + t * (v - z)];
        const length = peaked ? d - 0.055 : d;
        const tip: Vec2 = [at[0] + edge.normal[0] * length, at[1] + edge.normal[1] * length];
        const start = underside(at),
          end = underside(tip);
        profile(
          at,
          0.095,
          0.14,
          length,
          (peaked ? (start + end) / 2 : Math.min(start, end)) - 0.06,
          trimColour,
          length / 2,
          peaked ? end - start : 0,
        );
      }
    });
  for (const c of house.chimneys ?? []) {
    const w = c.width ?? 0.8;
    const top = rise(c.at) + (c.height ?? 1.2);
    profile(c.at, w, top, w * 0.75, top / 2, c.colour ?? look.wall);
    if (c.bandColour)
      profile(
        c.at,
        w + 0.035,
        0.2,
        w * 0.75 + 0.035,
        c.bandPosition === 'base'
          ? rise(c.at) + (house.roof?.fasciaDepth ?? 0.17) + 0.1
          : top - 0.19,
        c.bandColour,
      );
    const pots = c.pots ?? 0,
      dir = face.right,
      // The narrow crown dimension is safe even beside a side wall.
      span = Math.abs(face.across(nearestEdge(fp, c.at).dir)) > 0.999 ? w : w * 0.75;
    if (scenery)
      for (let i = 0; i < pots; i++) {
        const dx = ((i + 0.5) / pots - 0.5) * span,
          r = Math.min(0.15, (span / pots) * 0.4);
        const pot = new THREE.Mesh(
          new THREE.CylinderGeometry(r, r * 0.9, 0.42, 16),
          mat(c.potColour ?? '#af5032'),
        );
        pot.position.set(c.at[0] + dx * dir[0], top + 0.27, c.at[1] + dx * dir[1]);
        pot.name = 'flue-pot';
        g.add(pot);
      }
    profile(
      c.at,
      w + 0.12,
      0.12,
      w * 0.75 + 0.12,
      top,
      c.bandColour ? (c.colour ?? look.wall) : '#655956',
    );
  }
  const garage = garageFront(house);
  if (garage) {
    const { n, span, pos } = garage;
    if (house.garage?.kind === 'carport') {
      // Extend the eave from the existing wall. No door plane or side panels.
      const depth = 4.9,
        top = Math.min(3, wallH - 0.1);
      const center = pos(0);
      profile(center, span + 0.36, 0.23, depth, top - 0.115, trimColour, depth / 2);
      profile(center, span + 0.4, 0.055, depth + 0.04, top + 0.025, look.roof, depth / 2);
      for (const side of [-1, 1]) {
        const at = pos(side * (span / 2 - 0.09));
        for (const z of [0.35, depth - 0.32]) profile(at, 0.17, top, 0.17, top / 2, trimColour, z);
        profile(at, 0.17, 0.18, depth, top - 0.32, trimColour, depth / 2);
      }
      const floor = flatShape(
        [pos(-span / 2), pos(span / 2), pos(span / 2, depth), pos(-span / 2, depth)],
        0.036,
        mat('#aaa8a1'),
      );
      floor.name = 'carport-floor';
      const material = floor.material as THREE.MeshStandardMaterial;
      material.vertexColors = true;
      const attr = floor.geometry.getAttribute('position'),
        shades: number[] = [];
      for (let i = 0; i < attr.count; i++) {
        const d = Math.hypot(attr.getX(i) - center[0], attr.getZ(i) - center[1]);
        const k = d > span / 2 + 0.01 ? 1 : 0.38;
        shades.push(k, k, k);
      }
      floor.geometry.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3));
      g.add(floor);
      // Soft contact at the back of the bay, retaining the siding underneath.
      const wall = flatShape(
        [pos(-span / 2), pos(span / 2), pos(span / 2, top), pos(-span / 2, top)],
        0,
        new THREE.MeshBasicMaterial({
          color: 0x211d18,
          transparent: true,
          opacity: 0.32,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      const axis = pos(0, 1);
      const normal = new THREE.Vector3(axis[0] - center[0], 0, axis[1] - center[1]);
      const pivot = new THREE.Vector3(center[0], 0, center[1]);
      wall.geometry
        .translate(-pivot.x, 0, -pivot.z)
        .applyQuaternion(
          new THREE.Quaternion().setFromUnitVectors(normal, new THREE.Vector3(0, 1, 0)),
        );
      wall.position.copy(pivot).addScaledVector(normal, 0.01);
      wall.name = 'carport-shade';
      g.add(wall);
    } else {
      if (house.garage?.verticalPaneling) {
        const boards = Math.ceil(span / 0.16),
          unit = span / boards;
        for (let i = 0; i < boards; i++) {
          const x = (i + 0.5) * unit - span / 2;
          const height = Math.min(underside(pos(x - unit / 2)), underside(pos(x + unit / 2))) - 2.4;
          if (height > 0)
            profile(pos(x), unit - 0.014, height, 0.035, 2.4 + height / 2, trimColour, 0.023);
        }
      }
      const width = span / n - 0.16;
      for (let i = 0; i < n; i++) {
        const at = pos(((i + 0.5) * span) / n - span / 2);
        profile(at, width + 0.15, 2.4, 0.05, 1.2, trimColour, 0.018);
        profile(at, width, 2.31, 0.03, 1.155, '#635e59', 0.031);
        const panels = house.garage?.panels ?? 5,
          unit = 2.28 / panels;
        for (let k = 0; k < panels; k++)
          profile(
            at,
            width - 0.06,
            unit - 0.022,
            0.025,
            0.012 + unit * (k + 0.5),
            house.garage?.doorColour ?? trimColour,
            0.05,
          );
      }
    }
  }

  const glassMat = new THREE.MeshStandardMaterial({
    color: '#77797b',
    roughness: 0.2,
    metalness: 0.1,
  });
  // A view-dependent sky reflection works in the still renderer too (no HDR map).
  glassMat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `vec3 ray=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
 float sky=smoothstep(-.12,.18,ray.y+.012*sin(42.*ray.x));
 float fresnel=pow(1.-abs(dot(normalize(vViewPosition),normal)),3.);
 outgoingLight=outgoingLight*.18+mix(vec3(.082,.082,.079),vec3(.205,.235,.265),sky)+.18*fresnel;
 #include <opaque_fragment>`,
    );
  };
  // 5 cm header, 14 cm clear wall and the exposed rafter below the soffit.
  const headGap = 0.19 + (spacing ? 0.13 : 0);
  const opening = (
    at: Vec2,
    w: number,
    h: number,
    y0: number,
    m: THREE.Material,
    name: string,
    frame = trimColour,
    bay = false,
    panes?: House['windows'][number]['panes'],
    follow = false,
  ) => {
    const e = nearestEdge(fp, at);
    const q: Vec2 = [e.a[0] + e.dir[0] * e.t, e.a[1] + e.dir[1] * e.t];
    // A clerestory crossing the ridge needs a third head vertex, not a
    // single chord cutting straight across the point.
    const dx = face.across(e.dir);
    const cross = follow && peaked && Math.abs(dx) > 1e-6 ? (peak - face.across(q)) / dx : Infinity;
    const split = Math.abs(cross) < w / 2 - 1e-6;
    const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, bay ? 0.67 : 0.08, split ? 2 : 1), m);
    box.position.set(
      q[0] + e.normal[0] * (bay ? 0.31 : 0.03),
      y0 + h / 2,
      q[1] + e.normal[1] * (bay ? 0.31 : 0.03),
    );
    box.rotation.y = -Math.atan2(e.dir[1], e.dir[0]);
    box.name = name;
    const shift = (x: number): Vec2 => [q[0] + x * e.dir[0], q[1] + x * e.dir[1]];
    const door = name.startsWith('door:');
    const jamb = door ? 0.075 : 0.05;
    const out = bay ? 0.66 : door ? 0.08 : 0.057;
    const lift = (x: number) => (follow ? Math.max(0.1, underside(shift(x)) - y0 - headGap) : h);
    const left = lift(-w / 2),
      right = lift(w / 2);
    if (follow) {
      const pos = box.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        if (split && pos.getX(i) === 0) pos.setX(i, cross);
        if (pos.getY(i) > 0) pos.setY(i, lift(pos.getX(i)) - h / 2);
      }
      pos.needsUpdate = true;
    }
    if (door) {
      const porch = house.step === 'porch';
      profile(
        q,
        porch ? 4 : w + 0.56,
        0.16,
        porch ? 1.8 : 0.9,
        0.08,
        '#bdb2a0',
        porch ? 0.9 : 0.45,
      );
      if (porch) {
        profile(q, 4.25, 0.17, 2, 2.5, look.roof, 1);
        for (const side of [-1, 1]) {
          profile(shift(side * 1.82), 0.21, 2.42, 0.21, 1.21, frame, 1.65);
          profile(shift(side * 1.82), 0.39, 0.86, 0.39, 0.43, look.wall, 1.65);
        }
      }
      profile(shift(0.32), 0.07, 0.14, 0.09, 1, '#cba469', 0.1);
    } else {
      // Recess shadow behind the casing keeps light trim legible on white brick.
      if (!follow && !bay && name.startsWith('window:'))
        profile(q, w + 0.12, h + 0.11, 0.02, y0 + h / 2, '#807b72', 0.021);
      profile(q, w + 0.12, 0.055, bay ? 0.85 : 0.14, y0, frame, bay ? 0.38 : 0.06);
      if (panes === 'slider' || panes === 'grid')
        profile(q, 0.055, lift(0), 0.08, y0 + lift(0) / 2, frame, out);
      if (panes === 'stacked' || panes === 'grid')
        profile(q, w, 0.05, 0.07, y0 + Math.min(left, right) / 2, frame, out);
      if (!panes && h > 1) {
        if (w > 1.75) {
          for (const side of [-1, 1])
            profile(shift(side * w * 0.31), 0.048, h, 0.08, y0 + h / 2, frame, out);
        } else profile(q, w, 0.05, 0.07, y0 + h * 0.55, frame, out);
      }
    }
    const head = (a: number, b: number) => {
      const slope = b > a ? (lift(b) - lift(a)) / (b - a) : 0;
      const start = a === cross ? a : a - jamb,
        end = b === cross ? b : b + jamb;
      const middle = (start + end) / 2;
      profile(
        shift(middle),
        end - start,
        door ? 0.09 : jamb,
        bay ? 0.8 : door ? 0.16 : 0.1,
        y0 + lift(a) + slope * (middle - a) + (door ? 0.04 : jamb / 2),
        frame,
        bay ? 0.35 : 0.06,
      );
      // Shear the header so its ends stay vertical at a ridge joint.
      if (follow && scenery && b > a) profiles.at(-1)!.matrix.elements[1] = slope * (end - start);
    };
    if (split) {
      head(-w / 2, cross);
      head(cross, w / 2);
    } else head(-w / 2, w / 2);
    for (const side of [-1, 1])
      profile(
        shift((side * (w + jamb)) / 2),
        jamb,
        lift((side * w) / 2),
        door ? 0.125 : 0.1,
        y0 + lift((side * w) / 2) / 2,
        frame,
        out,
      );
    g.add(box);
  };
  for (const d of house.doors) {
    const w = d.width ?? 0.9;
    opening(d.at, w, 2.05, 0, mat(d.colour ?? '#5b3b2a'), `door:${d.id}`);
    // Anchor to this door's wall, independent of polygon winding. Keep the
    // whole backing plate on that wall even after shortening the footprint.
    const edge = nearestEdge(fp, d.at);
    const right: Vec2 = [edge.normal[1], -edge.normal[0]];
    const sign = Math.sign(right[0] * edge.dir[0] + right[1] * edge.dir[1]);
    for (const f of d.fixtures ?? []) {
      const ink = f.colour ?? '#191919';
      const vertical = f.orientation !== 'horizontal';
      const half =
        f.kind === 'number-plate' ? (vertical ? 0.12 : 0.28) : f.kind === 'mailbox' ? 0.23 : 0.14;
      if (edge.len < 2 * half) continue;
      const t = THREE.MathUtils.clamp(edge.t + sign * f.offset, half, edge.len - half);
      const part = (
        x: number,
        y: number,
        width: number,
        height: number,
        depth: number,
        out: number,
        color = ink,
      ) => {
        const u = t + sign * x;
        profile(
          [edge.a[0] + u * edge.dir[0], edge.a[1] + u * edge.dir[1]],
          width,
          height,
          depth,
          y,
          color,
          out,
        );
      };
      if (f.kind === 'number-plate') {
        if (vertical) part(0, 1.07, 0.24, 2.14, 0.09, 0.04, trimColour);
        const front = vertical ? 0.12 : 0.04;
        part(0, 1.48, vertical ? 0.18 : 0.56, vertical ? 0.56 : 0.2, 0.045, front - 0.0225);
        // Sample digits only. Never collect or reproduce an address.
        const text =
          new THREE.Color(ink).getHSL({ h: 0, s: 0, l: 0 }).l > 0.55 ? '#181818' : '#fffdf4';
        // Screen-right along the facade and world-up, even for a stacked plate.
        // A centred stem with a top flag distinguishes 1 from a sideways dash.
        ['', 'abged', 'abgcd'].forEach((segments, i) => {
          const x = vertical ? 0 : (i - 1) * 0.165,
            y = 1.48 + (vertical ? (1 - i) * 0.18 : 0);
          if (!i) {
            part(x + 0.009, y, 0.03, 0.15, 0.01, front + 0.004, text);
            part(x - 0.014, y + 0.061, 0.058, 0.028, 0.01, front + 0.004, text);
          }
          for (const bar of segments) {
            const flat = 'agd'.includes(bar);
            part(
              x + (flat ? 0 : 'bc'.includes(bar) ? 0.044 : -0.044),
              y + (flat ? (1 - 'agd'.indexOf(bar)) * 0.06 : 'bf'.includes(bar) ? 0.03 : -0.03),
              flat ? 0.116 : 0.028,
              flat ? 0.028 : 0.065,
              0.01,
              front + 0.004,
              text,
            );
          }
        });
      } else if (f.kind === 'mailbox') {
        part(0, 1.13, 0.42, 0.31, 0.14, 0.068);
        part(0, 1.3, 0.46, 0.045, 0.18, 0.089);
        part(0, 1.215, 0.3, 0.025, 0.012, 0.14, '#948d80');
      } else if (f.kind === 'lantern') {
        part(0, 1.78, 0.13, 0.28, 0.14, 0.065);
        part(0, 1.78, 0.19, 0.29, 0.17, 0.19, '#fff0ce');
        for (const side of [-1, 1]) {
          part(side * 0.1, 1.78, 0.026, 0.3, 0.2, 0.19);
          part(0, 1.78 + side * 0.17, 0.265, 0.055, 0.25, 0.19);
        }
        part(0, 2.0, 0.15, 0.05, 0.15, 0.19);
      } else {
        part(0, 1.8, 0.17, 0.4, 0.14, 0.068);
        part(0, 1.8, 0.115, 0.21, 0.02, 0.145, '#fff0ce');
      }
    }
    if (d.sidelight) {
      const { dir } = nearestEdge(fp, d.at);
      opening(
        [d.at[0] + dir[0] * (w / 2 + 0.25), d.at[1] + dir[1] * (w / 2 + 0.25)],
        0.27,
        1.74,
        0.27,
        glassMat,
        'sidelight',
      );
    }
  }
  const windows: House['windows'] =
    house.windows.length || !scenery ? house.windows : autoWindows(house);
  for (const w of windows) {
    const high = w.kind === 'clerestory';
    const large = w.kind === 'picture' || w.kind === 'bay';
    const sill = w.sill ?? (high ? 2.2 : large ? 0.55 : 0.8);
    const follow = high && w.followRoof;
    if (sill >= (follow ? underside(w.at) - headGap : wallH)) continue;
    const width = w.width ?? (large ? 2.25 : 1.15);
    if (
      garage &&
      sill < 2.4 &&
      Math.hypot(w.at[0] - garage.pos(0)[0], w.at[1] - garage.pos(0)[1]) < (garage.span + width) / 2
    )
      continue;
    opening(
      w.at,
      width,
      follow
        ? underside(w.at) - sill - headGap
        : Math.min(wallH - sill, w.height ?? (high ? 0.38 : large ? 1.58 : 1.35)),
      sill,
      glassMat,
      `window:${w.id}`,
      w.frameColour,
      w.kind === 'bay',
      w.panes,
      follow,
    );
  }
  if (profiles.length) {
    const trim = new THREE.InstancedMesh(new THREE.BoxGeometry(), mat('#ffffff'), profiles.length);
    profiles.forEach(({ matrix, color }, i) => {
      trim.setMatrixAt(i, matrix);
      trim.setColorAt(i, new THREE.Color(color));
    });
    if (whiteBrick(look)) balancePaint(trim.material);
    trim.name = 'estimated-trim';
    trim.userData.picks = profiles.map(() => ({ kind: 'house', itemId: 'house' }));
    trim.receiveShadow = true;
    g.add(trim);
  }
  g.traverse((m) => (m.userData.pick = { kind: 'house', itemId: 'house' } satisfies PickInfo));
  return g;
}

/** Deterministic jittered-grid positions inside a polygon, thinned to at most `max`. */
export function samplePositions(
  poly: Vec2[],
  spacing: number,
  max: number,
  seed: number,
  organic = false,
): Vec2[] {
  const shape = shapeOf(poly);
  const [x0, y0, x1, y1] = bbox(poly);
  const rng = createRng(seed);
  const pts: Vec2[] = [];
  for (let y = y0 + spacing / 2; y < y1; y += spacing) {
    const shift = rng.range(-0.24, 0.24) * spacing;
    for (let x = x0 + spacing / 2; x < x1; x += spacing) {
      const q: Vec2 = [
        x + shift + rng.range(-0.25, 0.25) * spacing,
        y + rng.range(-0.41, 0.41) * spacing,
      ];
      if (contains(shape, q)) pts.push(q);
    }
  }
  // Uniform strides through rows can alias into stripes at the instance cap.
  // Stratify by sequence and vary the selected index within each stratum.
  if (organic && pts.length > max) {
    const stride = pts.length / max;
    return Array.from(
      { length: max },
      (_, i) => pts[rng.int(Math.floor(i * stride), Math.floor((i + 1) * stride) - 1)]!,
    );
  }
  if (pts.length <= max) return pts;
  const step = pts.length / max;
  return Array.from({ length: max }, (_, i) => pts[Math.floor(i * step)]!);
}

// Relax the jittered roots toward uncovered soil, without snapping them back
// onto rows. A small local stencil keeps the cost bounded for large matrices.
function spaceDropseed(points: Vec2[], polygon: Vec2[], spacing: number) {
  const shape = shapeOf(polygon);
  // Bend rows into shallow waves before relaxing crowded pairs. Use the
  // same displacement field in adjacent patches and at every age.
  points = points.map(([x, y]) => {
    const shifted: Vec2 = [
      x + spacing * 0.29 * Math.sin(2.7 * y + x),
      y + spacing * 0.27 * Math.sin(3.1 * x - y),
    ];
    return contains(shape, shifted) ? shifted : [x, y];
  });
  for (let pass = 0; pass < 3; pass++) {
    const cells = new Map<number, Vec2[]>();
    const key = (x: number, y: number) => Math.floor(x / spacing) * 65536 + Math.floor(y / spacing);
    for (const p of points) {
      const k = key(...p);
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k)!.push(p);
    }
    points = points.map(([x, y]) => {
      let dx = 0,
        dy = 0;
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          for (const [u, v] of cells.get(key(x + i * spacing, y + j * spacing)) ?? []) {
            const d = Math.hypot(x - u, y - v);
            if (d > 0 && d < spacing) {
              const force = (0.38 * (spacing - d)) / d;
              dx += (x - u) * force;
              dy += (y - v) * force;
            }
          }
        }
      // A relaxed row can still leave a whole skirt missing at the rim.
      // Pull an existing crown towards an uncovered edge, never add a plant.
      if (pass === 2) {
        const edge = nearestEdge(polygon, [x, y]);
        if (edge.dist > spacing * 0.48 && edge.dist < spacing * 1.35) {
          const [nx, nz] = edge.normal;
          const u = x + nx * edge.dist,
            v = y + nz * edge.dist;
          let open = true;
          for (let i = -1; i <= 1; i++)
            for (let j = -1; j <= 1; j++)
              for (const [a, b] of cells.get(key(u + i * spacing, v + j * spacing)) ?? [])
                if ((a !== x || b !== y) && Math.hypot(a - u, b - v) < spacing * 0.74) open = false;
          if (open) {
            const shift = Math.min(spacing * 0.5, edge.dist - spacing * 0.4);
            dx += nx * shift;
            dy += nz * shift;
          }
        }
      }
      const next: Vec2 = [x + dx, y + dy];
      return contains(shape, next) ? next : [x, y];
    });
  }
  return points;
}

interface Proto {
  detail?: THREE.Mesh;
  object: THREE.Object3D;
  tris: number;
  /** Mesh parts with their transform relative to the prototype root (for instancing). */
  parts: {
    geometry: THREE.BufferGeometry;
    material: THREE.Material | THREE.Material[];
    rel: THREE.Matrix4;
  }[];
  /** Cheap stand-in for far away woody plants. */
  far?: THREE.Object3D;
  height: number;
  spread: number;
}

/** Build the whole yard. Returns the group, stats and the pickable roots. */
export function buildYard(
  project: Project,
  species: Species[],
  objectTypes: ObjectType[],
  opts: BuildOptions,
): { group: THREE.Group; stats: BuildStats } {
  const byId = new Map(species.map((s) => [s.id, s]));
  // Agent stills supply a coarse season as well as the requested month.
  const season =
    opts.month === 9
      ? 'september'
      : opts.month === 11
        ? 'november'
        : opts.month === 3
          ? 'march'
          : (opts.season ?? 'summer');
  const month = opts.month ?? MONTH[season];
  const age = opts.age ?? 'year3';
  const q: Quality = {
    ...(opts.quality ?? QUALITY.high),
    ...(opts.maxPerItem ? { maxPerItem: opts.maxPerItem } : {}),
    ...(opts.maxPerMatrix ? { maxPerMatrix: opts.maxPerMatrix } : {}),
    ...(opts.triangleBudget ? { triangleBudget: opts.triangleBudget } : {}),
  };
  const day = SEASON_DAY[season];
  // Only horizontal ground surfaces. Winter represents January in this view.
  const colours =
    opts.snow && season === 'winter'
      ? { lot: '#e6e8ea', lawn: '#dedfdb', bed: '#d2cfca' }
      : GROUND_COLOURS[season];
  const group = new THREE.Group();
  group.name = 'yard';
  const site = project.site;
  const extrasUsed: string[] = [];
  const pick = (o: THREE.Object3D, info: PickInfo) => {
    o.traverse((m) => {
      m.userData.pick = info;
      const im = m as THREE.InstancedMesh;
      if (im.isInstancedMesh && !im.userData.picks)
        im.userData.picks = Array.from({ length: im.count }, () => info);
    });
    return o;
  };

  const neutral = mat(
    site.defaults.noCare && !(opts.snow && season === 'winter') ? '#c5bba9' : colours.lot,
  );
  const grain = createRng(417);
  // In January let broad patches survive minification, not just pixel grain.
  const winter = season === 'winter';
  const pixels = new Uint8Array(64 * 64 * 4);
  for (let i = 0; i < pixels.length; i += 4) {
    const u = (((i / 4) % 64) * Math.PI) / 32,
      v = (Math.floor(i / 256) * Math.PI) / 32;
    const shade = winter ? 225 + 13 * Math.sin(u + Math.sin(2 * v)) + 9 * Math.cos(2 * u - v) : 244;
    pixels.fill(Math.min(255, shade + grain.next() * 11), i, i + 3);
    pixels[i + 3] = 255;
  }
  const map = new THREE.DataTexture(pixels, 64, 64);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  if (winter) map.repeat.set(0.11, 0.14);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.userData.meadow = true;
  map.needsUpdate = true;
  neutral.map = map;
  group.add(pick(flatShape(site.lot, 0, neutral), { kind: 'lot', itemId: 'lot' }));
  if (site.rightOfWay)
    group.add(
      flatShape(
        site.rightOfWay,
        0.005,
        Object.assign(mat(winter && opts.snow ? colours.lot : '#a9a799'), { map }),
      ),
    );
  for (const h of site.hardscape)
    group.add(
      pick(
        h.kind === 'walk' && !/sidewalk/i.test(h.id)
          ? limestone(
              h.polygon,
              project.id === 'demo-prairie' &&
                (h.id === 'meadow' || h.id === 'front') &&
                h.polygon.length === 50,
            )
          : flatShape(
              h.polygon,
              0.02,
              Object.assign(
                mat(
                  h.kind === 'street'
                    ? '#575b5f'
                    : h.kind === 'walk'
                      ? '#c5c4bf'
                      : h.kind === 'drive'
                        ? '#9a9a96'
                        : '#c8c2b4',
                ),
                { name: 'paving' },
              ),
            ),
        {
          kind: 'hardscape',
          itemId: h.id,
        },
      ),
    );
  // a raised curb along the road edge where a street is drawn
  const edge = site.roadEdge;
  if (edge && edge.length > 1 && site.hardscape.some((h) => h.kind === 'street'))
    for (let i = 0; i + 1 < edge.length; i++) {
      const [a, b] = [edge[i]!, edge[i + 1]!];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nx = (-(b[1] - a[1]) / len) * 0.08;
      const ny = ((b[0] - a[0]) / len) * 0.08;
      group.add(
        prism(
          [
            [a[0] - nx, a[1] - ny],
            [b[0] - nx, b[1] - ny],
            [b[0] + nx, b[1] + ny],
            [a[0] + nx, a[1] + ny],
          ],
          0.12,
          mat('#d6d1c6'),
        ),
      );
    }
  for (const l of project.planting.lawn) {
    // Keep the surveyed edge, but break up the flat wedge of turf at eye level.
    const turf = mat(colours.lawn);
    turf.color.lerp(new THREE.Color(colours.bed), 0.58);
    turf.onBeforeCompile = (shader) => {
      shader.vertexShader =
        'varying vec2 turfPos;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
      turfPos=(modelMatrix*vec4(position,1.)).xz;`,
        );
      shader.fragmentShader =
        'varying vec2 turfPos;\n' +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>
      vec2 cell=floor(turfPos*vec2(120.,65.));
      float grain=fract(52.982*fract(dot(cell,vec2(.06711,.00584))));
      diffuseColor.rgb*=.93+.07*sin(7.*turfPos.x+sin(5.*turfPos.y))+.44*(grain-.5)*(1.-smoothstep(3.,10.,length(vViewPosition)));`,
        );
    };
    group.add(pick(flatShape(l.polygon, 0.01, turf), { kind: 'lawn', itemId: l.id }));
  }
  const soil = mulch(colours.bed, 0, !(winter && opts.snow));
  if (winter) soil.aoMap = map;
  let peat: typeof soil | undefined;
  for (const b of project.planting.beds) {
    // A narrow bevel follows the actual plan vertices, not the planting grid.
    const edge = new THREE.Shape(b.polygon.map(([x, z]) => new THREE.Vector2(x, z)));
    const rim = new THREE.ExtrudeGeometry(edge, {
      depth: 0.009,
      bevelSize: 0.018,
      bevelThickness: 0.004,
      bevelSegments: 1,
    });
    rim.rotateX(Math.PI / 2);
    rim.translate(0, 0.01, 0);
    group.add(pick(new THREE.Mesh(rim, soil), { kind: 'bed', itemId: b.id }));
    group.add(
      pick(
        flatShape(
          b.polygon,
          0.015,
          b.id.startsWith('try-bog-') ? (peat ??= mulch('#46372c')) : soil,
        ),
        { kind: 'bed', itemId: b.id },
      ),
    );
  }
  for (const r of project.planting.rainGardens)
    group.add(pick(flatShape(r.polygon, 0.016, mat('#4f5f6b')), { kind: 'rain', itemId: r.id }));
  for (const p of project.planting.paths)
    group.add(pick(gardenPath(p), { kind: 'path', itemId: p.id }));
  if (site.house) group.add(buildHouse(site.house, opts.houseHeight, opts.scenery));

  // ---- plants ----
  const protos = new Map<string, Proto>();
  const proxies = new Set<string>();
  const usedTris = new Map<string, number>();
  const nSpecies = Math.max(
    1,
    new Set(
      [
        ...project.planting.drifts,
        ...project.planting.matrix,
        ...project.planting.scatter,
        ...project.planting.plants,
        ...project.planting.woody,
      ].map((x) => x.speciesId),
    ).size + site.existingTrees.length,
  );
  const singles = [...project.planting.plants, ...project.planting.woody];
  const compactCrowns = new Map<Proto, THREE.Object3D>();
  const perSpecies = q.triangleBudget / nSpecies;
  let thinned = 0;
  let triangles = 0;
  let drawn = 0;
  let woodyLods = 0;
  let carpets = 0;
  let vines = 0;

  const proto = (
    s: Species,
    height: number,
    diameter?: number,
    recipe?: GardenRecipe,
    sparse = false,
  ): Proto => {
    const woody = !recipe && isWoody(s);
    const shape = growth(s, recipe?.annual ? 'mature' : age);
    if (recipe) {
      height = diameter ? height : shape.height;
      if (recipe.form === 'runner') height = Math.min(0.55, height);
      if (recipe.form === 'espalier') height = Math.min(2.4, height);
    }
    const spread = diameter ?? shape.width;
    const shoots = diameter === undefined ? shape.shoots : 1;
    const key = `${s.id}@${height}:${spread}:${recipe?.form}:${sparse}`;
    const hit = protos.get(key);
    if (hit) return hit;
    const model = opts.specimenIds?.get(s.id);
    const specimenModel = model ? { ...s, id: model } : s;
    const dropseed = s.id === 'prairie-dropseed' && !recipe;
    const plant = recipe
      ? gardenMesh(recipe, MONTH[season], height, spread)
      : specimen(
          specimenModel,
          month,
          dropseed ? height : height * seasonLook(s, season, month).height,
          spread,
          false,
          sparse ? shoots * 0.74 : shoots,
          undefined,
          age,
          !!model,
        );
    if (plant) {
      const distant = woody
        ? specimen(specimenModel, month, height, spread, true, shoots, undefined, age, !!model)!
        : cutout(plant);
      const veil = dropseed ? distant.children[0] : undefined;
      const object = new THREE.Group();
      object.name = `plant:${s.id}`;
      object.add(plant);
      plant.castShadow = plant.receiveShadow = q.shadows;
      distant.castShadow = distant.receiveShadow = q.shadows;
      const p: Proto = {
        object,
        far: woody ? distant : undefined,
        // Use the same projected fountain at all distances, never swap part
        // of a drift to a different silhouette at the detail budget boundary.
        detail: dropseed ? undefined : plant,
        height,
        spread,
        tris: woody ? countTriangles(distant) : dropseed ? (veil ? 16 : 12) : 6,
        parts: [
          { geometry: distant.geometry, material: distant.material, rel: new THREE.Matrix4() },
        ],
      };
      if (veil instanceof THREE.Mesh)
        p.parts.push({
          geometry: veil.geometry,
          material: veil.material,
          rel: new THREE.Matrix4(),
        });
      protos.set(key, p);
      return p;
    }
    const choice = presetFor(s);
    if (choice.proxy) proxies.add(s.id);
    // Proxy woody presets may have only a single tinted canopy. Keep the
    // proxy label, but build a branching crown at the measured size.
    if (woody && choice.proxy && s.form.kind !== 'vine') {
      const crown = farCrown(s, height, spread, season, month, age);
      const mesh = crown.children[0] as THREE.Mesh;
      crown.updateMatrixWorld();
      const p: Proto = {
        object: crown,
        far: crown,
        tris: countTriangles(crown),
        height,
        spread,
        parts: [
          { geometry: mesh.geometry, material: mesh.material, rel: mesh.matrixWorld.clone() },
        ],
      };
      protos.set(key, p);
      return p;
    }
    const meadow =
      !woody && s.form.kind === 'flower'
        ? meadowPlant(s, season, height, hashString(s.id), spread, shoots)
        : null;
    const made = meadow ?? opts.createPlant(choice.preset, hashString(s.id) % 1000, { day, woody });
    // Re-parent into a plain Group: TreeGen's Group subclass regenerates a default tree
    // when cloned (Object3D.clone calls its constructor), which is slow and wrong.
    const raw = new THREE.Group();
    made.updateMatrix();
    raw.applyMatrix4(made.matrix);
    for (const child of [...made.children]) raw.add(child);
    if ((made as THREE.Mesh).isMesh) raw.add(made);
    // soften alpha-tested card edges with MSAA instead of hard, shimmering cut-outs
    raw.traverse((m) => {
      const mesh = m as THREE.Mesh;
      if (!mesh.isMesh) return;
      for (const mm of [mesh.material].flat())
        if (mm.alphaTest > 0 && q.antialias) mm.alphaToCoverage = true;
    });
    const box = new THREE.Box3().setFromObject(raw);
    const h = Math.max(0.01, box.max.y - box.min.y);
    const look = seasonLook(s, season, month);
    const target = meadow ? h : height * look.height;
    raw.scale.multiplyScalar(target / h);
    raw.position.y -= box.min.y * (target / h);
    if (!meadow) {
      const tint = new THREE.Color(
        s.id === 'buttonbush' && month >= 5 && month <= 9 ? '#507340' : look.tint,
      );
      raw.traverse((m) => {
        const mesh = m as THREE.Mesh;
        if (!mesh.isMesh) return;
        // TreeGen cards bake multiple organs into one texture. Preserve luminance,
        // never a preset flower hue. Bark is a separate mesh.
        if (mesh.name === 'bark') return;
        if (woody && (look.bare || s.id === 'cotinus-coggygria')) {
          mesh.visible = false;
          return;
        }
        const tintOne = (mm: THREE.Material) => {
          const c = mm.clone() as THREE.MeshStandardMaterial;
          // Keep TreeGen's shader patches, then re-colour in the shader: a multiply can't turn
          // green leaves tan, so blend toward the season colour scaled by the texel's brightness.
          const orig = mm.onBeforeCompile;
          const key = mm.customProgramCacheKey();
          const v = `vec3(${tint.r.toFixed(4)},${tint.g.toFixed(4)},${tint.b.toFixed(4)})`;
          c.onBeforeCompile = (shader, renderer) => {
            orig.call(c, shader, renderer);
            shader.fragmentShader = shader.fragmentShader.replace(
              '#include <color_fragment>',
              `#include <color_fragment>
              { float fstgL = dot(diffuseColor.rgb, vec3(.2126,.7152,.0722));
                diffuseColor.rgb = mix(diffuseColor.rgb, ${v} * (.45 + 1.6 * fstgL), 1.0); }`,
            );
          };
          c.customProgramCacheKey = () => `${key}|season:${v}`;
          return c;
        };
        mesh.material = Array.isArray(mesh.material)
          ? mesh.material.map(tintOne)
          : tintOne(mesh.material);
      });
    }
    const wrap = new THREE.Group();
    wrap.add(raw);
    if (woody) {
      fitCrown(wrap, target, spread);
      dressCrown(wrap, s, month, target, age);
    }
    wrap.name = `plant:${s.id}`;
    wrap.updateMatrixWorld(true);
    const parts: Proto['parts'] = [];
    raw.traverse((m) => {
      const mesh = m as THREE.Mesh;
      if (mesh.isMesh && mesh.visible !== false && (mesh.geometry.index?.count ?? 1) > 0)
        parts.push({
          geometry: mesh.geometry,
          material: mesh.material,
          rel: mesh.matrixWorld.clone(),
        });
    });
    let far: THREE.Object3D | undefined;
    if (woody) far = farCrown(s, target, spread, season, month, age);
    const p: Proto = {
      object: wrap,
      tris: countTriangles(wrap),
      parts,
      far,
      height: target,
      spread,
    };
    protos.set(key, p);
    return p;
  };

  // herbaceous instances, batched per prototype
  const batches = new Map<Proto, { mats: THREE.Matrix4[]; picks: PickInfo[] }>();
  const budgetOk = (s: Species, tri: number) => {
    const used = usedTris.get(s.id) ?? 0;
    if (used > 0 && used + tri > perSpecies) {
      thinned++;
      return false;
    }
    usedTris.set(s.id, used + tri);
    triangles += tri;
    return true;
  };
  const tmpM = new THREE.Matrix4();
  const tmpQ = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const contacts: THREE.Matrix4[] = [];
  const plantAt = (
    s: Species,
    at: Vec2,
    height: number,
    seed: number,
    info: PickInfo,
    diameter?: number,
    rim?: number,
    dropseedBoundary?: Vec2[],
  ) => {
    if (s.id === 'trout-lily' && seasonLook(s, season, month).litter) return;
    // Area plantings need the same support lookup as individual creepers.
    // Keep the original area id for picking, not a synthetic plant id.
    if (s.id === 'virginia-creeper' && !opts.garden?.has(s.id)) {
      singles.push({ id: info.itemId, speciesId: s.id, at });
      return;
    }
    const garden = opts.garden?.get(s.id);
    const recipe: GardenRecipe | undefined =
      info.itemId.includes('-clip-') && diameter
        ? {
            form: 'hedge',
            annual: false,
            young: false,
            harvest: false,
            bloom: false,
            evergreen: true,
          }
        : garden?.form === 'orchard' && info.itemId.endsWith('-espalier')
          ? { ...garden, form: 'espalier' }
          : garden;
    const fixed =
      recipe && ['hedge', 'cone', 'espalier', 'trellis', 'arbour', 'tomato'].includes(recipe.form);
    // A second shared stem arrangement, not an extra mesh per plant.
    const sparse = s.id === 'wild-bergamot' && (seed & 1) === 1;
    const p = proto(s, height, diameter, recipe, sparse);
    // Keep the whole row or canopy on small devices. Budget a shared, spread-fitted
    // crown instead of losing all but the first few high-detail specimens.
    if (
      p.far &&
      (s.id === 'smooth-wild-rose' || s.id === 'pawpaw') &&
      singles.filter((item) => item.speciesId === s.id).length * p.tris > perSpecies
    ) {
      let compact = compactCrowns.get(p);
      if (!compact) {
        compact = p.detail ? farCrown(s, p.height, p.spread, season, month, age) : p.far;
        compactCrowns.set(p, compact);
      }
      if (!budgetOk(s, countTriangles(compact))) return;
      const crown = compact.clone();
      crown.position.set(at[0], 0, at[1]);
      crown.name = `plant:${s.id}`;
      pick(crown, info);
      group.add(crown);
      drawn++;
      return;
    }
    if (!budgetOk(s, p.tris)) return;
    const rng = createRng(seed);
    // Tilt only the outer row, using the bed rather than internal tile seams.
    const edge =
      s.id === 'prairie-dropseed' && dropseedBoundary
        ? nearestEdge(dropseedBoundary, at)
        : undefined;
    const feather = edge ? Math.max(0, 1 - edge.dist / s.size.spacing) : 0;
    const sc =
      s.id === 'prairie-dropseed'
        ? !fixed && (age === 'mature' || age === 'year3')
          ? rng.range(1.27, 1.64) + feather * rng.range(0.05, 0.36)
          : rng.range(1.02, 1.36)
        : s.id === 'wild-ginger'
          ? rng.range(0.99, 1.24)
          : isCarpetSpecies(s)
            ? rng.range(0.82, 1.18)
            : p.detail
              ? 1
              : rng.range(0.85, 1.15);
    const rot = fixed ? 0 : rng.next() * Math.PI * 2;
    // A bare stalk no longer shades the footprint of its summer leaves.
    const dormant = opts.field && season === 'winter' && !seasonLook(s, season, month).leaf;
    const radius = Math.max(0.046, p.spread * (isWoody(s) ? 0.19 : dormant ? 0.15 : 0.5));
    contacts.push(
      new THREE.Matrix4().makeScale(radius, 1, radius).setPosition(at[0], 0.023, at[1]),
    );
    drawn++;
    if (recipe || !isWoody(s)) {
      let b = batches.get(p);
      if (!b) batches.set(p, (b = { mats: [], picks: [] }));
      tmpQ.setFromAxisAngle(up, rot);
      if (s.id === 'prairie-dropseed')
        tmpQ.multiply(
          new THREE.Quaternion().setFromAxisAngle(
            new THREE.Vector3(1, 0, 0),
            rng.range(-0.17, 0.17),
          ),
        );
      if (edge && feather) {
        const [x, z] = edge.normal;
        tmpQ.premultiply(
          new THREE.Quaternion().setFromAxisAngle(
            new THREE.Vector3(z, 0, -x),
            rng.range(0.09, 0.36) * feather,
          ),
        );
      }
      const cone = s.id === 'orange-coneflower';
      const bergamot = s.id === 'wild-bergamot';
      const emergent =
        meadowPreview &&
        (s.id === 'culvers-root' || s.id === 'rattlesnake-master' || s.id === 'marsh-blazing-star');
      const width = emergent
        ? rng.range(0.68, 1)
        : cone
          ? rng.range(0.72, 0.88)
          : bergamot
            ? sc * rng.range(0.81, 1.13)
            : sc;
      if (!fixed && p.detail && !isCarpetSpecies(s))
        tmpQ.multiply(
          new THREE.Quaternion().setFromAxisAngle(
            new THREE.Vector3(1, 0, 0),
            rim !== undefined
              ? rng.range(-1, 1) * (0.09 + 0.16 * rim)
              : bergamot || emergent
                ? rng.range(-0.115, 0.115)
                : rng.range(-0.035, 0.035),
          ),
        );
      b.mats.push(
        new THREE.Matrix4().compose(
          new THREE.Vector3(at[0], 0, at[1]),
          tmpQ,
          new THREE.Vector3(
            width,
            fixed
              ? 1
              : s.id === 'prairie-dropseed'
                ? (rng.range(0.73, 1.01) + 0.12 * Math.sin(2.6 * at[0] + 1.7 * at[1])) *
                  (1 - rng.range(0.12, 0.48) * feather)
                : rim !== undefined
                  ? rng.range(0.75, 1) * (1 - 0.22 * rim)
                  : emergent
                    ? rng.range(0.64, 1)
                    : cone
                      ? rng.range(0.81, 0.99)
                      : p.detail
                        ? rng.range(0.82, 1)
                        : isCarpetSpecies(s)
                          ? 0.5 + 0.5 * sc
                          : sc,
            width,
          ),
        ),
      );
      b.picks.push(info);
      return;
    }
    const near = p.object.clone();
    const lod = new THREE.LOD();
    lod.addLevel(near, 0);
    if (p.far)
      lod.addLevel(
        p.far.clone(),
        p.detail ? p.height * 3 : Math.max(q.woodyLod, p.height * 2.2),
        0.12,
      );
    lod.position.set(at[0], 0, at[1]);

    lod.name = `plant:${s.id}`;
    pick(lod, info);
    for (const l of lod.levels) pick(l.object, info);
    // Shadow-only copies never change with camera LOD.
    if (q.shadows && p.far) {
      const caster = p.far.clone();
      caster.position.copy(lod.position);
      caster.traverse((o) => {
        o.layers.set(2);
        o.castShadow = true;
      });
      group.add(pick(caster, info));
    }
    group.add(lod);
    woodyLods++;
  };
  // Dormant corms have neither litter nor a contact shadow or pick target.
  const sp = (id: string) => {
    const s = byId.get(id);
    return s?.id === 'virginia-springbeauty' && !seasonLook(s, season, month).leaf ? undefined : s;
  };
  const H = (s: Species) => plantHeight(s, age);
  const patches: Patch[] = [];
  // Fallen straw carries through openings in established stands. Keep the
  // ground pickable, without planting new roots inside the forb drifts.
  const straw = new Map<string, ReturnType<typeof mulch>>();
  const fieldGround = (s: Species) => {
    if (!opts.field || season !== 'winter' || opts.snow || age === 'year1' || age === 'year2')
      return soil;
    const look = seasonLook(s, season, month);
    if (!look.standing) return soil;
    if (!straw.has(look.tint)) {
      const litter = mulch(look.tint, 0, true);
      litter.aoMap = map;
      // Wet litter picks up the darker soil beneath it rather than emitting light.
      litter.color.lerp(soil.color, 0.68);
      straw.set(look.tint, litter);
    }
    return straw.get(look.tint)!;
  };

  for (const d of project.planting.drifts) {
    const s = sp(d.speciesId);
    if (!s) continue;
    const seed = hashString(d.id);
    const limit =
      habitFor(s.id) && !isWoody(s)
        ? Math.min(d.count, CARPET_MAX[q.name])
        : Math.min(d.count, q.maxPerItem);
    let pts = samplePositions(
      d.polygon,
      s.size.spacing,
      limit,
      seed,
      s.id === 'virginia-springbeauty',
    );
    // A half-cell inset can miss narrow borders and small islands entirely.
    if (pts.length < limit && habitFor(s.id) && !isWoody(s)) {
      const [x, y, X, Y] = bbox(d.polygon),
        shape = shapeOf(d.polygon),
        rng = createRng(seed);
      for (let i = 0; i < limit * 32 && pts.length < limit; i++) {
        const q: Vec2 = [rng.range(x, X), rng.range(y, Y)];
        if (
          contains(shape, q) &&
          pts.every(
            ([a, b]) =>
              Math.hypot(a - q[0], b - q[1]) > s.size.spacing * (i < limit * 16 ? 0.54 : 0.25),
          )
        )
          pts.push(q);
      }
    }
    // Scatter only the visible crowns across internal seams. Keep roots in
    // the plan and never move a crown out onto the path.
    const island = project.planting.beds.find((b) => d.id.startsWith(b.id + '.tile'));
    if (s.id === 'prairie-dropseed') pts = spaceDropseed(pts, d.polygon, s.size.spacing);
    else if (island && !opts.field) {
      const inside = shapeOf(island.polygon),
        patch = shapeOf(d.polygon),
        rng = createRng(seed + 37);
      pts.forEach(([x, y], i) => {
        if (rng.next() > 0.52) return;
        const a = rng.range(0, 2 * Math.PI),
          r = rng.range(0.5, 1);
        const p: Vec2 = [x + r * Math.cos(a), y + r * Math.sin(a)];
        if (!contains(patch, p) && contains(inside, p)) pts[i] = p;
      });
    }
    const info: PickInfo = { kind: 'plant', itemId: d.id, speciesId: s.id };
    const extra = opts.extras?.drift?.({
      id: d.id,
      points: pts,
      species: s,
      height: H(s),
      season,
      seed,
      quality: q,
    });
    if (extra) {
      group.add(pick(extra, info));
      extrasUsed.push(`drift:${d.id}`);
      drawn += pts.length;
      continue;
    }
    if (
      opts.field &&
      island &&
      s.id !== 'prairie-dropseed' &&
      !hasUnderstory(s.id) &&
      isCarpetSpecies(s) &&
      !seasonLook(s, season, month).litter &&
      pts.length
    ) {
      patches.push({ id: d.id, polygon: d.polygon, species: s, points: pts, exclude: [] });
      group.add(pick(flatShape(d.polygon, 0.019, fieldGround(s)), info));
      continue;
    }
    pts.forEach((p, i) => {
      const rim = island ? Math.max(0, 1 - nearestEdge(d.polygon, p).dist / 0.55) : undefined;
      plantAt(s, p, H(s), seed + i, info, undefined, rim, island?.polygon ?? d.polygon);
    });
  }
  const accents = project.planting.scatter
    .filter((sc) => sc.id.startsWith('nocare.'))
    .flatMap((sc) => sc.points);
  let bunchBudget = Math.floor((q.triangleBudget * 0.38) / 70);
  const driftShapes = project.planting.drifts.map((d) => shapeOf(d.polygon));
  let undergrowth: ReturnType<typeof mulch> | undefined;
  for (const m of project.planting.matrix) {
    const s = sp(m.speciesId);
    if (!s) continue;
    const seed = hashString(m.id);
    const info: PickInfo = { kind: 'plant', itemId: m.id, speciesId: s.id };
    const extra = opts.extras?.matrix?.({
      id: m.id,
      polygon: m.polygon,
      species: s,
      height: H(s),
      season,
      seed,
      quality: q,
    });
    if (extra) {
      group.add(pick(extra, info));
      extrasUsed.push(`matrix:${m.id}`);
      continue;
    }
    if (
      m.id.startsWith('nocare.') &&
      age === 'mature' &&
      season === 'summer' &&
      isCarpetSpecies(s) &&
      s.id !== 'prairie-dropseed' &&
      !hasUnderstory(s.id)
    ) {
      group.add(
        pick(
          flatShape(m.polygon, 0.018, mulch(s.id === 'grays-sedge' ? '#34584c' : '#465735')),
          info,
        ),
      );
      const spacing = m.density ? 1 / Math.sqrt(m.density) : s.size.spacing;
      const roots = samplePositions(
        m.polygon,
        spacing,
        Math.min(bunchBudget, opts.maxPerMatrix ?? CARPET_MAX[q.name]),
        seed,
        true,
      ).filter(
        (pt) =>
          !driftShapes.some((t) => contains(t, pt)) &&
          !accents.some(([x, z]) => Math.hypot(x - pt[0], z - pt[1]) < spacing * 1.12),
      );
      if (roots.length) {
        const bunches = summerBunches(s, roots, H(s), seed);
        group.add(pick(bunches, info));
        drawn += roots.length;
        triangles += countTriangles(bunches);
        carpets++;
        bunchBudget -= roots.length;
      }
      continue;
    }
    // Tint the existing ground mesh without another layer or draw.
    let ground = isCarpetSpecies(s) ? fieldGround(s) : soil;
    if (
      m.id.startsWith('nocare.') &&
      age === 'mature' &&
      season === 'summer' &&
      !isCarpetSpecies(s)
    ) {
      const leaf = seasonLook(s, season, month).leaf;
      if (leaf) ground = mulch(leaf);
    }
    if (isCarpetSpecies(s) && age !== 'year1' && (season === 'summer' || season === 'september')) {
      const cover = age === 'year2' ? stock.year2.areaShare : 1;
      undergrowth ??= mulch(colours.bed, cover);
      ground = undergrowth;
    }
    // Between sparse detail cards, mature gravel islands were showing rust
    // mulch as the dominant colour. Use their July leaf swatch for low cover.
    if (
      m.id.includes('try-') &&
      ['prairie-alumroot', 'prairie-smoke', 'june-grass', 'little-bluestem'].includes(s.id) &&
      season === 'summer' &&
      age === 'mature'
    ) {
      const leaf = seasonLook(s, season, month).leaf;
      if (leaf) ground = mulch(leaf);
    }
    group.add(pick(flatShape(m.polygon, 0.018, ground), info));
    if (s.id === 'prairie-dropseed' || (isCarpetSpecies(s) && hasUnderstory(s.id))) {
      const spacing = m.density ? 1 / Math.sqrt(m.density) : s.size.spacing;
      const noCare = m.id.startsWith('nocare.');
      const roots = samplePositions(
        m.polygon,
        spacing,
        opts.maxPerMatrix ?? CARPET_MAX[q.name],
        seed,
        noCare,
      );
      const placed = s.id === 'prairie-dropseed' ? spaceDropseed(roots, m.polygon, spacing) : roots;
      placed
        .filter(
          (pt) =>
            !driftShapes.some((shape) => contains(shape, pt)) &&
            !(
              noCare && accents.some(([x, z]) => Math.hypot(x - pt[0], z - pt[1]) < spacing * 1.12)
            ),
        )
        .forEach((pt, i) => plantAt(s, pt, H(s), seed + i, info, undefined, undefined, m.polygon));
      carpets++;
      continue;
    }
    if (opts.field && isCarpetSpecies(s) && !seasonLook(s, season, month).litter) {
      const spacing = m.density ? 1 / Math.sqrt(m.density) : s.size.spacing;
      const points = samplePositions(
        m.polygon,
        spacing,
        CARPET_MAX[q.name],
        seed,
        m.id.startsWith('nocare.'),
      ).filter((p) => !driftShapes.some((t) => contains(t, p)));
      if (points.length) {
        patches.push({ id: m.id, polygon: m.polygon, species: s, points, exclude: driftShapes });
        continue;
      }
    }
    if (isCarpetSpecies(s) && !habitFor(s.id) && !seasonLook(s, season, month).litter) {
      const carpet = buildCarpet({
        growth: growth(s, age),
        bladeDetail: project.id === 'demo-prairie',
        polygon: m.polygon,
        // Matrix crowns can overhang, but must not grow through a drift's roots.
        exclude: driftShapes,
        species: s,
        height: H(s),
        season,
        seed,
        quality: q,
      });
      if (carpet) {
        group.add(pick(carpet, info));
        drawn += carpet.count;
        triangles += countTriangles(carpet);
        carpets++;
      }
      continue;
    }
    const spacing = m.density ? 1 / Math.sqrt(m.density) : s.size.spacing;
    const crowns = isCarpetSpecies(s);
    if (crowns) carpets++;
    // A full bed of flowers or ferns otherwise gets a handful of specimens
    // spread across the whole yard. Keep explicit caller limits intact.
    const limit =
      opts.maxPerMatrix ??
      (m.id.includes('try-') || m.id.startsWith('nocare.') ? q.maxPerMatrix * 10 : q.maxPerMatrix);
    samplePositions(
      m.polygon,
      spacing,
      crowns || (s.id === 'wild-ginger' && !opts.maxPerMatrix) ? CARPET_MAX[q.name] : limit,
      seed,
      m.id.startsWith('nocare.'),
    )
      .filter((p) => !driftShapes.some((t) => contains(t, p)))
      .forEach((p, i) => plantAt(s, p, H(s), seed + i, info));
  }
  if (opts.field)
    fields(patches, age, season, q.name, opts.field).forEach((mesh, i) => {
      const patch = patches[i]!;
      group.add(pick(mesh, { kind: 'plant', itemId: patch.id, speciesId: patch.species.id }));
      drawn += patch.points.length;
      triangles += countTriangles(mesh);
      carpets++;
    });
  for (const sc of project.planting.scatter) {
    const s = sp(sc.speciesId);
    if (!s) continue;
    const info: PickInfo = { kind: 'plant', itemId: sc.id, speciesId: s.id };
    // Prairie smoke flowers in spring. By July it carries silvery pink plumes
    // (UW Extension, linked from the care profile), not another flush of bloom.
    const plume = s.id === 'prairie-smoke' && season === 'summer';
    const milkweed = s.id === 'swamp-milkweed';
    const flowering =
      (milkweed || s.id === 'wild-geranium' || s.id === 'prairie-smoke') &&
      s.bloom.months.includes(month);
    if (sc.id.startsWith('nocare.') && age === 'mature' && (plume || flowering)) {
      // Group small flowers into visible masses at whole-lot scale. Keep the
      // top inside mature plant height and share the scatter pick target.
      const radius = milkweed ? 0.16 : 0.073;
      const depth = plume ? 0.09 : milkweed ? 0.11 : 0.033;
      const points = sc.points.slice(0, q.maxPerItem);
      const heads = new THREE.InstancedMesh(
        new THREE.OctahedronGeometry(1),
        new THREE.MeshBasicMaterial({
          toneMapped: false,
          color: plume ? 0xf2b4b7 : s.bloom.colour,
        }),
        points.length * 3,
      );
      heads.name = `${s.id}:${plume ? 'plumes' : 'flowers'}`;
      points.forEach(([x, z], i) => {
        for (let j = 0; j < 3; j++) {
          const a = i * 2.4 + j * 2.094;
          heads.setMatrixAt(
            i * 3 + j,
            new THREE.Matrix4()
              .makeScale(radius, depth, radius)
              .setPosition(
                x + radius * Math.cos(a),
                H(s) - depth - j * 0.016,
                z + radius * Math.sin(a),
              ),
          );
        }
      });
      group.add(pick(heads, info));
      triangles += countTriangles(heads);
    }
    sc.points
      .slice(0, habitFor(s.id) && !isWoody(s) ? CARPET_MAX[q.name] : q.maxPerItem)
      .forEach((p, i) => plantAt(s, p, H(s), hashString(sc.id) + i, info));
  }
  const types = new Map(objectTypes.map((o) => [o.id, o]));
  const supports = project.objects
    .map((o) => ({ o, t: types.get(o.typeId) }))
    .filter(
      (x) =>
        x.t &&
        (x.t.id === 'fence' || x.t.render.primitive === 'box') &&
        x.t.footprint.height >= 0.9,
    );

  const houseH = opts.houseHeight ?? 6;
  /** A vine climbs the nearest fence/screen, else a house wall within 2 m, else sprawls. */
  const vineOn = (
    s: Species,
    pl: { id: string; at: Vec2 },
    support: { o: Project['objects'][number]; t: ObjectType } | null,
  ): THREE.Object3D => {
    const seed = hashString(pl.id);
    const spread = growth(s, age).width;
    const h = H(s);
    if (support) {
      const size = objectSize(support.o, support.t);
      const r = support.o.rotation;
      const dir: Vec2 = [Math.cos(r), -Math.sin(r)];
      const nrm: Vec2 = [-dir[1], dir[0]];
      const rel: Vec2 = [pl.at[0] - support.o.at[0], pl.at[1] - support.o.at[1]];
      const side = rel[0] * nrm[0] + rel[1] * nrm[1] >= 0 ? 1 : -1;
      const w = Math.min(size.width, Math.max(2, (spread || 2) * 1.2));
      const along = Math.max(
        -size.width / 2 + w / 2,
        Math.min(size.width / 2 - w / 2, rel[0] * dir[0] + rel[1] * dir[1]),
      );
      const frame: VineFrame = {
        at: [support.o.at[0] + dir[0] * along, support.o.at[1] + dir[1] * along],
        dir,
        normal: [nrm[0] * side, nrm[1] * side],
        offset: Math.max(0.05, size.depth / 2 + 0.02),
        through: Math.max(0.06, size.depth + 0.04),
      };
      return buildVine({
        species: s,
        width: w,
        height: Math.min(h, size.height + 0.3),
        season,
        seed,
        frame,
        quality: q,
      });
    }
    const fp = site.house?.footprint;
    if (fp) {
      const e = nearestEdge(fp, pl.at);
      if (e.dist < 2) {
        const w = Math.min(e.len, Math.max(1.2, spread || 2));
        const t = Math.max(w / 2, Math.min(e.len - w / 2, e.t));
        const H0 = site.house?.height ?? houseH;
        const wallH = H0 > 4.5 ? Math.max(2.6, H0 * 0.58) : H0;
        return buildVine({
          species: s,
          width: w,
          height: Math.min(h, wallH * 0.9),
          season,
          seed,
          frame: {
            at: [e.a[0] + e.dir[0] * t, e.a[1] + e.dir[1] * t],
            dir: e.dir,
            normal: e.normal,
            offset: 0.02,
          },
          quality: q,
        });
      }
    }
    return buildVineSprawl({
      species: s,
      at: pl.at,
      radius: Math.max(0.5, (spread || 1.5) / 2),
      season,
      seed,
      quality: q,
    });
  };
  for (const pl of singles) {
    const s = sp(pl.speciesId);
    if (!s) continue;
    const info: PickInfo = { kind: 'plant', itemId: pl.id, speciesId: s.id };
    // Generated hedge plants carry a maintained diameter. Keep the individual
    // plant pickable, including after save and reload.
    if (
      'crownDiameter' in pl &&
      typeof pl.crownDiameter === 'number' &&
      s.form.kind === 'shrub' &&
      pl.id.includes('-clip-')
    ) {
      const size = pl.crownDiameter;
      const h = Math.min(s.size.height, size * 0.78);
      const diameter = Math.min(size, growth(s, age).width);
      plantAt(s, pl.at, Math.min(h, diameter * 0.78), hashString(pl.id), info, diameter);
      continue;
    }
    if (s.form.kind === 'vine' && !opts.garden?.has(s.id)) {
      const near = supports
        .map(({ o, t }) => ({ o, t: t!, d: Math.hypot(o.at[0] - pl.at[0], o.at[1] - pl.at[1]) }))
        .filter((x) => x.d < Math.max(2.5, objectSize(x.o, x.t).width / 2 + 1))
        .sort((a, b) => a.d - b.d)[0];
      if (near && opts.extras?.vine) {
        const size = objectSize(near.o, near.t);
        const v = opts.extras.vine({
          id: pl.id,
          species: s,
          height: H(s),
          season,
          seed: hashString(pl.id),
          support: { at: near.o.at, rotation: near.o.rotation, ...size },
          at: pl.at,
        });
        if (v) {
          group.add(pick(v, info));
          extrasUsed.push(`vine:${pl.id}`);
          drawn++;
          continue;
        }
      }
      const vine = vineOn(s, pl, near ? { o: near.o, t: near.t } : null);
      group.add(pick(vine, info));
      if (s.id === 'virginia-creeper') triangles += countTriangles(vine);
      drawn++;
      vines++;
      continue;
    }
    plantAt(s, pl.at, H(s), hashString(pl.id), info);
  }
  for (const t of site.existingTrees) {
    if (t.remove) continue;
    const tree = siteTree(
      t,
      t.speciesId ? sp(t.speciesId) : undefined,
      opts.month ?? MONTH[season],
      Math.min(12500, perSpecies),
    );
    tree.castShadow = tree.receiveShadow = q.shadows;
    if (q.shadows) tree.layers.enable(2);
    group.add(pick(tree, { kind: 'plant', itemId: t.id, speciesId: t.speciesId }));
    triangles += countTriangles(tree);
    drawn++;
    const radius = Math.max(0.1, t.crownDiameter * 0.17);
    contacts.push(
      new THREE.Matrix4().makeScale(radius, 1, radius).setPosition(t.at[0], 0.023, t.at[1]),
    );
  }

  let instancedMeshes = 0;
  for (const [p, b] of batches) {
    for (const part of p.parts) {
      const im = new THREE.InstancedMesh(part.geometry, part.material, b.mats.length);
      const plume = p.object.name === 'plant:prairie-dropseed' && part !== p.parts[0];
      b.mats.forEach((m, i) => {
        im.setMatrixAt(i, tmpM.multiplyMatrices(m, part.rel));
        if (!plume && p.object.name === 'plant:prairie-dropseed') {
          // Use the seeded orientation to vary maturity of colour without another batch.
          const warmth =
            (m.elements[0]! / 1.36) *
            (month === 10 || month === 11 ? 1.7 : season === 'winter' ? 0.52 : 1);
          im.setColorAt(
            i,
            new THREE.Color(1 + warmth * 0.13, 1 - warmth * 0.22, 1 - warmth * 0.16),
          );
        }
      });
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      im.computeBoundingBox();
      if (plume) {
        im.name = 'dropseed:panicles';
        im.raycast = () => {};
        group.add(im);
        continue;
      }
      im.castShadow = q.shadows;
      im.receiveShadow = q.shadows;
      im.userData.picks = b.picks;
      im.name =
        p.object.name === 'plant:prairie-dropseed' ? 'carpet:prairie-dropseed' : p.object.name;
      if (q.shadows && p.height >= 0.28 && p.detail) {
        const caster = im.clone();
        caster.name = 'shadow';
        caster.layers.set(2);
        group.add(caster);
      } else if (q.shadows && !p.detail && p.height >= 0.28) im.layers.enable(2);
      if (p.detail) {
        const near = new THREE.InstancedMesh(p.detail.geometry, p.detail.material, b.mats.length);
        near.count = 0;
        near.visible = false;
        near.castShadow = near.receiveShadow = q.shadows;
        near.userData.picks = [];
        instancedMeshes++;
        near.name = im.name + ':detail';
        group.add(near);
        detailBatch(
          group,
          near,
          im,
          b.mats,
          b.picks,
          Math.max(p.height, p.spread, 0.85),
          (q.name === 'low' ? 13000 : 33000) / (b.picks[0]?.speciesId === 'wild-bergamot' ? 2 : 1),
        );
        if (isCarpetSpecies(byId.get(b.picks[0]!.speciesId!)!))
          im.name = im.name.replace('plant:', 'carpet:');
      }
      group.add(im);
      if (im.name.startsWith('plant:')) instancedMeshes++;
    }
  }

  if (contacts.length) {
    const shade = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { strength: { value: age === 'year1' ? 0.21 : q.shadows ? 0.66 : 0.42 } },
        vertexShader: `varying vec2 v; varying float reach; uniform vec3 sunward;
          void main(){
            reach = (1.-smoothstep(.12,.55,sunward.y))*smoothstep(.0,.1,sunward.y);
            vec2 axis = sunward.xz / max(.001,length(sunward.xz));
            if(length(axis)<.5) axis=vec2(1.,0.);
            v = vec2(position.x, position.z*(1.+1.65*reach)+1.65*reach);
            vec2 p = vec2(-axis.y,axis.x)*v.x-axis*v.y;
            gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p.x,0.,p.y,1.);
          }`,
        fragmentShader: `varying vec2 v; varying float reach; uniform float strength;
          void main(){
            float contact=1.-smoothstep(.0,1.,dot(v,v));
            vec2 penumbra=vec2(v.x*1.55,(v.y-1.65*reach)/(1.+1.65*reach));
            float shadow=reach*.62*(1.-smoothstep(.0,1.,dot(penumbra,penumbra)));
            gl_FragColor=vec4(.085,.06,.04,strength*max(contact,shadow));
          }`,
      }),
      contacts.length,
    );
    // Extend the soft foot of the cached shadows away from a low sun.
    shade.material.uniforms.sunward = {
      value: (q.shadows && opts.lightDirection) || new THREE.Vector3(0, 1, 0),
    };
    shade.material.side = THREE.DoubleSide;
    shade.material.forceSinglePass = true;
    contacts.forEach((m, i) => shade.setMatrixAt(i, m));
    shade.userData.picks = [];
    shade.raycast = () => {};
    group.add(shade);
  }
  // ---- objects ----
  for (const o of project.objects) {
    const t = types.get(o.typeId);
    if (!t) continue;
    const m = buildObject(o, t);
    pick(m, { kind: 'object', itemId: o.id });
    m.userData.objectId = o.id;
    m.userData.typeId = t.id;
    group.add(m);
  }
  return {
    group,
    stats: {
      plantsDrawn: drawn,
      plantsThinned: thinned,
      triangles: Math.round(triangles),
      prototypes: protos.size,
      instancedMeshes,
      woodyLods,
      carpets,
      vines,
      extras: extrasUsed,
      proxies: [...proxies].sort(),
    },
  };
}

/** Placed object size, honouring numeric width/depth/height/length params. */
export function objectSize(o: Project['objects'][number], t: ObjectType) {
  const num = (k: string) =>
    typeof o.params?.[k] === 'number' ? (o.params[k] as number) : undefined;
  return {
    width: num('diameter') ?? num('length') ?? num('width') ?? t.footprint.width,
    depth: num('diameter') ?? num('depth') ?? t.footprint.depth,
    height: num('height') ?? t.footprint.height,
  };
}

function buildObject(o: Project['objects'][number], t: ObjectType): THREE.Object3D {
  const { width, depth, height } = objectSize(o, t);
  const material = mat(t.render.colour, 0.7);
  let obj: THREE.Object3D;
  const custom = feature(t.id, width, depth, height, t.render.colour);
  if (custom) obj = custom;
  else if (t.id === 'bench') obj = slattedBench(width, depth, height);
  else if (t.id === 'birdbath') {
    const bath = new THREE.Group();
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(width * 0.12, width * 0.2, height * 0.78, 16),
      material,
    );
    pedestal.position.y = height * 0.39;
    const bowl = new THREE.Mesh(
      new THREE.CylinderGeometry(width * 0.5, width * 0.28, height * 0.22, 32),
      material,
    );
    bowl.position.y = height * 0.89;
    const water = new THREE.Mesh(new THREE.CircleGeometry(width * 0.45, 32), mat('#5095ae', 0.22));
    water.rotation.x = -Math.PI / 2;
    water.position.y = height + 0.003;
    bath.add(pedestal, bowl, water);
    obj = bath;
  } else if (t.id === 'garden-arch') {
    const frame = new THREE.Group();
    const radius = width / 2 - 0.065;
    const spring = height - radius - 0.065;
    for (let i = 0; i <= 6; i++) {
      const a = (i * Math.PI) / 6;
      const tie = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.065, depth), material);
      tie.position.set(radius * Math.cos(a), spring + radius * Math.sin(a), 0);
      frame.add(tie);
    }
    for (const z of [-depth / 2 + 0.065, depth / 2 - 0.065]) {
      for (const x of [-radius, radius]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, spring, 0.1), material);
        post.position.set(x, spring / 2, z);
        frame.add(post);
      }
      const bow = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.065, 6, 20, Math.PI), material);
      bow.position.set(0, spring, z);
      frame.add(bow);
    }
    obj = frame;
  } else if (t.id === 'log-pile') {
    const pile = new THREE.Group();
    for (let row = 0; row < 3; row++)
      for (let i = 0; i < 4 - row; i++) {
        const log = new THREE.Mesh(
          new THREE.CylinderGeometry(0.115, 0.12, width - i * 0.06, 9),
          material,
        );
        log.rotation.z = Math.PI / 2;
        log.position.set(0, 0.12 + row * 0.21, (i - (3 - row) / 2) * 0.25);
        pile.add(log);
      }
    obj = pile;
  } else if (t.id === 'fence') {
    // posts, two rails and boards: reads as a fence and gives vines something to climb
    const g = new THREE.Group();
    const posts = Math.max(2, Math.round(width / 1.8) + 1);
    for (let i = 0; i < posts; i++) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.09, height + 0.05, 0.09), material);
      p.position.set(-width / 2 + (i * width) / (posts - 1), (height + 0.05) / 2, 0);
      g.add(p);
    }
    for (const y of [0.25, height - 0.15]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(width, 0.07, 0.04), material);
      r.position.set(0, y, -0.04);
      g.add(r);
    }
    const n = Math.max(1, Math.floor(width / 0.17));
    const boards = new THREE.InstancedMesh(
      new THREE.BoxGeometry((width / n) * 0.7, height * 0.91, 0.025),
      material,
      n,
    );
    for (let i = 0; i < n; i++)
      boards.setMatrixAt(
        i,
        new THREE.Matrix4().makeTranslation(width * ((i + 0.5) / n - 0.5), height * 0.5, 0.035),
      );
    g.add(boards);
    obj = g;
  } else {
    const geo =
      t.render.primitive === 'cylinder'
        ? new THREE.CylinderGeometry(width / 2, width / 2, height, 24)
        : t.render.primitive === 'sphere'
          ? new THREE.SphereGeometry(width / 2, 16, 12)
          : new THREE.BoxGeometry(width, height, depth);
    const m = new THREE.Mesh(geo, material);
    if (t.render.primitive === 'sphere') m.scale.y = Math.max(0.3, height / width);
    m.position.y = height / 2;
    obj = new THREE.Group().add(m);
  }
  obj.position.set(o.at[0], 0, o.at[1]);
  // the plan draws an object's local x axis as (cos r, -sin r); rotation.y = r matches it
  obj.rotation.y = o.rotation;
  obj.traverse((m) => {
    if ((m as THREE.Mesh).isMesh) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
  });
  return obj;
}

/** Fit both levels in plan axes around the planted origin. Never scale shared geometry. */
function fitCrown(g: THREE.Group, height: number, spread: number) {
  const size = new THREE.Box3().setFromObject(g, true).getSize(new THREE.Vector3());
  if (size.x && size.y && size.z && spread > 0)
    g.scale.set(spread / size.x, height / size.y, spread / size.z);
}

/** One draw per distant plant. Branch tips describe an oval even after leaf drop. */
function farCrown(
  s: Species,
  height: number,
  spread: number,
  season: Season,
  month: number,
  age: Age,
) {
  const { bare, tint } = seasonLook(s, season, month);
  const tree = s.form.kind === 'tree';
  const vertices: number[] = [],
    colours: number[] = [];
  const wood = new THREE.Color('#604737');
  const up = new THREE.Vector3(0, 1, 0);
  const append = (part: THREE.BufferGeometry, c: THREE.Color) => {
    const pos = part.getAttribute('position');
    for (let i = 0; i < (part.index?.count ?? pos.count); i++) {
      const j = part.index?.getX(i) ?? i;
      vertices.push(pos.getX(j), pos.getY(j), pos.getZ(j));
      colours.push(c.r, c.g, c.b);
    }
    part.dispose();
  };
  const limb = (a: THREE.Vector3, b: THREE.Vector3, r: number) => {
    const dir = b.clone().sub(a),
      mid = a.clone().lerp(b, 0.5);
    append(
      new THREE.CylinderGeometry(r * 0.38, r, dir.length(), 5, 1, true)
        .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, dir.normalize()))
        .translate(mid.x, mid.y, mid.z),
      wood,
    );
  };
  const tips: THREE.Vector3[] = [];
  if (tree) limb(new THREE.Vector3(), new THREE.Vector3(0, 0.91, 0), 0.023);
  for (let i = 0; i < 20; i++) {
    const angle = i * 2.4,
      u = i / 19;
    const y = (tree ? 0.36 : 0.2) + (tree ? 0.61 : 0.77) * u;
    const radius = 0.38 * Math.sqrt(1 - (u * 1.7 - 0.7) ** 2);
    const end = new THREE.Vector3(radius * Math.cos(angle), y, radius * Math.sin(angle));
    const start = new THREE.Vector3(0, tree ? y * 0.59 : 0, 0);
    const elbow = end.clone().lerp(start, 0.47);
    elbow.y += tree ? -0.04 : 0.08;
    limb(start, elbow, 0.012);
    limb(elbow, end, 0.007);
    tips.push(end);
    if (!bare) {
      const leaf = new THREE.Color(tint).multiplyScalar(0.72 + 0.36 * u);
      append(
        new THREE.IcosahedronGeometry(1, s.id === 'smooth-wild-rose' ? 0 : 1)
          .scale(0.17, 0.125, 0.145)
          .rotateY(-angle)
          .translate(end.x, end.y, end.z),
        leaf,
      );
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geo.computeVertexNormals();
  const g = new THREE.Group();
  g.name = 'far';
  g.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })));
  fitCrown(g, height, spread);
  dressCrown(g, s, month, height, age, tips);
  return g;
}

/** Pick info for a raycast hit (instanced plants resolve per instance). */
export function pickInfoOf(hit: THREE.Intersection): PickInfo | null {
  const im = hit.object as THREE.InstancedMesh;
  if (im.isInstancedMesh && hit.instanceId !== undefined) {
    const picks = im.userData.picks as PickInfo[] | undefined;
    if (picks) return picks[hit.instanceId] ?? null;
  }
  for (let o: THREE.Object3D | null = hit.object; o; o = o.parent)
    if (o.userData.pick) return o.userData.pick as PickInfo;
  return null;
}
