// V5 (pacote R, pedido 117) — GLORY KILL / Poupar / Desmaiar.
// Quando um golpe de arma (modo ação ou "Atacar este alvo") zeraria o PV do alvo, o alvo NÃO cai: o servidor marca
// token.glory (fase 'choose') e quem bateu vê três botões. GLORY KILL → execução animada conforme o tamanho do alvo
// (config.js: pequeno/médio/grande/enorme, duas ou três variantes cada) — atacante e vítima animados em todos os
// clientes (mesma coreografia), membros arrancados pelo servidor nos instantes certos, jatos de sangue no sentido dos
// cortes, jorros, impact frames e câmera cinematográfica opcional. Poupar → 1 PV e foge. Desmaiar → cai sem sangue.
// O mestre liga/desliga e decide se vale só para jogadores ou para todos (aba 💥 → "Gore em combate").
import * as THREE from 'three';
import { registerTokenAddon } from '../engine/entities/tokenView.js';
import { goreSettings, gloryVariant, sizeClass, SIZE_LABEL, GLORY } from './config.js';
import { sideVector } from './spray.js';
import { killTarget } from '../engine/actionMode.js';
import { playCrack, playStomp, playGlorySlash, playBodyFall, playGush } from './sounds.js';

const _v = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
const ease = k => k * k * (3 - 2 * k);
const sleep = ms => new Promise(r => setTimeout(r, ms));

const CSS = `
.gk-choice { position: fixed; left: 50%; bottom: 120px; transform: translateX(-50%); z-index: 9500; display: flex; flex-direction: column; align-items: center; gap: 10px;
  padding: 14px 18px 12px; border-radius: 16px; background: radial-gradient(ellipse at center, rgba(60,0,0,.92), rgba(12,4,6,.95)); border: 1px solid #7a1218;
  box-shadow: 0 0 40px rgba(160,0,0,.45), 0 12px 30px rgba(0,0,0,.6); color: #f2e3df; font: 14px Inter, system-ui, sans-serif; animation: gk-in .25s ease-out; }
.gk-choice .gk-title { font: 700 20px Georgia, serif; letter-spacing: 3px; text-shadow: 0 0 12px rgba(255,40,40,.7); }
.gk-choice .gk-sub { opacity: .8; font-size: 12px; }
.gk-choice .gk-row { display: flex; gap: 10px; }
.gk-choice button { min-width: 132px; padding: 10px 14px; border-radius: 12px; border: 1px solid #5a1a1e; background: #22161a; color: inherit; font: 700 15px Inter, system-ui, sans-serif; cursor: pointer; }
.gk-choice button.gk-kill { background: linear-gradient(#a3141c, #5e070c); border-color: #ff4d55; letter-spacing: 1px; box-shadow: 0 0 18px rgba(255,40,40,.5); }
.gk-choice button:hover { filter: brightness(1.25); }
.gk-choice .gk-bar { width: 100%; height: 4px; border-radius: 3px; background: #3a1418; overflow: hidden; }
.gk-choice .gk-bar > i { display: block; height: 100%; background: #ff4d55; transition: width .2s linear; }
@keyframes gk-in { from { opacity: 0; transform: translate(-50%, 20px) scale(.92); } to { opacity: 1; transform: translate(-50%, 0) scale(1); } }`;

