// Interface e API da destruição: app.destruction, itens do botão direito (portas, janelas, objetos,
// tokens, entulho, chão), aba 💥 do mestre (sangue/fogo/desabamento), ajuste local "esconder sangue",
// janelas atingidas por tiros/golpes (o raio das armas atravessa janelas) e objetos do catálogo
// (barril explosivo, galão de gasolina, botijão de gás).
import * as THREE from 'three';
import { h, openWindow, closeWindow, buildForm, prompt } from '../ui/dom.js';
import { registerPrimitive } from '../engine/primitives.js';
import { sharedGeometry, sharedMaterial } from '../engine/optimize.js';
import { propProfile, doorMaxHp, windowMaxHp, windowFrameMaxHp, wallFlam, doorFlam, LIMBS, LIMB_LABELS } from './rules.js';

// ---------------------------------------------------------------- objetos do catálogo
function stdMat(key, color, extra = {}) { return sharedMaterial('destr|' + key, () => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.4, ...extra })); }
function mesh(geo, mat, y = 0) { const m = new THREE.Mesh(geo, mat); m.position.y = y; m.castShadow = m.receiveShadow = true; return m; }
function registerItems() {
  const CAT = 'Destruição';
  registerPrimitive('destr:explosive-barrel', {
    label: 'Barril explosivo', category: CAT, icon: '🛢️', collider: 'box', surface: 'metal', interact: { type: 'none', hp: 6, maxHp: 6 },
    build: () => {
      const g = new THREE.Group();
      g.add(mesh(sharedGeometry('destr|barrel', () => new THREE.CylinderGeometry(0.3, 0.3, 0.9, 20)), stdMat('red', 0xa3170f), 0.45));
      g.add(mesh(sharedGeometry('destr|band', () => new THREE.CylinderGeometry(0.305, 0.305, 0.16, 20, 1, true)), stdMat('yellow', 0xe8b60c, { roughness: 0.6, metalness: 0.2 }), 0.5));
      for (const y of [0.12, 0.78]) g.add(mesh(sharedGeometry('destr|ring', () => new THREE.TorusGeometry(0.305, 0.018, 6, 24).rotateX(Math.PI / 2)), stdMat('dark', 0x1c1c1c), y));
      g.add(mesh(sharedGeometry('destr|cap', () => new THREE.CylinderGeometry(0.05, 0.05, 0.04, 10)), stdMat('dark', 0x1c1c1c), 0.92));
      return g;
    },
  });
  registerPrimitive('destr:gas-can', {
    label: 'Galão de gasolina', category: CAT, icon: '⛽', collider: 'box', surface: 'metal', interact: { type: 'none', hp: 4, maxHp: 4 },
    build: () => {
      const g = new THREE.Group();
      g.add(mesh(sharedGeometry('destr|can', () => new THREE.BoxGeometry(0.32, 0.42, 0.16)), stdMat('canred', 0xb5200f, { roughness: 0.4 }), 0.21));
      g.add(mesh(sharedGeometry('destr|handle', () => new THREE.TorusGeometry(0.07, 0.015, 6, 12, Math.PI).rotateY(Math.PI / 2)), stdMat('canred', 0xb5200f), 0.44));
      const sp = mesh(sharedGeometry('destr|spout', () => new THREE.CylinderGeometry(0.025, 0.03, 0.14, 8)), stdMat('dark', 0x1c1c1c), 0.47);
      sp.position.x = 0.11; sp.rotation.z = -0.5;
      g.add(sp);
      return g;
    },
  });
  registerPrimitive('destr:fire-patch', {
    label: 'Poça de fogo', category: CAT, icon: '🔥', collider: 'none', hidden: true, defaults: { w: 1.5, d: 1.5 },
    build: p => {
      const g = new THREE.Group();
      const m = mesh(sharedGeometry('destr|patch', () => new THREE.CircleGeometry(0.5, 18).rotateX(-Math.PI / 2)), stdMat('patch', 0x17110c, { roughness: 0.25, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1 }), 0.006);
      m.scale.set(p.w || 1.5, 1, p.d || 1.5); m.castShadow = false;
      g.add(m);
      return g;
    },
  });
  registerPrimitive('destr:c4-charge', {
    label: 'Carga de C4 plantada', category: CAT, icon: '🧨', collider: 'none', hidden: true,
    build: () => {
      const g = new THREE.Group();
      g.add(mesh(sharedGeometry('destr|c4', () => new THREE.BoxGeometry(0.16, 0.045, 0.11)), stdMat('c4', 0xd8cfae, { roughness: 0.95, metalness: 0 }), 0.023));
      g.add(mesh(sharedGeometry('destr|c4det', () => new THREE.BoxGeometry(0.05, 0.03, 0.04)), stdMat('dark', 0x1c1c1c), 0.06));
      const led = mesh(sharedGeometry('destr|led', () => new THREE.SphereGeometry(0.008, 8, 6)), stdMat('led', 0xff2020, { emissive: 0xff2020, emissiveIntensity: 3, metalness: 0 }), 0.078);
      g.add(led);
      return { object: g, tick: (dt, t) => { led.visible = (t % 1) < 0.5; } };
    },
  });
  registerPrimitive('destr:propane', {
    label: 'Botijão de gás', category: CAT, icon: '🧯', collider: 'box', surface: 'metal', interact: { type: 'none', hp: 10, maxHp: 10 },
    build: () => {
      const g = new THREE.Group();
      g.add(mesh(sharedGeometry('destr|tank', () => new THREE.CapsuleGeometry(0.17, 0.3, 6, 16)), stdMat('tank', 0x2b4f8a, { roughness: 0.35, metalness: 0.5 }), 0.34));
      g.add(mesh(sharedGeometry('destr|foot', () => new THREE.CylinderGeometry(0.15, 0.17, 0.08, 16)), stdMat('dark', 0x1c1c1c), 0.04));
      g.add(mesh(sharedGeometry('destr|valve', () => new THREE.CylinderGeometry(0.035, 0.035, 0.1, 8)), stdMat('brass', 0xb08a3a, { metalness: 0.9, roughness: 0.3 }), 0.72));
      return g;
    },
  });
}

