// Embriaguez (pedido 81 — efeito): `token.drunk` 0..1 é acumulado (e decai) pelo pacote I ao beber. Aqui o efeito
// no corpo, crescente com a embriaguez: andar cambaleando (desvio suave da direção, passo irregular), controles
// trocados de vez em quando (esquerda↔direita, às vezes tudo) e chance de cair (tombo de 2–3 s, levanta sozinho).
// Animação 'drunk' (andar) e 'drunk_fall' (tombo) e expressão 'drunk' — o pacote A desenha; sem elas, a camada de
// pose balança o corpo e deita/levanta. O efeito de tela ('drunk') é aplicado pelo pacote I (app.screenFx).
// V5 (81): o tombo trava o token em TODOS os clientes que o controlam (antes só no que sorteou — o mestre
// sorteava o tombo do token do jogador e o jogador continuava andando "caído"); quem sorteia é só o responsável
// (o jogador dono online; o mestre cuida dos NPCs). Caído de bêbado (≥ 0,95): não anda até ficar abaixo do
// limiar — só o mestre move (o servidor recusa o resto). Embriaguez é só do mestre (V5, 19).
import * as THREE from 'three';
import { B, synth, inVehicle, playerOwners } from './util.js';
import { showBubble } from './poses.js';
import { commitNow } from './movement.js';
import { playLayerAt } from './footsteps.js';

const INV = new Map(); // tokenId → { until, mode: 'lr' | 'all' }
const _cam = new THREE.Vector3();

/** Tombo (todos veem): deita de cara no chão e levanta. */
export function trip(app, id, dur = 2.6) {
  const v = app.scenes.view(id);
  if (!v || B.trips.get(id) > performance.now()) return;
  B.trips.set(id, performance.now() + dur * 1000);
  B.jumps.delete(id);
  stopDrag(app, id);
  if (app.interaction.canControl(v.e)) commitNow(app, v);
  app.playFx({ type: 'act.trip', id, dur });
}

/** Caído de bêbado (≥ 0,95): fica no chão até a embriaguez baixar. */
export const DRUNK_DOWN = 0.95;
export const drunkDown = e => (Number(e?.drunk) || 0) >= DRUNK_DOWN;

/** Solta o arrasto em andamento deste token (o tombo acontece no meio do arrasto no tabuleiro). */
function stopDrag(app, id) {
  const it = app.interaction, d = it.drag;
  if (d?.type !== 'move' || !d.ids?.includes(id)) return;
  it.drag = null;
  it.cameras.controls.enabled = it.cameras.mode === 'orbit' || it.cameras.mode === 'iso';
  try { it._endDrag(d, { clientX: 0, clientY: 0, shiftKey: false, altKey: false, ctrlKey: false }); } catch (err) { console.warn('[ações] tombo', err); }
}

/** Este cliente sorteia os tombos deste token? (o jogador dono online; o mestre, NPCs e tokens de quem saiu) */
function responsible(app, e) {
  const st = app.store;
  if (!app.interaction.canControl(e)) return false;
  if (!st.isGM) return true;
  if (st.ownsEntityStrict?.(e)) return true;
  const users = st.state?.users || {};
  return !playerOwners(app, e).some(u => users[u]?.online);
}

