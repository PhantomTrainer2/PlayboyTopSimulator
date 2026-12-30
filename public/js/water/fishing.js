// Minigame de pesca (pedido 78).
//  Como pescar: com uma VARA DE PESCA (item do inventário — pacote I — ou a vara do catálogo 🎣 pega do chão),
//  perto de rio/lago/mar/pântano: tecla P (configurável), botão direito no personagem → "🎣 Pescar", botão
//  direito na água → "Pescar aqui", ou "Usar" a vara no inventário.
//   1. Lançar: animação fish_cast (pacote A), a boia voa em arco e cai na água (som + anéis).
//   2. Esperar: beliscadas falsas; a fisgada de verdade afunda a boia — aperte ESPAÇO/clique em até ~1,4 s.
//   3. Recolher: segure ESPAÇO ou o botão do mouse para recolher (animação fish_reel); o peixe puxa em arrancadas
//      e a TENSÃO sobe — solte antes de arrebentar; linha frouxa (tensão zerada) = o peixe escapa na hora.
//   4. Pegou: o peixe (sorteado pelo servidor por tipo de água, hora, chuva e raridade) entra no inventário
//      como ingrediente (cozinhar no pacote I) e o chat avisa. Esc recolhe a linha a qualquer momento.
//  Todos veem: personagem com a pose de pesca, linha, boia mexendo, "❗" na fisgada (campo `fishing` do token).
import * as THREE from 'three';
import { registerTokenAddon } from '../engine/entities/tokenView.js';
import { registerPrimitive } from '../engine/primitives.js';
import { sharedGeometry, sharedMaterial } from '../engine/optimize.js';
import { iconSprite } from '../engine/entities/miscViews.js';
import { h } from '../ui/dom.js';
import { FISH, RARITY, ROD_ITEM, isRodItem, bestBait, kindOfWater, fmtKg } from './fishData.js';
import { playWaterSound } from './sounds.js';

const r2 = n => Math.round(n * 100) / 100;
const KIND_LABEL = { lake: 'Lago', river: 'Rio', sea: 'Mar', pool: 'Piscina', swamp: 'Pântano' };

// ------------------------------------------------------------------ objetos 3D compartilhados
const bobberGeo = () => ({
  top: sharedGeometry('wf-bobber-top', () => new THREE.SphereGeometry(0.08, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2)),
  bot: sharedGeometry('wf-bobber-bot', () => new THREE.SphereGeometry(0.08, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)),
});
const bobberMats = () => ({
  top: sharedMaterial('wf-bob-top', () => new THREE.MeshStandardMaterial({ color: 0xff3a2a, roughness: 0.35, emissive: 0x9a1a10 })),
  bot: sharedMaterial('wf-bob-bot', () => new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.4 })),
});
const rodGeo = () => sharedGeometry('wf-rod', () => { const g = new THREE.CylinderGeometry(0.006, 0.016, 1, 6, 1); g.translate(0, 0.5, 0); return g; });
const rodMat = () => sharedMaterial('wf-rodm', () => new THREE.MeshStandardMaterial({ color: 0x3a2a1a, roughness: 0.5, metalness: 0.2 }));

function makeBobber() {
  const g = new THREE.Group();
  const G = bobberGeo(), M = bobberMats();
  g.add(new THREE.Mesh(G.top, M.top), new THREE.Mesh(G.bot, M.bot));
  const ant = new THREE.Mesh(rodGeo(), M.top);
  ant.scale.set(0.6, 0.13, 0.6); ant.position.y = 0.06;
  g.add(ant);
  g.traverse(o => { if (o.isMesh) { o.raycast = () => { }; o.castShadow = false; } });
  g.userData.noPick = true;
  return g;
}

