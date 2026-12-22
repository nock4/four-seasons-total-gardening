import type * as T from 'three';
import breeze from '../../../../regions/us-mi-se/render/breeze.json';

// Detail batches only: wind uses the planted origin, never the repacked instance index.
export function blades(
  material: T.Material,
  strength: { value: number },
  sun: T.Vector3,
  time: { value: number },
  height: number,
  wind: boolean,
) {
  const flex = material.name === 'grass' ? breeze.grass.flex : breeze.forb.flex;
  material.customProgramCacheKey = () => `leaf:${wind}`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      warmth: strength,
      bearing: { value: sun },
      seconds: time,
      plantHeight: { value: height },
      flex: { value: flex },
    });
    shader.vertexShader =
      `attribute float thin; varying float back;
 uniform vec3 bearing; uniform float seconds, plantHeight, flex;\n` +
      shader.vertexShader
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
 #ifdef USE_INSTANCING
 ${
   wind
     ? `vec2 base=instanceMatrix[3].xz;
 float phase=dot(base,vec2(13.27,45.81));
 float gust=.55+.45*sin(dot(base,vec2(-.82,-.34))+seconds*1.64);
 float tip=clamp(position.y/plantHeight,0.,1.);
 float offset=flex*plantHeight*tip*tip*gust*sin(seconds*2.53+phase);
 transformed += vec3(instanceMatrix[0].x,0.,instanceMatrix[2].x)*offset;`
     : ''
 }
 #endif`,
        )
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
 vec3 daylight=mat3(viewMatrix)*bearing;
 back=thin*abs(dot(normalize(transformedNormal),daylight))*smoothstep(.18,.95,dot(normalize(mvPosition.xyz),daylight));`,
        );
    shader.fragmentShader =
      'varying float back; uniform float warmth;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `outgoingLight+=diffuseColor.rgb*vec3(1.02,.77,.29)*back*warmth;
 #include <opaque_fragment>`,
      );
  };
}
