import * as T from 'three';
import { createRng, hashString } from '@fstg/engine';
import type { Species } from '@fstg/schemas';
import { dressCrown, fruitColour } from './crownDetail';
import { monthLook, type Age } from './look';

// Illustrative proportions within the pack envelope, not growth data. Michigan
// Flora 868 (gray dogwood), MSU's Bark to bloom, Morton common ninebark,
// Illinois Wildflowers American hazelnut and NC State Plant Toolbox accounts.
// Root spread, bow above the chord, outer cane drop, lateral length, head radius (m).
function profile(
  stems: number,
  root: number,
  bow: number,
  drop: number,
  side: number,
  head: number,
  bark: string,
) {
  return { stems, root, bow, drop, side, head, bark };
}
const forms = {
  'arrowwood-viburnum': profile(14, 0.44, 0.04, 0.3, 0.18, 0.067, '#71655c'),
  'black-raspberry': profile(8, 0.18, 0.63, 0.93, 0.14, 0.026, '#957689'),
  buttonbush: profile(8, 0.13, 0.19, 0.45, 0.26, 0, '#715644'),
  'black-chokeberry': profile(11, 0.39, 0.14, 0.51, 0.19, 0.039, '#68453a'),
  'american-highbush-cranberry': profile(9, 0.16, 0.22, 0.52, 0.26, 0.081, '#775e50'),
  'northern-bush-honeysuckle': profile(13, 0.48, 0.24, 0.54, 0.16, 0.026, '#975537'),
  'american-elderberry': profile(7, 0.29, 0.32, 0.57, 0.29, 0.126, '#857865'),
  'gray-dogwood': profile(16, 0.51, 0.13, 0.34, 0.21, 0.064, '#797572'),
  'american-hazelnut': profile(15, 0.43, 0.09, 0.47, 0.23, 0.013, '#77543a'),
  'creeping-juniper': profile(16, 0.06, 0.04, 0.71, 0.24, 0, '#695248'),
  nannyberry: profile(5, 0.08, 0.14, 0.32, 0.32, 0.077, '#5a5047'),
  ninebark: profile(11, 0.075, 0.44, 0.68, 0.2, 0.064, '#895137'),
  'new-jersey-tea': profile(15, 0.19, 0.18, 0.55, 0.19, 0.044, '#836146'),
  'american-plum': profile(6, 0.27, 0.15, 0.43, 0.32, 0.044, '#4f4039'),
  'red-osier-dogwood': profile(15, 0.32, 0.09, 0.37, 0.18, 0.071, '#bd302a'),
  'smooth-wild-rose': profile(7, 0.22, 0.48, 0.72, 0.21, 0.035, '#a04e40'),
  'fragrant-sumac': profile(10, 0.33, 0.31, 0.66, 0.28, 0.033, '#78513b'),
  winterberry: profile(12, 0.21, 0.1, 0.41, 0.19, 0.014, '#634234'),
  'american-witch-hazel': profile(4, 0.05, 0.19, 0.51, 0.36, 0.04, '#655344'),
  'lowbush-blueberry': profile(17, 0.67, 0.08, 0.41, 0.17, 0.012, '#9b5242'),
  kinnikinnick: profile(12, 0.07, 0.08, 0.64, 0.21, 0.009, '#934933'),
};
const V = T.Vector3;
const offset = (p: T.Vector3, a: number, r: number, y: number) =>
  new V(p.x + Math.cos(a) * r, p.y + y, p.z + Math.sin(a) * r);

