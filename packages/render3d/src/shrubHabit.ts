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
  'american-highbush-cranberry': profile(9, 0.16, 0.22, 0.52, 0.26, 0.081, '#775e50'),
  'american-elderberry': profile(7, 0.29, 0.32, 0.57, 0.29, 0.126, '#857865'),
  'gray-dogwood': profile(16, 0.51, 0.13, 0.34, 0.21, 0.064, '#797572'),
  nannyberry: profile(5, 0.08, 0.14, 0.32, 0.32, 0.077, '#5a5047'),
  ninebark: profile(11, 0.075, 0.44, 0.68, 0.2, 0.064, '#895137'),
  'american-plum': profile(6, 0.27, 0.15, 0.43, 0.32, 0.044, '#4f4039'),
  'red-osier-dogwood': profile(15, 0.32, 0.09, 0.37, 0.18, 0.071, '#bd302a'),
  'smooth-wild-rose': profile(7, 0.22, 0.48, 0.72, 0.21, 0.035, '#a04e40'),
  'fragrant-sumac': profile(10, 0.33, 0.31, 0.66, 0.28, 0.033, '#78513b'),
  winterberry: profile(12, 0.21, 0.1, 0.41, 0.19, 0.014, '#634234'),
  'lowbush-blueberry': profile(17, 0.67, 0.08, 0.41, 0.17, 0.012, '#9b5242'),
  kinnikinnick: profile(12, 0.07, 0.08, 0.64, 0.21, 0.009, '#934933'),
};
// Illustrative blade/leaflet lengths (metres), from NC State Plant Toolbox
// accounts linked in render/foliage.json (rose: Minnesota Wildflowers).
const blade: Record<keyof typeof forms, number> = {
  'arrowwood-viburnum': 0.119,
  'black-raspberry': 0.076,
  buttonbush: 0.165,
  'american-highbush-cranberry': 0.128,
  'american-elderberry': 0.135,
  'gray-dogwood': 0.113,
  nannyberry: 0.108,
  ninebark: 0.076,
  'american-plum': 0.116,
  'red-osier-dogwood': 0.125,
  'smooth-wild-rose': 0.052,
  'fragrant-sumac': 0.075,
  winterberry: 0.076,
  'lowbush-blueberry': 0.045,
  kinnikinnick: 0.024,
};
// A repeat is a pair of overlapping blades on a twig. Map the spray in
// metres so a taller shrub gains leaves rather than growing giant ones.
function leafPairs() {
  const n = 64,
    pixels = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) / n,
        y = (j + 0.5) / n;
      const t = (y + (x < 0.5 ? 0.21 : 0) + 1 - Math.abs(x - 0.5) * 0.58) % 1;
      const edge = Math.abs(x - 0.5) * 2,
        inside = edge < 0.18 + 1.13 * Math.sin(Math.PI * t) ** 0.56;
      const shade = Math.round(255 * (edge < 0.025 ? 1 : 0.76 + 0.24 * Math.sin(t * Math.PI)));
      pixels.set([shade, shade, shade, inside ? 255 : 0], 4 * (i + n * j));
    }
  const map = new T.DataTexture(pixels, n, n);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}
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
  const length = blade[id as keyof typeof forms],
    f = forms[id as keyof typeof forms],
    mat = id === 'kinnikinnick';
  const globe = id === 'buttonbush',
    holly = id === 'winterberry',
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
    uv: number[] = [],
    tips: T.Vector3[] = [];
  const bark = new T.Color(f.bark),
    leaf = new T.Color(state.leaf ?? state.tint);
  if (globe && month === 10) leaf.lerp(new T.Color('#f1d958'), 0.54);
  if (globe && month >= 5 && month <= 9) leaf.set('#507340');
  function tri(a: T.Vector3, b: T.Vector3, c: T.Vector3, color: T.Color) {
    for (const p of [a, b, c]) {
      pos.push(p.x, p.y, p.z);
      uv.push(0.5, 0.5);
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
      const angle = a + j * 2.4,
        r = w * scale * noise(0.051, 0.133) * (far ? 1.14 : 1),
        rise = h * scale * noise(-0.07, 0.117);
      const mid = offset(p, angle, r * 0.53, rise * 0.65),
        tip = offset(p, angle, r, rise),
        width = r * 0.41;
      const color = leaf.clone().multiplyScalar(noise(0.63, 1.32));
      // Show mixed stages of fall colour on exposed sprays, rather than
      // turning every leaflet the same shade on the first day of October.
      if (month === 10 && j % 3 === 0 && (id.includes('dogwood') || id === 'smooth-wild-rose'))
        color.lerp(new T.Color('#df9836'), 0.72);
      for (const sign of [-1, 1]) {
        tri(p, offset(mid, angle + sign * 1.57, width, h * 0.024 * scale), tip, color);
        const repeats = Math.max(1, p.distanceTo(tip) / length);
        uv[uv.length - 4] = 0.5 + (sign * width) / length;
        uv[uv.length - 3] += repeats * 0.53;
        uv[uv.length - 1] += repeats;
      }
    }
  }
  function display(p: T.Vector3, a: number) {
    if (globe || holly || fruit) {
      tips.push(p);
      return;
    }
    if (!flower) return;
    const color = new T.Color(flower);
    const pale = flower && color.b > 0.46 && color.g > 0.55;
    const r = Math.min(w * 0.067, f.head * (pale ? 1.27 : 1));
    const flat =
      id === 'american-elderberry' ||
      id === 'red-osier-dogwood' ||
      id.includes('viburnum') ||
      id === 'nannyberry';
    const head = offset(p, a, r * 0.64, r * (pale ? 1.98 : 0.92));
    stem(p, head, r * 0.092);
    const n = far ? 6 : 10;
    for (let j = 0; j < n; j++) {
      const angle = (j * 2 * Math.PI) / n,
        reach = r * noise(0.76, 1.17),
        height = r * (flat ? 0.32 : 0.68);
      const edge = offset(head, angle, reach, noise(-0.18, 0.18) * r),
        next = offset(head, angle + 6.29 / n, reach, 0);
      const petal = pale && j !== 0 ? new T.Color('#fffdf5').multiplyScalar(1.85) : color;
      tri(edge, next, offset(head, a, 0, height), petal);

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
      if (holly && (fruit || flower) && k > 1)
        for (let j = 1; j <= 4; j++) tips.push(prev.clone().lerp(point, j / 4));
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
        const mid = point.clone().lerp(fork, 0.52);

        if (fruit || (holly && flower) || (globe && flower)) tips.push(fork, mid);
        if (holly) {
          // Short fruiting laterals carry clusters through the leaf canopy.
          for (const sign of [-1, 1]) {
            const end = offset(tip, angle + sign * 0.93, w * 0.136, h * (sign * 0.074 + 0.033));
            stem(tip, end, radius * 0.18);
            if (fruit || flower)
              for (let j = 1; j <= 5; j++) tips.push(tip.clone().lerp(end, j / 5));
          }
        } else if (globe || fruit) {
          const outer = offset(tip, angle, Math.min(w * 0.1, 0.19), h * 0.034);
          stem(tip, outer, radius * 0.24);
          tips.push(outer);
          if (!globe || flower || !state.leaf) tips.push(tip.clone().lerp(outer, 0.53));
        }
        // Holly fruits along the wood, not just at the end of each shoot.
        if (holly && (fruit || flower)) {
          for (const t of [0.24, 0.76]) tips.push(point.clone().lerp(fork, t));
          for (const t of [0.25, 0.5, 0.75]) tips.push(fork.clone().lerp(tip, t));
        }
        spray(tip, angle, holly && (flower || fruit) ? 0.58 : flower ? 0.74 : 1);
        if (k >= segments - 2 || nine || globe || holly || fruit || id === 'american-plum')
          display(tip, angle);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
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
    new T.MeshLambertMaterial({
      vertexColors: true,
      map: state.leaf ? leafPairs() : null,
      alphaTest: 0.49,
      side: T.DoubleSide,
    }),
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
      false,
    );
    mesh.add(group);
  }
  return mesh;
}
