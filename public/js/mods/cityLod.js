// V5 (pacote T1, pedido 57) — nível de detalhe das cidades/vilas grandes, por camada da câmera (Object3D.layers):
//  - INTERIOR de cada construção com o telhado no lugar (móveis, pisos, escadas, paredes e portas internas, NPCs lá
//    dentro, ícones das luzes): só é desenhado com a câmera perto (vê pelas janelas) ou dentro dela. Longe, telhado e
//    paredes externas tapam tudo — sai do desenho e do mapa de sombras; os NPCs escondidos também param de animar
//    (view._lodSleep, o laço da cena pula o tick deles).
//  - objetos PEQUENOS de rua/praça (banco, vaso, lixeira, flores, postes…) longe da câmera (110-200 m conforme o preset, V9) somem.
// V9 (1.1a/b/c): parede e casca nunca saem do desenho (ver abaixo); distâncias por preset (LOD_DIST), histerese de 10% e trocas em parcelas.
// Nenhum material, shader, luz ou `visible` de outro sistema é tocado (luzes de verdade nunca mudam de camada — a
// contagem de luzes do shader fica estável); o raycaster da cena ignora a camada (escondido não é clicável).
// Mostra tudo: telhado oculto (mestre ou andares), token seguido/selecionado/de jogador dentro, câmera perto/dentro.
// Verifica 3×/s, sem alocar por quadro. app.cityLod = { stats, set({ on, near, far }), refresh() }.
import * as THREE from 'three';
import { PACK_FOOTPRINTS as PACK } from '../engine/generators.js';
import { levelOf, FLOOR_H } from '../engine/levels.js';
// V7 (W2d): dentro de prédio com vários andares (shopping, sobrado), só o andar do "meu" token (ou da câmera, se ela
// está dentro) e os vizinhos de um andar (±1) ficam desenhados; os outros saem do desenho pelo mesmo corte de camada.
// Guarda-corpo do átrio e escada rolante ficam sempre (é pelo vão que se vê o andar de cima). Fora do prédio: nada.
const FLOOR_KEEP = /átrio|Escada rolante/;

// V9 (1.1a): regra do dono — PAREDE VISÍVEL NUNCA SAI DO DESENHO.
//  - parede externa e casca (fachada, enxaimel, portal, contraforte, cartões de janela, terraço): nunca entram em lista nenhuma. "Externa" é
//    medida (a parede tem um lado livre), não lida do nome: casas da vila, taverna e catedral não usam 'Parede externa' e sumiam inteiras a 26 m;
//  - parede INTERNA, piso e escada: com a câmera dentro, sempre desenhados (sem corte por andar nem por distância). De fora, V9 (F3P-2): cada
//    parede interna sai pela distância DELA (WALL_C × √(comprimento × janela): parede longa aparece por várias janelas e soma pixels);
//    piso e escada saem quando a maior janela do prédio já mede poucos pixels (FLOOR_K × lado da janela);
//  - RECHEIO (móveis, portas internas, NPCs, luzes; g.ids): continua com corte por distância e por andar.
const SHELL = /^pack:(bld-fakeint|bld-rooftop|vv-shell|vv-roofkit)/;
// V9 (1.1b): distâncias (m) por preset. O objeto VOLTA a D e SAI a D × HYST (near 24 → sai a 26,4; veh 137 → sai a 151: como antes, só que sem piscar).
// near = recheio do interior visto de fora; inFar = recheio do mesmo andar com a câmera dentro (× tamanho da peça); door = porta de fachada (distância
// real, não mais a altura da câmera); small = objeto de rua de 1 m (× tamanho); veh = carro parado. near e veh NÃO sobem: na cidade média foram os
// que mais custaram (carro a 300 m: +26% de chamadas em órbita; recheio a 44 m no ultra: 1.511 → 5.565) e quase não aparecem na tela.
export const LOD_DIST = {
  baixa: { near: 24, inFar: 24, door: 80, small: 110, veh: 137 },
  media: { near: 24, inFar: 28, door: 100, small: 140, veh: 137 },
  alta: { near: 24, inFar: 32, door: 120, small: 160, veh: 137 },
  ultra: { near: 24, inFar: 36, door: 150, small: 200, veh: 137 },
};
const WALL_C = 52; // V9 (F3P-2): parede interna vista de fora sai a WALL_C × √(comprimento × lado da janela); 44 ainda perdia paredes na cidade média
const FLOOR_K = 25; // V9: m por metro de janela; piso e escada vistos de fora
const HYST = 1.1;    // V9 (1.1c): histerese — sai a D×1,1 e volta a D: a câmera parada no limite não liga e desliga
const BOXES = 80;     // V9: caixas de conteúdo medidas por passada (na 1ª vez são milhares: sem teto dava um quadro longo)
const BUDGET = 60;   // V9 (1.1c): trocas por passada; enquanto houver fila a passada roda a cada 2 quadros (entra em parcelas, sem quadro longo)

