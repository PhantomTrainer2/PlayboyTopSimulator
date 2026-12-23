// V5 (pacote Q2) — interface da água, dos bombeiros e do barro (cliente): menus do botão direito (pia, chuveiro, poço,
// fonte, hidrante, caminhão de bombeiros, chão/água, fogo, token), duplo clique/E (torneira abre/fecha; hidrante:
// acopla a mangueira ou abre o registro), recipientes no inventário (beber, encher na fonte mais perto, jogar à frente,
// esvaziar; o mestre define capacidade/água no ✏️ Editar), mangueira (F7 abre/fecha o jato; mirar no botão direito;
// aviso no canto com o tanque), Ajustes → 🚒 Água, bombeiros e barro, janela do mestre "Barro" por token, sons em 3D
// (torneira, hidrante, jato, sirene do caminhão — ids do registro editável) e efeitos sincronizados ('fw.fx').
import * as THREE from 'three';
import { h, clear, contextMenu } from '../ui/dom.js';
import { castRay } from '../engine/actionMode.js';
import { myFocus } from '../needs/client.js';
import { playItemSound } from '../items/sounds.js';
import {
  fwCfg, FW_DEFAULT, isVessel, vesselCap, waterIn, litros, isTap, isHydrant, isFireTruck, isStill, isShowerish, sourcePoint, sourceKind,
  hoseStart, truckWater, hydrantLeak, mudOf, SOURCE_LABEL, GULP, cannonPoint, FT, isPipe, isLoose, hydrantUsable,
} from './model.js';
import { SFX, playFw, loopUrl, sfxPreviews } from './sounds.js';
import { COL } from './render.js';

const r3 = n => Math.round(n * 1000) / 1000;

