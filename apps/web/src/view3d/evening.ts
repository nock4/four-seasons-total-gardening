import * as THREE from 'three';
export function backlight(
  material: THREE.Material,
  strength: { value: number },
  eveningSun: THREE.Vector3,
) {
  const grass = material.name === 'basal-grass';
  const spray = material.name === 'seed-spray';
  material.customProgramCacheKey = () => `evening:${material.name}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.transmissionGain = strength;
    shader.uniforms.sunBearing = { value: eveningSun };
    shader.vertexShader =
      'varying float throughLight; varying float nearBlade; uniform vec3 sunBearing;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
      vec3 sunView = mat3(viewMatrix) * normalize(sunBearing);
      nearBlade = 1. - smoothstep(3., 7., length(mvPosition.xyz));
      throughLight = smoothstep(.22, .97, dot(normalize(mvPosition.xyz),sunView));`,
      );
    shader.fragmentShader =
      'varying float throughLight; varying float nearBlade; uniform float transmissionGain;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      float topLight = smoothstep(.51,.69,vMapUv.y) * throughLight * transmissionGain;
      outgoingLight += diffuseColor.rgb * vec3(1.,.98,.93) * topLight * ${spray ? '6.4' : grass ? '.43' : '.91'};
      ${spray ? 'diffuseColor.a = mix(diffuseColor.a, sqrt(diffuseColor.a), topLight * .55);' : ''}
      #include <opaque_fragment>`,
      );
    if (grass)
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
      // Crossfade the same instanced cards from dense crowns to fine blades.
      vec2 crownUv = vMapUv;
      diffuseColor *= mix(texture2D(map,crownUv),texture2D(map,crownUv+vec2(.5,0.)),nearBlade);
    `,
      );
  };
}
