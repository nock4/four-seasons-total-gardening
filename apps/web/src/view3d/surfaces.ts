import * as T from 'three';
import { nearestEdge } from '@fstg/engine';
import type { Project } from '@fstg/schemas';
import wood from './wood_table_001.jpg?inline';
import gravel from './gravelly_sand.jpg?inline';
import paving from './concrete_floor_02.jpg?inline';

// Signed distance from the outermost lot point along the street-facing normal.
// Never invent a second road beside a surveyed street or guess a backyard's front.
export function frontage(site: Project['site']) {
  if (site.hardscape.some((h) => h.kind === 'street')) return null;
  const { house, roadEdge, lot } = site;
  const front = house?.doors.find((d) => /front|entry/i.test(d.id));
  const a = roadEdge?.[0],
    b = roadEdge?.at(-1);
  const normal =
    a && b
      ? nearestEdge(lot, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]).normal
      : house && front
        ? nearestEdge(house.footprint, front.at).normal
        : null;
  if (!normal) return null;
  const [x, z] = normal;
  return new T.Vector3(x, z, -Math.max(...lot.map(([u, v]) => u * x + v * z)));
}

// Draw the public surfaces on the existing fading apron, not in the pickable plan.
export function surroundings(material: T.MeshStandardMaterial, edge: T.Vector3) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.frontage = { value: edge };
    shader.vertexShader =
      'varying vec2 planPos;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      planPos=(modelMatrix*vec4(position,1.)).xz;`,
      );
    shader.fragmentShader =
      'varying vec2 planPos; uniform vec3 frontage;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
      float d=dot(frontage,vec3(planPos,1.));
      float aa=max(.01,.5*fwidth(d));
      float walk=smoothstep(-aa,aa,d)-smoothstep(1.5-aa,1.5+aa,d);
      float road=smoothstep(2.9-aa,2.9+aa,d)-smoothstep(10.1-aa,10.1+aa,d);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.56,.55,.52),walk);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.096,.105,.115),road);
      diffuseColor.rgb*=1.+.035*sin(.76*planPos.x+sin(planPos.y))+.04*sin(.53*planPos.y-.3*planPos.x);`,
      );
  };
}

// Owned by one viewer. Inline, linear data only. Never request a map when saving.
export function surfaces(onLoad?: () => void) {
  const sample = (url: string, repeat: number) => {
    const texture = new T.TextureLoader().load(url, onLoad);
    texture.wrapS = texture.wrapT = T.RepeatWrapping;
    texture.repeat.setScalar(repeat);
    return texture;
  };
  const maps = { wood: sample(wood, 1), gravel: sample(gravel, 0.4), paving: sample(paving, 0.5) };
  return {
    apply(m: T.Material) {
      if (m instanceof T.MeshStandardMaterial && Object.hasOwn(maps, m.name))
        m.roughnessMap = maps[m.name as keyof typeof maps];
    },
    dispose() {
      for (const m of Object.values(maps)) m.dispose();
    },
  };
}