export function installGlory(app) {
  const st = app.store;
  const sid = () => st.viewSceneId;
  const runs = new Map(); // vítima → coreografia em andamento
  const hold = new Map(); // tokenId → { pos, until } (segura a posição visual até a gravada chegar)
  app.gore = app.gore || {};
  const noRag = (app.gore.noRagdoll ||= new Set());
  if (!document.getElementById('gk-css')) { const s = document.createElement('style'); s.id = 'gk-css'; s.textContent = CSS; document.head.appendChild(s); }

  // alvo marcado para glory (escolha ou execução) e desmaiado não contam como mortos
  const prevDead = app.scenes.isDead.bind(app.scenes);
  app.scenes.isDead = e => !!e && !e.glory && !e.ko && prevDead(e);

  // ------------------------------------------------------------ golpe que zeraria o PV
  async function check(attacker, target, dmg) {
    const cfg = goreSettings(st.state?.settings);
    if (!cfg.glory || target?.kind !== 'token' || attacker?.kind !== 'token' || target.glory || target.ko || app.scenes.isDead(target)) return null;
    if (st.isGM ? cfg.gloryWho !== 'all' : !st.ownsEntity(attacker)) return null;
    const bar = app.scenes.getBars?.(target)?.[0];
    if (!bar || !(bar.max > 0) || bar.value - dmg > 0) return null;
    const r = await app.socket.request('gore.glory.start', { sceneId: sid(), targetId: target.id, attackerId: attacker.id }).catch(() => null);
    if (!r?.ok) return null;
    return { targetId: target.id, attackerId: attacker.id, exp: r.exp, size: r.size };
  }

  let box = null, boxT = null, keyH = null;
  function closeBox() { box?.remove(); box = null; clearInterval(boxT); boxT = null; if (keyH) window.removeEventListener('keydown', keyH, true); keyH = null; }
  function prompt(g) {
    closeBox();
    const t = st.entity(g.targetId), a = st.entity(g.attackerId);
    if (!t) return;
    const total = Math.max(1, g.exp - (app.socket.serverNow?.() ?? Date.now()));
    const bar = document.createElement('i');
    const pick = choice => { closeBox(); choose(g, choice); };
    box = document.createElement('div');
    box.className = 'gk-choice';
    const title = document.createElement('div'); title.className = 'gk-title'; title.textContent = `☠️ ${t.name || 'O alvo'} está à sua mercê`;
    const sub = document.createElement('div'); sub.className = 'gk-sub'; sub.textContent = `${a?.name || ''} · alvo ${SIZE_LABEL[g.size] || ''} · teclas 1 / 2 / 3`;
    const row = document.createElement('div'); row.className = 'gk-row';
    for (const [k, cls, label] of [['glory', 'gk-kill', '💀 GLORY KILL'], ['spare', '', '🏳️ Poupar'], ['faint', '', '💤 Desmaiar']]) {
      const b = document.createElement('button'); if (cls) b.className = cls; b.textContent = label; b.dataset.choice = k;
      b.onclick = () => pick(k);
      row.appendChild(b);
    }
    const bw = document.createElement('div'); bw.className = 'gk-bar'; bw.appendChild(bar);
    box.append(title, sub, row, bw);
    document.body.appendChild(box);
    keyH = ev => { const k = { 1: 'glory', 2: 'spare', 3: 'faint' }[ev.key]; if (k && !/input|textarea/i.test(ev.target?.tagName || '')) { ev.preventDefault(); ev.stopPropagation(); pick(k); } };
    window.addEventListener('keydown', keyH, true);
    boxT = setInterval(() => {
      const left = g.exp - (app.socket.serverNow?.() ?? Date.now());
      bar.style.width = Math.max(0, Math.min(100, left / total * 100)) + '%';
      if (left <= 0 || !st.entity(g.targetId)?.glory) closeBox();
    }, 200);
  }

  /** Pontos da coreografia a partir das posições atuais (todos os clientes calculam igual). */
  function geometry(A, V) {
    const v0 = V.displayPos.clone();
    const a0 = A ? A.displayPos.clone() : v0.clone().add(_v.set(-Math.cos(V.e.facing || 0), 0, -Math.sin(V.e.facing || 0)));
    const dir = _d.set(v0.x - a0.x, 0, v0.z - a0.z);
    if (dir.lengthSq() < 1e-4) dir.set(1, 0, 0);
    dir.normalize();
    const rV = Math.max(0.3, (V.e.size?.[0] ?? 1) * 0.3), hV = V.e.size?.[1] ?? 1.7;
    const at = (k, y = v0.y) => new THREE.Vector3(v0.x + dir.x * k, y, v0.z + dir.z * k);
    return { a0, v0, dir: dir.clone(), hV, front: at(-(rV + 0.55)), under: at(-0.12), back: at(rV + 0.5) };
  }

  async function choose(g, choice) {
    const V = app.scenes.view(g.targetId), A = app.scenes.view(g.attackerId);
    const msg = { sceneId: sid(), targetId: g.targetId, choice };
    try {
      if (choice === 'spare' && V) msg.path = fleePath(V, A);
      if (choice === 'glory' && V) {
        const G = geometry(A, V);
        const size = g.size || sizeClass(V.e, st.actor(V.e.actorId));
        // variante sorteada aqui para calcular o pouso (chute) e o lugar final do atacante
        const list = GLORY[size] || [];
        const v = list[Math.floor(Math.random() * list.length)];
        if (v) {
          msg.variant = v.id;
          let last = 'front';
          for (const s of v.steps) { if (s.go) last = s.go; if (s.leap) last = s.to || 'front'; }
          msg.aEnd = G[last].toArray().map(n => +n.toFixed(3));
          const fly = v.steps.find(s => s.fly);
          if (fly) msg.land = landing(V, G, fly.fly[0]).toArray().map(n => +n.toFixed(3));
        }
      }
      const r = await app.socket.request('gore.glory.choose', msg);
      if (choice === 'glory' && r?.ok) {
        noRag.add(g.targetId);
        setTimeout(() => { killTarget(app, g.targetId, A?.e?.name || '').catch?.(() => { }); setTimeout(() => noRag.delete(g.targetId), 3000); }, Math.round((r.dur || 3) * 1000) + 350);
      }
    } catch (err) { app.toast(err.message, 'error'); }
  }

  function fleePath(V, A) {
    const p = V.displayPos;
    let dx = A ? p.x - A.displayPos.x : Math.cos(V.e.facing || 0), dz = A ? p.z - A.displayPos.z : Math.sin(V.e.facing || 0);
    const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    let best = null;
    for (const ang of [0, 0.5, -0.5, 1.0, -1.0, 1.6, -1.6]) {
      const c = Math.cos(ang), s = Math.sin(ang), fx = dx * c - dz * s, fz = dx * s + dz * c;
      const path = [];
      let from = [p.x, p.y, p.z];
      for (let i = 0; i < 6; i++) {
        const to = [from[0] + fx * 1.2, from[1], from[2] + fz * 1.2];
        let r = { pos: to, blocked: false };
        try { r = app.physics.constrain(V.e, from, to); } catch { /* sem física */ }
        const y = app.scenes.surfaceHeightAt?.(r.pos[0], r.pos[2], from[1] + 0.6, V.e.id) ?? from[1];
        const q = [+r.pos[0].toFixed(3), +y.toFixed(3), +r.pos[2].toFixed(3)];
        if (Math.hypot(q[0] - from[0], q[2] - from[2]) < 0.3) break;
        path.push(q); from = q;
        if (r.blocked) break;
      }
      if (!best || path.length > best.length) best = path;
      if (best.length >= 6) break;
    }
    return best || [];
  }

  function landing(V, G, dist) {
    const from = [G.v0.x, G.v0.y, G.v0.z], to = [G.v0.x + G.dir.x * dist, G.v0.y, G.v0.z + G.dir.z * dist];
    let r = { pos: to };
    try { r = app.physics.constrain(V.e, from, to); } catch { /* sem física */ }
    const y = app.scenes.surfaceHeightAt?.(r.pos[0], r.pos[2], G.v0.y + 0.8, V.e.id) ?? G.v0.y;
    return new THREE.Vector3(r.pos[0], y, r.pos[2]);
  }

  // ------------------------------------------------------------ efeito para todos
  app.registerFx('gore.glory', fx => {
    const V = app.scenes.view(fx.v);
    if (!V) return;
    const p = V.displayPos;
    const float = (text, color) => app._floatText?.([p.x, p.y + (V.e.size?.[1] ?? 1.7) + 0.5, p.z], text, color);
    if (box) closeBox();
    if (fx.choice === 'spare') { app.arms?.animator?.play(fx.v, 'fear'); float('🏳️ Poupado!', '#ffe08a'); return; }
    if (fx.choice === 'faint') { app.arms?.animator?.play(fx.v, 'hit-heavy'); float('💤 Desmaiou', '#b6c8ff'); return; }
    if (fx.choice !== 'glory') return;
    const variant = gloryVariant(fx.size, fx.variant);
    if (!variant) return;
    const A = app.scenes.view(fx.a);
    const G = geometry(A, V);
    const R = { fx, variant, G, A, V, t: 0, i: 0, steps: variant.steps.slice().sort((a, b) => a.t - b.t), mine: fx.uid === st.user?.id,
      aPos: G.a0.clone(), aFrom: null, aTo: null, aT: 0, aDur: 0.3, leap: null, sink: 0, sinkTo: 0, fly: null, gush: [], downAt: null };
    runs.set(fx.v, R);
    float('💀 GLORY KILL', '#ff4d55');
    app.impactFrame?.(0.5, 90, [1, 0.15, 0.12]);
    if (fx.cam && (R.mine || app.settings?.gloryCamAll)) cinematic(R);
  });

  // câmera: trilho em volta da vítima e volta para onde estava
  function cinematic(R) {
    const cams = app.cameras;
    if (!cams?.playRail) return;
    const snap = { pos: app.engine.camera.position.clone(), tgt: cams.controls.target.clone(), mode: cams.mode, view: cams.followTarget };
    const { v0, dir, hV } = R.G;
    const side = new THREE.Vector3(-dir.z, 0, dir.x);
    const r = 2.6 + hV * 0.9, y = v0.y + hV * 0.75;
    const tgt = [v0.x, v0.y + hV * 0.55, v0.z];
    const P = (a, rr, yy) => [v0.x + (side.x * Math.cos(a) - dir.x * Math.sin(a)) * rr, yy, v0.z + (side.z * Math.cos(a) - dir.z * Math.sin(a)) * rr];
    const d = R.variant.dur;
    cams.playRail([
      { position: P(0.2, r, y), target: tgt, duration: 0.5, ease: 'out' },
      { position: P(0.9, r * 0.8, y - hV * 0.15), target: tgt, duration: d * 0.55, ease: 'inOut' },
      { position: P(1.5, r * 1.25, y + hV * 0.3), target: [v0.x, v0.y + hV * 0.3, v0.z], duration: d * 0.45 + 0.4, ease: 'inOut' },
    ]);
    setTimeout(() => {
      if (snap.mode === 'follow' && snap.view) cams.setMode('follow', { view: snap.view });
      else cams.flyTo(snap.pos, snap.tgt, 0.9);
    }, Math.round((d + 1.1) * 1000));
  }

  function stepFx(R, s) {
    const { A, V, G } = R;
    const h = G.hV;
    const ptAt = k => new THREE.Vector3(V.displayPos.x, V.displayPos.y + h * (k ?? 0.6) - (R.sink * h), V.displayPos.z);
    if (s.go) { R.aFrom = R.aPos.clone(); R.aTo = G[s.go].clone(); R.aT = 0; R.aDur = s.go === 'under' ? 0.4 : 0.3; }
    if (s.leap) { R.leap = { from: R.aPos.clone(), to: G[s.to || 'front'].clone(), h: s.leap[0] * h, dur: s.leap[1], t: 0 }; R.aTo = null; }
    if (s.a) {
      const who = s.who === 'V' ? V : A;
      if (who) app.arms?.animator?.play(who.e.id, s.a, { targetId: (s.who === 'V' ? A : V)?.e.id || null });
      if (s.who !== 'V' && A) app.arms?.attachments?.swing?.(A.e.id, s.a === 'attack-thrust' ? 'thrust' : s.a === 'attack-overhead' ? 'overhead' : 'slash', 0.45);
    }
    if (s.sink != null) R.sinkTo = s.sink;
    if (s.fly) { R.fly = { from: V.displayPos.clone(), to: landing(V, G, s.fly[0]), h: s.fly[1], t: 0, dur: 0.75 }; }
    if (s.down) { app.arms?.animator?.play(V.e.id, 'death'); setTimeout(() => playBodyFall(app, V.displayPos.toArray(), 1), 450); }
    if (s.shake) { app.impactFrame?.(Math.min(1, s.shake), 90, [1, 0.25, 0.2]); app.cameras?.shake?.(0.12 * s.shake, 0.3); }
    if (s.snd) {
      const pos = ptAt(0.5).toArray();
      ({ crack: playCrack, stomp: playStomp, gslash: playGlorySlash, gush: playGush, bodyfall: playBodyFall })[s.snd]?.(app, pos, 1);
    }
    if (s.gush) R.gush.push({ left: s.gush[0], n: s.gush[1], at: s.at ?? 0.6, t: 0 });
    if (s.blood) {
      const p = ptAt(s.at);
      // visual imediato em todos (o decalque chega pelo servidor, pedido por quem escolheu)
      const cv = s.cut === 'D' ? { x: G.dir.x, z: G.dir.z } : s.cut === 'U' ? { x: G.dir.x, z: G.dir.z } : sideVector(G.dir, s.cut || 'F');
      app.gore?.spurt?.(p, _c.set(cv.x, s.cut === 'D' ? -0.2 : 0.5, cv.z).normalize(), Math.min(2.2, s.blood));
      if (R.mine) {
        const from = (A ? A.displayPos : G.a0).toArray();
        if (s.cut === 'D') app.blood?.splatter?.([p.x, Math.max(V.displayPos.y + 0.5, p.y), p.z], { amount: Math.min(2.4, s.blood), direction: [G.dir.x, 0, G.dir.z] });
        else app.blood?.hit?.(V.e.id, { from, point: p.toArray(), type: 'cortante', amount: Math.min(2.4, s.blood), cut: [cv.x, cv.z] });
      }
    }
  }

  let lastNow = 0;
  app.frameHooks.push(() => {
    // relógio real (aba lenta/engasgada não atrasa a coreografia em relação ao servidor, que arranca os membros no tempo dele)
    const now = performance.now();
    let dt = Math.min(2, Math.max(0, (now - (lastNow || now)) / 1000));
    lastNow = now;
    if (!runs.size) return;
    for (const [id, R] of runs) {
      if (!app.scenes.view(id)) { runs.delete(id); continue; }
      R.t += dt;
      while (R.i < R.steps.length && R.steps[R.i].t <= R.t) stepFx(R, R.steps[R.i++]);
      // atacante: investida e salto
      if (R.aTo) { R.aT += dt; const k = ease(Math.min(1, R.aT / R.aDur)); R.aPos.lerpVectors(R.aFrom, R.aTo, k); if (k >= 1) R.aTo = null; R.aY = 0; }
      if (R.leap) {
        const L = R.leap; L.t += dt;
        const u = Math.min(1, L.t / L.dur);
        const up = Math.min(1, L.t / 0.25), down = Math.max(0, (L.t - (L.dur - 0.3)) / 0.3);
        const yk = down > 0 ? 1 - ease(Math.min(1, down)) : ease(up);
        R.aPos.lerpVectors(L.from, L.to, ease(Math.min(1, L.t / 0.3)) * 0.65 + 0.35 * u);
        R.aY = L.h * yk + (down <= 0 && up >= 1 ? Math.sin(L.t * 6) * 0.03 : 0);
        if (u >= 1) { R.leap = null; R.aY = 0; }
      }
      R.sink += (R.sinkTo - R.sink) * Math.min(1, dt * 7);
      if (R.fly) { R.fly.t += dt; if (R.fly.t >= R.fly.dur) { R.flyEnd = R.fly.to.clone(); R.fly = null; playBodyFall(app, R.flyEnd.toArray(), 1.1); } }
      for (let k = R.gush.length - 1; k >= 0; k--) {
        const g = R.gush[k];
        g.t += dt; g.left -= dt;
        if (g.t > 0.11) {
          g.t = 0;
          const V = R.V, h = R.G.hV;
          _c.set(V.displayPos.x, V.displayPos.y + h * g.at - R.sink * h, V.displayPos.z);
          app.gore?.spurt?.(_c, _v.set((Math.random() - 0.5) * 0.5, 1.2, (Math.random() - 0.5) * 0.5).normalize(), 0.4 * g.n);
        }
        if (g.left <= 0) R.gush.splice(k, 1);
      }
      if (R.t > R.variant.dur + 0.6 && !R.gush.length) {
        // segura as posições visuais até as gravadas (servidor) chegarem
        if (R.A) hold.set(R.A.e.id, { pos: R.aPos.clone(), until: performance.now() + 2500, start: R.A.e.position.slice() });
        if (R.flyEnd) hold.set(id, { pos: R.flyEnd.clone(), until: performance.now() + 2500, start: R.V.e.position.slice() });
        if (R.V.body) R.V.body.position.y = 0;
        runs.delete(id);
      }
    }
  });

  // posições visuais (atacante investindo/saltando; vítima afundando/voando)
  registerTokenAddon({
    tick(view) {
      const id = view.e?.id;
      if (!id) return;
      const R = runs.get(id);
      if (R) {
        if (R.fly) {
          const F = R.fly, u = Math.min(1, F.t / F.dur);
          view.displayPos.lerpVectors(F.from, F.to, u);
          view.displayPos.y += Math.sin(u * Math.PI) * F.h;
          view.root.position.copy(view.displayPos);
          if (view.act?.group) view.act.group.rotateOnAxis(_v.set(R.G.dir.z, 0, -R.G.dir.x), u * 0.6);
        } else if (R.flyEnd) { view.displayPos.copy(R.flyEnd); view.root.position.copy(R.flyEnd); }
        if (view.body && !view.e.vehicleId) view.body.position.y = -R.sink * R.G.hV * 0.55;
        return;
      }
      for (const R2 of runs.values()) {
        if (R2.A !== view) continue;
        view.displayPos.copy(R2.aPos);
        view.root.position.set(R2.aPos.x, R2.aPos.y + (R2.aY || 0), R2.aPos.z);
        const f = Math.atan2(R2.G.v0.z - R2.aPos.z, R2.G.v0.x - R2.aPos.x);
        if (Math.hypot(R2.G.v0.x - R2.aPos.x, R2.G.v0.z - R2.aPos.z) > 0.2) view.e.facing = f;
        return;
      }
      const H = hold.get(id);
      if (H) {
        const p = view.e.position;
        const moved = Math.hypot(p[0] - H.start[0], p[2] - H.start[2]) > 0.03;
        if (moved || performance.now() > H.until) { hold.delete(id); return; }
        view.displayPos.copy(H.pos); view.root.position.copy(H.pos);
      }
    },
  });

  // mestre: acordar desmaiado
  app.contextMenuProviders.push(({ entity: e }) => {
    if (!e || e.kind !== 'token' || !st.isGM || !e.ko) return [];
    return [{ header: '💤 Desmaiado' }, { icon: '🫁', label: 'Acordar (1 PV, levanta)', action: () => app.socket.request('gore.wake', { sceneId: sid(), tokenId: e.id }).catch(err => app.toast(err.message, 'error')) }];
  });

  app.glory = { check, prompt, choose: (targetId, choice) => { const t = st.entity(targetId); return t?.glory ? choose({ targetId, attackerId: t.glory.by, size: t.glory.size }, choice) : null; }, runs, geometry };
  return app.glory;
}
