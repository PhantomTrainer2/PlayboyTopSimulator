// V5 (pacote R) — pedidos 82 e 83: morte por cenário e "ragdoll" leve.
//  82: o cenário da morte é gravado no token (deathStyle { k, v }) por quem grava a morte (actions/death.js) e
//      derivado do estado para quem não tem: dentro do veículo (motorista sobre o volante / passageiro tombado),
//      sentado no móvel (morre sentado, cabeça tombada), na cama, na água (boia de bruços), em pé (cai de costas
//      ou de bruços — pela direção do golpe que matou). Boneco/PNG: animações próprias (characters/goreAnims.js) via
//      app.deathAnims(view); imagem comum: pose procedural (actions/poses.js lê app.deathPose) + inclinação no veículo.
//  83: corpo que caiu desliza com física simples (gravidade na rampa, atrito, paredes pelos segmentos, cai de
//      mesas/degraus), gira um pouco, deixa um rastro de sangue, e ao parar o sangue continua jorrando (gotas) e a
//      poça cresce e escorre para o lado mais baixo (decalques do servidor com atraso). Quem matou simula e grava
//      a posição final; os outros clientes simulam o mesmo (mesmo impulso) e só encaixam na posição gravada.
//      Custo: ≤ 3 raycasts de altura por quadro por corpo deslizando, no máximo 3,5 s; nada de malha nova.
import * as THREE from 'three';
import { registerTokenAddon } from '../engine/entities/tokenView.js';
import { goreSettings } from './config.js';
import { DECAL } from '../destruction/rules.js';
import { playSlide, playBodyFall, playGush } from './sounds.js';

const G = 9.8, MU = 0.42, MAX_T = 3.6;
const _q = new THREE.Quaternion(), _n = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _c = new THREE.Vector3(), _r = new THREE.Vector3(), _t = new THREE.Vector3();
const hash = s => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };
const rnd = (a, b) => a + Math.random() * (b - a);

