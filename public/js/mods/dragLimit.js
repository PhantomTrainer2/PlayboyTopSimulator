// V7 (12) — jogador arrastando o próprio token no tabuleiro: o token CORRE atrás do mouse, no máximo na velocidade
// de corrida da 3ª pessoa (5,76 m/s, com colisão), em vez de teletransportar até o cursor; ao soltar, termina de
// correr até o ponto (com encaixe na grade, Shift = sem encaixe). O mestre continua instantâneo.
//   - ⚙️ Ajustes → 🏃 Movimento dos jogadores: velocidade máxima (m/s) da mesa, "sem limite" e carregar outros;
//   - menu do token (mestre): 🏃 Velocidade de arrasto deste token (vazio = da mesa, 0 = sem limite).
// O servidor confere (server/mods/moveLimit.js): posição mais rápida que o permitido é limitada.
import * as THREE from 'three';
import { h, prompt } from '../ui/dom.js';
import { usesStamina, drainStamina, staminaOf, exhaustState, isExhausted, runFactor } from '../actions/climb.js'; // V8 (2.1e): correr gasta fôlego
import { carryFactor } from '../actions/skills.js'; // V8 (2.2b)

export const RUN_SPEED = 5.76; // mesma corrida da 3ª pessoa (actions/gait.js)