export function installDrunk(app) {
  // 3ª pessoa: cambalear e controles trocados (só no cliente que controla)
  B.hooks.drunkCtx = (v, ctx) => {
    const e = v.e, d = Math.min(1, e.drunk || 0);
    if (d < 0.12 || !ctx.dir || inVehicle(e)) return;
    const t = app.engine.elapsed + (e.id.charCodeAt(e.id.length - 1) || 0);
    const ang = d * (0.55 * Math.sin(t * 1.3) + 0.35 * Math.sin(t * 2.7 + 1.1) + 0.15 * Math.sin(t * 5.3 + 2.0));
    let x = ctx.dir.x, z = ctx.dir.z;
    const inv = INV.get(e.id);
    if (inv && inv.until > performance.now()) {
      if (inv.mode === 'all') { x = -x; z = -z; }
      else {
        app.engine.camera.getWorldDirection(_cam);
        const rx = -_cam.z, rz = _cam.x, l = Math.hypot(rx, rz) || 1;
        const k = (x * rx + z * rz) / l;
        x -= 2 * k * rx / l; z -= 2 * k * rz / l;
      }
    }
    const c = Math.cos(ang), s = Math.sin(ang);
    ctx.dir = new THREE.Vector3(x * c - z * s, 0, x * s + z * c).normalize();
    ctx.speedMul = (ctx.speedMul || 1) * (1 - 0.3 * d) * (1 + 0.18 * d * Math.sin(t * 0.9));
  };

  // a cada ~1 s: começa episódio de controles trocados / chance de tombo (crescentes)
  let acc = 0;
  app.frameHooks.push(dt => {
    if (!app.store.state || (acc += dt) < 1) return;
    acc = 0;
    const now = performance.now();
    for (const v of app.scenes.tokens()) {
      const e = v.e, d = Math.min(1, e.drunk || 0);
      if (d < 0.3 || d >= DRUNK_DOWN || inVehicle(e) || app.scenes.isDead(e) || !responsible(app, e) || e.pose === 'sit' || e.pose === 'lie' || e.pose === 'sleep') continue;
      const follow = app.cameras.mode === 'follow' && app.cameras.followTarget === v;
      const moving = (v.act?.speed || 0) > 0.8;
      if (follow) {
        const inv = INV.get(e.id);
        if ((!inv || inv.until < now) && d > 0.35 && Math.random() < (d - 0.35) * 0.14) {
          const mode = d > 0.75 && Math.random() < 0.35 ? 'all' : 'lr';
          INV.set(e.id, { until: now + 1500 + Math.random() * 2500 * d, mode });
          app.toast(mode === 'all' ? '🥴 Tudo gira… (frente e trás trocados)' : '🥴 Tudo gira… (esquerda e direita trocadas)', 'info', 1800);
        }
      }
      if (moving && !B.jumps.has(e.id) && !B.climbs.has(e.id) && Math.random() < Math.max(0, d - 0.45) ** 2 * 0.5) trip(app, e.id);
    }
  });
  // passos no tabuleiro (arrastando o token bêbado): chance de tombo por passo
  app.scenes.on('actions.step', ({ view }) => {
    const e = view?.e, d = Math.min(1, e?.drunk || 0);
    if (!e || d < 0.45 || d >= DRUNK_DOWN || inVehicle(e) || !responsible(app, e)) return;
    if (app.cameras.mode === 'follow' && app.cameras.followTarget === view) return;
    if (Math.random() < (d - 0.45) ** 2 * 0.12) trip(app, e.id);
  });

  app.registerFx('act.trip', fx => {
    const v = app.scenes.view(fx.id);
    if (!v) return;
    const dur = fx.dur || 2.6;
    B.tripView.set(fx.id, { t: 0, dur });
    // o tombo trava o token para quem o controla aqui também (jogador dono; o mestre continua livre)
    if (!app.store.isGM && app.interaction.canControl(v.e) && !(B.trips.get(fx.id) > performance.now())) {
      B.trips.set(fx.id, performance.now() + dur * 1000);
      B.jumps.delete(fx.id);
      stopDrag(app, fx.id);
    }
    const p = v.displayPos.toArray();
    playLayerAt(app, p, 'scuff', 1.4);
    setTimeout(() => { if (app.scenes.view(fx.id)) { synth(app, 'thud', p, 0.8); app.vfx?.spawn?.('dust-impact', { position: [p[0], p[1] + 0.05, p[2]], scale: 0.4 }); } }, 260);
    showBubble(v, (v.e.drunk || 0) > 0.3 ? '😵‍💫' : '🤕', Math.min(2.4, dur));
  });
}
