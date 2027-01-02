/**
 * Small procedural models for the layers TreeGen does not cover well:
 * - a fine-textured grass/sedge carpet for matrix fills (one InstancedMesh of arching tufts),
 * - a climbing vine mass that hugs a fence or a house wall (stems + instanced leaves),
 * - a low sprawl for vines with nothing to climb.
 * Everything is cheap (tens of triangles per instance) so phones can draw a closed matrix.
 */
import * as THREE from 'three';
import type { Species, Vec2 } from '@fstg/schemas';
import { bbox, contains, createRng, shapeOf } from '@fstg/engine';
import { seasonLook, type Quality, type Season } from './look';
import { meadowPreview } from './preview';
import { bladeColour } from './habits';

const BLADES = 13;
const SEGS = 3;

const tufts = new Map<string, THREE.BufferGeometry>();
/**
 * One arching tuft, 1 m tall and about 1 m across at the tips (scaled per instance).
 * Vertex colours run dark at the base to light at the tip; normals lean up so the carpet
 * reads light and soft rather than as dark cards.
 */
export function grassTuftGeometry(
  shoots = 1,
  heads = false,
  fountain = false,
): THREE.BufferGeometry {
  const blades = Math.max(3, Math.round(BLADES * shoots));
  const key = `${blades}:${heads}:${fountain}`;
  const cached = tufts.get(key);
  if (cached) return cached;
  const pos: number[] = [];
  const col: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  const rng = createRng(7);
  for (let b = 0; b < blades; b++) {
    const a = (b / blades) * Math.PI * 2 + rng.range(-0.3, 0.3);
    const head = heads && b % 5 === 0;
    const upright = fountain && !head && b % 4 === 0;
    const lean = upright ? 0.18 + rng.next() * 0.12 : head ? 0.14 : 0.35 + rng.next() * 0.34;
    const h = upright ? 0.89 + rng.next() * 0.1 : head ? 1 : 0.5 + rng.next() * 0.28;
    const w = (0.004 + rng.next() * 0.006) * (fountain ? 0.42 : 1);
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const px = -dz; // blade width direction
    const pz = dx;
    const base = pos.length / 3;
    for (let i = 0; i <= SEGS; i++) {
      const t = i / SEGS;
      const out = lean * t * t; // arching curve
      // Estimate the leaf crown separately from the pack's flowering height.
      const y =
        fountain && !head
          ? (upright ? 0.66 : 0.54 + h * 0.12) * (1 - (1 - t * (1 + lean)) ** 2)
          : h * (t - (head ? 0.04 : 0.84 * lean) * t ** 3);
      const ww = head ? (i === SEGS - 1 ? 0.004 : 0.0016) : w * (1 - t * 0.94);
      const r0 = 0.03 + (b % 3) * 0.03;
      const cx = dx * (r0 + out);
      const cz = dz * (r0 + out);
      pos.push(cx - px * ww, y, cz - pz * ww, cx + px * ww, y, cz + pz * ww);
      const shade = head && i >= SEGS - 1 ? 2.3 : 0.34 + 0.8 * t;
      col.push(shade, shade, shade, shade, shade, shade);
      const ny = 0.85;
      nor.push(dx * 0.4, ny, dz * 0.4, dx * 0.4, ny, dz * 0.4);
      if (i < SEGS) {
        const r = base + i * 2;
        idx.push(r, r + 1, r + 2, r + 1, r + 3, r + 2);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.userData.shared = true;
  tufts.set(key, g);
  return g;
}

export function fineTuftGeometry(
  shoots = 1,
  heads = false,
  fountain = false,
  quality: Quality['name'] = 'low',
): THREE.BufferGeometry {
  const density = quality === 'high' ? 184 : quality === 'medium' ? 56 : BLADES;
  const steps = quality === 'high' ? 6 : SEGS;
  const blades = Math.max(3, Math.round(density * shoots));
  const key = `fine:${blades}:${heads}:${fountain}:${steps}`;
  const cached = tufts.get(key);
  if (cached) return cached;
  const pos: number[] = [];
  const col: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  const rng = createRng(7);
  for (let b = 0; b < blades; b++) {
    const a = (b / blades) * Math.PI * 2 + rng.range(-0.3, 0.3);
    const head = heads && b % Math.max(5, Math.ceil(blades / 14)) === 0;
    const reach = Math.sqrt(rng.next());
    const lean = head ? 0.14 : 0.92 * reach;
    const h = head ? 1 : rng.range(0.83, 1) * (fountain ? 0.66 : 1);
    // Half-width in crown units. A mature 76 cm fountain has 1–2 mm blades.
    const w = rng.range(0.00075, 0.0013);
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const px = -dz; // blade width direction
    const pz = dx;
    const base = pos.length / 3;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const out = lean * (0.14 * t + 0.86 * t * t);
      const y = head ? t : h * (1 - (1 - t * (1 + lean)) ** 2);
      const ww = head ? 0.001 : w * (1 - t ** 2);
      const r0 = 0.03 + (b % 3) * 0.03;
      const cx = dx * (r0 + out);
      const cz = dz * (r0 + out);
      pos.push(cx - px * ww, y, cz - pz * ww, cx + px * ww, y, cz + pz * ww);
      const shade = head && i >= steps - 1 ? 2.3 : 0.28 + 1.55 * t;
      const sunlit = shade * (1 + 0.32 * t);
      col.push(sunlit, shade, shade, sunlit, shade, shade);
      const ny = 0.85;
      nor.push(dx * 0.4, ny, dz * 0.4, dx * 0.4, ny, dz * 0.4);
      if (i < steps) {
        const r = base + i * 2;
        idx.push(r, r + 1, r + 2, r + 1, r + 3, r + 2);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute(
    'thin',
    new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3).fill(1), 1),
  );
  g.setIndex(idx);
  g.userData.shared = true;
  tufts.set(key, g);
  return g;
}

/** Fine-textured matrix species (grasses and sedges) get the carpet. */
export const isCarpetSpecies = (s: Species): boolean =>
  s.form.kind === 'grass' || s.form.kind === 'sedge';

/** Most tufts drawn per matrix fill, by quality. */
export const CARPET_MAX: Record<Quality['name'], number> = { low: 1400, medium: 3000, high: 6000 };

export function carpetColour(s: Species, season: Season): string {
  return bladeColour(s, seasonLook(s, season));
}

export function buildCarpet(a: {
  growth?: { width: number; shoots: number };
  bladeDetail?: boolean;
  polygon: Vec2[];
  exclude: ReturnType<typeof shapeOf>[];
  species: Species;
  height: number;
  season: Season;
  seed: number;
  quality: Quality;
}): THREE.InstancedMesh | null {
  const shape = shapeOf(a.polygon);
  const [x0, y0, x1, y1] = bbox(a.polygon);
  const area = Math.max(0.01, (x1 - x0) * (y1 - y0));
  const max = CARPET_MAX[a.quality.name];
  // tufts about as wide as the species spacing, closer when the budget allows
  const spacing = Math.max(Math.sqrt(area / max), Math.min(a.species.size.spacing, 0.45) * 0.71);
  const rng = createRng(a.seed);
  const mats: THREE.Matrix4[] = [];
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const tints: number[] = [];
  const look = seasonLook(a.species, a.season);
  const fine = a.species.id === 'prairie-dropseed';
  const green = fine && (a.season === 'summer' || look.inBloom);
  const h = a.height * look.height;
  for (let y = y0 + spacing / 2; y < y1; y += spacing)
    for (let x = x0 + spacing / 2; x < x1; x += spacing) {
      const jitter = fine ? 0.61 : 0.45;
      const p: Vec2 = [
        x + rng.range(-jitter, jitter) * spacing,
        y + rng.range(-jitter, jitter) * spacing,
      ];
      if (!contains(shape, p) || a.exclude.some((e) => contains(e, p))) continue;
      const hh = h * (fine ? rng.range(0.85, 1) : rng.range(0.7, 1.2));
      const wide =
        (a.growth?.width ?? Math.max(spacing * 2.2, hh * 1.04)) *
        (fine ? rng.range(0.92, 1.08) : rng.range(0.8, 1.2));
      tints.push(0.88 + rng.next() * 0.24);
      q.setFromAxisAngle(up, rng.next() * Math.PI * 2);
      mats.push(
        new THREE.Matrix4().compose(
          new THREE.Vector3(p[0], 0, p[1]),
          q,
          new THREE.Vector3(wide, hh, wide),
        ),
      );
      if (mats.length >= max) break;
    }
  if (!mats.length) return null;
  const material = new THREE.MeshStandardMaterial({
    name: 'grass',
    color: green && !meadowPreview ? '#a2b960' : carpetColour(a.species, a.season),
    vertexColors: true,
    roughness: 0.92,
    side: THREE.DoubleSide,
  });
  const im = new THREE.InstancedMesh(
    (meadowPreview ? fineTuftGeometry : grassTuftGeometry)(
      a.growth?.shoots,
      fine ? look.inBloom || look.standing : look.heads || look.inBloom,
      fine,
      a.quality.name,
    ),
    material,
    mats.length,
  );
  const c = new THREE.Color();
  mats.forEach((m, i) => {
    im.setMatrixAt(i, m);
    im.setColorAt(i, c.setScalar(tints[i] ?? 1));
  });
  im.instanceMatrix.needsUpdate = true;
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
  im.computeBoundingSphere();
  im.computeBoundingBox();
  im.receiveShadow = a.quality.shadows;
  im.name = `carpet:${a.species.id}`;
  if (typeof document !== 'undefined' && a.season !== 'spring') {
    // One translucent spray per tuft. Warm tips against a dark base suggest backlight
    // without adding geometry for every floret or writing depth across the veil.
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const straw = a.season === 'winter';
      for (let i = 0; i < (straw ? 23 : 150); i++) {
        const x = rng.range(6, 250),
          y = rng.range(green ? 108 : 95, 205);
        ctx.beginPath();
        ctx.moveTo(128 + rng.range(-30, 30), 256);
        ctx.quadraticCurveTo(128, green ? rng.range(55, 104) : rng.range(65, 160), x, y);
        ctx.lineWidth = rng.range(0.65, green ? 1.1 : straw ? 1.3 : 2);
        ctx.strokeStyle =
          green && !meadowPreview
            ? ['#84944b', '#b5bf7a', '#708443', '#d0ce87'][i % 4]!
            : green
              ? material.color
                  .clone()
                  .multiplyScalar(0.74 + (i % 4) * 0.29)
                  .getStyle()
              : material.color.getStyle();
        ctx.stroke();
      }
      if (fine && (look.standing || look.inBloom))
        for (let j = 0; j < (straw ? 6 : 12); j++) {
          const x = rng.range(44, 212),
            y = rng.range(10, 83);
          ctx.beginPath();
          ctx.moveTo(128, 240);
          ctx.lineTo(x, y);
          ctx.lineWidth = 0.8;
          ctx.strokeStyle = look.tint;
          ctx.stroke();
          for (let k = 0; k < 42; k++) {
            const t = rng.next();
            ctx.fillStyle = look.flower ?? look.tint;
            ctx.fillRect(x + (128 - x) * 0.23 * t + rng.range(-14, 14) * t, y + 44 * t, 1, 1.8);
          }
        }
      const sprayCanvas = canvas.cloneNode() as HTMLCanvasElement;
      sprayCanvas.getContext('2d')!.drawImage(canvas, 0, 0);
      const map = new THREE.CanvasTexture(sprayCanvas);
      map.colorSpace = THREE.SRGBColorSpace;
      map.userData.meadow = true;
      const veil = new THREE.InstancedMesh(
        new THREE.PlaneGeometry(1.46, 1.12).translate(0, 0.56, 0),
        new THREE.MeshBasicMaterial({
          name: 'seed-spray',
          map,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          forceSinglePass: true,
        }),
        mats.length,
      );
      mats.forEach((m, i) => veil.setMatrixAt(i, m));
      // A transparent spray is not a solid pick surface. The underlying blades
      // already handle grass selection and yield to flowers just behind them.
      veil.raycast = () => undefined;
      im.add(veil);
      if (green) {
        // Low, drooping skirt, opaque at the crown and cut through at the tips.
        // A pitched cross catches the overhead view as well as the eye-level walk.
        ctx.clearRect(0, 0, 256, 256);
        for (let i = 0; i < 210; i++) {
          const dx = rng.range(-125, 125);
          ctx.beginPath();
          ctx.moveTo(128 + rng.range(-42, 42), 256);
          ctx.quadraticCurveTo(
            128 + 0.54 * dx,
            rng.range(-55, 115),
            128 + dx,
            Math.abs(dx) * 1.05 + rng.range(14, 94),
          );
          ctx.strokeStyle =
            '#' +
            material.color
              .clone()
              .multiplyScalar(0.65 + (i % 4) * 0.24)
              .getHexString();
          ctx.lineWidth = rng.range(0.6, 1.3);
          ctx.stroke();
        }
        // The left tile is also the static shadow caster. Keep the camera LOD
        // on the same three planes so the walk doesn't need new instance buffers.
        const atlas = a.bladeDetail ? document.createElement('canvas') : canvas;
        if (a.bladeDetail) {
          atlas.width = 1024;
          atlas.height = 512;
          const blades = atlas.getContext('2d')!;
          blades.drawImage(canvas, 0, 0, 512, 512);
          const detail = createRng(a.seed);
          for (let i = 0; i < 245; i++) {
            const dx = detail.range(-248, 248);
            const root = 768 + detail.range(-65, 65);
            const tip = detail.range(20, 145) + Math.abs(dx) * 1.06;
            const bend = detail.range(-30, 145);
            blades.beginPath();
            blades.moveTo(root, 512);
            blades.quadraticCurveTo(768 + dx * 0.42, bend, 768 + dx, tip);
            blades.quadraticCurveTo(768 + dx * 0.42 + detail.range(1, 3), bend + 2, root + 3, 512);
            blades.fillStyle = !meadowPreview
              ? ['#adc263', '#819743', '#c2cf74', '#657a31'][i % 4]!
              : material.color
                  .clone()
                  .multiplyScalar(0.63 + (i % 4) * 0.32)
                  .getStyle();
            blades.fill();
          }
        }
        const basal = new THREE.CanvasTexture(atlas);
        if (a.bladeDetail) basal.repeat.x = 0.5;
        basal.colorSpace = THREE.SRGBColorSpace;
        basal.userData.meadow = true;
        const skirt = new THREE.InstancedMesh(
          new THREE.PlaneGeometry(1.37, 0.64).translate(0, 0.32, 0).rotateX(0.49),
          new THREE.MeshLambertMaterial({
            name: 'basal-grass',
            map: basal,
            alphaToCoverage: a.quality.antialias,
            alphaTest: 0.22,
            side: THREE.DoubleSide,
          }),
          mats.length * 3,
        );
        const turn = new THREE.Matrix4();
        mats.forEach((m, i) => {
          for (let j = 0; j < 3; j++)
            skirt.setMatrixAt(
              i * 3 + j,
              m
                .clone()
                .multiply(turn.makeRotationY(j * 2.094 + rng.range(-0.25, 0.25)))
                .multiply(new THREE.Matrix4().makeRotationX(rng.range(-0.32, 0.32))),
            );
        });
        skirt.receiveShadow = a.quality.shadows;
        skirt.raycast = () => undefined;
        im.add(skirt);
      }
    }
  }
  return im;
}

// ---------------------------------------------------------------- vines

let leafGeo: THREE.BufferGeometry | null = null;
/** A small palmate leaf (five leaflets), 1 m across before scaling, facing +z. */
function leafGeometry(): THREE.BufferGeometry {
  if (leafGeo) return leafGeo;
  const pos: number[] = [];
  for (let i = 0; i < 5; i++) {
    const a = Math.PI / 2 + (i - 2) * 0.55;
    const len = i === 2 ? 0.5 : i === 0 || i === 4 ? 0.34 : 0.44;
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    const wx = -dy * 0.11;
    const wy = dx * 0.11;
    const m = 0.45;
    // diamond: base, left, tip, right
    pos.push(0, 0, 0, dx * len * m + wx, dy * len * m + wy, 0, dx * len, dy * len, 0);
    pos.push(0, 0, 0, dx * len, dy * len, 0, dx * len * m - wx, dy * len * m - wy, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  g.userData.shared = true;
  leafGeo = g;
  return g;
}

function vineColours(s: Species, season: Season) {
  const state = seasonLook(s, season);
  return state.bare || state.standing ? [] : [state.tint];
}

export interface VineFrame {
  /** Point on the climbing surface (plan metres). */
  at: Vec2;
  /** Unit direction along the surface (plan). */
  dir: Vec2;
  /** Unit normal pointing out of the surface toward the planting side (plan). */
  normal: Vec2;
  /** How far the surface itself stands proud of `at` along the normal (fence boards). */
  offset: number;
  /**
   * Thickness of a free-standing support (fence, screen). When set, about a third of the
   * leaves sit on the far face too and spill over the top rail, so the vine reads as
   * growing on and through the fence rather than as a mass in front of it.
   */
  through?: number;
}

/**
 * A vine mass climbing a flat surface: a few wandering stems and a sheet of leaves with an
 * irregular top edge. In winter only the bare stems remain.
 */
export function buildVine(a: {
  species: Species;
  width: number;
  height: number;
  season: Season;
  seed: number;
  frame: VineFrame;
  quality: Quality;
}): THREE.Group {
  const g = new THREE.Group();
  g.name = `vine:${a.species.id}`;
  const rng = createRng(a.seed);
  const W = Math.max(0.01, a.width);
  const H = Math.max(0.4, a.height);
  // top-edge profile: taller in the middle, ragged
  const bumps = Array.from({ length: 7 }, () => 0.7 + rng.next() * 0.3);
  const top = (u: number) => {
    const k = Math.min(5.999, Math.max(0, (u + 0.5) * 6));
    const i = Math.floor(k);
    const f = k - i;
    const edge = Math.min(1, (0.5 - Math.abs(u)) * 5 + 0.35);
    return H * edge * (bumps[i]! * (1 - f) + bumps[i + 1]! * f);
  };
  // stems
  const stemMat = new THREE.MeshStandardMaterial({ color: '#5a4434', roughness: 1 });
  const stems = Math.max(3, Math.round(W / 0.45));
  const curves: THREE.CatmullRomCurve3[] = [];
  for (let s = 0; s < stems; s++) {
    // stems start near the planting point and fan out as they climb
    const u0 = rng.range(-0.15, 0.15) * W;
    const u1 = ((s + 0.5) / stems - 0.5) * W;
    const pts: THREE.Vector3[] = [];
    const ht = top(u1 / W) * (0.85 + rng.next() * 0.15);
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      const u = Math.max(
        -W / 2,
        Math.min(W / 2, u0 + (u1 - u0) * Math.sqrt(t) + rng.range(-0.15, 0.15)),
      );
      pts.push(new THREE.Vector3(u, ht * t, 0.03 + rng.next() * 0.03));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    curves.push(curve);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.012, 4, false), stemMat));
  }
  const colours = vineColours(a.species, a.season);
  if (colours.length) {
    const density = a.quality.name === 'low' ? 90 : a.quality.name === 'medium' ? 120 : 160;
    const n = Math.min(2400, Math.round(W * H * density));
    const im = new THREE.InstancedMesh(
      leafGeometry(),
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, side: THREE.DoubleSide }),
      n,
    );
    const m = new THREE.Matrix4();
    const e = new THREE.Euler();
    const qq = new THREE.Quaternion();
    const c = new THREE.Color();
    let k = 0;
    const pt = new THREE.Vector3();
    for (let i = 0; i < n * 3 && k < n; i++) {
      curves[Math.floor(rng.next() * curves.length)]!.getPoint(0.12 + rng.next() * 0.88, pt);
      const u = (pt.x + rng.range(-0.32, 0.32)) / W;
      const y = Math.max(0.05, pt.y + rng.range(-0.25, 0.25));
      if (Math.abs(u) > 0.5 || y > top(u) + 0.15) continue;
      const size = (a.season === 'spring' ? 0.11 : 0.17) * (0.75 + rng.next() * 0.5);
      // Holdfasts need a surface. Reserve the entire rotated five-leaf fan
      // (longest tip = 0.5 local units), not just its attachment point.
      // https://plants.ces.ncsu.edu/plants/parthenocissus-quinquefolia/
      if (Math.abs(u * W) + size * 0.5 > W / 2) continue;
      // leaves lie close to the surface plane (small tilt), a few cm proud of it
      const far = a.frame.through !== undefined && rng.next() < 0.35;
      e.set(
        rng.range(-0.35, 0.35),
        rng.range(-0.35, 0.35) + (far ? Math.PI : 0),
        rng.range(-0.9, 0.9),
      );
      qq.setFromEuler(e);
      const z = 0.015 + rng.next() * 0.06;
      m.compose(
        new THREE.Vector3(u * W, y, far ? -(a.frame.through! + z) : z),
        qq,
        new THREE.Vector3(size, size, size),
      );
      im.setMatrixAt(k, m);
      im.setColorAt(k, c.set(colours[Math.floor(rng.next() * colours.length)]!));
      k++;
    }
    im.count = k;
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    im.computeBoundingBox();
    im.castShadow = a.quality.shadows;
    im.name = `vine-leaves:${a.species.id}`;
    g.add(im);
  }
  // place: local x -> frame.dir, local z -> frame.normal
  const f = a.frame;
  const theta = Math.atan2(-f.dir[1], f.dir[0]);
  const zx = -f.dir[1];
  const zz = f.dir[0];
  const flip = zx * f.normal[0] + zz * f.normal[1] < 0;
  g.rotation.y = theta;
  if (flip) g.scale.z = -1;
  g.position.set(f.at[0] + f.normal[0] * f.offset, 0, f.at[1] + f.normal[1] * f.offset);
  return g;
}