export function install(app) {
  const st = app.store, it = app.interaction;
  if (!it) return;
  const cfg = () => st.state?.settings?.moveLimit || {};
  /** m/s do jogador neste token (0 = sem limite / mestre). */
  const limitOf = e => {
    if (st.isGM) return 0;
    const c = cfg();
    if (c.off) return 0;
    const own = e?.dragSpeed;
    const v = Number(own != null && own !== '' ? own : (c.speed ?? RUN_SPEED));
    return Number.isFinite(v) && v > 0 ? Math.max(0.5, Math.min(60, v)) : 0;
  };
  const chases = new Map(); // id → { id, d, last:[x,y,z], goal:[x,y,z]|null, released, stuck }

  it.dragChase = (v, d, id, target, bypass) => {
    const lim = limitOf(v.e);
    if (!lim || bypass) return false;
    let c = chases.get(id);
    if (!c || c.d !== d) {
      const o = d.last.get(id) || d.origins.get(id)?.toArray() || v.displayPos.toArray();
      c = { id, d, last: [o[0], o[1], o[2]], goal: null, released: false, stuck: 0 };
      chases.set(id, c);
    }
    c.goal = [target.x, target.y, target.z];
    v.dragging = true;
    return true;
  };
  it.dragChaseEnd = (v, d, id, ev) => {
    const c = chases.get(id);
    if (!c || c.d !== d) return false;
    c.released = true;
    if (c.goal && !ev.shiftKey) { const p = new THREE.Vector3(...c.goal); it.snapPoint(p); c.goal = [p.x, p.y, p.z]; }
    v.dragging = true;
    return true;
  };

  function finish(c, v) {
    chases.delete(c.id);
    const last = c.last;
    let pos = it.physics.depenetrate(v.e, last.slice());
    pos = it.physics.constrain(v.e, last, pos, false).pos;
    const floorY = app.scenes.surfaceHeightAt(pos[0], pos[2], last[1] + 0.3, v.e.id);
    pos = [Math.round(pos[0] * 1000) / 1000, Math.round(floorY * 1000) / 1000, Math.round(pos[2] * 1000) / 1000];
    if (v.e.gravity !== false && it.options?.gravity) v.startFall?.(v.displayPos.y);
    v.dragging = false; v.dragRun = false; v.hovering = false;
    v.targetPos.set(...pos);
    v.lastMoveTime = app.engine.elapsed;
    st.moveToken(v.e.id, pos, v.e.facing).catch(err => { app.toast(err.message, 'error'); });
    app.scenes.playStep?.(pos, v);
  }

  app.frameHooks.push(dt => {
    if (!chases.size) return;
    const step = Math.min(dt, 0.1);
    for (const c of [...chases.values()]) {
      const v = app.scenes.view(c.id);
      if (!v || v.e?.kind !== 'token') { chases.delete(c.id); continue; }
      if (it.drag && it.drag !== c.d && it.drag.ids?.includes(c.id)) { chases.delete(c.id); continue; } // arrastou de novo
      if (!c.goal) { if (c.released) finish(c, v); continue; }
      let lim = limitOf(v.e) || RUN_SPEED;
      // V8 (2.1e): correr atrás do mouse gasta fôlego como na 3ª pessoa — cansado fica mais lento; exausto para (5 s) e depois só caminha
      const stam = usesStamina(app, v.e);
      if (stam) {
        const ex = exhaustState(app, c.id);
        if (ex === 'pant' || isExhausted(app, v.e)) { v.dragRun = false; continue; }
        if (ex === 'walk') lim = Math.min(lim, 2.7);
        else if (lim > 3.6) lim *= runFactor(staminaOf(app, v.e));
      }
      // V8 (2.2b): carregando/arrastando um corpo — mais lento pela Força
      if (v.e.carry?.id) lim *= carryFactor(app, c.id) * (v.e.carry.style === 'drag' ? 0.85 : 1);
      const from = c.last;
      const dx = c.goal[0] - from[0], dz = c.goal[2] - from[2];
      const dist = Math.hypot(dx, dz);
      if (dist < 0.02) { if (c.released) finish(c, v); else v.dragRun = false; continue; }
      const len = Math.min(dist, lim * step);
      const tx = from[0] + dx / dist * len, tz = from[2] + dz / dist * len;
      const surf = app.scenes.surfaceHeightAt(tx, tz, from[1] + it.liftReach(v.e, false), c.id);
      const { pos } = it.physics.constrain(v.e, from, [tx, surf, tz], false);
      const moved = Math.hypot(pos[0] - from[0], pos[2] - from[2]);
      // preso numa parede: ao soltar, para onde está; segurando, espera o mouse mudar
      if (moved < len * 0.1) { c.stuck += dt; if (c.released && c.stuck > 0.35) { finish(c, v); continue; } v.dragRun = false; continue; }
      c.stuck = 0;
      const L = v.e.lift ?? 1;
      const hover = L >= 6 ? (L - 5) * 0.05 : 0;
      v.displayPos.set(pos[0], surf + hover, pos[2]);
      v.targetPos.copy(v.displayPos);
      v.e.facing = Math.atan2(pos[2] - from[2], pos[0] - from[0]);
      c.last = [pos[0], surf, pos[2]];
      c.d.last.set(c.id, c.last);
      v.hovering = hover > 0.05;
      if (stam && moved / step > 3.6) drainStamina(app, c.id, 0.09 * step); // V8 (2.1e): acima de ~3,6 m/s conta como correr
      v.dragRun = true;
      v.dragging = true;
      it.sendDrag(c.id, [pos[0], surf + hover, pos[2]], v.e.facing, v.hovering);
      v.lastMoveTime = app.engine.elapsed;
    }
  });

  // ---------------------------------------------------------------- mestre: ajustes da mesa e por token
  const toastErr = err => app.toast(err?.message || String(err), 'error');
  app.settingsSections.push({
    title: '🏃 Movimento dos jogadores', gm: true,
    render(el) {
      const c = cfg();
      const set = (k, v) => app.socket.request('room.settings', { changes: { ['moveLimit.' + k]: v } }).catch(toastErr);
      const val = h('span.hint', `${(c.speed ?? RUN_SPEED).toFixed(1).replace('.', ',')} m/s`);
      el.append(
        h('div.hint', 'Ao arrastar o próprio token, o jogador corre atrás do mouse (com colisão) em vez de teleportar. O servidor confere. Você (mestre) continua movendo na hora.'),
        h('label.form-row', h('span.form-label', 'Velocidade máxima'), h('input', { type: 'range', min: 1, max: 20, step: 0.25, value: c.speed ?? RUN_SPEED, style: { flex: 1 }, oninput: ev => { val.textContent = `${Number(ev.target.value).toFixed(1).replace('.', ',')} m/s`; }, onchange: ev => set('speed', Number(ev.target.value)) }), val),
        h('div.panel-toolbar', h('button.mini', { onclick: () => { set('speed', RUN_SPEED); val.textContent = '5,8 m/s'; } }, `↺ Corrida da 3ª pessoa (${String(RUN_SPEED).replace('.', ',')} m/s)`)),
        h('label.check-row', h('input', { type: 'checkbox', checked: !!c.off, onchange: ev => set('off', ev.target.checked) }), 'Sem limite (jogadores também movem na hora, como antes)'),
        h('label.check-row', h('input', { type: 'checkbox', checked: !!c.carryOthers, onchange: ev => set('carryOthers', ev.target.checked) }), 'Jogadores podem carregar/agarrar personagens vivos que não são deles'),
        h('div.hint', 'Por token: botão direito no token → 🏃 Velocidade de arrasto.'),
      );
    },
  });
  async function tokenSpeed(e) {
    const ids = it.selectedEntities().filter(x => x.kind === 'token').map(x => x.id);
    const list = ids.includes(e.id) ? ids : [e.id];
    const t = await prompt(`🏃 Velocidade de arrasto (m/s) — ${list.length > 1 ? list.length + ' tokens' : e.name || 'token'}. Vazio = da mesa (${(cfg().speed ?? RUN_SPEED)}), 0 = sem limite`, e.dragSpeed ?? '');
    if (t == null) return;
    const s = String(t).trim().replace(',', '.');
    if (s !== '' && !Number.isFinite(Number(s))) return app.toast('Número inválido.', 'error');
    await app.socket.request('move.tokenSpeed', { sceneId: st.viewSceneId, ids: list, speed: s === '' ? null : Number(s) }).catch(toastErr);
    app.toast(`🏃 ${s === '' ? 'Velocidade da mesa' : Number(s) === 0 ? 'Sem limite' : s + ' m/s'} para ${list.length > 1 ? list.length + ' tokens' : e.name || 'o token'}.`, 'ok');
  }
  const menu = ({ entity: e }) => (st.isGM && e?.kind === 'token' ? [{ icon: '🏃', label: `Velocidade de arrasto${e.dragSpeed != null ? ` (${e.dragSpeed || 'sem limite'})` : ''}…`, group: 'Mestre', action: () => tokenSpeed(e) }] : null);
  menu.menuGroup = 'Mestre';
  app.contextMenuProviders.push(menu);
  app.dragLimit = { limitOf, RUN_SPEED, chases };
}
