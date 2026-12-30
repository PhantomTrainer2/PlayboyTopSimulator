// Andares, telhados e escadas.
//  - Cada entidade pode ter `level` (0 = térreo); sem o campo, o andar sai da altura (FLOOR_H = 3 m).
//  - Modo automático (padrão): quando o MEU token (seguido/selecionado/meu) está dentro de uma
//    construção (groupId), os andares acima dele e o telhado daquela construção somem só para mim.
//  - Modo manual (seletor de andar): corte de todos os andares acima do escolhido (bom para editar).
//  - Telhados com roofHidden (botão do mestre) ficam ocultos para todos.
//  - Escadas (prop "stairs"): são chão (V5, 28) — sobe/desce andando ou arrastando o token, sem apertar E; os
//    degraus valem mesmo com a escada escondida (gancho de altura). O botão direito → Subir/Descer continua (anda
//    sozinho até a outra ponta).
import * as THREE from 'three';
import { h } from '../ui/dom.js';

export const FLOOR_H = 3;
// luzes não somem por andar (manteria o nº de luzes do shader estável; o piso já bloqueia)
const STRUCT = new Set(['wall', 'door', 'window', 'prop', 'note', 'emitter', 'sound', 'zone']);

export const isStairs = e => e?.kind === 'prop' && (e.primitive === 'stairs' || !!e.stairs);

// "Só sombra": invisível para a câmera, mas continua no mapa de sombras — o telhado/andar escondido
// não deixa a luz de fora (sol, lua) entrar na casa. Janelas/portas/tokens somem de verdade.
const SHADOW_ONLY = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
SHADOW_ONLY.userData.shadowOnly = true;
function setShadowOnly(v, on) {
  if (!!v._shadowOnly === on) return;
  v._shadowOnly = on;
  v.root.traverse(o => {
    if (!o.isMesh) return;
    if (on) {
      // V8 (1.6d): malha escondida pelo lote estático (lotHidden) está invisível só porque o lote a desenha; guardar
      // visible=false aqui e restaurar depois deixava a parede invisível PARA SEMPRE (o lote já tinha largado a malha)
      o.userData._so = { mat: o.material, vis: o.visible || !!o.userData.lotHidden, noAO: o.userData.noAO, noDepth: o.userData.noDepth };
      if (o.castShadow && !Array.isArray(o.material)) { o.material = SHADOW_ONLY; o.userData.noAO = true; o.userData.noDepth = true; }
      else o.visible = false;
    } else if (o.userData._so) {
      const b = o.userData._so;
      o.material = b.mat; o.visible = b.vis; o.userData.noAO = b.noAO; o.userData.noDepth = b.noDepth;
      if (b.vis) delete o.userData.lotHidden; // visível de novo: o lote refaz a quadra no próximo quadro (sync)
      delete o.userData._so;
    }
  });
}
const SHADOW_KINDS = new Set(['wall', 'prop']); // o resto (porta, janela, nota, som…) some de verdade

/** Andar de uma entidade. */
export function levelOf(e, y = null) {
  if (typeof e?.level === 'number') return e.level;
  const yy = y ?? (e.kind === 'wall' || e.kind === 'door' || e.kind === 'window' ? (e.bottom || 0) : (e.position?.[1] || 0));
  return Math.max(0, Math.floor((yy + 0.6) / FLOOR_H));
}

/** Pontas de uma escada em coordenadas de mundo: { bottom:[x,y,z], top:[x,y,z], from, to }. */
export function stairEnds(e) {
  const p = e.position || [0, 0, 0];
  const ry = e.rotation?.[1] || 0;
  const len = e.params?.length ?? 4.5, hgt = e.params?.height ?? FLOOR_H;
  const c = Math.cos(ry), s = Math.sin(ry);
  const W = (x, y, z) => [+(p[0] + x * c + z * s).toFixed(3), +(p[1] + y).toFixed(3), +(p[2] - x * s + z * c).toFixed(3)];
  const from = e.stairs?.fromLevel ?? levelOf(e);
  const hx = e.stairs?.helix;   // V8: lance em caracol (torre redonda): pontas na espiral (θ a partir de +Z para +X, raio rm), centro = posição da entidade
  if (hx) { const at = (a, y) => W(hx.rm * Math.sin(a), y, hx.rm * Math.cos(a)); return { bottom: at(hx.a0, hx.y0), top: at(hx.a0 + hx.sweep, hx.y1), from, to: e.stairs?.toLevel ?? from + 1 }; }
  return { bottom: W(0, 0, -0.55), top: W(0, hgt, len + 0.55), from, to: e.stairs?.toLevel ?? from + 1 };
}

