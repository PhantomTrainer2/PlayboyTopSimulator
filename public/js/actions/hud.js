// HUD de fôlego (pedido 80): roda verde ao lado do personagem enquanto escala ou recupera o fôlego (amarela e
// vermelha quando acaba, pisca no fim). Mostra também o modo de andar atual quando não é "andar normal".
import * as THREE from 'three';
import { B } from './util.js';
import { staminaOf } from './climb.js';
import { gaitOf, GAITS } from './gait.js';

const _p = new THREE.Vector3();
const CIRC = 2 * Math.PI * 17;

export function installHud(app) {
  const el = document.createElement('div');
  el.className = 'act-stamina';
  Object.assign(el.style, { position: 'fixed', left: '0', top: '0', width: '46px', height: '46px', pointerEvents: 'none', zIndex: '60', display: 'none', transform: 'translate(-50%,-50%)', filter: 'drop-shadow(0 1px 2px rgba(0,0,0,.7))' });
  el.innerHTML = `<svg width="46" height="46" viewBox="0 0 46 46"><circle cx="23" cy="23" r="17" fill="rgba(10,14,12,.45)" stroke="rgba(255,255,255,.18)" stroke-width="6"/><circle class="fg" cx="23" cy="23" r="17" fill="none" stroke="#5be36b" stroke-width="6" stroke-linecap="round" transform="rotate(-90 23 23)" stroke-dasharray="${CIRC}" stroke-dashoffset="0"/></svg>`;
  const fg = el.querySelector('.fg');
  const badge = document.createElement('div');
  badge.className = 'act-gait';
  Object.assign(badge.style, { position: 'fixed', left: '0', top: '0', pointerEvents: 'none', zIndex: '60', display: 'none', transform: 'translate(-50%,0)', font: '600 12px Inter, system-ui, sans-serif', color: '#fff', background: 'rgba(10,12,16,.62)', padding: '2px 8px', borderRadius: '10px', whiteSpace: 'nowrap' });
  document.body.append(el, badge);
  let shown = false, badgeOn = false, lastKey = '';
  app.frameHooks.push(() => {
    if (!app.store.state) return;
    const cams = app.cameras;
    let v = cams.mode === 'follow' ? cams.followTarget : null;
    if (!v || !app.interaction.canControl(v.e)) {
      const sel = app.interaction.selectedEntities?.().find(e => e.kind === 'token' && app.interaction.canControl(e));
      v = sel ? app.scenes.view(sel.id) : null;
    }
    const e = v?.e;
    const s = e ? staminaOf(app, e) : 1;
    const climbing = !!(e && (B.climbs.has(e.id) || e.climbing));
    const wantRing = !!e && (climbing || s < 0.995 || !!B.hooks.exhausted?.(e)) && v.root.visible; // V8 (2.1e): também correndo (fôlego < 1) e exausto
    const g = e ? gaitOf(e) : 'walk';
    const wantBadge = !!e && g !== 'walk' && cams.mode === 'follow' && v.root.visible;
    if (!wantRing && !wantBadge) { if (shown) { el.style.display = 'none'; shown = false; } if (badgeOn) { badge.style.display = 'none'; badgeOn = false; } return; }
    const h = e.size?.[1] ?? 1.7;
    _p.set(v.displayPos.x, v.displayPos.y + h * 0.75, v.displayPos.z).project(app.engine.camera);
    if (_p.z > 1) { el.style.display = 'none'; badge.style.display = 'none'; shown = badgeOn = false; return; }
    const rect = app.engine.canvas.getBoundingClientRect();
    const x = rect.left + (_p.x * 0.5 + 0.5) * rect.width, y = rect.top + (-_p.y * 0.5 + 0.5) * rect.height;
    if (wantRing) {
      if (!shown) { el.style.display = ''; shown = true; }
      el.style.left = `${x + 58}px`; el.style.top = `${y}px`;
      const key = s.toFixed(3);
      if (key !== lastKey) {
        lastKey = key;
        fg.setAttribute('stroke-dashoffset', String(CIRC * (1 - Math.max(0, Math.min(1, s)))));
        fg.setAttribute('stroke', s > 0.5 ? '#5be36b' : s > 0.25 ? '#f2c94c' : '#eb5757');
      }
      el.style.opacity = s < 0.25 ? String(0.55 + 0.45 * Math.abs(Math.sin(performance.now() / 160))) : '1';
    } else if (shown) { el.style.display = 'none'; shown = false; }
    if (wantBadge) {
      if (!badgeOn) { badge.style.display = ''; badgeOn = true; }
      const G = GAITS.find(x => x.id === g);
      const txt = `${G.icon} ${G.label}`;
      if (badge.textContent !== txt) badge.textContent = txt;
      badge.style.left = `${x}px`; badge.style.top = `${y - 70}px`;
    } else if (badgeOn) { badge.style.display = 'none'; badgeOn = false; }
  });
}
