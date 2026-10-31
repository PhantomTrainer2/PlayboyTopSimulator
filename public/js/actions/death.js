// Morte dramática: o personagem cai deitado (camada de animação do combate), não se mexe até ser revivido
// (pose 'dead' sincronizada + estado da ficha), sangue jorra e uma poça cresce embaixo/atrás do corpo
// (app.blood.pool do pacote E se existir), baque surdo, tremor de câmera e "VOCÊ MORREU" para o dono.
import * as THREE from 'three';
import { confirm } from '../ui/dom.js';
import { killTarget } from '../engine/actionMode.js';
import { DOWN_CONDITIONS } from '../engine/tokenAnimator.js';
import { B, synth, tokenH, ownsStrict, updateToken, req } from './util.js';

const DEAD_IDS = new Set([...DOWN_CONDITIONS, 'unconscious-dead']);
const pools = new Map();   // tokenId → { mesh, t, dur, max } | { external: true }
const recent = new Map();  // tokenId → instante da morte vista neste cliente
let _geo = null, _mat = null;

function poolTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const blob = (x, y, r, a) => {
    g.fillStyle = `rgba(255,255,255,${a})`;
    g.beginPath();
    for (let i = 0; i <= 32; i++) {
      const ang = i / 32 * Math.PI * 2, rr = r * (0.78 + Math.random() * 0.3);
      const px = x + Math.cos(ang) * rr, py = y + Math.sin(ang) * rr;
      i ? g.lineTo(px, py) : g.moveTo(px, py);
    }
    g.closePath(); g.fill();
  };
  blob(128, 128, 82, 1);
  for (let i = 0; i < 9; i++) { const a = Math.random() * Math.PI * 2, d = 60 + Math.random() * 40; blob(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 14 + Math.random() * 22, 1); }
  for (let i = 0; i < 18; i++) { const a = Math.random() * Math.PI * 2, d = 95 + Math.random() * 25; blob(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 2 + Math.random() * 5, 0.9); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function ensurePool(app, view, grow) {
  const id = view.e.id;
  if (pools.has(id)) return;
  if (typeof app.blood?.pool === 'function') { pools.set(id, { external: true }); return; } // o pacote E desenha e persiste a poça
  _geo ||= new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  _mat ||= new THREE.MeshStandardMaterial({ map: poolTexture(), color: 0x5c0007, transparent: true, depthWrite: false, roughness: 0.16, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mesh = new THREE.Mesh(_geo, _mat);
  mesh.userData.noPick = true;
  mesh.renderOrder = 3;
  mesh.receiveShadow = true;
  // atrás do corpo: billboards caem "para trás" em relação à câmera; modelos, em relação a quem olham
  const p = view.displayPos;
  let bx, bz;
  if (view.model && !view.mesh) { const f = view.e.facing || 0; bx = -Math.cos(f); bz = -Math.sin(f); }
  else { const c = app.engine.camera.position; bx = p.x - c.x; bz = p.z - c.z; const l = Math.hypot(bx, bz) || 1; bx /= l; bz /= l; }
  const h = tokenH(view.e);
  const x = p.x + bx * h * 0.32, z = p.z + bz * h * 0.32;
  mesh.position.set(x, app.scenes.surfaceHeightAt(x, z, p.y + 0.5, view.e.id) + 0.012, z);
  mesh.rotation.y = Math.random() * Math.PI * 2;
  const max = 0.95 + h * 0.3;
  mesh.scale.setScalar(grow ? 0.15 : max);
  app.engine.scene.add(mesh);
  pools.set(id, { mesh, t: grow ? 0 : 99, dur: 9, max });
}

function removePool(id) {
  const P = pools.get(id);
  if (!P) return;
  pools.delete(id);
  if (P.mesh) P.mesh.removeFromParent();
}

/** Efeitos da morte (todos os clientes). */
function dramatic(app, tokenId) {
  const v = app.scenes.view(tokenId);
  if (!v) return;
  recent.set(tokenId, performance.now());
  const p = v.displayPos, h = tokenH(v.e);
  app.vfx.spawn('blood-burst', { position: [p.x, p.y + h * 0.6, p.z], scale: 0.9 });
  synth(app, 'punch', [p.x, p.y + 1, p.z], 0.6);
  setTimeout(() => {
    if (!app.scenes.view(tokenId)) return;
    synth(app, 'thud', [p.x, p.y, p.z], 1);
    app.vfx.spawn('dust-impact', { position: [p.x, p.y + 0.05, p.z], scale: 0.7 });
    if (app.engine.camera.position.distanceTo(p) < 18) app.cameras.shake?.(0.2, 0.45);
  }, 430);
  const e = v.e;
  if (!app.store.isGM && ownsStrict(app, e)) deathOverlay(e.name);
}

function deathOverlay(name) {
  document.querySelector('.act-death')?.remove();
  const el = document.createElement('div');
  el.className = 'act-death';
  Object.assign(el.style, {
    position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '9000', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
    background: 'radial-gradient(ellipse at center, rgba(40,0,0,0.15) 0%, rgba(90,0,0,0.55) 60%, rgba(20,0,0,0.92) 100%)', opacity: '0', transition: 'opacity 0.7s ease',
    color: '#e8d6d0', fontFamily: 'Georgia, "Times New Roman", serif', textShadow: '0 0 18px rgba(150,0,0,0.9), 0 2px 4px #000',
  });
  el.innerHTML = `<div style="font-size:64px;letter-spacing:10px;font-weight:700">VOCÊ MORREU</div><div style="font-size:20px;margin-top:10px;opacity:.85">☠️ ${String(name || '').replace(/[<>&]/g, '')} caiu. Só o mestre pode reviver.</div>`;
  document.body.appendChild(el);
  requestAnimationFrame(() => { el.style.opacity = '1'; });
  setTimeout(() => { el.style.transition = 'opacity 1.4s ease'; el.style.opacity = '0'; }, 3200);
  setTimeout(() => el.remove(), 4800);
}

/** Grava a morte: pose 'dead' (sem mover), larga o que segura, solta quem carrega, sai do móvel. */
async function persistDeath(app, e) {
  try {
    if (e.carry?.id) await req(app, 'actions.release', { carrierId: e.id, position: e.position }).catch(() => { });
    if (e.held) await req(app, 'actions.drop', { tokenId: e.id, position: e.position }).catch(() => { });
    const changes = { pose: 'dead', furniture: null, expression: null };
    // V5 (82, pacote R): sentado/deitado no móvel morre ali mesmo (cadeira, banco, sofá, cama) + cenário da morte
    const fur = e.furniture;
    if (fur?.id && (fur.mode === 'sit' || fur.mode === 'lie' || fur.mode === 'nap' || e.pose === 'sit' || e.pose === 'lie' || e.pose === 'sleep') && fur.mode !== 'hide-under' && fur.mode !== 'hide-in') delete changes.furniture;
    try { const ds = app.gore?.deathStyleFor?.(e); if (ds) changes.deathStyle = ds; } catch { /* sem o pacote R */ }
    if (e.concealed) changes.concealed = null;
    await updateToken(app, e.id, changes);
    // pacote E: a poça é persistida no servidor (que ignora pedidos repetidos)
    if (typeof app.blood?.pool === 'function') setTimeout(() => { try { app.blood.pool(e.id); } catch { } }, 900);
  } catch (err) { console.warn('[ações] morte', err); }
}

/** "Morrer" (dono ou mestre): condição de morte da ficha + queda + pose 'dead'. */
export async function kill(app, tokenId, { ask = true } = {}) {
  const e = app.store.entity(tokenId);
  if (!e) return;
  if (!app.store.isGM && !ownsStrict(app, e)) return app.toast('Você não controla este token.', 'error');
  if (ask && !(await confirm('☠️ Morrer?', `${e.name || 'Este personagem'} vai cair morto no chão e não poderá se mexer até o mestre reviver.`))) return;
  await killTarget(app, tokenId, ''); // a animação 'death' passa por app.playFx → grava a pose 'dead'
}

/** Reviver: tira as condições de morte/caído, devolve 1 PV se estiver zerado e levanta. */
export async function revive(app, tokenId) {
  const e = app.store.entity(tokenId);
  if (!e) return;
  if (!app.store.isGM) return app.toast('Só o mestre pode reviver.', 'error'); // pedido 65: morto é do mestre
  const actor = app.store.actor(e.actorId);
  for (const f of (actor ? actor.effects : e.effects) || []) {
    if (DEAD_IDS.has(String(f.conditionId).toLowerCase())) await app.removeCondition(tokenId, f.conditionId).catch(() => { });
  }
  const bar = app.scenes.getBars(e)?.[0];
  if (bar && bar.max > 0 && bar.value <= 0) await app.applyDamage(tokenId, -(1 - bar.value)).catch(() => { });
  if (app.arms?.animate) app.arms.animate(tokenId, 'revive');
  if (app.store.entity(tokenId)?.pose === 'dead') await updateToken(app, tokenId, { pose: null, expression: null }).catch(() => { });
  app.postChat?.({ type: 'system', text: `❤️ **${e.name}** foi revivido(a).` })?.catch?.(() => { });
}

export function installDeath(app) {
  // morto = pose 'dead' OU estado da ficha (vale para TokenView, TokenAnimator e o portão de movimento)
  const scenes = app.scenes;
  const origDead = scenes.isDead.bind(scenes);
  scenes.isDead = e => !!e && (e.pose === 'dead' || origDead(e));

  // efeitos dramáticos em toda morte (botão Morrer, golpe fatal, animação "Morrer / cair")
  const prevAnim = app.fxHandlers.get('anim');
  app.registerFx('anim', fx => {
    prevAnim?.(fx);
    if (fx.name === 'death') dramatic(app, fx.tokenId);
    else if (fx.name === 'revive') removePool(fx.tokenId);
  });
  // quem disparou a animação grava o estado (dono ou mestre)
  const origPlay = app.playFx.bind(app);
  app.playFx = fx => {
    origPlay(fx);
    if (fx?.type !== 'anim' || !fx.tokenId) return;
    const e = app.store.entity(fx.tokenId);
    if (!e || !(app.store.isGM || ownsStrict(app, e))) return;
    if (fx.name === 'death' && e.pose !== 'dead') setTimeout(() => { const x = app.store.entity(fx.tokenId); if (x && x.pose !== 'dead') persistDeath(app, x); }, 60);
    else if (fx.name === 'revive' && e.pose === 'dead') updateToken(app, e.id, { pose: null, expression: null }).catch(() => { });
  };

  // poças: aparecem em quem está morto (inclusive para quem entrou depois), somem ao reviver
  let acc = 0;
  app.frameHooks.push(dt => {
    if (!app.store.state) return;
    // a camada de pose deita o corpo numa direção fixa: tira o tombo "relativo à câmera" do animador
    const st = app.arms?.animator?.state;
    if (st?.size) for (const [id, s] of st) { if (!s.down || B.carriers.has(id)) continue; const v = scenes.view(id); if (v?.act) v.anim.quaternion.identity(); }
    acc += dt;
    if (acc > 0.4) {
      acc = 0;
      const alive = new Set();
      for (const v of scenes.tokens()) {
        const id = v.e.id;
        alive.add(id);
        const dead = scenes.isDead(v.e);
        if (dead && !pools.has(id) && !B.carriers.has(id)) ensurePool(app, v, performance.now() - (recent.get(id) || -1e9) < 5000);
        else if (!dead && pools.has(id)) removePool(id);
      }
      for (const id of [...pools.keys()]) if (!alive.has(id)) removePool(id);
    }
    for (const P of pools.values()) {
      if (!P.mesh || P.t >= P.dur) continue;
      P.t += dt;
      const k = Math.min(1, P.t / P.dur);
      P.mesh.scale.setScalar(Math.max(0.15, P.max * (1 - Math.pow(1 - k, 2.2))));
    }
  });
}
