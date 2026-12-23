// V9 (3.1): reação dos NPCs, lado do cliente. Desenha o caminho publicado pelo servidor (token.react) pelo relógio da sala e, quando o
// servidor pede ('npc.react.ask'), calcula o caminho com os contornos reais dos objetos. Sem reação em andamento: custo zero por quadro.
import { findRoute, fleeRoute, along, gridOf } from '../shared/npcRoute.js';
import { REACTIONS, isReactor } from '../shared/npcProfiles.js';
import { h, contextMenu } from '../ui/dom.js';
import { synth } from '../actions/util.js';
import { logLimited } from '../core/util.js';

const r3 = n => Math.round(n * 1000) / 1000;

/** Altura do chão ao longo do caminho: corta onde há degrau, buraco, queda ou água; devolve [[x, y, z]…] só com os pontos que mudam a rampa. */
export function groundPath(app, id, R, y0) {
  const out = [], o = {}, n = Math.max(1, Math.ceil(R.len / 0.5)); let y = y0;
  for (let i = 0; i <= n; i++) {
    // V9 (3.1): no 1º 1,3 m o raio parte mais baixo: quem levanta não "sobe" no tampo da própria cadeira (0,48 m cortava a rota)
    along(R, R.len * i / n, o); const g = app.scenes.surfaceHeightAt(o.x, o.z, y + (R.len * i / n < 1.3 ? 0.35 : 0.5), id);
    if (i && (!Number.isFinite(g) || Math.abs(g - y) > 0.45 || app.npcReact?.wet?.(o.x, o.z, g))) break;
    y = i ? g : y0; out.push([r3(o.x), r3(y), r3(o.z)]);
  }
  // os cantos da rota entram exatos; ponto no meio de um trecho reto e de rampa igual sai
  const keep = [], line = (a, b, c) => { const l = Math.hypot(c[0] - a[0], c[2] - a[2]) || 1, k = Math.hypot(b[0] - a[0], b[2] - a[2]) / l; return Math.hypot(a[0] + (c[0] - a[0]) * k - b[0], a[2] + (c[2] - a[2]) * k - b[2]) < 0.01 && Math.abs(a[1] + (c[1] - a[1]) * k - b[1]) < 0.03; };
  for (const p of out) { while (keep.length > 1 && line(keep.at(-2), keep.at(-1), p)) keep.pop(); keep.push(p); }
  return keep.length > 1 ? keep : null;
}

