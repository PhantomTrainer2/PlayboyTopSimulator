// V9 (2.2e) — ROLAMENTO ladeira abaixo. Flip que falhou, ou queda de ≥ 2 m, num ponto de pouso com inclinação ≥ 20°:
// em vez de ficar parado, o personagem rola morro abaixo (movimento roteirizado local; os outros veem pelo arrasto + o fx 'act.roll'
// que gira o corpo em actions/poses.js) e toma dano: 1d4 a cada 3 m rolados (mín. 1d4 a partir de 1 m, máx. 4d4), somado aos dados da
// queda e aos 2 do flip — o servidor rola e aplica (server/mods/falls.js, cause 'roll').
// Para quando a ladeira fica < 10° e a velocidade < 0,4 m/s, bate em algo, entra na água, ou após 5 s / 15 m; numa borda
// (> 0,9 m de desnível) vira queda de verdade (startFall).
import { B, r3, synth } from './util.js';
import { place, runScript, startFall, commitNow } from './movement.js';
import { showBubble } from './poses.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const MIN_DEG = 20, STOP_DEG = 10, MIN_DROP = 2, MAX_S = 5, MAX_M = 15, EDGE = 0.9, FRICTION = 0.35, G = 9.81, MIN_VEL = 0.4;

/** Inclinação do chão em (x, z) e direção ladeira abaixo (normalizada): { deg, dx, dz }. 4 amostras a ±0,5 m (amostra muito diferente usa o centro). */
export function slopeAt(app, x, y, z, id) {
  const sh = (px, pz) => { const h = app.scenes.surfaceHeightAt(px, pz, y + 1.2, id); return Math.abs(h - y) > 1.2 ? y : h; };
  const c = 0.5, gx = (sh(x + c, z) - sh(x - c, z)) / (2 * c), gz = (sh(x, z + c) - sh(x, z - c)) / (2 * c), g = Math.hypot(gx, gz);
  return { deg: Math.atan(g) * 180 / Math.PI, dx: g > 1e-6 ? -gx / g : 0, dz: g > 1e-6 ? -gz / g : 0 };
}

/** Pouso (gancho de movement.js stepJump): começa o rolamento? true = o rolamento cuida do relatório/dano; false = pouso normal. */
function rollCheck(app, v, { at, drop = 0, flipFail = false, fall = false, hurt = false } = {}) {
  const e = v.e;
  if (!app.interaction.canControl(e) || e.vehicleId || e.mountId || B.scripts.has(e.id) || app.scenes.isDead?.(e)) return false;
  if (!(flipFail || drop >= MIN_DROP)) return false;
  const p = at || v.displayPos.toArray();
  if (app.water?.world?.query(p[0], p[2], p[1])) return false;             // na água: o nado assume
  const sl = slopeAt(app, p[0], p[1], p[2], e.id);
  if (sl.deg < MIN_DEG) return false;
  startRoll(app, v, { at: p, drop, flipFail, fall, hurt, sl });
  return true;
}

function startRoll(app, v, { at, drop, flipFail, fall, hurt, sl }) {
  const e = v.e, id = e.id, body = e;
  clearTimeout(app.interaction._followCommit); clearTimeout(v._actCommit);
  B.suppressStand.add(id);
  let x = at[0], y = at[1], z = at[2];
  let dx = sl.dx, dz = sl.dz, deg = sl.deg, vel = clamp(1.5 + 0.4 * drop, 1.5, 5);
  let dist = 0, chk = 0, edge = false;
  const facing = Math.atan2(dz, dx);
  app.playFx({ type: 'act.roll', id, dur: MAX_S });
  synth(app, 'thud', [x, y, z], 0.4);
  runScript(app, id, {
    noCommit: true,
    update(view, t, dt) {
      if (app.scenes.isDead?.(view.e)) return true;                          // morreu no meio: para de rolar
      dt = Math.min(dt, 0.05);
      if ((chk -= dt) <= 0) { chk = 0.1; const s2 = slopeAt(app, x, y, z, id); deg = s2.deg; if (s2.deg >= 1) { dx = s2.dx; dz = s2.dz; } }
      const th = deg * Math.PI / 180;
      vel = Math.max(0, vel + G * (Math.sin(th) - FRICTION * Math.cos(th)) * dt);
      const step = vel * dt, to = [x + dx * step, y, z + dz * step];
      const ny = app.scenes.surfaceHeightAt(to[0], to[2], y + 0.6, id);
      if (y - ny > EDGE) { edge = true; return true; }                       // borda: vira queda
      const { pos, blocked } = app.physics.constrain(body, [x, y, z], [to[0], ny, to[2]]);
      const mv = Math.hypot(pos[0] - x, pos[2] - z);
      x = pos[0]; z = pos[2]; y = ny; dist += mv;
      place(app, view, x, y, z, facing, true);
      if (blocked && mv < step * 0.3) return true;                           // bateu em algo
      if (app.water?.world?.query(x, z, y)) return true;                     // entrou na água
      return t >= MAX_S || dist >= MAX_M || (deg < STOP_DEG && vel < MIN_VEL) || vel <= 0;
    },
    end(view) {
      app.playFx({ type: 'act.roll', id, dur: 0 });
      if (app.scenes.isDead?.(view.e)) {                                     // morto: sem relatório de queda
        // V9 (F3P-6a): o corpo fica onde parou (antes a vista voltava ao começo da queda)
        if (app.store.isGM) commitNow(app, view);
        else {
          app.socket.request('gore.ragdoll', { sceneId: app.store.viewSceneId, tokenId: id, position: [x, y, z].map(r3), facing: r3(facing) }).catch(() => { });
          view.dragging = false;
        }
        B.suppressStand.delete(id); return;
      }
      const metres = r3(dist);
      const pos = [x, y, z].map(r3);
      if (edge) startFall(app, view, { vx: dx * vel, vz: dz * vel });
      app.socket.request('climb.fall', { sceneId: app.store.viewSceneId, id, cause: 'roll', from: flipFail ? 'flip' : (hurt === 'stamina' || hurt === 'check' ? hurt : 'fall'), height: r3(drop), rolled: metres, position: pos, facing: r3(facing) })
        .then(res => {
          view.dragging = !!B.jumps.has(id);
          if (!res?.ok) { if (!edge) commitNow(app, view); return; }
          const q = view.displayPos;
          app.playFx({ type: 'float', position: [q.x, q.y + 0.9, q.z], text: `-${res.damage}`, color: '#ff4d4d' });
          app.playFx({ type: 'vfx', vfx: 'dust-impact', position: [q.x, q.y + 0.1, q.z], scale: 0.7 });
          showBubble(view, '🤕', 2.2);
        })
        .catch(err => { view.dragging = false; console.warn('[rolamento]', err?.message || err); commitNow(app, view); })
        .finally(() => setTimeout(() => B.suppressStand.delete(id), 900));
    },
  });
}

export function installRoll(app) {
  B.hooks.rollCheck = (v, o) => rollCheck(app, v, o);
  // visível para todos: a camada de pose (actions/poses.js) gira o corpo encolhido enquanto `act.roll` existir
  app.registerFx('act.roll', fx => {
    const v = app.scenes.view(fx.id);
    if (!v?.act) return;
    if (!(fx.dur > 0)) { v.act.roll = null; return; }
    v.act.roll = { t: 0, dur: fx.dur, rate: 9 };
  });
}