/** V8: pontos de mundo ao longo da espiral (de baixo para cima) para o token SUBIR andando pelos degraus; null = escada reta. */
export function stairPath(e, steps) {
  const hx = e.stairs?.helix;
  if (!hx) return null;
  // V9 (5.1): passos proporcionais ao giro (14 por 270°): com 14 fixos, a espiral de várias voltas cortaria o miolo da torre. A folga
  // absorve o arredondamento (3 casas) do `sweep` gravado; em 270° continua dando 14.
  steps ??= Math.max(14, Math.ceil(Math.abs(hx.sweep) / (1.5 * Math.PI) * 14 - 0.01));
  const p = e.position || [0, 0, 0], ry = e.rotation?.[1] || 0, c = Math.cos(ry), s = Math.sin(ry), out = [];
  for (let q = 0; q <= steps; q++) {
    const k = q / steps, a = hx.a0 + hx.sweep * k, x = hx.rm * Math.sin(a), z = hx.rm * Math.cos(a);
    out.push([+(p[0] + x * c + z * s).toFixed(3), +(p[1] + hx.y0 + (hx.y1 - hx.y0) * k).toFixed(3), +(p[2] - x * s + z * c).toFixed(3)]);
  }
  return out;
}

export class LevelManager {
  constructor(app) {
    this.app = app;
    this.manual = null;       // null = automático; número = corte manual
    this.hidden = new Set();  // ids ocultos por andar/telhado neste cliente
    this._t = 0;
    this._footprints = null;
    app.store.on('entity.created', () => { this._footprints = null; });
    app.store.on('entity.deleted', () => { this._footprints = null; });
    app.store.on('entity.updated', (sid, e, ch) => { if (ch && Object.keys(ch).some(k => /^(a|b|position|footprint|groupId|level|roof)/.test(k))) this._footprints = null; });
    app.store.on('view.scene', () => { this._footprints = null; this.manual = null; this._restoreAll(); this._renderWidget(); });
    app.store.on('load', () => { this._footprints = null; this._renderWidget(); });
    // escadas (cache dos degraus)
    const dropStairs = () => { this._stairs = null; };
    for (const ev of ['entity.created', 'entity.deleted', 'view.scene', 'load']) app.store.on(ev, dropStairs);
    app.store.on('entity.updated', (sid, e, ch) => { if (!ch || isStairs(e) || 'primitive' in ch || 'stairs' in ch) this._stairs = null; });
  }

  /** Escadas da cena com a geometria dos degraus (V5, 28) — mesma de architecture.js/buildStairs. */
  stairsList() {
    if (this._stairs) return this._stairs;
    const out = [];
    for (const e of Object.values(this.app.store.scene?.entities || {})) {
      if (!isStairs(e)) continue;
      const p = e.position || [0, 0, 0], ry = e.rotation?.[1] || 0, sc = e.scale || [1, 1, 1];
      const hgt = (e.params?.height ?? FLOOR_H) * Math.abs(sc[1] ?? 1);
      out.push({ virtual: !!e.stairs?.helix, id: e.id, x: p[0], y: p[1], z: p[2], c: Math.cos(ry), s: Math.sin(ry), w: (e.params?.w ?? 1.2) * Math.abs(sc[0] ?? 1), len: (e.params?.length ?? 4.5) * Math.abs(sc[2] ?? 1), hgt, steps: Math.max(2, Math.round(e.params?.steps ?? Math.ceil(hgt / 0.2))) });
    }
    return (this._stairs = out);
  }

  /** O ponto está pisando numa escada (no degrau ou na ponta)? — a animação não trata o degrau como pulo/queda. */
  onStairs(x, y, z) {
    const list = this.stairsList();
    for (let i = 0; i < list.length; i++) {
      const S = list[i];
      if (S.virtual) continue;   // V8: lance em caracol — o chão é a própria malha
      const dx = x - S.x, dz = z - S.z;
      const lx = dx * S.c - dz * S.s, lz = dx * S.s + dz * S.c;
      if (Math.abs(lx) > S.w / 2 + 0.3 || lz < -0.6 || lz > S.len + 0.6) continue;
      if (y > S.y - 0.3 && y < S.y + S.hgt + 0.35) return true;
    }
    return false;
  }