export function installFwUI(app, R) {
  const st = app.store;
  const cfg = () => fwCfg(st.state?.settings);
  const toastErr = err => app.toast(err?.message || String(err), 'error');
  const req = (t, payload) => app.socket.request(t, { sceneId: st.viewSceneId, ...payload });
  const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const alive = e => !!e && !app.scenes.isDead?.(e);
  injectStyle();

  // ================================================================ quem age
  const focusTok = () => myFocus(app);
  function actingNear(pos, max = Infinity) {
    const sel = app.interaction.selectedEntities().filter(e => e.kind === 'token' && app.interaction.canControl(e) && alive(e));
    const list = sel.length ? sel : st.isGM ? [] : (st.myTokens?.() || []).filter(alive);
    let best = null, bd = max;
    for (const t of list) { const d = flat(t.position, pos); if (d <= bd) { bd = d; best = t; } }
    return best || (sel.length === 1 ? sel[0] : null);
  }
  const canAct = e => e?.kind === 'token' && app.interaction.canControl(e) && alive(e) && !e.vehicleId && !e.mountId;
  /** V8 (B2): quem pode operar o canhão do teto (também de dentro do caminhão, no assento de operador). */
  const canOp = e => e?.kind === 'token' && app.interaction.canControl(e) && alive(e) && !e.mountId;
  async function walkTo(tok, pos, face = null) {
    const d = flat(tok.position, pos);
    if (d < 0.25) { if (face != null) await st.updateEntity(tok.id, { facing: r3(face) }).catch(() => { }); return; }
    const f = face ?? Math.atan2(pos[2] - tok.position[2], pos[0] - tok.position[0]);
    await st.moveToken(tok.id, pos.map(r3), r3(f));
    await sleep(Math.min(5000, 350 + d * 380));
  }
  /** Chega a `d` metros de um ponto (não anda se já está perto). */
  async function approach(tok, p, d = 0.8, max = 1.9) {
    if (!tok || flat(tok.position, p) <= max) return;
    const ang = Math.atan2(p[2] - tok.position[2], p[0] - tok.position[0]);
    await walkTo(tok, [p[0] - Math.cos(ang) * d, tok.position[1], p[2] - Math.sin(ang) * d], ang);
  }
  const anim = (id, name) => st.updateEntity(id, { anim: { name, t: Date.now() } }).catch(() => { });

  // ================================================================ recipientes
  const vessels = id => (app.inventory?.get?.(id)?.items || []).filter(isVessel);
  const withWater = id => vessels(id).filter(it => waterIn(it) > 0.004);
  const notFull = id => vessels(id).filter(it => vesselCap(it) - waterIn(it) > 0.004);
  const vtxt = it => `${it.icon || '🪣'} ${it.name} (${litros(waterIn(it))}/${litros(vesselCap(it))})`;
  async function fill(tok, itemId, { src = null, at = null } = {}) {
    try {
      if (src) { const p = sourcePoint(src); await approach(tok, p, sourceKind(src) === 'truck' ? 1.0 : 0.75, sourceKind(src) === 'truck' ? 2.6 : 1.9); }
      else if (at) await approach(tok, at, 1.0, 2.2);
      const r = await req('fw.fill', { tokenId: tok.id, itemId, srcId: src?.id || null, at });
      anim(tok.id, src && sourceKind(src) !== 'still' ? 'hold' : 'crouch');
      app.toast(`🫗 ${litros(r.water)} de ${litros(r.cap)}`, 'info', 1800);
      return r;
    } catch (err) { toastErr(err); return null; }
  }
  async function drink(tok, it) {
    try {
      const block = app.needs?.block?.(tok.id, { hunger: 0, thirst: 15, stomach: 6 });
      if (block) return app.toast(block, 'info', 3500);
      const r = await req('fw.drink', { tokenId: tok.id, itemId: it.id });
      anim(tok.id, 'drink');
      playItemSound(app, 'gulp', { position: [tok.position[0], tok.position[1] + 1.4, tok.position[2]], volume: 0.8 });
      app.playFx({ type: 'act.consume', id: tok.id, kind: 'drink', final: true, temp: { icon: it.icon || '🥤', entity: null } });
      return r;
    } catch (err) { toastErr(err); return null; }
  }
  async function pour(tok, it, at, mode = 'throw') {
    try {
      if (at && mode !== 'empty' && flat(tok.position, at) > 4.5) await approach(tok, at, 3.2, 4.5);
      anim(tok.id, mode === 'water' ? 'hold' : 'throw');
      const r = await req('fw.pour', { tokenId: tok.id, itemId: it.id, at, mode });
      if (r.fires) app.toast('🔥➡️💨 Fogo apagado!', 'ok', 2200);
      else if (r.cells) app.toast(`💦 ${r.cells} focos da grama apagados`, 'info', 2200);
      return r;
    } catch (err) { toastErr(err); return null; }
  }
  async function sip(tok, src) {
    try {
      const p = src ? sourcePoint(src) : null;
      if (p) await approach(tok, p, 0.6, 1.7);
      const block = app.needs?.block?.(tok.id, { hunger: 0, thirst: 15, stomach: 6 });
      if (block) return app.toast(block, 'info', 3500);
      const r = await req('fw.sip', { tokenId: tok.id, id: src?.id || null });
      if (r?.wait) return;
      anim(tok.id, 'drink');
      playItemSound(app, 'gulp', { position: [tok.position[0], tok.position[1] + 1.4, tok.position[2]], volume: 0.8 });
    } catch (err) { toastErr(err); }
  }
  /** Fonte mais perto do token (≤ 2,6 m): objeto ou água grande. */
  function nearestSource(tok) {
    let best = null, bd = 2.6;
    for (const e of Object.values(st.scene?.entities || {})) {
      if (e.kind !== 'prop' || !sourceKind(e)) continue;
      const p = sourcePoint(e);
      const d = flat(p, tok.position);
      if (d < bd) { bd = d; best = { src: e }; }
    }
    if (best) return best;
    const s = app.water?.surfaceAt?.(tok.position[0], tok.position[2], { y: tok.position[1] });
    if (s?.entityId) return { at: tok.position.slice() };
    // água a até 2 m em volta
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * Math.PI * 2, x = tok.position[0] + Math.cos(a) * 1.6, z = tok.position[2] + Math.sin(a) * 1.6;
      const w = app.water?.surfaceAt?.(x, z, { y: tok.position[1] });
      if (w?.entityId) return { at: [x, tok.position[1], z] };
    }
    return null;
  }
  const fillItems = (tok, opts, where) => notFull(tok.id).slice(0, 4).map(it => ({ icon: '🫗', label: `Encher ${it.name} ${where} (${litros(waterIn(it))}/${litros(vesselCap(it))})`, action: () => fill(tok, it.id, opts) }));
  const pourItems = (tok, at, what) => withWater(tok.id).slice(0, 3).map(it => ({ icon: '💦', label: `Jogar a água (${it.name}, ${litros(waterIn(it))}) ${what}`, action: () => pour(tok, it, at, 'throw') }));

  // ================================================================ mangueira
  const hose = (tok, op, extra = {}) => req('fw.hose', { tokenId: tok.id, op, ...extra }).catch(toastErr);
  const myNozzleTok = () => { const t = focusTok(); return t?.nozzle ? t : (st.myTokens?.() || []).find(x => x.nozzle) || null; };
  async function takeHose(tok, src) {
    const p = isFireTruck(src) ? hoseStart(src) : sourcePoint(src);
    await approach(tok, p, 0.9, 2.6);
    return hose(tok, 'take', { srcId: src.id });
  }
  async function attachHose(tok, hyd) {
    await approach(tok, sourcePoint(hyd), 0.7, 1.9);
    return hose(tok, 'attach', { hydrantId: hyd.id });
  }
  const jet = (tok, on) => hose(tok, 'jet', { on, dir: tok.nozzle?.aim ? undefined : (R.localDir.get(tok.id) || undefined) });
  const aimAt = (tok, p, on = true) => hose(tok, 'aim', { aim: p.map(r3), on });
  const trucksNear = (p, max) => Object.values(st.scene?.entities || {}).filter(e => isFireTruck(e) && flat(sourcePoint(e), p) <= max);
  const hydrantsNear = (p, max) => Object.values(st.scene?.entities || {}).filter(e => isHydrant(e) && flat(sourcePoint(e), p) <= max).sort((a, b) => flat(a.position, p) - flat(b.position, p));
  async function link(truck, hyd) {
    const tok = actingNear(sourcePoint(hyd), 30);
    try {
      if (tok && !st.isGM) await approach(tok, sourcePoint(hyd), 0.8, 2.6);
      await req('fw.link', { truckId: truck.id, hydrantId: hyd?.id || null, tokenId: tok?.id || null });
    } catch (err) { toastErr(err); }
  }
  async function hydrantOp(e, op) {
    const tok = st.isGM ? null : actingNear(e.position, 30);
    try {
      if (tok && (op === 'open' || op === 'close')) await approach(tok, sourcePoint(e), 0.7, 1.9);
      await req('fw.hydrant', { id: e.id, op, tokenId: tok?.id || null });
    } catch (err) { toastErr(err); }
  }
  async function tapToggle(e) {
    const tok = actingNear(e.position, 12);
    try {
      if (tok && !st.isGM) await approach(tok, sourcePoint(e), 0.6, 1.9);
      await req('fw.tap', { id: e.id, tokenId: tok?.id || null });
    } catch (err) { toastErr(err); }
  }

  app.keys.register('fw.jet', { label: 'Mangueira: abrir / fechar o jato', keys: ['F7'], group: 'Bombeiros' });
  app.keys.on('fw.jet', () => {
    // sempre consome a tecla (no Edge/Chrome o F7 sozinho pergunta sobre a "navegação por cursor")
    const tok = myNozzleTok();
    if (!tok || !(canAct(tok) || (tok.nozzle?.cannon && canOp(tok)))) { if (st.state && !st.isSpectator) app.toast('🧯 Pegue uma mangueira (caminhão de bombeiros ou hidrante) ou assuma o canhão do teto para usar o jato.', 'info', 2500); return true; }
    jet(tok, !tok.nozzle.on);
    return true;
  });

  // ================================================================ V8 (B2, 2.3e): mira livre TPS do jato
  // O jato segue o mouse em yaw e pitch como a lanterna (app.aim.dirOf: a mesma direção que os outros veem no tronco/braço). Sem mira
  // ativa (cabeça parada / dentro do caminhão no canhão) vale o ponto do cenário sob o ponteiro. A prévia local (R.localDir) é lida por
  // render.js a cada quadro — o jato segue o mouse sem esperar o servidor; ao servidor vai ~8×/s e só quando o ângulo muda (op 'aim').
  const ptr = { x: innerWidth / 2, y: innerHeight / 2 };
  window.addEventListener('pointermove', ev => { ptr.x = ev.clientX; ptr.y = ev.clientY; }, { passive: true, capture: true });
  const _rc = new THREE.Raycaster(), _nd = new THREE.Vector2(), _vd = new THREE.Vector3(), _og = new THREE.Vector3(), _dd = new THREE.Vector3();
  const aimOut = { yaw: 0, pitch: 0 };
  /** Origem aproximada do bico (mão ou pivô do canhão) → _og. */
  function nozzleOrigin(tok, v) {
    if (tok.nozzle?.cannon) { const tr = st.entity(tok.nozzle.src); if (tr?.position) { const sv = app.scenes.view(tr.id); const e2 = sv?.root ? { position: [sv.root.position.x, sv.root.position.y, sv.root.position.z], rotation: [0, sv.root.rotation.y, 0], scale: tr.scale } : tr; const p = cannonPoint(e2, []); return _og.set(p[0], p[1], p[2]); } }
    const hg = Math.min(2.2, Math.max(0.8, Number(tok.collider?.height) || 1.7));
    return _og.set(v.displayPos.x, v.displayPos.y + hg * 0.62, v.displayPos.z);
  }
  function aimDirFor(tok) {
    const v = app.scenes.view(tok.id);
    if (!v) return null;
    if (!tok.nozzle?.cannon) {
      const d = app.aim?.dirOf?.(tok.id, null, _vd, false);
      if (d) { aimOut.yaw = Math.atan2(d.z, d.x); aimOut.pitch = Math.asin(Math.max(-1, Math.min(1, d.y))); return aimOut; }
    }
    const cv = app.engine.canvas, r = cv.getBoundingClientRect();
    if (!r.width) return null;
    const o = nozzleOrigin(tok, v);
    _nd.set(((ptr.x - r.left) / r.width) * 2 - 1, -(((ptr.y - r.top) / r.height) * 2 - 1));
    _rc.setFromCamera(_nd, app.engine.camera);
    let hit;
    try { hit = castRay(app, _rc.ray.origin, _rc.ray.direction, 90, tok.id).point; } catch { hit = null; }
    if (hit) _dd.copy(hit).sub(o); else _dd.copy(_rc.ray.direction);
    if (_dd.lengthSq() < 0.25) _dd.copy(_rc.ray.direction);
    _dd.normalize();
    aimOut.yaw = Math.atan2(_dd.z, _dd.x); aimOut.pitch = Math.asin(Math.max(-1, Math.min(1, _dd.y)));
    return aimOut;
  }
  const wrapA = a => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };
  const sentAim = { id: null, yaw: 0, pitch: 0, t: 0 };
  let aimT = 0;
  app.frameHooks.push(dt => {
    if (!st.state || st.isSpectator) return;
    const tok = myNozzleTok();
    // prévia local só de quem tem o bico na mão e NÃO escolheu um ponto fixo (menu "Mirar o jato aqui")
    for (const id of R.localDir.keys()) if (!tok || id !== tok.id || tok.nozzle?.aim) R.localDir.delete(id);
    if (!tok?.nozzle || tok.nozzle.aim || !(canAct(tok) || (tok.nozzle.cannon && canOp(tok)))) return;
    if ((aimT += dt) < 0.05) return;
    aimT = 0;
    const d = aimDirFor(tok);
    if (!d) return;
    let L = R.localDir.get(tok.id);
    if (!L) R.localDir.set(tok.id, L = { yaw: d.yaw, pitch: d.pitch });
    L.yaw = d.yaw; L.pitch = Math.max(-0.6, Math.min(1.2, d.pitch));
    if (!tok.nozzle.on) return;
    const now = performance.now();
    const moved = sentAim.id !== tok.id || Math.abs(wrapA(L.yaw - sentAim.yaw)) > 0.03 || Math.abs(L.pitch - sentAim.pitch) > 0.03;
    if ((moved && now - sentAim.t >= 125) || now - sentAim.t > 4000) {
      sentAim.id = tok.id; sentAim.yaw = L.yaw; sentAim.pitch = L.pitch; sentAim.t = now;
      req('fw.hose', { tokenId: tok.id, op: 'aim', dir: { yaw: +L.yaw.toFixed(3), pitch: +L.pitch.toFixed(3) } }).catch(() => { });
    }
  });

  // ================================================================ menus do botão direito
  let lastXY = [200, 200];
  window.addEventListener('contextmenu', ev => { lastXY = [ev.clientX, ev.clientY]; }, true);
  const sub = (icon, label, items) => ({ icon, label: label + ' ▸', action: () => setTimeout(() => contextMenu(lastXY[0], lastXY[1], items), 0) });
  const nozzleItems = (tok, p) => {
    const out = [];
    if (!tok?.nozzle) return out;
    if (p) out.push({ icon: '🎯', label: 'Mirar o jato aqui (e abrir)', action: () => aimAt(tok, p, true) });
    out.push({ icon: '💦', label: tok.nozzle.on ? 'Fechar o jato (F7)' : 'Abrir o jato (F7)', action: () => jet(tok, !tok.nozzle.on) });
    if (tok.nozzle.aim) out.push({ icon: '↗️', label: 'Voltar à mira livre (o jato segue o mouse)', action: () => hose(tok, 'aim', { aim: null }) });
    out.push({ icon: '✋', label: tok.nozzle.cannon ? 'Largar o canhão do teto' : 'Largar a mangueira', action: () => hose(tok, 'drop') });
    return out;
  };
  app.contextMenuProviders.push(({ entity: e, point }) => {
    if (!st.state) return null;
    const out = [];
    // ---------- chão / água
    if (!e && point) {
      const p = point.toArray();
      const tok = actingNear(p, 25);
      if (!canAct(tok)) return null;
      const items = [];
      items.push(...nozzleItems(tok, p));
      const s = app.water?.surfaceAt?.(p[0], p[2], { y: p[1] });
      if (s?.entityId) items.push(...fillItems(tok, { at: p }, 'na água'));
      if (flat(tok.position, p) <= 12) {
        items.push(...pourItems(tok, p, 'aqui'));
        const can = withWater(tok.id).find(it => /regador|watering/i.test(it.name)) || withWater(tok.id)[0];
        if (can && !s?.entityId) items.push({ icon: '🌱', label: `Regar aqui (1 L de ${can.name})`, action: () => pour(tok, can, p, 'water') });
      }
      if (!items.length) return null;
      return items.length > 3 ? [sub('💧', 'Água', [{ header: `💧 ${tok.name}` }, ...items])] : items;
    }
    if (!e) return null;
    // ---------- token
    if (e.kind === 'token') {
      const tok = actingNear(e.position, 25);
      const items = [];
      if (canAct(e)) {
        for (const it of withWater(e.id).slice(0, 3)) items.push({ icon: '🥤', label: `Beber de ${it.name} (${litros(waterIn(it))})`, action: () => drink(e, it) });
        items.push(...nozzleItems(e, null));
      }
      if (canAct(tok) && tok.id !== e.id) items.push(...pourItems(tok, e.position, `em ${e.name || 'alguém'}`));
      if (tok?.nozzle && tok.id !== e.id) items.push({ icon: '🎯', label: `Mirar o jato em ${e.name || 'alguém'}`, action: () => aimAt(tok, e.position, true) });
      if (items.length) out.push(sub('💧', 'Água', [{ header: `💧 ${e.name || 'Token'}` }, ...items]));
      if (st.isGM) {
        const m = mudOf(e);
        if (m.f + m.b > 0) out.push({ icon: '🧽', label: 'Limpar o barro (mestre)', action: () => req('fw.token', { tokenIds: [e.id], mud: null }).catch(toastErr) });
        out.push(sub('🟫', 'Barro (mestre)', [{ header: '🟫 Sujar de barro' },
          { icon: '👟', label: 'Pés e canelas', action: () => req('fw.token', { tokenIds: [e.id], mud: { f: 1, b: m.b } }).catch(toastErr) },
          { icon: '🧍', label: 'Corpo inteiro', action: () => req('fw.token', { tokenIds: [e.id], mud: { f: 1, b: 1 } }).catch(toastErr) },
          { icon: '🧽', label: 'Limpo', action: () => req('fw.token', { tokenIds: [e.id], mud: null }).catch(toastErr) }]));
      }
      return out;
    }
    const tok = actingNear(e.position, 25);
    const can = canAct(tok);
    // ---------- objeto em chamas: água nele
    if (e.burn && can) {
      out.push(...pourItems(tok, e.position, 'no fogo'));
      if (tok.nozzle) out.push({ icon: '🎯', label: 'Mirar o jato no fogo', action: () => aimAt(tok, e.position, true) });
    }
    if (e.kind !== 'prop') return out.length ? out : null;
    const k = sourceKind(e);
    if (!k) return out.length ? out : null;
    if (k === 'tap') {
      out.push({ icon: '🚰', label: e.tap?.on ? 'Fechar a torneira' : 'Abrir a torneira', action: () => tapToggle(e) });
      if (can) out.push({ icon: '💧', label: 'Beber da torneira', action: () => sip(tok, e) });
    } else if (k === 'still' && can) out.push({ icon: '💧', label: 'Beber água daqui', action: () => sip(tok, e) });
    else if (k === 'hydrant') {
      const leak = hydrantLeak(e), pipe = isPipe(e), ok = hydrantUsable(e); // V9 (3.2d): cano quebrado = só registro geral/conserto/encher
      if (pipe) out.push({ icon: '💥', label: leak ? 'Cano quebrado — jorrando água!' : 'Cano quebrado (registro geral fechado)', disabled: true, action: () => { } });
      else if (!e.wreck) out.push({ icon: '🚒', label: e.hydrant?.open ? 'Fechar o registro do hidrante' : 'Abrir o registro do hidrante (jorra água)', action: () => hydrantOp(e, e.hydrant?.open ? 'close' : 'open') });
      else out.push({ icon: '💥', label: leak ? 'Hidrante quebrado — jorrando água!' : 'Hidrante quebrado (registro geral fechado)', disabled: true, action: () => { } });
      if (can && leak) out.push({ icon: '💧', label: 'Beber do jorro', action: () => sip(tok, e) });
      if (can && tok.nozzle && isFireTruck(st.entity(tok.nozzle.src)) && !e.hydrant?.hose && ok) out.push({ icon: '🔗', label: 'Acoplar a mangueira neste hidrante', action: () => attachHose(tok, e) });
      if (can && !tok.nozzle && ok && e.hydrant?.hose && !R.tokens.some(t => t.nozzle?.src === e.id)) out.push({ icon: '🧯', label: 'Pegar a mangueira do hidrante', action: () => takeHose(tok, e) });
      if (e.hydrant?.hose && (st.isGM || tok?.nozzle?.src === e.id)) out.push({ icon: '⛓️', label: 'Desacoplar a mangueira', action: () => hydrantOp(e, 'detach') });
      for (const tr of trucksNear(sourcePoint(e), cfg().linkLen)) {
        if (tr.ftruck?.link === e.id) out.push({ icon: '⛓️', label: `Desligar ${tr.name || 'o caminhão'} do hidrante`, action: () => link(tr, null) });
        else if (ok && (can || st.isGM)) out.push({ icon: '🚒', label: `Ligar ${tr.name || 'o caminhão'} a este hidrante (encher o tanque)`, action: () => link(tr, e) });
      }
      if (st.isGM) {
        const gm = [];
        if (e.wreck || pipe) gm.push({ icon: e.hydrant?.shut ? '🚰' : '🔧', label: e.hydrant?.shut ? 'Abrir o registro geral' : 'Fechar o registro geral (para o vazamento)', action: () => hydrantOp(e, e.hydrant?.shut ? 'unshut' : 'shut') });
        if (e.wreck || pipe || e.hydrant?.shut) gm.push({ icon: '🛠️', label: 'Consertar o hidrante', action: () => hydrantOp(e, 'repair') });
        if (app.bathroom?.render?.layer?.floods?.[e.id]) gm.push({ icon: '🧽', label: 'Secar a água espalhada', action: () => hydrantOp(e, 'dry') });
        if (gm.length) out.push(sub('🛠️', 'Hidrante (mestre)', [{ header: '🚒 Hidrante' }, ...gm]));
      }
    } else if (k === 'truck') {
      const c = cfg();
      const w = truckWater(e, c);
      if (can && !tok.nozzle && !tok.vehicleId) out.push({ icon: '🧯', label: `Pegar a mangueira (tanque ${Math.round(w)} L)`, action: () => takeHose(tok, e) });
      if (can && tok.nozzle?.src === e.id && !tok.nozzle.cannon) out.push({ icon: '↩️', label: 'Devolver a mangueira', action: () => hose(tok, 'drop') });
      // V8 (B2): canhão do teto — de quem está no assento "Canhão do teto (operador)" (ou em cima, ao lado do canhão); o mestre sempre
      const op = canOp(tok) && !tok.nozzle && (tok.vehicleId === e.id ? (tok.seat ?? 0) !== 0 : flat(cannonPoint(e), tok.position) <= FT.cannonReach + 0.5);
      if (op || (st.isGM && canOp(tok) && !tok?.nozzle)) out.push({ icon: '🎯', label: 'Operar o canhão do teto (o jato segue o mouse)', action: () => hose(tok, 'take', { srcId: e.id, cannon: true }) });
      if (tok?.nozzle?.cannon && tok.nozzle.src === e.id) out.push({ icon: '✋', label: 'Largar o canhão do teto', action: () => hose(tok, 'drop') });
      if (e.ftruck?.link) out.push({ icon: '⛓️', label: 'Desligar do hidrante', action: () => link(e, null) });
      else { const hyd = hydrantsNear(sourcePoint(e), c.linkLen).find(hydrantUsable); if (hyd && (can || st.isGM)) out.push({ icon: '🔗', label: `Ligar ao hidrante mais perto (${Math.round(flat(sourcePoint(e), sourcePoint(hyd)))} m) — enche o tanque`, action: () => link(e, hyd) }); }
      if (st.isGM) out.push(sub('🚒', `Tanque (${Math.round(w)}/${c.tankCap} L) (mestre)`, [{ header: '🚒 Tanque de água' },
        { icon: '🌊', label: 'Encher', action: () => req('fw.truck', { id: e.id, water: c.tankCap }).catch(toastErr) },
        { icon: '◐', label: 'Metade', action: () => req('fw.truck', { id: e.id, water: c.tankCap / 2 }).catch(toastErr) },
        { icon: '🕳️', label: 'Esvaziar', action: () => req('fw.truck', { id: e.id, water: 0 }).catch(toastErr) }]));
    }
    if (can && !(isPipe(e) && !hydrantLeak(e))) {
      const f = fillItems(tok, { src: e }, SOURCE_LABEL[k] || 'aqui');
      if (f.length) out.push(...(f.length > 2 ? [sub('🫗', 'Encher recipiente', [{ header: '🫗 Encher' }, ...f])] : f));
    }
    return out.length ? out : null;
  });

  // ================================================================ duplo clique / E
  app.defaultActions?.unshift(e => {
    if (e?.kind !== 'prop') return null;
    if (isTap(e)) return () => tapToggle(e);
    if (isHydrant(e) && hydrantUsable(e)) {
      const tok = actingNear(e.position, 12);
      if (canAct(tok) && tok.nozzle && isFireTruck(st.entity(tok.nozzle.src)) && !e.hydrant?.hose) return () => attachHose(tok, e);
      if (canAct(tok) && !tok.nozzle && e.hydrant?.hose) return () => takeHose(tok, e);
      return () => hydrantOp(e, e.hydrant?.open ? 'close' : 'open');
    }
    return null;
  });
  app.interactLabelProviders?.unshift(e => {
    if (e?.kind !== 'prop') return null;
    if (isTap(e)) return e.tap?.on ? 'Fechar a torneira' : 'Abrir a torneira';
    if (isHydrant(e) && !isLoose(e) && !isPipe(e)) {
      const tok = focusTok();
      if (tok?.nozzle && isFireTruck(st.entity(tok.nozzle.src)) && !e.hydrant?.hose && !e.wreck) return 'Acoplar a mangueira';
      if (tok && !tok.nozzle && !e.wreck && e.hydrant?.hose) return 'Pegar a mangueira';
      return e.wreck ? 'Hidrante quebrado' : e.hydrant?.open ? 'Fechar o hidrante' : 'Abrir o hidrante';
    }
    return null;
  });

  // ================================================================ inventário
  function vesselBox(kctx) {
    const it = kctx.item;
    if (!isVessel(it)) return null;
    const cap = vesselCap(it), w = waterIn(it);
    const tok = kctx.token || (typeof kctx.ref === 'string' && !kctx.ref.startsWith('actor:') ? st.entity(kctx.ref) : null);
    const box = h('div', h('div.inv-stat', h('span', '💧 Água'), h('div.inv-meter', h('i', { style: { width: Math.round(w / cap * 100) + '%', background: '#5aa9e6' } })), h('span', `${litros(w)} / ${litros(cap)}`)));
    if (tok?.kind === 'token' && (kctx.own || st.isGM) && canAct(tok)) {
      const acts = h('div.inv-actions');
      if (cap - w > 0.004) acts.append(h('button.mini', { title: 'Torneira, chuveiro, poço, fonte, hidrante, caminhão de bombeiros ou água (rio, lago, mar) a até ~2,5 m', onclick: () => { const s = nearestSource(tok); if (!s) return app.toast('🫗 Nenhuma água por perto (até ~2,5 m): torneira, poço, fonte, rio…', 'info', 3500); fill(tok, it.id, s).then(() => kctx.rerender?.()); } }, '🫗 Encher aqui'));
      if (w > 0.004) {
        if (it.kind !== 'vessel') acts.append(h('button.mini', { onclick: () => drink(tok, it).then(() => kctx.rerender?.()) }, `🥤 Beber (${litros(Math.min(GULP, w))})`));
        acts.append(h('button.mini', { title: 'Joga toda a água ~1,6 m à frente (apaga fogo pequeno, molha quem estiver lá). Para mirar: botão direito no chão/fogo/token.', onclick: () => pour(tok, it, null, 'throw').then(() => kctx.rerender?.()) }, '💦 Jogar à frente'));
        acts.append(h('button.mini', { onclick: () => pour(tok, it, null, 'empty').then(() => kctx.rerender?.()) }, '🚿 Esvaziar'));
      }
      box.append(acts);
    }
    return box;
  }
  function hookInventory() {
    const inv = app.inventory;
    if (!inv || inv._fwHooked) return;
    inv._fwHooked = true;
    inv.registerKind('vessel', {
      label: 'Recipiente', icon: '🪣', stack: false,
      use: async ctx => { const tok = ctx.token; if (!tok) throw new Error('Escolha quem bebe'); return drink(tok, ctx.item); },
      useLabel: it => (waterIn(it) > 0.004 ? '🥤 Beber' : null),
      details: kctx => vesselBox(kctx),
      fields: [
        { key: 'cap', label: 'Capacidade (L)', type: 'number', min: 0.05, max: 200, hint: 'copo 0,3 · cantil 1 · balde 10' },
        { key: 'water', label: 'Água dentro (L)', type: 'number', min: 0, max: 200 },
      ],
    });
    inv.detailExtras ||= []; inv.editorExtras ||= []; inv.slotDecor ||= [];
    // nível da água no quadradinho do recipiente
    inv.slotDecor.push((it, cell) => { if (!isVessel(it)) return; const k = waterIn(it) / vesselCap(it); cell.append(h('span.inv-bar.fw-water', { title: `💧 ${litros(waterIn(it))} / ${litros(vesselCap(it))}` }, h('i', { style: { width: Math.round(k * 100) + '%', background: '#5aa9e6' } }))); });
    inv.detailExtras.push(kctx => (kctx.item && kctx.item.kind !== 'vessel' ? vesselBox(kctx) : null));
    inv.editorExtras.push(v => {
      if (!st.isGM || v.kind === 'vessel') return null;
      v.data ||= {};
      const auto = vesselCap({ ...v, data: { ...v.data, cap: undefined } });
      return [h('div.nd-sec', '🪣 Recipiente'),
        h('label.form-row', { title: 'Litros que cabem (0 = não é recipiente; vazio = pelo nome: copo, cantil, balde…)' }, h('span', 'Capacidade (L)'),
          h('input', { type: 'number', min: 0, max: 200, step: 0.05, value: v.data.cap ?? '', placeholder: auto ? `pelo nome: ${auto}` : 'não é recipiente', oninput: ev => { if (ev.target.value === '') delete v.data.cap; else v.data.cap = +ev.target.value; } })),
        h('label.form-row', h('span', 'Água dentro (L)'), h('input', { type: 'number', min: 0, max: 200, step: 0.05, value: v.data.water ?? '', oninput: ev => { if (ev.target.value === '') delete v.data.water; else v.data.water = +ev.target.value; } }))];
    });
  }
  setTimeout(hookInventory, 0);

  // ================================================================ aviso da mangueira (canto esquerdo)
  const pill = h('div.fw-pill', { style: { display: 'none' } });
  document.body.append(pill);
  let pillKey = '';
  setInterval(() => {
    const tok = st.state && !st.isSpectator ? myNozzleTok() : null;
    if (!tok) { if (pill.style.display !== 'none') pill.style.display = 'none'; pillKey = ''; return; }
    const src = st.entity(tok.nozzle.src);
    const c = cfg();
    const tank = isFireTruck(src) ? `tanque ${Math.round(truckWater(src, c))} L` : isHydrant(src) ? 'hidrante (sem fim)' : '—';
    const d = src && !tok.nozzle.cannon ? Math.round(flat(hoseStart(src), tok.position)) : 0;
    const key = `${tok.id}|${tok.nozzle.on}|${tank}|${d}|${!!tok.nozzle.aim}|${!!tok.nozzle.cannon}`;
    pill.style.display = '';
    if (key === pillKey) return;
    pillKey = key;
    clear(pill);
    pill.append(h('span', tok.nozzle.cannon ? `🎯 Canhão do teto · ${tank}` : `🧯 Mangueira · ${tank} · ${d}/${c.hoseLen} m`),
      h('button.mini' + (tok.nozzle.on ? '.primary' : ''), { title: 'F7', onclick: () => jet(tok, !tok.nozzle.on) }, tok.nozzle.on ? '💦 Jato aberto (F7)' : '💦 Abrir jato (F7)'),
      h('button.mini', { title: 'Largar a mangueira', onclick: () => hose(tok, 'drop') }, '✋'),
      h('span.hint', tok.nozzle.aim ? '🎯 mirando um ponto fixo' : 'o jato segue o mouse (Y = câmera de mira) · botão direito: mirar um ponto'));
  }, 400);

  // ================================================================ Ajustes (mestre)
  app.settingsSections.push({
    title: '🚒 Água, bombeiros e barro',
    render(outer) {
      const box = h('div');
      outer.append(box);
      const draw = () => {
        clear(box);
        if (!st.isGM) { box.append(h('div.hint', 'Torneiras, recipientes (copo, cantil, balde…), hidrantes e mangueiras (F7 abre o jato), caminhão de bombeiros e barro na chuva. O mestre configura a mesa.')); return; }
        const c = cfg();
        const save = changes => app.socket.request('fw.cfg', { changes }).then(draw).catch(toastErr);
        const chk = (k, label, title) => h('label.check-row', { title }, h('input', { type: 'checkbox', checked: !!c[k], onchange: ev => save({ [k]: ev.target.checked }) }), label);
        const num = (k, label, min, max, step, title) => h('label.form-row', { title }, h('span', label), h('input', { type: 'number', min, max, step, value: c[k], onchange: ev => save({ [k]: +ev.target.value }) }));
        box.append(
          h('div.nd-sec', '🧯 Mangueira e caminhão'),
          num('hoseLen', 'Comprimento da mangueira (m)', 5, 200, 1), num('jetRange', 'Alcance do jato (m)', 3, 40, 1), num('jetFlow', 'Vazão do jato (L/s)', 1, 200, 1),
          num('jetRadius', 'Raio que o jato apaga (m)', 0.5, 8, 0.1), num('fireNeed', 'Água para apagar objetos (×)', 0.1, 10, 0.1, 'Objeto maior precisa de mais litros (carro ~50 L, fogueira ~6 L)'),
          chk('jetKnock', 'O jato derruba (e faz tremer no chão) quem ele atinge'), num('wetMin', 'Molhado deixado pelo jato seca em (min)', 1, 240, 1, 'Chão, fachadas e janelas escurecem onde o jato bateu e secam aos poucos'),
          num('tankCap', 'Tanque do caminhão (L)', 100, 30000, 100), num('refill', 'Enchendo no hidrante (L/s)', 1, 500, 1), num('linkLen', 'Caminhão ↔ hidrante (m máx.)', 5, 120, 1), num('hoses', 'Mangueiras por caminhão', 1, 6, 1),
          h('div.nd-sec', '🚒 Hidrante vazando'),
          chk('leak', 'A água do hidrante aberto/quebrado se espalha (paredes e portas seguram)'),
          num('leakRate', 'Quebrado (m²/s)', 0, 20, 0.1), num('openRate', 'Registro aberto (m²/s)', 0, 20, 0.1), num('leakMax', 'Área máxima (m²)', 5, 4000, 5),
          h('div.nd-sec', '🟫 Barro'),
          chk('mud', 'Chuva em terra/grama vira barro (suja pés e canelas; correndo respinga; caído suja o corpo)'),
          chk('splash', 'Respingos de barro correndo'),
          num('mudWet', 'Chão molhado para virar barro (0–1)', 0, 1, 0.05, '0,35 ≈ 2 minutos de chuva'), num('mudDirt', 'Sujeira 🧼 do barro (×)', 0, 10, 0.1),
          num('mudSlip', 'Chance de escorregar correndo (%/s)', 0, 100, 0.5), num('mudFade', 'Barro dos pés sai sozinho em (min; 0 = só lavando)', 0, 1440, 1), num('bodyFade', 'Barro do corpo sai sozinho em (min; 0 = só lavando)', 0, 1440, 1),
          h('div.nd-quick', h('button.mini', { onclick: () => save(Object.fromEntries(Object.entries(FW_DEFAULT))) }, '↺ Padrão')),
          h('div.hint', 'Lavar o barro: chuveiro/banheira ligados, entrar em rio/lago/mar fundo ou levar um jato de mangueira/hidrante. O hidrante só vaza com o sistema de banheiro ligado (a água usa a mesma grade de inundação).'));
      };
      draw();
    },
  });

  // ================================================================ efeitos e sons sincronizados
  app.registerFx('fw.fx', f => {
    const k = f.k;
    if (k === 'fill') {
      const v = f.id && app.scenes.view(f.id);
      const p = f.p;
      if (v && p) {
        const hand = [v.displayPos.x, v.displayPos.y + 0.9, v.displayPos.z];
        if (f.src === 'water' || f.src === 'still') { R.splash([p[0], p[1], p[2]], 14, COL.foam, 0.8, 0.5, 0.9); }
        else R.stream(p, hand, 1300, { rate: 120, T: 0.18, size: 0.8 });
      }
      if (p) playFw(app, SFX.fill, p, 0.8);
    } else if (k === 'sip') {
      if (f.p) R.splash(f.p, 6, COL.foam, 0.6, 0.3, 0.7);
    } else if (k === 'throw') {
      const L = Number(f.L) || 0.3;
      const n = Math.min(320, Math.round(30 + 26 * L));
      const T = f.mode === 'empty' ? 0.25 : f.mode === 'water' ? 0.5 : 0.42;
      R.arc(f.from, f.to, n, T, COL.water, f.mode === 'water' ? 0.25 : 0.5, 1.3);
      R.later(T * 1000, f.to, Math.min(90, Math.round(12 + 8 * L)), COL.foam, { up: 1.8, out: 1.0 + 0.1 * L });
      playFw(app, SFX.throw, f.to, Math.min(1, 0.4 + L / 12));
    } else if (k === 'couple') {
      if (f.p) playFw(app, SFX.couple, f.p, 0.9);
    } else if (k === 'knock') {
      if (f.p) { R.splash([f.p[0], f.p[1], f.p[2]], 18, COL.foam, 1.8, 1.4, 1.3); playFw(app, SFX.throw, f.p, 0.7); }
    } else if (k === 'mudfall') {
      if (f.p) R.splash([f.p[0], f.p[1], f.p[2]], 40, COL.mud, 1.8, 1.6, 1.4);
    }
  });
  // loops: torneiras, hidrantes, jatos, sirene do caminhão (segue o caminhão 10×/s)
  const loops = new Map();
  let loopT = 0;
  app.frameHooks.push(dt => {
    if ((loopT += dt) < 0.1 || !st.state) return;
    const slow = loopT;
    loopT = 0;
    const a = app.audio;
    if (!a) return;
    const want = (loops._want ||= new Map());
    want.clear();
    for (const e of R.taps) if (e.tap?.on) want.set('fwtap-' + e.id, { url: loopUrl('tap'), sid: SFX.tap, position: sourcePoint(e), volume: 0.4, refDistance: 1.2, maxDistance: 18 });
    for (const e of R.hydrants) { const k = hydrantLeak(e); if (k) { const r = app.scenes.view(e.id)?.root; const p = r ? [r.position.x, r.position.y + 0.6, r.position.z] : [e.position[0], e.position[1] + 0.6, e.position[2]]; want.set('fwhyd-' + e.id, { url: loopUrl('leak'), sid: SFX.leak, position: p, volume: k === 'broken' ? 0.85 : 0.6, refDistance: 2, maxDistance: 40, moving: true }); } }
    for (const e of R.tokens) if (e.nozzle?.on) { const v = app.scenes.view(e.id); const p = v ? [v.displayPos.x, v.displayPos.y + 1, v.displayPos.z] : e.position; want.set('fwjet-' + e.id, { url: loopUrl('jet'), sid: SFX.jet, position: p, volume: 0.7, refDistance: 2, maxDistance: 45, moving: true }); }
    for (const e of R.trucks) if (e.vehicle?.siren) { const v = app.scenes.view(e.id); const p = v?.root ? [v.root.position.x, v.root.position.y + 2.6, v.root.position.z] : e.position; want.set('fwsir-' + e.id, { url: loopUrl('siren'), sid: SFX.siren, position: p, volume: 0.9, refDistance: 6, maxDistance: 220, moving: true }); }
    for (const [k] of loops) if (!want.has(k)) { a.removeSpot(k); loops.delete(k); }
    for (const [k, o] of want) {
      const { moving, ...opts } = o;
      if (!loops.has(k)) { loops.set(k, 1); a.addSpot(k, { ...opts, loop: true, playing: true }); }
      else if (moving) a.updateSpot(k, { position: opts.position });
    }
    void slow;
  });
  app.sfxPreviews = { ...(app.sfxPreviews || {}), ...sfxPreviews(app) };

  /** V9 (3.2d): o visual do hidrante quebrado é deste módulo (o cano) — destruction/fire.js consulta antes de esconder o objeto. */
  const ownsLook = e => isHydrant(e) && !isLoose(e) && e.wreck?.s === 'broken';
  return { fill, drink, pour, sip, takeHose, attachHose, jet, aimAt, hose, link, hydrantOp, tapToggle, vessels, nearestSource, ownsLook };
}

function injectStyle() {
  if (document.getElementById('fw-style')) return;
  const s = document.createElement('style');
  s.id = 'fw-style';
  s.textContent = `
.fw-pill { position: fixed; left: 14px; bottom: 172px; z-index: 46; display: flex; gap: 6px; align-items: center; padding: 5px 10px; border-radius: 999px; font-size: 12px;
  background: rgba(120, 22, 18, .92); color: #fff4ee; border: 1px solid rgba(255, 140, 110, .6); box-shadow: 0 4px 14px rgba(0,0,0,.35); max-width: calc(100vw - 28px); flex-wrap: wrap; }
.fw-pill .hint { color: #ffd9cc; opacity: .85; font-size: 11px; }
.fw-pill button.mini { padding: 1px 8px; }
body.ui-hidden .fw-pill, body.stream .fw-pill { display: none !important; }
`;
  document.head.append(s);
}
