// Portas v2 (pacote G) no cliente:
//   - portas-objeto 'door:<tipo>' no catálogo (categoria "Portas"): coloque onde quiser, gire/mova com o
//     gizmo; abrem com duplo clique (interact.type 'door' — o servidor troca o estado e a colisão)
//   - "Encaixar na parede": a porta-objeto vira porta da construção (corta a parede, herda groupId/andar);
//     "Soltar da parede": a porta da parede vira objeto solto; "Prender à construção": entra no groupId
//   - ferramenta 🚪 (mestre): escolha o modelo, passe o mouse — perto de uma parede encaixa nela
//   - janela "Configurar porta" (modelo, lado de correr, sensor automático, velocidade, cor)
//   - sensor das portas automáticas: cada cliente avisa o servidor quando um token SEU chega perto
//     (mestre anfitrião cobre os NPCs); o servidor abre e fecha sozinho quando ninguém está perto.
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';
import { createEntity } from '../shared/entities.js';
import { buildDoorParts, applyDoorOpen } from '../engine/entities/doorView.js';
import { DOOR_TYPES, DOOR_TYPE, doorTypeOf, isAutoDoor, AUTO_RADIUS } from './doorTypes.js';
import { playG, warmSounds } from './sounds.js';
import { liveEntity } from './kit3d.js';
import { h, clear, openWindow, closeWindow, isWindowOpen } from '../ui/dom.js';

const WIDE = new Set(['auto', 'double', 'saloon', 'rollup']);
export const defaultDoorWidth = id => (WIDE.has(id) ? (id === 'saloon' ? 1.1 : id === 'rollup' ? 2.4 : 1.8) : id === 'gate' ? 1.4 : 0.95);

// ------------------------------------------------------------------ portas-objeto (catálogo)
for (const T of DOOR_TYPES) {
  registerPrimitive('door:' + T.id, {
    label: `Porta: ${T.label}`, category: 'Portas', icon: T.icon, collider: 'box', surface: 'wood',
    defaults: { w: defaultDoorWidth(T.id), h: T.id === 'rollup' ? 2.6 : 2.15, color: null, slide: 'right' },
    interact: { type: 'door', state: 'closed', doorType: T.id },
    build(p, ctx) {
      const root = new THREE.Group();
      const w = Math.max(0.4, +p.w || 0.95), hh = Math.max(0.8, +p.h || 2.15);
      const parts = buildDoorParts(T.id, { len: w, h: hh, t: 0.06, fd: 0.16, color: p.color || null, slide: p.slide || 'right', swing: 1 });
      const inner = new THREE.Group(); inner.position.x = -w / 2; root.add(inner);
      inner.add(parts.frame);
      for (const lf of parts.leaves) { lf.obj.userData.part = true; inner.add(lf.obj); }
      root.userData.animated = true;
      let k = null, prev, broken = false;
      const tick = dt => {
        const e = liveEntity(ctx);
        const st = e?.interact?.state;
        // V5 (116): porta-objeto arrombada → só sobra o batente
        if (!!e?.interact?.broken !== broken) { broken = !broken; for (const lf of parts.leaves) lf.obj.visible = !broken; }
        if (prev !== undefined && st !== prev && e?.position) {
          if (st === 'open') playG(globalThis.vtt, `door-${T.sound}-open`, { position: [e.position[0], e.position[1] + 1.2, e.position[2]] });
          else if (prev === 'open') playG(globalThis.vtt, `door-${T.sound}-close`, { position: [e.position[0], e.position[1] + 1.2, e.position[2]] });
        }
        prev = st;
        const target = st === 'open' ? 1 : 0;
        if (k === null) { k = target; applyDoorOpen(parts, k, T.id); return; }
        if (k === target) return;
        k += (target - k) * Math.min(1, dt * 5 * (T.speed || 1));
        if (Math.abs(target - k) < 0.002) k = target;
        applyDoorOpen(parts, k, T.id);
      };
      return { object: root, tick };
    },
  });
}

