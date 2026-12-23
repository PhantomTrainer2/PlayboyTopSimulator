// V8 (2.4d) — Louça quebrada que vaza: cacos 3D persistentes, toco de cano e conserto.
// * Quebrou (vaso, pia, banheira, vasos de enfeite: entidade com `wreck.s === 'broken'`) → o modelo some (destruction/fire.js),
//   mas aqui ficam CACOS no chão (uma malha só, formas derivadas da id da entidade, material do próprio objeto) e, no vaso/pia,
//   um TOCO DE CANO (cilindro de metal + flange) saindo do chão/parede; o jato (bathroom/render.js) nasce na PONTA dele.
//   Tudo é reconstruído do estado (id + wreck.t), então vale para quem entra depois e sobrevive ao recarregar; nunca some até consertar.
// * Menu: o mestre tem a ação direta "🔧 Consertar (mestre)" (rota leak.fix); o jogador precisa de uma ferramenta (data.tool =
//   'repair', na mochila ou na mão), estar a ≤ 2 m e passar num teste de perícia (rota leak.repair, conferida no servidor).
// Nenhum material/forma de shader novo: MeshStandardMaterial comum (mesma variante dos demais objetos), geometria mesclada.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { isToilet, isSink, isTub, isCeramic, pipeOf } from '../bathroom/model.js';
import { isHydrant } from '../firewater/model.js';

const TOOL_RX = /caixa de ferramentas|chave inglesa|kit de ferramentas|toolbox|wrench/i;
export const isTool = it => !!it && (it.data?.tool === 'repair' || TOOL_RX.test(it.name || ''));

// ---------------------------------------------------------------- geometria dos cacos e do cano (por id)
function rngOf(seed) {
  let h = 2166136261;
  for (const ch of String(seed)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  let a = h >>> 0 || 1;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** Tamanho típico (raio no chão, em unidades do modelo) por tipo de louça. */
function footprint(e) {
  if (isTub(e)) return { R: 0.8, cx: 0, cz: 0, s: 2.3, n: 16 };
  if (isToilet(e)) return { R: 0.3, cx: 0, cz: -0.05, s: 1, n: 12 };
  if (isSink(e)) return { R: 0.3, cx: 0, cz: 0, s: 1, n: 10 };
  return { R: 0.28, cx: 0, cz: 0, s: 0.9, n: 9 };
}
const _tmp = new THREE.Object3D();
/** Cacos: cunhas achatadas (tetraedros esticados) espalhadas em disco, apoiadas no chão. Uma geometria só (não indexada). */
export function shardGeometry(e) {
  const r = rngOf(e.id + '|' + (e.wreck?.t || 0));
  const F = footprint(e);
  const base = new THREE.TetrahedronGeometry(1, 0);
  const parts = [];
  for (let i = 0; i < F.n; i++) {
    const big = i < 3;                         // uns poucos pedaços maiores (restos da base/bacia)
    const k = F.s * (big ? 1.7 : 1);
    const sx = (0.05 + r() * 0.06) * k, sy = (0.012 + r() * 0.022) * k, sz = (0.04 + r() * 0.05) * k;
    const a = r() * 6.2832, d = Math.sqrt(r()) * F.R;
    _tmp.position.set(F.cx + Math.cos(a) * d, sy * 0.55, F.cz + Math.sin(a) * d);
    _tmp.rotation.set((r() - 0.5) * 0.5, r() * 6.2832, (r() - 0.5) * 0.5);
    _tmp.scale.set(sx, sy, sz);
    _tmp.updateMatrix();
    const g = base.clone();
    g.applyMatrix4(_tmp.matrix);
    g.computeBoundingBox(); if (g.boundingBox.min.y < 0.002) g.translate(0, 0.002 - g.boundingBox.min.y, 0); // V8: o inclinar não afunda o caco no piso
    parts.push(g);
  }
  base.dispose();
  const geo = mergeGeometries(parts, false);
  parts.forEach(g => g.dispose());
  geo.computeVertexNormals();
  return geo;
}
/** Toco de cano: cilindro + colar na ponta + flange na base, orientados pela direção do cano (local ao objeto). */
export function pipeGeometry(e) {
  const c = pipeOf(e).local;
  const dir = new THREE.Vector3(...c.dir).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  const base = new THREE.Vector3(...c.base);
  const at = (g, t) => { g.applyQuaternion(q); g.translate(base.x + dir.x * t, base.y + dir.y * t, base.z + dir.z * t); return g; };
  const tube = at(new THREE.CylinderGeometry(c.r, c.r, c.len, 10, 1), c.len / 2);
  const lip = at(new THREE.CylinderGeometry(c.r * 1.3, c.r * 1.3, 0.03, 10, 1), c.len - 0.015);
  const flange = at(new THREE.CylinderGeometry(c.flange, c.flange, 0.016, 16, 1), 0.008);
  const geo = mergeGeometries([tube, lip, flange], false);
  [tube, lip, flange].forEach(g => g.dispose());
  return geo;
}

// materiais compartilhados (cache por cor)
const matCache = new Map();
function shardMat(hex) {
  let m = matCache.get(hex);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: new THREE.Color(hex), roughness: 0.32, metalness: 0.02 });
    m.userData.shared = true;
    matCache.set(hex, m);
  }
  return m;
}
let pipeMat = null;
const metalMat = () => (pipeMat ||= Object.assign(new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.38, metalness: 0.7 }), { userData: { shared: true } }));

