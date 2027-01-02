import { createRng, hashString } from '@fstg/engine';
import type { Species } from '@fstg/schemas';
import * as T from 'three';
import { dressCrown } from './crownDetail';
import { monthLook, type Age } from './look';

// Drawing estimates, not new pack traits. The maple and pagoda have their own
// oval and shelf recipes in habits.ts. See NC State Plant Toolbox accounts
// for Asimina triloba, Cercis canadensis and Betula alleghaniensis, Morton
// Arboretum (ironwood) and MSU Extension's Michigan fall color lineup.
const forms = {
  'american-hophornbeam': { stems: 1, limbs: 25, clear: 0.24, bark: '#77695d' },
  'eastern-redbud': { stems: 4, limbs: 6, clear: 0.33, bark: '#624239' },
  pawpaw: { stems: 1, limbs: 21, clear: 0.18, bark: '#65594a' },
  serviceberry: { stems: 6, limbs: 5, clear: 0.36, bark: '#81766c' },
  'northern-white-cedar': { stems: 1, limbs: 64, clear: 0.05, bark: '#865f49' },
  tamarack: { stems: 1, limbs: 55, clear: 0.14, bark: '#724c39' },
  'yellow-birch': { stems: 1, limbs: 23, clear: 0.27, bark: '#bc935c' },
  'paper-birch': { stems: 3, limbs: 9, clear: 0.35, bark: '#eee6d9' },
  chokecherry: { stems: 3, limbs: 8, clear: 0.18, bark: '#54413d' },
};
const V = T.Vector3;
const radial = (p: T.Vector3, a: number, r: number, y: number) =>
  new V(p.x + r * Math.cos(a), p.y + y, p.z + r * Math.sin(a));

/** Shared branch skeleton across seasons and LODs. Only surface sampling
 * changes with distance. Branch lengths are fractions of the pack envelope. */
