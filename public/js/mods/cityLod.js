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
import { levelOf, FLOOR_H } from '../engine/levels.js';
// V7 (W2d): dentro de prédio com vários andares (shopping, sobrado), só o andar do "meu" token (ou da câmera, se ela
// está dentro) e os vizinhos de um andar (±1) ficam desenhados; os outros saem do desenho pelo mesmo corte de camada.
// Guarda-corpo do átrio e escada rolante ficam sempre (é pelo vão que se vê o andar de cima). Fora do prédio: nada.
const FLOOR_KEEP = /átrio|Escada rolante/;

const HIDE_LAYER = 30;
const VEH_FAR = 150; // V7 (U-perf): m; carro parado além disso não é desenhado nem projeta sombra
const VEH_SHADOW = 30; // V7 (V4, 3): m; carro parado além disso é desenhado sem projetar sombra (castShadow desligado)
const DOOR_FAR = 60; // V7 (Z): m no chão; porta de fachada além disso sai do desenho
const DOOR_AERIAL_Y = 40; // V7 (Z): m de altura da câmera; acima disso as portas de fachada saem do desenho
const HIDE = 1 << HIDE_LAYER;
const SMALL_SKIP = /^(tree|floor|fence|roof|stairs|water:|veh:|mount:|terrain)/;
// estes saem do grafo da cena (nem percorridos por matriz/sombra/AO); luzes e partículas só mudam de camada
// (luz fora da cena mudaria a contagem de luzes do shader). V8 (P17): NPC escondido (g.toks: nunca o seguido/selecionado/de
// jogador, ver pruneToks) também sai do grafo — no hospital grande, ~240 bonecos escondidos só mudando de camada ainda eram
// percorridos (projectObject/matriz) em todas as passadas: ~7 ms por quadro. A câmera que segue um token confere root.parent.
const DETACH = new Set(['prop', 'wall', 'door', 'note', 'token']);