// ------------------------------------------------------------------ primitivas: vara e peixe
function registerPrims() {
  registerPrimitive('water:fishing-rod', {
    label: 'Vara de pesca', category: 'Água', icon: '🎣', collider: 'none', holdable: true,
    build() {
      const g = new THREE.Group();
      const rod = new THREE.Mesh(rodGeo(), rodMat());
      rod.scale.set(1, 2.1, 1);
      rod.rotation.z = -Math.PI / 2 + 0.06; rod.position.set(-1.0, 0.03, 0);
      const reel = new THREE.Mesh(sharedGeometry('wf-reel', () => { const c = new THREE.CylinderGeometry(0.045, 0.045, 0.04, 14); c.rotateX(Math.PI / 2); return c; }), sharedMaterial('wf-reelm', () => new THREE.MeshStandardMaterial({ color: 0x9aa4ad, metalness: 0.8, roughness: 0.35 })));
      reel.position.set(-0.55, 0.06, 0.03);
      const grip = new THREE.Mesh(sharedGeometry('wf-grip', () => { const c = new THREE.CylinderGeometry(0.02, 0.02, 0.35, 8); c.rotateZ(Math.PI / 2); return c; }), sharedMaterial('wf-gripm', () => new THREE.MeshStandardMaterial({ color: 0x1d1d1d, roughness: 0.9 })));
      grip.position.set(-0.8, 0.025, 0);
      g.add(rod, reel, grip);
      g.traverse(o => { if (o.isMesh) o.castShadow = true; });
      return g;
    },
  });
  registerPrimitive('water:fish', {
    label: 'Peixe', category: 'Água', icon: '🐟', collider: 'none', hidden: true, holdable: true,
    consumable: { kind: 'food', bites: 3, heal: '1d4' },
    defaults: { fish: 'tilapia', kg: 1 },
    build(params) {
      const f = FISH[params.fish] || FISH.tilapia;
      const s = Math.max(0.12, Math.min(2.2, Math.cbrt(Math.max(0.02, Number(params.kg) || 1)) * 0.32));
      const key = f.junk ? 'junk' : f.rarity || 'comum';
      const mat = sharedMaterial('wf-fish-' + key, () => new THREE.MeshStandardMaterial({ color: new THREE.Color(f.junk ? '#6b5a48' : RARITY[f.rarity]?.color || '#9fb4c0').lerp(new THREE.Color('#7f8f99'), 0.45), roughness: 0.35, metalness: 0.25 }));
      const g = new THREE.Group();
      const body = new THREE.Mesh(sharedGeometry('wf-fish-body', () => new THREE.SphereGeometry(0.5, 14, 10)), mat);
      body.scale.set(1, 0.42, 0.22);
      const tail = new THREE.Mesh(sharedGeometry('wf-fish-tail', () => new THREE.ConeGeometry(0.22, 0.3, 4)), mat);
      tail.rotation.z = Math.PI / 2; tail.position.x = -0.6; tail.scale.set(1, 1, 0.25);
      const eye = new THREE.Mesh(sharedGeometry('wf-fish-eye', () => new THREE.SphereGeometry(0.04, 8, 6)), sharedMaterial('wf-fish-eyem', () => new THREE.MeshStandardMaterial({ color: 0x111111 })));
      eye.position.set(0.32, 0.06, 0.09);
      g.add(body, tail, eye);
      g.scale.setScalar(s);
      g.rotation.x = Math.PI / 2 * 0.98; // deitado de lado
      g.position.y = 0.05 * s;
      const root = new THREE.Group();
      root.add(g);
      root.traverse(o => { if (o.isMesh) o.castShadow = true; });
      return root;
    },
  });
}

// ------------------------------------------------------------------ HUD
let _css = false;
function css() {
  if (_css) return;
  _css = true;
  const s = document.createElement('style');
  s.textContent = `
.wfish-hud{position:fixed;left:50%;bottom:92px;transform:translateX(-50%);z-index:60;min-width:340px;max-width:min(440px,92vw);background:rgba(14,22,30,.88);border:1px solid rgba(120,190,230,.35);border-radius:12px;padding:10px 14px;color:#e8f2f8;font:13px/1.35 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.45);pointer-events:auto;user-select:none}
.wfish-hud .t{font-weight:600;font-size:14px;display:flex;justify-content:space-between;gap:10px}
.wfish-hud .s{margin:4px 0 6px;opacity:.92}
.wfish-hud .bar{position:relative;height:12px;border-radius:6px;background:rgba(255,255,255,.12);overflow:hidden;margin:3px 0 7px}
.wfish-hud .bar>i{position:absolute;left:0;top:0;bottom:0;border-radius:6px;transition:width .06s linear}
.wfish-hud .bar>b{position:absolute;right:0;top:0;bottom:0;width:14%;background:rgba(255,60,60,.28)}
.wfish-hud .lbl{display:flex;justify-content:space-between;font-size:11px;opacity:.8}
.wfish-hud .fishico{position:absolute;top:-3px;font-size:14px;transition:left .06s linear}
.wfish-hud .help{font-size:11px;opacity:.7;margin-top:2px}
.wfish-hud .btns{display:flex;gap:6px;margin-top:6px}
.wfish-hud button{flex:1;background:rgba(80,140,190,.25);border:1px solid rgba(120,190,230,.4);color:#e8f2f8;border-radius:7px;padding:5px;cursor:pointer}
.wfish-bite{position:fixed;left:50%;top:38%;transform:translate(-50%,-50%);z-index:61;font:700 34px system-ui,sans-serif;color:#fff;text-shadow:0 2px 12px #000,0 0 18px #ff4d3d;pointer-events:none;animation:wfishPulse .25s ease-in-out infinite alternate}
@keyframes wfishPulse{from{transform:translate(-50%,-50%) scale(1)}to{transform:translate(-50%,-50%) scale(1.12)}}
.wfish-catch{position:fixed;left:50%;top:30%;transform:translate(-50%,-50%);z-index:62;background:rgba(14,22,30,.92);border-radius:14px;padding:14px 22px;text-align:center;color:#fff;font:15px system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.5);pointer-events:none;animation:wfishIn .3s ease-out}
.wfish-catch .ico{font-size:46px;line-height:1.1}
.wfish-catch .nm{font-size:20px;font-weight:700;margin-top:4px}
@keyframes wfishIn{from{opacity:0;transform:translate(-50%,-40%) scale(.8)}to{opacity:1;transform:translate(-50%,-50%) scale(1)}}
.wfish-cap{position:fixed;inset:0;z-index:59;cursor:pointer;background:transparent}
`;
  document.head.appendChild(s);
}

