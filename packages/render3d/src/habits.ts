import * as T from 'three';
import { createRng, hashString } from '@fstg/engine';
import type { Species } from '@fstg/schemas';
import habits from '../../../regions/us-mi-se/render/habits.json';
import { monthLook } from './look';

type Card = (typeof habits)[keyof typeof habits];
export const habitFor = (id: string): Card | undefined =>
  Object.hasOwn(habits, id) ? habits[id as keyof typeof habits] : undefined;
const V = T.Vector3,
  origin = new V(),
  tau = 2 * Math.PI;
const radial = (p: T.Vector3, a: number, r: number, y = 0) =>
  new V(p.x + r * Math.cos(a), p.y + y, p.z + r * Math.sin(a));
const shade = (c: string, k: number) => new T.Color(c).multiplyScalar(k).getStyle();

/** One vertex-coloured mesh per habit. Coordinates and card lengths in metres. */
export function specimen(s: Species, month: number, h: number, w: number) {
  const card = habitFor(s.id);
  if (!card) return null;
  const state = monthLook(s, month),
    rng = createRng(hashString(s.id)),
    rand = (a: number, b: number) => rng.range(a, b);
  const leaf = state.tint,
    stalk = shade(leaf, 0.74),
    flower = state.flower;
  const pos: number[] = [],
    colors: number[] = [];
  function tri(a: T.Vector3, b: T.Vector3, c: T.Vector3, color: string) {
    const rgb = new T.Color(color);
    for (const p of [a, b, c]) {
      pos.push(p.x, p.y, p.z);
      colors.push(rgb.r, rgb.g, rgb.b);
    }
  }
  function strip(a: T.Vector3, b: T.Vector3, angle: number, width: number, end: number, c: string) {
    const d = angle + Math.PI / 2,
      l = radial(a, d, width / 2),
      r = radial(a, d, -width / 2),
      u = radial(b, d, end / 2),
      v = radial(b, d, -end / 2);
    tri(l, r, u, c);
    if (end) tri(r, v, u, c);
  }
  function blade(p: T.Vector3, a: number, length: number, rise: number, width: number, c: string) {
    const tip = radial(p, a, length, rise),
      mid = radial(p, a, length * 0.46, rise * 0.65 + length * 0.19);
    strip(p, mid, a, width * 0.18, width, c);
    strip(mid, tip, a, width, 0, shade(c, 1.14));
    return tip;
  }
  function stem(a: T.Vector3, b: T.Vector3, d: number, c = stalk) {
    strip(a, b, 0, d, d * 0.72, c);
    strip(a, b, Math.PI / 2, d, d * 0.72, c);
  }
  function dome(p: T.Vector3, r: number, height: number, c: string, n = 7) {
    for (let j = 0; j < n; j++)
      tri(
        radial(p, (j * tau) / n, r),
        radial(p, ((j + 1) * tau) / n, r),
        radial(p, 0, 0, height),
        j % 2 ? shade(c, 0.85) : c,
      );
  }
  if ('blades' in card) {
    const fern = card.habit === 'fern',
      fan = card.habit === 'fan';
    for (let i = 0; i < card.blades; i++) {
      const f = (i + 0.5) / card.blades,
        a = fan ? (i % 2) * Math.PI + rand(-0.38, 0.38) : i * 2.4 + rand(-0.17, 0.17);
      const r = w * 0.49 * Math.sqrt(f),
        y = h * card.foliageHeight * rand(0.78, 1.02),
        width = card.bladeWidth;
      const c = shade(leaf, rand(0.62, 1.42));
      const point = (t: number) =>
        radial(origin, a, r * (0.25 + 0.75 * t * t), y * (t + card.arch * f * t * (2 - 3 * t)));
      const steps = fern ? 27 : 5;
      for (let j = 1; j <= steps; j++) {
        const t = j / steps,
          p = point(t),
          prev = point((j - 1) / steps);
        strip(
          prev,
          p,
          a,
          (fern ? 0.004 : width) * (1 - (t - 1 / steps) ** 4),
          (fern ? 0.004 : width) * (1 - t ** 4),
          shade(c, 0.57 + 0.67 * t),
        );
        if (fern && j > 3)
          for (const sign of [-1, 1])
            blade(p, a + sign * 1.24, w * 0.088 * (1 - t ** 3), 0.009, width, c);
      }
    }
    if (!fern && (state.heads || state.inBloom)) {
      for (let i = 0; i < (fan ? 3 : 12); i++) {
        const a = i * 2.4,
          p = radial(origin, a, w * rand(0.05, 0.39), h * rand(0.75, 1));
        stem(origin, p, 0.004);
        if (fan && flower && 'headDiameter' in card) {
          for (let j = 0; j < 3; j++)
            for (const side of [-1, 1])
              blade(p, (j * tau) / 3, card.headDiameter * 0.45, side * 0.031, 0.029, flower);
        } else if (!fan) {
          const airy = s.id === 'prairie-dropseed';
          for (let j = 0; j < 8; j++) {
            const q = p.clone().multiplyScalar(1 - 0.018 * j),
              tip = radial(q, a + j * 2.4, airy ? 0.054 : 0.012, h * 0.04);
            stem(q, tip, 0.0016);
            blade(tip, a, 0.007, 0.019, 0.006, flower ?? shade(leaf, 1.32));
          }
        }
      }
    }
  } else if ('stems' in card) {
    const { habit, stems, nodeSpacing, leafLength, leafWidth } = card;
    const spike = 'spikeLength' in card ? card.spikeLength : 0;
    for (let i = 0; i < stems; i++) {
      const a = i * 2.4,
        reach = Math.max(0.015, w / 2 - leafLength) * Math.sqrt(i / stems),
        root = radial(origin, a, reach * 0.34);
      const tip = radial(origin, a, reach, (h - (flower ? spike : 0)) * (i ? rand(0.74, 0.98) : 1));
      stem(root, tip, 0.007);
      if (state.leaf || (state.inBloom && !state.bare && month >= 5))
        for (let j = 1; j * nodeSpacing < tip.y * 0.97; j++) {
          const t = (j * nodeSpacing) / tip.y,
            p = root.clone().lerp(tip, t),
            count = habit === 'whorl' ? 6 : habit === 'tubes' ? 2 : 1;
          for (let k = 0; k < count; k++) {
            const b = a + j * (count === 2 ? Math.PI / 2 : 2.4) + (k * tau) / count,
              c = shade(leaf, rand(0.64, 1.35)),
              length = leafLength * (1.12 - 0.48 * t);
            const end = blade(p, b, length, rand(-0.025, 0.043), leafWidth, c);
            if (habit === 'umbel')
              for (const sign of [-1, 1])
                blade(
                  p.clone().lerp(end, 0.35),
                  b + sign * 0.85,
                  length * 0.65,
                  0.022,
                  leafWidth * 0.8,
                  c,
                );
          }
        }
      if (!flower) continue;
      const r = card.headDiameter / 2;
      if (habit === 'whorl') {
        for (let j = 0; j < 7; j++) {
          const b = a + j * 2.4,
            q = radial(tip, b, j ? rand(0.06, 0.13) : 0, j ? -rand(0.014, 0.08) : 0);
          if (j) stem(radial(tip, 0, 0, -0.12), q, 0.004);
          const length = spike * (j ? rand(0.45, 0.76) : 1);
          for (let k = 0; k < 10; k++) {
            const u = k / 10;
            dome(
              radial(q, b, 0.017 * u, length * u),
              r * (1 - u * u),
              length * 0.22,
              card.habit === 'whorl' && 'petal' in card ? card.petal : flower,
              5,
            );
          }
        }
      } else if (habit === 'rays') {
        dome(tip, r * 0.39, r * 0.55, '#452817', 12);
        for (let j = 0; j < 15; j++)
          blade(tip, (j * tau) / 15, r, rand(-0.017, 0), r * 0.36, flower);
      } else if (habit === 'tubes') {
        for (let j = 0; j < 52; j++) {
          const u = j / 52,
            b = j * 2.4;
          blade(
            tip,
            b,
            r * Math.sqrt(u),
            r * (1.1 - u * 0.78),
            0.009,
            shade(flower, rand(0.7, 1.4)),
          );
        }
      } else {
        const compound = habit === 'umbel';
        for (let j = 0; j < (compound ? 12 : 4); j++) {
          const b = a + j * 2.4,
            q = radial(tip, b, j ? r * (compound ? 0.83 : 1.15) : 0, j ? rand(-0.025, 0) : 0);
          stem(radial(tip, 0, 0, -0.05), q, 0.003);
          for (let k = 0; k < (compound ? 6 : 16); k++) {
            const f = k / (compound ? 6 : 16),
              p = radial(q, k * 2.4, Math.sqrt(f) * r * (compound ? 0.22 : 0.82), 0.009 * (1 - f));
            stem(q, p, 0.0019);
            dome(p, r * (compound ? 0.12 : 0.25), 0.009, shade(flower, rand(0.8, 1.28)), 5);
          }
        }
      }
    }
  } else {
    const maple = card.habit === 'oval',
      shrub = card.habit === 'canes',
      bark = '#695544';
    function limb(p: T.Vector3, q: T.Vector3, r: number, end: number) {
      const axis = q.clone().sub(p).normalize(),
        u = new V(1, 0, 0).cross(axis).normalize(),
        v = u.clone().cross(axis);
      const ring = (x: T.Vector3, j: number, d: number) =>
        x
          .clone()
          .addScaledVector(u, d * Math.cos((j * tau) / 6))
          .addScaledVector(v, d * Math.sin((j * tau) / 6));
      for (let j = 0; j < 6; j++) {
        tri(ring(p, j, r), ring(p, j + 1, r), ring(q, j, end), bark);
        tri(ring(q, j, end), ring(p, j + 1, r), ring(q, j + 1, end), bark);
      }
    }
    const base = w * card.flare;
    if (!shrub) {
      const foot = new V(0, h * 0.065, 0);
      limb(origin, foot, base * 1.6, base);
      limb(foot, new V(0, h * 0.9, 0), base, base * 0.09);
    }
    for (let i = 0; i < card.tiers; i++) {
      const t = i / card.tiers;
      for (let j = 0; j < (maple || shrub ? 1 : 4); j++) {
        const a = i * 2.4 + (j * tau) / 4 + rand(-0.34, 0.34),
          r = w * 0.46 * (shrub ? Math.sqrt(t) : maple ? Math.sin(0.7 + 2 * t) : rand(0.69, 1));
        const root = new V(0, shrub ? 0 : h * (0.24 + (maple ? 0.44 : 0.73) * t), 0);
        const bend = radial(
          root,
          a,
          r * (shrub ? 0.33 : 0.52),
          h * card.arch * (shrub ? 2.05 - t : 0.57),
        );
        const end = radial(
          root,
          a,
          r,
          shrub ? h * (1 - card.arch * t) : h * card.arch * (1 - 0.23 * t),
        );
        limb(root, bend, base * 0.52, base * 0.29);
        limb(bend, end, base * 0.29, base * 0.11);
        for (let k = 0; k < 9; k++) {
          const u = k / 9,
            b = a + (k % 2 ? 1 : -1) * rand(0.7, 1.55),
            p =
              shrub && k < 4 ? root.clone().lerp(bend, 0.28 + 0.18 * k) : bend.clone().lerp(end, u),
            q = radial(p, b, w * rand(0.044, 0.15), h * rand(0.008, maple ? 0.18 : 0.052));
          limb(p, q, base * 0.14, base * 0.025);
          if (state.leaf || (state.inBloom && !state.bare && month >= 5))
            for (let l = 0; l < 28; l++) {
              const start = p.clone().lerp(q, rand(0.15, 1)),
                angle = l * 2.4 + a;
              blade(
                start,
                angle,
                w * rand(0.041, 0.123),
                h * (card.habit === 'shelf' ? rand(-0.016, 0.016) : rand(-0.04, 0.054)),
                w * rand(0.028, 0.078),
                shade(leaf, rand(0.52, 1.46)),
              );
            }
          if (flower) dome(q, card.headDiameter / 2, 0.024, flower);
        }
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.computeBoundingBox();
  const box = geo.boundingBox!,
    size = box.getSize(new V());
  const height = 'blades' in card && !state.inBloom && !state.heads ? h * card.foliageHeight : h;
  geo.scale(w / size.x, height / size.y, w / size.z);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  return new T.Mesh(geo, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }));
}
