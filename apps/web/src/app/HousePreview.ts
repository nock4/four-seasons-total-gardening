import * as T from 'three';
import { buildHouse, nearestEdge } from '@fstg/render3d';
import type { House } from '@fstg/schemas';
export function preview(canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true });
  renderer.setSize(600, 300, false);
  const scene = new T.Scene();
  scene.background = new T.Color('#dbe6e5');
  const sun = new T.DirectionalLight(0xfff6e4, 2);
  sun.position.set(-8, 16, 12);
  scene.add(new T.HemisphereLight(0xffffff, 0xc1b098, 1.7), sun);
  const cam = new T.OrthographicCamera(-2, 2, 1, -1, 0.01, 5000);
  return {
    draw(h: House) {
      const g = buildHouse(h);
      scene.add(g);
      const box = new T.Box3().setFromObject(g),
        centre = box.getCenter(new T.Vector3());
      const [x, z] = h.doors[0] ? nearestEdge(h.footprint, h.doors[0].at).normal : [0, 1];
      cam.position
        .copy(centre)
        .addScaledVector(new T.Vector3(x - 0.45 * z, 0.35, z + 0.45 * x), 500);
      cam.lookAt(centre);
      cam.updateMatrixWorld();
      const size = box.applyMatrix4(cam.matrixWorldInverse).getSize(new T.Vector3());
      cam.zoom = 1.8 / Math.max(size.y, size.x / 2);
      cam.updateProjectionMatrix();
      renderer.render(scene, cam);
      scene.remove(g);
      g.traverse((o) => {
        if (o instanceof T.Mesh) {
          o.geometry.dispose();
          for (const m of [o.material].flat()) m.dispose();
          if (o instanceof T.InstancedMesh) o.dispose();
        }
      });
    },
    dispose() {
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