export function shrubHabit(
  s: Species,
  month: number,
  h: number,
  w: number,
  far: boolean,
  age: Age,
  shoots: number,
) {
  const id = s.id;
  if (!Object.hasOwn(forms, id)) return null;
  const f = forms[id as keyof typeof forms],
    mat = id === 'kinnikinnick' || id === 'creeping-juniper',
    juniper = id === 'creeping-juniper';
  const globe = id === 'buttonbush',
    holly = id === 'winterberry',
    hazel = id === 'american-hazelnut',
    nine = id === 'ninebark';
  const state = monthLook(s, month),
    flower = age === 'year1' ? null : state.flower,
    fruit = age === 'year1' ? null : fruitColour(s, month);
  const rng = createRng(hashString(id)),
    surface = createRng(hashString(id + ':sprays'));
  const rand = (lo: number, hi: number) => rng.range(lo, hi),
    noise = (lo: number, hi: number) => surface.range(lo, hi);
  const pos: number[] = [],
    rgb: number[] = [],
    tips: T.Vector3[] = [];
  const bark = new T.Color(f.bark),
    leaf = new T.Color(state.leaf ?? state.tint);
  function tri(a: T.Vector3, b: T.Vector3, c: T.Vector3, color: T.Color) {
    for (const p of [a, b, c]) {
      pos.push(p.x, p.y, p.z);
      rgb.push(color.r, color.g, color.b);
    }
  }
  function stem(p: T.Vector3, q: T.Vector3, r: number, color = bark, peel = false) {
    const axis = q.clone().sub(p).normalize(),
      u = new V(0, 0, 1).cross(axis).normalize(),
      v = axis.clone().cross(u);
    const ring = (a: number) =>
      u
        .clone()
        .multiplyScalar(Math.cos(a) * r)
        .addScaledVector(v, Math.sin(a) * r);
    for (let i = 0; i < 3; i++) {
      const l = ring(i * 2.0944),
        right = ring((i + 1) * 2.0944),
        a = p.clone().add(l),
        b = p.clone().add(right),
        c = q.clone().addScaledVector(l, 0.68),
        d = q.clone().addScaledVector(right, 0.68);
      tri(a, b, c, color);
      tri(c, b, d, color);
      if (peel) {
        const base = a.clone().lerp(c, 0.16 + i * 0.09),
          lip = base.clone().lerp(c, 0.54).addScaledVector(l, 0.94);
        tri(base, base.clone().lerp(b, 0.47), lip, new T.Color('#d99d6b'));
        tri(base, lip, c, new T.Color('#563322'));
      }
    }
  }
  // Folded sprays radiate from actual nodes. Keep branch random draws separate
  // from surface detail so changing month or distance doesn't move the stems.
  function spray(p: T.Vector3, a: number, scale: number) {
    if (!state.leaf) return;
    const n = far ? 6 : 10;
    for (let j = 0; j < n; j++) {
      const angle = a + (juniper ? noise(-0.9, 0.9) : j * 2.4),
        r = w * scale * noise(0.051, 0.133) * (far ? 1.14 : 1),
        rise = h * scale * noise(-0.07, 0.117);
      const mid = offset(p, angle, r * 0.53, rise * 0.65),
        tip = offset(p, angle, r, rise),
        width = r * (juniper ? 0.18 : 0.41);
      const color = leaf.clone().multiplyScalar(noise(0.63, 1.32));
      // Show mixed stages of fall colour on exposed sprays, rather than
      // turning every leaflet the same shade on the first day of October.
      if (
        month === 10 &&
        j % 3 === 0 &&
        (id.includes('dogwood') ||
          id === 'black-chokeberry' ||
          id === 'smooth-wild-rose' ||
          id === 'northern-bush-honeysuckle')
      )
        color.lerp(new T.Color('#df9836'), 0.72);
      if (juniper && j % 3 === 0) color.lerp(new T.Color('#778485'), 0.81);
      for (const sign of [-1, 1])
        tri(p, offset(mid, angle + sign * 1.57, width, h * 0.024 * scale), tip, color);
    }
  }
  function display(p: T.Vector3, a: number) {
    if (globe || holly) {
      tips.push(p);
      return;
    }
    if (!flower && !fruit) return;
    const color = new T.Color(flower ?? fruit!);
    const pale = flower && color.b > 0.46 && color.g > 0.55;
    const r = Math.min(
      w * 0.067,
      flower ? f.head * (pale ? 1.27 : 1) : id === 'american-plum' ? 0.029 : 0.021,
    );
    if (hazel && flower) {
      for (let j = 0; j < 2; j++)
        stem(
          p,
          offset(p, a + j * 3, 0.019, -noise(0.068, 0.102)),
          r,
          j ? color : new T.Color('#c1b478'),
        );
      return;
    }
    const flat =
      id === 'american-elderberry' ||
      id === 'red-osier-dogwood' ||
      id.includes('viburnum') ||
      id === 'nannyberry';
    const ribbon = id === 'american-witch-hazel',
      tube = id === 'northern-bush-honeysuckle',
      puff = id === 'new-jersey-tea';
    const head = offset(p, a, r * 0.64, flower ? r * (pale ? 1.98 : 0.92) : -r * 1.2);
    stem(p, head, r * 0.092, id === 'gray-dogwood' && fruit ? new T.Color('#bd382b') : bark);
    const n = far ? 6 : 10;
    for (let j = 0; j < n; j++) {
      const angle = (j * 2 * Math.PI) / n,
        reach = r * noise(0.76, 1.17),
        height = r * (tube ? 1.2 : flat ? 0.32 : puff ? 1 : 0.68);
      const edge = offset(head, angle, reach, noise(-0.18, 0.18) * r),
        next = offset(head, angle + (ribbon ? 0.18 : tube ? 0.38 : 6.29 / n), reach, 0);
      const petal = pale && j !== 0 ? new T.Color('#fffdf5').multiplyScalar(1.85) : color;
      tri(edge, next, offset(head, a, 0, height), petal);
      if (!ribbon && !tube)
        tri(next, edge, offset(head, a, 0, -height * 0.87), petal.clone().multiplyScalar(0.8));
      if (flower && id === 'american-highbush-cranberry' && j % 2 === 0)
        tri(edge, next, offset(head, angle + 0.36, r * 1.48, r * 0.23), color);
    }
  }
  const count = Math.max(3, Math.round(f.stems * shoots)),
    radius = Math.min(h, w) * 0.009;
  for (let i = 0; i < count; i++) {
    const a = i * 2.4 + rand(-0.24, 0.24),
      t = Math.sqrt((i + 0.4) / count),
      reach = w * 0.46 * t;
    const root = offset(new V(), a, reach * f.root, 0),
      height = h * (1 - t * t * f.drop) * rand(0.84, 1.06);
    const wood = id === 'red-osier-dogwood' && i % 4 === 0 ? new T.Color('#805046') : bark;
    let prev = root;
    const segments = f.stems <= 6 ? 8 : 6;
    for (let k = 1; k <= segments; k++) {
      const u = k / segments,
        bend = 4 * u * (1 - u) * t * f.bow;
      const y = mat ? height * u * 0.53 : height * u + h * bend;
      const point = offset(
        root,
        a + rand(-0.1, 0.1),
        reach * (1 - f.root) * Math.pow(u, 1 + f.bow),
        y,
      );
      stem(prev, point, radius * (1.62 - u), wood, nine && k < 4);
      prev = point;
      if (k === segments) {
        spray(point, a, 0.93);
        display(point, a);
      }
      if (k < (mat || f.root > 0.3 ? 1 : f.stems <= 6 ? 3 : 2)) continue;
      const pairs = f.stems <= 9 || id.includes('dogwood') ? 2 : 1;
      for (let side = 0; side < pairs; side++) {
        const angle = a + ((k + side) % 2 ? 1 : -1) * rand(0.63, 1.75),
          len = w * f.side * rand(0.47, 1.05);
        const fork = offset(point, angle, len * 0.6, h * rand(0.03, mat ? 0.32 : 0.135));
        const tip = offset(
          fork,
          angle + rand(-0.84, 0.84),
          len * 0.4,
          h * rand(0.012, mat ? 0.43 : 0.126),
        );
        stem(point, fork, radius * 0.55);
        stem(fork, tip, radius * 0.38);
        if (!far || k % 2 === 0) spray(fork, angle, 0.83);
        spray(tip, angle, flower ? 0.74 : 1);
        if (k >= segments - 2 || nine || holly || id === 'american-plum') display(tip, angle);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!,
    size = box.getSize(new V());
  const fit = new T.Matrix4()
    .makeScale(w / size.x, h / size.y, w / size.z)
    .multiply(new T.Matrix4().makeTranslation(0, -box.min.y, 0));
  geometry.applyMatrix4(fit);
  geometry.computeVertexNormals();
  const mesh = new T.Mesh(
    geometry,
    new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }),
  );
  if (tips.length) {
    const group = new T.Group();
    dressCrown(
      group,
      s,
      month,
      h,
      age,
      tips.map((p) => p.applyMatrix4(fit)),
    );
    mesh.add(group);
  }
  return mesh;
}