const HIDE_LAYER = 30;
const VEH_SHADOW = 30; // V7 (V4, 3): m; carro parado além disso é desenhado sem projetar sombra (castShadow desligado)
const HIDE = 1 << HIDE_LAYER;
const SMALL_SKIP = /^(tree|floor|fence|roof|stairs|water:|veh:|mount:|terrain)/;
// estes saem do grafo da cena (nem percorridos por matriz/sombra/AO); luzes e partículas só mudam de camada
// (luz fora da cena mudaria a contagem de luzes do shader). V8 (P17): NPC escondido (g.toks: nunca o seguido/selecionado/de
// jogador, ver pruneToks) também sai do grafo — no hospital grande, ~240 bonecos escondidos só mudando de camada ainda eram
// percorridos (projectObject/matriz) em todas as passadas: ~7 ms por quadro. A câmera que segue um token confere root.parent.
const DETACH = new Set(['prop', 'wall', 'door', 'note', 'token']);

export function install(app) {
  const st = app.store, sm = app.scenes;
  const S = { on: app.settings?.cityLod !== false, D: LOD_DIST.alta, fix: {}, left: 0, more: false, t: 0, dirty: true, groups: new Map(), small: [], veh: [], doors: [], stats: { groups: 0, hiddenGroups: 0, hiddenViews: 0, small: 0, hiddenSmall: 0, hiddenDoors: 0 } };
  const mark = () => { S.dirty = true; S.changedAt = performance.now(); };
  for (const ev of ['entity.created', 'entity.deleted', 'view.scene', 'load']) st.on(ev, mark);
  st.on('entity.updated', (sid, e, ch) => { if (ch && ('groupId' in ch || 'footprint' in ch || 'primitive' in ch || ('position' in ch && e?.kind !== 'token'))) mark(); });
  st.on('view.scene', () => { S.groups.clear(); S.small.length = 0; }); // as vistas antigas já foram descartadas

  /** V9: distâncias do preset atual (as de set({ near, far… }) mandam). */
  function dist() {
    const s = app.engine?.settings || {};
    const p = LOD_DIST[s.preset] || (s.ssr ? LOD_DIST.ultra : s.ssao ? LOD_DIST.alta : s.shadows ? LOD_DIST.media : LOD_DIST.baixa);
    S.D = { ...p, ...S.fix };
  }

  /** V9: a parede tem um lado que dá para fora da construção? (raios no plano contra as outras paredes do mesmo andar; vale para planta em L). 0 = não; 1 / -1 = lado livre; 2 = os dois */
  function outerWall(w, list) {
    const mx = (w.a[0] + w.b[0]) / 2, mz = (w.a[1] + w.b[1]) / 2, dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1], l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l;
    let side = 0;
    for (let s = -1; s <= 1; s += 2) {
      let free = 0;
      for (let k = -2; k <= 2; k++) {
        const ex = -uz * s + ux * k * 0.3, ez = ux * s + uz * k * 0.3;
        let hit = false;
        for (const o of list) {
          if (o === w) continue;
          const fx = o.b[0] - o.a[0], fz = o.b[1] - o.a[1], den = ex * fz - ez * fx;
          if (Math.abs(den) < 1e-9) continue;
          const qx = o.a[0] - mx, qz = o.a[1] - mz, t = (qx * fz - qz * fx) / den, u = (qx * ez - qz * ex) / den;
          if (t > 0.05 && u >= -0.001 && u <= 1.001) { hit = true; break; }
        }
        if (!hit) free++;
      }
      if (free >= 3) side = side ? 2 : s;
    }
    return side;
  }

  /** V9: caixa do conteúdo no mundo (em cache por conteúdo); null = ainda não montado. */
  const _bx = new THREE.Box3();
  const boxReady = v => !v.content || (v._lodBoxC === v.content && v._lodBoxV === v._wVer);
  function boxOf(v) {
    const c = v?.content;
    if (!c) return null;
    if (v._lodBoxC !== c || v._lodBoxV !== v._wVer) {
      v._lodBoxC = c; v._lodBoxV = v._wVer;
      if (!v.root.parent) v.root.updateMatrixWorld(true);
      _bx.setFromObject(c);
      v._lodBox = _bx.isEmpty() ? null : [_bx.min.x, _bx.min.y, _bx.min.z, _bx.max.x, _bx.max.y, _bx.max.z];
    }
    return v._lodBox;
  }
  /** V9: a caixa b = [x0,y0,z0,x1,y1,z1] passa da face de fora de alguma parede externa (reentrâncias e alas contam)? */
  function overSkin(b, g) {
    for (const k of g.skin) {
      if (b[4] < k.y0 || b[1] > k.y1) continue;
      const hx = (b[3] - b[0]) / 2, hz = (b[5] - b[2]) / 2, cx = (b[0] + b[3]) / 2 - k.x, cz = (b[2] + b[5]) / 2 - k.z;
      if (Math.abs(cx * k.ux + cz * k.uz) > k.hl + Math.abs(k.ux) * hx + Math.abs(k.uz) * hz) continue;
      const c = -cx * k.uz + cz * k.ux, r = Math.abs(k.uz) * hx + Math.abs(k.ux) * hz;
      if (k.side !== -1 && c + r > k.t + 0.02 && c - r < k.t + 0.6) return true;
      if (k.side !== 1 && -c + r > k.t + 0.02 && -c - r < k.t + 0.6) return true;
    }
    return false;
  }
  /** V9: ponto (porta) em cima da linha de uma parede externa? */
  const onSkin = (g, x, z) => g.skin.some(k => Math.abs((x - k.x) * k.ux + (z - k.z) * k.uz) < k.hl + 0.05 && Math.abs(-(x - k.x) * k.uz + (z - k.z) * k.ux) < k.t + 0.15);
  /** V9: a peça aparece por fora (encosta/passa da pele das paredes externas, cobre a planta quase toda ou sobe acima do telhado)? */
  function isShell(v, g) {
    const b = boxOf(v);
    if (!b) return false;
    if (v._lodShellB !== b) {
      v._lodShellB = b;
      const w = b[3] - b[0], d = b[5] - b[2];
      v._lodShell = b[0] < g.wx0 - 0.02 || b[3] > g.wx1 + 0.02 || b[2] < g.wz0 - 0.02 || b[5] > g.wz1 + 0.02 || b[4] > g.roofY + 0.4 || (w > (g.wx1 - g.wx0) * 0.6 && d > (g.wz1 - g.wz0) * 0.6) || overSkin(b, g);
    }
    return v._lodShell;
  }

  /** Índice: grupo → { retângulo das paredes externas, ids de dentro }; e a lista de objetos pequenos de fora. */
  function rebuild() {
    S.dirty = false;
    // refaz o índice mantendo escondido o que continua escondido (sem tirar/pôr milhares de objetos na cena à toa)
    const oldG = S.groups, oldS = S.small;
    S.groups = new Map(); S.small = []; const oldV = S.veh; S.veh = []; const oldD = S.doors; S.doors = [];
    const ents = Object.values(st.scene?.entities || {});
    for (const e of ents) {
      if (!e.groupId || !e.roof || !e.footprint) continue;
      const f = e.footprint, og = S.groups.get(e.groupId);
      if (og) { og.roofY = Math.max(og.roofY, e.position?.[1] ?? 0); if ((f.maxX - f.minX) * (f.maxZ - f.minZ) <= (og.x1 - og.x0) * (og.z1 - og.z0)) continue; og.x0 = f.minX; og.x1 = f.maxX; og.z0 = f.minZ; og.z1 = f.maxZ; continue; } // V9: vários telhados = a base mais alta e a maior pegada
      S.groups.set(e.groupId, { id: e.groupId, roofId: e.id, x0: f.minX, x1: f.maxX, z0: f.minZ, z1: f.maxZ, y0: f.bottom ?? 0, y1: f.top ?? 3, wx0: Infinity, wx1: -Infinity, wz0: Infinity, wz1: -Infinity, roofY: e.position?.[1] ?? f.top ?? 3, skin: [], skinIds: new Set(), walls: [], wFar: [], floors: [], win: 1.2, wHid: false, fHid: false, ids: [], toks: [], hidden: false, span: 1, occl: !!e.lodOcclude, occlLevel: e.level ?? 0 });
    }
    // retângulo justo pelas paredes externas (o contorno do telhado tem beiral)
    const bands = new Map(); // V9: paredes por grupo e altura da base
    for (const e of ents) {
      if (e.kind !== 'wall' || !e.groupId || e.render === false || !S.groups.has(e.groupId)) continue;
      const k = e.groupId + '|' + Math.round((e.bottom || 0) * 2);
      (bands.get(k) || bands.set(k, []).get(k)).push(e);
    }
    for (const list of bands.values()) for (const e of list) {
      const side = outerWall(e, list);
      if (e.name !== 'Parede externa' && !side) continue;
      const g = S.groups.get(e.groupId);
      g.skinIds.add(e.id);
      if (side) { const dx = e.b[0] - e.a[0], dz = e.b[1] - e.a[1], l = Math.hypot(dx, dz) || 1; g.skin.push({ x: (e.a[0] + e.b[0]) / 2, z: (e.a[1] + e.b[1]) / 2, ux: dx / l, uz: dz / l, hl: l / 2, t: (e.thickness ?? 0.2) / 2, y0: e.bottom || 0, y1: (e.bottom || 0) + (e.height ?? 3), side }); }
      for (const p of [e.a, e.b]) { g.wx0 = Math.min(g.wx0, p[0]); g.wx1 = Math.max(g.wx1, p[0]); g.wz0 = Math.min(g.wz0, p[1]); g.wz1 = Math.max(g.wz1, p[1]); }
    }
    for (const g of S.groups.values()) if (!Number.isFinite(g.wx0)) { g.wx0 = g.x0; g.wx1 = g.x1; g.wz0 = g.z0; g.wz1 = g.z1; }
    const inside = (g, x, z, m) => x > g.wx0 + m && x < g.wx1 - m && z > g.wz0 + m && z < g.wz1 - m;
    for (const e of ents) {
      const g = e.groupId ? S.groups.get(e.groupId) : null;
      if (g) {
        if (e.roof || (e.lodKeep && e.kind !== 'door')) continue;   // V8 (D2): `lodKeep` = casco da torre redonda (a fachada fica sempre desenhada, como as paredes externas); a porta dela segue a regra das portas de fachada
        if (e.kind === 'wall') { if (e.render !== false && !g.skinIds.has(e.id)) g.walls.push(e.id); continue; }
        if (e.kind === 'window') { g.win = Math.max(g.win, Math.sqrt(Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]) * (e.height ?? 1.2))); continue; }
        if (e.kind === 'prop' && SHELL.test(e.primitive || '')) continue;
        if (e.kind === 'prop' && (e.primitive === 'floor' || e.primitive === 'stairs' || e.stairs)) { if (e.position && e.position[1] < g.roofY - 0.1 && inside(g, e.position[0], e.position[2], 0.05)) g.floors.push(e.id); continue; }
        const top = e.kind === 'prop' && e.position && e.position[1] >= g.roofY - 0.1; // V9: em cima do telhado (terraço): é objeto de rua, não recheio
        if (!top && (e.kind === 'prop' || e.kind === 'light' || e.kind === 'emitter' || e.kind === 'note')) { if (e.position && inside(g, e.position[0], e.position[2], 0.05)) g.ids.push(e.id); continue; }
        if (e.kind === 'door') { const mx = (e.a[0] + e.b[0]) / 2, mz = (e.a[1] + e.b[1]) / 2; if (!e.lodKeep && inside(g, mx, mz, 0.4) && !onSkin(g, mx, mz)) g.ids.push(e.id); // V9: entrada recuada/ala também é porta de fachada
           else S.doors.push({ id: e.id, x: mx, y: (e.bottom || 0) + 1, z: mz, hidden: false }); continue; }
        if (e.kind === 'token' && e.npc && inside(g, e.position[0], e.position[2], 0.05)) { g.toks.push(e.id); continue; }
        if (!top) continue;
      }
      // V7 (U-perf): carro estacionado vai para a lista de longe (ver pass); não entra nos objetos pequenos
      if (e.kind === 'prop' && e.position && /^veh:/.test(e.primitive || '')) { S.veh.push({ id: e.id, x: e.position[0], z: e.position[2], hidden: false }); continue; }
      // objeto pequeno solto (rua, praça, quintal)
      if (e.kind !== 'prop' || !e.position || SMALL_SKIP.test(e.primitive || '')) continue;
      const id = String(e.primitive || '').replace(/^pack:/, '');
      const pk = PACK[id];
      if (!pk || Math.max(pk[0], pk[1]) > 2.6) continue;
      S.small.push({ id: e.id, x: e.position[0], y: e.position[1] || 0, z: e.position[2], k: Math.min(1.6, Math.max(0.6, Math.max(pk[0], pk[1]))), hidden: false }); // V9: alcance proporcional ao tamanho
    }
    for (const [k, g] of S.groups) if (!g.ids.length && !g.toks.length && !g.walls.length && !g.floors.length) S.groups.delete(k);
    // V9 (F3P-2): distância de corte de cada parede interna (só aqui g.win já está completo)
    for (const g of S.groups.values()) g.wFar = g.walls.map(id => { const e = st.scene.entities[id]; return WALL_C * Math.sqrt(Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]) * g.win); });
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
      const ng = S.groups.get(gid);
      for (const [list, flag] of [['walls', 'wHid'], ['floors', 'fHid']]) if (og[flag]) { const keep = new Set(ng?.[list]); for (const id of og[list]) if (!keep.has(id)) { const v = sm.view(id); if (v) setView(v, false); } if (ng) ng[flag] = null; } // null = conferir de novo
      if (!og.hidden) continue;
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
  const refs = [];
  function floorRef(g, cp, pts) {
    refs.length = 0;
    const inside = p => p.x >= g.wx0 && p.x <= g.wx1 && p.z >= g.wz0 && p.z <= g.wz1 && p.y < g.y1 + 0.5; // V9: pelas paredes (o beiral contava como "dentro")
    // V8 (sobrados D3b): andar RELATIVO à base do prédio (g.y0 = footprint.bottom) — num platô alto (y≈20) o y absoluto dava andar 7
    // e escondia o interior inteiro; prédios no chão (y0 = 0) ficam como antes
    const add = p => { const f = floorOf(p.y - g.y0); if (!refs.includes(f)) refs.push(f); };
    g.camIn = inside(cp);
    if (g.camIn) add(cp);
    for (const p of pts) if (inside(p)) add(p); // V9 (1.1a): antes valia só o 1º token — o mestre no térreo com um jogador no 3º andar via o térreo vazio
    return refs.length ? refs : null;
  }
  // nível de uma parte para o corte: o 'level' numérico (local) vale como antes; sem ele, o y é medido a partir da base do prédio
  function relLevel(e, v, tok, y0) {
    if (!y0 || typeof e.level === 'number') return levelOf(e, tok ? v.displayPos?.y : null);
    const y = tok ? v.displayPos?.y : (e.kind === 'wall' || e.kind === 'door' || e.kind === 'window' ? (e.bottom || 0) : (e.position?.[1] || 0));
    return levelOf(e, (y ?? 0) - y0);
  }
  // V7 (W2e): dentro de prédio de vários andares, o que está no MESMO andar mas longe da câmera (horizontal, > 24 m)
  // também sai do desenho: num shopping grande o andar inteiro (lojas, praça, poltronas) ficava desenhado de uma vez.
  function farFrom(e, v, tok, cx, cz) {
    if (cx == null) return false;
    let x, z;
    if (tok) { const p = v.displayPos; if (!p) return false; x = p.x; z = p.z; }
    else if (e.position) { x = e.position[0]; z = e.position[2]; }
    else if (e.a && e.b) { x = (e.a[0] + e.b[0]) / 2; z = (e.a[1] + e.b[1]) / 2; }
    else return false;
    let dx = x - cx, dz = z - cz;
    const b = tok ? null : boxOf(v); // V9: peça grande (balcão, fileira de bancos) mede pela caixa, não pelo centro
    let k = 1;
    if (b) { dx = Math.max(b[0] - cx, 0, cx - b[3]); dz = Math.max(b[2] - cz, 0, cz - b[5]); k = Math.min(2, Math.max(0.75, Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 1.4)); } // peça maior aparece de mais longe
    const R = S.D.inFar * k * (v._lodHidden ? 1 : HYST);
    return dx * dx + dz * dz > R * R;
  }
  const offFloors = (L, ref, span) => { for (const r of ref) if (Math.abs(L - r) <= span) return false; return true; };
  // V7 (W2d): aplica o estado (escondido ou não) de cada parte do grupo; só mexe onde difere do atual (sem custo
  // quando nada mudou). Escondido = grupo longe OU andar fora do corte. Devolve quantas partes saíram pelo andar.
  function syncGroup(g, show, ref, cx, cz, roofLevel = null) {
    const ents = st.scene?.entities || {};
    let cut = 0;
    const one = (id, tok) => {
      const v = sm.view(id);
      if (!v) return;
      const e = ents[id];
      if (!tok && e?.kind === 'prop' && !boxReady(v)) { if (S.boxes <= 0) { S.more = true; return; } S.boxes--; }
      if (!tok && e?.kind === 'prop' && !v._lodHidden && isShell(v, g)) return; // V9: casca (fachada, portal, estandarte…) fica sempre
      const byFloor = show && ref != null && !!e && !FLOOR_KEEP.test(e.name || '') && (offFloors(relLevel(e, v, tok, g.y0), ref, g.span) || farFrom(e, v, tok, cx, cz));
      if (byFloor) cut++;
      // V8 W2 D7: com o telhado cobrindo (roofLevel), o que está abaixo do nível do telhado sai; a cobertura fica
      const byRoof = roofLevel != null && !!e && relLevel(e, v, tok, g.y0) < roofLevel;
      let want = !show || byFloor || byRoof;
      if (want && v._lodHidden && e?.kind === 'prop' && isShell(v, g)) want = false; // V9: o conteúdo chegou depois de escondido e é casca
      const stale = !want ? false : DETACH.has(e?.kind) ? !!v.root.parent : v._lodContent !== (v.content || v.mesh || null);
      if (!!v._lodHidden !== want || stale) { if (S.left <= 0) { S.more = true; return; } S.left--; setView(v, want); } // V9: em parcelas
      if (tok) v._lodSleep = want;
    };
    for (const id of g.ids) one(id, false);
    for (const id of g.toks) one(id, true);
    g.hidden = !show;
    return cut;
  }

  /** V9 (F3P-2): parede interna sai pela distância DELA (comprimento × janela), não a do prédio. true = alguma escondida. */
  function syncWalls(g, gd, show) {
    let hid = false;
    for (let i = 0; i < g.walls.length; i++) {
      const v = sm.view(g.walls[i]); if (!v) continue;
      const was = !!v._lodHidden, hide = !show && gd > g.wFar[i] * (was ? 1 : HYST);
      if (was !== hide || (hide && v.root.parent)) { if (S.left <= 0) { S.more = true; hid ||= was; continue; } S.left--; setView(v, hide); }
      hid ||= hide;
    }
    return hid;
  }

  /** V9: piso/escada do prédio inteiro (hide), em parcelas. Devolve true quando terminou. */
  function syncStruct(g, list, hide) {
    let done = true, miss = false; // miss = modelo ainda carregando: tenta de novo na passada seguinte (3×/s)
    for (const id of list) {
      const v = sm.view(id);
      if (!v || (!!v._lodHidden === hide && (!hide || !v.root.parent))) continue;
      if (hide && v.e?.kind === 'prop') { if (!v.content) { miss = true; continue; } if (!boxReady(v) && S.boxes-- <= 0) { done = false; continue; } const b = boxOf(v); if (!b || overSkin(b, g)) continue; } // varanda, alpendre, escada de fora: casca
      if (S.left <= 0) { done = false; break; }
      S.left--; setView(v, hide);
    }
    if (!done) S.more = true;
    return done && !miss;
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
    dist(); S.left = BUDGET; S.boxes = BOXES; S.more = false;
    const D = S.D;
    const cam = app.engine.camera, cp = cam.position;
    const levelsHidden = app.levels?.hidden;
    const pts = focusPoints();
    let hg = 0, hv = 0, hs = 0, hf = 0;
    for (const g of S.groups.values()) {
      const roof = st.scene?.entities?.[g.roofId];
      let gd = 0;
      let show = !S.on || !roof || roof.roofHidden || levelsHidden?.has?.(g.roofId);
      if (!show) {
        const dx = Math.max(g.x0 - cp.x, 0, cp.x - g.x1), dz = Math.max(g.z0 - cp.z, 0, cp.z - g.z1), dy = Math.max(g.y0 - cp.y, 0, cp.y - g.y1);
        gd = Math.hypot(dx, dy, dz);
        show = gd < D.near * (g.hidden === false ? HYST : 1);
      }
      if (!show) for (const p of pts) if (p.x > g.x0 - 0.5 && p.x < g.x1 + 0.5 && p.z > g.z0 - 0.5 && p.z < g.z1 + 0.5) { show = true; break; }
      // V9 (1.1a): paredes internas e pisos: só de fora, e só quando já são pequenos demais na tela
      g.wHid = syncWalls(g, gd, show); // V9 (F3P-2): parede a parede
      { const fh = !show && gd > FLOOR_K * g.win * (g.fHid ? 1 : HYST);
        if (fh !== g.fHid) g.fHid = syncStruct(g, g.floors, fh) ? fh : null; } // null = pela metade: continua (ou desfaz) na próxima
      // V8 W2 D7: shopping (telhado com lodOcclude): com a câmera acima do telhado, o que está ABAIXO do telhado (interior)
      // fica coberto e sai do desenho; o que está na cobertura (carros, guarda-corpo, cabine) continua. Token em foco
      // dentro do prédio mantém o interior todo (roofCut = false).
      let roofCut = !!(S.on && g.occl && show && cp.y > g.y1 + 0.5);
      if (roofCut) for (const p of pts) if (p.x > g.x0 - 0.5 && p.x < g.x1 + 0.5 && p.z > g.z0 - 0.5 && p.z < g.z1 + 0.5) { roofCut = false; break; }
      // V7 (W2d): o corte por andar muda só quando o andar de referência muda; grupo escondido/cortado é conferido
      // a cada tick (objeto refeito enquanto escondido volta a sumir)
      const ref = show && g.multi ? floorRef(g, cp, pts) : null;
      const key = !show ? 'h' : roofCut ? 'r' : ref == null ? 's' : 'f' + ref.join();
      // V7 (W2e): com a câmera dentro, refaz a cada passada (o corte por distância acompanha a câmera; 3×/s)
      if (key !== g.key || key !== 's') { const m0 = S.more; S.more = false; hf += syncGroup(g, show, ref, ref != null && g.camIn ? cp.x : null, ref != null && g.camIn ? cp.z : null, roofCut ? g.occlLevel : null); g.key = S.more ? null : key; S.more ||= m0; }
      if (g.hidden) { hg++; hv += g.ids.length + g.toks.length; }
    }
    // V7 (U-perf): carros estacionados a mais de 150 m (no chão) saem do grafo (sem desenho e sem sombra)
    const farVeh = D.veh * D.veh, farVehOut = farVeh * HYST * HYST, shadowVeh = VEH_SHADOW * VEH_SHADOW;
    for (const s of S.veh) {
      // V9 (3.2f): o carro anda (trânsito, jogador): a distância é pela posição atual da vista, não pela da varredura
      const at = sm.view(s.id)?.root.position, dx = (at ? at.x : s.x) - cp.x, dz = (at ? at.z : s.z) - cp.z;
      const hide = S.on && dx * dx + dz * dz > (s.hidden ? farVeh : farVehOut); // só distância no chão: na visão de cima os carros perto continuam
      if (hide !== s.hidden) { s.hidden = hide; setView(sm.view(s.id), hide); }
      else if (hide) { const v = sm.view(s.id); if (v?.root.parent) setView(v, true); }
      // V7 (V4, 3): carro parado a mais de VEH_SHADOW m (no chão) continua desenhado, mas sem sombra: uma passada a menos
      if (!hide) {
        const v = sm.view(s.id), noSh = S.on && dx * dx + dz * dz > shadowVeh;
        if (v?.content && (noSh !== !!s.noSh || (noSh && s.shC !== v.content))) { s.noSh = noSh; s.shC = v.content; vehShadow(v, !noSh); }
      }
    }
    for (const s of S.small) {
      const dx = s.x - cp.x, dz = s.z - cp.z, dy = s.y - cp.y, R = D.small * s.k * (s.hidden ? 1 : HYST);
      const hide = S.on && dx * dx + dz * dz + dy * dy > R * R;
      if (hide !== s.hidden) { if (S.left <= 0) { S.more = true; } else { S.left--; s.hidden = hide; setView(sm.view(s.id), hide); } }
      else if (hide) { const v = sm.view(s.id); if (v?.root.parent) setView(v, true); }
      if (s.hidden) hs++;
    }
    // V7 (Z): portas de fachada (entrada, fora do contorno interno) somem na vista aérea (câmera > DOOR_AERIAL_Y) e
    // longe (> DOOR_FAR m no chão). Interiores e fachada seguem as regras acima; a porta volta ao descer/aproximar.
    let hd = 0;
    const doorsOn = app.settings?.cityLodDoors !== false; // medição A/B na mesma sessão (teste); padrão ligado
    for (const d of S.doors) {
      const dx = d.x - cp.x, dz = d.z - cp.z, dy = d.y - cp.y, R = D.door * (d.hidden ? 1 : HYST);
      const hide = S.on && doorsOn && dx * dx + dy * dy + dz * dz > R * R; // V9: distância real (a 41 m de altura a porta logo abaixo sumia)
      if (hide !== d.hidden) { d.hidden = hide; setView(sm.view(d.id), hide); }
      else if (hide) { const v = sm.view(d.id); if (v?.root.parent) setView(v, true); }
      if (d.hidden) hd++;
    }
    S.stats.hiddenGroups = hg; S.stats.hiddenViews = hv; S.stats.hiddenSmall = hs; S.stats.hiddenFloor = hf; S.stats.hiddenDoors = hd;
  }

  app.frameHooks.push(dt => {
    if ((S.t += dt) < (S.more ? 0.02 : 0.33)) return; // V9: com fila, quase todo quadro
    S.t = 0;
    try { pass(); } catch (err) { console.warn('[cityLod]', err); }
  });
  app.cityLod = {
    /** V9: distâncias (m) do preset em vigor, sem alocar (lidas por mods/cyberTraffic.js). */
    get D() { return S.D; },
    get stats() { return { ...S.stats, on: S.on, near: S.D.near, far: S.D.small, dist: { ...S.D }, pending: S.more }; },
    /** Liga/desliga (ligado por padrão) e muda as distâncias (m): near = interior aparece, far = objetos pequenos somem. */
    set(o = {}) { if ('on' in o) S.on = !!o.on; if (o.near > 0) S.fix.near = o.near; if (o.far > 0) S.fix.small = o.far; for (const k of ['inFar', 'door', 'small', 'veh']) if (o[k] > 0) S.fix[k] = o[k]; if (o.auto) S.fix = {}; S.t = 1; },
    refresh() { S.dirty = true; S.t = 1; },
  };
}
