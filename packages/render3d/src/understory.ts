import { Color, Vector3 } from 'three';
import type { Species } from '@fstg/schemas';
import type { monthLook } from './look';

// Drawing estimates, not bloom records. Keep cultivated proxies and the
// separately calibrated dropseed fountain on their own render paths.
const heads = {
  'little-bluestem': 'silk',
  switchgrass: 'cloud',
  bluejoint: 'panicle',
  'canada-wildrye': 'nodding',
  'bottlebrush-grass': 'brush',
  'grays-sedge': 'mace',
  'fox-sedge': 'fox',
  'tussock-sedge': 'cylinder',
  'soft-rush': 'lateral',
  'pennsylvania-sedge': 'spring',
  'bristleleaf-sedge': 'spring',
  'christmas-fern': 'leather',
  'marginal-woodfern': 'divided',
  'sensitive-fern': 'bead',
  'cinnamon-fern': 'cinnamon',
} as const;
export const hasUnderstory = (id: string) => Object.hasOwn(heads, id);

type Point = Vector3;
type Pen = {
  strip: (a: Point, b: Point, angle: number, width: number, end: number, c: string) => void;
  stem: (a: Point, b: Point, width: number, c: string) => void;
  rand: (a: number, b: number) => number;
};
const at = (p: Point, a: number, r: number, y = 0) =>
  new Vector3(p.x + r * Math.cos(a), p.y + y, p.z + r * Math.sin(a));
const shade = (c: string, n: number) => new Color(c).multiplyScalar(n).getStyle();
const root = new Vector3();

/** Write to the same triangles for close views and projected field cards.
 * Return the share of full height occupied this month, before yard scaling. */
