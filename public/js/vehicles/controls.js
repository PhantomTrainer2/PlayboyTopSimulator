// Controles e interface dos veículos: API (entrar/sair...), atalhos, HUD de direção, menus de contexto,
// chaves/ignição, buzinas (escolher ou importar áudio), caçamba basculante, combustível (bomba, posto,
// galão), dano/vidros por armas, perícia ao volante (mestre) e painel do mestre (falhas dos faróis).
//
// Dentro do veículo as teclas são do veículo: um ouvinte de captura intercepta Espaço/Ctrl/C (pulo e
// agachar do pacote B), L, H, Z/X/V, J, K, B, R e E antes de qualquer outro módulo (pedido 41).
import * as THREE from 'three';
import { isVehicleEntity } from './manager.js';
import { HORNS, ENGINES } from './sound.js';
import { skillOf, skillText, skillKind } from './handling.js';
import { h, clear, modal, isWindowOpen } from '../ui/dom.js';

const CSS = `
.veh-hud{position:fixed;left:50%;bottom:86px;transform:translateX(-50%);z-index:30;pointer-events:none;display:none;
  background:linear-gradient(180deg,rgba(14,16,22,.82),rgba(8,9,12,.9));border:1px solid rgba(255,255,255,.12);border-radius:14px;
  padding:8px 16px 8px 14px;color:#e9eef5;font:600 13px Inter,system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.45);gap:16px;align-items:center}
.veh-hud.on{display:flex}
.veh-hud .spd{font:800 30px/1 Inter,system-ui,sans-serif;min-width:64px;text-align:right;font-variant-numeric:tabular-nums}
.veh-hud .unit{font-size:11px;opacity:.6;margin-left:3px}
.veh-hud .gear{font:800 20px/1 monospace;min-width:22px;text-align:center;color:#7fd0ff}
.veh-hud .bars{display:flex;flex-direction:column;gap:4px;min-width:130px}
.veh-hud .bar{height:7px;border-radius:4px;background:rgba(255,255,255,.12);overflow:hidden}
.veh-hud .bar i{display:block;height:100%;border-radius:4px}
.veh-hud .lbl{font-size:10px;opacity:.7;display:flex;justify-content:space-between;gap:8px}
.veh-hud .ico{display:flex;gap:6px;font-size:16px}
.veh-hud .ico span{opacity:.25;transition:opacity .1s}.veh-hud .ico span.on{opacity:1}
.veh-hud .keys{font-size:10px;opacity:.55;max-width:260px;line-height:1.35}
.veh-hint{position:fixed;left:50%;bottom:150px;transform:translateX(-50%);z-index:30;pointer-events:none;display:none;
  background:rgba(10,12,16,.8);border:1px solid rgba(255,255,255,.15);border-radius:10px;padding:6px 12px;color:#fff;font:600 13px Inter,system-ui,sans-serif}
.veh-hint.on{display:block}
.veh-hint kbd{background:#2b3140;border:1px solid #4a5468;border-radius:5px;padding:1px 6px;margin-right:4px;font:700 12px monospace}
.veh-horns{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.veh-horns button{text-align:left}
.veh-horns button.sel{outline:2px solid #7fd0ff}`;