/** Cor do próprio objeto (primeira malha opaca com cor): os cacos saem da mesma louça. */
function colorOf(view) {
  let hex = '#e9e5dc';
  view.content?.traverse(o => {
    if (o.isMesh && hex === '#e9e5dc' && o.material && !Array.isArray(o.material) && o.material.color && !o.material.transparent && !o.material.vertexColors) hex = '#' + o.material.color.getHexString();
  });
  return hex;
}

export function install(app) {
  const st = app.store;
  const toastErr = err => app.toast(err?.message || String(err), 'error');
  const recs = new Map();         // entityId → { key, view, group }
  const wrecked = new Set();      // ids com louça quebrada na cena vista

  const hasWreck = e => !!e && e.kind === 'prop' && e.wreck?.s === 'broken' && isCeramic(e);
  const hasPipe = e => isToilet(e) || isSink(e);

  function drop(id) {
    const r = recs.get(id);
    if (!r) return;
    r.group.removeFromParent();
    r.group.traverse(o => { if (o.isMesh) o.geometry?.dispose(); }); // geometria própria; materiais compartilhados
    if (r.view && Object.prototype.hasOwnProperty.call(r.view, 'pickables')) delete r.view.pickables;
    recs.delete(id);
  }
  function build(e, view) {
    const g = new THREE.Group();
    g.name = 'v8-wreck';
    g.userData.entityId = e.id;
    const sh = new THREE.Mesh(shardGeometry(e), shardMat(colorOf(view)));
    sh.castShadow = false; sh.receiveShadow = true;
    sh.userData.entityId = e.id;
    g.add(sh);
    if (hasPipe(e)) {
      const pm = new THREE.Mesh(pipeGeometry(e), metalMat());
      pm.castShadow = true; pm.receiveShadow = true;
      pm.userData.entityId = e.id;
      g.add(pm);
    }
    view.root.add(g);
    // os cacos e o cano são clicáveis (o modelo escondido não é): o menu do mestre/jogador precisa achá-los
    const content = () => view.content;
    Object.defineProperty(view, 'pickables', { configurable: true, get: () => [content(), g].filter(Boolean) });
    // objeto novo na cena: compila o material no ócio (mesma variante dos outros objetos: sem programa novo)
    try { app.scenes.warmObject?.(g); } catch { /* ignora */ }
    return g;
  }
  function sync(id) {
    const e = st.entity(id);
    if (!hasWreck(e)) { drop(id); wrecked.delete(id); return; }
    const view = app.scenes.view(id);
    if (!view?.root || !view.content) return;      // a malha ainda carrega: tenta de novo
    const key = `${e.id}|${e.wreck.t || 0}`;
    const r = recs.get(id);
    if (r && r.key === key && r.view === view && r.group.parent === view.root) return;
    drop(id);
    recs.set(id, { key, view, group: build(e, view) });
  }
  const consider = (sid, e) => { if (sid !== st.viewSceneId || !e) return; if (hasWreck(e)) wrecked.add(e.id); else if (wrecked.has(e.id) || recs.has(e.id)) { drop(e.id); wrecked.delete(e.id); } };
  const rescan = () => {
    for (const id of [...recs.keys()]) drop(id);
    wrecked.clear();
    for (const e of Object.values(st.scene?.entities || {})) if (hasWreck(e)) wrecked.add(e.id);
  };
  st.on('load', rescan);
  st.on('view.scene', rescan);
  st.on('entity.created', consider);
  st.on('entity.updated', consider);
  st.on('entity.deleted', (sid, ids) => { for (const id of ids || []) { drop(id); wrecked.delete(id); } });
  let acc = 0;
  app.frameHooks.push(dt => {
    acc += dt;
    if (acc < 0.5 || !wrecked.size) return;
    acc = 0;
    for (const id of wrecked) { try { sync(id); } catch (err) { console.warn('[leaks]', err); } }
  });

  // ---------------------------------------------------------------- consertar
  const hasTool = tok => {
    if (!tok) return false;
    if (isTool(tok.held?.item ?? tok.held)) return true;
    return (app.inventory?.get?.(tok.id)?.items || []).some(isTool);
  };
  const broken = e => {
    if (!e || e.kind !== 'prop') return false;
    const now = app.socket?.serverNow?.() ?? Date.now();
    if (isToilet(e) || isSink(e) || isCeramic(e)) return !!e.wreck || (isToilet(e) && Number(e.bath?.leak) > now);
    if (isHydrant(e)) return !!e.wreck || !!e.hydrant?.shut || !!e.hydrant?.open || !!e.hydrant?.pipe; // V9 (3.2d): cano quebrado tem conserto
    return false;
  };
  const myNearToken = e => {
    let best = null, bd = 2.3;
    for (const t of Object.values(st.scene?.entities || {})) {
      if (t.kind !== 'token' || !app.interaction.canControl(t) || app.scenes.isDead(t)) continue;
      const d = Math.hypot(t.position[0] - e.position[0], t.position[2] - e.position[2]);
      if (d <= bd) { bd = d; best = t; }
    }
    return best;
  };
  /** Jogador (ou mestre com token): ferramenta + teste de perícia 'repair' (CD 12) → o servidor confere a rolagem. */
  async function repair(e, tok) {
    if (!tok) return app.toast('Chegue perto (até 2 m) com o seu token.', 'info');
    if (!hasTool(tok)) return app.toast('🧰 Você precisa de uma ferramenta (caixa de ferramentas ou chave inglesa).', 'error');
    const r = await app.rules.check(tok.id, 'repair', { action: 'repair', dc: 12, force: true, label: `Consertar ${e.name || 'o objeto'}` });
    if (r.cancelled) return;
    if (!r.ok) return app.toast('🔧 O conserto não deu certo — tente de novo.', 'info');
    try {
      await app.socket.request('leak.repair', { sceneId: st.viewSceneId, id: e.id, tokenId: tok.id, rollId: r.rollId, skipped: !!r.skipped });
    } catch (err) { toastErr(err); }
  }
  const fixAsGM = e => app.socket.request('leak.fix', { sceneId: st.viewSceneId, id: e.id }).catch(toastErr);

  const menu = ({ entity: e }) => {
    if (!st.state || st.isSpectator || !broken(e)) return null;
    if (st.isGM) {
      const out = [{ icon: '🔧', label: 'Consertar (mestre)', group: 'Mestre', action: () => fixAsGM(e) }];
      if (isSink(e) && e.wreck) out.push({ icon: e.bath?.shut ? '🚰' : '🚱', label: e.bath?.shut ? 'Abrir o registro da pia' : 'Fechar o registro (para o jato)', group: 'Mestre', action: () => app.socket.request('bath.toilet', { sceneId: st.viewSceneId, id: e.id, shut: !e.bath?.shut }).catch(toastErr) });
      return out;
    }
    const tok = myNearToken(e);
    if (!tok) return [{ icon: '🔧', label: 'Consertar (chegue perto com uma ferramenta)', group: 'Ações', disabled: true, action: () => { } }];
    return [{ icon: '🔧', label: hasTool(tok) ? 'Consertar (ferramenta + teste)' : 'Consertar (precisa de ferramenta)', group: 'Ações', disabled: !hasTool(tok), action: () => repair(e, tok) }];
  };
  menu.menuGroup = 'Ações';
  app.contextMenuProviders.push(menu);

  app.registerFx('leak.fix', fx => {
    const p = fx.p;
    if (!p) return;
    app.vfx?.spawn('sparkles', { position: [p[0], p[1] + 0.4, p[2]], color: '#bfe8ff', scale: 0.8, duration: 0.8 });
    app.audio?.playOneShot('metal-hit', { position: [p[0], p[1] + 0.4, p[2]], volume: 0.4, rate: 1.3 });
  });

  app.leaks = { isTool, broken, hasTool, repair, fixAsGM, recs, wrecked, sync };
}
