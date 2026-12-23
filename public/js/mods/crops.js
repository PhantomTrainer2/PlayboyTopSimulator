// V9 (4.3, P3): plantações — dá às culturas (build/crops/field.js) a altura do chão e a câmera, roda o laço de detalhe
// (no máximo 1 campo redistribuído por quadro) e pré-compila os programas do material das culturas, para o 1º campo criado no
// meio da partida não travar. Aquece também o material do espantalho/corvos.
import * as THREE from 'three';
import { setCropHeightSource, setCropCameraSource, updateCropFields } from '../build/crops/field.js';
import { cropMat } from '../build/crops/atlas.js';
import { crowGeometry, crowMaterial } from '../build/crow.js';
import { plantGeometry } from '../build/crops/plants.js';
import { logLimited } from '../core/util.js';

export function install(app) {
  setCropHeightSource((x, z) => { const v = app.scenes?.viewsOf?.('terrain')?.[0]; const y = v?.surfaceHeightAt ? v.surfaceHeightAt(x, z) : null; return Number.isFinite(y) ? y : null; });
  const cam = new THREE.Vector3();
  const camera = () => app.engine.camera.getWorldPosition(cam);
  setCropCameraSource(camera);
  app.engine.onUpdate(() => { try { updateCropFields(camera()); } catch (err) { logLimited('warn', '[plantações]', err); } }, 12);

  // uma malha comum (solo, arrozal, meda) e uma instanciada com cor por instância (plantas), ambas projetando sombra
  let warm = null;
  const warmGroup = () => {
    if (warm) return warm;
    warm = new THREE.Group();
    const g = plantGeometry('carrot', 2);
    const one = new THREE.Mesh(g, cropMat());
    const many = new THREE.InstancedMesh(g, cropMat(), 1);
    many.setMatrixAt(0, new THREE.Matrix4()); many.setColorAt(0, new THREE.Color(1, 1, 1));
    for (const m of [one, many]) { m.castShadow = true; m.receiveShadow = true; warm.add(m); }
    // espantalho e corvos (material único de build/crow.js)
    const crow = new THREE.Mesh(crowGeometry(), crowMaterial());
    crow.castShadow = true; crow.receiveShadow = true; warm.add(crow);
    return warm;
  };
  app.scenes.addWarmer?.('culturas', () => app.scenes.warmObject(warmGroup()));
}