// ------------------------------------------------------------------ geometria: parede mais próxima
function nearestWall(ents, x, z, y = 0, maxD = 0.8) {
  let best = null;
  for (const w of ents) {
    if (w.kind !== 'wall' || w.state === 'destroyed') continue;
    if (Math.abs((w.bottom || 0) - y) > 1.4) continue;
    const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1], L = Math.hypot(dx, dz);
    if (L < 0.6) continue;
    const t = Math.max(0, Math.min(1, ((x - w.a[0]) * dx + (z - w.a[1]) * dz) / (L * L)));
    const px = w.a[0] + dx * t, pz = w.a[1] + dz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < maxD && (!best || d < best.d)) best = { w, d, t, L, ux: dx / L, uz: dz / L };
  }
  return best;
}
/** Segmento da porta (a,b) centrado no ponto projetado da parede, sem sair dela nem cruzar outra abertura. */
function doorOnWall(nw, width, ents) {
  const { w, L, ux, uz } = nw;
  const wd = Math.min(width, L - 0.2);
  let c = Math.max(wd / 2 + 0.1, Math.min(L - wd / 2 - 0.1, nw.t * L));
  // evita sobrepor portas/janelas já na parede
  const ops = ents.filter(o => (o.kind === 'door' || o.kind === 'window') && Math.abs((o.bottom || 0) - (w.bottom || 0)) < 0.5).map(o => {
    const t0 = (o.a[0] - w.a[0]) * ux + (o.a[1] - w.a[1]) * uz, t1 = (o.b[0] - w.a[0]) * ux + (o.b[1] - w.a[1]) * uz;
    const perp = Math.abs((o.a[0] - w.a[0]) * -uz + (o.a[1] - w.a[1]) * ux);
    return perp < 0.3 ? [Math.min(t0, t1), Math.max(t0, t1)] : null;
  }).filter(Boolean);
  const clash = cc => ops.some(([a, b]) => cc - wd / 2 < b + 0.05 && cc + wd / 2 > a - 0.05);
  if (clash(c)) {
    let found = null;
    for (let dd = 0.1; dd < L && !found; dd += 0.1) for (const s of [1, -1]) { const cc = c + s * dd; if (cc - wd / 2 >= 0.1 && cc + wd / 2 <= L - 0.1 && !clash(cc)) { found = cc; break; } }
    if (found == null) return null;
    c = found;
  }
  const P = t => [Math.round((w.a[0] + ux * t) * 1000) / 1000, Math.round((w.a[1] + uz * t) * 1000) / 1000];
  return { a: P(c - wd / 2), b: P(c + wd / 2), width: wd };
}

