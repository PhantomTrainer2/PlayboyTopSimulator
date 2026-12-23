// Interações em 3ª pessoa com o token que você controla (seguido pela câmera):
// o objeto mais próximo à frente mostra "F — <ação>" (tecla Interagir, configurável); apertar F faz a ação padrão (abrir porta,
// janela, baú, móvel, alavanca, sentar…) e SEGURAR F abre o menu completo daquele objeto
// (todas as ações possíveis, inclusive as dos módulos). Escadas e veículos usam a mesma tecla.
import * as THREE from 'three';
import { h } from '../ui/dom.js';

const RANGE = 2.1;      // metros
const HOLD_MS = 420;    // segurar E abre o menu

export function install(app) {
  app.interactLabelProviders ||= [];
  const hint = h('div.tp-hint');
  hint.style.display = 'none';
  (app.viewport || document.body).append(hint);
  const pos = new THREE.Vector3(), fwd = new THREE.Vector3(), tmp = new THREE.Vector3();
  let cur = null, t = 0;

  const isVehicle = e => /^(veh|mount):/.test(e?.primitive || '');
  const entityPos = (v, out) => {
    const e = v.e;
    if (e.kind === 'token') return out.copy(v.displayPos).setY(v.displayPos.y + 1);
    if (e.a && e.b) return out.set((e.a[0] + e.b[0]) / 2, (e.bottom || 0) + 1, (e.a[1] + e.b[1]) / 2);
    return v.root.getWorldPosition(out);
  };

  /** Rótulo da ação padrão (módulos primeiro), ou null se não há o que fazer com E. */
  function labelFor(e) {
    for (const fn of app.interactLabelProviders) { try { const l = fn(e); if (l) return l; } catch { } }
    if (e.kind === 'door') return e.state === 'open' ? 'Fechar a porta' : e.state === 'locked' ? 'Porta trancada (segure para opções)' : e.state === 'destroyed' ? null : 'Abrir a porta';
    if (e.kind === 'window') return e.open ? 'Fechar a janela' : 'Abrir a janela';
    if (e.kind === 'prop') {
      const t = e.interact?.type;
      if (t === 'chest') return e.interact.state === 'open' ? 'Fechar o baú' : 'Abrir o baú';
      if (t === 'lever') return 'Puxar a alavanca';
      if (t === 'button') return 'Apertar o botão';
      if (t === 'storage') return `${e.interact.state === 'open' ? 'Fechar' : 'Abrir'} ${(e.name || 'o móvel').toLowerCase()}`;
      if (t === 'shop') return 'Comprar / ver a loja';
      if (t === 'switch') return 'Acender / apagar a luz';
      if (t === 'breaker') return 'Abrir o quadro de luz';
      if (app.interaction.defaultActionFor?.(e, null)) return `Usar: ${e.name || 'objeto'}`;
      return null;
    }
    if (e.kind === 'token') return `${e.name || 'Personagem'} (segure para ações)`;
    return null;
  }

  function runDefault(e, ev) {
    const fn = app.interaction.defaultActionFor?.(e, ev);
    if (fn) { fn(); return; }
    if (['door', 'window'].includes(e.kind) || ['chest', 'lever', 'button', 'storage', 'switch', 'breaker', 'shop'].includes(e.interact?.type)) app.interaction.interactWith(e);
    else openMenu(e);
  }
  app.thirdPerson = { interact: (e, ev) => runDefault(e, ev), labelFor: e => labelFor(e), current: () => cur?.e || null }; // V9 (2.3e): a mira desarmada usa a mesma ação do F

  function openMenu(e) {
    const v = app.scenes.view(e.id);
    if (!v) return;
    entityPos(v, tmp);
    const p = tmp.clone().project(app.engine.camera);
    const r = app.engine.canvas.getBoundingClientRect();
    const x = r.left + (p.x * 0.5 + 0.5) * r.width, y = r.top + (-p.y * 0.5 + 0.5) * r.height;
    app._contextMenu({ entity: e, x: Math.max(r.left + 10, Math.min(x, r.right - 10)), y: Math.max(r.top + 10, Math.min(y, r.bottom - 10)), point: tmp.clone() });
  }

  app.frameHooks.push(dt => {
    t += dt;
    if (t < 0.15) return;
    t = 0;
    cur = null;
    const cams = app.cameras;
    const fv = cams.mode === 'follow' && !cams.spectate ? cams.followTarget : null;
    const stairsShown = document.querySelector('.stairs-hint')?.style.display === '' || document.querySelector('.climb-hint')?.style.display === ''; // V9 (2.2a): o aviso de Escalar (climb.js) só aparece quando o F vai escalar — um aviso só
    // morto (jogador) não interage: sem "E — …" (V5, 80)
    if (!fv || !app.interaction.canControl(fv.e) || stairsShown || fv.e.vehicleId || (fv.e.ride && app.metro?.hinting) || (!app.store.isGM && app.scenes.isDead?.(fv.e))) { hint.style.display = 'none'; return; }
    pos.copy(fv.displayPos);
    const f = fv.e.facing || 0;
    fwd.set(Math.cos(f), 0, Math.sin(f));
    let best = null;
    for (const v of app.scenes.views.values()) {
      const e = v.e;
      if (!e || e.id === fv.e.id || !v.root.visible || !['door', 'window', 'prop', 'token'].includes(e.kind) || isVehicle(e)) continue;
      if (e.kind === 'prop' && e.primitive === 'stairs') continue;
      entityPos(v, tmp);
      const dy = Math.abs(tmp.y - 1 - pos.y);
      if (dy > 1.6) continue;
      tmp.y = pos.y;
      const d = tmp.distanceTo(pos);
      if (d > RANGE) continue;
      const dot = d > 0.01 ? tmp.sub(pos).normalize().dot(fwd) : 1;
      if (dot < -0.1) continue;
      const label = labelFor(e);
      if (!label) continue;
      const score = d - dot * 0.8 + (e.kind === 'token' ? 1.2 : 0);
      if (best && score >= best.score) continue;
      if (app.reach?.blocked(fv.e, e)) continue; // V6 (20): do outro lado da parede/porta fechada — sem "E"
      best = { e, label, score };
    }
    cur = best;
    if (cur) { hint.textContent = `${app.keys?.label('interact') || 'F'} — ${cur.label}`; hint.style.display = ''; }
    else hint.style.display = 'none';
  });

  // E curto = ação padrão; segurar = menu com todas as ações. Outros "E" (escada, veículo) têm prioridade.
  let holdTimer = null, claimed = false, menued = false, target = null;
  app.keys?.on('interact', ev => {
    claimed = false; menued = false; target = cur?.e || null;
    if (!target) return false;
    clearTimeout(holdTimer);
    holdTimer = setTimeout(() => { if (!claimed && target) { menued = true; openMenu(target); } }, HOLD_MS);
    setTimeout(() => { if (ev.defaultPrevented) { claimed = true; clearTimeout(holdTimer); } }, 0);
    return false;
  });
  app.keys?.on('interact', ev => {
    clearTimeout(holdTimer);
    if (!claimed && !menued && target && !ev.defaultPrevented) runDefault(target, ev);
    target = null;
    return false;
  }, { up: true });

  // V5 (17): câmera pelo mouse — uma tecla liga/desliga (ponteiro travado, mover o mouse gira a câmera; Esc solta).
  // Desligada, continua o jeito de antes: segurar o botão direito e arrastar.
  // V7 (1): em 3ª pessoa com o próprio token, Y é a CÂMERA DE MIRA (mods/aim.js: sobre o ombro, retícula, o personagem
  // aponta para onde o mouse olha); câmera livre, veículo, sentado… e o "modo clássico" continuam só girando a câmera.
  const cams = app.cameras;
  app.keys?.register('camera.mouseLook', { label: 'Câmera de mira em 3ª pessoa (liga/desliga ou segure — Ajustes · Esc solta)', keys: ['KeyY'], group: 'Movimento (3ª pessoa)' });
  app.keys?.on('camera.mouseLook', () => {
    if (cams.mode !== 'follow' && cams.mode !== 'free') return false;
    if (app.aim?.onKey?.(true)) return true;
    cams.toggleMouseLook();
    return true;
  });
  app.keys?.on('camera.mouseLook', () => { app.aim?.onKeyUp?.(); return false; }, { up: true });
  const chip = h('button.tp-look', { type: 'button', title: 'Câmera: mover o mouse gira a câmera (sem segurar o botão direito). Esc solta o ponteiro.' });
  Object.assign(chip.style, { position: 'absolute', right: '76px', bottom: '14px', zIndex: 5, padding: '4px 10px', borderRadius: '14px', border: '1px solid rgba(255,255,255,0.25)', background: 'rgba(15,18,26,0.72)', color: '#e8ecf5', font: '12px Inter, sans-serif', cursor: 'pointer', display: 'none' });
  chip.addEventListener('click', ev => { ev.stopPropagation(); if (!app.aim?.onKey?.(true)) cams.toggleMouseLook(); }); // V7 (1): mira
  (app.viewport || document.body).append(chip);
  const keyLbl = () => app.keys?.label('camera.mouseLook') || 'Y';
  const paintChip = () => {
    const show = (cams.mode === 'follow' && !cams.spectate) || cams.mode === 'free';
    chip.style.display = show ? '' : 'none';
    const aiming = !!app.aim?.active;
    chip.textContent = aiming ? `🎯 Mira — Esc solta (${keyLbl()} desliga)` : cams.mouseLook ? `🖱️ Câmera pelo mouse — Esc solta (${keyLbl()} desliga)` : cams.mode === 'follow' && !app.settings?.aimClassic ? `🎯 ${keyLbl()} — mira pelo mouse · botão direito arrasta` : `🖱️ ${keyLbl()} — câmera pelo mouse · botão direito arrasta`;
    chip.style.background = aiming ? 'rgba(160,60,46,0.85)' : cams.mouseLook ? 'rgba(46,92,160,0.85)' : 'rgba(15,18,26,0.72)';
  };
  cams.on?.('mode', paintChip);
  cams.on?.('mouselook', paintChip);
  cams.on?.('aim', paintChip);
  cams.on?.('mouselookerror', () => app.toast?.('🖱️ O navegador não deixou travar o ponteiro — clique na tela e tente de novo.', 'info'));
  paintChip();
}
