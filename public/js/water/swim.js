// Nado: tokens em água funda ficam na pose 'swim' boiando na superfície.
//  - Tabuleiro (mouse): quem soltou/moveu o token corrige a altura (boia ou afunda até o leito ao
//    vadear) e a pose; o anfitrião do mestre corrige tokens parados (água criada/apagada embaixo deles).
//  - 3ª pessoa (followHooks, primeiro da fila): velocidade de nado, correnteza arrasta, não anda no
//    fundo; Ctrl/agachar mergulha, Espaço/pular sobe; sai da água subindo margens de até ~1,7 m.
//  - Visual (todos os clientes, local): balanço com as ondas, anéis na superfície, respingo ao cair.
import { registerTokenAddon } from '../engine/entities/tokenView.js';
import { WaterWorld, GROUND_Y } from './world.js';
import { swimSkill, swimSpeedMul, sinkRate } from './breath.js';

const r3 = n => Math.round(n * 1000) / 1000;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const seedOf = id => { let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) % 9973; return h / 9973 * 6.283; };

export function installSwim(app, world, fx) {
  const st = app.store;
  const writing = new Set();
  const send = (type, payload) => app.socket.request(type, payload).catch(() => null);
  const busy = e => !!(e.vehicleId || e.mountId || e.seat || e.carriedBy || e.concealed);
  // V5 (S): quão bem nada — o valor do mestre (token.swim) ou, sem ele, o Atletismo da ficha (bônus d20 → 0..100)
  const skillOf = e => {
    if (Number.isFinite(Number(e?.swim)) && e.swim !== null && e.swim !== '') return swimSkill(e);
    try { const r = app.rules?.skill?.(e.id, 'athletics'); if (r && Number.isFinite(r.mod)) return Math.max(10, Math.min(95, 50 + r.mod * 5)); } catch { }
    return 50;
  };
  /** Mergulho máximo (m) numa água: até o fundo, sem atravessar o leito. */
  const maxDiveOf = tw => Math.max(0, tw.depth - tw.h * 0.74 - 0.25);
  /** Altura de quem boia/mergulha: quem não sabe nadar afunda até a cabeça (afoga no tabuleiro se ninguém ajudar). */
  const swimY = (e, tw) => {
    const k = skillOf(e);
    const sink = k < 12 ? 0.38 : k < 35 ? 0.1 : 0;
    return tw.floatY - Math.min(maxDiveOf(tw), Math.max(sink, Number(e.dive) || 0));
  };

  /** Ajusta altura e pose de um token parado conforme a água (sem entrar no Ctrl+Z). */
  function settle(e) {
    if (!e || e.kind !== 'token' || writing.has(e.id) || busy(e)) return false;
    const [x, y, z] = e.position;
    const tw = world.tokenWater(e, x, z, y);
    let ty = y;
    let pose = e.pose || '';
    if (tw?.swim) { ty = swimY(e, tw); pose = 'swim'; }
    else {
      if (pose === 'swim') pose = '';
      if (tw && Math.abs(tw.floorY - y) > 0.03 && tw.floorY < y + 0.3) ty = tw.floorY; // vadeando: pés no leito
      else if (!tw && y < GROUND_Y - 0.1) ty = app.scenes.surfaceHeightAt(x, z, Math.max(y, GROUND_Y) + 2, e.id);
    }
    const move = Math.abs(ty - y) > 0.03;
    const poseCh = pose !== (e.pose || '');
    if (!move && !poseCh) return false;
    writing.add(e.id);
    const sid = st.viewSceneId;
    (async () => {
      if (move) {
        const r = await send('token.move', { sceneId: sid, id: e.id, position: [r3(x), r3(ty), r3(z)], facing: e.facing });
        if (r === null) await send('entity.update', { sceneId: sid, id: e.id, changes: { position: [r3(x), r3(ty), r3(z)] } });
      }
      if (poseCh) await send('entity.update', { sceneId: sid, id: e.id, changes: { pose: pose || null } });
      writing.delete(e.id);
    })();
    return true;
  }

  const followed = id => app.cameras.mode === 'follow' && app.cameras.followTarget?.e?.id === id;

  // ---- tabuleiro: token solto/movido por MIM → acomoda na água
  st.on('entity.updated', (sid, e, changes, msg) => {
    if (sid !== st.viewSceneId || e?.kind !== 'token' || !changes || !('position' in changes)) return;
    if (msg?.by !== st.user.id || followed(e.id)) return;
    const v = app.scenes.view(e.id);
    if (v?.dragging) return;
    setTimeout(() => { const cur = st.entity(e.id); if (cur && !app.scenes.view(e.id)?.dragging) settle(cur); }, 40);
  });

  // ---- anfitrião do mestre: tokens parados (água criada/removida embaixo deles)
  let acc = 0;
  app.frameHooks.push(dt => {
    if ((acc += dt) < 1.5) return;
    acc = 0;
    if (!st.isAutomationHost) return;
    const now = app.engine.elapsed;
    for (const v of app.scenes.tokens()) {
      const e = v.e;
      if (v.dragging || v.fall || now - v.lastMoveTime < 3 || followed(e.id)) continue;
      if (e.pose !== 'swim' && e.position[1] > GROUND_Y - 0.1 && !world.query(e.position[0], e.position[2], e.position[1])) continue;
      settle(e);
    }
  });

  // ---- 3ª pessoa: nado (primeiro gancho: assume o controle quando está fundo)
  const followHook = ctx => {
    const v = ctx.view, e = v.e;
    if (busy(e)) return;
    // V7-Q: os ganchos rodam para o último token seguido mesmo com a câmera orbital — aí quem mexe nele é o tabuleiro
    // (arrasto/movimento animado): o nado da 3ª pessoa não assume (antes, um token levado de uma margem à outra passava
    // "por baixo" da ponte na animação e o gancho o jogava na água no meio do caminho)
    if (app.cameras.mode !== 'follow') return;
    // nem durante a animação de um movimento gravado (mestre levou o token de um lugar a outro): só quem anda/nada
    if (!v.dragging && !v._wst?.fSwim && v.displayPos.distanceToSquared(v.targetPos) > 0.01) return;
    const s = v._wst || (v._wst = { seed: seedOf(e.id) });
    const p = v.displayPos;
    const tw = world.tokenWater(e, p.x, p.z, p.y);
    const wasSwim = !!s.fSwim;
    const deep = tw && (tw.swim || (wasSwim && tw.depth >= tw.h * 0.55));
    if (!deep) {
      if (wasSwim) {
        s.fSwim = false; s.dive = 0;
        if (e.pose === 'swim' || e.dive) send('entity.update', { sceneId: st.viewSceneId, id: e.id, changes: { pose: null, dive: null } });
      }
      if (tw && tw.depth > 0.12 && ctx.dir) {
        // vadeando: mais lento e com os pés no leito
        ctx.speed *= tw.depth > tw.h * 0.3 ? 0.6 : 0.85;
        const dir = ctx.dir, sp = ctx.speed, dt = ctx.dt;
        ctx.yFn = y => {
          const tx = p.x + dir.x * sp * dt, tz = p.z + dir.z * sp * dt;
          const q = world.query(tx, tz, y);
          return q ? world.floorAt(y, q.info) : y;
        };
      }
      return;
    }
    ctx.handled = true;
    s.fSwim = true;
    const dt = ctx.dt, dir = ctx.dir;
    const K = app.keys;
    const diving = K?.isDown?.('move.crouch'), rising = K?.isDown?.('move.jump');
    const maxDive = maxDiveOf(tw);
    // V5 (S): perícia de natação — velocidade e flutuação; parado, quem nada bem fica na profundidade (sobe
    // devagar) e quem nada mal afunda se não bater as pernas (Espaço)
    const skill = skillOf(e);
    if (s.dive === undefined) s.dive = Math.max(0, Number(e.dive) || 0);
    const idle = sinkRate(skill) > 0 ? sinkRate(skill) : -0.12;
    s.dive = clamp((s.dive || 0) + (diving ? 1.3 : rising ? -2.2 * Math.max(0.35, swimSpeedMul(skill) / 1.45) : idle) * dt, 0, maxDive);
    const speed = (ctx.run ? 2.6 : 1.5) * swimSpeedMul(skill) * (s.dive > 0.3 ? 0.85 : 1);
    // mergulho sincronizado (o anfitrião do mestre e os outros clientes não puxam o token de volta à superfície)
    const sd = Math.round(s.dive * 4) / 4;
    if (Math.abs(sd - (Number(e.dive) || 0)) >= 0.25 && (!s.diveAt || app.engine.elapsed - s.diveAt > 0.6)) {
      s.diveAt = app.engine.elapsed;
      send('entity.update', { sceneId: st.viewSceneId, id: e.id, changes: { dive: sd > 0 ? sd : null } });
    }
    let tx = p.x, tz = p.z, ty = tw.floatY - s.dive;
    if (dir) { tx += dir.x * speed * dt; tz += dir.z * speed * dt; }
    tx += tw.info.flow[0] * 0.55 * dt; tz += tw.info.flow[1] * 0.55 * dt; // correnteza arrasta
    if (tx !== p.x || tz !== p.z) {
      const tw2 = world.tokenWater(e, tx, tz, p.y);
      if (!tw2) {
        // terra/margem: sobe se não for alto demais
        const land = app.scenes.surfaceHeightAt(tx, tz, p.y + 1.9, e.id);
        if (land - p.y > 1.75) { tx = p.x; tz = p.z; } else ty = land;
      } else if (!tw2.swim) ty = tw2.floorY;
      else ty = tw2.floatY - Math.min(s.dive, maxDiveOf(tw2));
      const { pos } = app.physics.constrain(e, [p.x, p.y, p.z], [tx, ty, tz]);
      tx = pos[0]; tz = pos[2];
    }
    const ny = p.y + (ty - p.y) * Math.min(1, dt * (ty > p.y + 0.4 ? 10 : 5));
    const moved = Math.abs(tx - p.x) + Math.abs(tz - p.z) > 1e-4 || Math.abs(ny - p.y) > 1e-3;
    if (moved) {
      v.dragging = true;
      v.displayPos.set(tx, ny, tz);
      v.targetPos.copy(v.displayPos);
      if (dir) e.facing = Math.atan2(dir.z, dir.x);
      if (dir) v.lastMoveTime = app.engine.elapsed;
      ctx.interaction?.sendDrag?.(e.id, [tx, ny, tz], e.facing);
      clearTimeout(s.commit);
      s.commit = setTimeout(() => {
        v.dragging = false;
        st.moveToken(e.id, v.displayPos.toArray().map(r3), e.facing).catch(() => { });
      }, 300);
      // V5 (S): subindo/afundando devagar o token nunca "para" — grava a posição a cada 0,7 s (o servidor calcula o
      // fôlego pela altura da cabeça e os outros clientes/anfitrião veem a profundidade certa)
      const now = app.engine.elapsed;
      if (!s.lastCommit || now - s.lastCommit > 0.7) { s.lastCommit = now; app.socket.request('token.move', { sceneId: st.viewSceneId, id: e.id, position: v.displayPos.toArray().map(r3), facing: e.facing }).catch(() => { }); }
    }
    if (e.pose !== 'swim' && (!s.poseAt || app.engine.elapsed - s.poseAt > 1.5)) {
      s.poseAt = app.engine.elapsed;
      send('entity.update', { sceneId: st.viewSceneId, id: e.id, changes: { pose: 'swim' } });
    }
  };
  app.interaction.followHooks.unshift(followHook);

  // ---- visual de todos os tokens (local, determinístico pelas posições)
  const cam = app.engine.camera;
  registerTokenAddon({
    tick(v, dt, t) {
      const e = v.e;
      const s = v._wst || (v._wst = { seed: seedOf(e.id) });
      // (o pré-passe de profundidade do núcleo respeita o alphaTest dos billboards: o token aparece debaixo d'água)
      const p = v.displayPos;
      s.acc = (s.acc || 0) + dt;
      if (s.acc > 0.12 || s.qx === undefined || Math.abs(p.x - s.qx) + Math.abs(p.z - s.qz) > 0.3) {
        s.acc = 0; s.qx = p.x; s.qz = p.z;
        s.q = world.query(p.x, p.z, p.y);
      }
      const q = s.q;
      const h = WaterWorld.heightOf(e);
      const level = q ? q.info.level : 0;
      const submerged = !!q && p.y < level - 0.06 && !v.hovering;
      const swimming = !!q && !busy(e) && (e.pose === 'swim' || p.y < level - h * 0.66) && p.y > level - Math.max(q.info.bed, h) - 1.5;
      s.swimming = swimming;
      const near = v.root.visible && cam.position.distanceToSquared(p) < 60 * 60;
      // respingo ao entrar na água (queda = respingo grande; andando = pequeno)
      const vy = (p.y - (s.prevY ?? p.y)) / Math.max(dt, 1e-3);
      if (submerged && !s.inWater && s.prevY !== undefined && near) {
        const k = clamp(-vy / 4.5, 0.25, 1.6);
        const y = level + world.wave(q.e, p.x, p.z).y;
        fx.splash(p.x, y, p.z, k, q.e);
        app.audio?.playOneShot('step-water', { position: [p.x, y, p.z], volume: Math.min(1, 0.45 + k * 0.4) });
        if (k > 0.8) setTimeout(() => app.audio?.playOneShot('step-water', { position: [p.x, y, p.z], volume: 0.7 }), 90);
        app.water?._onEnterWater?.(v, k);
      }
      s.inWater = submerged;
      s.prevY = p.y;
      const moving = t - v.lastMoveTime < 0.35;
      // boiando: balança com a onda + anéis
      if (swimming && !v.fall && Math.abs(p.y - (level - h * 0.74)) < 0.6) {
        const w = world.wave(q.e, p.x, p.z);
        v.root.position.y += w.y + Math.sin(t * 2.2 + s.seed) * 0.035;
        v.root.rotation.z = Math.sin(t * 1.6 + s.seed) * 0.06;
        s.rot = true;
      } else if (s.rot) { v.root.rotation.z = 0; s.rot = false; }
      if (submerged && near) {
        s.ringT = (s.ringT || 0) - dt;
        if (s.ringT <= 0) {
          fx.ring(p.x, level, p.z, { water: q.e, r0: swimming ? 0.35 : 0.2, r1: moving ? 1.4 : 0.9, dur: 1.5, alpha: swimming ? 0.4 : 0.3 });
          s.ringT = moving ? 0.42 : (swimming ? 1.2 : 2.5);
        }
      }
    },
    anim(v, want, { dead }) {
      if (dead) return null;
      return v._wst?.swimming ? 'swim' : null;
    },
    dispose(v) { if (v._wst?.commit) clearTimeout(v._wst.commit); },
  });

  /** Tabuleiro: mergulhar/subir `dm` metros (dono ou mestre) — grava token.dive e acomoda a altura. */
  async function dive(id, dm) {
    const e = st.entity(id);
    if (!e) return;
    const tw = world.tokenWater(e, e.position[0], e.position[2], e.position[1]);
    if (!tw?.swim) { app.toast?.('Precisa estar nadando em água funda.', 'info'); return; }
    const next = dm === null ? 0 : clamp((Number(e.dive) || 0) + dm, 0, maxDiveOf(tw));
    await app.socket.request('entity.update', { sceneId: st.viewSceneId, id, changes: { dive: next > 0.05 ? Math.round(next * 100) / 100 : null } }).catch(err => app.toast?.(err.message, 'error'));
    setTimeout(() => { const cur = st.entity(id); if (cur) settle(cur); }, 60);
  }

  return {
    settle, dive, skillOf, maxDiveOf,
    isSwimming(ref) {
      const v = typeof ref === 'string' ? app.scenes.view(ref) : ref;
      return !!v?._wst?.swimming;
    },
  };
}