export function install(app) {
  const st = app.store, sm = app.scenes;
  const S = { on: app.settings?.cityLod !== false, near: 26, far: 110, t: 0, dirty: true, groups: new Map(), small: [], veh: [], doors: [], stats: { groups: 0, hiddenGroups: 0, hiddenViews: 0, small: 0, hiddenSmall: 0, hiddenDoors: 0 } };
  const mark = () => { S.dirty = true; S.changedAt = performance.now(); };
  for (const ev of ['entity.created', 'entity.deleted', 'view.scene', 'load']) st.on(ev, mark);
  st.on('entity.updated', (sid, e, ch) => { if (ch && ('groupId' in ch || 'footprint' in ch || 'primitive' in ch || ('position' in ch && e?.kind !== 'token'))) mark(); });
  st.on('view.scene', () => { S.groups.clear(); S.small.length = 0; }); // as vistas antigas já foram descartadas

  /** Índice: grupo → { retângulo das paredes externas, ids de dentro }; e a lista de objetos pequenos de fora. */
  function rebuild() {
    S.dirty = false;
    // refaz o índice mantendo escondido o que continua escondido (sem tirar/pôr milhares de objetos na cena à toa)
    const oldG = S.groups, oldS = S.small;
    S.groups = new Map(); S.small = []; const oldV = S.veh; S.veh = []; const oldD = S.doors; S.doors = [];
    const ents = Object.values(st.scene?.entities || {});
    for (const e of ents) {
      if (!e.groupId || !e.roof || !e.footprint) continue;
      const f = e.footprint;
      S.groups.set(e.groupId, { id: e.groupId, roofId: e.id, x0: f.minX, x1: f.maxX, z0: f.minZ, z1: f.maxZ, y0: f.bottom ?? 0, y1: f.top ?? 3, wx0: Infinity, wx1: -Infinity, wz0: Infinity, wz1: -Infinity, ids: [], toks: [], hidden: false, span: 1, occl: !!e.lodOcclude, occlLevel: e.level ?? 0 });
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
        if (e.roof || (e.lodKeep && e.kind !== 'door')) continue;   // V8 (D2): `lodKeep` = casco da torre redonda (a fachada fica sempre desenhada, como as paredes externas); a porta dela segue a regra das portas de fachada
        if (e.kind === 'prop' || e.kind === 'light' || e.kind === 'emitter' || e.kind === 'note') { if (e.position && inside(g, e.position[0], e.position[2], 0.05)) g.ids.push(e.id); continue; }
        if (e.kind === 'wall') { if (e.name !== 'Parede externa') g.ids.push(e.id); continue; }
        if (e.kind === 'door') { const mx = (e.a[0] + e.b[0]) / 2, mz = (e.a[1] + e.b[1]) / 2; if (!e.lodKeep && inside(g, mx, mz, 0.4)) g.ids.push(e.id); else S.doors.push({ id: e.id, x: mx, z: mz, hidden: false }); continue; }
        if (e.kind === 'token' && e.npc && inside(g, e.position[0], e.position[2], 0.05)) { g.toks.push(e.id); continue; }
        continue;
      }
      // V7 (U-perf): carro estacionado vai para a lista de longe (ver pass); não entra nos objetos pequenos
      if (e.kind === 'prop' && e.position && /^veh:/.test(e.primitive || '')) { S.veh.push({ id: e.id, x: e.position[0], z: e.position[2], hidden: false }); continue; }
      // objeto pequeno solto (rua, praça, quintal)
      if (e.kind !== 'prop' || !e.position || SMALL_SKIP.test(e.primitive || '')) continue;
      const id = String(e.primitive || '').replace(/^pack:/, '');
      const pk = PACK[id];
      if (!pk || Math.max(pk[0], pk[1]) > 2.6) continue;
      S.small.push({ id: e.id, x: e.position[0], z: e.position[2], hidden: false });
    }
    for (const [k, g] of S.groups) if (!g.ids.length && !g.toks.length) S.groups.delete(k);
    // V7 (W2d): prédio com mais de um andar (ids e NPCs de andares diferentes)
    for (const g of S.groups.values()) {
      let lo = Infinity, hi = -Infinity;
      for (const id of g.ids.concat(g.toks)) { const e = st.scene?.entities?.[id]; if (!e) continue; const L = levelOf(e); if (L < lo) lo = L; if (L > hi) hi = L; }
      g.multi = hi > lo;
    }
    // V7 (Z): prédio que pede corte mais curto (hospital: lodSpan 0 no elevador) mostra só o andar de referência
    for (const e of ents) if (e.lodSpan != null && e.groupId && S.groups.has(e.groupId)) S.groups.get(e.groupId).span = e.lodSpan;
    // V8 (P17): `lodSlabSpan` = quantos andares de PISO (laje = teto do andar de baixo) ficam além do de referência, separado do
    // `lodSpan` do conteúdo (móvel, parede, porta, NPC): o conteúdo dos vizinhos sai do desenho, o teto e o chão continuam
    for (const e of ents) if (e.lodSlabSpan != null && e.groupId && S.groups.has(e.groupId)) S.groups.get(e.groupId).slabSpan = e.lodSlabSpan;
    S.stats.groups = S.groups.size; S.stats.small = S.small.length;
    for (const [gid, og] of oldG) {
      if (!og.hidden) continue;
      const ng = S.groups.get(gid);
      const keep = ng ? new Set([...ng.ids, ...ng.toks]) : null;
      for (const id of og.ids.concat(og.toks)) if (!keep?.has(id)) { const v = sm.view(id); if (v) { setView(v, false); v._lodSleep = false; } }
      if (ng) { ng.hidden = true; for (const id of ng.ids) { const v = sm.view(id); if (v && !v._lodHidden) setView(v, true); } for (const id of ng.toks) { const v = sm.view(id); if (v && !v._lodHidden) { setView(v, true); v._lodSleep = true; } } }
    }
    const nowVeh = new Map(S.veh.map(x => [x.id, x]));
    for (const ov of oldV) if (ov.hidden) { const nv = nowVeh.get(ov.id); if (nv) nv.hidden = true; else setView(sm.view(ov.id), false); }
    const nowSmall = new Map(S.small.map(x => [x.id, x]));
    for (const os of oldS) if (os.hidden) { const ns = nowSmall.get(os.id); if (ns) ns.hidden = true; else setView(sm.view(os.id), false); }
    const nowDoor = new Map(S.doors.map(x => [x.id, x]));
    for (const od of oldD) if (od.hidden) { const nd = nowDoor.get(od.id); if (nd) nd.hidden = true; else setView(sm.view(od.id), false); }
  }

  /** V7 (V4, 3): liga/desliga a sombra das malhas de um veículo (guarda o valor original em userData). */
  function vehShadow(v, on) {
    v?.content?.traverse(o => {
      if (!o.isMesh) return;
      if (on) { if (o.userData._shOrig !== undefined) { o.castShadow = o.userData._shOrig; delete o.userData._shOrig; } }
      else if (o.userData._shOrig === undefined) { o.userData._shOrig = o.castShadow; o.castShadow = false; }
    });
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
  // V7 (W2d): andar de referência de um prédio com vários andares: o do token "meu" dentro dele, senão o da câmera
  // (se ela está dentro). null = câmera de fora: nenhum andar é cortado (a fachada mostra tudo, como antes).
  const floorOf = y => Math.floor((y + 0.6) / FLOOR_H);
  function floorRef(g, cp, pts) {
    const inside = p => p.x >= g.x0 && p.x <= g.x1 && p.z >= g.z0 && p.z <= g.z1 && p.y < g.y1 + 0.5;
    // V8 (sobrados D3b): andar RELATIVO à base do prédio (g.y0 = footprint.bottom) — num platô alto (y≈20) o y absoluto dava andar 7
    // e escondia o interior inteiro; prédios no chão (y0 = 0) ficam como antes
    for (const p of pts) if (inside(p)) return floorOf(p.y - g.y0);
    return inside(cp) ? floorOf(cp.y - g.y0) : null;
  }
  // nível de uma parte para o corte: o 'level' numérico (local) vale como antes; sem ele, o y é medido a partir da base do prédio
  function relLevel(e, v, tok, y0) {
    if (!y0 || typeof e.level === 'number') return levelOf(e, tok ? v.displayPos?.y : null);
    const y = tok ? v.displayPos?.y : (e.kind === 'wall' || e.kind === 'door' || e.kind === 'window' ? (e.bottom || 0) : (e.position?.[1] || 0));
    return levelOf(e, (y ?? 0) - y0);
  }
  // V7 (W2e): dentro de prédio de vários andares, o que está no MESMO andar mas longe da câmera (horizontal, > 24 m)
  // também sai do desenho: num shopping grande o andar inteiro (lojas, praça, poltronas) ficava desenhado de uma vez.
  const FAR_IN = 24 * 24;
  function farFrom(e, v, tok, cx, cz) {
    if (cx == null) return false;
    let x, z;
    if (tok) { const p = v.displayPos; if (!p) return false; x = p.x; z = p.z; }
    else if (e.position) { x = e.position[0]; z = e.position[2]; }
    else if (e.a && e.b) { x = (e.a[0] + e.b[0]) / 2; z = (e.a[1] + e.b[1]) / 2; }
    else return false;
    const dx = x - cx, dz = z - cz;
    return dx * dx + dz * dz > FAR_IN;
  }
  // V7 (W2d): aplica o estado (escondido ou não) de cada parte do grupo; só mexe onde difere do atual (sem custo
  // quando nada mudou). Escondido = grupo longe OU andar fora do corte. Devolve quantas partes saíram pelo andar.
  function syncGroup(g, show, ref, cx, cz, roofLevel = null) {
    const ents = st.scene?.entities || {};
    let cut = 0;
    const one = (id, tok) => {
      const v = sm.view(id);
      if (!v) return;
      const e = ents[id];
      const slab = g.slabSpan != null && e?.kind === 'prop' && e.primitive === 'floor'; // V8 (P17): laje com corte próprio
      const byFloor = show && ref != null && !!e && !FLOOR_KEEP.test(e.name || '') && (Math.abs(relLevel(e, v, tok, g.y0) - ref) > (slab ? g.slabSpan : g.span) || farFrom(e, v, tok, cx, cz));
      if (byFloor) cut++;
      // V8 W2 D7: com o telhado cobrindo (roofLevel), o que está abaixo do nível do telhado sai; a cobertura fica
      const byRoof = roofLevel != null && !!e && relLevel(e, v, tok, g.y0) < roofLevel;
      const want = !show || byFloor || byRoof;
      const stale = !want ? false : DETACH.has(e?.kind) ? !!v.root.parent : v._lodContent !== (v.content || v.mesh || null);
      if (!!v._lodHidden !== want || stale) setView(v, want);
      if (tok) v._lodSleep = want;
    };
    for (const id of g.ids) one(id, false);
    for (const id of g.toks) one(id, true);
    g.hidden = !show;
    return cut;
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

  // V7 (23): o NPC que nasceu dentro de uma casa e SAIU (correndo, arrastado, seguido em 3ª pessoa) deixa de ser
  // "interior": antes ele continuava na lista da casa (só refeita quando a cena muda — posição de token não conta) e
  // sumia junto com o interior quando a câmera se afastava da casa, mesmo andando lá fora. Também nunca esconde o token
  // seguido/selecionado nem o de jogador.
  const tokOut = (g, p) => p.x < g.wx0 - 0.3 || p.x > g.wx1 + 0.3 || p.z < g.wz0 - 0.3 || p.z > g.wz1 + 0.3;
  function pruneToks() {
    const f = app.cameras?.followTarget;
    const sel = app.interaction?.selectedEntities?.() || [];
    for (const g of S.groups.values()) {
      for (let i = g.toks.length - 1; i >= 0; i--) {
        const v = sm.view(g.toks[i]);
        if (!v?.displayPos) continue;
        if (!tokOut(g, v.displayPos) && v !== f && !sel.some(e => e.id === v.e?.id) && !sm.isPlayerOwned?.(v.e)) continue;
        if (v._lodHidden) { setView(v, false); v._lodSleep = false; }
        g.toks.splice(i, 1);
      }
    }
  }

  function pass() {
    if (S.dirty && (!S.groups.size || performance.now() - (S.changedAt || 0) > 1200)) rebuild();
    pruneToks();
    const cam = app.engine.camera, cp = cam.position;
    const levelsHidden = app.levels?.hidden;
    const pts = focusPoints();
    let hg = 0, hv = 0, hs = 0, hf = 0;
    for (const g of S.groups.values()) {
      const roof = st.scene?.entities?.[g.roofId];
      let show = !S.on || !roof || roof.roofHidden || levelsHidden?.has?.(g.roofId);
      if (!show) {
        const dx = Math.max(g.x0 - cp.x, 0, cp.x - g.x1), dz = Math.max(g.z0 - cp.z, 0, cp.z - g.z1), dy = Math.max(g.y0 - cp.y, 0, cp.y - g.y1);
        show = Math.hypot(dx, dy, dz) < S.near;
      }
      if (!show) for (const p of pts) if (p.x > g.x0 - 0.5 && p.x < g.x1 + 0.5 && p.z > g.z0 - 0.5 && p.z < g.z1 + 0.5) { show = true; break; }
      // V8 W2 D7: shopping (telhado com lodOcclude): com a câmera acima do telhado, o que está ABAIXO do telhado (interior)
      // fica coberto e sai do desenho; o que está na cobertura (carros, guarda-corpo, cabine) continua. Token em foco
      // dentro do prédio mantém o interior todo (roofCut = false).
      let roofCut = !!(S.on && g.occl && show && cp.y > g.y1 + 0.5);
      if (roofCut) for (const p of pts) if (p.x > g.x0 - 0.5 && p.x < g.x1 + 0.5 && p.z > g.z0 - 0.5 && p.z < g.z1 + 0.5) { roofCut = false; break; }
      // V7 (W2d): o corte por andar muda só quando o andar de referência muda; grupo escondido/cortado é conferido
      // a cada tick (objeto refeito enquanto escondido volta a sumir)
      const ref = show && g.multi ? floorRef(g, cp, pts) : null;
      const key = !show ? 'h' : roofCut ? 'r' : ref == null ? 's' : 'f' + ref;
      // V7 (W2e): com a câmera dentro, refaz a cada passada (o corte por distância acompanha a câmera; 3×/s)
      if (key !== g.key || key !== 's') { g.key = key; hf += syncGroup(g, show, ref, ref != null ? cp.x : null, ref != null ? cp.z : null, roofCut ? g.occlLevel : null); }
      if (g.hidden) { hg++; hv += g.ids.length + g.toks.length; }
    }
    // V7 (U-perf): carros estacionados a mais de 150 m (no chão) saem do grafo (sem desenho e sem sombra)
    const farVeh = VEH_FAR * VEH_FAR, shadowVeh = VEH_SHADOW * VEH_SHADOW;
    for (const s of S.veh) {
      const dx = s.x - cp.x, dz = s.z - cp.z;
      const hide = S.on && dx * dx + dz * dz > farVeh; // só distância no chão: na visão de cima os carros perto continuam
      if (hide !== s.hidden) { s.hidden = hide; setView(sm.view(s.id), hide); }
      else if (hide) { const v = sm.view(s.id); if (v?.root.parent) setView(v, true); }
      // V7 (V4, 3): carro parado a mais de VEH_SHADOW m (no chão) continua desenhado, mas sem sombra: uma passada a menos
      if (!hide) {
        const v = sm.view(s.id), noSh = S.on && dx * dx + dz * dz > shadowVeh;
        if (v?.content && (noSh !== !!s.noSh || (noSh && s.shC !== v.content))) { s.noSh = noSh; s.shC = v.content; vehShadow(v, !noSh); }
      }
    }
    const far2 = S.far * S.far;
    for (const s of S.small) {
      const dx = s.x - cp.x, dz = s.z - cp.z;
      const hide = S.on && dx * dx + dz * dz + cp.y * cp.y > far2;
      if (hide !== s.hidden) { s.hidden = hide; setView(sm.view(s.id), hide); }
      else if (hide) { const v = sm.view(s.id); if (v?.root.parent) setView(v, true); }
      if (s.hidden) hs++;
    }
    // V7 (Z): portas de fachada (entrada, fora do contorno interno) somem na vista aérea (câmera > DOOR_AERIAL_Y) e
    // longe (> DOOR_FAR m no chão). Interiores e fachada seguem as regras acima; a porta volta ao descer/aproximar.
    let hd = 0;
    const aerialDoor = cp.y > DOOR_AERIAL_Y, farDoor = DOOR_FAR * DOOR_FAR;
    const doorsOn = app.settings?.cityLodDoors !== false; // medição A/B na mesma sessão (teste); padrão ligado
    for (const d of S.doors) {
      const dx = d.x - cp.x, dz = d.z - cp.z;
      const hide = S.on && doorsOn && (aerialDoor || dx * dx + dz * dz > farDoor);
      if (hide !== d.hidden) { d.hidden = hide; setView(sm.view(d.id), hide); }
      else if (hide) { const v = sm.view(d.id); if (v?.root.parent) setView(v, true); }
      if (d.hidden) hd++;
    }
    S.stats.hiddenGroups = hg; S.stats.hiddenViews = hv; S.stats.hiddenSmall = hs; S.stats.hiddenFloor = hf; S.stats.hiddenDoors = hd;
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