// ---------------------------------------------------------------- raio × janelas
function rayCrossT(p, q, a, b) {
  const rx = q[0] - p[0], rz = q[1] - p[1], sx = b[0] - a[0], sz = b[1] - a[1];
  const den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((a[0] - p[0]) * sz - (a[1] - p[1]) * sx) / den;
  const u = ((a[0] - p[0]) * rz - (a[1] - p[1]) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
}
function windowsAlong(app, from, to) {
  const out = [];
  for (const v of app.scenes.viewsOf('window')) {
    const w = v.e;
    if (w.state === 'destroyed') continue;
    const t = rayCrossT([from[0], from[2]], [to[0], to[2]], w.a, w.b);
    if (t === null) continue;
    const y = from[1] + (to[1] - from[1]) * t;
    const y0 = (w.bottom || 0) + (w.sill ?? 0.9), y1 = y0 + (w.height ?? 1.2);
    if (y >= y0 - 0.05 && y <= y1 + 0.05) out.push({ id: w.id, t });
  }
  return out.sort((a, b) => a.t - b.t);
}

export function installUi(app) {
  const st = app.store;
  registerItems();
  const sid = () => st.viewSceneId;
  const req = (t, msg = {}) => app.socket.request(t, { sceneId: sid(), ...msg }).catch(err => { app.toast(err.message, 'error'); return null; });
  const myNear = (pt, r = 2.2) => app.scenes.tokens().filter(v => (st.isGM || st.ownsEntity(v.e)) && v.root.visible && Math.hypot(v.displayPos.x - pt[0], v.displayPos.z - pt[2]) <= r)
    .sort((a, b) => Math.hypot(a.displayPos.x - pt[0], a.displayPos.z - pt[2]) - Math.hypot(b.displayPos.x - pt[0], b.displayPos.z - pt[2]))[0] || null;
  const mid = e => (e.a ? [(e.a[0] + e.b[0]) / 2, (e.bottom || 0) + 1, (e.a[1] + e.b[1]) / 2] : e.position);

  app.destruction = {
    /** Dano numa porta/janela/parede/objeto (mestre: qualquer tipo; jogador: pelo 'interact'). */
    damage(entityId, amount = 10, type = 'impacto') {
      if (st.isGM) return req('destr.damage', { id: entityId, amount, type });
      return st.interact(entityId, 'damage', amount).catch(err => app.toast(err.message, 'error'));
    },
    /** Explosão: dano em raio (tokens pela ficha), estruturas, vidros, fogo e reação em cadeia. */
    explode(position, radius = 5, power = 20) {
      const p = position.toArray ? position.toArray() : position;
      return req('destr.explode', { position: p, radius, power, groundY: app.scenes.surfaceHeightAt?.(p[0], p[2], p[1] + 0.5) });
    },
    detonate: id => req('destr.explode', { id }),
    ignite: (ids, force = false) => req('destr.ignite', { ids: [].concat(ids), force }),
    extinguish: ids => req('destr.extinguish', ids === 'all' ? { all: true } : { ids: [].concat(ids) }),
    repair: ids => req('destr.repair', ids === 'all' ? { all: true } : { ids: [].concat(ids) }),
    rebuild: rubbleId => req('destr.rebuild', { id: rubbleId }),
    profile: e => propProfile(e),
    /** Algo voou de `from` a `to` (objeto arremessado, soco, pedra...): as janelas no caminho levam o dano. */
    hitWindowsAlong(from, to, amount = 6, type = 'contundente') {
      const hit = windowsAlong(app, from, to);
      for (const w of hit) st.interact(w.id, 'damage', { amount, type }).catch(() => { });
      return hit.length;
    },
    /** Mestre: inflamável / explosivo / segundos até explodir. opts: { flammable, burnTime, explosive: {radius, power, fuse} | false | null } */
    flags: (ids, opts) => req('destr.flags', { ids: [].concat(ids), ...opts }),
    /** Mestre: liga/desliga o desmembramento do token. */
    setDismember: (tokenId, on) => st.updateEntity(tokenId, { 'gore.dismember': !!on }),
    /** Mestre: precisão 0..10 com armas de fogo. */
    setAccuracy: (tokenId, v) => st.updateEntity(tokenId, { accuracy: v === null ? null : Math.max(0, Math.min(10, Math.round(Number(v) * 2) / 2)) }),
  };

  // ------------------------------------------------------------ diálogos
  function explodeDialog(point) {
    const o = { radius: 5, power: 20 };
    const form = buildForm(o, [
      { path: 'radius', label: 'Raio (m)', type: 'range', min: 1, max: 15, step: 0.5 },
      { path: 'power', label: 'Potência (dano no centro)', type: 'range', min: 4, max: 80, step: 1 },
    ], (p, v) => { o[p] = v; });
    openWindow('destr-boom', {
      title: '💥 Explosão', width: 320,
      content: h('div', form, h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '6px', marginTop: '8px' } },
        h('button', { onclick: () => closeWindow('destr-boom') }, 'Cancelar'),
        h('button.primary', { onclick: () => { closeWindow('destr-boom'); app.destruction.explode([point.x, point.y + 0.5, point.z], o.radius, o.power); } }, '💥 Explodir'))),
    });
  }
  /** 🔥 Fogo e explosão (mestre): inflamável, tempo queimando, explosivo e segundos até explodir. */
  function flagsDialog(e) {
    const p = e.kind === 'prop' ? propProfile(e) : null;
    const flam0 = e.kind === 'wall' ? wallFlam(e) : e.kind === 'door' ? doorFlam(e) : p.flam;
    const ex0 = p?.explosive || null;
    const o = {
      flammable: flam0 > 0, flamLevel: flam0 > 0 ? flam0 : 0.7, burnTime: e.burnTime || p?.burn || 45,
      explosive: !!ex0, fuse: ex0?.fuse ?? 3, radius: ex0?.radius ?? 5, power: ex0?.power ?? 22,
    };
    const fields = [
      { path: 'flammable', label: '🔥 Inflamável (o fogo pega e se espalha a partir dele)', type: 'checkbox' },
      { path: 'flamLevel', label: 'Quão fácil pega fogo', type: 'range', min: 0.1, max: 1, step: 0.05, show: x => x.flammable },
      { path: 'burnTime', label: 'Segundos queimando até virar cinza', type: 'number', min: 3, max: 600, step: 1, show: x => x.flammable && e.kind === 'prop' },
      ...(e.kind === 'prop' ? [
        { path: 'explosive', label: '💣 Explosivo (quando o fogo chega, explode)', type: 'checkbox' },
        { path: 'fuse', label: 'Segundos até explodir depois de pegar fogo', type: 'number', min: 0, max: 120, step: 0.5, show: x => x.explosive },
        { path: 'radius', label: 'Raio da explosão (m)', type: 'range', min: 1, max: 15, step: 0.5, show: x => x.explosive },
        { path: 'power', label: 'Potência (dano no centro)', type: 'range', min: 4, max: 120, step: 1, show: x => x.explosive },
      ] : []),
    ];
    const form = buildForm(o, fields, (path, v) => { o[path] = v; form.refresh(); });
    const wid = 'destr-flags-' + e.id;
    const save = async () => {
      const msg = { flammable: o.flammable ? +(+o.flamLevel).toFixed(2) : false, burnTime: o.flammable && e.kind === 'prop' ? o.burnTime : null };
      if (e.kind === 'prop') msg.explosive = o.explosive ? { radius: o.radius, power: o.power, fuse: o.fuse } : false;
      const r = await app.destruction.flags(e.id, msg);
      if (r) { app.toast(`🔥 ${e.name || 'Objeto'}: ${o.flammable ? 'inflamável' : 'não inflamável'}${o.explosive ? ` · explode em ${o.fuse}s` : ''}.`, 'ok'); closeWindow(wid); }
    };
    openWindow(wid, {
      title: `🔥 Fogo e explosão — ${e.name || e.kind}`, width: 360,
      content: h('div', form, h('div.hint', 'Explosivos pegam fogo como os inflamáveis; ao pegar fogo, o pavio conta os segundos e explode (reação em cadeia com outros explosivos).'),
        h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '6px', marginTop: '8px' } }, h('button', { onclick: () => closeWindow(wid) }, 'Cancelar'), h('button.primary', { onclick: save }, 'Salvar'))),
    });
  }

  /** 🎯 Precisão do token (mestre). */
  function accuracyDialog(e) {
    const o = { accuracy: Number.isFinite(+e.accuracy) ? +e.accuracy : 5, def: !Number.isFinite(+e.accuracy) };
    const form = buildForm(o, [
      { path: 'accuracy', label: 'Precisão com armas de fogo (0 = péssima · 5 = normal · 10 = atirador de elite)', type: 'range', min: 0, max: 10, step: 0.5 },
    ], (p, v) => { o[p] = v; });
    const wid = 'destr-acc-' + e.id;
    openWindow(wid, {
      title: `🎯 Precisão — ${e.name || 'token'}`, width: 360,
      content: h('div', form, h('div.hint', 'Diminui a dispersão da mira (modo ação), o coice que abre a mira e aumenta a chance de acerto no "Atacar este alvo".'),
        h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '6px', marginTop: '8px' } },
          h('button', { onclick: () => { app.destruction.setAccuracy(e.id, null); closeWindow(wid); } }, 'Padrão (5)'),
          h('button.primary', { onclick: () => { app.destruction.setAccuracy(e.id, o.accuracy); closeWindow(wid); } }, 'Salvar'))),
    });
  }

  async function askDamage(e) {
    const v = await prompt('Dano (número) — tipos: impacto, cortante, perfurante, contundente, fogo, explosao', '10 impacto');
    if (!v) return;
    const [n, type] = String(v).trim().split(/\s+/);
    app.destruction.damage(e.id, Number(n) || 10, type || 'impacto');
  }
  async function kick(e) {
    const tv = myNear(mid(e));
    if (!tv) return app.toast('Aproxime o seu token da porta.', 'info');
    const f = Math.atan2(mid(e)[2] - tv.displayPos.z, mid(e)[0] - tv.displayPos.x);
    st.updateEntity(tv.e.id, { facing: +f.toFixed(3) }).catch(() => { });
    app.arms?.animate?.(tv.e.id, 'attack-thrust', { targetPoint: mid(e) });
    app.audio?.playOneShot('wood-hit', { position: mid(e) });
    app.cameras?.shake?.(0.05, 0.2);
    // V5 (116): o SERVIDOR rola o chute (1d6+2), respeita "indestrutível" e os PV que o mestre definiu (server/mods/trancas.js)
    st.interact(e.id, 'force', { tokenId: tv.e.id }).catch(err => app.toast(err.message, 'error'));
  }

  // ------------------------------------------------------------ botão direito
  app.contextMenuProviders.push(({ entity: e, point }) => {
    if (!st.state || st.isSpectator) return [];
    const gm = st.isGM;
    const items = [];
    if (!e) {
      if (!gm || !point) return [];
      items.push({ header: '💥 Destruição' });
      items.push({ icon: '💥', label: 'Explosão aqui…', action: () => explodeDialog(point) });
      items.push({ icon: '✍️', label: 'Escrever com sangue aqui…', action: () => app.bloodText?.place(point.clone ? point.clone() : new THREE.Vector3(point.x, point.y, point.z), new THREE.Vector3(0, 1, 0)) });
      items.push({ icon: '🎨', label: 'Ferramenta de spray', action: () => app.interaction.setTool('destr-spray') });
      items.push({ icon: '🩸', label: 'Sangue aqui', action: () => app.blood?.splatter([point.x, point.y + 1, point.z], { amount: 1.3 }) });
      items.push({ icon: '🔥', label: 'Incendiar objetos aqui (raio 2 m)', action: () => {
        const ids = Object.values(st.scene.entities).filter(x => (x.kind === 'prop' || x.kind === 'wall') && Math.hypot((x.position?.[0] ?? mid(x)[0]) - point.x, (x.position?.[2] ?? mid(x)[2]) - point.z) < 2).map(x => x.id);
        if (!ids.length) return app.toast('Nada inflamável aqui.', 'info');
        app.destruction.ignite(ids).then(r => r && app.toast(r.n ? `🔥 ${r.n} objeto(s) pegando fogo.` : 'Nada aqui pega fogo (use "Incendiar" no objeto para forçar).', 'info'));
      } });
      return items;
    }
    if (e.kind === 'door' && e.state !== 'destroyed') {
      const max = doorMaxHp(e);
      items.push({ header: `🚪 Porta — PV ${Math.round(e.hp ?? max)}/${max}` });
      if (gm || myNear(mid(e))) items.push({ icon: '🦶', label: 'Arrombar (chute)', action: () => kick(e) });
      if (gm) items.push({ icon: '💥', label: 'Causar dano…', action: () => askDamage(e) });
      if (gm) items.push(e.burn ? { icon: '🧯', label: 'Apagar fogo', action: () => app.destruction.extinguish(e.id) } : { icon: '🔥', label: 'Incendiar', action: () => app.destruction.ignite(e.id, true) });
      if (gm) items.push({ icon: '⚙️', label: 'Fogo e explosão…', action: () => flagsDialog(e) });
    } else if (e.kind === 'window') {
      if (e.state === 'destroyed') { if (gm) items.push({ icon: '🔧', label: 'Reconstruir a janela', action: () => st.interact(e.id, 'repair').catch(err => app.toast(err.message, 'error')) }); }
      else if (e.state === 'broken') {
        const fm = windowFrameMaxHp(e);
        items.push({ header: `🪟 Janela quebrada — moldura PV ${Math.round(e.frameHp ?? fm)}/${fm}` });
        if (gm || myNear(mid(e))) items.push({ icon: '🔨', label: 'Arrancar a moldura', action: () => st.interact(e.id, 'damage', { amount: 6, type: 'contundente' }).catch(err => app.toast(err.message, 'error')) });
        if (gm) items.push({ icon: '🔧', label: 'Consertar o vidro', action: () => st.interact(e.id, 'repair').catch(err => app.toast(err.message, 'error')) });
      } else {
        items.push({ header: `🪟 Vidro — PV ${Math.round(e.glassHp ?? windowMaxHp(e))}/${windowMaxHp(e)}` });
        if (gm || myNear(mid(e))) items.push({ icon: '🔨', label: 'Quebrar o vidro', action: () => st.interact(e.id, 'damage', 99).catch(err => app.toast(err.message, 'error')) });
      }
      if (gm && e.state !== 'destroyed') items.push({ icon: '💥', label: 'Destruir a janela inteira', danger: true, action: () => st.interact(e.id, 'destroy').catch(err => app.toast(err.message, 'error')) });
    } else if (e.kind === 'wall' && gm) {
      if (wallFlam(e) && e.state !== 'destroyed') items.push(e.burn ? { icon: '🧯', label: 'Apagar fogo', action: () => app.destruction.extinguish(e.id) } : { icon: '🔥', label: 'Incendiar parede', action: () => app.destruction.ignite(e.id) });
      if (e.state !== 'destroyed') items.push({ icon: '⚙️', label: 'Fogo e explosão…', action: () => flagsDialog(e) });
      if (point && e.state !== 'destroyed') items.push({ icon: '✍️', label: 'Escrever com sangue aqui…', action: () => {
        const cam = app.engine.camera.position;
        const ax = e.b[0] - e.a[0], az = e.b[1] - e.a[1], L = Math.hypot(ax, az) || 1;
        const n = new THREE.Vector3(-az / L, 0, ax / L);
        if (n.x * (cam.x - point.x) + n.z * (cam.z - point.z) < 0) n.negate();
        const t = (e.thickness ?? 0.2) / 2;
        // ponto na face da parede (o clique pode ter caído no meio da espessura)
        const d = (point.x - e.a[0]) * n.x + (point.z - e.a[1]) * n.z;
        const p = new THREE.Vector3(point.x + n.x * (t - d), point.y, point.z + n.z * (t - d));
        app.bloodText?.place(p, n);
      } });
    } else if (e.kind === 'prop') {
      const p = propProfile(e);
      if (gm && !e.roof) {
        items.push({ header: `💥 ${p.explosive ? 'Explosivo' : p.flam >= 1 ? 'Muito inflamável' : p.flam > 0.3 ? 'Inflamável' : p.flam > 0 ? 'Pouco inflamável' : 'Não inflamável'} — PV ${Math.round(e.interact?.hp ?? p.hp)}` });
        if (e.burn) items.push({ icon: '🧯', label: 'Apagar fogo', action: () => app.destruction.extinguish(e.id) });
        else if (!['ash', 'exploded'].includes(e.wreck?.s)) items.push({ icon: '🔥', label: p.flam || p.explosive ? 'Incendiar' : 'Incendiar (forçar)', action: () => app.destruction.ignite(e.id, true) });
        if (p.explosive && e.wreck?.s !== 'exploded') items.push({ icon: '💣', label: 'Detonar agora', danger: true, action: () => app.destruction.detonate(e.id) });
        items.push({ icon: '⚙️', label: 'Fogo e explosão (inflamável / explosivo / segundos)…', action: () => flagsDialog(e) });
        if (app.bloodText?.isText(e)) items.push({ icon: '✏️', label: 'Editar escrita de sangue…', action: () => app.bloodText.edit(e.id) });
        if (e.tint) items.push({ icon: '🧽', label: 'Tirar a tinta (tingido)', action: () => st.updateEntity(e.id, { tint: null }) });
        if (!e.wreck) items.push({ icon: '💥', label: 'Causar dano…', action: () => askDamage(e) });
        if (e.wreck || e.burn) items.push({ icon: '🔧', label: 'Restaurar objeto', action: () => app.destruction.repair(e.id) });
      }
    } else if (e.kind === 'token') {
      if (!gm) return items;
      items.push({ header: '🎯 Armas e gore (mestre)' });
      items.push({ icon: '🎯', label: `Precisão com armas de fogo: ${Number.isFinite(+e.accuracy) ? e.accuracy : '5 (padrão)'}…`, action: () => accuracyDialog(e) });
      items.push(e.gore?.dismember ? { icon: '🦴', label: 'Desmembramento: LIGADO (desligar)', action: () => app.destruction.setDismember(e.id, false) } : { icon: '🦴', label: 'Desmembramento: desligado (ligar)', action: () => app.destruction.setDismember(e.id, true) });
      const lost = LIMBS.filter(l => e.limbs?.[l]);
      // V5 (96): escolher a parte e o atacante (monstro/NPC com lâmina ou garras) que executa o golpe
      if (e.bleeds !== false && app.gore?.dismemberDialog) items.push({ icon: '🪓', label: 'Desmembrar (parte e atacante)…', danger: true, action: () => app.gore.dismemberDialog(e.id) });
      else for (const l of LIMBS) if (!e.limbs?.[l] && e.bleeds !== false) items.push({ icon: '🪓', label: `Arrancar: ${LIMB_LABELS[l].toLowerCase()}`, danger: true, action: () => app.gore?.sever(e.id, l) });
      if (lost.length) items.push({ icon: '🩹', label: `Restaurar membros (${lost.length})`, action: () => app.gore?.restore(e.id) });
      items.push({ header: '🩸 Sangue' });
      if (e.bleeds !== false) {
        items.push({ icon: '🩸', label: 'Ferir (corte com sangue)', action: () => app.blood.hit(e.id, { type: 'cortante' }) });
        items.push({ icon: '🔫', label: 'Ferir (tiro)', action: () => app.blood.hit(e.id, { type: 'perfurante' }) });
        items.push({ icon: '💀', label: 'Poça de sangue (morte)', action: () => app.blood.pool(e.id, { force: true }) });
      }
      if (e.wounds?.length) items.push({ icon: '🩹', label: `Limpar ferimentos (${e.wounds.length})`, action: () => app.blood.clearWounds(e.id) });
      items.push(e.bleeds === false ? { icon: '🩸', label: 'Volta a sangrar', action: () => st.updateEntity(e.id, { bleeds: null }) } : { icon: '🚫', label: 'Não sangra (robô, fantasma, objeto…)', action: () => st.updateEntity(e.id, { bleeds: false }) });
    } else if (e.kind === 'rubble' && gm) {
      items.push({ icon: '🏗️', label: 'Reconstruir a construção', action: () => app.destruction.rebuild(e.id).then(r => r && app.toast(`🏗️ ${r.n} peça(s) reconstruída(s).`, 'ok')) });
    }
    return items;
  });

  // ------------------------------------------------------------ aba do mestre
  const DEF = { blood: { on: true, dry: true, dryMin: 6, vanish: false, vanishMin: 40 }, fire: { spread: true, speed: 1, hurt: true, humidity: 0.3 }, collapse: { on: true, threshold: 0.5 }, gore: { level: 1 }, paint: { players: false } };
  function render(el) {
    const layer = Object.values(st.scene?.entities || {}).find(x => x.kind === 'decals');
    const cfg = { blood: { ...DEF.blood, ...(layer?.cfg?.blood || {}) }, fire: { ...DEF.fire, ...(layer?.cfg?.fire || {}) }, collapse: { ...DEF.collapse, ...(layer?.cfg?.collapse || {}) }, gore: { ...DEF.gore, ...(layer?.cfg?.gore || {}) }, paint: { ...DEF.paint, ...(layer?.cfg?.paint || {}) } };
    const ents = Object.values(st.scene?.entities || {});
    const burning = ents.filter(x => x.burn).length, wrecks = ents.filter(x => x.wreck || x.state === 'destroyed' || x.state === 'broken').length;
    const send = (path, v) => req('destr.cfg', { changes: { [path]: v } });
    const form = buildForm(cfg, [
      { section: '🩸 Sangue' },
      { path: 'blood.on', label: 'Sangue nos golpes e no chão', type: 'checkbox' },
      { path: 'blood.dry', label: 'Sangue seca e escurece com o tempo', type: 'checkbox' },
      { path: 'blood.dryMin', label: 'Minutos para secar', type: 'number', min: 1, step: 1 },
      { path: 'blood.vanish', label: 'Manchas somem depois de um tempo', type: 'checkbox' },
      { path: 'blood.vanishMin', label: 'Minutos até sumir', type: 'number', min: 2, step: 1 },
      { path: 'gore.level', label: 'Quantidade de sangue nos golpes (0 = sem sangue · 1 = normal · 3 = muito)', type: 'range', min: 0, max: 3, step: 0.1 },
      { section: '🎨 Spray e escritas' },
      { path: 'paint.players', label: 'Jogadores também podem pintar com spray', type: 'checkbox' },
      { section: '🔥 Fogo' },
      { path: 'fire.spread', label: 'Fogo se espalha (objetos, grama, arbustos e árvores)', type: 'checkbox' },
      { path: 'fire.speed', label: 'Velocidade do fogo', type: 'range', min: 0.2, max: 3, step: 0.1 },
      // V5 (47): umidade da vegetação (0 seca … 1 encharcada); vento, chuva, neve e estação somam por cima
      { path: 'fire.humidity', label: 'Umidade da vegetação (seca espalha mais)', type: 'range', min: 0, max: 1, step: 0.05 },
      { path: 'fire.hurt', label: 'Fogo fere quem está perto', type: 'checkbox' },
      { section: '🏚️ Desabamento' },
      { path: 'collapse.on', label: 'Construções desabam quando a base cai', type: 'checkbox' },
      { path: 'collapse.threshold', label: 'Fração de paredes caídas no andar', type: 'range', min: 0.3, max: 0.9, step: 0.05 },
    ], (p, v) => send(p, v));
    el.replaceChildren(
      h('div.form', { style: { padding: '4px 2px' } },
        h('div.hint', `🔥 ${burning} incêndio(s) · 💥 ${wrecks} estrago(s) nesta cena`),
        form,
        ...(app.goreSettingsUI?.() || []), // V5 (pacote R): gore em combate (desmembrar, glory kills, ragdoll)
        h('div.form-section', '🧰 Ferramentas'),
        h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } },
          h('button', { onclick: () => app.destruction.extinguish('all') }, '🧯 Apagar todos os incêndios'),
          h('button', { onclick: () => req('wildfire.clear', {}).then(r => r && app.toast(`🌱 ${r.cells} m² de grama e ${r.veg} planta(s) restaurados.`, 'ok')) }, '🌱 Limpar o queimado (grama e vegetação)'),
          h('button', { onclick: () => app.blood.clearAll() }, '🧽 Limpar sangue e marcas'),
          h('button', { onclick: () => app.interaction.setTool('destr-spray') }, '🎨 Ferramenta de spray'),
          h('button', { onclick: () => req('paint.clear', {}) }, '🧽 Limpar pintura'),
          h('button', { onclick: () => app.destruction.repair('all').then(r => r && app.toast(`🔧 Reparado: ${r.n} objeto(s), ${r.rebuilt} peça(s) reconstruída(s).`, 'ok')) }, '🔧 Reparar/reconstruir tudo'),
        ),
        h('div.hint', { style: { marginTop: '8px' } }, 'Botão direito no chão: explosão, sangue, fogo, escrita de sangue. Em objetos: incendiar, detonar, "Fogo e explosão…" (inflamável/explosivo/segundos). Em tokens: precisão, desmembramento. Portas e janelas têm PV (janela: vidro e depois moldura); tiros, golpes e explosões quebram; parede destruída leva junto as portas e janelas dela. Se a maior parte das paredes de um andar cair, tudo acima desaba.'),
      ),
    );
  }
  let panelEl = null;
  st.on('entity.updated', (s, e, ch) => { if (e.kind === 'decals' && ch && Object.keys(ch).some(k => k.startsWith('cfg')) && panelEl?.isConnected) render(panelEl); });
  app.extraPanels.push({ icon: '💥', label: 'Destruição', gm: true, render: el => { panelEl = el; render(el); } });

  // ------------------------------------------------------------ ajuste local
  app.settingsSections.push({
    title: '🩸 Sangue',
    render(el) {
      const cb = h('input', { type: 'checkbox', checked: !!app.settings.destrHideBlood, onchange: ev => { app.settings.destrHideBlood = ev.target.checked; app.saveSettings?.(); } });
      el.append(h('label.check-row', cb, ' Esconder sangue e ferimentos (só para mim)'));
    },
  });
}
