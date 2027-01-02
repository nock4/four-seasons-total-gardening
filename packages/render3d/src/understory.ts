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
  tri: (a: Point, b: Point, c: Point, color: string) => void;
  strip: (a: Point, b: Point, angle: number, width: number, end: number, c: string) => void;
  stem: (a: Point, b: Point, width: number, c: string) => void;
  rand: (a: number, b: number) => number;
};
const at = (p: Point, a: number, r: number, y = 0) =>
  new Vector3(p.x + r * Math.cos(a), p.y + y, p.z + r * Math.sin(a));
const shade = (c: string, n: number) => new Color(c).multiplyScalar(n).getStyle();
const root = new Vector3();

export function lodgedHeight(id: string, width: number) {
  // The litter plane is only 2 cm high on bristleleaf. Keep a little relief
  // for retained blades and the last bent fruiting stems above the mulch.
  if (id === 'bristleleaf-sedge') return Math.min(0.098, width * 0.26);
  if (id === 'grays-sedge') return Math.min(0.22, width * 0.46);
  return 0;
}

/** Write to the same triangles for close views and projected field cards.
 * Return the share of full height occupied this month, before yard scaling. */
export function understory(
  s: Species,
  month: number,
  state: ReturnType<typeof monthLook>,
  h: number,
  w: number,
  shoots: number,
  { strip, stem, rand, tri }: Pen,
) {
  const kind = heads[s.id as keyof typeof heads];
  const winter = state.standing;
  let leaf = state.tint;
  if (kind === 'silk') {
    if (winter) leaf = '#b38967';
    else if (month === 9) leaf = '#88774f';
    else if (month === 10) leaf = '#b65f35';
  }
  if (state.leaf) {
    if (kind === 'lateral') leaf = '#467043';
    if (kind === 'divided') leaf = '#416b50';
    if (kind === 'cinnamon' && month < 10) leaf = '#57813b';
  }
  const count = (n: number) => Math.max(2, Math.round(n * shoots));
  // A small spindle can be a bead, a grain or one scale of a fertile spike.
  function grain(p: Point, a: number, r: number, l: number, c: string) {
    const mid = at(p, a, 0, l * 0.48);
    for (const d of [a, a + Math.PI / 2]) {
      strip(p, mid, d, r * 0.22, r, c);
      strip(mid, at(p, a, 0, l), d, r, 0, c);
    }
  }
  // Lodged straw falls in small bundles. Keep the yard's litter height and
  // cheap silhouette, without projecting a radial rosette onto the soil.
  if (state.litter && lodgedHeight(s.id, w)) {
    const mace = kind === 'mace';
    for (let i = 0; i < count(mace ? 14 : 19); i++) {
      // Straw lodges in overlapping bundles, not evenly spaced spokes.
      const a = (mace ? [0.4, 1.2, 3.6, 4.1, 5.7][i % 5]! : i * 2.4) + rand(-0.65, 0.65);
      const base = at(root, a, w * rand(0.02, 0.17));
      const crest = at(base, a, w * rand(0.04, 0.17), h * rand(0.4, 1) * (mace ? 0.7 : 1));
      const knee = at(crest, a + 0.4, w * 0.12, -crest.y * 0.28);
      const tip = at(knee, mace ? a + 0.82 : a, w * rand(0.06, 0.23), -knee.y * rand(0.52, 0.98));
      const c = shade(mace ? '#d9bd86' : i % 3 === 0 ? '#bf9e6b' : '#667739', rand(0.6, 1.3));
      const width = w * (mace ? 0.04 : 0.033);
      strip(base, crest, a, width, width, shade(c, 0.71));
      strip(crest, knee, a, width, width * 0.77, c);
      strip(knee, tip, a, width * 0.77, 0, shade(c, 1.17));
    }
    if (mace) {
      for (const a of [0.55, 3.78]) {
        const top = at(root, a, w * rand(0.18, 0.36), h * rand(0.72, 1));
        strip(root, top, a, w * 0.014, w * 0.009, '#ad854d');
        for (let j = 0; j < 12; j++) {
          const d = j * 2.4;
          strip(
            top,
            at(top, d, w * 0.072, w * (j - 5.5) * 0.014),
            d,
            w * 0.039,
            0,
            shade('#bc904e', rand(0.64, 1.5)),
          );
        }
      }
    }
    return 1;
  }
  if (state.litter) {
    for (let i = 0; i < count(19); i++) {
      const a = rand(-0.75, 0.75) + (i % 4 === 0 ? Math.PI : 0);
      const base = at(root, rand(0, 6.28), w * rand(0.03, 0.21));
      const fold = at(base, a, w * rand(0.025, 0.12), h * rand(0.32, 1));
      const tip = at(fold, a + rand(-0.6, 0.6), w * rand(0.08, 0.32), -fold.y * rand(0.45, 0.98));
      const c = shade('#b59c79', rand(0.55, 1.38));
      strip(base, fold, a, w * 0.037, w * 0.043, c);
      strip(fold, tip, a, w * 0.043, 0, shade(c, 1.19));
    }
    return 1;
  }
  if (s.form.kind === 'fern') {
    const leather = kind === 'leather';
    const broad = kind === 'bead',
      fine = kind === 'divided' || kind === 'cinnamon';
    const evergreen = leather || kind === 'divided';
    const flat = leather && (month === 12 || month <= 3);
    if (leather) leaf = '#285535';
    const fronds =
      count(leather ? 26 : broad ? 10 : 14) +
      (broad || kind === 'divided' ? Math.round(3 * (1 - shoots)) : 0);
    const stipe = 1;
    const pairs = broad ? 7 : fine ? 14 : 17;
    if (!winter)
      for (let i = 0; i < fronds; i++) {
        const a = i * 2.4 + rand(-0.18, 0.18),
          spread = rand(flat ? 0.67 : leather ? 0.54 : 0.36, 1),
          base = at(root, a + rand(-0.48, 0.48), w * rand(0.025, 0.092)),
          reach = w * 0.4 * spread;
        const rise = h * rand(0.86, 1) * (1 - 0.28 * spread),
          c = shade(leaf, rand(0.75, 1.28));
        const point = (t: number) =>
          at(
            base,
            a,
            reach * (0.32 * t + 0.68 * t * t),
            rise * t * (1.55 - 0.55 * t - (leather ? 0.9 : 0.64) * spread ** 3 * t * t),
          );
        let p = base;
        for (let j = 1; j <= pairs + stipe; j++) {
          const t = j / (pairs + stipe),
            q = point(t);
          strip(p, q, a, w * 0.009, w * 0.006, shade(c, 0.78));
          p = q;
          if (j < stipe) continue;
          const f = (j - stipe) / pairs,
            span =
              w *
              (broad ? 0.157 : fine ? 0.13 : 0.104) *
              (0.35 + 0.65 * Math.sin(Math.PI * (0.16 + 0.84 * f))) *
              (1 - 0.65 * f ** 4);
          for (const side of [-1, 1]) {
            const d = a + side * (1.31 - 0.63 * f),
              base = point(t - side * 0.01),
              tip = at(base, d, span, span * (0.26 - 0.36 * spread));
            const width = w * (broad ? 0.085 : fine ? 0.031 : 0.069) * (1 - 0.67 * f ** 3);
            // Pinnae lie in the plane of the frond, not parallel to the stem.

            // Pitch each leaflet along the rising rachis. Horizontal pinnae
            // viewed edge-on otherwise expose a row of bare parallel sticks.
            if (evergreen || f < 0.4) tip.y += (point(t + 0.035).y - point(t - 0.035).y) * (1 - f);
            const mid = base.clone().lerp(tip, 0.42);
            mid.y += width * (leather ? 0.32 : 0.16);
            strip(base, mid, d, width * 0.65, width, c);
            strip(mid, tip, d, width, 0, shade(c, leather ? 1.47 : 1.12));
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
          base = at(root, a, w * rand(0.02, 0.08)),
          top = at(base, a, w * rand(0.036, 0.12), h * rand(0.92, 1.18)),
          c = broad ? (month === 7 ? '#879341' : '#72422b') : '#ad4c1d';
        stem(base, top, w * 0.009, c);
        for (let j = 0; j < 15; j++) {
          const p = base.clone().lerp(top, 0.64 + 0.024 * j),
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
    return flat ? 0.29 : !winter && (month === 12 || month <= 3) ? 0.53 : 1;
  }
  const grass = s.form.kind === 'grass',
    low = kind === 'spring',
    rush = kind === 'lateral';
  const mat = s.id === 'pennsylvania-sedge';
  const leafy = kind === 'panicle' || kind === 'nodding' || kind === 'brush';
  const late = kind === 'cloud' || kind === 'silk';
  const fertile =
    shoots >= 0.5 &&
    (winter
      ? state.heads
      : low
        ? month >= 4 && month <= 5
        : month >= (late ? 8 : kind === 'cylinder' ? 5 : 6) && month <= (grass ? 11 : 10));
  const canopy = mat
    ? 0.59
    : leafy
      ? 0.72
      : low
        ? 0.78
        : rush
          ? 0.98
          : kind === 'fox'
            ? 0.94
            : grass
              ? 0.64
              : 0.71;
  // Elymus hystrix carries alternate leaves up erect culms, not a dense
  // basal fountain. https://illinoiswildflowers.info/grasses/plants/bottlebrush.htm
  const brush = kind === 'brush';
  const upright = rush || late || brush;
  // Each spreading sedge has several small fans along its rhizomes.
  const blades = mat ? 320 : brush ? 24 : leafy ? 178 : low ? 142 : 103;
  for (let i = 0; i < count(blades * (winter ? 0.62 : 1)); i++) {
    const a = i * 2.4 + rand(-0.21, 0.21),
      f = Math.sqrt(rand(0.01, 1)),
      c = shade(leaf, rand(0.67, 1.32));
    if (rush) {
      const base = at(root, a, w * f * 0.146);
      const tip = at(base, a, w * f * rand(0.05, 0.16), h * rand(0.56, 1));
      roundStem(base, tip, w * rand(0.0021, 0.0036), c);
      continue;
    }
    const width = w * (mat ? 0.0052 : low ? 0.009 : grass ? 0.019 : 0.016) * rand(0.67, 1.24);
    const origin = mat ? at(root, (i % 13) * 2.4, w * 0.264 * Math.sqrt((i % 13) / 12)) : root;
    const radius = w * (mat ? 0.18 + 0.23 * f : f * 0.5),
      rise = h * canopy * rand(0.68, 1) * (1 - (upright ? 0.19 : 0.35) * f ** 3);
    const bend = mat ? 1.33 + 0.65 * f : (upright ? 0.57 : low ? 1.69 : 1.35) * f ** 2;
    const sweep = mat ? rand(-0.34, 0.58) : 0;
    let p = at(origin, a, radius * 0.16);
    for (let j = 1; j <= 6; j++) {
      const t = j / 6,
        q = at(
          origin,
          a + sweep * t,
          radius * (0.16 + 0.84 * t ** (mat ? 1.25 : 1.7)),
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
  // A four-sided tapered culm has a continuous outline even edge-on.
  function roundStem(base: Point, tip: Point, r: number, c: string) {
    for (let j = 0; j < 4; j++) {
      const d = (j * Math.PI) / 2;
      strip(at(base, d, r), at(tip, d, r * 0.48), d, r * 2, r * 0.96, shade(c, 0.74 + j * 0.15));
    }
  }
  if (!fertile) return canopy;
  const dry = winter || month >= (kind === 'cloud' ? 10 : 9);
  const straw = '#c99e61';
  for (let i = 0; i < count(kind === 'brush' ? 5 : winter ? 6 : kind === 'silk' ? 17 : 10); i++) {
    const a = i * 2.4 + rand(-0.3, 0.3),
      top =
        kind === 'brush'
          ? at(root, a, w * rand(0.05, 0.57), h * (i === 0 ? 1 : rand(winter ? 0.45 : 0.63, 0.96)))
          : at(root, a, w * rand(0.07, kind === 'nodding' ? 0.25 : 0.41), h * rand(0.78, 1));
    const culm = shade(leaf, 1.22);
    if (rush) roundStem(root, top, w * 0.0036, culm);
    else
      stem(
        at(root, a, w * 0.05),
        kind === 'brush' ? top.clone().multiplyScalar(0.76) : top,
        w * 0.007,
        culm,
      );
    const node = (t: number) => top.clone().multiplyScalar(t);
    if (leafy && !winter) {
      for (const [index, t] of (brush
        ? [0.13, 0.24, 0.35, 0.46, 0.57, 0.68]
        : [0.25, 0.42]
      ).entries()) {
        const base = node(t),
          d = index % 2 === 0 ? a : a + Math.PI;
        const arch = at(base, d, w * 0.13, h * rand(0.12, 0.19));
        strip(base, arch, d, w * 0.012, w * 0.027, leaf);
        strip(arch, at(arch, d, w * 0.21, h * rand(-0.12, 0.06)), d, w * 0.027, 0, leaf);
      }
    }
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
            w * 0.011,
            0,
            month === 8 ? '#b18382' : '#fff4db',
          );
      }
    } else if (kind === 'brush') {
      // Illinois Wildflowers: distant, bilateral pairs on a near-erect rachis.
      const bend = rand(0.04, 0.1);
      const spike = (t: number) =>
        at(node(0.76 + 0.24 * t), a, w * bend * t * t, -top.y * 0.02 * t ** 3);
      const c = dry ? straw : '#889b44';
      let last = spike(0);
      for (let j = 0; j < 6; j++) {
        const p = spike((j + 1) / 6);
        stem(last, p, w * 0.005, c);
        last = p;
        const axis = new Vector3(0, 1, 0);
        for (const side of [0, Math.PI]) {
          const d = a + side + rand(-0.18, 0.18);
          const ray = at(root, d, 1);
          ray
            .addScaledVector(axis, -ray.dot(axis))
            .normalize()
            .addScaledVector(axis, rand(-0.08, 0.12));
          const joint = p.clone().addScaledVector(ray, w * rand(0.033, 0.057));
          // Give horizontal awns a vertical profile: ordinary leaf strips
          // disappear edge-on when viewed from walking height.
          const edge = (point: Point, radius: number) =>
            point.clone().addScaledVector(axis, w * radius);
          tri(edge(p, -0.009), edge(p, 0.009), joint, c);
          strip(p, joint, d, w * 0.018, w * 0.012, c);
          for (const offset of [-0.009, 0.009]) {
            const end = joint
              .clone()
              .addScaledVector(ray, w * rand(0.075, 0.145))
              .addScaledVector(axis, h * offset * rand(0.3, 1.4));
            tri(edge(joint, -0.009), edge(joint, 0.009), end, shade(c, 1.55));
            strip(joint, end, d, w * 0.009, 0, c);
          }
        }
      }
    } else if (kind === 'nodding') {
      const c = dry ? straw : '#a4b65e';
      let p = top;
      for (let j = 1; j <= 24; j++) {
        const t = j / 24,
          d = j * 2.4,
          q = at(top, a, w * 0.23 * t, h * (0.085 * t - 0.19 * t * t));
        stem(p, q, w * 0.014, c);
        const barb = at(q, d, w * 0.028, h * 0.012);
        strip(q, barb, d, w * 0.017, w * 0.006, c);
        const end = at(barb, d, w * 0.052, -h * 0.035).addScaledVector(q.clone().sub(p), 6);
        strip(barb, end, d, w * 0.006, 0, shade(c, 1.4));
        p = q;
      }
    } else if (kind === 'mace') {
      for (const t of [0.925, 1]) {
        const p = node(t),
          c = dry ? straw : '#b2ca4b';
        grain(at(p, a, 0, -w * 0.031), a, w * 0.056, w * 0.062, shade(c, 0.82));
        for (let j = 0; j < 32; j++) {
          const d = j * 2.4,
            y = j / 16 - 1;
          strip(
            p,
            at(p, d, w * 0.049 * Math.sqrt(1 - y * y), w * 0.049 * y),
            d,
            w * 0.033,
            0,
            shade(c, rand(0.66, 1.32)),
          );
        }
      }
    } else if (rush) {
      const base = node(rand(0.68, 0.79));
      for (let j = 0; j < 9; j++) {
        const end = at(base, a + j * 0.17, w * rand(0.041, 0.094), h * rand(-0.015, 0.041));
        stem(base, end, w * 0.004, culm);
        grain(end, a + j, w * 0.016, h * 0.018, dry ? straw : '#bf984a');
      }
    } else if (kind === 'fox') {
      for (let j = 0; j < 8; j++) {
        const d = a + j * 2.4,
          p = node(1 - j * 0.013),
          q = at(p, d, w * 0.014);
        const hue = dry ? '#906039' : j % 3 ? '#848331' : '#ad8a41';
        grain(q, d, w * 0.034, h * 0.034, hue);
        for (let k = 0; k < 9; k++) {
          const angle = d + k * 2.4;
          strip(
            q,
            at(q, angle, w * rand(0.021, 0.035), h * rand(0.012, 0.036)),
            angle,
            w * 0.012,
            0,
            shade(hue, 1.5),
          );
        }
      }
    } else {
      const c = low ? '#dab772' : month >= 7 ? '#a36a35' : '#a7ad48';
      const n = low ? 1 : 3;
      for (let j = 0; j < n; j++) {
        const d = a + j * 2.4,
          p = node(1 - j * 0.074);
        grain(p, d, w * (low ? 0.015 : 0.025), h * (kind === 'cylinder' ? 0.078 : 0.044), c);
      }
    }
  }
  return mat ? 0.66 : 1;
}
