// V5 (pacote T1, pedido 57) — nível de detalhe das cidades/vilas grandes, por camada da câmera (Object3D.layers):
//  - INTERIOR de cada construção com o telhado no lugar (móveis, pisos, escadas, paredes e portas internas, NPCs lá
//    dentro, ícones das luzes): só é desenhado com a câmera perto (vê pelas janelas) ou dentro dela. Longe, telhado e
//    paredes externas tapam tudo — sai do desenho e do mapa de sombras; os NPCs escondidos também param de animar
//    (view._lodSleep, o laço da cena pula o tick deles).
//  - objetos PEQUENOS de rua/praça (banco, vaso, lixeira, flores, postes…) longe da câmera (> 110 m) somem.
// Nenhum material, shader, luz ou `visible` de outro sistema é tocado (luzes de verdade nunca mudam de camada — a
// contagem de luzes do shader fica estável); o raycaster da cena ignora a camada (escondido não é clicável).
// Mostra tudo: telhado oculto (mestre ou andares), token seguido/selecionado/de jogador dentro, câmera perto/dentro.
// Verifica 3×/s, sem alocar por quadro. app.cityLod = { stats, set({ on, near, far }), refresh() }.
import { PACK_FOOTPRINTS as PACK } from '../engine/generators.js';

const HIDE_LAYER = 30;
const HIDE = 1 << HIDE_LAYER;
const SMALL_SKIP = /^(tree|floor|fence|roof|stairs|water:|veh:|mount:|terrain)/;
// estes saem do grafo da cena (nem percorridos por matriz/sombra/AO); luzes, partículas e tokens só mudam de camada
// (luz fora da cena mudaria a contagem de luzes do shader; a câmera que segue um token confere root.parent)
const DETACH = new Set(['prop', 'wall', 'door', 'note']);

