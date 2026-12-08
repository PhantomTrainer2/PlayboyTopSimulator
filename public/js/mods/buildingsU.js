// V8 (U-B, 6.1) — 3 camadas dos prédios modernos: (1) sujeira junto ao chão nas paredes externas (engine/buildingDirt.js),
// (2) interiores falsos atrás das janelas altas (engine/fakeInterior.js) e (3) emissivos dos letreiros/neons/telas (nos próprios
// objetos). Além do equipamento do teto (build/rooftops.js + build/rooftopKit.js).
// Este mod: registra as primitivas 'pack:bld-rooftop' e 'pack:bld-fakeint', mantém a malha ÚNICA de sujeira (refeita 0,8 s depois de
// paredes/portas/janelas mudarem — mapas antigos também ganham a faixa ao abrir), liga o brilho noturno das janelas (um uniform,
// lido a cada 500 ms de app.environment.daylight) e pré-aquece os materiais novos no ócio (0 programas novos ao gerar/entrar).
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';
import { buildDirtGeometry, dirtMaterial } from '../engine/buildingDirt.js';
import { registerFakeInterior, fakeInteriorMaterial, fakeInteriorGeometry, setFakeInteriorNight } from '../engine/fakeInterior.js';
import { rooftopObject } from '../build/rooftopKit.js';
import { logLimited } from '../core/util.js';
import { UB_DEFS } from '../places/assetsUB.js';

registerPrimitive('pack:bld-rooftop', { label: 'Equipamentos do teto', category: 'Prédios', icon: '📡', collider: 'none', hidden: true, build: p => rooftopObject(p) });
registerFakeInterior();
// objetos novos dos prédios/estabelecimentos (places/assetsUB.js): mesmo registro de 'pack:<id>' de registerPlaces, sem refazer os demais
for (const [id, d] of Object.entries(UB_DEFS)) {
  const build = d.build;
  registerPrimitive('pack:' + id, { ...d, build(params, ctx) { const res = build({ ...(d.defaults || {}), ...(params || {}) }, ctx || {}); const obj = res?.isObject3D ? res : res?.object; if (obj) obj.traverse(o => { if (o.isMesh) o.userData.packId = id; }); return res; } });
}

export function install(app) {
  const st = app.store;
  const S = app.buildingsU = { dirt: null, dirtWalls: 0, ms: 0, rebuild: () => schedule(true), night: 0 };
  let timer = 0, group = null;

  function destroy() {
    if (S.dirt) { S.dirt.removeFromParent(); S.dirt.geometry.dispose(); S.dirt = null; }
    S.dirtWalls = 0;
  }
  function build() {
    timer = 0;
    const t0 = performance.now();
    const ents = Object.values(st.scene?.entities || {});
    const g = buildDirtGeometry(ents);
    destroy();
    if (!g) return;
    const mesh = new THREE.Mesh(g, dirtMaterial());
    mesh.name = 'sujeira-paredes';
    mesh.castShadow = false; mesh.receiveShadow = false;
    mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    mesh.renderOrder = 1;
    mesh.raycast = () => { };
    mesh.userData.noAO = true; mesh.userData.noPick = true;
    if (!group) { group = new THREE.Group(); group.name = 'sujeira-paredes-grupo'; app.engine.scene.add(group); }
    group.add(mesh);
    S.dirt = mesh; S.dirtWalls = g.attributes.position.count / 36; S.ms = +(performance.now() - t0).toFixed(1);
  }
  function schedule(now = false) {
    clearTimeout(timer);
    timer = setTimeout(() => { try { build(); } catch (err) { logLimited('warn', '[sujeira-paredes]', err); } }, now ? 30 : 800);
  }
  const touches = e => e && ((e.kind === 'wall' && e.name === 'Parede externa') || ((e.kind === 'door' || e.kind === 'window') && e.groupId));
  app.scenes.on?.('loaded', () => schedule());
  app.scenes.on?.('entity.added', e => { if (touches(e)) schedule(); });
  app.scenes.on?.('entity.changed', (e, ch) => { if (touches(e) && (!ch || 'a' in ch || 'b' in ch || 'thickness' in ch || 'bottom' in ch || 'state' in ch)) schedule(); });
  app.scenes.on?.('entity.removed', (id, kind) => { if (kind === 'wall' || kind === 'door' || kind === 'window') schedule(); });

  // brilho noturno das janelas: 1 uniform, a cada 500 ms, só escrito quando muda
  const night = () => {
    const d = app.environment?.daylight;
    if (typeof d !== 'number') return;
    const k = Math.min(1, Math.max(0, (0.7 - d) / 0.65)); // d ≥ 0,7 = dia pleno; ≤ 0,05 = noite
    S.night = k; setFakeInteriorNight(k * k * (3 - 2 * k));
  };
  const nt = setInterval(night, 500); nt?.unref?.();
  night();

  // pré-aquecimento dos materiais novos (compila no ócio, não no 1º prédio gerado)
  setTimeout(async () => {
    try {
      const w = new THREE.Group();
      const card = new THREE.Mesh(fakeInteriorGeometry([[0, 1, 0, 0, 1, 1, 1, 0, 1, 3, 3, -0.7, 2.7, 0]]), fakeInteriorMaterial());
      const dg = new THREE.BufferGeometry();
      dg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0]), 3));
      dg.setAttribute('color', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 0.5, 0, 0, 0, 0.5, 0, 0, 0, 0]), 4));
      w.add(card, new THREE.Mesh(dg, dirtMaterial()));
      await app.scenes.warmObject?.(w);
      card.geometry.dispose(); dg.dispose();
    } catch (err) { logLimited('warn', '[prédios] aquecimento', err); }
  }, 2500);
}
