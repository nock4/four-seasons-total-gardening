import * as T from 'three';

/** Local coordinates in metres; placement, shadows and picking belong to the scene. */
export function feature(id: string, w: number, d: number, h: number, c: string) {
  const g = new T.Group(),
    iron = '#374440',
    soil = '#513926',
    cap = '#d4bd99';
  function add(geo: T.BufferGeometry, x: number, y: number, z: number, color = c) {
    const m = new T.Mesh(geo, new T.MeshStandardMaterial({ color, roughness: 0.79 }));
    m.position.set(x, y, z);
    g.add(m);
    return m;
  }
  const box = (x: number, y: number, z: number, a: number, b: number, e: number, color = c) =>
    add(new T.BoxGeometry(a, b, e), x, y, z, color);
  const round = (y: number, r: number, height: number, color = c, base = r) =>
    add(new T.CylinderGeometry(r, base, height, 24), 0, y, 0, color);
  const sides = [-1, 1];
  switch (id) {
    case 'pergola':
      for (const i of sides) {
        for (const j of sides)
          box(i * (w / 2 - 0.15), h / 2 - 0.12, j * (d / 2 - 0.15), 0.14, h - 0.24, 0.14);
        box(0, h - 0.18, i * (d / 2 - 0.15), w, 0.16, 0.1, soil);
      }
      for (let x = 0.08; x < w; x += 0.38) box(x - w / 2, h - 0.06, 0, 0.08, 0.12, d);
      break;
    case 'pond': {
      const bank = round(0.036, w * 0.5, 0.072, '#776856');
      bank.scale.z = d / w;
      const pool = round(0.078, w * 0.44, 0.015, c);
      pool.scale.z = d / w;
      pool.material.roughness = 0.18;
      for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI) / 8;
        const rock = add(
          new T.DodecahedronGeometry(1),
          w * 0.45 * Math.cos(a),
          0.07,
          d * 0.45 * Math.sin(a),
          i % 3 ? '#8e8777' : cap,
        );
        rock.scale.set(w * 0.06, Math.min(0.11, d * 0.07), d * 0.07);
      }
      break;
    }
    case 'fire-pit':
      round(0.14, 0.58, 0.28);
      round(0.29, 0.45, 0.04, '#282322');
      for (let i = 0; i < 14; i++) {
        const a = (i * Math.PI) / 7;
        box(
          0.53 * Math.sin(a),
          0.33,
          0.53 * Math.cos(a),
          0.22,
          0.1,
          0.17,
          i % 2 ? cap : c,
        ).rotation.y = a;
      }
      for (const i of sides) box(0, 0.345, 0, 0.65, 0.07, 0.08, soil).rotation.y = i * 0.66;
      break;
    case 'trellis':
      for (let i = 0; i <= 6; i++) box((i / 6 - 0.5) * (w - 0.05), h / 2, 0, 0.045, h, 0.05);
      for (let i = 1; i <= 6; i++) box(0, (i * (h - 0.06)) / 6, 0.044, w, 0.045, 0.03);
      break;
    case 'obelisk':
      for (const i of sides)
        for (const j of sides) {
          const post = box(i * 0.16, 0.92, j * 0.16, 0.04, 1.87, 0.04);
          post.quaternion.setFromUnitVectors(
            new T.Vector3(0, 1, 0),
            new T.Vector3(-i * 0.31, 1.84, -j * 0.31).normalize(),
          );
        }
      for (const y of [0.4, 1, 1.5]) {
        const span = 0.64 * (1 - y / 1.87);
        for (const i of sides) {
          box(0, y, (i * span) / 2, span, 0.04, 0.04);
          box((i * span) / 2, y, 0, 0.04, 0.04, span);
        }
      }
      round(1.92, 0.012, 0.16, '#ab7938', 0.075);
      break;
    case 'sundial':
      round(0.08, 0.16, 0.16, cap, 0.21);
      round(0.47, 0.085, 0.7, cap, 0.115);
      round(0.81, 0.24, 0.055);
      box(0, 0.883, 0, 0.018, 0.115, 0.18, iron).rotation.x = 0.4;
      for (let i = -5; i <= 5; i++) {
        const a = i * 0.28;
        box(0.2 * Math.sin(a), 0.84, 0.2 * Math.cos(a), 0.012, 0.008, 0.05, iron).rotation.y = a;
      }
      break;
    case 'compost-bin':
    case 'raised-bed': {
      const n = id === 'compost-bin' ? 7 : 2;
      for (let i = 0; i < n; i++) {
        const y = ((i + 0.5) * h) / n;
        for (const j of sides) {
          box(0, y, j * (d / 2 - 0.027), w, ((id === 'compost-bin' ? 0.62 : 0.85) * h) / n, 0.054);
          box(
            j * (w / 2 - 0.027),
            y,
            0,
            0.054,
            ((id === 'compost-bin' ? 0.62 : 0.85) * h) / n,
            d - 0.108,
          );
        }
      }
      if (id === 'compost-bin') {
        for (const j of sides) box(0, h - 0.04, (j * d) / 4, w, 0.08, d / 2 - 0.018, iron);
        box(0, h + 0.025, d * 0.33, w * 0.34, 0.05, 0.055, cap);
      }
      box(0, h * 0.38, 0, w - 0.1, h * 0.76, d - 0.1, soil);
      for (const i of sides)
        for (const j of sides)
          box(i * (w / 2 - 0.09), h / 2, j * (d / 2 - 0.09), 0.08, h, 0.08, cap);
      break;
    }
    case 'birdhouse':
      box(0, 0.7, 0, 0.07, 1.4, 0.07, soil);
      box(0, 1.51, 0, 0.25, 0.32, 0.26);
      for (const i of sides) box(i * 0.085, 1.7, 0, 0.23, 0.035, 0.34, iron).rotation.z = -i * 0.65;
      add(new T.CylinderGeometry(0.044, 0.044, 0.015, 16), 0, 1.54, 0.132, '#201c17').rotation.x =
        Math.PI / 2;
      box(0, 1.44, 0.15, 0.024, 0.024, 0.09, soil);
      break;
    case 'boulder-group':
      for (const [x, z, r, col] of [
        [-0.4, -0.14, 0.53, c],
        [0.41, 0.15, 0.44, '#776d60'],
        [-0.18, 0.41, 0.24, '#baac98'],
      ] as const) {
        const rock = add(new T.DodecahedronGeometry(r), x, r * 0.43, z, col);
        rock.scale.y = 0.87;
        rock.rotation.y = x * 3;
      }
      break;
    case 'stepping-stones': {
      const n = Math.max(2, Math.round(w / 0.6));
      for (let i = 0; i < n; i++) {
        const stone = round(h / 2, Math.min(0.24, (w / n) * 0.46), h, c);
        stone.position.x = w * ((i + 0.5) / n - 0.5);
        stone.scale.z = 0.79;
        stone.rotation.y = i % 2 ? 0.21 : -0.14;
      }
      break;
    }
    case 'gravel-patio': {
      box(0, h / 2, 0, w, h, d);
      for (const i of sides) {
        box(0, h, i * (d / 2 - 0.06), w, 0.065, 0.12, soil);
        box(i * (w / 2 - 0.06), h, 0, 0.12, 0.065, d - 0.24, soil);
      }
      const pebbles = new T.InstancedMesh(
        new T.IcosahedronGeometry(0.043),
        new T.MeshStandardMaterial({ color: '#998d77' }),
        Math.ceil(w * d * 32),
      );
      for (let i = 0; i < pebbles.count; i++)
        pebbles.setMatrixAt(
          i,
          new T.Matrix4().makeTranslation(
            (((i * 0.618034) % 1) - 0.5) * (w - 0.32),
            h - 0.01,
            (((i * 0.414214) % 1) - 0.5) * (d - 0.32),
          ),
        );
      g.add(pebbles);
      break;
    }
    case 'seat-wall':
      for (let j = 0; j < 3; j++) {
        const n = Math.ceil(w / 0.56) + (j % 2);
        for (let i = 0; i < n; i++)
          box(
            w * ((i + 0.5) / n - 0.5),
            0.07 + j * 0.14,
            0,
            w / n - 0.007,
            0.136,
            d - 0.045,
            (i + j) % 2 ? c : '#847868',
          );
      }
      box(0, 0.45, 0, w, 0.06, d, cap);
      break;
    case 'rain-barrel':
      round(0.43, 0.29, 0.86, c, 0.26);
      for (const y of [0.14, 0.68, 0.86]) round(y, 0.3, 0.045, iron);
      round(0.89, 0.24, 0.02, soil);
      box(0, 0.2, 0.31, 0.04, 0.04, 0.105, '#ce9a45');
      break;
    case 'planter-pot':
      round(0.22, 0.255, 0.44, c, 0.17);
      round(0.43, 0.275, 0.1);
      round(0.48, 0.226, 0.01, soil);
      break;
    case 'path-light':
      round((h - 0.34) / 2, 0.034, h - 0.34);
      round(0.055, 0.105, 0.11);
      round(h - 0.34, 0.11, 0.05);
      round(h - 0.18, 0.094, 0.28, '#ffde96');
      for (const j of sides) box(j * 0.094, h - 0.18, 0, 0.02, 0.28, 0.026);
      round(h - 0.025, 0.11, 0.05);
      break;
    default:
      return null;
  }
  return g;
}