export function understory(
  s: Species,
  month: number,
  state: ReturnType<typeof monthLook>,
  h: number,
  w: number,
  shoots: number,
  { strip, stem, rand }: Pen,
) {
  const kind = heads[s.id as keyof typeof heads];
  const winter = state.standing;
  const leaf = kind === 'silk' && month === 9 ? '#a65d40' : state.tint;
  const count = (n: number) => Math.max(2, Math.round(n * shoots));
  // A small spindle can be a bead, a grain or one scale of a fertile spike.
  function grain(p: Point, a: number, r: number, l: number, c: string) {
    const mid = at(p, a, 0, l * 0.48);
    for (const d of [a, a + Math.PI / 2]) {
      strip(p, mid, d, r * 0.22, r, c);
      strip(mid, at(p, a, 0, l), d, r, 0, c);
    }
  }
  if (s.form.kind === 'fern') {
    const broad = kind === 'bead',
      fine = kind === 'divided' || kind === 'cinnamon';
    const pairs = broad ? 7 : fine ? 14 : 17;
    if (!winter)
      for (let i = 0; i < count(broad ? 10 : 14); i++) {
        const a = i * 2.4 + rand(-0.18, 0.18),
          spread = rand(0.36, 1),
          reach = w * 0.48 * spread;
        const rise = h * rand(0.86, 1) * (1 - 0.28 * spread),
          c = shade(leaf, rand(0.75, 1.28));
        const point = (t: number) =>
          at(
            root,
            a,
            reach * (0.32 * t + 0.68 * t * t),
            rise * t * (1.55 - 0.55 * t - 0.64 * spread ** 3 * t * t),
          );
        let p = root;
        for (let j = 1; j <= pairs + 4; j++) {
          const t = j / (pairs + 4),
            q = point(t);
          strip(p, q, a, w * 0.009, w * 0.006, shade(c, 0.78));
          p = q;
          if (j < 4) continue;
          const f = (j - 4) / pairs,
            span =
              w *
              (broad ? 0.157 : fine ? 0.13 : 0.075) *
              (0.35 + 0.65 * Math.sin(Math.PI * (0.16 + 0.84 * f))) *
              (1 - 0.65 * f ** 4);
          for (const side of [-1, 1]) {
            const d = a + side * (1.31 - 0.63 * f),
              base = point(t - side * 0.01),
              tip = at(base, d, span, span * (0.26 - 0.36 * spread));
            const width = w * (broad ? 0.085 : fine ? 0.031 : 0.026) * (1 - 0.67 * f ** 3);
            // Pinnae lie in the plane of the frond, not parallel to the stem.
            const mid = base.clone().lerp(tip, 0.42);
            mid.y += width * 0.16;
            strip(base, mid, d, width * 0.65, width, c);
            strip(mid, tip, d, width, 0, shade(c, 1.12));
            if (fine)
              for (let k = 1; k <= 4; k++)
                for (const sign of [-1, 1]) {
                  const node = base.clone().lerp(tip, k / 6);
                  node.y += width * 0.09;
                  strip(
                    node,
                    at(node, d + sign * 1.06, width * (0.96 - 0.08 * k), width * 0.13),
                    d + sign * 1.06,
                    width * 0.46,
                    0,
                    c,
                  );
                }
          }
        }
      }
    if ((broad && (winter || month >= 7)) || (kind === 'cinnamon' && month >= 4 && month <= 6)) {
      for (let i = 0; i < count(broad ? 6 : 4); i++) {
        const a = i * 2.4,
          top = at(root, a, w * rand(0.036, 0.16), h * rand(0.92, 1.18)),
          c = broad ? (month === 7 ? '#879341' : '#72422b') : '#ad4c1d';
        stem(root, top, w * 0.009, c);
        for (let j = 0; j < 15; j++) {
          const p = top.clone().multiplyScalar(0.64 + 0.024 * j),
            d = j * 2.4,
            len = w * (broad ? 0.056 : 0.035) * (1 - j / 20);
          const end = at(p, d, len, h * 0.037);
          stem(p, end, w * 0.009, c);
          for (let k = 1; k <= 3; k++)
            grain(
              p.clone().lerp(end, k / 3),
              d,
              w * (broad ? 0.021 : 0.026),
              h * 0.024,
              shade(c, rand(0.8, 1.55)),
            );
        }
      }
    }
    return !winter && (month === 12 || month <= 3) ? 0.53 : 1;
  }
  const grass = s.form.kind === 'grass',
    low = kind === 'spring',
    rush = kind === 'lateral';
  const late = kind === 'cloud' || kind === 'silk';
  const fertile =
    shoots >= 0.5 &&
    (winter
      ? state.heads
      : low
        ? month >= 4 && month <= 5
        : month >= (late ? 8 : kind === 'cylinder' ? 5 : 6) &&
          month <= (grass ? 11 : kind === 'mace' || kind === 'fox' ? 10 : 9));
  const canopy = low ? 0.78 : rush ? 0.98 : kind === 'fox' ? 0.94 : grass ? 0.64 : 0.71;
  const upright = rush || late;
  for (let i = 0; i < count((low ? 142 : 103) * (winter ? 0.62 : 1)); i++) {
    const a = i * 2.4 + rand(-0.21, 0.21),
      f = Math.sqrt(rand(0.01, 1)),
      c = shade(leaf, rand(0.67, 1.32));
    const width = w * (low ? 0.009 : rush ? 0.012 : grass ? 0.019 : 0.016) * rand(0.67, 1.24);
    const radius = w * f * (rush ? 0.26 : 0.5),
      rise = h * canopy * rand(0.68, 1) * (1 - (upright ? 0.19 : 0.35) * f ** 3);
    const bend = rush ? 0 : (upright ? 0.57 : low ? 1.69 : 1.35) * f ** 2;
    let p = at(root, a, radius * 0.16);
    for (let j = 1; j <= 6; j++) {
      const t = j / 6,
        q = at(
          root,
          a,
          radius * (0.16 + 0.84 * t ** 1.7),
          rise * t * (1 + bend * 0.5 - bend * t * t),
        );
      strip(
        p,
        q,
        a,
        width * (1 - ((j - 1) / 6) ** 4),
        width * (1 - t ** 4),
        shade(c, 0.43 + 0.79 * t),
      );
      p = q;
    }
  }
  if (!fertile) return canopy;
  const dry = winter || month >= (kind === 'cloud' ? 10 : 9);
  const straw = '#c99e61';
  for (let i = 0; i < count(winter ? 6 : kind === 'silk' ? 17 : 10); i++) {
    const a = i * 2.4 + rand(-0.3, 0.3),
      top = at(root, a, w * rand(0.07, kind === 'nodding' ? 0.25 : 0.41), h * rand(0.78, 1));
    const culm = shade(leaf, 1.22);
    stem(at(root, a, w * 0.05), top, w * 0.007, culm);
    const node = (t: number) => top.clone().multiplyScalar(t);
    if (kind === 'cloud' || kind === 'panicle') {
      const hue = dry ? straw : kind === 'cloud' ? '#a75066' : '#865678';
      for (let j = 0; j < 14; j++) {
        const d = j * 2.4 + rand(-0.4, 0.4),
          p = node(0.64 + 0.024 * j + rand(-0.014, 0.014)),
          l = w * (kind === 'cloud' ? 0.18 : 0.115) * rand(0.5, 1) * (1 - j / 18),
          q = at(p, d, l, h * rand(0.055, 0.13));
        strip(p, q, d, w * 0.003, w * 0.0015, culm);
        for (let k = 1; k <= 3; k++) {
          const fork = p.clone().lerp(q, k / 3),
            end = at(fork, d + k, l * rand(0.16, 0.51), h * rand(0.014, 0.043));
          strip(fork, end, d + k, w * 0.002, 0, culm);
          grain(end, d, w * (kind === 'cloud' ? 0.009 : 0.014), h * 0.015, hue);
        }
      }
    } else if (kind === 'silk') {
      for (let j = 0; j < 5; j++) {
        const p = node(0.68 + j * 0.075),
          d = a + j * 2.4,
          q = at(p, d, w * 0.033, h * 0.038);
        stem(p, q, w * 0.004, culm);
        for (let k = 0; k < 8; k++)
          strip(
            q,
            at(q, k * 2.4, w * rand(0.006, 0.03), h * rand(0.018, 0.055)),
            k * 2.4,
            w * 0.006,
            0,
            month === 8 ? '#b18382' : '#fff4db',
          );
      }
    } else if (kind === 'brush' || kind === 'nodding') {
      const nod = kind === 'nodding',
        c = dry ? straw : '#a4b65e';
      let p = nod ? top : node(0.78);
      for (let j = 1; j <= 24; j++) {
        const t = j / 24,
          d = j * 2.4,
          q = nod
            ? at(top, a, w * 0.23 * t, h * (0.085 * t - 0.19 * t * t))
            : node(0.78 + 0.22 * t);
        stem(p, q, w * 0.014, c);
        const barb = at(q, d, w * (nod ? 0.028 : 0.051), h * (nod ? 0.012 : 0.003));
        strip(q, barb, d, w * 0.017, w * 0.006, c);
        const end = at(
          barb,
          d,
          w * (nod ? 0.052 : 0.081),
          h * (nod ? -0.035 : rand(-0.005, 0.007)),
        );
        if (nod) end.addScaledVector(q.clone().sub(p), 6);
        strip(barb, end, d, w * 0.006, 0, shade(c, 1.4));
        if (!nod) strip(barb, end, d + Math.PI / 2, w * 0.006, 0, c);
        p = q;
      }
    } else if (kind === 'mace') {
      for (const t of [0.91, 1]) {
        const p = node(t),
          c = dry ? straw : '#b2ca4b';
        for (let j = 0; j < 32; j++) {
          const d = j * 2.4,
            y = j / 16 - 1;
          strip(
            p,
            at(p, d, w * 0.058 * Math.sqrt(1 - y * y), w * 0.058 * y),
            d,
            w * 0.033,
            0,
            shade(c, rand(0.66, 1.32)),
          );
        }
      }
    } else if (rush) {
      const base = node(0.84);
      for (let j = 0; j < 9; j++) {
        const end = at(base, a + j * 0.31, w * rand(0.01, 0.046), h * rand(0.005, 0.037));
        stem(base, end, w * 0.004, culm);
        grain(end, a + j, w * 0.016, h * 0.018, dry ? straw : '#bf984a');
      }
    } else {
      const c = low ? '#dab772' : month >= 7 ? '#a36a35' : '#a7ad48';
      const n = low ? 1 : kind === 'fox' ? 6 : 3;
      for (let j = 0; j < n; j++) {
        const d = a + j * 2.4,
          p = node(1 - j * (kind === 'fox' ? 0.017 : 0.074));
        grain(
          p,
          d,
          w * (low ? 0.015 : kind === 'fox' ? 0.034 : 0.025),
          h * (kind === 'cylinder' ? 0.078 : 0.044),
          c,
        );
        if (kind === 'fox')
          for (let k = 0; k < 7; k++)
            strip(
              p,
              at(p, d + k, w * rand(0.022, 0.042), h * rand(0.015, 0.047)),
              d + k,
              w * 0.008,
              0,
              shade(c, 1.6),
            );
      }
    }
  }
  return 1;
}
