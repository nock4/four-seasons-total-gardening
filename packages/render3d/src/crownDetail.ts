import * as T from 'three';
import type { Species } from '@fstg/schemas';
import { monthLook } from './look';

// Illustrative display windows, not harvest dates or a prediction of fruit set.
// Colours come only from the plant record. Winterberry represents a pollinated
// female. See the species accounts linked in render/foliage.json, in particular
// https://plants.ces.ncsu.edu/plants/ilex-verticillata/ and
// https://plants.ces.ncsu.edu/plants/amelanchier-laevis/.
const windows: Record<string, number[]> = {
  winterberry: [10, 11, 12, 1],
  'american-highbush-cranberry': [9, 10, 11, 12, 1],
  serviceberry: [6, 7],
  'black-raspberry': [7, 8],
  'wild-strawberry': [6, 7],
  'red-osier-dogwood': [7, 8, 9],
  'pagoda-dogwood': [7, 8],
  'gray-dogwood': [8, 9, 10],
  'american-elderberry': [8, 9],
  'american-plum': [8, 9],
  'fragrant-sumac': [7, 8, 9],
  'creeping-juniper': [9, 10, 11, 12, 1],
  'smooth-wild-rose': [9, 10, 11, 12],
};
export function fruitColour(s: Species, month: number) {
  return (windows[s.id] ?? [9, 10]).includes(month) ? s.appearance.fruit?.colour : undefined;
}

/** Sample the outermost actual twigs in each angular/height cell. Do this
 * once per prototype, after fitting, so bare and asymmetric crowns don't get
 * an unrelated floating ellipsoid of fruit. One draw for the entire display. */
export function dressCrown(
  group: T.Group,
  s: Species,
  month: number,
  height: number,
  width: number,
  compact = false,
) {
  const { flower, bare } = monthLook(s, month);
  const fruit = fruitColour(s, month);
  // https://plants.ces.ncsu.edu/plants/cephalanthus-occidentalis/
  const globe = s.id === 'buttonbush';
  const seed = globe && month >= 9 && month <= 11;
  const pigment = flower ?? fruit ?? (seed ? s.appearance.winterColour : null);
  if (!pigment) return;
  group.updateMatrixWorld(true);
  const tips = new Map<number, T.Vector3>();
  const point = new T.Vector3();
  const sectors = compact ? 10 : 24;
  group.traverse((o) => {
    if (!(o instanceof T.Mesh) || !o.visible) return;
    const pos = o.geometry.getAttribute('position');
    if (!pos) return;
    for (let i = 0; i < pos.count; i += Math.max(1, Math.floor(pos.count / 6000))) {
      point.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      if (point.y < height * (s.form.kind === 'tree' ? 0.18 : 0.14)) continue;
      const sector =
        Math.floor((Math.atan2(point.z, point.x) / (2 * Math.PI) + 0.5) * sectors) % sectors;
      const key = sector + sectors * Math.floor((point.y / height) * (compact ? 3 : 7));
      const old = tips.get(key);
      if (!old || point.x ** 2 + point.z ** 2 > old.x ** 2 + old.z ** 2)
        tips.set(key, point.clone());
    }
  });
  if (!tips.size) return;
  const large = fruit && ['pawpaw', 'american-plum'].includes(s.id);
  const n = compact || large || seed ? 1 : globe ? 8 : fruit ? 4 : 6;
  const mesh = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, 0),
    new T.MeshLambertMaterial({
      color: pigment,
      emissive: pigment,
      emissiveIntensity: globe && flower ? 0.92 : 0.28,
    }),
    tips.size * n,
  );
  mesh.name = `${s.id}:${flower ? 'blossom' : fruit ? 'fruit' : 'seed'}`;
  const inverse = group.matrixWorld.clone().invert();
  const scale = Math.min(1, width / 0.85, height / 0.8);
  const radius =
    scale *
    (compact ? 0.068 : globe && flower ? 0.069 : large || globe ? 0.052 : fruit ? 0.022 : 0.032) *
    Math.min(1.8, Math.max(1, width / 3));
  let index = 0;
  for (const [key, p] of tips) {
    const r = radius * (0.84 + 0.28 * Math.sin(key * 7) ** 2);
    const angle = Math.atan2(p.z, p.x);
    for (let j = 0; j < n; j++) {
      const a = angle + j * 2.4;
      const offset = j ? r * (globe ? 0.88 : 1.38) : 0;
      const size = globe && j ? r * 0.24 : r;
      const m = new T.Matrix4().makeScale(size, size * (flower && !globe ? 0.65 : 1), size);
      const reach = bare ? 0 : r * 0.55;
      m.setPosition(
        p.x + Math.cos(a) * offset + Math.cos(angle) * reach,
        p.y + (j ? Math.sin(j * 4) * r * 0.82 : 0),
        p.z + Math.sin(a) * offset + Math.sin(angle) * reach,
      );
      mesh.setMatrixAt(index++, m.premultiply(inverse));
    }
  }
  group.add(mesh);
}
