import { shrubHabit } from './shrubHabit';
import { treeHabit } from './treeHabit';
import { TreeStrokes } from './treeStrokes';
import { fruitColour } from './crownDetail';
import { hasUnderstory, lodgedHeight, understory } from './understory';
import { meadowPreview } from './preview';
import * as T from 'three';
import { createRng, hashString } from '@fstg/engine';
import type { Species } from '@fstg/schemas';
import border from '../../../regions/us-mi-se/render/border.json';
import habits from '../../../regions/us-mi-se/render/habits.json';
import foliage from '../../../regions/us-mi-se/render/foliage.json';
import { monthLook, type Age } from './look';

type Card = (typeof habits)[keyof typeof habits];
export const habitFor = (id: string): Card | undefined =>
  Object.hasOwn(habits, id) ? habits[id as keyof typeof habits] : undefined;
const V = T.Vector3,
  origin = new V(),
  tau = 2 * Math.PI;
const radial = (p: T.Vector3, a: number, r: number, y = 0) =>
  new V(p.x + r * Math.cos(a), p.y + y, p.z + r * Math.sin(a));
const shade = (c: string, k: number) => new T.Color(c).multiplyScalar(k).getStyle();

// Display estimates: spread and depth of the spray as fractions of the plant.
const sprays: Record<
  string,
  { heads: number; spread: number; depth: number; radius: number; secondary?: string }
> = {
  'new-england-aster': { heads: 11, spread: 0.18, depth: 0.08, radius: 0.028 },
  'smooth-aster': { heads: 6, spread: 0.26, depth: 0.16, radius: 0.024, secondary: '#a4ade5' },
  // Illinois Wildflowers, skyblue_asterx (2027-01-01): pale to bright blue.
  // Keep the pale primary rays, with cooler shadows on the side branches.
  'sky-blue-aster': { heads: 8, spread: 0.18, depth: 0.25, radius: 0.021, secondary: '#718ddd' },
  'heart-leaved-aster': {
    heads: 13,
    spread: 0.24,
    depth: 0.29,
    radius: 0.017,
    secondary: '#9787da',
  },
  'big-leaved-aster': { heads: 7, spread: 0.28, depth: 0.045, radius: 0.022 },
};

/** Quiet the dense copper cutouts, not every straw blade or dark stem. */
export function bladeColour(s: Species, state: ReturnType<typeof monthLook>) {
  return state.standing && s.id === 'little-bluestem'
    ? new T.Color(state.tint).offsetHSL(0, -0.34, 0.015).getStyle()
    : state.tint;
}