export function install(app) {
  const st = app.store;
  const ents = () => Object.values(st.scene?.entities || {});
  const isPropDoor = e => e?.kind === 'prop' && e.interact?.type === 'door';
  warmSounds(DOOR_TYPES.flatMap(t => [`door-${t.sound}-open`, `door-${t.sound}-close`]));

  // ---------------------------------------------------------------- converter
  async function attachToWall(e) {
    const p = e.params || {};
    const w = defaultDoorWidth(e.interact.doorType);
    const nw = nearestWall(ents(), e.position[0], e.position[2], e.position[1], 1.5);
    if (!nw) { app.toast('Nenhuma parede a menos de 1,5 m desta porta.', 'info'); return; }
    const seg = doorOnWall(nw, +p.w || w, ents());
    if (!seg) { app.toast('Não cabe nesta parede (aberturas no caminho).', 'info'); return; }
    const d = createEntity('door', {
      name: e.name?.replace(/^Porta: /, 'Porta ') || 'Porta', a: seg.a, b: seg.b, bottom: nw.w.bottom || 0, height: Math.min(+p.h || 2.15, (nw.w.height || 3) - 0.1),
      thickness: 0.07, state: e.interact.state === 'open' ? 'open' : e.interact.locked ? 'locked' : 'closed', swing: 1, color: p.color || DOOR_TYPE[e.interact.doorType]?.color,
      doorType: e.interact.doorType, ...(p.slide ? { slide: p.slide } : {}), ...(nw.w.groupId ? { groupId: nw.w.groupId } : {}), ...(typeof nw.w.level === 'number' ? { level: nw.w.level } : {}),
    });
    await st.createEntities([d]);
    await st.deleteEntities([e.id]);
    app.toast(`🔗 Porta encaixada na parede${nw.w.groupId ? ' (agora faz parte da construção)' : ''}.`, 'ok');
  }
  async function detachFromWall(d) {
    const T = doorTypeOf(d);
    const len = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]);
    const ang = Math.atan2(d.b[1] - d.a[1], d.b[0] - d.a[0]);
    const host = app.scenes.hostWallFor?.(d);
    const off = (host?.thickness || 0.2) / 2 + 0.25; // ao lado da parede (não fica dentro dela)
    const mx = (d.a[0] + d.b[0]) / 2, mz = (d.a[1] + d.b[1]) / 2;
    const prop = createEntity('prop', {
      name: `Porta: ${T.label}`, primitive: 'door:' + T.id, params: { w: Math.round(len * 100) / 100, h: d.height ?? 2.2, color: d.color || null, slide: d.slide || 'right' },
      position: [mx + Math.cos(ang + Math.PI / 2) * off, d.bottom || 0, mz + Math.sin(ang + Math.PI / 2) * off], rotation: [0, -ang, 0],
      collider: d.state === 'open' ? 'none' : 'box', interact: { type: 'door', state: d.state === 'open' ? 'open' : 'closed', doorType: T.id, ...(d.state === 'locked' ? { locked: true } : {}) },
      ...(d.groupId ? { groupId: d.groupId } : {}), ...(typeof d.level === 'number' ? { level: d.level } : {}),
    });
    await st.createEntities([prop]);
    await st.deleteEntities([d.id]);
    app.toast('📦 A porta virou objeto solto (mova com o gizmo; “Encaixar na parede” devolve).', 'ok');
  }
  function attachToGroup(e) {
    const p = e.kind === 'door' ? [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2] : [e.position[0], e.position[2]];
    let best = null;
    for (const w of ents()) {
      if (!w.groupId || w.id === e.id || w.groupId === e.groupId) continue;
      const q = w.a ? [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2] : w.position ? [w.position[0], w.position[2]] : null;
      if (!q) continue;
      const dd = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (dd < 6 && (!best || dd < best.d)) best = { d: dd, g: w.groupId, level: w.level };
    }
    if (!best) { app.toast('Nenhuma construção a menos de 6 m.', 'info'); return; }
    st.updateEntity(e.id, { groupId: best.g, ...(typeof best.level === 'number' && typeof e.level !== 'number' ? { level: best.level } : {}) }).then(() => app.toast('🏠 Porta presa à construção (seleciona, move e apaga junto).', 'ok')).catch(err => app.toast(err.message, 'error'));
  }

  // ---------------------------------------------------------------- janela de configuração
  function openConfig(id) {
    const wid = 'doorcfg-' + id;
    const body = h('div.chest-win');
    const render = () => {
      const e = st.entity(id);
      if (!e || !(e.kind === 'door' || isPropDoor(e))) { closeWindow(wid); return; }
      clear(body);
      const prop = isPropDoor(e);
      const T = doorTypeOf(e);
      const set = ch => st.updateEntity(id, ch).catch(err => app.toast(err.message, 'error'));
      const row = (label, el) => h('label.form-row', h('span.form-label', label), el);
      const typeSel = h('select', { onchange: ev => { const t = ev.target.value; if (prop) set({ primitive: 'door:' + t, 'interact.doorType': t, name: `Porta: ${DOOR_TYPE[t].label}` }); else set({ doorType: t, color: DOOR_TYPE[t].color }); } },
        DOOR_TYPES.map(t => h('option', { value: t.id, selected: t.id === T.id }, `${t.icon} ${t.label}`)));
      body.append(row('Modelo', typeSel));
      if (T.motion === 'slide') body.append(row('Corre para', h('select', { onchange: ev => set(prop ? { 'params.slide': ev.target.value } : { slide: ev.target.value }) }, [['right', '➡️ Direita'], ['left', '⬅️ Esquerda']].map(([v, l]) => h('option', { value: v, selected: v === ((prop ? e.params?.slide : e.slide) || 'right') }, l)))));
      if (!prop && (T.motion === 'swing' || T.motion === 'double')) body.append(row('Abre para', h('select', { onchange: ev => set({ swing: +ev.target.value }) }, [[1, 'Lado A'], [-1, 'Lado B']].map(([v, l]) => h('option', { value: v, selected: v === (e.swing === -1 ? -1 : 1) }, l)))));
      const autoNow = isAutoDoor(e);
      body.append(row('Sensor automático', h('input', { type: 'checkbox', checked: autoNow, onchange: ev => set(prop ? { 'interact.auto': ev.target.checked } : { auto: ev.target.checked }) })));
      if (autoNow) body.append(row('Raio do sensor (m)', h('input', { type: 'number', min: 0.8, max: 6, step: 0.1, value: (prop ? e.interact.autoRadius : e.autoRadius) || AUTO_RADIUS, onchange: ev => set(prop ? { 'interact.autoRadius': +ev.target.value } : { autoRadius: +ev.target.value }) })));
      if (!prop) body.append(row('Velocidade', h('input', { type: 'range', min: 0.15, max: 2, step: 0.05, value: e.speed || T.speed, onchange: ev => set({ speed: +ev.target.value }) })));
      body.append(row('Cor', h('input', { type: 'color', value: (prop ? e.params?.color : e.color) || T.color, onchange: ev => set(prop ? { 'params.color': ev.target.value } : { color: ev.target.value }) })));
      // V5 (116): tranca, chaves, porta do mestre, PV e arrombamento (mods/doorlocks.js)
      const lockRows = app.doorLocks?.configSection?.(e, set);
      if (lockRows) body.append(...lockRows);
      body.append(h('div.panel-toolbar',
        h('button.mini', { onclick: () => playG(app, `door-${T.sound}-open`) }, '🔊 Ouvir abrir'),
        h('button.mini', { onclick: () => playG(app, `door-${T.sound}-close`) }, '🔊 Ouvir fechar'),
        prop ? h('button.mini', { onclick: () => attachToWall(e).then(() => closeWindow(wid)) }, '🔗 Encaixar na parede') : h('button.mini', { onclick: () => detachFromWall(e).then(() => closeWindow(wid)) }, '📦 Soltar da parede'),
        h('button.mini', { onclick: () => attachToGroup(e) }, '🏠 Prender à construção'),
      ));
      body.append(h('p.hint', 'Velha: range e abre devagar. De correr: desliza para o lado escolhido. Automática: cada folha corre para um lado quando alguém chega perto. Portões, celas, vidro e vai-e-vem deixam ver através.'));
    };
    if (isWindowOpen(wid)) { render(); return; }
    const onE = (sid, e) => { if (e?.id === id) render(); };
    openWindow(wid, { title: '🚪 Configurar porta', content: body, width: 360, onClose: () => st.off('entity.updated', onE) });
    st.on('entity.updated', onE);
    render();
  }

  app.contextMenuProviders.push(({ entity: e }) => {
    if (!e || !st.isGM || !(e.kind === 'door' || isPropDoor(e))) return null;
    const out = [{ icon: '🚪', label: `Configurar porta… (${doorTypeOf(e).label})`, action: () => openConfig(e.id) }];
    if (isPropDoor(e)) out.push({ icon: '🔗', label: 'Encaixar na parede mais próxima', action: () => attachToWall(e) });
    else out.push({ icon: '📦', label: 'Soltar da parede (virar objeto)', action: () => detachFromWall(e) });
    out.push({ icon: '🏠', label: 'Prender à construção mais próxima', action: () => attachToGroup(e) });
    if (isPropDoor(e)) out.push({ icon: e.interact.locked ? '🔓' : '🔒', label: e.interact.locked ? 'Destrancar' : 'Trancar', action: () => app.interaction.interactWith(e, e.interact.locked ? 'unlock' : 'lock') });
    return out;
  });
  app.interactLabelProviders?.push(e => (isPropDoor(e) ? (e.interact.locked && e.interact.state !== 'open' ? 'Porta trancada' : e.interact.state === 'open' ? 'Fechar a porta' : 'Abrir a porta') : null));
  // E (3ª pessoa) e duplo clique: abre/fecha a porta-objeto
  app.defaultActions.push((e, { ev } = {}) => (isPropDoor(e) && !(st.isGM && ev?.ctrlKey) ? () => app.interaction.interactWith(e, 'toggle') : null));

  // ---------------------------------------------------------------- ferramenta 🚪
  const T0 = { type: 'wood', width: null };
  let ghost = null, place = null;
  const ghostMat = new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.35, depthWrite: false });
  const ghostGeo = new THREE.BoxGeometry(1, 1, 1); ghostGeo.translate(0, 0.5, 0);
  const onKey = ev => {
    if (app.interaction.tool !== 'door' || ev.target?.closest?.('input, textarea, select')) return;
    if (ev.key === 'r' || ev.key === 'R') { T0.rot = ((T0.rot || 0) + Math.PI / 2) % (Math.PI * 2); if (ghost && place && !place.wall) ghost.rotation.y = T0.rot; }
  };
  app.interaction.registerTool({
    id: 'door', icon: '🚪', label: 'Colocar porta', gm: true, cursor: 'crosshair',
    onActivate() {
      if (!ghost) { ghost = new THREE.Mesh(ghostGeo, ghostMat); ghost.userData.helper = true; ghost.userData.noAO = true; ghost.raycast = () => { }; }
      app.engine.scene.add(ghost); ghost.visible = false; window.addEventListener('keydown', onKey);
    },
    onDeactivate() { window.removeEventListener('keydown', onKey); ghost?.removeFromParent(); place = null; },
    onPointerMove(ev, ndc) {
      const g = app.scenes.groundPoint(ndc);
      if (!g || !ghost) { if (ghost) ghost.visible = false; place = null; return; }
      const width = T0.width || defaultDoorWidth(T0.type);
      const y = g.normal?.y > 0.7 ? g.point.y : 0;
      const nw = nearestWall(ents(), g.point.x, g.point.z, y, 0.8);
      const seg = nw && doorOnWall(nw, width, ents());
      if (seg) {
        const mx = (seg.a[0] + seg.b[0]) / 2, mz = (seg.a[1] + seg.b[1]) / 2;
        ghost.position.set(mx, nw.w.bottom || 0, mz);
        ghost.rotation.set(0, -Math.atan2(seg.b[1] - seg.a[1], seg.b[0] - seg.a[0]), 0);
        ghost.scale.set(seg.width, 2.15, (nw.w.thickness || 0.2) + 0.08);
        ghostMat.color.set(0x7cff8a);
        place = { wall: nw.w, seg };
      } else {
        ghost.position.set(g.point.x, y, g.point.z); ghost.rotation.set(0, T0.rot || 0, 0); ghost.scale.set(width, 2.15, 0.16);
        ghostMat.color.set(0xffb347);
        place = { point: [g.point.x, y, g.point.z] };
      }
      ghost.visible = true;
    },
    async onPointerDown(ev) {
      if (ev.button !== 0 || !place || !st.viewSceneId) return;
      const T = DOOR_TYPE[T0.type];
      try {
        if (place.wall) {
          const w = place.wall;
          await st.createEntities([createEntity('door', { name: `Porta (${T.label.split(' (')[0].toLowerCase()})`, a: place.seg.a, b: place.seg.b, bottom: w.bottom || 0, height: T.id === 'rollup' ? Math.min(2.6, (w.height || 3) - 0.1) : 2.15, thickness: 0.07, state: 'closed', swing: 1, color: T.color, doorType: T.id, ...(w.groupId ? { groupId: w.groupId } : {}), ...(typeof w.level === 'number' ? { level: w.level } : {}) })]);
          app.toast(`🚪 ${T.label} encaixada na parede.`, 'ok', 1800);
        } else {
          const [x, y, z] = place.point;
          await st.createEntities([createEntity('prop', { name: `Porta: ${T.label}`, primitive: 'door:' + T.id, params: { w: T0.width || defaultDoorWidth(T.id), h: T.id === 'rollup' ? 2.6 : 2.15, color: null, slide: 'right' }, position: [x, y, z], rotation: [0, T0.rot || 0, 0], collider: 'box', interact: { type: 'door', state: 'closed', doorType: T.id } })]);
          app.toast(`🚪 ${T.label} colocada (objeto solto — R gira; perto de parede ela encaixa).`, 'ok', 2200);
        }
      } catch (err) { app.toast(err.message, 'error'); }
    },
    renderOptions(box) {
      box.append(h('select', { onchange: ev => { T0.type = ev.target.value; } }, DOOR_TYPES.map(t => h('option', { value: t.id, selected: t.id === T0.type }, `${t.icon} ${t.label}`))),
        h('span.gen-stat', ' Verde = encaixa na parede · laranja = objeto solto (R gira) · Esc sai'));
    },
  });
  app.doors = { TYPES: DOOR_TYPES, setTool: type => { if (type) T0.type = type; app.interaction.setTool('door'); }, openConfig, attachToWall, detachFromWall, attachToGroup, toolState: T0 };

  // ---------------------------------------------------------------- sensor das portas automáticas
  let autoList = null;
  const dirty = () => { autoList = null; };
  st.on('entity.created', dirty); st.on('entity.deleted', dirty); st.on('view.scene', dirty); st.on('load', dirty);
  st.on('entity.updated', (sid, e, ch) => { if (e && (e.kind === 'door' || isPropDoor(e)) && ch && Object.keys(ch).some(k => /^(auto|doorType|interact\.(auto|doorType|type)|primitive|a|b|position|state|interact\.state)/.test(k))) dirty(); });
  const lastSent = new Map();
  let acc = 0;
  app.frameHooks.push(dt => {
    acc += dt;
    if (acc < 0.25) return;
    acc = 0;
    if (!st.scene) return;
    if (!autoList) {
      autoList = [];
      for (const e of ents()) {
        if (e.kind === 'door' && isAutoDoor(e) && e.state !== 'locked' && e.state !== 'destroyed') autoList.push({ id: e.id, x: (e.a[0] + e.b[0]) / 2, z: (e.a[1] + e.b[1]) / 2, y: e.bottom || 0, r: e.autoRadius || AUTO_RADIUS });
        else if (isPropDoor(e) && isAutoDoor(e) && !e.interact.locked) autoList.push({ id: e.id, x: e.position[0], z: e.position[2], y: e.position[1] || 0, r: e.interact.autoRadius || AUTO_RADIUS });
      }
    }
    if (!autoList.length) return;
    const host = st.isAutomationHost;
    const now = performance.now();
    const toks = app.scenes.tokens();
    for (const d of autoList) {
      if (now - (lastSent.get(d.id) || 0) < 900) continue;
      for (const v of toks) {
        const e = v.e;
        if (e?.kind !== 'token' || e.hidden && !st.isGM) continue;
        if (!(host || st.ownsEntity(e))) continue;
        const p = v.displayPos || v.root.position;
        if (Math.abs(p.y - d.y) > 1.6) continue;
        if (Math.hypot(p.x - d.x, p.z - d.z) > d.r) continue;
        lastSent.set(d.id, now);
        app.socket.request('door.auto', { sceneId: st.viewSceneId, id: d.id, tokenId: e.id, pos: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)] }).catch(() => { });
        break;
      }
    }
  });
}
