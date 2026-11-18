// Pré-compilação de shaders do pacote E (pedido 59: travadas na destruição).
// Medido com perfil de CPU: as travadas de explosão/fogo/desabamento eram programas de shader novos
// compilados de forma síncrona no 1º quadro em que algo aparecia (getProgramInfoLog: 0,5 a 3 s).
// Aqui criamos UMA vez, no carregamento da cena, um "molde" de cada material que o pacote usa
// (decalques, gotas, pedaços, membros, vidro rachado, efeitos de explosão/fumaça/faíscas do VFX...)
// e compilamos em paralelo (compileAsync) na mesma variante que a cena usa (alvo HDR linear).
// Os moldes nunca são descartados: enquanto existirem, os programas ficam no cache do three e os
// materiais de verdade (mesmos parâmetros) reaproveitam o programa pronto.
import * as THREE from 'three';

const _molds = new THREE.Group();   // moldes vivos (fora da cena)
const _keep = new Set();            // chaves de shader já guardadas
const _vfxDone = new Set();         // efeitos do VFX já moldados
let _rt = null;

const _textures = new Set();         // texturas grandes que só aparecem em jogo (envia à GPU antes)
/** Registra uma textura para ser enviada à GPU no aquecimento (atlas de decalques, rachaduras...). */
export function addTexture(t) { if (t) _textures.add(t); return t; }

/** Registra um objeto-molde (Mesh/InstancedMesh/Points/Sprite) para ser compilado no próximo aquecimento. */
export function addMold(obj) { if (obj) _molds.add(obj); return obj; }

/** Molde de material simples: malha 1×1 com o material (instanciada se `instanced`). */
export function moldMaterial(material, { instanced = false, color = false } = {}) {
  const geo = new THREE.PlaneGeometry(1, 1);
  let m;
  if (instanced) {
    m = new THREE.InstancedMesh(geo, material, 1);
    if (color) m.setColorAt(0, new THREE.Color(1, 1, 1));
  } else m = new THREE.Mesh(geo, material);
  return addMold(m);
}

/**
 * Variantes que dependem do TIPO de objeto e não do material: a sombra (MeshDepthMaterial / MeshDistanceMaterial
 * do three) e o passe de normais do GTAO (MeshNormalMaterial) compilam um programa por objeto instanciado com/sem
 * cor por instância. Sem isso, o 1º estilhaço (InstancedMesh) travava 0,7–3 s compilando a sombra/normal.
 */
export function moldObjectVariants() {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mats = [
    new THREE.MeshDepthMaterial({ side: THREE.BackSide }), new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }), new THREE.MeshDepthMaterial({ side: THREE.FrontSide }),
    new THREE.MeshDistanceMaterial({ side: THREE.BackSide }), new THREE.MeshDistanceMaterial({ side: THREE.DoubleSide }), new THREE.MeshDistanceMaterial({ side: THREE.FrontSide }),
    Object.assign(new THREE.MeshNormalMaterial(), { blending: THREE.NoBlending }),
  ];
  for (const m of mats) {
    for (const color of [true, false]) {
      const im = new THREE.InstancedMesh(geo, m, 1);
      if (color) im.setColorAt(0, new THREE.Color(1, 1, 1));
      _molds.add(im);
    }
    _molds.add(new THREE.Mesh(geo, m));
  }
  // rachaduras da parede danificada (núcleo: MeshBasic + map + transparente, face única)
  const c = document.createElement('canvas'); c.width = c.height = 4;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  _molds.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })));
}

/** Guarda clones dos materiais de um efeito do VFX do núcleo (que descarta o material ao terminar). */
function keepVfx(app, type, opts = {}) {
  const root = app.vfx?.root;
  if (!root) return;
  const before = new Set(root.children);
  let id = 0;
  try { id = app.vfx.spawn(type, { position: [0, -3000, 0], target: [0, -3000, 2], scale: 1, ...opts }); } catch { return; }
  const fresh = root.children.filter(c => !before.has(c));
  for (const top of fresh) top.traverse(o => {
    const mat = o.material;
    if (!mat || Array.isArray(mat)) return;
    const key = `${mat.type}|${mat.vertexShader?.length || 0}|${mat.fragmentShader?.length || 0}|${o.isInstancedMesh}|${o.isPoints}|${o.isSprite}|${mat.transparent}|${mat.blending}|${!!mat.map}`;
    if (_keep.has(key)) return;
    _keep.add(key);
    const c = mat.clone();
    let d;
    if (o.isInstancedMesh) { d = new THREE.InstancedMesh(o.geometry, c, 1); if (o.instanceColor) d.setColorAt(0, new THREE.Color(1, 1, 1)); }
    else if (o.isPoints) d = new THREE.Points(o.geometry, c);
    else if (o.isSprite) d = new THREE.Sprite(c);
    else if (o.isLineSegments) d = new THREE.LineSegments(o.geometry, c);
    else if (o.isLine) d = new THREE.Line(o.geometry, c);
    else if (o.isMesh) d = new THREE.Mesh(o.geometry, c);
    if (d) _molds.add(d);
  });
  if (id) app.vfx.remove(id);
}

