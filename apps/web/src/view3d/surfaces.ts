import * as T from 'three';
import wood from './wood_table_001.jpg?inline';
import gravel from './gravelly_sand.jpg?inline';
import paving from './concrete_floor_02.jpg?inline';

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