export function install(app) {
  const st = app.store, sm = app.scenes;
  const S = { on: app.settings?.cityLod !== false, near: 26, far: 110, t: 0, dirty: true, groups: new Map(), small: [], stats: { groups: 0, hiddenGroups: 0, hiddenViews: 0, small: 0, hiddenSmall: 0 } };
  const mark = () => { S.dirty = true; S.changedAt = performance.now(); };
  for (const ev of ['entity.created', 'entity.deleted', 'view.scene', 'load']) st.on(ev, mark);
  st.on('entity.updated', (sid, e, ch) => { if (ch && ('groupId' in ch || 'footprint' in ch || 'primitive' in ch || ('position' in ch && e?.kind !== 'token'))) mark(); });
  st.on('view.scene', () => { S.groups.clear(); S.small.length = 0; }); // as vistas antigas já foram descartadas

  /** Índice: grupo → { retângulo das paredes externas, ids de dentro }; e a lista de objetos pequenos de fora. */
  function rebuild() {
    S.dirty = false;
    // refaz o índice mantendo escondido o que continua escondido (sem tirar/pôr milhares de objetos na cena à toa)
    const oldG = S.groups, oldS = S.small;
    S.groups = new Map(); S.small = [];
    const ents = Object.values(st.scene?.entities || {});
    for (const e of ents) {
      if (!e.groupId || !e.roof || !e.footprint) continue;
      const f = e.footprint;
      S.groups.set(e.groupId, { id: e.groupId, roofId: e.id, x0: f.minX, x1: f.maxX, z0: f.minZ, z1: f.maxZ, y0: f.bottom ?? 0, y1: f.top ?? 3, wx0: Infinity, wx1: -Infinity, wz0: Infinity, wz1: -Infinity, ids: [], toks: [], hidden: false });
    }
    // retângulo justo pelas paredes externas (o contorno do telhado tem beiral)
    for (const e of ents) {
      if (e.kind !== 'wall' || !e.groupId || e.name !== 'Parede externa') continue;
      const g = S.groups.get(e.groupId);
      if (!g) continue;
      for (const p of [e.a, e.b]) { g.wx0 = Math.min(g.wx0, p[0]); g.wx1 = Math.max(g.wx1, p[0]); g.wz0 = Math.min(g.wz0, p[1]); g.wz1 = Math.max(g.wz1, p[1]); }
    }
    for (const g of S.groups.values()) if (!Number.isFinite(g.wx0)) { g.wx0 = g.x0; g.wx1 = g.x1; g.wz0 = g.z0; g.wz1 = g.z1; }
    const inside = (g, x, z, m) => x > g.wx0 + m && x < g.wx1 - m && z > g.wz0 + m && z < g.wz1 - m;
    for (const e of ents) {
      const g = e.groupId ? S.groups.get(e.groupId) : null;
      if (g) {
        if (e.roof) continue;
        if (e.kind === 'prop' || e.kind === 'light' || e.kind === 'emitter' || e.kind === 'note') { if (e.position && inside(g, e.position[0], e.position[2], 0.05)) g.ids.push(e.id); continue; }
        if (e.kind === 'wall') { if (e.name !== 'Parede externa') g.ids.push(e.id); continue; }
        if (e.kind === 'door') { const mx = (e.a[0] + e.b[0]) / 2, mz = (e.a[1] + e.b[1]) / 2; if (inside(g, mx, mz, 0.4)) g.ids.push(e.id); continue; }
        if (e.kind === 'token' && e.npc && inside(g, e.position[0], e.position[2], 0.05)) { g.toks.push(e.id); continue; }
        continue;
      }
      // objeto pequeno solto (rua, praça, quintal)
      if (e.kind !== 'prop' || !e.position || SMALL_SKIP.test(e.primitive || '')) continue;
      const id = String(e.primitive || '').replace(/^pack:/, '');
      const pk = PACK[id];
      if (!pk || Math.max(pk[0], pk[1]) > 2.6) continue;
      S.small.push({ id: e.id, x: e.position[0], z: e.position[2], hidden: false });
    }
    for (const [k, g] of S.groups) if (!g.ids.length && !g.toks.length) S.groups.delete(k);
    S.stats.groups = S.groups.size; S.stats.small = S.small.length;
    for (const [gid, og] of oldG) {
      if (!og.hidden) continue;
      const ng = S.groups.get(gid);
      const keep = ng ? new Set([...ng.ids, ...ng.toks]) : null;
      for (const id of og.ids.concat(og.toks)) if (!keep?.has(id)) { const v = sm.view(id); if (v) { setView(v, false); v._lodSleep = false; } }
      if (ng) { ng.hidden = true; for (const id of ng.ids) { const v = sm.view(id); if (v && !v._lodHidden) setView(v, true); } for (const id of ng.toks) { const v = sm.view(id); if (v && !v._lodHidden) { setView(v, true); v._lodSleep = true; } } }
    }
    const nowSmall = new Map(S.small.map(x => [x.id, x]));
    for (const os of oldS) if (os.hidden) { const ns = nowSmall.get(os.id); if (ns) ns.hidden = true; else setView(sm.view(os.id), false); }
  }

  function setView(v, hide) {
    const root = v?.root;
    if (!root) return;
    v._lodHidden = hide;
    if (DETACH.has(v.e?.kind)) {
      if (hide) { if (root.parent) { v._lodParent = root.parent; root.removeFromParent(); } v._lodDetached = true; }
      else if (v._lodDetached) { v._lodDetached = false; if (!root.parent) (v._lodParent || sm.root)?.add(root); }
      return;
    }
    if (hide) {
      root.traverse(o => { if (!o.isLight && o.userData._lodMask === undefined) { o.userData._lodMask = o.layers.mask; o.layers.mask = HIDE; } });
      v._lodContent = v.content || v.mesh || null;
    } else {
      root.traverse(o => { if (o.userData._lodMask !== undefined) { o.layers.mask = o.userData._lodMask; delete o.userData._lodMask; } });
      v._lodContent = null;
    }
  }
  function setGroup(g, hide) {
    g.hidden = hide;
    for (const id of g.ids) setView(sm.view(id), hide);
    for (const id of g.toks) { const v = sm.view(id); if (!v) continue; setView(v, hide); v._lodSleep = hide; }
  }

  // tokens que obrigam a mostrar o interior (seguido, selecionado, de jogador)
  const focus = [];
  function focusPoints() {
    focus.length = 0;
    const f = app.cameras?.followTarget;
    if (f?.displayPos) focus.push(f.displayPos);
    for (const e of app.interaction?.selectedEntities?.() || []) if (e.kind === 'token') { const v = sm.view(e.id); if (v?.displayPos) focus.push(v.displayPos); }
    for (const v of sm.tokens?.() || []) if (v.e && sm.isPlayerOwned?.(v.e)) focus.push(v.displayPos);
    return focus;
  }

  function pass() {
    if (S.dirty && (!S.groups.size || performance.now() - (S.changedAt || 0) > 1200)) rebuild();
    const cam = app.engine.camera, cp = cam.position;
    const levelsHidden = app.levels?.hidden;
    const pts = focusPoints();
    let hg = 0, hv = 0, hs = 0;
    for (const g of S.groups.values()) {
      const roof = st.scene?.entities?.[g.roofId];
      let show = !S.on || !roof || roof.roofHidden || levelsHidden?.has?.(g.roofId);
      if (!show) {
        const dx = Math.max(g.x0 - cp.x, 0, cp.x - g.x1), dz = Math.max(g.z0 - cp.z, 0, cp.z - g.z1), dy = Math.max(g.y0 - cp.y, 0, cp.y - g.y1);
        show = Math.hypot(dx, dy, dz) < S.near;
      }
      if (!show) for (const p of pts) if (p.x > g.x0 - 0.5 && p.x < g.x1 + 0.5 && p.z > g.z0 - 0.5 && p.z < g.z1 + 0.5) { show = true; break; }
      if (show === g.hidden) setGroup(g, !show);
      else if (g.hidden) {
        // reconstruído enquanto escondido (mídia nova do token, objeto refeito): esconde de novo
        for (const id of g.ids) { const v = sm.view(id); if (v && (DETACH.has(v.e?.kind) ? !!v.root.parent : v._lodContent !== (v.content || v.mesh || null))) setView(v, true); }
        for (const id of g.toks) { const v = sm.view(id); if (v && v._lodContent !== (v.content || v.mesh || null)) { setView(v, true); v._lodSleep = true; } }
      }
      if (g.hidden) { hg++; hv += g.ids.length + g.toks.length; }
    }
    const far2 = S.far * S.far;
    for (const s of S.small) {
      const dx = s.x - cp.x, dz = s.z - cp.z;
      const hide = S.on && dx * dx + dz * dz + cp.y * cp.y > far2;
      if (hide !== s.hidden) { s.hidden = hide; setView(sm.view(s.id), hide); }
      else if (hide) { const v = sm.view(s.id); if (v?.root.parent) setView(v, true); }
      if (s.hidden) hs++;
    }
    S.stats.hiddenGroups = hg; S.stats.hiddenViews = hv; S.stats.hiddenSmall = hs;
  }

  app.frameHooks.push(dt => {
    if ((S.t += dt) < 0.33) return;
    S.t = 0;
    try { pass(); } catch (err) { console.warn('[cityLod]', err); }
  });
  app.cityLod = {
    get stats() { return { ...S.stats, on: S.on, near: S.near, far: S.far }; },
    /** Liga/desliga (ligado por padrão) e muda as distâncias (m): near = interior aparece, far = objetos pequenos somem. */
    set(o = {}) { if ('on' in o) S.on = !!o.on; if (o.near > 0) S.near = o.near; if (o.far > 0) S.far = o.far; S.t = 1; },
    refresh() { S.dirty = true; S.t = 1; },
  };
}
