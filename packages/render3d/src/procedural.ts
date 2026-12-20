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
import type { Quality, Season } from './look';

const BLADES = 13;
const SEGS = 3;

let tuftGeo: THREE.BufferGeometry | null = null;
/**
 * One arching tuft, 1 m tall and about 1 m across at the tips (scaled per instance).
 * Vertex colours run dark at the base to light at the tip; normals lean up so the carpet
 * reads light and soft rather than as dark cards.
 */
export function grassTuftGeometry(): THREE.BufferGeometry {
  if (tuftGeo) return tuftGeo;
  const pos: number[] = [];
  const col: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  const rng = createRng(7);
  for (let b = 0; b < BLADES; b++) {
    const a = (b / BLADES) * Math.PI * 2 + rng.range(-0.3, 0.3);
    const head = b % 5 === 0;
    const lean = head ? 0.14 : 0.35 + rng.next() * 0.34;
    const h = head ? 1 : 0.5 + rng.next() * 0.28;
    const w = 0.006 + rng.next() * 0.008;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const px = -dz; // blade width direction
    const pz = dx;
    const base = pos.length / 3;
    for (let i = 0; i <= SEGS; i++) {
      const t = i / SEGS;
      const out = lean * t * t; // arching curve
      const y = h * (t - (head ? 0.04 : 0.84 * lean) * t ** 3);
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
  tuftGeo = g;
  return g;
}

/** Fine-textured matrix species (grasses and sedges) get the carpet. */
export const isCarpetSpecies = (s: Species): boolean =>
  s.form.kind === 'grass' || s.form.kind === 'sedge';

/** Most tufts drawn per matrix fill, by quality. */
export const CARPET_MAX: Record<Quality['name'], number> = { low: 1400, medium: 3000, high: 6000 };

/** Carpet colour for a season (species summer colour, autumn straw, winter colour). */
export function carpetColour(s: Species, season: Season): string {
  const summer = s.render.summerColour ?? '#9fb06a';
  if (season === 'summer') return s.id === 'prairie-dropseed' ? '#a0ad55' : summer;
  if (season === 'spring') return '#9cc463';
  if (season === 'fall') return '#bfa265';
  return s.appearance.winterColour ?? '#b39c68';
}

/** Colour of the ground under a matrix: a green-brown so gaps read as low growth, not soil. */
export function carpetGround(season: Season): string {
  return season === 'winter' ? '#8c7c5c' : season === 'fall' ? '#7c7344' : '#87914b';
}

/**
 * A closed carpet of tufts filling `polygon` (minus `exclude` shapes such as drifts).
 * `height` is the species height for the chosen age; tufts vary +-15%.
 */
export function buildCarpet(a: {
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
  const h = a.height * (a.season === 'spring' ? 0.55 : a.season === 'winter' ? 0.8 : 1);
  for (let y = y0 + spacing / 2; y < y1; y += spacing)
    for (let x = x0 + spacing / 2; x < x1; x += spacing) {
      const p: Vec2 = [x + rng.range(-0.45, 0.45) * spacing, y + rng.range(-0.45, 0.45) * spacing];
      if (!contains(shape, p) || a.exclude.some((e) => contains(e, p))) continue;
      const hh = h * (0.7 + rng.next() * 0.5) * (a.species.id === 'prairie-dropseed' ? 0.74 : 1);
      const wide = Math.max(spacing * 2.2, hh * 1.04) * (0.8 + rng.next() * 0.4);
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
    color: carpetColour(a.species, a.season),
    vertexColors: true,
    roughness: 0.92,
    side: THREE.DoubleSide,
  });
  const im = new THREE.InstancedMesh(grassTuftGeometry(), material, mats.length);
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
      for (let i = 0; i < 90; i++) {
        const x = rng.range(6, 250),
          y = rng.range(95, 205);
        ctx.beginPath();
        ctx.moveTo(128 + rng.range(-30, 30), 256);
        ctx.quadraticCurveTo(128, rng.range(65, 160), x, y);
        ctx.lineWidth = rng.range(1, 3);
        ctx.strokeStyle =
          a.season === 'summer'
            ? i % 2
              ? '#aeba66'
              : '#627437'
            : carpetColour(a.species, a.season);
        ctx.stroke();
      }
      if (a.species.id === 'prairie-dropseed')
        for (let j = 0; j < 9; j++) {
          const x = rng.range(44, 212),
            y = rng.range(10, 83);
          ctx.beginPath();
          ctx.moveTo(128, 240);
          ctx.lineTo(x, y);
          ctx.lineWidth = 0.65;
          ctx.strokeStyle = '#e4c68c';
          ctx.stroke();
          for (let k = 0; k < 34; k++) {
            const t = rng.next();
            ctx.fillStyle = k % 3 ? '#fff2b5' : '#daac69';
            ctx.fillRect(x + (128 - x) * 0.23 * t + rng.range(-14, 14) * t, y + 44 * t, 1.5, 2.6);
          }
        }
      const sprayCanvas = canvas.cloneNode() as HTMLCanvasElement;
      sprayCanvas.getContext('2d')!.drawImage(canvas, 0, 0);
      const map = new THREE.CanvasTexture(sprayCanvas);
      map.colorSpace = THREE.SRGBColorSpace;
      map.userData.meadow = true;
      const veil = new THREE.InstancedMesh(
        new THREE.PlaneGeometry(1.25, 1).translate(0, 0.5, 0),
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
      if (a.season === 'summer' && a.species.id === 'prairie-dropseed') {
        // Low, drooping skirt, opaque at the crown and cut through at the tips.
        // A pitched cross catches the overhead view as well as the eye-level walk.
        ctx.clearRect(0, 0, 256, 256);
        for (let i = 0; i < 390; i++) {
          const dx = rng.range(-125, 125);
          ctx.beginPath();
          ctx.moveTo(128 + rng.range(-42, 42), 256);
          ctx.quadraticCurveTo(
            128 + 0.54 * dx,
            rng.range(-55, 115),
            128 + dx,
            Math.abs(dx) * 1.05 + rng.range(14, 94),
          );
          ctx.strokeStyle = ['#647535', '#8b9744', '#46562e', '#a3ad5f'][i % 4]!;
          ctx.lineWidth = rng.range(1, 5);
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
            blades.quadraticCurveTo(768 + dx * 0.42 + detail.range(2, 6), bend + 5, root + 5, 512);
            blades.fillStyle = ['#899b47', '#627632', '#a1ac55', '#535f30'][i % 4]!;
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
            alphaTest: 0.36,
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

const LEAF_COLOURS: Record<Season, string[]> = {
  spring: ['#8fbf55', '#a3cc66', '#7fb04a'],
  summer: ['#3f6b2f', '#4d7a35', '#5d8a3a', '#355e2a'],
  fall: ['#a8282a', '#c2452b', '#8e1f3a', '#b8563a'],
  winter: [],
};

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
  const W = Math.max(0.6, a.width);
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
  const colours = LEAF_COLOURS[a.season];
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
  const colours = LEAF_COLOURS[a.season];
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
      const s = 0.13 * (0.75 + rng.next() * 0.5);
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
