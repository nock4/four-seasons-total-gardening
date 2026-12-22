import * as T from 'three';
import { it, expect } from 'vitest';
import { species } from '@fstg/region-us-mi-se';
import cards from '../../../regions/us-mi-se/render/habits.json';
import { specimen } from '../src/habits';
import { detailBatch, updatePlants } from '../src/plantDetail';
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
      expect(box.max.y).toBeGreaterThan(s.size.height * 0.45);
      const size = box.getSize(new T.Vector3());
      expect(size.x).toBeCloseTo(s.size.spread);
      expect(size.z).toBeCloseTo(s.size.spread);
      expect(mesh.geometry.getAttribute('position').array.every(Number.isFinite)).toBe(true);
    }
  },
);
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