export function installDeathStyles(app) {
  const st = app.store;
  const lastHit = new Map(); // alvo → { from:[x,y,z], t, heavy }
  const rags = new Map();    // tokenId → simulação

  // ------------------------------------------------------------ cenário da morte (82)
  function waterAt(e) {
    const p = e.position;
    try { const s = app.water?.surfaceAt?.(p[0], p[2], { y: p[1] + 1 }); if (s && s.depth > 0.55 && s.y > p[1] - 0.2) return s; } catch { /* sem água */ }
    return null;
  }
  /** Cenário pelo estado atual (sem gravar). */
  function derive(e) {
    if (!e || e.kind !== 'token') return null;
    if (e.vehicleId) {
      const seat = app.vehicles?.manager?.metaOf?.(e.vehicleId)?.seats?.[e.seat ?? 0];
      return { k: seat?.pose === 'drive' ? 'drive' : 'seat' };
    }
    if (e.mountId) return { k: 'seat' };
    const fur = e.furniture;
    if (fur?.id && fur.mode !== 'hide-under' && fur.mode !== 'hide-in') return { k: fur.mode === 'sit' || e.pose === 'sit' ? 'sit' : 'bed', v: hash(e.id) % 2 };
    if (e.pose === 'swim' || waterAt(e)) return { k: 'water' };
    // em pé: golpe pelas costas → de bruços; pela frente → de costas
    const h = lastHit.get(e.id);
    if (h && performance.now() - h.t < 6000) {
      const f = e.facing || 0, dx = e.position[0] - h.from[0], dz = e.position[2] - h.from[2];
      const dl = Math.hypot(dx, dz) || 1;
      return { k: (Math.cos(f) * dx + Math.sin(f) * dz) / dl > 0.25 ? 'prone' : 'back', v: hash(e.id) % 2 };
    }
    return { k: hash(e.id) % 3 === 0 ? 'prone' : 'back', v: hash(e.id) % 2 };
  }
  // gravado vale enquanto ainda faz sentido (cadeira apagada / saiu do veículo → recalcula); o derivado fica fixo
  // enquanto o token estiver morto (não "vira" de bruços para de costas quando o último golpe expira) e evita refazer a
  // consulta de água/veículo a cada quadro
  const sticky = new Map();
  const valid = (e, s) => !(((s.k === 'sit' || s.k === 'bed') && !e.furniture?.id) || ((s.k === 'drive' || s.k === 'seat') && !e.vehicleId && !e.mountId));
  const styleOf = e => {
    if (!e) return null;
    const d = e.deathStyle;
    if (d && typeof d === 'object' && d.k && valid(e, d)) return d;
    let s = sticky.get(e.id);
    if (s && (s.vid !== (e.vehicleId || e.mountId || null) || s.fid !== (e.furniture?.id || null))) s = null;
    if (!s) { s = { ...(derive(e) || { k: 'back' }), vid: e.vehicleId || e.mountId || null, fid: e.furniture?.id || null }; sticky.set(e.id, s); }
    return s;
  };
  const isDead = e => !!e && app.scenes.isDead?.(e);
  let stickyT = 0;
  app.frameHooks.push(dt => {
    if ((stickyT += dt) < 2 || !sticky.size) return;
    stickyT = 0;
    for (const id of [...sticky.keys()]) { const e = st.entity(id); if (!e || !isDead(e)) sticky.delete(id); }
  });

  /** Gravado por quem grava a morte (actions/death.js). */
  app.gore = app.gore || {};
  app.gore.deathStyleFor = e => { const s = derive(e); return s ? { k: s.k, v: s.v ?? 0 } : null; };
  app.gore.deathStyleOf = e => (isDead(e) ? styleOf(e) : null);
  /** Pose para o complemento de poses (imagem comum): 'sit' | 'bed' | 'water' | null. */
  app.deathPose = (view, e = view?.e) => {
    if (!e || !isDead(e)) return null;
    const s = styleOf(e);
    return s?.k === 'sit' || s?.k === 'bed' || s?.k === 'water' ? s.k : null;
  };
  /** Animações do boneco/PNG para a morte deste token. */
  app.deathAnims = view => {
    const e = view?.e;
    if (!e) return null;
    const s = styleOf(e);
    switch (s?.k) {
      case 'sit': return { death: 'death_sit', dead: s.v ? 'dead_sit_back' : 'dead_sit' };
      case 'drive': return { death: 'death_drive', dead: 'dead_drive' };
      case 'seat': return { death: 'death_seat', dead: 'dead_seat' };
      case 'prone': return { death: 'death', dead: 'dead_prone' };
      case 'water': return { death: 'death', dead: 'dead_water' };
      case 'back': return s.v ? { death: 'death', dead: 'dead_sprawl' } : null;
      default: return null;
    }
  };

  // quem bateu por último (direção do tombo e do ragdoll): efeitos de impacto de arma
  const prevWeapon = app.fxHandlers.get('weapon');
  app.registerFx('weapon', (fx, meta) => {
    prevWeapon?.(fx, meta);
    if (fx?.act === 'impact' && fx.targetId && Array.isArray(fx.from)) lastHit.set(fx.targetId, { from: fx.from, t: performance.now(), heavy: (fx.impactFrame || 0) > 0.5 });
  });
  app.gore.noteHit = (targetId, from, heavy = false) => { if (Array.isArray(from)) lastHit.set(targetId, { from, t: performance.now(), heavy }); };

  // ------------------------------------------------------------ morte → impulso do corpo (83)
  const origPlay = app.playFx.bind(app);
  app.playFx = fx => {
    origPlay(fx);
    try {
      if (fx?.type !== 'anim' || fx.name !== 'death' || !fx.tokenId) return;
      const cfg = goreSettings(st.state?.settings);
      if (!cfg.ragdoll || app.gore?.noRagdoll?.has?.(fx.tokenId)) return;
      const e = st.entity(fx.tokenId);
      if (!e || e.vehicleId || e.mountId || e.furniture?.id || e.pose === 'swim' || waterAt(e) || e.bleeds === false && e.ragdoll === false) return;
      const h = lastHit.get(e.id);
      let dx, dz;
      if (h && performance.now() - h.t < 6000) { dx = e.position[0] - h.from[0]; dz = e.position[2] - h.from[2]; }
      else { const f = e.facing || 0; dx = -Math.cos(f); dz = -Math.sin(f); }
      const dl = Math.hypot(dx, dz) || 1;
      const s = (h?.heavy ? 2.6 : 1.7) * rnd(0.85, 1.2);
      app.playFx({ type: 'gore.fall', id: e.id, d: [+(dx / dl).toFixed(3), +(dz / dl).toFixed(3)], s: +s.toFixed(2), w: +rnd(-1.6, 1.6).toFixed(2) });
    } catch (err) { console.warn('[gore] ragdoll', err); }
  };

  app.registerFx('gore.fall', (fx, meta) => {
    const view = app.scenes.view(fx.id);
    if (!view || !Array.isArray(fx.d)) return;
    const e = view.e;
    const p = view.displayPos;
    // V8 (2.3b): ragdoll de VIVO (atropelamento): sai já voando (vy > 0), sem sangue; o motorista (fx.owner) simula e grava o fim.
    // Se a vítima morrer do impacto, o ragdoll de morte não reinicia o arremesso que já está em curso.
    const live = !!fx.live;
    const old = rags.get(fx.id);
    if (!live && old?.live && !old.done) return;
    const vy = live ? Math.max(0, Number(fx.vy) || 0) : 0;
    if (live && Array.isArray(fx.from)) lastHit.set(fx.id, { from: fx.from, t: performance.now(), heavy: true });
    rags.set(fx.id, {
      own: !!meta?.local || (live && !!fx.owner && fx.owner === st.user?.id), live, vid: live ? fx.vid || null : null, start: [e.position[0], e.position[1], e.position[2]], t: live ? 0 : -0.55, // espera o corpo tocar o chão
      p: new THREE.Vector3(p.x, p.y, p.z), v: new THREE.Vector3(fx.d[0] * fx.s, vy, fx.d[1] * fx.s), w: fx.w || 0, face: e.facing || 0,
      air: vy > 0, done: false, hold: 0, dist: 0, lastMark: 0, trail: [], grad: [0, 0], tilt: new THREE.Quaternion(), slid: 0, gushT: 0, gushN: live ? 7 : 0, frame: 0,
    });
  });

  /** Ajuste da grade de altura (raio de baixo para cima a partir de um pouco acima do corpo). */
  let exId = null; // V8 (2.3b): vítima arremessada ignora a superfície do veículo que a atropelou (não "pousa" no capô)
  const ground = (x, z, fromY) => app.scenes.surfaceHeightAt?.(x, z, fromY, exId) ?? 0; // sem o gancho de colisão do token (as paredes são tratadas aqui)

  function step(view, R, dt) {
    const e = view.e, p = R.p, v = R.v;
    R.frame++;
    const gy = ground(p.x, p.z, p.y + 0.6, e.id);
    if (R.air || p.y > gy + 0.05) {
      R.air = true;
      v.y -= G * dt;
      const from = [p.x, p.y, p.z];
      p.addScaledVector(v, dt);
      wall(e, from, p, v, R);
      const g2 = ground(p.x, p.z, from[1] + 0.6, e.id);
      if (p.y <= g2) {
        p.y = g2;
        if (Math.abs(v.y) > 1.6) { playBodyFall(app, p.toArray(), Math.min(1.3, Math.abs(v.y) / 4)); if (!R.live) R.trail.push([p.x, g2, p.z, 0.75, Math.random() * 6.28, DECAL.SPLAT]); }
        v.y = 0; v.x *= 0.55; v.z *= 0.55; R.air = false;
      }
      return;
    }
    p.y = gy;
    // inclinação (a cada 2 quadros): diferenças finitas de altura
    if (R.frame % 2 === 1) {
      const hx = ground(p.x + 0.3, p.z, p.y + 0.6, e.id), hz = ground(p.x, p.z + 0.3, p.y + 0.6, e.id);
      let gx = (hx - gy) / 0.3, gz = (hz - gy) / 0.3;
      // degrau/borda (mais de ~35 cm em 30 cm): não é rampa — descer vira queda, subir vira parede
      if (Math.abs(gx) > 1.2) gx = 0;
      if (Math.abs(gz) > 1.2) gz = 0;
      R.grad[0] = gx; R.grad[1] = gz;
    }
    const [gx, gz] = R.grad;
    const g2 = gx * gx + gz * gz;
    const cosT = 1 / Math.sqrt(1 + g2);
    const sp = Math.hypot(v.x, v.z);
    // parado numa rampa suave (atrito estático) → para
    if (sp < 0.06 && Math.sqrt(g2) < MU * 1.05) { v.set(0, 0, 0); return true; }
    // gravidade ao longo da rampa
    v.x += -G * gx * cosT * cosT * dt;
    v.z += -G * gz * cosT * cosT * dt;
    // atrito (não inverte o sentido)
    const s2 = Math.hypot(v.x, v.z);
    if (s2 > 1e-4) { const dec = Math.min(s2, MU * G * cosT * dt); v.x -= v.x / s2 * dec; v.z -= v.z / s2 * dec; }
    const from = [p.x, p.y, p.z];
    p.x += v.x * dt; p.z += v.z * dt;
    wall(e, from, p, v, R);
    const ny = ground(p.x, p.z, from[1] + 0.6, e.id);
    if (ny < from[1] - 0.12) { p.y = from[1]; R.air = true; v.y = 0; } // borda de mesa/degrau: cai
    else p.y = ny;
    const moved = Math.hypot(p.x - from[0], p.z - from[2]);
    R.dist += moved; R.slid += moved;
    // giro leve e inclinação do corpo pela rampa
    R.w *= Math.max(0, 1 - dt * 1.6);
    R.face += R.w * dt * Math.min(1, s2 / 1.5);
    _n.set(-gx, 1, -gz).normalize();
    R.tilt.setFromUnitVectors(_up, _n);
    // rastro de sangue a cada ~30 cm deslizados
    if (R.dist - R.lastMark > 0.3 && !R.live) {
      R.lastMark = R.dist;
      R.trail.push([p.x, p.y, p.z, rnd(0.45, 0.75), Math.atan2(v.z, v.x), R.trail.length % 3 === 2 ? DECAL.DROPS : DECAL.STREAK]);
      if (R.trail.length % 2 === 1) app.gore?.spurt?.(_c.set(p.x, p.y + 0.25, p.z), _t.set(v.x, 0.6, v.z).normalize(), 0.35);
    }
    return false;
  }

  const nearVehicle = p => {
    const mgr = app.vehicles?.manager;
    if (!mgr) return false;
    for (const id of mgr.ids) { const v = app.scenes.view(id); if (v && Math.abs(v.root.position.x - p.x) < 5 && Math.abs(v.root.position.z - p.z) < 5) return true; }
    return false;
  };
  /** Paredes (segmentos): colisão da cápsula do corpo; bate e perde a velocidade. */
  function wall(e, from, p, v, R = null) {
    // V8 (2.3b): arremessado por um veículo: o casco do veículo (que passa por cima) não prende a vítima — sem parede/colisão enquanto
    // houver um veículo a menos de 5 m; longe dele, as paredes valem normalmente
    if (R?.live && nearVehicle(p)) return;
    try {
      const r = app.physics?.constrain?.({ ...e, kind: 'token', collider: { radius: 0.32, height: 0.5 } }, from, [p.x, p.y, p.z]);
      if (r?.blocked) { p.x = r.pos[0]; p.z = r.pos[2]; v.x *= -0.15; v.z *= -0.15; }
    } catch { /* sem física */ }
  }

  function finish(view, R) {
    R.done = true;
    const e = view.e;
    if (R.slid > 0.25) playSlide(app, R.p.toArray(), Math.min(1, R.slid / 2));
    if (!R.own) return;
    // quem matou grava a posição final + rastro + poça que cresce e escorre para o lado mais baixo
    const [gx, gz] = R.grad;
    const flow = Math.hypot(gx, gz) > 0.05 ? [-gx, -gz] : null;
    if (R.live) { exId = R.vid || null; R.p.y = ground(R.p.x, R.p.z, R.p.y + 0.6); exId = null; } // vivo: a posição gravada é no chão (nunca no ar)
    const msg = { sceneId: st.viewSceneId, tokenId: e.id, position: R.p.toArray().map(n => +n.toFixed(3)), facing: +R.face.toFixed(3), trail: R.trail.slice(0, 24).map(d => d.map((n, i) => (i < 5 ? +n.toFixed(3) : n))), flow };
    app.socket.request('gore.ragdoll', msg).catch(err => console.warn('[gore] ragdoll', err.message));
  }

  registerTokenAddon({
    tick(view, dt) {
      const R = rags.get(view.e?.id);
      if (!R) return;
      const e = view.e;
      if (!R.live && !isDead(e) && R.t > 1) { rags.delete(e.id); return; }
      dt = Math.min(dt, 1 / 30);
      R.t += dt;
      if (R.t > 0 && !R.done) {
        exId = R.vid || null;
        const stop = step(view, R, dt);
        exId = null;
        if (stop || R.t > MAX_T) finish(view, R);
      }
      if (R.t <= 0) return; // ainda caindo (animação do tombo)
      // depois de parar: jorros por ~6 s (só visual) e espera a posição gravada chegar
      if (R.done) {
        R.hold += dt;
        if (R.gushN < 7 && (R.gushT -= dt) <= 0) {
          R.gushT = 0.7 + R.gushN * 0.18; R.gushN++;
          app.gore?.spurt?.(_c.set(R.p.x, R.p.y + 0.3, R.p.z), _t.set(rnd(-0.4, 0.4), 1, rnd(-0.4, 0.4)).normalize(), 0.5 * (1 - R.gushN / 9));
          if (R.gushN === 1) playGush(app, R.p.toArray(), 0.6);
        }
        const moved = Math.hypot(e.position[0] - R.start[0], e.position[2] - R.start[2]) > 0.03 || Math.abs(e.position[1] - R.start[1]) > 0.03;
        if ((moved && R.hold > 0.2) || R.hold > 5) {
          if (R.gushN >= 7 || R.hold > 7) { rags.delete(e.id); return; }
          if (moved) { R.p.set(view.targetPos.x, view.targetPos.y, view.targetPos.z); }
        }
      }
      // aplica: posição e giro (local), inclinação pela rampa no grupo de poses
      view.displayPos.copy(R.p);
      view.root.position.copy(R.p);
      e.facing = R.face;
      const g = view.act?.group;
      if (g && view.act.lie > 0.5) {
        _q.copy(R.tilt);
        g.position.applyQuaternion(_q);
        g.quaternion.premultiply(_q);
      }
    },
    dispose(view) { rags.delete(view.e?.id); },
  });

  // corpo boiando / morto no veículo (imagem comum): ajustes visuais que o complemento de poses não faz
  const floatCache = new Map();
  registerTokenAddon({
    tick(view, dt, t, camera) {
      const e = view.e;
      if (!e || !isDead(e)) return;
      const s = styleOf(e);
      if (s?.k === 'water') {
        let c = floatCache.get(e.id);
        if (!c || t - c.t > 1.5) { const w = waterAt(e); c = { t, y: w ? w.y : null }; floatCache.set(e.id, c); }
        const g = view.act?.group;
        if (g && c.y != null) g.position.y += (c.y - view.displayPos.y) + 0.03 + Math.sin(t * 1.3 + e.id.length) * 0.025;
      } else if ((s?.k === 'drive' || s?.k === 'seat') && !view.custom && view.mesh) {
        // imagem comum no veículo: tomba para a frente e de lado (o veículo não usa o complemento de poses)
        camera.getWorldPosition(_c);
        _r.set(_c.x - view.displayPos.x, 0, _c.z - view.displayPos.z).normalize();
        _t.set(_r.z, 0, -_r.x);
        view.body.quaternion.setFromAxisAngle(_t, s.k === 'drive' ? -0.42 : -0.2);
        _q.setFromAxisAngle(_r, s.k === 'drive' ? 0.12 : 0.3);
        view.body.quaternion.premultiply(_q);
      }
    },
  });

  // a poça da morte espera o fim do deslize (o servidor põe a poça onde o corpo parou)
  const wrapPool = () => {
    const b = app.blood;
    if (!b?.pool || b._goreWrapped) return;
    const orig = b.pool.bind(b);
    b.pool = (id, o = {}) => (rags.has(id) && !o.force ? Promise.resolve(null) : orig(id, o));
    b._goreWrapped = true;
  };
  wrapPool();
  st.on('view.scene', () => { rags.clear(); floatCache.clear(); sticky.clear(); });
  return { rags, styleOf, lastHit, wrapPool };
}
