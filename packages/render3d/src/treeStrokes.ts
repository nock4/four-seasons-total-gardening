import * as T from 'three';

// Bare deciduous crowns lose entire branches below one raster sample. Keep
// the existing tubes and give each ring a minimum radius in framebuffer pixels.
// Only the visible pass expands; shadows, picks and specimen bounds stay physical.
export class TreeStrokes {
  private readonly centers: number[] = [];

  // Two triangles of a limb side, in generator order. Skip intervening
  // decoration (flowers, bark) by leaving its minimum radius at zero.
  side(positionLength: number, p: T.Vector3, q: T.Vector3, pixels: number) {
    this.centers.length = (positionLength / 3 - 6) * 4;
    for (const point of [p, p, q, q, p, q]) this.centers.push(point.x, point.y, point.z, pixels);
  }

  // Expand each petal fan about its attachment, not the branch axis.
  bloom(start: number, end: number, bud: T.Vector3) {
    this.centers.length = (start / 3) * 4;
    for (let i = start; i < end; i += 3) this.centers.push(bud.x, bud.y, bud.z, 1.18);
  }

  apply(geometry: T.BufferGeometry, material: T.MeshLambertMaterial, fit: T.Matrix4) {
    const data = new Float32Array(geometry.getAttribute('position').count * 4);
    const center = new T.Vector3();
    for (let i = 0; i < this.centers.length; i += 4) {
      const pixels = this.centers[i + 3];
      if (!pixels) continue;
      center.fromArray(this.centers, i).applyMatrix4(fit).toArray(data, i);
      data[i + 3] = pixels;
    }
    geometry.setAttribute('branchCenter', new T.BufferAttribute(data, 4));
    const viewport = new T.Vector4();
    material.onBeforeRender = (renderer) => {
      renderer.getCurrentViewport(viewport);
    };
    material.onBeforeCompile = (shader) => {
      shader.uniforms.treeViewport = { value: viewport };
      shader.uniforms.treeHeight = { value: geometry.boundingBox!.getSize(new T.Vector3()).y };
      shader.vertexShader = `attribute vec4 branchCenter;
uniform vec4 treeViewport;
uniform float treeHeight;
${shader.vertexShader}`.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        if (branchCenter.w > 0.0) {
          vec3 radius = mat3(modelViewMatrix) * (position - branchCenter.xyz);
          float px = 0.5 * treeViewport.w * projectionMatrix[1][1] / max(gl_Position.w, 0.001);
          // Let fine forks recede before they fill a sapling's whole silhouette.
          float weight = mix(0.32, 1.0, smoothstep(6.0, 62.0, px * treeHeight));
          float extra = max(0.0, weight * branchCenter.w / px - length(radius));
          mvPosition.xyz += radius * (extra / max(length(radius), 0.000001));
          gl_Position = projectionMatrix * mvPosition;
        }`,
      );
    };
    material.customProgramCacheKey = () => 'bare-tree-strokes';
  }
}