export function installControls(app, mgr) {
  const st = app.store, K = app.keys;
  const G = 'Veículos e montarias';
  // V8 (1.4): as teclas padrão moram em engine/keys.js (DEFAULT_BINDS). veh.enter / handbrake / up / down / lights são
  // ALIASES: usam a tecla de Interagir / Pular / Correr / Lanterna (sem duplicata); sigL/sigR/hazard/engine/tip têm teclas próprias.
  K.register('veh.enter', { label: 'Entrar / sair do veículo ou montaria', group: G });
  K.register('veh.lights', { label: 'Faróis (dirigindo)', group: G });
  K.register('veh.horn', { label: 'Buzina (segure)', group: G });
  K.register('veh.sigL', { label: 'Seta para a esquerda', group: G });
  K.register('veh.sigR', { label: 'Seta para a direita', group: G });
  K.register('veh.hazard', { label: 'Pisca-alerta', group: G });
  K.register('veh.siren', { label: 'Sirene (viatura): longa → curta → desliga', group: G });
  K.register('veh.engine', { label: 'Ligar/desligar o motor (precisa da chave)', group: G });
  K.register('veh.handbrake', { label: 'Freio de mão / pular (montaria, skate)', group: G });
  K.register('veh.up', { label: 'Subir (helicóptero, spinner, elefante psíquico) / cabrar (avião)', group: G });
  K.register('veh.down', { label: 'Descer (helicóptero, spinner) / picar (avião)', group: G });
  K.register('veh.tip', { label: 'Bascular a caçamba (caminhão)', group: G });

  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  const hud = document.createElement('div'); hud.className = 'veh-hud';
  hud.innerHTML = `<div><span class="spd">0</span><span class="unit">km/h</span></div><div class="gear">P</div>
    <div class="bars"><div class="lbl"><span class="fl">Combustível</span><span class="fv"></span></div><div class="bar"><i class="fb" style="background:#f5b942"></i></div>
    <div class="lbl"><span>Estado</span><span class="hv"></span></div><div class="bar"><i class="hb" style="background:#4fd27a"></i></div>
    <div class="lbl"><span class="sk"></span></div></div>
    <div class="ico"><span class="i-k" title="Chave">🔑</span><span class="i-l" title="Faróis">💡</span><span class="i-sl">⬅️</span><span class="i-sr">➡️</span><span class="i-s" title="Sirene">🚨</span></div>
    <div class="keys"></div>`;
  document.body.appendChild(hud);
  const hint = document.createElement('div'); hint.className = 'veh-hint'; document.body.appendChild(hint);
  const $ = s => hud.querySelector(s);

  // ---------------------------------------------------------------- API
  const myToken = () => {
    const cam = app.cameras;
    if (cam.mode === 'follow' && cam.followTarget?.e && app.interaction.canControl(cam.followTarget.e)) return cam.followTarget.e;
    const sel = app.interaction.selectedEntities?.().find(e => e.kind === 'token' && app.interaction.canControl(e));
    return sel || st.myTokens()[0] || null;
  };
  const tokenPos = t => app.scenes.view(t.id)?.displayPos || new THREE.Vector3(...t.position);
  const vehPos = id => app.scenes.view(id)?.root.position || new THREE.Vector3(...(st.entity(id)?.position || [0, 0, 0]));
  const reach = id => { const m = mgr.metaOf(id); return m ? (m.type === 'spinner' ? 4 : Math.max(m.size[0], m.size[2]) / 2 + 2.2) : 4; };
  // V9 (F7): no spinner é preciso estar perto também na altura (o servidor confere o mesmo: 3D ≤ 4 m e |dy| ≤ 1,5 m)
  const spinnerOff = (t, id) => { if (mgr.metaOf(id)?.type !== 'spinner') return false; const p = tokenPos(t), v = vehPos(id); return p.distanceTo(v) > 4 || Math.abs(p.y - v.y) > 1.5; };
  // V5 (36): veículo destruído continua "entrável" (não anda até reparar); montaria morta não se monta
  const wreckedV = e => !!(e?.vehicle?.wreck || e?.wreck?.s === 'exploded' || e?.wreck?.s === 'burnt');
  const mountDead = e => /^mount:/.test(e?.primitive || '') && (wreckedV(e) || !!e.vehicle?.dead || !!e.dead || (typeof e.interact?.hp === 'number' && e.interact.hp <= 0 && (e.interact.maxHp ?? 1) > 0));
  const deadMe = t => !!t && !st.isGM && !!app.scenes.isDead?.(t); // V5 (80): morto não entra, não sai, não abre portas
  const nearestVehicle = (t, max = null) => {
    let best = null, bd = Infinity;
    const p = tokenPos(t);
    for (const id of mgr.ids) { if (mountDead(st.entity(id)) || (max === null && spinnerOff(t, id))) continue; const d = vehPos(id).distanceTo(p); const r = max ?? reach(id); if (d < r && d < bd) { bd = d; best = id; } }
    return best;
  };
  const tokenHasKey = (t, vid) => !!t && (t.inventory?.items || []).some(it => it?.kind === 'key' && (it.data?.vehicleId === vid || it.data?.master));
  const keyState = (e, t) => {
    const meta = mgr.metaOf(e.id);
    if (!meta?.key) return 'none';
    if (e.vehicle?.keyIn !== false) return 'in';
    return tokenHasKey(t, e.id) ? 'mine' : 'missing';
  };

  async function enter(tokenId, vehicleId, seat = null) {
    const t = st.entity(tokenId), v = st.entity(vehicleId);
    if (!t || !v) throw new Error('Token ou veículo não encontrado');
    const meta = mgr.metaOf(vehicleId);
    if (!meta) throw new Error('Veículo ainda carregando');
    if (mountDead(v)) { app.toast('💀 Este animal está morto — não dá para montar.', 'info'); return null; }
    if (!st.isGM && (meta.type === 'spinner' ? t.vehicleId !== vehicleId && spinnerOff(t, vehicleId) : tokenPos(t).distanceTo(vehPos(vehicleId)) > reach(vehicleId) + 1)) { app.toast('🚶 Chegue mais perto do veículo.', 'info'); return null; }
    // V9 (3.2f): carro do trânsito com motorista NPC — sem escolher o lugar, o pedido vai para o banco do motorista
    const jackable = () => !!v.vehicle?.traffic && !!mgr.driverOf(vehicleId)?.npc;
    if (seat === null) seat = t.vehicleId !== vehicleId && jackable() ? 0 : mgr.freeSeat(vehicleId, 0);
    if (seat < 0) { app.toast('🚫 Não há lugar livre.', 'info'); return null; }
    const s = meta.seats[seat];
    const switching = t.vehicleId === vehicleId;
    const from = tokenPos(t).toArray().map(n => Math.round(n * 1000) / 1000);
    const request = () => st.interact(vehicleId, switching ? 'seat' : 'enter', {
      tokenId, seat, pose: s.pose, door: s.door ?? (seat === 0 ? 0 : 1), cap: meta.fuel || 0, from,
      dur: switching ? 0.6 : meta.boardTime || 1.1, anim: switching ? null : (meta.boardAnim ?? 'enter_car'), keyed: !!meta.key, slots: meta.trunkSlots || 12, invName: meta.trunkLabel, noLid: !!meta.noLid,
    });
    let r = await request();
    if (r?.result === 'occupied' && seat === 0 && !switching && jackable()) { // V9 (3.2f): tira o motorista NPC e entra
      const h = await st.interact(vehicleId, 'hijack', { tokenId });
      if (h?.result !== 'hijacked') {
        app.toast(h?.result === 'moving' ? '🚗 Espere o carro parar.' : h?.result === 'far' ? '🚶 Chegue mais perto do veículo.' : '🚫 Esse lugar está ocupado.', 'info');
        return h;
      }
      r = await request();
    }
    app.resetInputState?.('vehicle', { keepLook: true }); // V8 (1.6a): entrar não herda arrasto/teclas presas
    const msg = { far: '🚶 Chegue mais perto do veículo.', occupied: '🚫 Esse lugar está ocupado.', locked: '🔒 Está trancado.', dead: '💀 Este animal está morto — não dá para montar.' }[r?.result];
    if (msg || r?.result === 'dead') { app.toast(msg || '☠️ Morto não interage com nada até ser revivido.', 'info'); return r; }
    if (r?.result === 'wreck') app.toast('💥 Veículo destruído: dá para entrar, mas ele não anda nem liga até o mestre reparar.', 'info', 4500);
    if (seat === 0 && app.interaction.canControl(t)) {
      const tv = app.scenes.view(tokenId);
      if (tv && (app.cameras.mode !== 'follow' || app.cameras.followTarget !== tv)) { app.cameras.setMode('follow', { view: tv }); app._refreshCamButtons?.(); }
      const m = meta.type;
      const tips = m === 'spinner' ? `W/S frente/ré · A/D girar · ${K.label('veh.up')} sobe · ${K.label('veh.down')} desce · sem comando ele fica parado no ar`
        : m === 'heli' ? `W/S frente/trás · A/D girar · ${K.label('veh.up')} sobe · ${K.label('veh.down')} desce`
        : m === 'plane' ? `W/S acelerador · A/D inclinar · ${K.label('veh.up')} cabrar · ${K.label('veh.down')} picar`
          : m === 'boat' && meta.sail ? 'W iça as velas · S recolhe · A/D leme — o vento empurra'
            : meta.psychic ? `W anda · Shift corre · A/D vira · ${K.label('veh.up')} sobe · ${K.label('move.crouch')} desce · ${K.label('veh.fire')} LASER`
              : m === 'mount' ? `W anda · Shift galopa · A/D vira · ${K.label('veh.handbrake')} pula`
                : m === 'board' ? `W rema · S freia · A/D inclina · ${K.label('veh.handbrake')} ollie · Shift manual`
                  : m === 'bike' && meta.wheelie ? `W acelera · S freia · A/D inclina · Shift+W empina · Shift+A/D cavalo de pau · ${K.label('veh.horn')} buzina`
                    : `W acelera · S freia/ré · A/D vira · ${K.label('veh.handbrake')} freio de mão · Shift+A/D cavalo de pau · ${K.label('veh.lights')} faróis · ${K.label('veh.horn')} buzina`;
      app.toast(`${m === 'mount' ? '🐎 Montado' : m === 'board' ? '🛹 No skate' : '🚗 Dirigindo'}: ${tips} · ${K.label('veh.enter')} sai.`, 'info', 7000);
      if (r?.result === 'nokey') app.toast(`🔑 Sem a chave deste veículo — o motor não liga (${K.label('veh.engine')} tenta de novo).`, 'error', 5000);
    }
    return r;
  }

  async function exit(tokenId) {
    const t = st.entity(tokenId);
    if (!t?.vehicleId) return null;
    const vid = t.vehicleId;
    const view = app.scenes.view(vid);
    const meta = mgr.metaOf(vid);
    const seat = meta?.seats[t.seat ?? 0] || {};
    // V9 (F7): spinner no ar — pouse antes (o mestre passa, e quem está num veículo em chamas/destruído também)
    const flying = meta?.type === 'spinner';
    const V = st.entity(vid)?.vehicle || {};
    if (flying && !st.isGM && !V.wreck && !V.doom && (mgr.rt.get(vid)?.sim?.alt ?? mgr.rt.get(vid)?.extra.alt ?? 0) > 1.2) { app.toast('🛸 Pouse antes de sair.', 'info'); return null; }
    let pos = t.position;
    if (view && meta) {
      const ex = seat.exit || [(seat.pos?.[0] ?? 0) >= 0 ? meta.size[0] / 2 + 0.8 : -meta.size[0] / 2 - 0.8, 0, seat.pos?.[2] ?? 0];
      const w = view.root.localToWorld(new THREE.Vector3(ex[0], 0, ex[2]));
      w.y = flying ? mgr.airGround(vid, w.x, w.z, view.root.position.y + 1.2) : app.scenes.surfaceHeightAt(w.x, w.z, view.root.position.y + 2.5, vid);
      pos = app.physics.depenetrate(t, [w.x, w.y, w.z]).map(n => Math.round(n * 1000) / 1000);
    }
    const tv = app.scenes.view(tokenId);
    const from = tv ? tv.displayPos.toArray().map(n => Math.round(n * 1000) / 1000) : null;
    app.resetInputState?.('vehicle', { keepLook: true }); // V8 (1.6a): sair do veículo zera arrasto/teclas presas
    const r = await st.interact(vid, 'exit', { tokenId, position: pos, door: seat.door ?? (t.seat ? 1 : 0), from, dur: meta?.type === 'board' ? 0.3 : Math.max(0.6, (meta?.boardTime || 1) * 0.85), anim: meta?.exitAnim ?? 'exit_car' });
    if (r?.result === 'midair') app.toast('🛸 Pouse antes de sair.', 'info');
    return r;
  }

  async function enterOrExit(t = myToken(), vid = null) {
    if (!t) return app.toast('Selecione seu token.', 'info');
    if (t.vehicleId) return exit(t.id);
    vid ||= nearestVehicle(t, st.isGM ? 30 : null);
    if (!vid) { app.toast('🚶 Nenhum veículo ou montaria perto.', 'info'); return null; }
    return enter(t.id, vid);
  }

  const act = (action, value) => {
    const t = myToken();
    if (!t?.vehicleId) return false;
    st.interact(t.vehicleId, action, value).then(r => {
      if (r?.result === 'nokey') app.toast('🔑 Você não tem a chave deste veículo.', 'error');
      if (r?.result === 'took') app.toast('🔑 Chave no seu inventário — sem ela, ninguém liga o motor.', 'info');
      if (r?.result === 'inserted') app.toast('🔑 Chave na ignição.', 'info');
    }).catch(err => app.toast(err.message, 'error'));
    return true;
  };
  const metaMine = () => { const t = myToken(); return t?.vehicleId ? mgr.metaOf(t.vehicleId) : null; };
  const isDriver = () => { const t = myToken(); return !!t?.vehicleId && (t.seat ?? 0) === 0; };

  // ---------------------------------------------------------------- atalhos
  const inVeh = () => { const t = myToken(); return !!(t?.vehicleId || (t && mgr.boarding.has(t.id))); };
  K.on('veh.enter', ev => {
    const t = myToken();
    if (!t || deadMe(t)) return false;
    if (mgr.boarding.has(t.id)) return true;
    if (t.vehicleId) { exit(t.id).catch(err => app.toast(err.message, 'error')); return true; }
    const vid = nearestVehicle(t);
    if (!vid) return false;
    enter(t.id, vid).catch(err => app.toast(err.message, 'error'));
    return true;
  });
  const drv = fn => () => { if (!isDriver()) return false; return fn() !== false; };
  K.on('veh.lights', drv(() => metaMine()?.lights === false ? false : act('lights')));
  K.on('veh.horn', drv(() => { const m = metaMine(); if (!m?.horn && !st.entity(myToken().vehicleId)?.vehicle?.horn && !st.entity(myToken().vehicleId)?.vehicle?.hornUrl) return false; return act('horn', { on: true }); }));
  K.on('veh.horn', () => { if (isDriver()) act('horn', { on: false }); return false; }, { up: true });
  K.on('veh.sigL', drv(() => metaMine()?.signals ? act('signal', 'L') : false));
  K.on('veh.sigR', drv(() => metaMine()?.signals ? act('signal', 'R') : false));
  K.on('veh.hazard', drv(() => metaMine()?.signals ? act('signal', 'H') : false));
  K.on('veh.siren', drv(() => {
    const vid = myToken().vehicleId;
    if (!mgr.metaOf(vid)?.siren) return false;
    const V = st.entity(vid)?.vehicle || {};
    return act('siren', !V.siren ? 'wail' : V.sirenMode === 'wail' ? 'yelp' : null);
  }));
  K.on('veh.engine', drv(() => (metaMine()?.sound && ENGINES[metaMine().sound] ? act('engine') : false)));
  K.on('veh.tip', drv(() => (metaMine()?.tip ? act('tip') : false)));
  K.on('veh.handbrake', () => { if (isDriver()) mgr.jumpQ = performance.now(); return false; });

  // dentro do veículo, as teclas são do veículo (o pacote B usa Espaço/Ctrl/C para pular/agachar; o I usa L)
  const vehActions = () => [...K.actions.values()].filter(a => a.id.startsWith('veh.'));
  const owned = (ev, down) => K.matches(ev, 'move.jump', down) || K.matches(ev, 'move.crouch', down) || vehActions().some(a => K.matches(ev, a.id, down));
  const typing = () => { const a = document.activeElement; return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable); };
  const capture = (ev, down) => {
    if (typing() || !K.enabled) return;
    if (!inVeh() || ev.ctrlKey && ev.code !== 'ControlLeft' && ev.code !== 'ControlRight' || ev.metaKey) return;
    if (!owned(ev, down)) return;
    ev.stopImmediatePropagation();
    if (down) { K.down.add(ev.code); if (ev.repeat) { ev.preventDefault(); return; } }
    else K.down.delete(ev.code);
    let handled = false;
    for (const a of vehActions()) {
      if (!K.matches(ev, a.id, down)) continue;
      for (const fn of [...(K._handlers.get((down ? 'down:' : 'up:') + a.id) || [])]) { try { if (fn(ev)) handled = true; } catch (err) { console.error('[veículo atalho]', a.id, err); } }
    }
    if (handled || ev.code === 'Space') ev.preventDefault();
  };
  window.addEventListener('keydown', ev => capture(ev, true), true);
  window.addEventListener('keyup', ev => capture(ev, false), true);

  // ---------------------------------------------------------------- clique simples (jogadores) e duplo clique (mestre)
  const lastUse = new Map();
  st.on('interact', m => {
    if (m.by !== st.user.id || m.action !== 'toggle' || m.result !== 'use') return;
    if (performance.now() - (lastUse.get(m.entityId) || 0) < 700) return;
    lastUse.set(m.entityId, performance.now());
    const t = myToken();
    if (t?.vehicleId === m.entityId) exit(t.id); else if (t) enter(t.id, m.entityId).catch(err => app.toast(err.message, 'error'));
  });
  app.defaultActions.push(e => {
    if (!st.isGM) return null;
    if (isVehicleEntity(e)) return () => enterOrExit(myToken(), e.id).catch(err => app.toast(err.message, 'error'));
    return null;
  });

  // ---------------------------------------------------------------- porta-malas: fecha a tampa quando a janela do inventário fecha
  const lidOpenedByMe = new Map(); // vid → { seenWindow, t }
  st.on('interact', m => { if (m.by === st.user.id && m.action === 'trunk') lidOpenedByMe.set(m.entityId, { seen: false, t: performance.now() }); });
  setInterval(() => {
    for (const [vid, s] of lidOpenedByMe) {
      const e = st.entity(vid);
      if (!e?.vehicle?.trunk) { lidOpenedByMe.delete(vid); continue; }
      const open = isWindowOpen('inv-' + vid);
      if (open) s.seen = true;
      else if (s.seen || performance.now() - s.t > 25000) { lidOpenedByMe.delete(vid); if (s.seen) st.interact(vid, 'trunk').catch(() => { }); }
    }
  }, 700);

  // ---------------------------------------------------------------- combustível (galão no inventário do token ou na ficha)
  const myCan = () => {
    const t = myToken();
    const inv = (t?.inventory?.items || []).find(x => x?.kind === 'jerrycan');
    if (inv) return { token: t, item: inv, fuel: inv.data?.fuel ?? 0, cap: inv.data?.capacity ?? 20 };
    const a = (t && st.actor(t.actorId)) || st.myActor();
    const can = (a?.data?.inventario || []).find(x => x?.vttItem === 'jerrycan');
    return can ? { actor: a && !a.stub ? a : null, item: can, fuel: can.fuel ?? 0, cap: can.capacity ?? 20, legacy: true } : { token: t };
  };
  const pumpsNear = (pos, r = 9) => Object.values(st.scene?.entities || {}).filter(x => x.kind === 'prop' && x.interact?.type === 'fuel-pump' && Math.hypot(x.position[0] - pos.x, x.position[2] - pos.z) < r);
  const nearestVehicleTo = (pos, r) => { let best = null, bd = r; for (const id of mgr.ids) { const d = vehPos(id).distanceTo(pos); if (d < bd) { bd = d; best = id; } } return best; };
  const refuelFromPump = pump => {
    const vid = nearestVehicleTo(new THREE.Vector3(...pump.position), 9);
    if (!vid) return app.toast('⛽ Encoste um veículo na bomba.', 'info');
    st.interact(pump.id, 'refuel', { vehicleId: vid }).then(r => app.toast(r?.result === 'far' ? 'Veículo longe da bomba.' : '⛽ Tanque cheio!', 'info')).catch(err => app.toast(err.message, 'error'));
  };
  const pourCan = vid => {
    const c = myCan();
    if (!c.item) return app.toast('Você não tem um galão.', 'info');
    app.socket.request('veh.can', { sceneId: st.viewSceneId, actorId: c.actor?.id, tokenId: c.token?.id, itemId: c.item.id, action: 'pour', vehicleId: vid })
      .then(r => app.toast(`⛽ Despejou ${Math.round((r?.added || 0) * 10) / 10} L no tanque.`, 'info')).catch(err => app.toast(err.message, 'error'));
  };

  // ---------------------------------------------------------------- buzina: escolher / importar áudio
  function hornDialog(vid) {
    const e = st.entity(vid);
    const meta = mgr.metaOf(vid);
    const cur = e?.vehicle?.hornUrl ? 'custom' : e?.vehicle?.horn || meta?.horn || 'car';
    const grid = h('div.veh-horns');
    let chosen = cur, url = e?.vehicle?.hornUrl || null;
    const preview = k => { if (k === 'custom') { if (url) app.audio.playOneShot(url, { volume: 0.9 }); return; } mgr.audio.horn('__preview', null, k, true); setTimeout(() => mgr.audio.horn('__preview', null, null, false), 650); };
    const draw = () => {
      clear(grid);
      for (const [k, H] of Object.entries(HORNS)) grid.append(h('button' + (chosen === k ? '.sel' : ''), { onclick: () => { chosen = k; preview(k); draw(); } }, `📯 ${H.label}`));
      grid.append(h('button' + (chosen === 'custom' ? '.sel' : ''), { onclick: async () => {
        const picked = await app.pickAsset?.('audio');
        if (picked) { url = picked; chosen = 'custom'; preview('custom'); draw(); }
      } }, url ? '🎵 Áudio importado ✓ (trocar…)' : '🎵 Importar áudio… (mp3, ogg, wav)'));
    };
    draw();
    const file = h('input', { type: 'file', accept: 'audio/*', onchange: async ev => {
      const f = ev.target.files?.[0]; if (!f) return;
      try { app.toast(`Enviando ${f.name}…`, 'info', 1500); const a = await app.uploadFile(f); url = a.url; chosen = 'custom'; preview('custom'); draw(); } catch (err) { app.toast(err.message, 'error'); }
    } });
    modal({ title: '📯 Buzina do veículo', width: 520, content: h('div', h('p.hint', 'Clique para ouvir. "Importar áudio" usa a biblioteca de arquivos da mesa (ou envie um arquivo aqui).'), grid, h('div.form-row', h('span.form-label', 'Enviar arquivo de áudio'), file)), buttons: [{ label: 'Cancelar', value: false }, { label: 'Usar esta buzina', value: true, primary: true }] })
      .then(ok => { if (ok) st.interact(vid, 'hornset', chosen === 'custom' ? { url } : { horn: chosen }).catch(err => app.toast(err.message, 'error')); });
  }

  // ---------------------------------------------------------------- perícia ao volante (mestre)
  function skillDialog(t) {
    const cur = t.handling || {};
    const mk = (key, label) => {
      const auto = h('input', { type: 'checkbox', checked: typeof cur[key] !== 'number' });
      const r = h('input', { type: 'range', min: 0, max: 10, step: 1, value: typeof cur[key] === 'number' ? cur[key] : 6 });
      const out = h('span', String(r.value));
      r.oninput = () => { out.textContent = r.value; auto.checked = false; };
      return { key, auto, r, row: h('div.form-row', h('span.form-label', label), r, out, h('label', auto, ' usar a ficha')) };
    };
    const rows = [mk('driving', '🚗 Direção (carros, motos, caminhões)'), mk('piloting', '🛩️ Pilotagem (avião, helicóptero, spinner, barco)')];
    modal({ title: `Perícia ao volante — ${t.name || 'token'}`, content: h('div', h('p.hint', '0 = nunca dirigiu (derrapa e rabeia; o avião puxa para os lados) · 5 = mediano · 10 = piloto profissional. Com "usar a ficha", vale a perícia do sistema (pacote de regras).'), rows.map(x => x.row)), buttons: [{ label: 'Cancelar', value: false }, { label: 'Salvar', value: true, primary: true }] })
      .then(ok => {
        if (!ok) return;
        const out = {};
        for (const x of rows) out[x.key] = x.auto.checked ? null : +x.r.value;
        st.updateEntity(t.id, { handling: out }).catch(err => app.toast(err.message, 'error'));
      });
  }

  // ---------------------------------------------------------------- dar a chave (mestre)
  function giveKeyDialog(vid) {
    const toks = Object.values(st.scene?.entities || {}).filter(x => x.kind === 'token').sort((a, b) => vehPos(vid).distanceTo(new THREE.Vector3(...a.position)) - vehPos(vid).distanceTo(new THREE.Vector3(...b.position)));
    const sel = h('select', toks.slice(0, 40).map(t => h('option', { value: t.id }, `${t.name || 'Token'}${t.vehicleId === vid ? ' (dentro)' : ''}`)));
    const keep = h('input', { type: 'checkbox' });
    modal({ title: '🔑 Dar a chave do veículo', content: h('div', h('p.hint', 'A chave vai para o inventário do token escolhido e sai da ignição: sem ela, ninguém liga o motor (o mestre sempre pode).'), h('div.form-row', h('span.form-label', 'Para'), sel), h('label.form-row', h('span.form-label', 'Cópia (deixa a chave na ignição)'), keep)), buttons: [{ label: 'Cancelar', value: false }, { label: 'Dar a chave', value: true, primary: true }] })
      .then(ok => { if (ok && sel.value) st.interact(vid, 'key.give', { tokenId: sel.value, copy: keep.checked }).then(() => app.toast('🔑 Chave entregue.', 'info')).catch(err => app.toast(err.message, 'error')); });
  }

  // ---------------------------------------------------------------- menu de contexto
  app.contextMenuProviders.push(({ entity: e }) => {
    if (!e) return null;
    const items = [];
    const t = myToken();
    if (isVehicleEntity(e)) {
      const meta = mgr.metaOf(e.id);
      if (!meta) return null;
      const V = e.vehicle || {};
      const riders = mgr.ridersOf(e.id);
      const inside = t && t.vehicleId === e.id;
      const mountish = meta.type === 'mount' || meta.type === 'board' || meta.type === 'bike';
      if (mountDead(e)) items.push({ icon: '💀', label: `Montaria morta — não dá para montar${e.name ? ` (${e.name})` : ''}`, disabled: true, action: () => { } });
      else if (wreckedV(e) && !inside) items.push({ icon: '💥', label: 'Destruído: entra, mas não anda até o mestre reparar', disabled: true, action: () => { } });
      if (deadMe(t)) { items.push({ icon: '☠️', label: 'Morto — não interage até ser revivido', disabled: true, action: () => { } }); return items; }
      if (t && !inside && !mountDead(e)) meta.seats.forEach((s, i) => { if (!riders.some(r => (r.seat ?? 0) === i) && i < 8) items.push({ icon: i === 0 ? (mountish ? '🐎' : '🧑‍✈️') : '💺', label: `${mountish ? 'Montar' : 'Entrar'} — ${s.label}`, action: () => enter(t.id, e.id, i).catch(err => app.toast(err.message, 'error')) }); });
      if (inside) {
        items.push({ icon: '🚪', label: mountish ? 'Descer' : 'Sair do veículo', action: () => exit(t.id) });
        meta.seats.forEach((s, i) => { if (i !== (t.seat ?? 0) && !riders.some(r => (r.seat ?? 0) === i) && i < 8) items.push({ icon: '🔁', label: `Ir para: ${s.label}`, action: () => enter(t.id, e.id, i) }); });
        if ((t.seat ?? 0) === 0) {
          if (meta.lights) items.push({ icon: '💡', label: V.lights ? 'Desligar faróis' : 'Ligar faróis', action: () => act('lights') });
          if (meta.horn || V.horn || V.hornUrl) items.push({ icon: '📯', label: 'Buzinar', action: () => { act('horn', { on: true }); setTimeout(() => act('horn', { on: false }), 500); } });
          if (meta.siren) items.push({ icon: '🚨', label: V.siren ? 'Desligar sirene' : 'Ligar sirene', action: () => act('siren', V.siren ? null : 'wail') });
          if (meta.sound && ENGINES[meta.sound]) items.push({ icon: '🔑', label: mgr.engineOn(e, meta) ? 'Desligar o motor' : 'Ligar o motor', action: () => act('engine') });
          if (meta.key && V.keyIn !== false) items.push({ icon: '🔑', label: 'Tirar a chave da ignição', action: () => act('key.take', { tokenId: t.id }) });
          if (meta.key && V.keyIn === false && tokenHasKey(t, e.id)) items.push({ icon: '🔑', label: 'Pôr a chave na ignição', action: () => act('key.insert', { tokenId: t.id }) });
          if (meta.tip) items.push({ icon: '🚛', label: V.tip ? 'Baixar a caçamba' : 'Bascular a caçamba (despeja a carga)', action: () => act('tip') });
        }
      }
      if (meta.horn !== null || V.horn) if (inside || st.isGM || app.perms?.canCustomize?.(e)) items.push({ icon: '🎺', label: `Buzina: ${V.hornUrl ? 'áudio importado' : HORNS[V.horn || meta.horn]?.label || 'padrão'}…`, action: () => hornDialog(e.id) });
      (meta.doorLabels || []).forEach((lbl, i) => items.push({ icon: '🚪', label: `${V.open?.[i] ? 'Fechar' : 'Abrir'} ${lbl}`, action: () => st.interact(e.id, 'door', { i }).then(r => r?.result === 'locked' && app.toast('🔒 Trancado.', 'info')).catch(err => app.toast(err.message, 'error')) }));
      if (mgr.handleOf(e.id)?.parts.hood) items.push({ icon: '🔧', label: V.hood ? 'Fechar capô' : 'Abrir capô', action: () => st.interact(e.id, 'hood') });
      // V7 (X2): motor sob o capô: abre o capô e entra na visão do motor (peças, estado, manutenção)
      if (meta.engineBay) items.push({ icon: '🔩', label: 'Inspecionar motor', action: () => app.vehicles.inspectEngine(e.id, t?.id || null).catch?.(() => {}) });
      if (mgr.handleOf(e.id)?.parts.trunk) items.push({ icon: '🧳', label: V.trunk ? `Fechar ${meta.trunkLabel || 'porta-malas'}` : `Abrir ${meta.trunkLabel || 'porta-malas'}`, action: () => st.interact(e.id, 'trunk').then(r => r?.result === 'locked' && app.toast('🔒 Trancado.', 'info')) });
      if (meta.key || meta.type === 'car') {
        const canLock = inside || st.isGM || tokenHasKey(t, e.id);
        if (canLock) items.push({ icon: V.locked ? '🔓' : '🔒', label: V.locked ? 'Destrancar' : (inside ? 'Trancar' : 'Trancar (chave)'), action: () => st.interact(e.id, 'trava', { tokenId: t?.id }).catch(err => app.toast(err.message, 'error')) });
      }
      if (meta.fuel) {
        const cap = V.fuelCap || meta.fuel;
        items.push({ icon: '⛽', label: `Combustível: ${Math.round(V.fuel ?? cap * 0.7)} / ${cap} L`, action: () => { } });
        if (pumpsNear(vehPos(e.id)).length) items.push({ icon: '⛽', label: 'Abastecer na bomba', action: () => st.interact(e.id, 'refuel').then(r => app.toast(r?.result === 'nopump' ? 'Nenhuma bomba perto.' : '⛽ Tanque cheio!', 'info')) });
        const c = myCan();
        if (c.item && c.fuel > 0) items.push({ icon: '🛢️', label: `Abastecer com o galão (${Math.round(c.fuel)} L)`, action: () => pourCan(e.id) });
      }
      if (st.isGM) {
        items.push({ icon: '🔧', label: 'Reparar (lataria, vidros, pneus)', action: () => st.interact(e.id, 'repair') });
        if (meta.fuel) items.push({ icon: '⛽', label: 'Encher o tanque', action: () => st.interact(e.id, 'fuel', { cap: meta.fuel }) });
        if (meta.key) {
          items.push({ icon: '🔑', label: 'Dar a chave a um token…', action: () => giveKeyDialog(e.id) });
          items.push({ icon: '🗝️', label: V.keyIn === false ? 'Deixar a chave na ignição (qualquer um liga)' : 'Exigir a chave (tirar da ignição)', action: () => st.interact(e.id, 'key.ignition', { on: V.keyIn === false }) });
        }
        items.push({ icon: '💥', label: meta.type === 'mount' ? 'Ferir gravemente' : 'Destruir (explodir)', action: () => st.interact(e.id, 'damage', { amount: 9999 }) });
      }
      return items;
    }
    if (e.kind === 'prop' && e.interact?.type === 'fuel-pump') {
      items.push({ icon: '⛽', label: 'Abastecer o veículo mais próximo', action: () => refuelFromPump(e) });
      const c = myCan();
      if (c.token || c.actor) {
        if (c.item) items.push({ icon: '🛢️', label: 'Encher o galão', action: () => st.interact(e.id, 'fill', { actorId: c.actor?.id, tokenId: c.token?.id }).then(() => app.toast('🛢️ Galão cheio (20 L).', 'info')).catch(err => app.toast(err.message, 'error')) });
        items.push({ icon: '🛒', label: 'Comprar galão cheio (20 L)', action: () => st.interact(e.id, 'buy', { actorId: c.actor?.id, tokenId: c.token?.id }).then(() => app.toast('🛢️ Galão no inventário.', 'info')).catch(err => app.toast(err.message, 'error')) });
      }
      return items;
    }
    if (e.kind === 'prop' && e.interact?.type === 'jerrycan') {
      const fuel = Math.round(e.interact.fuel ?? 0);
      items.push({ icon: '🛢️', label: `Galão: ${fuel} / ${e.interact.capacity ?? 20} L`, action: () => { } });
      const c = myCan();
      if (c.token) items.push({ icon: '✋', label: 'Pegar o galão (inventário)', action: () => st.interact(e.id, 'take', { tokenId: c.token.id }).catch(err => app.toast(err.message, 'error')) });
      const vid = nearestVehicleTo(new THREE.Vector3(...e.position), 6);
      if (vid && fuel > 0) items.push({ icon: '⛽', label: 'Despejar no veículo próximo', action: () => st.interact(e.id, 'pour', { vehicleId: vid }).catch(err => app.toast(err.message, 'error')) });
      if (pumpsNear(new THREE.Vector3(...e.position)).length) items.push({ icon: '🛢️', label: 'Encher na bomba', action: () => st.interact(e.id, 'fill') });
      return items;
    }
    if (e.kind === 'token') {
      if (app.interaction.canControl(e)) {
        const c = myCan();
        if (c.item) {
          const p = tokenPos(e);
          const vid = nearestVehicleTo(p, 6);
          if (vid && c.fuel > 0) items.push({ icon: '⛽', label: `Abastecer veículo próximo com o galão (${Math.round(c.fuel)} L)`, action: () => pourCan(vid) });
        }
        if (e.vehicleId && !deadMe(e)) items.push({ icon: '🚪', label: 'Sair do veículo', action: () => exit(e.id) });
      }
      if (st.isGM) {
        const meta = { type: 'car' };
        const s1 = skillOf(app, e, meta), s2 = skillOf(app, e, { type: 'plane' });
        items.push({ icon: '🚗', label: `Perícia ao volante: direção ${skillText(s1)} · pilotagem ${skillText(s2)}…`, action: () => skillDialog(e) });
      }
      return items.length ? items : null;
    }
    return null;
  });

  // ---------------------------------------------------------------- dano de armas nos veículos (lataria e vidros)
  const origPlayFx = app.playFx.bind(app);
  app.playFx = fx => {
    origPlayFx(fx);
    try {
      if (fx?.type === 'weapon' && fx.act === 'impact' && fx.position) {
        const p = new THREE.Vector3(...fx.position);
        const strong = (fx.impactFrame || 0) > 0 || (fx.amount || 0) > 14;
        if (fx.targetId && mgr.ids.has(fx.targetId)) { mgr.hitGlass(fx.targetId, p, strong); return; }
        if (fx.targetId) return;
        for (const id of mgr.ids) {
          const view = app.scenes.view(id);
          const meta = view?.content?.userData.veh?.meta;
          if (!meta) continue;
          const l = view.root.worldToLocal(p.clone());
          if (Math.abs(l.x) < meta.size[0] / 2 + 0.3 && Math.abs(l.z) < meta.size[2] / 2 + 0.3 && l.y > -0.3 && l.y < meta.size[1] + 0.4) {
            if (!mgr.hitGlass(id, p, strong)) st.interact(id, 'damage', { amount: fx.impactFrame ? 30 : 9, at: [l.x, l.y, l.z].map(n => Math.round(n * 100) / 100) }).catch(() => { });
            break;
          }
        }
      }
    } catch (err) { console.warn('[veículos] dano', err); }
  };

  // ---------------------------------------------------------------- HUD e dicas
  let hudT = 0, claimT = 0;
  app.frameHooks.push(dt => {
    hudT += dt; claimT += dt;
    if (claimT > 2) { claimT = 0; claimDrivers(); }
    if (hudT < 0.1) return;
    hudT = 0;
    const t = myToken();
    const vid = t?.vehicleId;
    const e = vid && st.entity(vid);
    const meta = e && mgr.metaOf(vid);
    hud.classList.toggle('on', !!meta);
    if (meta) {
      const rt = mgr.rt.get(vid) || {};
      const V = e.vehicle || {};
      const kmh = Math.abs(rt.speed || 0) * 3.6;
      $('.spd').textContent = String(Math.round(kmh));
      const alt = rt.extra?.alt;
      $('.unit').textContent = meta.type === 'heli' || meta.type === 'plane' || meta.type === 'spinner' ? `km/h · ${Math.round(alt || 0)} m` : meta.type === 'boat' ? (meta.sail ? `km/h · velas ${Math.round((rt.extra?.sails || 0) * 100)}%` : 'km/h · nós ' + Math.round(kmh / 1.852)) : meta.hover ? `km/h · ${Math.round(1 + (rt.extra?.lift || 0))} m do chão` : 'km/h';
      const engine = meta.sound && ENGINES[meta.sound];
      const running = engine && mgr.engineOn(e, meta);
      $('.gear').style.display = engine && meta.type !== 'heli' && meta.type !== 'plane' && meta.type !== 'boat' && meta.type !== 'spinner' ? '' : 'none';
      $('.gear').textContent = !running ? 'P' : (rt.gear ?? 1) < 0 ? 'R' : Math.abs(rt.speed || 0) < 0.2 && !rt.extra?.throttle ? 'N' : String(rt.gear || 1);
      const cap = V.fuelCap || meta.fuel;
      const fuel = cap ? Math.max(0, V.fuel ?? cap * 0.7) : null;
      $('.fl').textContent = meta.fuel ? 'Combustível' : meta.type === 'mount' ? 'Fôlego' : '—';
      $('.fv').textContent = cap ? `${Math.round(fuel)} / ${cap} L` : '∞';
      $('.fb').style.width = cap ? `${(fuel / cap) * 100}%` : '100%';
      $('.fb').style.background = cap && fuel / cap < 0.15 ? '#ff5a4a' : '#f5b942';
      const max = e.interact?.maxHp || meta.hp || 100, hp = e.interact?.hp ?? max;
      $('.hv').textContent = V.wreck ? 'destruído' : `${Math.round(hp / max * 100)}%`;
      $('.hb').style.width = `${(hp / max) * 100}%`;
      $('.hb').style.background = hp / max < 0.3 ? '#ff5a4a' : hp / max < 0.6 ? '#f5b942' : '#4fd27a';
      const drvTok = mgr.driverOf(vid);
      const sk = drvTok && meta.type !== 'mount' && meta.type !== 'board' && !meta.pedal ? skillOf(app, drvTok, meta) : null;
      $('.sk').textContent = sk ? `${skillKind(meta) === 'piloting' ? 'Pilotagem' : 'Direção'}: ${skillText(sk)}` : '';
      const ks = keyState(e, t);
      $('.i-k').style.display = meta.key ? '' : 'none';
      $('.i-k').classList.toggle('on', ks === 'in' || ks === 'mine');
      $('.i-k').title = ks === 'in' ? 'Chave na ignição' : ks === 'mine' ? 'Chave com você' : 'Sem a chave';
      $('.i-l').style.display = meta.lights ? '' : 'none';
      $('.i-l').classList.toggle('on', !!V.lights);
      const blink = (performance.now() / 625) % 1 < 0.5;
      $('.i-sl').style.display = $('.i-sr').style.display = meta.signals ? '' : 'none';
      $('.i-sl').classList.toggle('on', (V.signal === 'L' || V.signal === 'H') && blink);
      $('.i-sr').classList.toggle('on', (V.signal === 'R' || V.signal === 'H') && blink);
      $('.i-s').style.display = meta.siren ? '' : 'none';
      $('.i-s').classList.toggle('on', !!V.siren);
      const keys = [`${K.label('veh.enter')} sair`];
      if ((t.seat ?? 0) === 0) {
        if (meta.lights) keys.push(`${K.label('veh.lights')} faróis`);
        if (meta.horn || V.horn || V.hornUrl) keys.push(`${K.label('veh.horn')} buzina`);
        if (meta.signals) keys.push(`${K.label('veh.sigL')}/${K.label('veh.sigR')} setas`);
        if (engine) keys.push(`${K.label('veh.engine')} motor`);
        if (meta.tip) keys.push(`${K.label('veh.tip')} caçamba`);
        if (meta.psychic) keys.push(`${K.label('veh.fire')} laser`);
      } else keys.unshift('Passageiro');
      $('.keys').textContent = keys.join(' · ');
      if (app.cameras.mode !== 'follow' && (t.seat ?? 0) === 0) $('.keys').textContent = `Tecla ${K.label('camera.follow')}: câmera em 3ª pessoa para dirigir`;
      hint.classList.remove('on');
    } else if (t && app.cameras.mode === 'follow' && !mgr.boarding.has(t.id) && !deadMe(t)) {
      const vid2 = nearestVehicle(t);
      if (vid2) { const m2 = mgr.metaOf(vid2); const mountish = m2?.type === 'mount' || m2?.type === 'bike' || m2?.type === 'board'; hint.innerHTML = `<kbd>${K.label('veh.enter')}</kbd>${mountish ? 'Montar' : 'Entrar'}: ${(st.entity(vid2)?.name || '').replace(/[<>&]/g, '')}${st.entity(vid2)?.vehicle?.locked ? ' 🔒' : ''}`; hint.classList.add('on'); }
      else hint.classList.remove('on');
    } else hint.classList.remove('on');
  });

  /** Se o cliente que dirigia caiu, o dono do motorista assume a simulação. */
  function claimDrivers() {
    for (const id of mgr.ids) {
      const e = st.entity(id);
      const cid = e?.vehicle?.driverCid;
      const d = mgr.driverOf(id);
      // V9 (3.2f): carro do trânsito é dirigido pelo servidor; assumir aqui o tirava do trânsito
      if (!d || cid === st.cid || (e?.vehicle?.traffic && d.npc)) continue;
      if (cid && st.peers?.has?.(cid)) continue;
      const mine = st.isGM ? !app.scenes.isPlayerOwned?.(d) || !cid : st.ownsEntityStrict(d);
      if (mine) st.interact(id, 'claim').catch(() => { });
    }
  }

  return { enter, exit, enterOrExit, myToken, act, nearestVehicle, refuelFromPump, pourCan, hornDialog, skillDialog, giveKeyDialog };
}
