// V5 (pacote N) — necessidades e estados no cliente: corpo do token (animação composta no boneco/PNG, camada de
// transformação no token comum), expressão, animações de uma vez (espirro, tosse, bocejo…) no mesmo instante para
// todos (relógio do servidor), gotas de sangue, velocidade em 3ª pessoa, efeito de tela do MEU token e avisos.
// Nada aloca por quadro: os modificadores de cada token são recalculados só quando o token/a mesa mudam.
import * as THREE from 'three';
import { registerTokenAddon } from '../engine/entities/tokenView.js';
import { condAnimName } from '../characters/conditionAnims.js';
import { showBubble } from '../actions/poses.js';
import { B } from '../actions/util.js';
import { needsCfg } from './registry.js';
import { bodyMods, modsCode } from './states.js';

const KEYS = /^(needs|states|needsOn|needsOff)(\.|$)/;
const SHOT_EMOJI = { sneeze: '🤧', cough: '😷', yawn: '🥱', retch: '🤢', wipe_brow: '😓', growl: '🍽️' };
const _cam = new THREE.Vector3(), _toCam = new THREE.Vector3(), _right = new THREE.Vector3(), _q = new THREE.Quaternion();
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };

export function installNeedsClient(app) {
  const st = app.store;
  let cfg = needsCfg(st.state?.settings);
  const refresh = view => {
    const e = view?.e;
    if (!e) return;
    const N = view._nd || (view._nd = { mods: null, code: '', jerk: 0, last: null, dripT: 0, shotsKey: '' });
    N.mods = bodyMods(cfg, e);
    N.code = modsCode(N.mods);
  };
  const refreshAll = () => { for (const v of app.scenes.tokens()) refresh(v); };
  st.on('room', () => { cfg = needsCfg(st.state?.settings); refreshAll(); });
  st.on('load', () => { cfg = needsCfg(st.state?.settings); setTimeout(refreshAll, 0); });

  // ------------------------------------------------------------ animação do boneco/PNG (dollMedia/puppetMedia chamam)
  app.condAnim = (view, anim) => {
    const N = view._nd;
    if (!N || !N.code) return anim;
    const e = view.e;
    if (e.vehicleId || e.mountId || e.climbing) return anim;
    return condAnimName(anim, N.code);
  };

  // ------------------------------------------------------------ camada do token (todos os tipos)
  registerTokenAddon({
    create(view) { refresh(view); },
    update(view, e, changes) { if (!changes || Object.keys(changes).some(k => KEYS.test(k))) refresh(view); },
    tick(view, dt, t, camera) {
      const N = view._nd;
      if (!N || !N.mods) return;
      const e = view.e, M = N.mods;
      if (app.scenes.isDead?.(e)) return;
      // expressão (a camada de poses do pacote B zera a cada quadro; a nossa vem depois)
      if (M.expr && !view.expressionOverride) view.expressionOverride = M.expr;
      const P = view.act;
      const rig = !!(view.custom?.controller?.isDoll || view.custom?.controller?.isPuppet);
      // animações de uma vez sincronizadas pelo relógio do servidor (cada token no seu ritmo)
      if (M.shots.length) {
        const now = (app.socket.serverNow?.() ?? Date.now()) / 1000;
        for (let i = 0; i < M.shots.length; i++) {
          const sh = M.shots[i];
          const per = sh[1], ph = hash(e.id + sh[0]) * per;
          const slot = Math.floor((now + ph) / per);
          const key = sh[0];
          if (N.slots?.[key] === undefined) { (N.slots ||= {})[key] = slot; continue; }
          if (N.slots[key] === slot) continue;
          N.slots[key] = slot;
          const still = !e.pose && (!P || P.speed < 0.3) && !e.vehicleId && !e.mountId && !e.climbing && !e.social && !e.bath?.act; // V5 (Q1): não interrompe urinar/vomitar
          if (rig && still) { try { view.custom.controller.play?.(key, { src: 'needs' }); } catch { } }
          else if (!rig && still) N.jerk = 1;
          if (SHOT_EMOJI[key] && (!rig || !still || key === 'growl')) showBubble(view, SHOT_EMOJI[key], 1.6);
          break;
        }
      }
      // gotas de sangue (sangrando) — locais, sem rede
      if (M.drip && app.blood?._drops && !app.settings?.destrHideBlood && view.root.visible) {
        N.dripT -= dt;
        if (N.dripT <= 0) {
          N.dripT = 0.55 + Math.random() * 0.7 - Math.min(0.3, (P?.speed || 0) * 0.08);
          const p = view.displayPos;
          const h = e.size?.[1] ?? 1.6;
          app.blood._drops.add(new THREE.Vector3(p.x + (Math.random() - 0.5) * 0.18, p.y + h * (0.42 + Math.random() * 0.12), p.z + (Math.random() - 0.5) * 0.18), new THREE.Vector3((Math.random() - 0.5) * 0.3, -0.2, (Math.random() - 0.5) * 0.3), 1.2, 0.012 + Math.random() * 0.01, p.y + 0.01);
        }
      }
      // token comum (imagem/spritesheet/modelo): o corpo é a transformação do grupo da pose (pacote B)
      if (rig || !P?.group || B.carriers.has(e.id) || e.vehicleId || e.mountId || P.lie > 0.1) return;
      const g = P.group;
      camera.getWorldPosition(_cam);
      _toCam.set(_cam.x - view.displayPos.x, 0, _cam.z - view.displayPos.z);
      if (_toCam.lengthSq() < 1e-4) _toCam.set(0, 0, 1);
      _toCam.normalize();
      _right.set(_toCam.z, 0, -_toCam.x);
      const moving = (P.speed || 0) > 0.3;
      const h = e.size?.[1] ?? 1.6;
      let roll = 0, lean = 0, dy = 0, dx = 0;
      if (M.leg === 'limp' || M.leg === 'limp2') {
        const k = M.leg === 'limp2' ? 1 : 0.6;
        if (moving) { const ph = t * (3.2 + P.speed * 0.9); const s = Math.sin(ph); dy -= 0.045 * k * Math.max(0, s) ** 2; roll += 0.08 * k * Math.max(0, -s); }
        else roll += 0.035 * k;
      }
      if (M.leg === 'dizzy') { roll += 0.06 * Math.sin(t * 1.6) + 0.025 * Math.sin(t * 3.7 + 1); dx += 0.03 * Math.sin(t * 1.3); }
      if (M.weak > 0) { lean += 0.08 * M.weak; dy -= 0.02 * M.weak * h; }
      if (M.arms === 'cold') lean += 0.04;
      if (M.shiver > 0) dx += 0.012 * M.shiver * Math.sin(t * 71);
      if (N.jerk > 0) { lean += 0.16 * Math.sin(N.jerk * Math.PI); N.jerk = Math.max(0, N.jerk - dt * 1.6); }
      if (!roll && !lean && !dy && !dx) return;
      if (dy) g.position.y += dy;
      if (dx) { g.position.x += _right.x * dx; g.position.z += _right.z * dx; }
      if (lean) g.quaternion.premultiply(_q.setFromAxisAngle(_right, -lean));
      if (roll) g.quaternion.premultiply(_q.setFromAxisAngle(_toCam, roll));
    },
  });

  // ------------------------------------------------------------ 3ª pessoa: perna ferida, fome, cansaço… andam mais devagar
  app.interaction.followHooks.push(ctx => {
    const M = ctx.view?._nd?.mods;
    if (M && M.speed < 1 && ctx.speed) ctx.speed *= M.speed;
  });

  // ------------------------------------------------------------ avisos e balões do servidor
  app.socket.on('needs.warn', m => {
    if (st.isSpectator) return;
    app.toast(`${m.icon || '⚠️'} ${m.text}`, 'info', 4500);
  });
  app.registerFx('needs.bubble', fx => {
    const v = app.scenes.view(fx.id);
    if (!v) return;
    showBubble(v, fx.emoji || '❗', 2.2);
    if (fx.text) {
      const p = v.displayPos;
      app._playFxLocal?.({ type: 'float', position: [p.x, p.y + (v.e.size?.[1] ?? 1.6) + 0.5, p.z], text: fx.text, color: '#ff6b6b' }, { local: true });
    }
  });

  // ------------------------------------------------------------ efeito de tela do MEU token (tonto, exausto, inanição…)
  let fxKey = '';
  setInterval(() => {
    if (!st.state) return;
    const tok = myFocus(app, { gm: false });
    const fx = !st.isGM && tok ? app.scenes.view(tok.id)?._nd?.mods?.fx || null : null;
    const k = fx ? JSON.stringify(fx) : '';
    if (k === fxKey) return;
    fxKey = k;
    if (fx) app.screenFx?.set?.('needs', fx); else app.screenFx?.clear?.('needs');
  }, 600);

  return { refresh, refreshAll, get cfg() { return cfg; } };
}

/** Token em foco para a HUD: o da 3ª pessoa → o selecionado (que controlo) → o meu (jogador). */
export function myFocus(app, { gm = true } = {}) {
  const st = app.store, it = app.interaction;
  const f = app.cameras?.mode === 'follow' ? app.cameras.followTarget?.e : null;
  if (f && f.kind === 'token' && (it.canControl(f) || (gm && st.isGM))) return st.entity(f.id) || f;
  const sel = it.selectedEntities().filter(e => e.kind === 'token' && (it.canControl(e) || (gm && st.isGM)));
  if (sel.length) return sel[0];
  if (st.isGM || st.isSpectator) return null;
  return st.myTokens?.()[0] || null;
}