// ------------------------------------------------------------------ instalação
export function installFishing(app, world, fx) {
  const st = app.store;
  registerPrims();
  css();
  const send = (type, payload) => app.socket.request(type, { sceneId: st.viewSceneId, ...payload });
  const upd = (id, changes) => send('entity.update', { id, changes }).catch(() => null);
  const now = () => app.socket?.serverNow?.() ?? Date.now();

  // ---------------------------------------------------------------- vara: inventário e regras
  app.inventory?.registerKind?.('fishing_rod', {
    label: 'Vara de pesca', icon: '🎣', stack: false,
    useLabel: () => '🎣 Pescar',
    use: ctx => start(ctx.by || ctx.token?.id || null),
  });
  function hasRod(e) {
    if (!e) return false;
    if (st.isGM || st.scene?.water?.fishNoRod) return true;
    if (e.held && (isRodItem(e.held) || st.entity(e.held.entity)?.primitive === 'water:fishing-rod')) return true;
    const inv = app.inventory?.get?.(e.id);
    if (inv?.items?.some(isRodItem)) return true;
    if (!app.inventory) return true; // sem pacote de inventário: não exige
    return false;
  }

  // ---------------------------------------------------------------- alvo: ponto de água à frente
  function castTarget(e, dir = null) {
    const p = app.scenes.view(e.id)?.displayPos || new THREE.Vector3(...e.position);
    const tryDir = (dx, dz) => {
      let best = null;
      for (let d = 2; d <= 13; d += 0.5) {
        const x = p.x + dx * d, z = p.z + dz * d;
        const q = world.query(x, z, p.y);
        if (!q || q.info.level > p.y + 1.2) continue;
        if (q.info.edge < 0.6) continue;
        best = { x, z, q, d };
        if (d >= 8 || (q.info.bed > 1.5 && d >= 5)) break;
      }
      return best;
    };
    const f = dir ? Math.atan2(dir.z, dir.x) : (e.facing ?? 0);
    let best = tryDir(Math.cos(f), Math.sin(f));
    if (!best) for (let k = 1; k <= 8 && !best; k++) for (const s of [1, -1]) { const a = f + s * k * Math.PI / 8; best = tryDir(Math.cos(a), Math.sin(a)); if (best) break; }
    return best;
  }

  // ---------------------------------------------------------------- sessão local (quem pesca neste cliente)
  let S = null;
  let hud = null, biteEl = null, cap = null;
  const statusText = t => { if (hud) hud.querySelector('.s').textContent = t; };

  function buildHud() {
    hud?.remove();
    hud = h('div.wfish-hud',
      h('div.t', h('span', `🎣 Pescando — ${KIND_LABEL[S.kind] || 'Água'}`), h('span.hint', S.tokenName || '')),
      h('div.s', 'Lançando a linha…'),
      h('div.meters', { style: { display: 'none' } },
        h('div.lbl', h('span', 'Tensão da linha'), h('span.tv', '')),
        h('div.bar.tension', h('b'), h('i', { style: { width: '0%', background: '#5fd35f' } })),
        h('div.lbl', h('span', 'Peixe chegando'), h('span.pv', '')),
        h('div.bar.prog', h('i', { style: { width: '0%', background: '#4fa8ff' } }), h('span.fishico', { style: { left: '0%' } }, '🐟')),
      ),
      h('div.help', `Esc ou o botão abaixo recolhe a linha · ${app.keys?.label?.('water.fish') || 'P'} lança/recolhe`),
      h('div.btns', h('button', { onclick: () => stop('Você recolheu a linha.') }, '⏹ Recolher a linha')),
    );
    document.body.appendChild(hud);
  }
  function showBite(on) {
    if (on && !biteEl) { biteEl = h('div.wfish-bite', '❗ FISGOU! Espaço / clique'); document.body.appendChild(biteEl); }
    if (!on && biteEl) { biteEl.remove(); biteEl = null; }
  }
  function capture(on) {
    if (on && !cap) {
      cap = h('div.wfish-cap', { title: 'Segure para recolher a linha' });
      cap.addEventListener('pointerdown', ev => { if (ev.button === 0) { ev.preventDefault(); press(true); } });
      cap.addEventListener('pointerup', () => press(false));
      cap.addEventListener('pointerleave', () => press(false));
      cap.addEventListener('contextmenu', ev => ev.preventDefault());
      document.body.appendChild(cap);
      if (hud) document.body.appendChild(hud); // HUD por cima da captura
    }
    if (!on && cap) { cap.remove(); cap = null; }
  }

  /** Começa a pescar com um token (meu). point = ponto da água (opcional). */
  async function start(tokenId = null, point = null) {
    if (S) { stop(); return false; }
    const e = (tokenId && st.entity(tokenId)) || app.inventory?.actingToken?.() || null;
    if (!e || e.kind !== 'token') { app.toast('Selecione o seu personagem para pescar.', 'info'); return false; }
    if (!app.perms?.canControl?.(e) && !st.isGM) { app.toast('Esse personagem não é seu.', 'error'); return false; }
    if (app.scenes.isDead?.(e)) return false;
    if (app.water?.isSwimming?.(e.id)) { app.toast('Não dá para pescar nadando — saia da água.', 'info'); return false; }
    if (!hasRod(e)) { app.toast('🎣 Você precisa de uma vara de pesca (inventário ou a vara do catálogo).', 'info', 5000); return false; }
    const v = app.scenes.view(e.id);
    const p = v?.displayPos || new THREE.Vector3(...e.position);
    let tgt;
    if (point) {
      const q = world.query(point[0], point[2], p.y);
      if (!q) { app.toast('Isso não é água.', 'info'); return false; }
      if (Math.hypot(point[0] - p.x, point[2] - p.z) > 16) { app.toast('Longe demais para lançar (até 16 m).', 'info'); return false; }
      tgt = { x: point[0], z: point[2], q };
    } else {
      let dir = null;
      if (app.cameras?.mode === 'follow' && app.cameras.followTarget?.e?.id === e.id) { dir = new THREE.Vector3(); app.engine.camera.getWorldDirection(dir); dir.y = 0; dir.normalize(); }
      tgt = castTarget(e, dir);
      if (!tgt) { app.toast('🎣 Chegue perto de um rio, lago, mar ou pântano para pescar.', 'info', 4000); return false; }
    }
    const level = tgt.q.info.level;
    const facing = Math.atan2(tgt.z - p.z, tgt.x - p.x);
    S = {
      tokenId: e.id, tokenName: e.name || '', waterId: tgt.q.e.id, kind: kindOfWater(tgt.q.e), at: [r2(tgt.x), r2(level), r2(tgt.z)],
      state: 'cast', t: 0, from: [p.x, p.y, p.z], biteAt: 0, nibbleAt: 0, fish: null, tension: 0, progress: 0, held: false,
      phase: 'rest', phaseT: 1, overT: 0, syncT: 0, syncedP: 0, hookUntil: 0,
    };
    buildHud();
    // vira para a água, animação de lançar e estado sincronizado
    await upd(e.id, { facing: r2(facing), anim: { name: 'fish_cast', t: now() }, fishing: { state: 'cast', at: S.at, t: now(), w: S.waterId, p: 0 } });
    playWaterSound(app, 'cast', [p.x, p.y + 1, p.z], 0.8);
    return true;
  }

  function setState(state, extra = {}) {
    if (!S) return;
    S.state = state;
    S.t = 0;
    upd(S.tokenId, { fishing: { state, at: S.at, t: now(), w: S.waterId, p: r2(S.progress), ...extra } });
  }

  function stop(msg = null, kind = 'info') {
    if (!S) return;
    const id = S.tokenId, hadFish = !!S.fish;
    S = null;
    hud?.remove(); hud = null;
    showBite(false); capture(false);
    upd(id, { fishing: null, anim: null });
    if (hadFish) send('water.fish.lost', { tokenId: id }).catch(() => { });
    if (msg) app.toast(msg, kind, 3500);
  }

  function nextBite() {
    const w = st.scene?.weather || {};
    const rain = w.type === 'rain' ? 0.25 : 0;
    const hr = st.scene?.environment?.timeOfDay ?? 12;
    const tw = (hr >= 5.5 && hr <= 8) || (hr >= 17 && hr <= 19.5) ? 0.2 : 0;
    const bait = bestBait(app.inventory?.get?.(S.tokenId)?.items); // V9: com isca morde mais rápido
    const fast = !bait ? 1 : bait.data.bait >= 2 ? 0.5 : 0.65;
    S.biteAt = (3.5 + Math.random() * 9) * (1 - rain - tw) * fast + (S.kind === 'pool' ? 4 : 0);
    S.nibbleAt = 1.2 + Math.random() * 2;
  }

  async function bite() {
    S.state = 'asking';
    try {
      const r = await send('water.fish.bite', { tokenId: S.tokenId, waterId: S.waterId });
      if (!S) return;
      S.fish = r;
      S.hookUntil = 1.4 + (r.power < 0.3 ? 0.4 : 0);
      setState('bite');
      showBite(true);
      capture(true);
      statusText(`Algo ${r.hint || ''} mordeu! Aperte ESPAÇO ou clique AGORA!${r.bait ? ` (${r.bait.name}: restam ${r.bait.left})` : ''}`);
      const v = app.scenes.view(S.tokenId);
      playWaterSound(app, 'bite', S.at, 0.9);
      fx.splash(S.at[0], S.at[1], S.at[2], 0.35);
      if (v) navigator.vibrate?.(60);
    } catch (err) { stop(err.message || 'Nada morde aqui.'); }
  }

  function hook() {
    if (!S || S.state !== 'bite') return;
    showBite(false);
    S.tension = 0.5; S.progress = 0.04; // V9 (2.3g): começa mais esticada — ~0,7 s até zerar se soltar logo após fisgar
    S.phase = 'run'; S.phaseT = 0.8;
    setState('reel');
    hud.querySelector('.meters').style.display = '';
    statusText('Segure ESPAÇO ou o mouse para recolher — solte quando a linha ficar vermelha!');
    upd(S.tokenId, { anim: null });
  }

  function press(on) {
    if (!S) return;
    if (on && S.state === 'bite') { hook(); S.held = true; return; }
    S.held = !!on && S.state === 'reel';
  }

  async function land() {
    const s = S;
    s.state = 'landing';
    capture(false);
    statusText('Puxando para fora d\'água…');
    try {
      const r = await send('water.fish.land', { tokenId: s.tokenId });
      if (S !== s) return;
      const c = r.catch;
      const p = app.scenes.view(s.tokenId)?.displayPos;
      fx.splash(s.at[0], s.at[1], s.at[2], 1.1);
      playWaterSound(app, 'catch', p ? [p.x, p.y + 1, p.z] : s.at, 1);
      const R = RARITY[c.rarity] || RARITY.comum;
      const card = h('div.wfish-catch', h('div.ico', c.icon), h('div.nm', { style: { color: R.color } }, c.name),
        h('div', c.junk ? 'Bom… pelo menos não é um peixe-bosta.' : `${fmtKg(c.kg)} · ${R.label}`),
        h('div', { style: { fontSize: '12px', opacity: 0.75, marginTop: '4px' } }, r.placed ? 'Guardado no inventário.' : 'Inventário cheio — ficou no chão ao seu lado.'));
      document.body.appendChild(card);
      setTimeout(() => card.remove(), 3200);
      S.fish = null;
      stop();
    } catch (err) { stop(err.message || 'O peixe escapou.', 'error'); }
  }

  // ---------------------------------------------------------------- teclado (captura enquanto pesca)
  const isHookKey = ev => ev.code === 'Space' || (app.keys?.keysOf ? app.keys.keysOf('water.fish') : ['KeyP']).includes(ev.code);
  window.addEventListener('keydown', ev => {
    if (!S) return;
    const a = document.activeElement;
    if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) return;
    if (ev.code === 'Escape') { ev.preventDefault(); ev.stopImmediatePropagation(); stop('Você recolheu a linha.'); return; }
    if (ev.code === 'Space' || ((S.state === 'bite' || S.state === 'reel') && isHookKey(ev))) {
      ev.preventDefault(); ev.stopImmediatePropagation();
      if (!ev.repeat) press(true);
    }
  }, true);
  window.addEventListener('keyup', ev => {
    if (!S) return;
    if (ev.code === 'Space' || isHookKey(ev)) { if (S.state === 'reel') { ev.preventDefault(); ev.stopImmediatePropagation(); } press(false); }
  }, true);

  // atalho configurável: lança / recolhe
  try {
    app.keys.register('water.fish', { label: 'Pescar (lançar / recolher a linha)', keys: ['KeyP'], group: 'Água' });
    app.keys.on('water.fish', () => {
      const a = document.activeElement;
      if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) return;
      if (S) { if (S.state === 'wait' || S.state === 'cast') stop('Você recolheu a linha.'); return; }
      const f = app.cameras?.followTarget?.e;
      start(f && st.ownsEntity(f) ? f.id : null);
    });
  } catch { }

  // 3ª pessoa: andar recolhe a linha; durante a briga o personagem fica parado
  app.interaction.followHooks.push(ctx => {
    if (!S || ctx.view?.e?.id !== S.tokenId) return;
    if (S.state === 'wait' && ctx.dir) { stop('Você recolheu a linha para andar.'); return; }
    if (S.state === 'cast' || S.state === 'bite' || S.state === 'reel' || S.state === 'asking' || S.state === 'landing') { ctx.handled = true; ctx.speed = 0; }
  });

  // ---------------------------------------------------------------- simulação local (por quadro)
  app.frameHooks.push(dt => {
    if (!S) return;
    const e = st.entity(S.tokenId);
    if (!e) { stop(); return; }
    // arrastado para longe no tabuleiro / morreu / caiu na água
    const p = app.scenes.view(S.tokenId)?.displayPos;
    if (p && Math.hypot(p.x - S.from[0], p.z - S.from[2]) > 1.5) { stop('Você saiu do lugar e recolheu a linha.'); return; }
    if (app.scenes.isDead?.(e) || app.water?.isSwimming?.(e.id)) { stop(); return; }
    S.t += dt;
    if (S.state === 'cast') {
      if (S.t > 1.0) {
        playWaterSound(app, 'plop', S.at, 0.8);
        fx.ring(S.at[0], S.at[1], S.at[2], { r0: 0.08, r1: 0.7, dur: 1.2, alpha: 0.6 });
        nextBite();
        setState('wait');
        statusText('Esperando a fisgada… (beliscadas falsas fazem a boia tremer)');
      }
    } else if (S.state === 'wait') {
      S.biteAt -= dt; S.nibbleAt -= dt;
      if (S.nibbleAt <= 0) { S.nibbleAt = 1.5 + Math.random() * 3; nibble(); }
      if (S.biteAt <= 0) bite();
    } else if (S.state === 'bite') {
      S.hookUntil -= dt;
      if (S.hookUntil <= 0) {
        showBite(false); capture(false);
        send('water.fish.lost', { tokenId: S.tokenId }).catch(() => { });
        S.fish = null;
        app.toast('🐟 O peixe levou a isca… espere a próxima.', 'info', 2500);
        nextBite();
        setState('wait');
        statusText('Esperando a fisgada…');
      }
    } else if (S.state === 'reel') reel(dt);
  });

  function nibble() {
    const v = { dip: 0.04 + Math.random() * 0.04 };
    nibbles.set(S.tokenId, { t: 0, ...v });
    fx.ring(S.at[0], S.at[1], S.at[2], { r0: 0.05, r1: 0.35, dur: 0.7, alpha: 0.35 });
  }

  function reel(dt) {
    const f = S.fish || { power: 0.4, speed: 0.5 };
    S.phaseT -= dt;
    if (S.phaseT <= 0) {
      if (S.phase === 'run') { S.phase = 'rest'; S.phaseT = 0.7 + Math.random() * 1.5 * (1.2 - f.power); }
      else { S.phase = 'run'; S.phaseT = 0.5 + Math.random() * (0.6 + f.power * 1.4); }
    }
    const pull = S.phase === 'run' ? f.power * (0.7 + 0.3 * Math.random()) : f.power * 0.12;
    if (S.held) {
      S.progress += dt * 0.15 * (1.15 - pull * 0.9);
      S.tension += dt * (0.22 + pull * 1.5 * (0.6 + f.speed * 0.4));
      if (Math.random() < dt * 3) playWaterSound(app, 'reel', app.scenes.view(S.tokenId) ? [app.scenes.view(S.tokenId).displayPos.x, app.scenes.view(S.tokenId).displayPos.y + 1, app.scenes.view(S.tokenId).displayPos.z] : null, 0.45);
    } else {
      S.tension -= dt * 0.7;
      S.progress -= dt * pull * 0.07;
    }
    S.tension = Math.max(0, Math.min(1.08, S.tension));
    S.progress = Math.max(0, Math.min(1, S.progress));
    // arrebentou / escapou / pegou
    S.overT = S.tension >= 1 ? S.overT + dt : 0;
    if (S.overT > 0.18) { playWaterSound(app, 'snap', S.at, 0.9); stop('💥 A linha arrebentou! Solte quando a tensão ficar vermelha.', 'error'); return; }
    // V9 (2.3g): linha frouxa (tensão zerada) = o peixe escapa NA HORA (antes: 3,2 s e só com progresso > 5%, ou seja, quase nunca)
    if (S.tension <= 0) { stop('🐟 A linha ficou frouxa e o peixe escapou.', 'info'); return; }
    if (S.progress >= 1) { land(); return; }
    // anéis/respingos de briga perto da boia
    if (S.phase === 'run' && Math.random() < dt * 4) {
      const b = bobberPos(S.tokenId);
      if (b) fx.ring(b.x, S.at[1], b.z, { r0: 0.1, r1: 0.6 + f.power * 0.6, dur: 0.8, alpha: 0.45 });
      if (b && Math.random() < 0.35) fx.splash(b.x, S.at[1], b.z, 0.25 + f.power * 0.35);
    }
    // HUD
    if (hud) {
      const tv = hud.querySelector('.bar.tension i'), pv = hud.querySelector('.bar.prog i'), ico = hud.querySelector('.fishico');
      const T = Math.min(1, S.tension);
      tv.style.width = (T * 100).toFixed(1) + '%';
      tv.style.background = T > 0.86 ? '#ff4d3d' : T < 0.2 ? '#5ab0ff' : T > 0.62 ? '#ffc23d' : '#5fd35f';
      pv.style.width = (S.progress * 100).toFixed(1) + '%';
      ico.style.left = `calc(${(S.progress * 100).toFixed(1)}% - 8px)`;
      ico.style.transform = S.phase === 'run' ? `translateY(${(Math.random() - 0.5) * 4}px) scaleX(-1)` : 'scaleX(-1)';
      hud.querySelector('.tv').textContent = T > 0.86 ? 'SOLTE!' : T < 0.2 ? 'FROUXA — recolha!' : S.phase === 'run' ? 'o peixe está puxando' : 'cansado';
      hud.querySelector('.pv').textContent = Math.round(S.progress * 100) + '%';
    }
    // progresso para os outros verem a boia chegando (≤ 3 Hz, só quando muda)
    S.syncT += dt;
    if (S.syncT > 0.33 && Math.abs(S.progress - S.syncedP) > 0.04) {
      S.syncT = 0; S.syncedP = S.progress;
      upd(S.tokenId, { 'fishing.p': r2(S.progress) });
    }
  }

  // ---------------------------------------------------------------- visual de todos (linha, boia, vara, ❗)
  const nibbles = new Map();
  const visuals = new Map(); // tokenId → { group, line, bobber, rod, mark, t0, landed }
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
  const lineMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false });
  const SEG = 18;
  function ensureVisual(v) {
    let s = visuals.get(v.e.id);
    if (s) return s;
    const group = new THREE.Group();
    group.userData.noPick = true;
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array((SEG + 1) * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const line = new THREE.Line(lg, lineMat);
    line.frustumCulled = false; line.raycast = () => { };
    const bobber = makeBobber();
    const rod = new THREE.Mesh(rodGeo(), rodMat());
    rod.raycast = () => { };
    const mark = iconSprite('❗', 0.45);
    mark.visible = false;
    group.add(line, bobber, rod, mark);
    app.engine.scene.add(group);
    s = { group, line, bobber, rod, mark, t0: performance.now() / 1000, landed: false, prog: 0 };
    visuals.set(v.e.id, s);
    return s;
  }
  function dropVisual(id) {
    const s = visuals.get(id);
    if (!s) return;
    s.group.removeFromParent();
    s.line.geometry.dispose();
    s.mark.material.dispose();
    visuals.delete(id);
  }
  function bobberPos(id) { const s = visuals.get(id); return s ? s.bobber.position : null; }

  registerTokenAddon({
    update(v, e, changes) {
      if (!changes || !('fishing' in changes || 'fishing.p' in changes)) return;
      if (!e.fishing) { dropVisual(e.id); return; }
      const s = ensureVisual(v);
      if (changes.fishing?.state === 'cast' || (changes.fishing && !s.state)) { s.t0 = performance.now() / 1000; s.landed = false; }
      s.state = e.fishing.state;
    },
    tick(v, dt, t) {
      const f = v.e.fishing;
      if (!f) { if (visuals.has(v.e.id)) dropVisual(v.e.id); return; }
      const s = ensureVisual(v);
      s.group.visible = v.root.visible;
      if (!s.group.visible) return;
      const p = v.displayPos;
      const H = Math.max(0.5, v.e.size?.[1] ?? 1.7);
      const at = f.at;
      const dx = at[0] - p.x, dz = at[2] - p.z, dl = Math.hypot(dx, dz) || 1;
      const ux = dx / dl, uz = dz / dl;
      // mão e ponta da vara (o boneco do pacote A desenha a vara; para outros tokens desenhamos uma)
      const doll = v.e.media?.type === 'doll';
      _a.set(p.x + ux * 0.25, p.y + H * 0.55, p.z + uz * 0.25);
      const reeling = f.state === 'reel';
      _b.set(p.x + ux * (doll ? 0.85 : 1.55), p.y + H * (reeling ? 0.95 : 1.1), p.z + uz * (doll ? 0.85 : 1.55));
      s.rod.visible = !doll;
      if (!doll) {
        _c.subVectors(_b, _a);
        const len = _c.length();
        s.rod.position.copy(_a);
        s.rod.scale.set(1, len, 1);
        s.rod.quaternion.setFromUnitVectors(_up, _c.normalize());
      }
      // boia
      const now = performance.now() / 1000;
      const q = world.query(at[0], at[2]);
      const wl = q ? q.info.level + world.wave(q.e, at[0], at[2]).y : at[1];
      const bp = s.bobber.position;
      let tension = 0.25;
      if (f.state === 'cast') {
        const k = Math.min(1, (now - s.t0) / 1.0);
        bp.set(_b.x + (at[0] - _b.x) * k, _b.y + (wl - _b.y) * k + Math.sin(k * Math.PI) * (1.2 + dl * 0.12), _b.z + (at[2] - _b.z) * k);
        tension = 0.02;
      } else {
        // recolhendo: a boia vem na direção do personagem (progresso sincronizado, suavizado)
        const target = f.state === 'reel' ? (S?.tokenId === v.e.id ? S.progress : (f.p || 0)) : 0;
        s.prog += (target - s.prog) * Math.min(1, dt * 4);
        const k = s.prog * 0.85;
        const side = f.state === 'reel' ? Math.sin(t * 2.3 + s.t0) * 0.6 * (1 - s.prog) : 0;
        const bx = at[0] + (p.x - at[0]) * k - uz * side, bz = at[2] + (p.z - at[2]) * k + ux * side;
        const qq = world.query(bx, bz) || q;
        const wl2 = qq ? qq.info.level + world.wave(qq.e, bx, bz).y : wl;
        let dip = 0;
        const nb = nibbles.get(v.e.id);
        if (nb) { nb.t += dt; dip = Math.sin(Math.min(1, nb.t / 0.35) * Math.PI) * nb.dip; if (nb.t > 0.35) nibbles.delete(v.e.id); }
        if (f.state === 'bite') dip = 0.06 + Math.abs(Math.sin(t * 14)) * 0.07;
        if (f.state === 'reel') dip = 0.04 + Math.abs(Math.sin(t * 9)) * 0.05;
        bp.set(bx, wl2 - dip + Math.sin(t * 2.1 + s.t0) * 0.01, bz);
        if (!s.landed) { s.landed = true; }
        tension = f.state === 'reel' ? 0.9 : f.state === 'bite' ? 0.6 : 0.25;
      }
      // anéis em volta da boia (todos veem, devagar)
      s.ringT = (s.ringT || 0) - dt;
      if (f.state !== 'cast' && s.ringT <= 0) { fx.ring(bp.x, wl, bp.z, { r0: 0.05, r1: f.state === 'wait' ? 0.35 : 0.6, dur: 1.2, alpha: 0.3 }); s.ringT = f.state === 'wait' ? 1.6 : 0.4; }
      s.mark.visible = f.state === 'bite';
      if (s.mark.visible) s.mark.position.set(bp.x, bp.y + 0.45 + Math.abs(Math.sin(t * 8)) * 0.1, bp.z);
      // linha (curva com barriga conforme a tensão)
      const arr = s.line.geometry.attributes.position.array;
      const sag = (1 - tension) * Math.min(1.5, _b.distanceTo(bp) * 0.12);
      for (let i = 0; i <= SEG; i++) {
        const k = i / SEG;
        arr[i * 3] = _b.x + (bp.x - _b.x) * k;
        arr[i * 3 + 1] = _b.y + (bp.y + 0.05 - _b.y) * k - Math.sin(k * Math.PI) * sag;
        arr[i * 3 + 2] = _b.z + (bp.z - _b.z) * k;
      }
      s.line.geometry.attributes.position.needsUpdate = true;
    },
    anim(v, want, { moving, dead }) {
      if (dead || moving || !v.e.fishing) return null;
      return v.e.fishing.state === 'cast' ? null : 'fish_reel';
    },
    dispose(v) { dropVisual(v.e.id); if (S?.tokenId === v.e.id) stop(); },
  });

  // ---------------------------------------------------------------- menus e ações
  const nearWater = e => !!castTarget(e);
  app.contextMenuProviders.push(({ entity, point }) => {
    const items = [];
    if (entity?.kind === 'token' && (app.perms?.canControl?.(entity) || st.isGM)) {
      if (S?.tokenId === entity.id) items.push({ icon: '⏹️', label: 'Parar de pescar (recolher a linha)', action: () => stop('Você recolheu a linha.') });
      else if (!entity.fishing && nearWater(entity)) items.push({ icon: '🎣', label: hasRod(entity) ? 'Pescar' : 'Pescar (precisa de vara de pesca)', action: () => start(entity.id) });
      if (st.isGM && app.inventory) items.push({ icon: '🎣', label: 'Dar vara de pesca', action: () => send('water.rod.give', { tokenId: entity.id }).then(() => app.toast(`🎣 ${entity.name || 'Token'} recebeu uma vara de pesca.`, 'ok')).catch(err => app.toast(err.message, 'error')) });
    } else if (entity?.kind === 'water' && point) {
      const tok = app.inventory?.actingToken?.() || null;
      if (tok && !S) {
        const pt = point.toArray ? point.toArray() : point;
        items.push({ icon: '🎣', label: `Pescar aqui (${tok.name || 'personagem'})`, action: () => start(tok.id, pt) });
      }
    } else if (entity?.kind === 'prop' && entity.primitive === 'water:fishing-rod' && app.inventory) {
      const tok = app.inventory.actingToken?.(entity.id);
      if (tok) items.push({ icon: '🎣', label: 'Pegar a vara de pesca', action: () => takeRod(tok.id, entity.id) });
    }
    return items;
  });
  function takeRod(tokenId, propId) {
    return send('water.rod.take', { tokenId, propId }).then(() => app.toast('🎣 Vara de pesca guardada no inventário.', 'ok')).catch(err => app.toast(err.message, 'error'));
  }
  app.defaultActions.push(entity => {
    if (entity?.kind !== 'prop' || entity.primitive !== 'water:fishing-rod' || !app.inventory) return null;
    const tok = app.inventory.actingToken?.(entity.id);
    return tok ? () => takeRod(tok.id, entity.id) : null;
  });
  app.interactLabelProviders?.push(e => (e?.kind === 'prop' && e.primitive === 'water:fishing-rod' ? 'Pegar a vara de pesca' : null));

  // objetos da pesca para pré-compilar (não aparecem até alguém pescar)
  const warmGroup = new THREE.Group();
  { const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3)); warmGroup.add(new THREE.Line(lg, lineMat), makeBobber(), new THREE.Mesh(rodGeo(), rodMat()), iconSprite('❗', 0.45)); }
  return {
    warmGroup,
    start, stop,
    get session() { return S ? { tokenId: S.tokenId, state: S.state, tension: S.tension, progress: S.progress, kind: S.kind } : null; },
    hook, press, hasRod, castTarget,
    /** Testes: força a fisgada agora. */
    _biteNow() { if (S && S.state === 'wait') S.biteAt = 0; },
  };
}