export function treeHabit(s: Species, month: number, h: number, w: number, far: boolean, age: Age) {
  const id = s.id;
  if (!Object.hasOwn(forms, id)) return null;
  const form = forms[id as keyof typeof forms];
  const cedar = id === 'northern-white-cedar',
    larch = id === 'tamarack',
    cone = cedar || larch;
  const redbud = id === 'eastern-redbud',
    paw = id === 'pawpaw',
    service = id === 'serviceberry',
    cherry = id === 'chokecherry',
    iron = id === 'american-hophornbeam';
  const paper = id === 'paper-birch',
    yellow = id === 'yellow-birch',
    birch = paper || yellow;
  const state = monthLook(s, month),
    young = age !== 'mature';
  const flower = age === 'year1' ? null : state.flower;
  const rng = createRng(hashString(id)),
    surface = createRng(hashString(id + ':flush'));
  const rand = (lo: number, hi: number) => rng.range(lo, hi),
    noise = (lo: number, hi: number) => surface.range(lo, hi);
  const pos: number[] = [],
    rgb: number[] = [],
    tips: T.Vector3[] = [];
  const wood = new T.Color(form.bark),
    twig = new T.Color(birch ? '#755341' : form.bark),
    green = new T.Color(state.tint);
  function tri(a: T.Vector3, b: T.Vector3, c: T.Vector3, tint: T.Color) {
    for (const p of [a, b, c]) {
      pos.push(p.x, p.y, p.z);
      rgb.push(tint.r, tint.g, tint.b);
    }
  }
  // A tapered tube, including horizontal limbs. Share the end centres of
  // consecutive segments; mark the light birch boles with short dark bars.
  function limb(p: T.Vector3, q: T.Vector3, r: number, end: number, trunk = false) {
    const axis = q.clone().sub(p).normalize();
    const u = new V(0, 0, 1).cross(axis).normalize(),
      v = axis.clone().cross(u);
    const ring = (x: T.Vector3, a: number, d: number) =>
      x
        .clone()
        .addScaledVector(u, d * Math.cos(a))
        .addScaledVector(v, d * Math.sin(a));
    const n = trunk ? 8 : 3,
      tint = trunk ? wood : twig;
    for (let i = 0; i < n; i++) {
      const a = (i * 2 * Math.PI) / n,
        b = ((i + 1) * 2 * Math.PI) / n;
      const l = ring(p, a, r),
        right = ring(p, b, r),
        top = ring(q, a, end),
        other = ring(q, b, end);
      tri(l, right, top, tint);
      tri(top, right, other, tint);
      if (birch && trunk && !far) {
        const t = noise(0.1, 0.85),
          start = l
            .clone()
            .lerp(top, t)
            .addScaledVector(axis, 0.001 * h);
        const mark = start.clone().lerp(right.clone().lerp(other, t), 0.8);
        const out = ring(new V(), (a + b) / 2, r * 0.04);
        tri(start.add(out), mark.add(out), start.clone().addScaledVector(axis, h * 0.004), twig);
      }
    }
  }
  // Folded sprays. Pawpaw has a long hanging blade, broadest below the
  // middle. Cedar fans climb; larch tufts radiate from short spurs.
  function flush(p: T.Vector3, a: number, scale: number) {
    if (!state.leaf || (redbud && flower)) return;
    const count = far ? 4 : cone ? 7 : 9;
    const size =
      w *
      (cedar ? 0.125 : larch ? 0.114 : paw ? 0.081 : iron ? 0.061 : 0.073) *
      scale *
      (far ? 1.42 : 1);
    for (let i = 0; i < count; i++) {
      const b = a + (cone ? noise(-1.25, 1.25) : 2.4 * i),
        len = size * noise(0.52, 1.17);
      const rise = paw
        ? noise(-1.12, -0.55)
        : cedar
          ? noise(0.55, 1.95)
          : larch
            ? noise(-0.58, 0.84)
            : noise(-0.68, 0.63);
      const tip = radial(p, b, len, len * rise),
        mid = p.clone().lerp(tip, paw ? 0.65 : redbud ? 0.32 : 0.49);
      mid.y += len * (paw ? 0.26 : 0.14);
      const width = len * (larch ? 0.14 : paw ? 0.23 : redbud ? 0.52 : 0.37);
      const tone = green.clone().multiplyScalar(noise(0.62, 1.45));
      for (const sign of [-1, 1])
        tri(p, radial(mid, b + (sign * Math.PI) / 2, width, -0.09 * len), tip, tone);
    }
  }
  function cluster(p: T.Vector3, r: number, length: number, c: T.Color) {
    const end = radial(p, 0, 0, length);
    for (let i = 0; i < 5; i++)
      tri(
        radial(p, (i * 2 * Math.PI) / 5, r, 0),
        radial(p, ((i + 1) * 2 * Math.PI) / 5, r, 0),
        end,
        c,
      );
  }
  function bloomAlong(p: T.Vector3, q: T.Vector3) {
    if (!redbud || !flower) return;
    const n = Math.ceil(p.distanceTo(q) / (far ? 0.19 : 0.105));
    for (let j = 0; j < n; j++) {
      const bud = p.clone().lerp(q, (j + 0.5) / n),
        r = noise(0.024, 0.052) * (far ? 1.35 : 1);
      cluster(bud, r, r * 1.5, new T.Color(flower));
      if (!far) cluster(bud, r, -r, new T.Color('#b93181'));
    }
  }
  const stems = young ? Math.min(form.stems, 3) : form.stems;
  const branches = Math.round(form.limbs * (young ? 0.72 : 1));
  const base = Math.min(h * 0.018, w * 0.032) / Math.sqrt(stems);
  const crotch = new V(0, redbud ? h * 0.19 : 0, 0);
  if (redbud) limb(new V(), crotch, base * 2.7, base * 1.8, true);
  for (let j = 0; j < stems; j++) {
    const dir = (j * 2 * Math.PI) / stems + rand(-0.35, 0.35);
    const height = h * (j === 0 ? 1 : rand(0.75, 0.98));
    const reach = w * (stems === 1 ? (cone ? 0.008 : 0.04) : redbud ? 0.32 : service ? 0.24 : 0.17);
    const leader = (t: number) =>
      radial(crotch, dir, reach * t ** (redbud ? 1.55 : 0.82), (height - crotch.y) * t);
    let prev = crotch;
    for (let i = 0; i < branches; i++) {
      const t = i / (branches - 1),
        f = form.clear + (1 - form.clear) * t;
      const root = leader(f),
        thick = base * (1 - 0.91 * f);
      limb(
        prev,
        root,
        i === 0
          ? base * 1.38
          : base * (1 - 0.91 * (form.clear + ((1 - form.clear) * (i - 1)) / (branches - 1))),
        thick,
        true,
      );
      if (i > 0) bloomAlong(prev, root);
      prev = root;
      const a = dir + i * 2.4 + rand(-0.49, 0.49);
      const taper = cone || paw || (yellow && young);
      const profile = taper ? (1 - t) ** 0.82 : Math.sqrt(1 - (1.65 * t - 0.67) ** 2);
      const span = w * (stems === 1 ? 0.41 : 0.25) * rand(0.76, 1.08) * profile;
      const rise =
        (height - root.y) *
        (cedar ? 0.24 : larch ? 0.025 : paw ? 0.18 : iron ? 0.21 : redbud ? 0.58 : 0.4);
      const bend = radial(
        root,
        a + rand(-0.28, 0.28),
        span * 0.49,
        rise * (iron ? 1.12 : larch ? -1 : 0.54),
      );
      const end = radial(root, a, span, rise);
      if (span > 0) {
        limb(root, bend, thick * 0.6, thick * 0.3);
        limb(bend, end, thick * 0.3, base * 0.038);
        bloomAlong(root, bend);
        bloomAlong(bend, end);
      }
      const forks = cone ? 6 : 10;
      for (let k = 0; k < forks; k++) {
        const x = (k + 1) / forks;
        const p = x < 0.5 ? root.clone().lerp(bend, 2 * x) : bend.clone().lerp(end, 2 * x - 1);
        const b = a + (k % 2 ? 1 : -1) * rand(0.61, 1.55);
        const scale = taper ? 0.25 + 0.75 * profile : 1;
        const q = radial(
          p,
          b,
          w * scale * rand(0.045, 0.115),
          h *
            scale *
            (iron
              ? rand(-0.084, 0.026)
              : larch
                ? rand(-0.031, 0.017)
                : rand(0.012, cedar ? 0.077 : 0.107)),
        );
        limb(p, q, base * (far ? 0.18 : 0.135), base * (far ? 0.065 : 0.035));
        bloomAlong(p, q);
        if (paw || service) tips.push(q);
        if (flower && !paw && !service && !redbud)
          cluster(q, cherry ? 0.042 : 0.021, cherry ? 0.16 : -0.105, new T.Color(flower));
        if (iron && !young && month >= 7 && month <= 9 && k % 3 === 0)
          cluster(q, 0.045, -0.125, new T.Color('#c3c779'));
        for (let m = 0; m < 3; m++) {
          const start = p.clone().lerp(q, (m + 1) / 3);
          const bud = radial(
            start,
            b + 2.4 * m,
            scale * w * rand(0.025, 0.069),
            scale * h * rand(iron ? -0.046 : -0.013, cone ? 0.019 : 0.043),
          );
          if (!far) {
            limb(start, bud, base * 0.05, base * 0.012);
            if (m === 2) bloomAlong(start, bud);
          }
          if (!far || m !== 1) flush(far ? start : bud, b + 2.4 * m, scale);
        }
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
  geo.computeBoundingBox();
  const box = geo.boundingBox!,
    size = box.getSize(new V());
  const fit = new T.Matrix4()
    .makeScale(w / size.x, h / size.y, w / size.z)
    .multiply(new T.Matrix4().makeTranslation(0, -box.min.y, 0));
  geo.applyMatrix4(fit);
  geo.computeVertexNormals();
  const mesh = new T.Mesh(
    geo,
    new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }),
  );
  if (tips.length) {
    const display = new T.Group();
    dressCrown(
      display,
      s,
      month,
      h,
      age,
      tips.map((p) => p.applyMatrix4(fit)),
    );
    mesh.add(display);
  }
  return mesh;
}
