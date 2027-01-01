import * as T from 'three';
import type { Species } from '@fstg/schemas';
import { monthLook, type Age } from './look';

// Illustrative display windows, not harvest dates or a prediction of fruit set.
// Fruit colours come from the plant record. Winterberry represents a pollinated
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
  age: Age,
  branchEnds?: T.Vector3[],
) {
  if (age === 'year1') return;
  const { flower } = monthLook(s, month);
  const fruit = fruitColour(s, month);
  // https://plants.ces.ncsu.edu/plants/cephalanthus-occidentalis/
  const globe = s.id === 'buttonbush';
  const seed = globe && month >= 9 && month <= 11;
  // Creamy white florets, not the green receptacle in the legacy swatch.
  const pigment =
    globe && flower ? '#fff9e8' : (flower ?? fruit ?? (seed ? s.appearance.winterColour : null));
  if (!pigment) return;
  group.updateMatrixWorld(true);
  const tips = new Map<number, T.Vector3>();
  const point = new T.Vector3();
  const compact = !!branchEnds;
  const dense = s.id === 'winterberry' || s.id === 'serviceberry';
  const sectors = age === 'year2' ? 12 : age === 'year3' ? 24 : dense ? 76 : 44;
  const tiers = dense && age === 'mature' ? 18 : 10;
  if (branchEnds)
    branchEnds.forEach((p, i) => tips.set(i, p.clone().applyMatrix4(group.matrixWorld)));
  else
    group.traverse((o) => {
      if (!(o instanceof T.Mesh) || !o.visible || o.name !== 'bark') return;
      const pos = o.geometry.getAttribute('position');
      if (!pos) return;
      for (let i = 0; i < pos.count; i += Math.max(1, Math.floor(pos.count / 6000))) {
        point.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        if (point.y < height * (s.form.kind === 'tree' ? 0.18 : 0.14)) continue;
        const sector =
          Math.floor((Math.atan2(point.z, point.x) / (2 * Math.PI) + 0.5) * sectors) % sectors;
        const key = sector + sectors * Math.floor((point.y / height) * tiers);
        const old = tips.get(key);
        if (!old || point.x ** 2 + point.z ** 2 > old.x ** 2 + old.z ** 2)
          tips.set(key, point.clone());
      }
    });
  if (!tips.size) return;
  const large = fruit && ['pawpaw', 'american-plum'].includes(s.id);
  // Metres in fitted space: even a large tree bears small fruit. Keep a
  // single sphere at distance rather than inflating it to stand for a bunch.
  const n = compact || large || seed ? 1 : globe ? 15 : dense ? 8 : fruit ? 5 : 6;
  const mesh = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, 0),
    new T.MeshLambertMaterial({
      color: pigment,
      emissive: pigment,
      emissiveIntensity: flower ? 0.94 : 0.66,
    }),
    tips.size * n,
  );
  mesh.name = `${s.id}:${flower ? 'blossom' : fruit ? 'fruit' : 'seed'}`;
  const inverse = group.matrixWorld.clone().invert();
  const radius = globe
    ? flower
      ? 0.019
      : 0.014
    : large
      ? 0.022
      : fruit
        ? s.id === 'winterberry'
          ? 0.00462
          : 0.006
        : 0.011;
  let index = 0;
  const up = new T.Vector3(0, 1, 0);
  for (const [key, p] of tips) {
    const r = radius * (0.9 + 0.18 * Math.sin(key * 7) ** 2);
    const outward = new T.Vector3(p.x, 0.3 * Math.sin(key), p.z).normalize();
    const centre = p.clone().addScaledVector(outward, r * 0.6);
    for (let j = 0; j < n; j++) {
      const a = key + j * 2.4;
      const axis = new T.Vector3(Math.cos(a), Math.sin(j * 1.7 + key), Math.sin(a)).normalize();
      const style = globe && j > 0;
      const size = style ? r * 0.065 : r;
      const m = new T.Matrix4().makeScale(size, style ? r * 0.37 : size, size);
      if (style)
        m.premultiply(
          new T.Matrix4().makeRotationFromQuaternion(
            new T.Quaternion().setFromUnitVectors(up, axis),
          ),
        );
      // Each satellite overlaps its centre; no disconnected offsets in air.
      m.setPosition(centre.clone().addScaledVector(axis, j ? r * (style ? 1.04 : 1.48) : 0));
      mesh.setMatrixAt(index++, m.premultiply(inverse));
    }
  }
  group.add(mesh);
}