/** A vine with nothing to climb: a low leafy sprawl on the ground. */
export function buildVineSprawl(a: {
  species: Species;
  at: Vec2;
  radius: number;
  season: Season;
  seed: number;
  quality: Quality;
}): THREE.Group {
  const g = new THREE.Group();
  g.name = `vine-sprawl:${a.species.id}`;
  const colours = vineColours(a.species, a.season);
  const rng = createRng(a.seed);
  const R = Math.max(0.4, a.radius);
  const n = colours.length ? Math.min(900, Math.round(Math.PI * R * R * 60)) : 0;
  if (n) {
    const im = new THREE.InstancedMesh(
      leafGeometry(),
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, side: THREE.DoubleSide }),
      n,
    );
    const m = new THREE.Matrix4();
    const qq = new THREE.Quaternion();
    const e = new THREE.Euler();
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const r = R * Math.sqrt(rng.next());
      const t = rng.next() * Math.PI * 2;
      e.set(-Math.PI / 2 + rng.range(-0.5, 0.5), rng.next() * 6.28, 0, 'YXZ');
      qq.setFromEuler(e);
      // Let adjacent five-leaflet fans overlap without adding instances.
      const s = (a.species.id === 'virginia-creeper' ? 0.22 : 0.13) * (0.75 + rng.next() * 0.5);
      m.compose(
        new THREE.Vector3(
          a.at[0] + Math.cos(t) * r,
          0.04 + rng.next() * 0.25 * (1 - r / R),
          a.at[1] + Math.sin(t) * r,
        ),
        qq,
        new THREE.Vector3(s, s, s),
      );
      im.setMatrixAt(i, m);
      im.setColorAt(i, c.set(colours[Math.floor(rng.next() * colours.length)]!));
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    im.computeBoundingBox();
    g.add(im);
  }
  return g;
}
