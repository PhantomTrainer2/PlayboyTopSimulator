// "Bola transparente": paredes, telhados, andares de cima e objetos entre a câmera e o seu personagem
// ganham um recorte circular (pontilhado) em volta dele — você se vê através deles sem esconder o
// cenário. Vale em qualquer câmera (3ª pessoa, tática, livre) para o token seguido, o selecionado ou o
// seu. Só os objetos que tapam o token recebem o material com recorte (cópia em cache).
import * as THREE from 'three';

const U = {
  xrayCenter: { value: new THREE.Vector2(-9999, -9999) }, // pixels (gl_FragCoord)
  xrayRadius: { value: 0 },                              // pixels
  xrayDepth: { value: 0 },                               // profundidade de vista do token (só corta o que está na frente)
};

// K7: cache de módulo (a variante de cada material é a mesma para a bolha e para o aquecimento)
const XRAY_CACHE = new WeakMap();

function xrayMaterial(orig, cache) {
  let m = cache.get(orig);
  if (m) return m;
  m = orig.clone();
  m.userData = { ...orig.userData, xray: true, shared: false };
  const prev = orig.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    prev?.call(m, shader, renderer);
    shader.uniforms.xrayCenter = U.xrayCenter;
    shader.uniforms.xrayRadius = U.xrayRadius;
    shader.uniforms.xrayDepth = U.xrayDepth;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vXrayDepth;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvXrayDepth = -mvPosition.z;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec2 xrayCenter; uniform float xrayRadius; uniform float xrayDepth; varying float vXrayDepth;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      if (xrayRadius > 0.0 && vXrayDepth < xrayDepth) {
        float d = distance(gl_FragCoord.xy, xrayCenter) / xrayRadius;
        if (d < 1.0) {
          // pontilhado com borda suave (sem ordenar transparência)
          vec2 g = mod(floor(gl_FragCoord.xy), 4.0);
          float bayer = mod(g.x * 2.0 + g.y * 3.0 + floor(g.x * 0.5) * 5.0, 8.0) / 8.0;
          float keep = smoothstep(0.55, 1.0, d) * 0.9;
          if (bayer >= keep) discard;
        }
      }`);
  };
  m.customProgramCacheKey = () => (orig.customProgramCacheKey?.() || '') + '|xray';
  m.needsUpdate = true;
  cache.set(orig, m);
  return m;
}

/** K7: material com recorte da bolha para um material (o mesmo que a bolha usa; o aquecimento compila antes). */
export function xrayVariant(orig) { return xrayMaterial(orig, XRAY_CACHE); }

export function install(app) {
  const cache = XRAY_CACHE;
  const faded = new Map();   // mesh → { orig, until }
  const rc = new THREE.Raycaster();
  const head = new THREE.Vector3(), camPos = new THREE.Vector3(), dir = new THREE.Vector3(), tmp = new THREE.Vector3();
  const size = new THREE.Vector2();
  const OFFS = [[0, 0], [0.45, 0], [-0.45, 0], [0, 0.55], [0, -0.6]];
  let t = 0;

  const restore = mesh => {
    const f = faded.get(mesh);
    if (!f) return;
    if (mesh.material?.userData?.xray) mesh.material = f.orig;
    faded.delete(mesh);
  };

  const segDist2 = (p, a, b) => { // distância² de p ao segmento a-b
    const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / (abx * abx + aby * aby + abz * abz || 1)));
    const x = a.x + abx * t - p.x, y = a.y + aby * t - p.y, z = a.z + abz * t - p.z;
    return x * x + y * y + z * z;
  };
  const wp = new THREE.Vector3();
  // V7 (4): candidatos a tapar o token (paredes/objetos/portas/janelas/modelos) com a posição no mundo guardada —
  // antes, a cada 80 ms, todas as vistas da cena pediam getWorldPosition (~3 mil numa cidade). Refeito a cada 1 s.
  const KINDS = new Set(['wall', 'prop', 'door', 'window', 'model']);
  let cand = [], candT = -1e9, candN = -1;
  const candidates = () => {
    const now = performance.now(), n = app.scenes.views.size;
    if (now - candT < 1000 && n === candN) return cand;
    candT = now; candN = n; cand = [];
    for (const vw of app.scenes.views.values()) {
      const k = vw.e?.kind;
      if (!KINDS.has(k)) continue;
      vw.root.getWorldPosition(wp);
      const reach = k === 'wall' ? 2 + 0.5 * Math.hypot((vw.e.b?.[0] ?? 0) - (vw.e.a?.[0] ?? 0), (vw.e.b?.[1] ?? 0) - (vw.e.a?.[1] ?? 0)) : (vw.e.roof || k === 'model' ? 40 : 8);
      cand.push({ vw, x: wp.x, y: wp.y, z: wp.z, r2: reach * reach });
    }
    return cand;
  };

  app.frameHooks.push(dt => {
    const cams = app.cameras;
    // 3ª pessoa: o token seguido; nas outras câmeras: o meu token selecionado/principal (app.levels.focusToken)
    const v = cams.mode === 'follow' ? cams.followTarget : (app.settings?.xray === false ? null : app.levels?.focusToken?.() || null);
    const cam = app.engine.camera;
    if (!v || !v.root.visible || v.e?.kind !== 'token') {
      U.xrayRadius.value = 0;
      if (faded.size) for (const m of [...faded.keys()]) restore(m);
      return;
    }
    // centro e raio do recorte na tela
    head.copy(v.displayPos); head.y += (v.e.size?.[1] ?? 1.6) * 0.55;
    cam.getWorldPosition(camPos);
    const dist = camPos.distanceTo(head);
    app.engine.renderer.getDrawingBufferSize(size);
    tmp.copy(head).project(cam);
    U.xrayCenter.value.set((tmp.x * 0.5 + 0.5) * size.x, (tmp.y * 0.5 + 0.5) * size.y);
    const fovR = THREE.MathUtils.degToRad(cam.fov) / 2;
    U.xrayRadius.value = (1.15 / (Math.tan(fovR) * Math.max(0.5, dist))) * size.y * 0.5;
    U.xrayDepth.value = Math.max(0.1, dist - 0.6);
    // quem tapa o personagem (5 raios: centro e bordas da "bola")
    t += dt;
    if (t < 0.08) return;
    t = 0;
    const now = performance.now();
    const objs = [];
    for (const c of candidates()) {
      const vw = c.vw;
      if (!vw.root.visible || vw._shadowOnly) continue;
      // só o que está perto da linha câmera→token (mapas grandes: centenas de objetos)
      if (segDist2(c, camPos, head) > c.r2) continue;
      objs.push(vw.root);
    }
    // janelas fechadas iguais são instâncias de uma malha só (batcher)
    if (app.scenes.batcher) for (const m of app.scenes.batcher.meshes()) if (m.visible) objs.push(m);
    const right = tmp.set(0, 1, 0).cross(dir.subVectors(head, camPos).normalize()).normalize().clone();
    for (const [ox, oy] of OFFS) {
      const target = head.clone().addScaledVector(right, ox); target.y += oy;
      dir.subVectors(target, camPos);
      const len = dir.length();
      rc.set(camPos, dir.normalize());
      rc.far = len - 0.35;
      for (const h of rc.intersectObjects(objs, true)) {
        const mesh = h.object;
        if (!mesh.isMesh || mesh.userData.helper || Array.isArray(mesh.material) || !mesh.material || mesh.material.transparent && mesh.material.opacity < 0.6) continue;
        const f = faded.get(mesh);
        if (f) { f.until = now + 400; continue; }
        // a variante com recorte só entra depois de compilada (aquecida em paralelo): senão o 1º quadro com ela compila na hora (programa RENDER)
        if (app.scenes.variantReady && !app.scenes.variantReady(mesh, xrayMaterial(mesh.material, cache))) continue;
        // V7 (P3): parede em lote estático não pode ficar opaca atrás do token: sai do lote e volta a ser malha própria
        if (mesh.userData.lotHidden) { app.scenes._lots?.unlotMesh(mesh); app.scenes._inst?.unlot(mesh); } // V7 (P5): também sai do grupo de instâncias
        const orig = mesh.material;
        mesh.material = xrayMaterial(orig, cache);
        faded.set(mesh, { orig, until: now + 400 });
      }
    }
    for (const [mesh, f] of faded) {
      // malha trocada/removida (parede reconstruída) ou já não tapa → volta ao normal
      if (!mesh.parent || f.until < now) restore(mesh);
    }
  });
}