/** Efeitos do VFX que destruição, armas e sangue disparam. */
const VFX_USED = ['explosion', 'shockwave', 'smoke', 'dust-impact', 'wood-splinters', 'stone-debris', 'metal-sparks', 'glass-shatter', 'blood', 'blood-burst', 'muzzle', 'tracer', 'bullet-impact', 'pierce', 'slash-arc', 'fire', 'sparkles'];

/** Compila todos os moldes (paralelo, sem travar) na variante do alvo HDR da cena. */
/** K3: pela fila do aquecimento progressivo (engine/progressiveWarm.js) quando ligada; senão, direto (modo antigo). */
export function warmShaders(app) {
  const pw = app.scenes?.progressive;
  if (pw?.enabled) { pw.enqueue('destruicao', () => warmShadersNow(app), true); pw.start(); /* K7: segundo plano (só faz falta no 1º golpe) */ return; }
  warmShadersNow(app);
}

function warmShadersNow(app) {
  const r = app.engine?.renderer;
  if (!r || !app.engine.scene) return;
  for (const t of VFX_USED) if (!_vfxDone.has(t)) { _vfxDone.add(t); keepVfx(app, t); }
  // upload das texturas agora (o atlas de 1024² levava ~30 ms no 1º sangue)
  for (const t of _textures) { try { r.initTexture?.(t); } catch { /* ignora */ } }
  _textures.clear();
  // núcleo novo: warmObject compila em paralelo na variante do alvo HDR
  if (app.scenes?.warmObject) { return app.scenes.warmObject(_molds); }
  _rt ||= new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  const prev = r.getRenderTarget();
  r.setRenderTarget(_rt);
  try {
    const p = r.compileAsync ? r.compileAsync(_molds, app.engine.camera, app.engine.scene) : Promise.resolve(r.compile(_molds, app.engine.camera, app.engine.scene));
    p.catch(() => { });
  } catch (err) { console.warn('[destruição] pré-compilação', err); }
  r.setRenderTarget(prev);
}

/**
 * Instala o aquecimento: depois que a cena carrega e sempre que o nº de luzes pontuais visíveis
 * muda (cada mudança invalida todos os programas — o núcleo recompila os dele; nós os nossos).
 */
export function installWarm(app) {
  let lastSig = '', t = 0, pending = 1.2;
  const sig = () => {
    let p = 0, s = 0, sh = 0;
    for (const l of app.scenes?.lights || []) {
      if (!l.visible) continue;
      let on = true;
      for (let q = l.parent; q; q = q.parent) if (!q.visible) { on = false; break; }
      if (!on) continue;
      if (l.isSpotLight) s++; else if (l.isPointLight) p++;
      if (l.castShadow) sh++;
    }
    const g = app.engine.settings || {};
    // qualidade gráfica muda o nº de luzes/sombras do shader (o núcleo completa até o orçamento): recompila os moldes
    return `${p}|${s}|${sh}|${g.shadows}|${g.maxLights}|${g.maxShadowLights}|${g.ssr}|${g.ssao}|${g.shadowRes}`;
  };
  app.scenes.on?.('loaded', () => { pending = 1.5; });
  app.frameHooks.push(dt => {
    if (!app.store.state) return;
    if (pending > 0) { pending -= dt; if (pending <= 0) { lastSig = sig(); warmShaders(app); } return; }
    if ((t += dt) < 1.5) return;
    t = 0;
    const s = sig();
    if (s !== lastSig) { lastSig = s; pending = 0.6; }
  });
}