  /** Topo do degrau sob (x, z) na escada S (null = fora dela). */
  stepHeightAt(S, x, z) {
    const dx = x - S.x, dz = z - S.z;
    const lx = dx * S.c - dz * S.s, lz = dx * S.s + dz * S.c;
    if (Math.abs(lx) > S.w / 2 + 0.02 || lz < -0.02 || lz > S.len + 0.02) return null;
    const i = Math.min(S.steps - 1, Math.max(0, Math.floor(lz / (S.len / S.steps))));
    return S.y + (i + 1) * (S.hgt / S.steps);
  }

  get maxLevel() {
    let m = 0;
    for (const e of Object.values(this.app.store.scene?.entities || {})) if (!e.roof && typeof e.level === 'number' && e.level > m) m = e.level;
    return m;
  }

  /** Contorno (x/z) de cada construção: do telhado (footprint) ou das paredes do grupo. */
  footprints() {
    if (this._footprints) return this._footprints;
    const map = new Map();
    for (const e of Object.values(this.app.store.scene?.entities || {})) {
      if (!e.groupId) continue;
      let f = map.get(e.groupId);
      if (!f) map.set(e.groupId, f = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity, fixed: false });
      // V7 (6): altura da base do telhado (token acima dela está EM CIMA do telhado, não dentro da casa)
      if (e.roof && e.position) f.roofY = Math.min(f.roofY ?? Infinity, e.position[1]);
      if (e.footprint && !f.fixed) Object.assign(f, { minX: e.footprint.minX, minZ: e.footprint.minZ, maxX: e.footprint.maxX, maxZ: e.footprint.maxZ, fixed: true });
      else if (!f.fixed && e.kind === 'wall') for (const p of [e.a, e.b]) { f.minX = Math.min(f.minX, p[0]); f.maxX = Math.max(f.maxX, p[0]); f.minZ = Math.min(f.minZ, p[1]); f.maxZ = Math.max(f.maxZ, p[1]); }
    }
    for (const [k, f] of map) if (!isFinite(f.minX)) map.delete(k);
    return (this._footprints = map);
  }

  /** Token que define o "meu andar": seguido pela câmera, selecionado (meu) ou o primeiro meu. */
  focusToken() {
    const app = this.app, st = app.store;
    const f = app.cameras.followTarget;
    if (f?.e?.kind === 'token') return f;
    const sel = app.interaction.selectedEntities().find(e => e.kind === 'token' && (st.isGM || st.ownsEntity(e)));
    if (sel) return app.scenes.view(sel.id);
    if (!st.isGM) { const mine = st.myTokens()[0]; if (mine) return app.scenes.view(mine.id); }
    return null;
  }

  _compute() {
    const app = this.app;
    const ents = app.store.scene?.entities || {};
    const out = new Set();
    // telhados ocultos pelo mestre
    for (const e of Object.values(ents)) if (e.roof && e.roofHidden) out.add(e.id);
    if (this.manual != null) {
      // V8 (1.6d): o andar do token que a câmera SEGUE nunca é cortado pelo seletor manual (nem o telhado dele)
      const ft = app.cameras?.followTarget;
      const keep = ft?.e?.kind === 'token' ? levelOf(ft.e, ft.displayPos.y) : -1;
      const cut = Math.max(this.manual, keep);
      for (const v of app.scenes.views.values()) {
        const e = v.e;
        if (!e) continue;
        const L = e.kind === 'token' ? levelOf(e, v.displayPos.y) : levelOf(e);
        if (L > cut || (e.roof && L >= cut)) out.add(e.id);
      }
      return out;
    }
    // padrão: o telhado e os andares de cima FICAM; a bolha transparente (engine/xray.js) mostra o token
    if ((app.settings?.roofMode || 'xray') === 'xray') return out;
    const tv = this.focusToken();
    if (!tv) return out;
    const tx = tv.displayPos.x, tz = tv.displayPos.z;
    const myL = levelOf(tv.e, tv.displayPos.y);
    for (const [gid, f] of this.footprints()) {
      if (tx < f.minX - 0.2 || tx > f.maxX + 0.2 || tz < f.minZ - 0.2 || tz > f.maxZ + 0.2) continue;
      // V7 (6): em cima do telhado (pés na altura da base dele ou acima) o token está FORA da casa: o telhado continua
      // visível e sólido (escondido ele virava "só sombra", saía do chão e o token caía dentro da casa)
      if (Number.isFinite(f.roofY) && tv.displayPos.y >= f.roofY - 0.35) continue;
      // dentro desta construção: some o telhado e o que está acima do meu andar
      for (const e of Object.values(ents)) {
        if (e.groupId !== gid) continue;
        if (e.roof || levelOf(e) > myL) out.add(e.id);
      }
      for (const v of app.scenes.tokens()) {
        const p = v.displayPos;
        if (p.x >= f.minX && p.x <= f.maxX && p.z >= f.minZ && p.z <= f.maxZ && levelOf(v.e, p.y) > myL) out.add(v.e.id);
      }
    }
    return out;
  }

  _show(v) {
    if (!v || v.e?.kind === 'token') return;
    if (v._shadowOnly) setShadowOnly(v, false);
    v.root.visible = true;
  }

  _hide(v) {
    if (!v) return;
    const k = v.e?.kind;
    if (SHADOW_KINDS.has(k)) { setShadowOnly(v, true); return; }
    if (STRUCT.has(k) || k === 'token') v.root.visible = false;
  }

  _restoreAll() {
    for (const id of this.hidden) this._show(this.app.scenes.view(id));
    this.hidden.clear();
  }

  /** Por quadro (depois da visão): aplica o que deve sumir. */
  frame(dt) {
    this._t += dt;
    if (this._t > 0.2) {
      this._t = 0;
      const next = this._compute();
      for (const id of this.hidden) if (!next.has(id)) this._show(this.app.scenes.view(id));
      this.hidden = next;
      this._repairWalls();
      const sig = this.maxLevel * 2 + (Object.values(this.app.store.scene?.entities || {}).some(e => e.roof) ? 1 : 0);
      if ((this._lastSig ?? -1) !== sig) { this._lastSig = sig; this._renderWidget(); }
    }
    for (const id of this.hidden) this._hide(this.app.scenes.view(id));
  }

  /**
   * V8 (1.6d): rede de segurança (a cada 0,2 s). Parede intacta, visível e fora do modo "só sombra" cuja malha ficou com
   * visible=false SEM estar num lote ativo some do mapa; devolve a malha. Barato (só paredes) e sem alocar por quadro.
   */
  _repairWalls() {
    const lots = this.app.scenes._lots;
    for (const v of this.app.scenes.views.values()) {
      if (v.e?.kind !== 'wall') continue;
      const m = v.mesh;
      if (!m || m.visible || m.userData.lotHidden || v._shadowOnly || !v.root.visible || !v.root.parent || v._lodHidden || v._state !== 'intact' || v.e.render === false) continue;
      m.visible = true;
      if (lots) lots.markDirty(v);
    }
  }

  // ---------------------------------------------------------------- escadas
  /** Meu token mais próximo de uma das pontas da escada (até 3,5 m). */
  nearbyToken(stairs) {
    const app = this.app, st = app.store;
    const ends = stairEnds(stairs);
    const mine = app.scenes.tokens().filter(v => v.root.visible && (st.isGM ? true : st.ownsEntity(v.e)));
    const sel = new Set(app.interaction.selectedEntities().map(e => e.id));
    let best = null;
    for (const v of mine) {
      const p = v.displayPos;
      const dB = Math.hypot(p.x - ends.bottom[0], p.z - ends.bottom[2]) + Math.abs(p.y - ends.bottom[1]);
      const dT = Math.hypot(p.x - ends.top[0], p.z - ends.top[2]) + Math.abs(p.y - ends.top[1]);
      const d = Math.min(dB, dT) - (sel.has(v.e.id) ? 1 : 0);
      if (Math.min(dB, dT) <= 3.5 && (!best || d < best.d)) best = { v, d, up: dB <= dT };
    }
    return best;
  }

  async climb(stairs, tokenView = null, up = null) {
    const app = this.app;
    const near = tokenView ? { v: tokenView, up: up ?? true } : this.nearbyToken(stairs);
    if (!near) { app.toast('🪜 Aproxime o seu token da escada (até 3,5 m de uma das pontas).', 'info'); return; }
    const gate = app.combatGate?.(near.v.e.id);
    if (gate && !gate.ok) { app.toast('⏳ ' + gate.reason, 'info'); return; }
    const ends = stairEnds(stairs);
    const dest = near.up ? ends.top : ends.bottom;
    const from = near.up ? ends.bottom : ends.top;
    const facing = Math.atan2(dest[2] - from[2], dest[0] - from[0]);
    const v = near.v;
    const following = app.cameras.mode === 'follow' && app.cameras.followTarget === v;
    // sobe andando pelos degraus (passos e animação de andar) em vez de teletransportar
    const hp = stairPath(stairs);   // V8: torre redonda — sobe pela espiral, não em linha reta pelo vão
    await this._walkPath(v, hp ? (near.up ? hp : hp.slice().reverse()) : [from, dest]);
    try {
      await app.store.moveToken(v.e.id, dest, facing);
    } catch (err) { app.toast(err.message, 'error'); return; }
    // só a câmera de quem subiu acompanha: a 3ª pessoa já segue o token; nas outras câmeras o alvo sobe junto
    this.manual = null;
    if (!following) app.cameras.focusOn(dest);
    app.toast(`🪜 ${near.v.e.name || 'Token'} ${near.up ? 'subiu para o ' + (ends.to === 0 ? 'térreo' : ends.to + 'º andar') : 'desceu para o ' + (ends.from === 0 ? 'térreo' : ends.from + 'º andar')}.`, 'ok');
    this._renderWidget();
  }

  /** Anda o token pelos pontos (local + enviado aos outros), ~2 m/s, com a animação de andar. */
  _walkPath(v, pts) {
    const app = this.app;
    const path = [v.displayPos.toArray(), ...pts];
    const segs = [];
    let total = 0;
    for (let i = 1; i < path.length; i++) { const a = path[i - 1], b = path[i]; const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); if (len > 0.05) { segs.push({ a, b, len }); total += len; } }
    if (!total) return Promise.resolve();
    // V9 (5.1): caminho longo (espiral de torre) não se espreme em 3,5 s: acima de 20 m vai no passo normal, com teto de 10 s
    const dur = total > 20 ? Math.min(10, total / 2.1) : Math.min(3.5, Math.max(0.6, total / 2.1));
    return new Promise(resolve => {
      const t0 = performance.now();
      v.dragging = true;
      v.dragRun = false;
      const step = () => {
        const k = Math.min(1, (performance.now() - t0) / 1000 / dur);
        let d = k * total, seg = segs[segs.length - 1], f = 1;
        for (const s of segs) { if (d <= s.len) { seg = s; f = d / s.len; break; } d -= s.len; }
        const p = [seg.a[0] + (seg.b[0] - seg.a[0]) * f, seg.a[1] + (seg.b[1] - seg.a[1]) * f, seg.a[2] + (seg.b[2] - seg.a[2]) * f];
        v.displayPos.set(...p);
        v.targetPos.set(...p);
        if (Math.hypot(seg.b[0] - seg.a[0], seg.b[2] - seg.a[2]) > 0.05) v.e.facing = Math.atan2(seg.b[2] - seg.a[2], seg.b[0] - seg.a[0]);
        v.lastMoveTime = app.engine.elapsed;
        app.interaction.sendDrag?.(v.e.id, p, v.e.facing, false, true);
        if (k < 1) requestAnimationFrame(step);
        else { v.dragging = false; resolve(); }
      };
      requestAnimationFrame(step);
    });
  }

  // ---------------------------------------------------------------- seletor de andar
  _renderWidget() {
    const app = this.app;
    const max = this.maxLevel;
    if (!this.widget) {
      this.widget = h('div.level-widget');
      (app.viewport || document.querySelector('.viewport') || document.body).append(this.widget);
    }
    const w = this.widget;
    const hasRoof = Object.values(app.store.scene?.entities || {}).some(e => e.roof);
    w.style.display = max > 0 || hasRoof ? '' : 'none';
    w.replaceChildren();
    const name = L => (L === 0 ? 'Térreo' : `${L}º andar`);
    const set = v => { this.manual = v; this._t = 1; this._renderWidget(); };
    w.append(
      h('span.lw-title', '🏢'),
      h('button.mini' + (this.manual == null ? '.active' : ''), { title: 'Automático: o telhado fica e uma bolha transparente mostra o seu token (ou some o telhado, conforme o botão ao lado)', onclick: () => set(null) }, 'Auto'),
      h('button.mini', {
        title: (app.settings.roofMode || 'xray') === 'xray' ? 'Ao entrar em casas: bolha transparente (telhado fica). Clique para esconder o telhado e os andares de cima.' : 'Ao entrar em casas: esconde o telhado e os andares de cima (a sombra continua). Clique para usar a bolha transparente.',
        onclick: () => { app.settings.roofMode = (app.settings.roofMode || 'xray') === 'xray' ? 'hide' : 'xray'; app.saveSettings?.(); this._t = 1; this._renderWidget(); },
      }, (app.settings.roofMode || 'xray') === 'xray' ? '🫧' : '🏠'),
      ...Array.from({ length: max + 1 }, (_, L) => h('button.mini' + (this.manual === L ? '.active' : ''), { title: 'Cortar tudo acima de: ' + name(L), onclick: () => set(L) }, L === 0 ? 'T' : String(L))),
    );
  }
}

