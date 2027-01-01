import * as T from 'three';
import { createRng } from '@fstg/engine';

type Spray = 'raceme' | 'pomes' | 'holly' | 'button' | 'nutlets' | 'smoke' | 'leaves';
// Width of a complete shoot, not the diameter of an individual flower or fruit.
const metres = {
  raceme: 0.19,
  pomes: 0.15,
  holly: 0.094,
  button: 0.17,
  nutlets: 0.17,
  smoke: 0.36,
  leaves: 0.34,
};

/** Draw a branching shoot from its base (bottom centre). Mipmaps integrate
 * small organs into one patch of colour rather than dropping individual
 * subpixel triangles. Use an alpha cutout so branches still occlude each other. */
function paint(kind: Spray, pigment: string, month: number) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const c = canvas.getContext('2d');
  if (!c) return null;
  // Bleed petal colour into transparent texels so distant mip levels don't
  // mix subpixel whites with black. The base alpha stays below the cutout.
  if (kind === 'raceme') {
    c.fillStyle = '#fffff508';
    c.fillRect(0, 0, 256, 256);
  }
  const rng = createRng(119);
  const rand = (a: number, b: number) => rng.range(a, b);
  const line = (x: number, y: number, u: number, v: number, width: number, colour = '#795039') => {
    c.strokeStyle = colour;
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(u, v);
    c.stroke();
  };
  const dot = (x: number, y: number, r: number, colour: string, aspect = 1, angle = 0) => {
    c.fillStyle = colour;
    c.beginPath();
    c.ellipse(x, y, r, r * aspect, angle, 0, Math.PI * 2);
    c.fill();
  };
  const ball = (x: number, y: number, r: number, colour: string) => {
    dot(x, y, r, colour);
    dot(x + r * 0.12, y + r * 0.18, r * 0.78, '#300e263d');
    dot(x - r * 0.3, y - r * 0.35, r * 0.27, '#fff4dd87');
  };
  if (kind === 'holly') {
    line(128, 256, 112, 18, 6);
    for (let i = 0; i < 7; i++) {
      const y = 225 - i * 33,
        x = 112 + y / 16,
        side = i % 2 ? 1 : -1;
      line(x, y, x + side * 21, y - 14, 3);
      for (let j = 0; j < 4; j++)
        ball(
          x + side * (10 + 19 * (j % 2)),
          y - 18 * Math.floor(j / 2),
          rand(10, 13),
          j === 2 ? '#fa4326' : pigment,
        );
    }
  } else if (kind === 'button' || kind === 'nutlets') {
    const white = kind === 'button';
    for (const [x, y] of [
      [56, 96],
      [195, 117],
      [134, 44],
    ] as const) {
      line(128, 256, x, y, 3, white ? '#789046' : '#91492c');
      ball(x, y, 21, white ? pigment : '#984627');
      for (let j = 0; j < 58; j++) {
        const a = j * 2.4,
          r = rand(4, white ? 26 : 22),
          u = x + r * Math.cos(a),
          v = y + r * Math.sin(a);
        if (white) line(x, y, u, v, 1.1, '#fffdef');
        dot(u, v, 1.9, white ? '#ffffff' : j % 2 ? '#ca7946' : pigment);
      }
    }
  } else if (kind === 'raceme' || kind === 'pomes') {
    const bloom = kind === 'raceme';
    // Separate, arching racemes with pendent individual pedicels.
    for (let k = 0; k < 3; k++) {
      let x = 128,
        y = 256;
      for (let i = 0; i < 9; i++) {
        const u = 128 + (k - 1) * (29 + i * 8) + rand(-5, 5),
          v = 93 - 46 * (k % 2) + 1.45 * (i - 2) ** 2;
        line(x, y, u, v, 3.5, bloom ? '#baa87d' : '#795039');
        x = u;
        y = v;
        const a = x + (i % 2 ? 1 : -1) * rand(11, 21),
          b = y + rand(13, 32);
        line(x, y, a, b, 1.7);
        if (bloom) {
          for (let j = 0; j < 5; j++) {
            const t = j * Math.PI * 0.4 + i;
            dot(
              a + Math.cos(t) * 7,
              b + Math.sin(t) * 7,
              8.4,
              j % 2 ? '#ffffff' : pigment,
              0.46,
              t,
            );
          }
          dot(a, b, 3, '#e6b453');
        } else
          ball(a, b, rand(8, 11), rng.next() < (month === 6 ? 0.76 : 0.36) ? '#d83738' : pigment);
      }
    }
  } else {
    const smoke = kind === 'smoke';
    line(128, 256, 122, 53, 3);
    for (let i = 0; i < (smoke ? 38 : 16); i++) {
      const y = rand(40, 206),
        x = 124 + (i % 2 ? 1 : -1) * rand(18, Math.min(89, y * 0.78));
      line(126, y + 50, x, y, smoke ? 1 : 3, smoke ? '#a06479' : '#716443');
      if (smoke) {
        for (let j = 0; j < 47; j++) {
          const a = rand(0, 6.28),
            r = rand(3, 34);
          line(
            x,
            y,
            x + r * Math.cos(a),
            y + r * Math.sin(a),
            0.78,
            j % 3 ? '#e995ac99' : '#886487ae',
          );
        }
      } else {
        const colour =
          month === 10 ? (i % 3 ? '#da8051' : '#e89c57') : i % 3 ? '#58836d' : '#799e7b';
        dot(x, y, rand(20, 30), colour, rand(0.69, 1), i);
        line(x, y + 15, x - 4, y - 16, 1.5, '#fff2b066');
      }
    }
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.userData.meadow = true;
  return map;
}

