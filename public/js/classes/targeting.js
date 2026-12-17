// Pacote J — seleção de alvos/área no mapa ao lançar uma habilidade.
// Modos: 'tokens' (clique nos tokens; clicar de novo no mesmo alvo manda mais um projétil), 'point' (ponto no
// chão dentro do alcance, com a área desenhada) e 'dir' (direção para cone/linha). Mostra o alcance em volta
// do lançador. Enter confirma, Backspace/botão direito desfaz, Esc cancela. Só visual local (nada sincroniza).
import * as THREE from 'three';
import { h } from '../ui/dom.js';
import { hdr } from './fxcore.js';
import { snowLift } from '../engine/groundCover.js';

let active = null;
export const isTargeting = () => !!active;
export function cancelTargeting() { active?.finish(null); }

/**
 * opts: { casterId, mode, maxPicks, maxDistinct, range, area, shape: 'circle'|'cone'|'line', allowSelf, title, color }
 * → Promise<{ picks: string[], point: number[]|null, dir: number[]|null } | null>
 */
export function pickTargets(app, S, opts) {
  if (active) active.finish(null);
  return new Promise(resolve => {
    const st = app.store, it = app.interaction, canvas = app.engine.canvas;
    const color = new THREE.Color(opts.color || '#b46bff');
    const caster = () => S.base(opts.casterId, st.entity(opts.casterId)?.position);
    const gm = st.isGM;
    const picks = [];
    const marks = new Map(); // id → malha
    const meshes = [];
    const mk = (geo, c, op, ro = 14) => { const m = S.mesh(geo, S._basic(c, { opacity: op }), ro); m.userData.helper = true; meshes.push(m); return m; };
    const rangeRing = opts.range > 0 ? mk(S.geo.thin, hdr(color, 1.5), 0.9) : null;
    let areaMesh = null;
    if (opts.mode === 'point') areaMesh = mk(S.geo.disc, hdr(color, 0.6), 0.25);
    else if (opts.mode === 'dir' && opts.shape === 'cone') areaMesh = mk(S.geo.cone, hdr(color, 0.7), 0.22);
    else if (opts.mode === 'dir') areaMesh = mk(S.geo.flat, hdr(color, 0.7), 0.25);
    const areaRing = opts.mode === 'point' ? mk(S.geo.thin, hdr(color, 2), 0.9) : null;
    const prevSusp = it.suspended;
    it.suspended = true;
    canvas.style.cursor = 'crosshair';

    const counter = h('b');
    const list = h('span.cls-tgt-list');
    const confirmBtn = h('button.primary.mini', { onclick: () => confirm() }, '✔ Confirmar (Enter)');
    const banner = h('div.cls-target-banner',
      h('div', h('span', opts.title || '🎯 Escolha os alvos'), ' ', counter),
      h('div.cls-tgt-hint', opts.mode === 'tokens' ? 'Clique nos tokens (clicar de novo no mesmo alvo manda mais um). Botão direito/Backspace desfaz.' : opts.mode === 'point' ? 'Clique no chão para escolher o ponto.' : 'Aponte e clique para escolher a direção.'),
      list,
      h('div.cls-tgt-actions', opts.mode === 'tokens' ? confirmBtn : null, h('button.mini', { onclick: () => finish(null) }, '✖ Cancelar (Esc)')),
    );
    document.body.appendChild(banner);
    const refresh = () => {
      if (opts.mode === 'tokens') {
        counter.textContent = `${picks.length}/${opts.maxPicks}`;
        const counts = new Map();
        for (const id of picks) counts.set(id, (counts.get(id) || 0) + 1);
        list.textContent = [...counts].map(([id, n]) => `${st.entity(id)?.name || 'alvo'}${n > 1 ? ' ×' + n : ''}`).join(' · ');
        confirmBtn.disabled = !picks.length;
        for (const [id, m] of marks) if (!counts.has(id)) { S.remove(m); marks.delete(id); }
        for (const [id, n] of counts) {
          let m = marks.get(id);
          if (!m) { m = S.mesh(S.geo.ring, S._basic(hdr(color, 3), { opacity: 1 }), 14); marks.set(id, m); }
          m.userData.n = n;
        }
      }
    };
    refresh();

    const ground = ev => {
      const ndc = it.ndc(ev);
      return app.scenes.groundPoint(ndc)?.point || null;
    };
    const inRange = p => { if (!opts.range || gm) return true; const c = caster(); return Math.hypot(p.x - c.x, p.z - c.z) <= opts.range + 0.75; };
    const clampRange = p => { if (!opts.range) return p; const c = caster(); const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz); if (d > opts.range && !gm) { p.x = c.x + dx / d * opts.range; p.z = c.z + dz / d * opts.range; } return p; };
    let hover = null;
    const onMove = ev => { const g = ground(ev); if (g) hover = g.clone(); };
    let down = null;
    const onDown = ev => { if (ev.button === 0) down = { x: ev.clientX, y: ev.clientY }; else if (ev.button === 2) { ev.preventDefault(); undo(); } };
    const onUp = ev => {
      if (ev.button !== 0 || !down) return;
      const moved = Math.hypot(ev.clientX - down.x, ev.clientY - down.y);
      down = null;
      if (moved > 6) return; // arrastou a câmera
      if (opts.mode === 'tokens') {
        const hit = app.scenes.pick(it.ndc(ev), e => e.kind === 'token');
        if (!hit) return;
        const id = hit.entity.id;
        if (id === opts.casterId && !opts.allowSelf) { app.toast('Escolha outro alvo.', 'info', 1500); return; }
        const tp = S.base(id, hit.entity.position);
        if (!inRange(tp)) { app.toast(`Fora do alcance (${opts.range} m).`, 'error', 1800); return; }
        const distinct = new Set(picks);
        if (!distinct.has(id) && distinct.size >= opts.maxDistinct) { app.toast(`No máximo ${opts.maxDistinct} alvo(s) diferentes.`, 'info', 1800); return; }
        if (picks.length >= opts.maxPicks) return;
        picks.push(id);
        refresh();
        if (picks.length >= opts.maxPicks) setTimeout(confirm, 120);
      } else {
        const g = ground(ev);
        if (!g) return;
        if (opts.mode === 'point') { if (!inRange(g) && !gm) { app.toast(`Fora do alcance (${opts.range} m).`, 'error', 1800); return; } finish({ picks: [], point: g.toArray(), dir: null }); }
        else { const c = caster(); const d = new THREE.Vector2(g.x - c.x, g.z - c.z); if (d.lengthSq() < 1e-4) d.set(1, 0); d.normalize(); finish({ picks: [], point: g.toArray(), dir: [d.x, d.y] }); }
      }
    };
    const undo = () => { if (opts.mode === 'tokens' && picks.length) { picks.pop(); refresh(); } else if (!picks.length) finish(null); };
    const onKey = ev => {
      if (ev.key === 'Escape') { ev.stopPropagation(); ev.preventDefault(); finish(null); }
      else if (ev.key === 'Enter') { ev.stopPropagation(); ev.preventDefault(); confirm(); }
      else if (ev.key === 'Backspace' && !/input|textarea/i.test(ev.target?.tagName || '')) { ev.preventDefault(); undo(); }
    };
    const confirm = () => { if (opts.mode === 'tokens' && picks.length) finish({ picks: picks.slice(), point: null, dir: null }); };

    // pré-visualização por quadro
    const tmp = new THREE.Vector3();
    const tick = (dt, t) => {
      const c = caster();
      // V9 (1.4c): anéis/áreas de pré-visualização acima da neve acumulada (snowLift tem cache curto; é barato por quadro)
      if (rangeRing) { rangeRing.position.set(c.x, c.y + 0.06 + snowLift(c.x, c.z, c.y, Math.min(opts.range, 3)), c.z); rangeRing.scale.setScalar(opts.range); }
      if (opts.mode === 'point' && hover) {
        clampRange(tmp.copy(hover));
        areaMesh.position.set(tmp.x, tmp.y + 0.05 + snowLift(tmp.x, tmp.z, tmp.y, opts.area || 1), tmp.z); areaMesh.scale.setScalar(opts.area || 1);
        areaRing.position.copy(areaMesh.position); areaRing.scale.setScalar(opts.area || 1);
        areaRing.userData.mat.opacity = 0.6 + 0.3 * Math.sin(t * 6);
      } else if (opts.mode === 'dir' && hover) {
        const dx = hover.x - c.x, dz = hover.z - c.z, d = Math.hypot(dx, dz) || 1;
        const L = opts.area || 6;
        if (opts.shape === 'cone') {
          areaMesh.position.set(c.x, c.y + 0.3, c.z);
          areaMesh.lookAt(c.x + dx, c.y + 0.3, c.z + dz);
          areaMesh.scale.set(L * 0.5, 0.05, L);
        } else {
          areaMesh.position.set(c.x + dx / d * L / 2, c.y + 0.05 + snowLift(c.x + dx / d * L / 2, c.z + dz / d * L / 2, c.y, 1.5), c.z + dz / d * L / 2);
          areaMesh.rotation.set(0, Math.atan2(dx, dz), 0);
          areaMesh.scale.set(1.5, 1, L);
        }
      }
      for (const [id, m] of marks) {
        const p = S.base(id, st.entity(id)?.position);
        m.position.set(p.x, p.y + 0.06 + snowLift(p.x, p.z, p.y, 0.6), p.z);
        m.scale.setScalar(0.6 + 0.08 * (m.userData.n || 1) + 0.05 * Math.sin(t * 8));
        m.rotation.y = t;
      }
    };
    app.frameHooks.push(tick);

    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerdown', onDown, true);
    canvas.addEventListener('pointerup', onUp, true);
    window.addEventListener('keydown', onKey, true);

    function finish(res) {
      if (!active) return;
      active = null;
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerdown', onDown, true);
      canvas.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('keydown', onKey, true);
      const i = app.frameHooks.indexOf(tick);
      if (i >= 0) app.frameHooks.splice(i, 1);
      for (const m of meshes) S.remove(m);
      for (const m of marks.values()) S.remove(m);
      banner.remove();
      it.suspended = prevSusp;
      canvas.style.cursor = '';
      resolve(res);
    }
    active = { finish };
  });
}