export function install(app) {
  const lm = new LevelManager(app);
  app.levels = lm;
  app.scenes.handlesRoofHidden = true;
  app.frameHooks.push(dt => lm.frame(dt));
  // V5 (28): escada como terreno — dentro da escada o chão é o degrau (os degraus são maciços até o chão): vale quando
  // o raio começa dentro de um degrau (arrasto rápido), com a escada escondida ("só sombra") e para pousos/quedas.
  // Escada de outro andar (base bem acima do chão achado) não conta. Sem "E — subir": anda-se por ela.
  app.scenes.heightHooks?.push((x, z, fromY, y) => {
    const list = lm.stairsList();
    for (let i = 0; i < list.length; i++) {
      const S = list[i];
      if (S.virtual) continue;
      const top = lm.stepHeightAt(S, x, z);
      if (top != null && top > y + 0.001 && S.y <= y + 0.6) y = top;
    }
    return y;
  });
  // Arrastando/andando encostado numa parede no andar de cima: o ponto pedido pode estar do outro lado da parede (no
  // chão lá embaixo) enquanto a colisão segura o token deste lado — a altura passa a ser a de onde ele vai ficar (não
  // "cai" pelo piso nem entra no degrau). Só quando a altura achada é bem mais baixa (queda) e há colisão no caminho.
  let guard = false;
  app.scenes.heightHooks?.push((x, z, fromY, y, excludeId) => {
    if (guard || !excludeId || y > fromY - 1.2) return y;
    const v = app.scenes.view(excludeId);
    if (!v?.displayPos || v.e?.kind !== 'token' || !app.physics?.collides?.(v.e)) return y;
    const p = v.displayPos;
    if (Math.hypot(x - p.x, z - p.z) < 0.02) return y;
    const r = app.physics.constrain(v.e, [p.x, p.y, p.z], [x, y, z]);
    if (!r.blocked && Math.hypot(r.pos[0] - x, r.pos[2] - z) < 0.02) return y;
    guard = true;
    try { return app.scenes.surfaceHeightAt(r.pos[0], r.pos[2], fromY, excludeId); } finally { guard = false; }
  });
  // menu: subir/descer escada
  app.contextMenuProviders.push(({ entity }) => {
    if (!isStairs(entity)) return null;
    const near = lm.nearbyToken(entity);
    const ends = stairEnds(entity);
    const items = [];
    if (near) items.push({ icon: '🪜', label: `${near.up ? 'Subir' : 'Descer'} a escada — ${near.v.e.name || 'token'}`, action: () => lm.climb(entity) });
    else items.push({ icon: '🪜', label: 'Subir/descer (aproxime seu token)', action: () => lm.climb(entity) });
    if (app.store.isGM) items.push({ icon: '🎯', label: `Ver ${ends.to === 0 ? 'térreo' : ends.to + 'º andar'}`, action: () => { lm.manual = ends.to; lm._renderWidget(); app.cameras.focusOn(ends.top); } });
    return items;
  });
  // duplo clique na escada também sobe/desce
  const openEntity = app.openEntity.bind(app);
  app.openEntity = e => (isStairs(e) ? lm.climb(e) : openEntity(e));
  // inicializa o seletor quando a cena carregar
  setTimeout(() => lm._renderWidget(), 0);
}