export function install(app) {
  const st = app.store, live = new Map(), o = {}, fail = err => app.toast(err?.message || String(err), 'error');
  const now = () => (app.socket.serverNow ? app.socket.serverNow() : Date.now());

  function sync(e) {
    if (e?.kind !== 'token') return;
    const R = e.react, old = live.get(e.id); if (!R?.pts) { if (old) live.delete(e.id); return; }
    if (old?.n === R.n && old.t0 === R.t0) return;
    const v = app.scenes.view(e.id), pts = R.pts.map(p => [p[0], p[2]]); let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    const L = { n: R.n, t0: R.t0, v: R.v, k: R.k, pts, ys: R.pts.map(p => p[1]), len, off: null, at: 0, save: 0, yell: 0 }; live.set(e.id, L);
    if (v) { const s = Math.min(len, Math.max(0, R.v * (now() - R.t0) / 1000)); along(L, s, o); const p = v.root.position; L.off = [p.x - o.x, p.z - o.z]; if (Math.hypot(...L.off) > 4) L.off = null;
      // V9 (3.1): garçom desenhado longe do lugar: o tick dos tokens roda antes deste gancho; sem isto ele piscava no balcão por 1 quadro
      if (Math.hypot(p.x - v.displayPos.x, p.z - v.displayPos.z) > 0.3) v.displayPos.set(p.x, v.displayPos.y, p.z); }
  }
  app.scenes.on('entity.added', sync); app.scenes.on('entity.changed', sync); app.scenes.on('entity.removed', id => live.delete(typeof id === 'string' ? id : id?.id));

  app.frameHooks.push(dt => {
    if (!live.size) return;
    const T = now();
    for (const [id, L] of live) {
      const v = app.scenes.view(id); if (!v || v.dragging) continue;
      const s = Math.max(0, L.v * (T - L.t0) / 1000); along(L, s, o); const y = L.ys[Math.max(0, o.i - 1)] + (L.ys[o.i] - L.ys[Math.max(0, o.i - 1)]) * o.k;
      L.at += dt; const f = L.off && L.at < 0.3 ? 1 - L.at / 0.3 : 0;            // emenda suave com o que estava desenhado (atraso da rede, garçom andando)
      v.displayPos.set(o.x + (f ? L.off[0] * f : 0), y, o.z + (f ? L.off[1] * f : 0)); v.targetPos.copy(v.displayPos); v.lastMoveTime = app.engine.elapsed;
      if (!o.end) v.e.facing = o.heading;
      if ((L.save -= dt) <= 0) { L.save = 0.25; v.e.position = [r3(o.x), r3(y), r3(o.z)]; }   // alcance, menu e câmera leem position
      if (L.k === 'chase' && !o.end && (L.yell -= dt) <= 0) { L.yell = 1.8 + Math.random(); synth(app, 'yell', [o.x, y + 1.6, o.z], 0.9); }
    }
  });

  // ---- caminho pedido pelo servidor (só este cliente responde)
  app.socket.on('npc.react.ask', m => {
    let pts = null;
    try {
      const v = m.sceneId === st.viewSceneId && app.scenes.view(m.id);
      if (v) {
        // V9 (3.1): parte de onde o servidor o pôs (empurrão, motorista que desceu: o desenho ainda desliza até lá);
        // quem está desenhado longe do lugar (garçom no meio do caminho, "andar sem rumo") parte de onde está desenhado
        const off = Math.hypot(v.root.position.x - v.displayPos.x, v.root.position.z - v.displayPos.z) > 0.3, p = off ? v.root.position : v.targetPos, from = [p.x, p.z], y = v.targetPos.y, c = v.e.collider || {}, opt = { y, r: Math.min(0.4, c.radius ?? 0.25), h: c.height ?? 1.7 }, grid = gridOf(app.physics);
        const foe = m.by && app.scenes.view(m.by)?.displayPos, th = foe ? [foe.x, foe.z] : [m.threat[0], m.threat[2]];
        let R = m.mode === 'away' ? fleeRoute(grid, from, th, { ...opt, max: m.max }) : null;
        if (m.mode === 'home') R = findRoute(grid, from, [m.threat[0], m.threat[2]], { ...opt, goalR: 1 });
        if (m.mode === 'to') { const d = Math.hypot(from[0] - th[0], from[1] - th[1]) || 1, stop = [th[0] + (from[0] - th[0]) / d * 0.9, th[1] + (from[1] - th[1]) / d * 0.9]; R = findRoute(grid, from, stop, { ...opt, goalR: 1 }); }
        if (R) pts = groundPath(app, m.id, R, y);
      }
    } catch (err) { logLimited('warn', '[npcReact] rota', err); }
    app.socket.request('npc.react.path', { sceneId: m.sceneId, id: m.id, n: m.n, pts }).catch(() => { });
  });

  app.npcReact = {
    active: id => live.has(id),
    /** Depois do golpe (actions/carry.js strike, engine/actionMode.js applyHit). O servidor decide se e como o NPC reage. */
    provoke(id, by, kind, push = null) {
      const e = st.entity(id); if (!isReactor(e) || !by) return Promise.resolve(null);
      return app.socket.request('npc.provoke', { sceneId: st.viewSceneId, id, by, kind, ...(push ? { push } : {}) }).catch(err => { logLimited('warn', '[npcReact]', err); return null; });
    },
    /** Água funda o bastante para não entrar correndo. */
    wet: (x, z, g) => { try { const w = app.water?.surfaceAt?.(x, z, { y: g + 1 }); return !!w && w.depth > 0.4 && w.y > g; } catch { return false; } },
  };

  // ---- mestre: por token e na mesa
  let ptr = [0, 0]; addEventListener('pointerdown', ev => { ptr = [ev.clientX, ev.clientY]; }, true);
  const set = (e, v) => st.updateEntity(e.id, { npcReact: v }).catch(fail);
  const menu = ({ entity: e }) => {
    if (!st.isGM || e?.kind !== 'token' || e.monster || (e.ownerIds || []).some(u => st.state.users?.[u]?.role === 'player')) return null;
    const cur = e.npcReact || null, mark = v => (cur === v ? '✅ ' : ''), items = [
      { icon: '🎲', label: mark(null) + 'Sortear pelo perfil', action: () => set(e, null) },
      ...Object.entries(REACTIONS).map(([k, l]) => ({ icon: l.split(' ')[0], label: mark(k) + 'Sempre: ' + l.slice(l.indexOf(' ') + 1), action: () => set(e, k) })),
      { icon: '🚫', label: mark('off') + 'Não reage', action: () => set(e, 'off') }];
    const out = [{ icon: '😠', label: 'Reação a agressão…', group: 'Mestre', action: () => setTimeout(() => contextMenu(ptr[0], ptr[1], items), 0) }];
    if (live.has(e.id) || e.react) out.push({ icon: '⏹️', label: 'Parar a reação', group: 'Mestre', action: () => app.socket.request('npc.react.stop', { sceneId: st.viewSceneId, id: e.id }).catch(fail) });
    return out;
  };
  menu.menuGroup = 'Mestre'; app.contextMenuProviders.push(menu);
  app.settingsSections.push({
    title: '😠 Reação dos NPCs a agressões', gm: true,
    render(el) {
      const c = { on: true, damage: true, back: true, ...(st.state.settings.npcReact || {}) }, room = (k, v) => app.socket.request('room.settings', { changes: { ['npcReact.' + k]: v } }).catch(fail);
      const row = (k, label) => h('label.check-row', h('input', { type: 'checkbox', checked: c[k], onchange: ev => room(k, ev.target.checked) }), ' ' + label);
      el.append(row('on', 'NPCs reagem a tapa, soco, empurrão, golpe e tiro (fogem, se assustam, perseguem ou revidam)'), row('damage', 'O contra-ataque tira PV (1d3 por soco, nunca abaixo de 1 PV)'), row('back', 'Depois de se acalmar, o NPC volta ao lugar'),
        h('div.hint', 'Em combate por turnos o NPC só mostra a reação, sem andar nem bater. Monstros, NPCs com dono jogador e os que você acabou de mover não agem sozinhos. Por token: botão direito → Reação a agressão.'));
    },
  });
}
