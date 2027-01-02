import * as T from 'three';
import { it, expect } from 'vitest';
import { species } from '@fstg/region-us-mi-se';
import cards from '../../../regions/us-mi-se/render/habits.json';
import { specimen } from '../src/habits';
import { detailBatch, updatePlants } from '../src/plantDetail';
it.each(['virginia-springbeauty', 'golden-ragwort'])(
  '%s carries masses of spring petals above the leaves',
  (id) => {
    const s = species.find((p) => p.id === id)!;
    for (const month of [4, 5]) {
      const g = specimen(s, month, s.size.height, s.size.spread)!.geometry;
      const rgb = g.getAttribute('color'),
        xyz = g.getAttribute('position');
      const target = new T.Color(s.bloom.colour).getHex();
      let petals = 0;
      for (let i = 0; i < rgb.count; i++)
        if (
          xyz.getY(i) > s.size.height * 0.5 &&
          new T.Color().fromBufferAttribute(rgb, i).getHex() === target
        )
          petals++;
      expect(petals).toBeGreaterThan(200);
    }
  },
);
it.each(Object.entries(cards))(
  '%s stays rooted, within the pack envelope and finite',
  (id, card) => {
    const s = species.find((p) => p.id === id)!;
    expect(card.estimate).toBe(true);
    for (const month of [1, 7, s.bloom.months[0] ?? 5]) {
      const mesh = specimen(s, month, s.size.height, s.size.spread)!;
      const box = mesh.geometry.boundingBox!;
      expect(box.min.y).toBeCloseTo(0);
      expect(box.max.y).toBeLessThanOrEqual(s.size.height + 0.0001);
      // Evergreen Christmas fern holds its fronds against the ground in winter.
      const resting = s.id === 'christmas-fern' && (month === 12 || month <= 3);
      expect(box.max.y).toBeGreaterThan(s.size.height * (resting ? 0.25 : 0.45));
      const size = box.getSize(new T.Vector3());
      expect(size.x).toBeCloseTo(s.size.spread);
      expect(size.z).toBeCloseTo(s.size.spread);
      expect(mesh.geometry.getAttribute('position').array.every(Number.isFinite)).toBe(true);
    }
  },
);
it.each(['red-maple', 'ninebark', 'pagoda-dogwood'])(
  '%s retains branches and pack blooms at both distances',
  (id) => {
    const s = species.find((x) => x.id === id)!;
    for (const far of [false, true]) {
      for (const month of [1, s.bloom.months[0]!, 7]) {
        const g = specimen(s, month, s.size.height, s.size.spread, far)!.geometry;
        const rgb = g.getAttribute('color'),
          c = new T.Color(),
          target = new T.Color(s.bloom.colour);
        let found = false;
        for (let i = 0; i < rgb.count; i++)
          if (c.fromBufferAttribute(rgb, i).getHex() === target.getHex()) {
            found = true;
            break;
          }
        expect(found).toBe(s.bloom.months.includes(month));
        expect(rgb.count).toBeGreaterThan(1000);
      }
    }
  },
);
it('gives a closer plug priority over a previously active one when the budget is full', () => {
  const yard = new T.Group(),
    cam = new T.PerspectiveCamera(90, 1, 0.1, 100);
  const batch = () => new T.InstancedMesh(new T.PlaneGeometry(), new T.MeshBasicMaterial(), 2);
  const near = batch(),
    far = batch();
  const picks = ['first', 'second'].map((itemId) => ({
    kind: 'plant' as const,
    itemId,
    speciesId: 'wild-bergamot',
  }));
  detailBatch(
    yard,
    near,
    far,
    [new T.Matrix4(), new T.Matrix4().makeTranslation(0, 0, 3)],
    picks,
    1,
    2,
  );
  cam.position.z = -1;
  updatePlants(yard, cam);
  expect(near.userData.picks).toEqual([picks[0]]);
  cam.position.z = 2.8;
  updatePlants(yard, cam);
  expect(near.userData.picks).toEqual([picks[1]]);
  expect(far.userData.picks).toEqual([picks[0]]);
});
it('changes batches without thrashing or losing pick ids', () => {
  const yard = new T.Group(),
    cam = new T.PerspectiveCamera(90, 1, 0.1, 100);
  const make = () => new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial(), 1);
  const near = make(),
    far = make();
  near.count = 0;
  const picks = [{ kind: 'plant' as const, itemId: 'a', speciesId: 'wild-bergamot' }];
  detailBatch(yard, near, far, [new T.Matrix4()], picks, 1, 1000);
  for (const [z, count] of [
    [3, 1],
    [4, 1],
    [5, 0],
    [4, 0],
    [3, 1],
  ] as const) {
    cam.position.z = z;
    updatePlants(yard, cam);
    expect(near.count).toBe(count);
    expect(far.count).toBe(1 - count);
    expect((count ? near : far).userData.picks).toEqual(picks);
  }
});