/** One vertex-coloured mesh per habit. Coordinates and card lengths in metres. */
export function specimen(
  s: Species,
  month: number,
  h: number,
  w: number,
  distant = false,
  shoots = 1,
  preview = meadowPreview,
  age: Age = 'mature',
  proxy = false,
) {
  // Cultivated stand-ins (including smokebush) retain their own crown displays.
  const shrub = !proxy && shrubHabit(s, month, h, w, distant, age, shoots);
  if (shrub) return shrub;
  const tree = treeHabit(s, month, h, w, distant, age);
  if (tree) return tree;
  const card = habitFor(s.id);
  const form =
    (s.form.kind === 'flower' || s.form.kind === 'bulb') &&
    s.form.shape?.tags.find((t) =>
      [
        'button',
        'plume',
        'daisy',
        'spire',
        'umbel',
        'screen',
        'mound',
        'groundcover',
        'tuft',
      ].includes(t),
    );
  const liatris = preview && s.id === 'marsh-blazing-star';
  const ginger = s.id === 'wild-ginger' && !!monthLook(s, month).leaf;
  const geranium = s.id === 'wild-geranium' && !!monthLook(s, month).leaf;
  // The record measures one crown, not its neighbours on a rhizome. Let
  // established ginger fill its planting interval with daughter crowns.
  if (ginger && month >= 5 && (age === 'year3' || age === 'mature'))
    w = Math.max(w, s.size.spacing);
  const native = hasUnderstory(s.id);
  if (!native && !ginger && !card && !form && !liatris && !monthLook(s, month).litter) return null;
  const state = monthLook(s, month),
    rng = createRng(hashString(s.id)),
    rand = (a: number, b: number) => rng.range(a, b);
  const forb = s.form.kind === 'flower' || s.form.kind === 'bulb';
  // October is a mix of green and drying tissue, not winter dormancy.
  // Respect explicit fall swatches and late flowers.
  const calendar = foliage.plants[s.id as keyof typeof foliage.plants];
  const drying =
    forb && month === 10 && !!state.leaf && !Object.hasOwn(calendar?.fall ?? {}, month);
  // Render estimate, not a new phenology claim: in the last month before
  // dormancy, fade spent summer forbs toward their dry stem pigment. Use
  // the lighter flowering mix only for exposed (full-sun-only) bloomers.
  // Spring foliage and shaded late blooms keep their own blade colour.
  const senescing =
    drying &&
    !s.form.evergreen &&
    calendar?.dormant === month + 1 &&
    s.bloom.months.some((m) => m >= 7 && m < month) &&
    (!state.inBloom || (s.light.levels.length === 1 && s.light.levels[0] === 'full'));
  const tone = bladeColour(s, state);
  const stemTone = drying
    ? new T.Color(tone)
        .lerp(new T.Color(s.appearance.winterColour), state.inBloom ? 0.36 : 0.72)
        .getStyle()
    : tone;
  const leaf =
      month === 11 && !state.bare && !s.form.evergreen
        ? new T.Color(tone).offsetHSL(0, -0.06, 0.01).getStyle()
        : month === 3 && state.standing
          ? shade(tone, rand(0.74, 1.13))
          : senescing
            ? stemTone
            : tone,
    stalk = shade(drying ? stemTone : leaf, state.standing ? 1.48 : 0.74),
    flower =
      age === 'year1' && (s.id === 'wild-columbine' || (card && 'branches' in card))
        ? undefined
        : state.flower;
  // Display estimates, not a prediction of first bloom. Keep vegetative shoots.
  const fertile = (i: number) => (age === 'year1' ? i === 0 : age === 'year2' ? i % 2 === 0 : true);
  const phlox = s.id === 'woodland-phlox';
  const columbine = s.id === 'wild-columbine';
  const spent = state.heads || (drying && !flower && s.bloom.months.some((m) => m >= 6 && m < 10));
  const pos: number[] = [],
    colors: number[] = [];
  const thin: number[] = [];
  let strokes: TreeStrokes | undefined;
  let bladeMask = 0;
  let panicleTint: number | undefined;
  function tri(a: T.Vector3, b: T.Vector3, c: T.Vector3, color: string) {
    const rgb = new T.Color(color);
    for (const p of [a, b, c]) {
      pos.push(p.x, p.y, p.z);
      thin.push(bladeMask);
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
  function rays(tip: T.Vector3, r: number, petal: string) {
    const disc = s.bloom.accentColour ?? border.rays.disc;
    for (let j = 0; j < 12; j++) {
      const a = (j * tau) / 12,
        b = ((j + 1) * tau) / 12;
      const p = radial(tip, a, r * 0.38),
        q = radial(tip, b, r * 0.38),
        u = radial(tip, a, r * 0.29, r * 0.27),
        v = radial(tip, b, r * 0.29, r * 0.27);
      tri(p, q, u, disc);
      tri(q, v, u, disc);
      tri(u, v, radial(tip, 0, 0, r * 0.4), shade(disc, 1.35));
    }
    for (let j = 0; j < 15; j++) {
      const a = (j * tau) / 15,
        drop = r * border.rays.drop * rand(0.55, 1.15);
      const root = radial(tip, a, r * 0.29),
        mid = radial(tip, a, r * 0.72, -drop * 0.28);
      strip(root, mid, a, r * 0.12, r * 0.31, petal);
      strip(mid, radial(tip, a, r * rand(0.91, 1.04), -drop), a, r * 0.31, r * 0.13, petal);
    }
  }
  function ball(p: T.Vector3, r: number, c: string) {
    dome(p, r, r, c, 6);
    dome(p, r, -r, shade(c, 0.82), 6);
  }
  function seedHead(p: T.Vector3) {
    const r = Math.min(0.024, w * 0.08);
    dome(p, r, r * 1.6, '#705032');
    dome(p, r, -r * 0.55, '#503925');
  }
  const countFor = (n: number) => Math.max(1, Math.round(n * shoots));
  const spray = Object.hasOwn(sprays, s.id) ? sprays[s.id] : undefined;
  const showy = s.id === 'showy-goldenrod';
  const zigzag = s.id === 'zigzag-goldenrod';
  const boneset = s.id === 'boneset';
  const bronze = boneset && month === 10;
  const mountain = s.id === 'virginia-mountain-mint';

  function pappus(p: T.Vector3, r: number) {
    dome(p, r * 0.75, -r * 0.6, '#938478', 5);
    dome(p, r, r * 0.9, '#d6d3ca', 5);
    for (let j = 0; j < 7; j++) {
      const a = j * 2.4;
      strip(p, radial(p, a, r * rand(0.7, 1.35), r * rand(0.4, 1.25)), a, r * 0.63, 0, '#f4f2eb');
    }
  }
  let fraction = 1;
  // Round, shallowly pleated fans. A scalloped edge keeps the leaflets
  // distinct from the pointed blades used by the upright border plants.
  function leaflet(base: T.Vector3, a: number, length: number, c: string) {
    const centre = radial(base, a, length * 0.48, length * 0.17);
    const edge = (i: number) => {
      const t = (i / 12 - 0.5) * 4.3;
      return radial(base, a + t * 0.52, length * (i % 4 === 0 ? 0.69 : 0.98), length * 0.04);
    };
    let prev = base;
    for (let i = 0; i <= 12; i++) {
      const next = edge(i);
      tri(centre, prev, next, i < 6 ? c : shade(c, 1.15));
      prev = next;
    }
    tri(centre, prev, base, c);
  }
  const collapsed = s.id === 'wild-geranium' && state.standing;
  const lodged = state.litter ? lodgedHeight(s.id, w) : 0;
  if ((state.litter && !lodged && s.id !== 'bluejoint' && s.id !== 'canada-wildrye') || collapsed) {
    // Low crossed fragments, never a summer flower model squashed upright.
    for (let i = 0; i < countFor(collapsed ? 8 : 18); i++)
      blade(
        origin,
        i * 2.4,
        w * rand(0.24, 0.49),
        h * rand(0.1, 1),
        w * 0.058,
        shade(leaf, rand(0.65, 1.24)),
      );
  } else if (flower && (s.id === 'golden-ragwort' || s.id === 'virginia-springbeauty')) {
    // Group heads at viewing scale. Packera has flat sprays over basal
    // rosettes, Claytonia has narrow leaves and pink-veined cups.
    const gold = s.id === 'golden-ragwort';
    for (let i = 0; i < countFor(gold ? 22 : 9); i++) {
      blade(
        origin,
        i * 2.4,
        w * rand(0.27, 0.49),
        h * rand(0.09, 0.31),
        w * (gold ? 0.16 : 0.07),
        shade(leaf, rand(0.71, 1.19)),
      );
    }
    for (let i = 0; i < countFor(gold ? 5 : 3); i++) {
      const a = i * 2.4;
      const tip = radial(origin, a, w * rand(0.1, 0.33), h * rand(0.65, 0.84));
      stem(origin, tip, w * 0.014);
      for (let j = 0; j < (gold ? 7 : 4); j++) {
        const head = radial(
          tip,
          a + j * 2.4,
          w * (j ? 0.16 : 0.02),
          h * (gold ? rand(0.13, 0.16) : rand(0.03, 0.22)),
        );
        stem(tip, head, w * 0.008);
        const radius = w * (gold ? 0.062 : 0.13),
          petals = gold ? 9 : 5;
        for (let k = 0; k < petals; k++) {
          const b = a + (k * tau) / petals;
          const edge = radial(head, b, radius, radius * rand(0.16, 0.52));
          strip(head, edge, b, radius * 0.29, radius * (gold ? 0.61 : 1.04), flower);
          if (!gold) strip(radial(head, b, 0, 0.001), edge, b, 0.004, 0, '#df87ae');
        }
        dome(head, radius * 0.42, radius * 0.52, gold ? '#f7ac15' : '#edb855', 6);
      }
    }
  } else if (s.id === 'june-grass' && (month === 6 || month === 7)) {
    // Tight tuft, short lower blades, ascending green then tan panicles.
    // https://illinoiswildflowers.info/grasses/plants/june_grass.htm
    for (let i = 0; i < countFor(48); i++)
      blade(
        origin,
        i * 2.4,
        w * rand(0.09, 0.5),
        h * rand(0.15, 0.44),
        w * 0.017,
        shade(leaf, rand(0.7, 1.2)),
      );
    for (let i = 0; i < countFor(10); i++) {
      const tip = radial(origin, i * 2.4, w * rand(0.06, 0.42), h * rand(0.74, 1));
      stem(origin, tip, w * 0.009);
      for (let j = 0; j < 12; j++) {
        const base = tip.clone().multiplyScalar(0.71 + j * 0.019);
        const a = j * 2.4;
        const tint = month === 6 ? '#d6dfab' : '#dbc58e';
        strip(
          base,
          radial(base, a, w * 0.036, h * 0.074),
          a,
          w * 0.046,
          0,
          shade(tint, rand(0.83, 1.24)),
        );
      }
    }
  } else if (s.id === 'trout-lily' && (state.leaf || flower)) {
    // Mottled blades and one nodding yellow bell with six reflexed tips.
    // https://plants.ces.ncsu.edu/plants/erythronium-americanum/
    for (const a of [0.4, 3.3]) {
      let prev = origin;
      let width = 0;
      for (let i = 1; i <= 10; i++) {
        const t = i / 10;
        const next = radial(origin, a, w * 0.49 * t, h * 0.42 * Math.sin(2 * t));
        const end = w * 0.27 * Math.sin(Math.PI * t);
        for (const sign of [-1, 1]) {
          const side = a + (sign * Math.PI) / 2;
          strip(
            radial(prev, side, width / 4),
            radial(next, side, end / 4),
            a,
            width / 2,
            end / 2,
            rand(0, 1) < 0.27 ? '#80634d' : shade(leaf, rand(0.87, 1.34)),
          );
        }
        prev = next;
        width = end;
      }
    }
    if (flower && age !== 'year1') {
      const bend = new V(0, h, 0),
        neck = radial(bend, 0, w * 0.21, -h * 0.08);
      stem(origin, bend, w * 0.022);
      stem(bend, neck, w * 0.022);
      for (let i = 0; i < 6; i++) {
        const a = (i * tau) / 6,
          mid = radial(neck, a, w * 0.135, -h * 0.18);
        strip(neck, mid, a, w * 0.042, w * 0.12, flower);
        strip(mid, radial(mid, a, w * 0.11, h * 0.08), a, w * 0.12, 0, shade(flower, 1.32));
      }
    }
  } else if (native) {
    fraction = understory(s, month, state, Math.max(h, lodged), w, shoots, {
      strip,
      stem,
      rand,
      tri,
    });
  } else if ((columbine || s.id === 'twoleaf-miterwort') && (state.leaf || flower)) {
    const tint =
      columbine && !drying ? new T.Color(leaf).lerp(new T.Color('#498982'), 0.55).getStyle() : leaf;
    for (let i = 0; i < countFor(11); i++) {
      const a = i * 2.4,
        node = radial(origin, a, w * rand(0.09, 0.3), h * rand(0.12, columbine ? 0.48 : 0.22));
      stem(origin, node, 0.003);
      for (const turn of columbine ? [-1.15, 0, 1.15] : [0])
        leaflet(node, a + turn, w * (columbine ? 0.15 : 0.31), shade(tint, rand(0.78, 1.26)));
    }
    if (flower)
      for (let i = 0; i < countFor(columbine ? 5 : 2); i++) {
        if (!fertile(i)) continue;
        const a = i * 2.4,
          tip = radial(origin, a, w * rand(0.1, 0.36), h * rand(0.72, 1));
        stem(origin, tip, 0.003);
        if (columbine) {
          const r = Math.min(0.018, w * 0.068),
            neck = radial(tip, a, r * 1.4, -r * 0.9),
            mouth = radial(neck, a, r * 0.32, -r * 1.18);
          stem(tip, neck, 0.002);
          const gold = s.bloom.accentColour ?? '#efcf54';
          dome(mouth, r * 0.91, r * 1.24, flower);
          dome(mouth, r * 0.85, -r * 0.85, gold);
          for (let j = 0; j < 5; j++) {
            const b = (j * tau) / 5;
            blade(radial(mouth, b, r * 0.62), b, r * 0.48, r * 2.08, r * 0.32, flower);
            blade(mouth, b, r * 0.42, -r * 1.29, r * 0.16, gold);
          }
        } else {
          for (let j = 0; j < 9; j++) {
            const node = tip.clone().multiplyScalar(0.48 + j * 0.06),
              bud = radial(node, j * 2.4, 0.012, 0.006);
            stem(node, bud, 0.0015);
            ball(bud, 0.006, flower);
            for (let k = 0; k < 5; k++) blade(bud, (k * tau) / 5, 0.01, 0.004, 0.004, '#fffef6');
          }
        }
      }
  } else if (s.id === 'solomons-seal' && (state.leaf || flower)) {
    for (let i = 0; i < countFor(3); i++) {
      const a = i * 2.4;
      let prev = origin;
      for (let j = 1; j <= 10; j++) {
        const t = j / 10,
          node = radial(origin, a, w * 0.41 * t * t, h * Math.sin(t * 2.03));
        stem(prev, node, 0.005);
        prev = node;
        if (j < 3) continue;
        blade(
          node,
          a + (j % 2 ? 1 : -1) * 1.23,
          w * 0.28,
          h * (0.14 - 0.2 * t),
          w * 0.105,
          shade(leaf, rand(0.82, 1.23)),
        );
        if (flower && fertile(i) && j > 4)
          for (const side of [-1, 1]) {
            const bell = radial(node, a + side * 1.57, 0.016, -0.051);
            stem(node, bell, 0.002);
            dome(bell, 0.011, 0.029, flower);
            dome(bell, 0.011, -0.009, '#fffdea');
          }
      }
    }
  } else if (spray || showy || zigzag || boneset || mountain) {
    // Keep the same branching skeleton as the heads dry. Persistence into
    // January is illustrative, not an extension of the flowering calendar.
    const seeds = !flower && (month === 10 || month === 11 || month === 12 || month === 1);
    for (let i = 0; i < countFor(mountain ? 7 : 4); i++) {
      const a = i * 2.4;
      const tip = radial(origin, a, w * rand(0.14, 0.33), h * rand(0.76, 1));
      // Illinois Wildflowers, Solidago speciosa: erect, ascending branches.
      if (showy) tip.multiply(new T.Vector3(0.7, 1, 0.7));
      let prev = origin;
      for (let j = 1; j <= 10; j++) {
        const t = j / 10;
        const side = a + (j % 2) * Math.PI;
        const node = radial(tip.clone().multiplyScalar(t), side, zigzag && j < 10 ? w * 0.047 : 0);
        if (zigzag) stem(prev, node, 0.005);
        prev = node;
        if (state.leaf && j < 9) {
          if (s.id === 'big-leaved-aster' && j < 5) {
            // Two back lobes flank the petiole; fold along the midrib.
            const direction = a + j * 2.4;
            const base = node.clone().multiplyScalar(0.45);
            stem(origin, base, 0.004);
            const mid = radial(base, direction, w * 0.15, h * 0.067);
            const point = radial(base, direction, w * 0.39, h * 0.04);
            const tint = shade(leaf, rand(0.83, 1.22));
            for (const sign of [-1, 1]) {
              const edge = (x: number, z: number) =>
                radial(
                  radial(base, direction, w * x),
                  direction + (sign * Math.PI) / 2,
                  w * z,
                  h * 0.027,
                );
              const lobe = edge(-0.07, 0.1),
                rim = edge(0.06, 0.18),
                front = edge(0.22, 0.14);
              tri(base, lobe, mid, tint);
              tri(lobe, rim, mid, tint);
              tri(rim, front, mid, tint);
              tri(front, point, mid, shade(tint, 1.12));
            }
            continue;
          }
          for (let k = 0; k < (boneset || mountain ? 2 : 1); k++)
            blade(
              node,
              zigzag ? side : a + j * (boneset || mountain ? Math.PI / 2 : 2.4) + k * Math.PI,
              w * (mountain ? 0.15 : 0.31) * (1 - t * 0.65),
              h * (bronze ? -0.044 : 0.065),
              w * (mountain ? 0.044 : zigzag ? 0.18 : 0.095) * (1 - t * 0.6),
              shade(bronze && (j + i) % 4 === 0 ? '#785958' : leaf, rand(0.83, 1.22)),
            );
        }
        if (zigzag && fertile(i) && (flower || seeds) && j >= 5) {
          const end = radial(node, side, w * 0.062, j === 10 ? h * 0.11 : h * 0.044);
          stem(node, end, 0.003);
          for (let k = 0; k < (j === 10 ? 6 : 3); k++) {
            const p = node.clone().lerp(end, (k + 1) / (j === 10 ? 6 : 3));
            if (flower) ball(p, 0.012, k % 2 ? flower : '#ffda39');
            else pappus(p, 0.016);
          }
        }
      }
      if (zigzag) continue;
      stem(origin, tip, 0.006);
      if (!fertile(i) || (!flower && !seeds)) continue;
      if (mountain && !flower) {
        seedHead(tip);
        continue;
      }
      const n = spray?.heads ?? (showy ? 10 : mountain ? 4 : 7);
      for (let j = 0; j < n; j++) {
        const t = j / n,
          angle = a + j * 2.4;
        const depth = spray?.depth ?? (showy ? 0.31 : 0.035);
        const reach = w * (spray?.spread ?? (showy ? 0.064 : 0.16));
        const end =
          j === 0
            ? tip
            : radial(
                showy ? tip.clone().multiplyScalar(1 - t * depth) : tip,
                angle,
                reach * (showy ? 0.55 + t * 0.48 : depth > 0.2 ? 0.22 + t : rand(0.57, 1)),
                showy ? 0 : -h * t * depth,
              );
        const fork = tip.clone().multiplyScalar(1 - t * depth - (showy ? 0.08 : 0.13));
        if (j) stem(fork, end, 0.003);
        if (spray && flower) {
          const r = spray.radius * rand(1.07, 1.4);
          // Illinois Wildflowers (checked 2027-01-01): secondary branches of
          // blue/lavender heads. Group fine rays into fans at garden scale.
          if (spray.secondary && j > 0) {
            const joint = fork.clone().lerp(end, 0.56);
            for (const side of [-1, 1]) {
              if (s.id === 'sky-blue-aster' && side === 1) continue;
              const b = angle + side * 1.25;
              const bud = radial(joint, b, r * 1.55, r * (1.2 + side * 0.6));
              stem(joint, bud, 0.0025);
              dome(bud, r * 0.74, -r * 0.56, spray.secondary, 7);
              if (s.id === 'sky-blue-aster') dome(bud, r * 0.36, r * 0.42, '#e4af54', 5);
              else dome(bud, r * 0.27, r * 0.24, '#e4af54', 4);
            }
          }
          // Lift the yellow disc clear of the blue rays at a low viewing angle.
          const sky = s.id === 'sky-blue-aster';
          dome(end, r * (sky ? 0.49 : 0.39), r * (sky ? 0.59 : 0.32), '#ffcb38');
          const violet = s.id === 'new-england-aster';
          const rays = violet ? 16 : 11;
          for (let k = 0; k < rays; k++) {
            const b = (k * tau) / rays;
            strip(
              radial(end, b, r * (sky ? 0.4 : 0.29)),
              radial(end, b, r, r * (0.58 * Math.cos(b - angle) + rand(-0.28, 0.11))),
              b,
              r * 0.22,
              r * (spray.secondary ? 0.46 : 0.37),
              violet ? '#9050d4' : spray.secondary && k % 2 ? spray.secondary : flower,
            );
          }
        } else if (showy) {
          // Ascending racemes of small heads, not a stack of solid cones.
          for (let k = 0; k < 4; k++) {
            const p = radial(fork.clone().lerp(end, (k + 1) / 4), angle + k * 2.4, 0.009);
            if (flower) ball(p, 0.016, k % 2 ? '#ffda38' : border.showyGoldenrod.petal);
            else pappus(p, 0.014);
          }
        } else if (spray) pappus(end, 0.021);
        else if (bronze) {
          dome(end, 0.017, -0.016, '#574939', 6);
          if ((i + j) % 3 === 0) dome(end, 0.015, 0.014, '#998e7d', 5);
        } else {
          for (let k = 0; k < 6; k++) {
            const p = radial(end, (k * tau) / 6, 0.017, rand(0, 0.009));
            if (flower) ball(p, 0.016, k % 2 ? '#fffaf0' : flower);
            else pappus(p, 0.019);
          }
        }
      }
    }
  } else if (s.id === 'wild-mint' && (state.leaf || flower)) {
    // Illinois Wildflowers, field mint: keep a leafy tip above the axillary rings.
    const nodes = [0, 0.12, 0.23, 0.35, 0.48, 0.68, 0.88, 1];
    for (let i = 0; i < countFor(flower ? 4 : 6); i++) {
      const tip = radial(origin, i * 2.4, w * (flower ? 0.34 : rand(0.1, 0.37)), h * rand(0.75, 1));
      stem(origin, tip, 0.004);
      for (let j = 1; j <= 7; j++) {
        const node = tip.clone().multiplyScalar(flower ? nodes[j]! : j / 7);
        for (const side of [0, Math.PI])
          blade(
            node,
            i + (j * Math.PI) / 2 + side,
            w * (flower && j >= 4 ? 0.14 : 0.19),
            h * (flower && j < 7 ? -0.045 : 0.07),
            w * (flower ? 0.06 : 0.08),
            shade(leaf, rand(0.8, 1.2)),
          );
        if (flower && fertile(i) && j >= 4 && j < 7)
          for (let k = 0; k < 8; k++) {
            // Dense lilac whorls above opposite leaf pairs, below a leafy tip.
            const p = radial(node, (k * tau) / 8 + j, k % 2 ? 0.022 : 0.015, k % 2 ? 0.01 : 0.021);
            dome(p, 0.014, 0.015, k % 4 ? '#bfabe8' : '#f6eaff', 5);
            dome(p, 0.014, -0.011, '#ae91ce', 4);
          }
      }
    }
  } else if (ginger) {
    // Fold broad, notched blades around a raised midrib. Each pair springs
    // from the same crown; retain the ordinary litter model after leaf fall.
    // https://illinoiswildflowers.info/woodland/plants/wild_ginger.htm
    const pairs = countFor(10);
    for (let i = 0; i < pairs; i++) {
      const angle = i * 2.4;
      const root = radial(origin, angle, w * 0.48 * Math.sqrt(i / pairs));
      for (const side of [-1, 1]) {
        const a = angle + side * 1.35 + rand(-0.28, 0.28);
        const base = radial(root, a, w * 0.065, h * rand(0.58, 0.9));
        stem(root, base, 0.005);
        const mid = radial(base, a, w * 0.15, h * 0.07);
        const tip = radial(base, a, w * 0.44, -h * 0.19);
        for (const sign of [-1, 1]) {
          const tint = shade(leaf, rand(0.88, 1.32));
          const edge = (x: number, z: number) =>
            radial(radial(base, a, w * x), a + (sign * Math.PI) / 2, w * z, -h * 0.06);
          const lobe = edge(-0.14, 0.15),
            outer = edge(0.04, 0.28),
            rim = edge(0.22, 0.24);
          tri(base, lobe, mid, tint);
          tri(lobe, outer, mid, tint);
          tri(outer, rim, mid, tint);
          tri(rim, tip, mid, shade(tint, 1.1));
        }
      }
    }
  } else if (liatris) {
    // Narrow basal leaves, then separated buds below the open upper florets.
    for (let i = 0; i < countFor(5); i++) {
      const a = i * 2.4;
      const tip = radial(origin, a, w * rand(0.13, 0.4), h * (i ? rand(0.63, 0.96) : 1));
      stem(origin, tip, 0.004);
      if (!state.standing && !state.bare) {
        bladeMask = 0.6;
        for (let j = 0; j < 18; j++) {
          const t = 0.74 * (j / 18) ** 1.45;
          blade(
            tip.clone().multiplyScalar(t),
            a + j * 2.4,
            w * rand(0.23, 0.48) * (1 - t),
            h * rand(0.1, 0.31) * (1 - t),
            0.009 * (1 - t),
            shade(leaf, rand(0.7, 1.35)),
          );
        }
        bladeMask = 0;
      }
      if (spent) seedHead(tip);
      if (flower && fertile(i)) {
        const c = flower ? new T.Color(flower).offsetHSL(0.045, -0.09, 0.025).getStyle() : stalk;
        for (let j = 0; j < 22; j++) {
          const p = tip.clone().multiplyScalar(1 - j * 0.013);
          const b = a + j * 2.4;
          const r = rand(0.011, 0.016) * (j > 15 ? 0.55 : 1);
          const q = radial(p, b, r * 0.69);
          dome(q, r, r * 1.6, shade(c, rand(0.84, 1.3)), 5);
          dome(q, r, -r, c, 5);
          if (flower && j < 16) blade(q, b, r, 0.017, 0.005, shade(c, 1.45));
        }
      }
    }
  } else if (s.id === 'prairie-smoke' && month >= 4 && month <= 7) {
    // Illinois Wildflowers, Geum triflorum: trios nod, then turn up as
    // the feathery styles lengthen. May overlap is a display estimate.
    for (let i = 0; i < countFor(17); i++)
      blade(
        origin,
        i * 2.4,
        w * rand(0.24, 0.51),
        h * rand(0.08, 0.32),
        w * 0.12,
        shade(leaf, rand(0.78, 1.24)),
      );
    for (let i = 0; i < countFor(3); i++) {
      if (!fertile(i)) continue;
      const a = i * 2.4,
        fork = radial(origin, a, w * 0.21, h * rand(0.49, 0.67));
      stem(origin, fork, 0.005, '#923e50');
      for (let j = 0; j < 3; j++) {
        const b = a + (j * tau) / 3,
          top = radial(fork, b, w * 0.17, h * rand(0.12, 0.21));
        stem(fork, top, 0.004, '#b35160');
        if (month === 4 || (month === 5 && j === 1)) {
          const neck = radial(top, b, w * 0.047, -h * 0.04);
          stem(top, neck, 0.004, '#b35160');
          const bell = radial(neck, b, w * 0.018, -h * 0.045);
          dome(bell, w * 0.061, h * 0.05, '#dd617e');
          dome(bell, w * 0.061, -h * 0.04, '#f49ba7');
        } else {
          dome(top, w * 0.047, -h * 0.034, '#bd6270', 5);
          for (let k = 0; k < 10; k++) {
            const d = b + k * 2.4,
              length = h * rand(0.14, 0.25);
            const bend = radial(top, d, w * 0.046, length * 0.6);
            const end = radial(radial(bend, d, w * 0.048, length * 0.4), b, w * 0.05);
            strip(top, bend, d, w * 0.019, w * 0.027, '#efa6b3');
            strip(bend, end, d, w * 0.027, 0, k % 2 ? '#fff3e5' : '#ffd4dc');
          }
        }
      }
    }
  } else if (
    (!card && form && !['daisy', 'button', 'plume'].includes(form)) ||
    (!card && s.id === 'prairie-smoke')
  ) {
    // A leafy lower tier with the display raised on its own stalks. Dimensions
    // are visual estimates in metres, compressed with the plug envelope.
    const bells = ['prairie-smoke', 'michigan-lily'].includes(s.id);
    const fan = s.id === 'southern-blue-flag';
    const spike = form === 'spire' || s.id === 'prairie-alumroot';
    const low = phlox || form === 'groundcover' || s.id === 'wild-geranium';
    const fruit = fruitColour(s, month);
    const n = countFor(low ? 7 : 5);
    for (let i = 0; i < n; i++) {
      const a = i * 2.4;
      const tip = radial(origin, a, w * rand(0.14, 0.39), h * rand(0.74, 1));
      stem(origin, tip, 0.006);
      if (geranium) {
        // Five broad lobes at the end of each petiole, not narrow blades
        // growing straight from the ground. Keep the flowering stems above.
        // https://illinoiswildflowers.info/woodland/plants/wild_geranium.htm
        for (let j = 0; j < 4; j++) {
          const b = a + j * 2.4;
          const reach = rand(0.05, 0.36);
          const hub = radial(origin, b, w * reach, h * (0.81 - reach) * rand(0.85, 1.05));
          stem(origin, hub, 0.004);
          const tint = shade(leaf, rand(0.74, 1.28));
          for (let k = -2; k <= 2; k++) {
            const d = b + k * 1.08;
            const length = w * (0.18 - Math.abs(k) * 0.018);
            const end = radial(hub, d, length, -length * 0.28);
            const mid = radial(hub, d, length * 0.64, length * 0.08);
            strip(mid, hub, d, length * 0.75, 0, tint);
            strip(mid, end, d, length * 0.75, 0, tint);
          }
        }
      } else if (state.leaf)
        for (let j = 0; j < 8; j++) {
          const b = a + j * 2.4;
          const t = low || fan ? 0.025 : j * 0.082;
          blade(
            tip.clone().multiplyScalar(t),
            b,
            w * rand(0.17, 0.42) * (1 - t),
            h * (fan ? rand(0.42, 0.82) : low ? rand(0.22, 0.58) : 0.11),
            w * (fan ? 0.055 : low ? 0.19 : 0.105),
            shade(leaf, rand(0.65, 1.3)),
          );
        }
      const r = Math.min(w * 0.15, h * 0.21, 0.045);
      if (spent) seedHead(tip);
      if (fruit && fertile(i)) ball(tip, Math.min(0.011, r * 0.62), fruit);
      if (!flower || !fertile(i)) continue;
      if (fan) {
        for (let j = 0; j < 3; j++) {
          const b = a + (j * tau) / 3,
            elbow = radial(tip, b, r * 0.83, r * 0.15);
          blade(tip, b + 1, r * 0.58, r * 1.15, r * 0.59, flower);
          strip(tip, elbow, b, r * 0.29, r * 0.71, flower);
          strip(elbow, radial(tip, b, r * 1.19, -r * 0.75), b, r * 0.71, r * 0.43, flower);
          blade(tip, b, r * 0.68, r * 0.23, r * 0.21, '#fff3b2');
        }
      } else if (spike) {
        for (let j = 0; j < 14; j++) {
          const p = tip.clone().multiplyScalar(1 - j * 0.019);
          const q = radial(p, a + j * 2.4, r * 0.55, r * 0.18);
          stem(p, q, 0.003);
          ball(q, r * (0.32 + (0.19 * j) / 14), flower);
        }
      } else if (bells) {
        const mouth = radial(tip, a, r * 0.65, -r * 1.36);
        stem(tip, mouth, 0.003);
        dome(mouth, r * 0.78, r * 1.48, flower);
        dome(mouth, r * 0.68, -r * 0.59, s.bloom.accentColour ?? flower);
        for (let j = 0; j < 5; j++)
          blade(mouth, (j * tau) / 5, r * 0.74, r * 1.78, r * 0.44, flower);
      } else if (form === 'umbel') {
        for (let j = 0; j < 12; j++) {
          const p = radial(tip, j * 2.4, r * Math.sqrt(j) * 0.43, -r * j * 0.036);
          stem(tip.clone().multiplyScalar(0.91), p, 0.003);
          ball(p, r * 0.46, flower);
        }
      } else {
        for (let j = 0; j < 5; j++) {
          const b = a + (j * tau) / 5;
          const mid = radial(tip, b, r * 0.7, r * 0.23);
          strip(tip, mid, b, r * 0.24, r * 0.82, flower);
          strip(mid, radial(tip, b, r * 1.11, r * 0.36), b, r * 0.82, r * 0.41, flower);
        }
        ball(tip, r * 0.29, s.bloom.accentColour ?? '#e4ad35');
      }
    }
  } else if (!card && form) {
    const { leaves, stems, leafWidth, headRadius } = border.forb;
    const button = form === 'button';
    for (let i = 0; i < countFor(stems); i++) {
      const a = i * 2.4,
        tip = radial(origin, a, w * rand(0.12, 0.34), h * rand(0.71, 1));
      stem(origin, tip, 0.006);
      if (!state.standing && !state.bare)
        for (let j = 0; j < countFor(leaves); j++) {
          const tuft = button && s.id !== 'oswego-tea';
          const t = tuft ? 0.015 : (j / leaves) * 0.79;
          blade(
            tip.clone().multiplyScalar(t),
            a + j * 2.4,
            w * rand(0.18, 0.45) * (1 - t),
            h * rand(0.09, tuft ? 0.52 : 0.19),
            w * leafWidth * (1 - t) * (preview && s.id === 'rattlesnake-master' ? 0.5 : 1),
            shade(leaf, rand(0.75, 1.36)),
          );
        }
      if (spent) seedHead(tip);
      if (flower && fertile(i)) {
        const c = flower ?? leaf,
          r = Math.min(w * headRadius * (form === 'daisy' ? 1.52 : 1.16), h * 0.095);
        if (form === 'plume')
          for (let j = 0; j < 8; j++)
            dome(tip.clone().multiplyScalar(1 - j * 0.021), r * (0.45 + j * 0.12), r, c, 5);
        else {
          if (button) {
            // A globe rather than two cones meeting at their bases.
            const master = preview && s.id === 'rattlesnake-master';
            const fork = tip.clone().multiplyScalar(0.81);
            for (let k = 0; k < (master ? 5 : 1); k++) {
              const center = k
                ? radial(tip, a + k * 2.4, rand(0.045, 0.105), -rand(0.045, 0.14))
                : tip;
              if (k) stem(fork, center, 0.004);
              const tint =
                master && flower ? new T.Color(c).lerp(new T.Color('#eeeaca'), 0.57).getStyle() : c;
              const radius = master ? rand(0.014, 0.02) : r * (s.id === 'oswego-tea' ? 1.12 : 0.72);
              if (master)
                for (let j = 0; j < 24; j++) {
                  const angle = j * 2.4;
                  const y = j / 12 - 1;
                  const reach = radius * Math.sqrt(1 - y * y);
                  const p = radial(center, angle, reach * 0.73, y * radius * 0.73);
                  strip(
                    p,
                    radial(center, angle, reach * 1.36, y * radius * 1.36),
                    angle,
                    0.005,
                    0,
                    shade(c, 1.45),
                  );
                }
              const ring = (j: number, y: number) =>
                radial(center, (j * tau) / 9, radius * 0.86, y * radius * 0.5);
              for (let j = 0; j < 9; j++) {
                const l = ring(j, -1),
                  u = ring(j, 1),
                  next = ring(j + 1, 1),
                  base = ring(j + 1, -1);
                tri(l, u, next, tint);
                tri(l, next, base, tint);
                tri(u, next, radial(center, 0, 0, radius), shade(tint, 1.12));
                tri(l, base, radial(center, 0, 0, -radius), shade(tint, 0.77));
              }
            }
            continue;
          }
          if (flower && (s.id === 'sweet-black-eyed-susan' || s.id === 'blackeyed-susan')) {
            rays(tip, r * 1.7, flower);
            continue;
          }
          dome(tip, r, r, form === 'daisy' ? '#e2ac32' : c);
          dome(tip, r, -r, c);
          if (form === 'daisy' && flower)
            for (let j = 0; j < 11; j++)
              blade(tip, (j * tau) / 11, r * 1.87, r * 0.42, r * 0.82, c);
        }
      }
    }
  } else if (!card) return null;
  else if (s.id === 'prairie-dropseed') {
    // One fountain for the viewer and the yard atlas. Outer blades bend back to
    // grade; the progressively shorter inner arcs close the centre of the tuft.
    const breeze = new V(0.068 * w, 0, -0.047 * w);
    const grass = habits['prairie-dropseed'];
    const fall = month === 10 || month === 11;
    const winter = state.standing && !fall && !state.inBloom;
    const n = Math.round(grass.blades * Math.sqrt(shoots) * (winter ? 1.04 : 1.18));
    // Mix in linear RGB, not HSL offsets on a saturated orange swatch.
    const [shadow, light] = winter
      ? ['#986f45', '#d3bf91']
      : fall
        ? ['#863e22', '#f5bc55']
        : month === 5
          ? ['#397044', '#a4bc58']
          : ['#285640', '#789955'];
    bladeMask = 1;
    for (let i = 0; i < n; i++) {
      const f = Math.sqrt((i + 0.5) / n),
        a = i * 2.4 + rand(-0.15, 0.15);
      // Low outer leaves carry the skirt to its full width before dipping.
      // Shorter, upright leaves grow across the crown from offset tillers.
      const low = i % 4 === 0;
      const reach = w * 0.5 * (low ? rand(0.89, 1) : f ** 0.52),
        peak =
          h * grass.foliageHeight * (low ? rand(0.28, 0.57) : rand(0.62, 1)) * (winter ? 0.84 : 1);
      const arc = low ? rand(1.83, 2) : Math.min(2, 1 + grass.arch * f * rand(0.45, 1.15)),
        width = grass.bladeWidth * rand(0.48, 0.91);
      const base = radial(origin, rand(0, tau), w * rand(0.035, 0.19)),
        curl = rand(-0.46, 0.46);
      const point = (t: number) =>
        radial(
          origin,
          a + curl * t,
          reach * t ** (low ? 0.65 : 1.14),
          peak * (1 - (1 - arc * t) ** 2),
        )
          .addScaledVector(base, 1 - t)
          .addScaledVector(
            // A common sweep carries the upper blades across the centre line.
            breeze,
            Math.sin(Math.PI * t),
          );
      const tint = new T.Color(shadow).lerp(new T.Color(light), rand(0, 1));
      for (let j = 0; j < 9; j++) {
        const t = j / 9,
          u = (j + 1) / 9;
        const sheen = Math.exp(-65 * (arc * t - 1) ** 2);
        strip(
          point(t),
          point(u),
          a,
          width * (1 - t ** 3),
          width * (1 - u ** 3),
          tint
            .clone()
            .multiplyScalar(0.72 + 0.42 * t + 0.31 * sheen)
            .lerp(new T.Color('#f3fff6'), winter || fall ? 0 : 0.19 * sheen ** 4)
            .getStyle(),
        );
      }
    }
    bladeMask = 0;
    if (state.inBloom || state.heads || fall) {
      // Dry spikelets need the same transparent coverage as flowering ones.
      panicleTint = state.inBloom ? 0xdec2b8 : fall ? 0xd6b47d : 0xd5bf99;
      const culms = countFor(winter ? 4 : fall ? 8 : 12);
      for (let i = 0; i < culms; i++) {
        const a = i * 2.4 + rand(-0.24, 0.24),
          rise = h * (i === 0 ? 1 : rand(0.57, 0.94)) * (winter ? 0.8 : 1),
          reach = w * (i === 0 ? 0.19 : rand(0.36, 0.5)),
          bow = rand(0.49, 0.93);
        const at = (t: number) =>
          radial(origin, a, reach * (0.08 + 0.92 * t ** 1.19), rise * t * (1 + bow * (1 - t)));
        const straw = winter ? '#d5b786' : fall ? '#c89450' : '#9a9966';
        for (let j = 0; j < 6; j++) strip(at(j / 6), at((j + 1) / 6), a, 0.00085, 0.00062, straw);
        const hue = new T.Color(flower ?? straw)
          .lerp(new T.Color('#e5d9c4'), rand(0.13, 0.65))
          .getStyle();
        for (let j = 0; j < 7; j++) {
          const f = (j + 1) / 7,
            start = at(1 - 0.23 * f),
            angle = a + j * 2.4;
          const tip = radial(start, angle, w * 0.084 * f, h * 0.05 * f);
          strip(start, tip, angle, 0.0007, 0.0004, hue);
          for (const t of [0.42, 0.75, 1])
            blade(start.clone().lerp(tip, t), angle, 0.005, 0.007, 0.003, hue);
        }
      }
    }
  } else if ('blades' in card) {
    const fern = card.habit === 'fern',
      fan = card.habit === 'fan';
    for (let i = 0; i < countFor(card.blades); i++) {
      const f = (i + 0.5) / countFor(card.blades),
        a = fan ? (i % 2) * Math.PI + rand(-0.38, 0.38) : i * 2.4 + rand(-0.17, 0.17);
      const r = w * 0.49 * Math.sqrt(f),
        y = h * card.foliageHeight * rand(0.78, 1.02),
        width = card.bladeWidth * (fan || fern ? 1 : rand(0.67, 0.95));
      const taper = fan || fern ? 4 : border.bunch.taper;
      const c = shade(leaf, rand(state.standing ? 1 : 0.62, 1.42));
      const point = (t: number) =>
        radial(origin, a, r * (0.25 + 0.75 * t * t), y * (t + card.arch * f * t * (2 - 3 * t)));
      bladeMask = fern ? 0 : 1;
      const steps = fern ? 27 : 5;
      for (let j = 1; j <= steps; j++) {
        const t = j / steps,
          p = point(t),
          prev = point((j - 1) / steps);
        strip(
          prev,
          p,
          a,
          (fern ? 0.004 : width) * (1 - (t - 1 / steps) ** taper),
          (fern ? 0.004 : width) * (1 - t ** taper),
          shade(c, (state.standing ? 0.84 : 0.57) + 0.67 * t),
        );
        if (fern && j > 3)
          for (const sign of [-1, 1])
            blade(p, a + sign * 1.24, w * 0.088 * (1 - t ** 3), 0.009, width, c);
      }
    }
    bladeMask = 0;
    if (!fern && (state.heads || state.inBloom)) {
      for (let i = 0; i < countFor(fan ? 3 : 12); i++) {
        const a = i * 2.4,
          p = radial(origin, a, w * rand(0.05, 0.39), h * rand(0.75, 1));
        stem(origin, p, 0.004);
        if (fan && flower && 'headDiameter' in card) {
          for (let j = 0; j < 3; j++)
            for (const side of [-1, 1])
              blade(p, (j * tau) / 3, card.headDiameter * 0.45, side * 0.031, 0.029, flower);
        } else if (!fan) {
          for (let j = 0; j < 8; j++) {
            const q = p.clone().multiplyScalar(1 - 0.018 * j),
              tip = radial(q, a + j * 2.4, 0.012, h * 0.04);
            stem(q, tip, 0.0016);
            blade(tip, a, 0.007, 0.019, 0.006, flower ?? shade(leaf, 1.32));
          }
        }
      }
    }
  } else if ('stems' in card) {
    const stems = countFor(preview && card.habit === 'whorl' ? 3 : card.stems);
    const { habit, nodeSpacing, leafLength, leafWidth } = card;
    if (state.standing || state.bare) {
      // Fallen blades are pale litter, not a second crown of dark upright stems.
      const straw = month === 1;
      for (let i = 0; i < 14; i++) {
        const a = i * 2.4;
        blade(
          origin,
          a,
          w * rand(0.18, 0.48),
          h * rand(0.015, straw ? 0.05 : 0.09),
          w * (straw ? 0.024 : 0.047),
          shade(straw ? foliage.colours.tan : leaf, rand(0.72, 1.24)),
        );
      }
    }
    const spike = 'spikeLength' in card ? Math.min(h * 0.42, card.spikeLength) : 0;
    for (let i = 0; i < stems; i++) {
      const a = i * 2.4,
        reach = Math.max(0.015, w / 2 - leafLength) * Math.sqrt(i / stems),
        root = radial(origin, a, reach * 0.34);
      const tip = radial(origin, a, reach, (h - (flower ? spike : 0)) * (i ? rand(0.74, 0.98) : 1));
      stem(root, tip, 0.007);
      if (state.leaf || (state.inBloom && !state.bare && month >= 5))
        for (
          let j = 1;
          j * nodeSpacing < tip.y * (preview && habit === 'whorl' ? 0.69 : 0.97);
          j++
        ) {
          const t = (j * nodeSpacing) / tip.y,
            p = root.clone().lerp(tip, t),
            count = habit === 'whorl' ? 6 : habit === 'tubes' ? 2 : 1;
          for (let k = 0; k < count; k++) {
            const b = a + j * (count === 2 ? Math.PI / 2 : 2.4) + (k * tau) / count,
              c = shade(leaf, rand(0.64, 1.35)),
              length = leafLength * (1.12 - (preview && habit === 'whorl' ? 0.94 : 0.48) * t);
            bladeMask = 0.57;
            if (habit === 'tubes') {
              const rise = rand(-0.024, 0.035);
              const point = (t: number) =>
                radial(p, b, t * length, rise * t + length * 0.14 * Math.sin(Math.PI * t));
              strip(p, point(0.32), b, 0, leafWidth * 0.8, c);
              strip(point(0.32), point(0.65), b, leafWidth * 0.8, leafWidth * 0.62, c);
              strip(point(0.65), point(1), b, leafWidth * 0.62, 0, c);
              bladeMask = 0;
              continue;
            }
            const end = blade(p, b, length, rand(-0.025, 0.043), leafWidth, c);
            bladeMask = 0;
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
      if (spent) seedHead(tip);
      if (!flower || !fertile(i)) continue;
      const r = card.headDiameter * (habit === 'tubes' || habit === 'umbel' ? 0.66 : 0.5);
      if ('sideSpikes' in card) {
        const fork = root.clone().lerp(tip, 0.92);
        for (let j = 0; j <= card.sideSpikes; j++) {
          const b = a + j * 2.4,
            q = j ? radial(tip, b, rand(0.046, 0.078), -rand(0.014, 0.09)) : tip;
          if (j) stem(fork, q, 0.004);
          const length = spike * (j ? rand(0.56, 0.84) : 1);
          // Overlapping whorls around a tapered rachis, not two flat ribbons.
          const at = (u: number) => radial(q, b, (j ? 0.013 : 0.005) * u, length * u);
          const { tiers, sides } = border.spike;
          // Join adjacent rings so the MSAA silhouette is continuous even
          // when individual florets project to less than one sample.
          const rim = (k: number, n: number) => {
            const u = k / tiers;
            return radial(
              at(u),
              b + (n * tau) / sides + u * 1.4,
              r *
                border.spike.core *
                (preview ? 1.55 : 1.22) *
                Math.sqrt(1 - u) *
                (1 + 0.17 * Math.sin(k * 5 + (n % sides))),
            );
          };
          for (let k = 0; k < tiers; k++) {
            for (let n = 0; n < sides; n++) {
              const cream = shade(flower, rand(0.79, 1.15));
              tri(rim(k, n), rim(k, n + 1), rim(k + 1, n), cream);
              if (k + 1 < tiers) tri(rim(k + 1, n), rim(k, n + 1), rim(k + 1, n + 1), cream);
            }
          }
        }
      } else if (habit === 'rays') {
        rays(tip, r, flower);
      } else if (habit === 'tubes') {
        const size = r * rand(0.99, 1.32);
        dome(tip, size * 0.76, -size * 0.32, shade(flower, 0.66), 12);
        dome(tip, size * 0.76, size * 0.61, flower, 12);
        for (let j = 0; j < 52; j++) {
          const u = j / 52,
            b = j * 2.4 + rand(-0.18, 0.18);
          blade(
            tip,
            b,
            size * Math.sqrt(u) * rand(0.89, 1.19),
            size * (Math.sqrt(1 - u) * 0.92 + rand(-0.25, 0.22)),
            size * 0.17,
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
      bark = card.bark;
    // Keep the skeleton independent of leaf, flower and LOD sampling.
    if (!shrub && !state.leaf) strokes = new TreeStrokes();
    const surface = createRng(hashString(s.id + ':surface'));
    const noise = (lo: number, hi: number) => surface.range(lo, hi);
    function limb(p: T.Vector3, q: T.Vector3, r: number, end: number, trunk = false) {
      const axis = q.clone().sub(p).normalize(),
        u = new V(Math.abs(axis.x) < 0.9 ? 1 : 0, 0, Math.abs(axis.x) < 0.9 ? 0 : 1)
          .cross(axis)
          .normalize(),
        v = axis.clone().cross(u);
      const n = distant ? 3 : trunk ? 32 : 5;
      const ring = (x: T.Vector3, j: number, d: number) => {
        const a = (j * tau) / n,
          radius = d * (1 + 0.065 * Math.cos(7 * a));
        return x
          .clone()
          .addScaledVector(u, radius * Math.cos(a))
          .addScaledVector(v, radius * Math.sin(a));
      };
      for (let j = 0; j < n; j++) {
        const l = ring(p, j, r),
          right = ring(p, j + 1, r),
          top = ring(q, j, end),
          next = ring(q, j + 1, end);
        const tone = shade(bark, noise(0.61, 1.28));
        tri(l, right, top, tone);
        tri(top, right, next, tone);
        strokes?.side(
          pos.length,
          p,
          q,
          trunk ? 0.93 : r > base * 0.13 ? 0.73 : r > base * 0.06 ? 0.4 : 0.15,
        );
        if (s.id === 'swamp-white-oak' && !trunk && r > base * 0.13 && j % 2 === 0) {
          const curl = l
            .clone()
            .lerp(top, noise(0.3, 0.72))
            .addScaledVector(l.clone().sub(p), 0.42);
          tri(l, right, curl, '#a6977c');
        }
        if (trunk && !distant) {
          // Tapered ridges; the shrub's outer strips curl away from the cane.
          const ridge = l
            .clone()
            .lerp(right, 0.55)
            .lerp(top, noise(0.22, 0.7))
            .addScaledVector(l.clone().sub(p), shrub ? 0.37 : 0.055);
          tri(l, ridge, top, shade(bark, shrub ? 1.85 : 0.46));
        }
      }
    }
    const base = w * card.flare,
      first = Math.min(card.firstLimb, h * 0.22);
    if (!shrub) {
      const foot = new V(0, first * 0.32, 0);
      limb(origin, foot, base * 1.88, base, true);
      limb(foot, new V(0, first, 0), base, base * 0.87, true);
      limb(new V(0, first, 0), new V(0, h * 0.94, 0), base * 0.87, base * 0.03, true);
    }
    const leafy = state.leaf || (flower && month >= 5 && !state.bare);
    const pagoda = s.id === 'pagoda-dogwood';
    const green = state.leaf ?? '#587740';
    for (let i = 0; i < Math.max(2, countFor(card.tiers)); i++) {
      const t = i / (Math.max(2, countFor(card.tiers)) - 1),
        count = maple || shrub ? 1 : 5;
      // Offset whole shelves, then favour one side within each tier.
      const tier = pagoda && t > 0 && t < 1 ? t + rand(-0.064, 0.064) : t;
      const longSide = pagoda ? rand(0, tau) : 0;
      for (let j = 0; j < count; j++) {
        const a = i * 2.4 + (j * tau) / count + rand(-0.21, 0.21);
        const root = radial(
          origin,
          a,
          s.id === 'dwarf-chinquapin-oak' ? w * t * 0.27 : shrub ? w * 0.055 : 0,
          shrub
            ? 0
            : first +
                (h - first) * tier * (maple ? 0.79 : 0.86) +
                (pagoda ? h * rand(-0.025, 0.025) : 0),
        );
        const profile =
          s.id === 'white-oak'
            ? Math.sqrt(1 - t ** 3)
            : s.id === 'bur-oak'
              ? (1 - 0.67 * t ** 2) * rand(0.71, 1.21)
              : shrub
                ? Math.sqrt(t)
                : maple
                  ? Math.sqrt(1 - (1.69 * t - 0.72) ** 2)
                  : 1 - 0.27 * t * t;
        const radius =
          maple || shrub
            ? w * 0.425 * profile * rand(0.83, 1.05)
            : w *
              0.49 *
              profile *
              (pagoda ? rand(0.68, 1) * (1 + 0.26 * Math.cos(a - longSide)) : rand(0.94, 1));
        const rise = shrub
          ? h * (1 - card.arch * t)
          : maple
            ? (h - root.y) * card.arch
            : h * card.arch * (pagoda ? rand(0.56, 1.36) : 1);
        const end = radial(root, a, radius, rise);
        const bend = radial(
          root,
          a + (s.id === 'bur-oak' ? rand(-0.55, 0.55) : rand(-0.21, 0.21)),
          radius * (shrub ? 0.44 : 0.53),
          shrub ? h * (0.79 - 0.34 * t) : rise * (maple ? 0.45 : 0.95),
        );
        const knee = radial(
          root,
          a,
          radius * (shrub ? 0.24 : 0.15),
          shrub ? h * (0.31 - 0.17 * t) : rise * 0.31,
        );
        limb(root, knee, base * (shrub ? 0.94 : 0.48), base * 0.38, shrub);
        limb(knee, bend, base * 0.38, base * 0.24);
        const arch = radial(bend.clone().lerp(end, 0.5), a, 0, shrub ? h * 0.092 : 0);
        limb(bend, arch, base * 0.24, base * 0.14);
        limb(arch, end, base * 0.14, base * 0.06);
        for (let k = 0; k < card.forks; k++) {
          const f = k / (card.forks - 1),
            b = a + (k % 2 ? 1 : -1) * rand(0.76, 1.68);
          const p =
            f < 0.33
              ? knee.clone().lerp(bend, f * 3)
              : f < 0.66
                ? bend.clone().lerp(arch, (f - 0.33) * 3)
                : arch.clone().lerp(end, (f - 0.66) / 0.34);
          const q = radial(
            p,
            b,
            w * rand(0.046, 0.144),
            h * rand(0.008, maple ? 0.139 : shrub ? 0.09 : 0.027),
          );
          limb(p, q, base * 0.117, base * 0.022);
          const sprays = maple ? 5 : 3;
          for (let m = 0; m < sprays; m++) {
            const angle = b + m * 2.4,
              start = p.clone().lerp(q, (m + 1) / sprays);
            const bud = radial(
              start,
              angle,
              w * rand(0.017, 0.073),
              h * rand(-0.009, maple ? 0.061 : 0.017),
            );
            const winterFork = !shrub && !leafy && m === 1;
            if (!distant || winterFork) limb(start, bud, base * 0.038, base * 0.009);
            const center = distant && !winterFork ? start : bud;
            if (leafy) {
              const scale = w * card.spray * (distant ? 1.48 : 1),
                tint = noise(0.66, 1.24);
              // Folded, outward-facing leaf sprays, not a pair of crown-sized cards.
              for (let l = 0; l < (distant ? 3 : 8); l++) {
                const dir = angle + l * 2.4,
                  len = scale * noise(0.47, 1.14);
                const tip = radial(center, dir, len, len * noise(-0.53, maple ? 0.93 : 0.42));
                const mid = center.clone().lerp(tip, 0.55);
                mid.y += len * 0.15;
                const side = len * noise(0.23, 0.48),
                  c = shade(green, tint * noise(0.75, 1.29));
                tri(center, radial(mid, dir + Math.PI / 2, side), tip, c);
                if (!distant)
                  tri(center, tip, radial(mid, dir - Math.PI / 2, side), shade(c, 0.91));
              }
            }
            const fruit = fruitColour(s, month);
            if (fruit && m === 2) {
              const r = Math.min(w * 0.015, 0.033);
              const p = radial(center, angle, r * 2, -r * 2);
              stem(center, p, 0.004, bark);
              const berries = distant && !shrub ? 2 : 4;
              for (let j = 0; j < berries; j++) ball(radial(p, j * 2.4, r, j * r * 0.42), r, fruit);
            }
            if (flower && (maple || m !== 1)) {
              // Group the tiny pre-leaf maple flowers into visible sprays.
              const r = maple ? Math.min(0.094, w * 0.009) : card.headDiameter / 2,
                head = radial(center, a, maple ? 0 : r * 1.6, r * (maple ? 1 : 2.4));
              stem(center, head, 0.003, bark);
              dome(head, r, r * (maple || shrub ? 0.78 : 0.22), flower, 6);
              // Short, opposite tufts around the terminal bud, not a lone horizontal disc.
              if (maple) {
                for (const sign of [-1, 1]) {
                  const tuft = radial(center, angle, sign * r * 1.35, -r);
                  dome(tuft, r, r * 1.75, flower, 4);
                }
              }
              if (!distant && !maple)
                for (let l = 0; l < 6; l++)
                  dome(
                    radial(head, (l * tau) / 6, r * 0.76, r * 0.12),
                    r * 0.34,
                    r * (shrub ? 0.56 : 0.33),
                    flower,
                    4,
                  );
            }
          }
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
  const height = native
    ? Math.max(h, lodged) * fraction
    : card &&
        !state.litter &&
        'blades' in card &&
        !state.inBloom &&
        !state.heads &&
        !(s.id === 'prairie-dropseed' && (month === 10 || month === 11))
      ? h * card.foliageHeight
      : h;
  const lift = -box.min.y;
  geo.translate(0, lift, 0);
  // Preserve the shorter standing culms rather than stretching them back to August height.
  // Warm-season spring growth (MSU archive, 1997apr34.pdf). The May
  // fraction is a visual estimate, not a measured monthly height.
  const slump =
    s.id !== 'prairie-dropseed'
      ? 1
      : month === 5
        ? 0.56
        : state.heads && (month === 12 || month <= 3)
          ? 0.8
          : 1;
  // Full summer sun can induce dormancy (NC State, Caltha palustris).
  // Show partial decline rather than assuming every wet site dries out.
  const stature =
    s.id === 'yellow-marsh-marigold' && month >= 7 && month <= 9
      ? 0.48
      : collapsed
        ? 0.09
        : ginger
          ? 0.8
          : phlox && drying
            ? 0.52
            : (columbine || s.id === 'twoleaf-miterwort') && state.leaf && !flower
              ? columbine
                ? 0.56
                : 0.26
              : 1;
  geo.scale(w / size.x, (stature * slump * height) / size.y, w / size.z);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  const mat = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
  strokes?.apply(
    geo,
    mat,
    new T.Matrix4()
      .makeScale(w / size.x, (stature * slump * height) / size.y, w / size.z)
      .multiply(new T.Matrix4().makeTranslation(0, lift, 0)),
  );
  if (!card || !('branches' in card)) {
    if (!state.litter && (liatris || form || (card && ('blades' in card || 'stems' in card)))) {
      geo.setAttribute('thin', new T.Float32BufferAttribute(thin, 1));
      mat.name = card && 'blades' in card ? 'grass' : 'forb';
    }
  }
  if (native) mat.name = 'grass';
  const mesh = new T.Mesh(geo, mat);
  if (panicleTint !== undefined) mesh.userData.panicleTint = panicleTint;
  if (s.id === 'prairie-dropseed' && !state.litter) mesh.name = 'dropseed';
  return mesh;
}