export function sprays(
  group: T.Group,
  tips: Map<number, T.Vector3>,
  kind: Spray,
  pigment: string,
  month: number,
  height: number,
) {
  const map = paint(kind, pigment, month);
  const smoke = kind === 'smoke',
    leaves = kind === 'leaves';
  const material = new T.MeshBasicMaterial({
    map,
    side: T.DoubleSide,
    transparent: smoke,
    depthWrite: !smoke,
    alphaTest: smoke ? 0.025 : 0.18,
    toneMapped: false,
  });
  const geometry = new T.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  const copies = kind === 'holly' || kind === 'nutlets' ? 1 : leaves ? 3 : 2;
  const mesh = new T.InstancedMesh(geometry, material, tips.size * copies);
  const inverse = group.matrixWorld.clone().invert();
  const rng = createRng(427);
  let n = 0;
  for (const p of tips.values()) {
    if (kind === 'nutlets' && (month <= 2 || month >= 11) && rng.next() < 0.72) continue;
    if (leaves && p.y < height * rng.range(0.14, 0.34)) continue;
    if (smoke && (p.y < height * 0.57 || rng.next() < 0.52)) continue;
    for (let j = 0; j < copies; j++) {
      const a = Math.atan2(p.x, p.z) + j * 2.4 + rng.range(-0.55, 0.55);
      const size = Math.min(metres[kind], height * 0.29) * rng.range(0.82, 1);
      const rot = new T.Euler(
        rng.range(0.23, smoke || leaves ? 1 : 1.56),
        a,
        rng.range(-0.5, 0.5),
        'YXZ',
      );
      const m = new T.Matrix4()
        .makeRotationFromEuler(rot)
        .scale(new T.Vector3(size, size, size))
        .setPosition(p);
      mesh.setMatrixAt(n, m.premultiply(inverse));
      const light = leaves
        ? rng.range(0.39, 0.78) + (p.y / height) * 0.23
        : kind === 'button'
          ? rng.range(0.77, 1.08)
          : rng.range(0.87, 1.12);
      const tint =
        leaves && month === 10
          ? new T.Color().setRGB(1, rng.range(0.14, 1.16), rng.range(0.48, 1.47))
          : new T.Color();
      mesh.setColorAt(n++, tint.multiplyScalar(light));
    }
  }
  mesh.count = n;
  mesh.name = kind;
  return mesh;
}
