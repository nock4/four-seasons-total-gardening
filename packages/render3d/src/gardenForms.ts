import * as T from 'three';

export type GardenForm =
  | 'hedge'
  | 'ball'
  | 'cone'
  | 'lettuce'
  | 'cabbage'
  | 'tomato'
  | 'trellis'
  | 'arbour'
  | 'runner'
  | 'corn'
  | 'lavender'
  | 'herb'
  | 'bulb'
  | 'orchard'
  | 'espalier';
export interface GardenRecipe {
  form: GardenForm;
  young: boolean;
  harvest: boolean;
  annual: boolean;
  evergreen: boolean;
  bloom: boolean;
  bean?: boolean;
  spike?: boolean;
  foliage?: number;
  flower?: number;
  habit?: 'umbel' | 'silver' | 'mat' | 'basil' | 'mound';
}
type Point = [number, number, number];
const { sin, cos, PI } = Math;
const root: Point = [0, 0, 0];
const polar = (r: number, a: number, y: number): Point => [r * cos(a), y, r * sin(a)];
function repeat(n: number, f: (i: number, a: number) => void) {
  for (let i = 0; i < n; i++) f(i, i * 2.4);
}

/** One non-indexed, vertex-painted mesh per prototype. The same triangles feed Orbit's cutouts. */
export function gardenMesh(recipe: GardenRecipe, month: number, height: number, width: number) {
  const { form, harvest, young, evergreen, bloom } = recipe;
  const winter = month < 4 || month > 10,
    autumn = month === 10;
  const g = young ? 0.32 : month === 4 && !evergreen && form !== 'bulb' ? 0.57 : 1;
  const green = autumn ? 0x70833c : 0x407944,
    light = autumn ? 0xa7ae50 : 0x86ad50,
    wood = 0x906440;
  const positions: number[] = [],
    colors: number[] = [];
  const rgb = new T.Color();
  function paint(c: number, n: number, tone = 1) {
    rgb.setHex(c).multiplyScalar(tone);
    for (let i = 0; i < n; i++) colors.push(rgb.r, rgb.g, rgb.b);
  }
  function add(
    geo: T.BufferGeometry,
    p: Point,
    c: number,
    scale: Point = [1, 1, 1],
    q?: T.Quaternion,
  ) {
    geo.scale(...scale);
    if (q) geo.applyQuaternion(q);
    geo.translate(...p);
    const a = geo.index ? geo.toNonIndexed() : geo;
    const v = a.getAttribute('position');
    positions.push(...v.array);
    paint(c, v.count);
    geo.dispose();
    if (a !== geo) a.dispose();
  }
  function ball(p: Point, r: number, c: number, h = r, d = r) {
    add(new T.IcosahedronGeometry(1), p, c, [r, h, d]);
  }
  function rod(p: Point, b: Point, r = 0.009, c = green, t = r) {
    const start = new T.Vector3(...p),
      dir = new T.Vector3(...b).sub(start);
    add(
      new T.CylinderGeometry(t, r, dir.length(), r <= 0.012 ? 3 : 5, 1, true),
      start.addScaledVector(dir, 0.5).toArray(),
      c,
      [1, 1, 1],
      new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), dir.normalize()),
    );
  }
  // Fold across a midrib and vary the margin separately from the centre line.
  function leaf(
    [x, y, z]: Point,
    a: number,
    l: number,
    w: number,
    h: number,
    c: number,
    bow = 0.06,
    ruffle = false,
  ) {
    const steps = ruffle ? 9 : w < 0.02 ? 2 : 4;
    const row = (i: number) => {
      const t = i / steps,
        s = sin(t * PI),
        u = w * s ** 0.62;
      return [-1, 0, 1].map((j) => {
        const edge = u * (ruffle ? 1 + 0.21 * sin(i * 4 + j) : 1);
        return [
          x + l * t * cos(a) - j * edge * sin(a),
          y +
            t * h +
            bow * s +
            Math.abs(j) * edge * (ruffle ? 0.45 + 0.28 * sin(i * 3 + a + j) : 0.28),
          z + l * t * sin(a) + j * edge * cos(a),
        ];
      });
    };
    let prev = row(0);
    for (let i = 1; i <= steps; i++) {
      const next = row(i);
      for (let j = 0; j < 2; j++) {
        if (i > 1) {
          positions.push(...prev[j]!, ...next[j]!, ...prev[j + 1]!);
          paint(c, 3, 0.62 + (i / steps) * 0.4 + j * 0.14);
        }
        if (i < steps) {
          positions.push(...next[j]!, ...next[j + 1]!, ...prev[j + 1]!);
          paint(c, 3, 0.65 + (i / steps) * 0.4 + j * 0.14);
        }
      }
      prev = next;
    }
  }
  switch (form) {
    case 'hedge':
    case 'ball':
    case 'cone': {
      const base = 0x335737;
      if (form === 'hedge') add(new T.BoxGeometry(), [0, 0.5, 0], base, [0.98, 0.96, 0.98]);
      else if (form === 'ball') {
        rod(root, [0, 0.38, 0], 0.05, wood);
        add(new T.IcosahedronGeometry(0.46, 2), [0, 0.54, 0], base);
      } else add(new T.ConeGeometry(0.49, 0.98, 16), [0, 0.5, 0], base);
      // Pack folded leaf pairs on the trim envelope, not a cloud outside it.
      repeat(form === 'hedge' ? 500 : 470, (i, a) => {
        const t = (i + 0.5) / 470,
          b = i * 1.753 + 2.4 * sin(i * 7.1),
          p = polar(0.46, a, 0.54);
        let normal = new T.Vector3();
        if (form === 'hedge') {
          const face = i % 5,
            axis = face % 2 ? 2 : 0;
          const cell = Math.floor(i / 5);
          const across = ((cell % 10) + 0.5) * 0.098 - 0.49 + 0.012 * sin(a);
          p[1] = 0.06 + Math.floor(cell / 10) * 0.101 + 0.013 * cos(b);
          p[2] = p[1] - 0.5;
          if (face === 4) {
            p[1] = 0.98;
            p[0] = across;
            normal.y = 1;
          } else {
            p[axis] = face < 2 ? 0.49 : -0.49;
            p[axis === 0 ? 2 : 0] = across;
            normal.setComponent(axis, Math.sign(p[axis]));
          }
        } else {
          const y = form === 'ball' ? 2 * t - 1 : 1 - Math.sqrt(t),
            r = form === 'ball' ? 0.46 * Math.sqrt(1 - y * y) : 0.49 * (1 - y);
          p[0] = r * cos(a);
          p[2] = r * sin(a);
          p[1] = form === 'ball' ? 0.54 + 0.46 * y : 0.01 + 0.98 * y;
          normal = new T.Vector3(p[0], form === 'ball' ? y * 0.46 : r * 0.5, p[2]).normalize();
        }
        const u = new T.Vector3(sin(b), cos(b), sin(a + b))
            .cross(normal)
            .normalize()
            .multiplyScalar(form === 'hedge' ? 0.093 : 0.049),
          v = u.clone().cross(normal).multiplyScalar(0.65),
          center = new T.Vector3(...p),
          tip = center.clone().addScaledVector(normal, 0.032);
        for (const side of [-1, 1]) {
          positions.push(
            ...center.clone().sub(u).toArray(),
            ...tip.clone().addScaledVector(v, side).toArray(),
            ...center.clone().add(u).toArray(),
          );
          paint(i % 3 ? 0x517b39 : 0x77a34c, 3, 0.53 + 0.54 * p[1] + 0.16 * sin(i));
        }
      });
      break;
    }
    case 'cabbage':
    case 'lettuce': {
      const compact = form === 'cabbage';
      repeat(21, (i, a) => {
        const f = i / 21;
        leaf(
          [0, 0.04, 0],
          a,
          0.5 - f * (compact ? 0.53 : 0.31),
          0.23 - 0.1 * f,
          0.19 + f * (compact ? 0.64 : 0.46),
          compact ? (i < 9 ? 0x528267 : 0x9ebe82) : i < 10 ? 0x78ab38 : 0xb4ce54,
          compact ? -0.13 * f : 0.08,
          !compact,
        );
      });
      if (compact) {
        add(new T.IcosahedronGeometry(1, 2), [0, 0.5, 0], 0xa5c689, [0.29, 0.32, 0.29]);
        repeat(12, (i, a) =>
          leaf(
            polar(0.085, a, 0.13),
            a,
            0.105,
            0.19,
            0.64 + i * 0.005,
            i % 2 ? 0x9abf82 : 0xb8d593,
            -0.03,
          ),
        );
      }
      break;
    }
    case 'tomato': {
      rod([0, 0, -0.06], [0, 1, -0.06], 0.026, wood);
      rod(root, [0, 0.94 * g, 0], 0.018);
      repeat(13, (i, a) => {
        const y = (0.15 + 0.06 * i) * g,
          p = polar(0.28 * g, a, y + 0.06 * g);
        rod([0, y, 0], p);
        for (const j of [-1, 0, 1])
          leaf(p, a + j, 0.22 * g, 0.083 * g, -0.1 * g, i % 2 ? green : light, 0.04 * g);
        if (harvest && i % 3 === 1) {
          rod(p, [p[0], y, p[2]]);
          for (const j of [-1, 1])
            ball([p[0] + j * 0.068, y, p[2]], 0.082, i > 8 ? 0xdca52a : 0xd63821, 0.04);
        }
      });
      break;
    }
    case 'arbour':
    case 'trellis': {
      const roof = form === 'arbour';
      for (const x of [-0.41, 0.41]) {
        for (const z of roof ? [-0.32, 0.32] : [0]) rod([x, 0, z], [x, 1, z], 0.022, wood);
        if (roof) rod([x, 1, -0.39], [x, 1, 0.39], 0.023, wood);
      }
      repeat(5, (i) => {
        const y = roof ? 1 : 0.18 + 0.2 * i,
          z = roof ? 0.16 * i - 0.32 : 0;
        rod([-0.48, y, z], [0.48, y, z], roof ? 0.017 : 0.009, wood);
      });
      repeat(roof ? 4 : 3, (j) => {
        const x = roof ? (j % 2 ? 0.41 : -0.41) : (j - 1) * 0.34,
          z = roof ? (j < 2 ? -0.32 : 0.32) : 0;
        let p: Point = [x, 0, z];
        repeat(roof ? 13 : 15, (i, a) => {
          const t = ((i + 1) * g) / (roof ? 8 : 15);
          const q: Point = [
            x * (1 - Math.max(0, t - 1) * 1.6) + 0.034 * sin(a),
            Math.min(t, 1),
            z + 0.036 * cos(a),
          ];
          rod(p, q, 0.01, roof ? wood : green);
          p = q;
          if (winter) return;
          const angle = a + j;
          const base: Point = [q[0] + 0.045 * cos(angle), q[1] + 0.028, q[2] + 0.045 * sin(angle)];
          rod(q, base, 0.008);
          leaf(
            base,
            angle,
            roof ? 0.22 : 0.17,
            roof ? 0.153 : 0.12,
            -0.07,
            i % 3 ? green : light,
            0.032,
          );
          if (recipe.bean && month >= 7 && month <= 9 && i % 4 === 2) {
            const elbow: Point = [q[0] + 0.035, q[1] - 0.06, q[2] + 0.17];
            rod(q, elbow, 0.012, 0xb9d645, 0.043);
            rod(elbow, [q[0] + 0.02, q[1] - 0.17, q[2] + 0.203], 0.043, 0xffed60, 0.009);
          } else if (!recipe.bean && harvest && i % 4 === 2)
            ball([q[0], q[1] - 0.045, q[2]], 0.02, 0xb8c852, 0.07);
        });
      });
      break;
    }
    case 'runner': {
      repeat(3, (j) => {
        let p: Point = root;
        repeat(5, (i, a) => {
          const angle = j * 2.09 + 0.17 * sin(i);
          const b = polar((i + 1) * 0.084, angle, 0.009);
          rod(p, b, 0.017, light);
          if (harvest && i === 3 && j < 2) {
            const x = b[0],
              z = b[2] + 0.075;
            rod(b, [x, 0.16, z], 0.017, green);
            ball([x, 0.15, z], 0.078, 0xe5ad53, 0.17);
            ball([x, 0.22, z - 0.04], 0.051, 0xd79947, 0.1);
          }
          p = b;
          const side = angle + (i % 2 ? 1 : -1) * 1.25;
          const q: Point = [
            b[0] + 0.048 * cos(side),
            0.45 + 0.16 * cos(a),
            b[2] + 0.048 * sin(side),
          ];
          rod(b, q, 0.016, light);
          leaf(q, side, 0.17, 0.113, -0.2, i % 2 ? green : light, 0.12);
        });
      });
      break;
    }
    case 'corn': {
      rod(root, [0, 0.89, 0], 0.052, green, 0.021);
      repeat(11, (i, a) =>
        leaf(
          [0, 0.09 + i * 0.071, 0],
          i * 3.14 + 0.21 * sin(a),
          0.55 - i * 0.021,
          0.094,
          0.018 * i - 0.07,
          month >= 9 && i < 3 ? 0xb59143 : i % 2 ? green : light,
          0.13,
        ),
      );
      repeat(6, (_, a) => rod([0, 0.89, 0], polar(0.14, a, 0.99), 0.014, 0xc6ab5d, 0.004));
      if (month >= 7 && month <= 9)
        for (const side of [-1, 1]) {
          const y = 0.46 + side * 0.064;
          rod([0, y, 0], [side * 0.105, y + 0.081, 0.044], 0.042, light, 0.087);
          ball([side * 0.11, y + 0.095, 0.044], 0.084, 0xf1c348, 0.064);
          rod(
            [side * 0.11, y + 0.145, 0.044],
            [side * 0.15, y + 0.178, 0.055],
            0.035,
            0xa66534,
            0.004,
          );
        }
      break;
    }
    case 'lavender': {
      repeat(52, (i, a) => {
        const p = polar(0.39 * Math.sqrt(i / 52), a, 0.31 + 0.12 * sin(i));
        leaf(root, a, 0.44, 0.046, p[1], i % 2 ? 0x73896f : 0x91a286, 0.09);
        if (!winter) {
          const tip: Point = [p[0], 0.91 - (0.22 * i) / 52 + 0.05 * sin(i), p[2]];
          rod(polar(0.1, a, 0.14), tip, 0.004, 0x869269);
          if (month >= 6)
            rod(
              tip,
              [tip[0] * 1.08, tip[1] + 0.103, tip[2] * 1.08],
              0.017,
              month > 9 ? 0x876d61 : i % 2 ? 0x674899 : 0x956cc4,
              0.009,
            );
        }
      });
      break;
    }
    case 'herb': {
      const { habit, flower, foliage } = recipe;
      const bare = winter && !evergreen,
        dill = habit === 'umbel',
        mat = habit === 'mat',
        mound = habit === 'mound';
      const crown: Point = [0, 0, 0];
      rod(crown, [0, 0.19, 0], 0.062, bare ? wood : green, 0.028);
      repeat(9, (i, a) => {
        const h = (0.89 - 0.04 * i) * (bare ? 0.22 : 1),
          p = polar((mat ? 0.38 : mound ? 0.32 : 0.27) * Math.sqrt(i / 9), a, h);
        rod(crown, p, bare ? 0.032 : dill ? 0.01 : 0.019, bare ? 0xc6a673 : green);
        if (bare) return;
        repeat(3, (j, b) => {
          const t = 0.21 + 0.32 * j,
            node: Point = [p[0] * t, h * t, p[2] * t];
          for (const sign of [-1, 1]) {
            const angle = a + b + sign * 1.57;
            if (dill) {
              repeat(3, (k) =>
                leaf(node, angle + k * 0.29, 0.265, 0.019, 0.08 * k, foliage ?? light, 0.025),
              );
            } else
              leaf(
                node,
                angle,
                mat ? 0.18 : mound ? 0.32 : 0.27,
                mound ? 0.145 : habit === 'basil' ? 0.126 : habit === 'silver' ? 0.071 : 0.089,
                -0.046,
                foliage ?? (i % 3 ? green : light),
                0.083,
              );
          }
        });
        if (flower) {
          if (dill)
            repeat(5, (_, b) => {
              const tip: Point = [p[0] + 0.095 * cos(b), h + 0.065, p[2] + 0.095 * sin(b)];
              rod(p, tip, 0.006, light);
              ball(tip, 0.048, flower, 0.021);
            });
          else if (recipe.spike)
            rod(
              [p[0] * 0.72, h * 0.72, p[2] * 0.72],
              [p[0] * 1.1, h * 1.1, p[2] * 1.1],
              0.091,
              flower,
              0.04,
            );
          else ball(p, mat ? 0.094 : 0.075, flower, habit === 'silver' ? 0.115 : 0.053);
        }
      });
      break;
    }
    case 'bulb': {
      repeat(7, (i, a) =>
        leaf(
          root,
          a,
          0.46,
          0.11,
          (bloom ? 0.56 : 0.31) + 0.08 * sin(i),
          !bloom && month === 6 ? 0xb6ae55 : i % 2 ? green : light,
          0.07,
        ),
      );
      if (bloom) {
        rod(root, [0, 0.78, 0], 0.022);
        repeat(6, (i, a) => leaf([0, 0.74, 0], a, 0.21, 0.15, 0.25, 0xf6bf4b, -0.06));
      }
      break;
    }
    case 'orchard':
    case 'espalier': {
      const flat = form === 'espalier';
      rod(root, [0, flat ? 0.97 : 0.59, 0], 0.038, wood, 0.016);
      if (flat) for (const x of [-0.48, 0.48]) rod([x, 0, -0.04], [x, 1, -0.04], 0.012, wood);
      repeat(flat ? 3 : 9, (i, a) => {
        const y = flat ? 0.28 + i * 0.29 : 0.51 + 0.034 * i;
        if (flat) rod([-0.48, y, -0.04], [0.48, y, -0.04], 0.004, 0x74736b);
        for (const side of flat ? [-1, 1] : [1]) {
          const p: Point = flat ? [side * 0.43, y, 0] : polar(0.27, a, y);
          rod([0, flat ? y : 0.31, 0], p, 0.017, wood, 0.008);
          repeat(flat ? 5 : 4, (j, b) => {
            const t = (j + 1) / 5,
              tip: Point = flat
                ? [p[0] * t, y + 0.09 + 0.027 * sin(j), 0.02 * sin(b)]
                : [p[0] + 0.11 * cos(b), y + 0.097 * sin(b), p[2] + 0.11 * sin(b)];
            rod(flat ? [tip[0], y, 0] : p, tip, 0.006, wood, 0.002);
            if (!winter) {
              const r = flat ? 0.074 : 0.143;
              ball(tip, r, j % 2 ? green : light, r * 0.83);
              if (harvest || bloom)
                ball(
                  [tip[0], tip[1] - 0.035, tip[2] + r * 0.85],
                  0.026,
                  harvest ? 0xd64429 : 0xffdada,
                );
            }
          });
        }
      });
      break;
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  const scale = [
    'trellis',
    'tomato',
    'arbour',
    'espalier',
    'orchard',
    'hedge',
    'cone',
    'ball',
  ].includes(form)
    ? 1
    : g;
  geo.scale(width * scale, height * scale, width * scale);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  return new T.Mesh(geo, new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true }));
}
