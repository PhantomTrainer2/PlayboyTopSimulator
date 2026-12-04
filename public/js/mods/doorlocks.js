// V5 pacote J (item 116) — Portas trancadas, chaves e arrombamento (cliente). Regras no servidor: server/mods/trancas.js.
//   - Mestre: tranca/destranca qualquer porta (já existia), "porta do mestre" (jogador não controla), destrutível ou
//     não, PV da porta, fechadura que aceita ou não gazua, e cria CHAVES (item do inventário ligado a uma ou várias
//     portas) — no chão ao lado da porta (pode ficar oculta até alguém achar) ou direto no inventário de um token.
//   - Jogador: com a chave num token seu perto da porta, abre a porta trancada (E / duplo clique), tranca e destranca;
//     sem a chave, só arrombando (chute: o servidor rola o dano contra os PV) ou forçando a fechadura (pacote K).
//   - app.doorLocks = { createKey(doorIds, opts), keysOf(doorId), myKeyFor(door), force(door), configSection(e, set) }
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';
import { sharedGeometry, sharedMaterial } from '../engine/optimize.js';
import { h, clear, modal, prompt, openWindow, closeWindow, isWindowOpen } from '../ui/dom.js';

const REACH = 2.8;
const isPropDoor = e => e?.kind === 'prop' && e.interact?.type === 'door';
const isDoor = e => e?.kind === 'door' || isPropDoor(e);
const F = (e, k) => (e.kind === 'door' ? e[k] : e.interact?.[k]);
const lockedOf = e => (e.kind === 'door' ? e.state === 'locked' : !!e.interact?.locked);
const brokenOf = e => (e.kind === 'door' ? e.state === 'destroyed' : !!e.interact?.broken);
const centerOf = e => (e.a && e.b ? [(e.a[0] + e.b[0]) / 2, e.bottom || 0, (e.a[1] + e.b[1]) / 2] : e.position);
const keyIds = it => { const d = it?.data || it?.vttData || {}; return [d.doorId, ...(Array.isArray(d.doorIds) ? d.doorIds : [])].filter(Boolean); };
const opens = (it, d) => !!it && (it.kind === 'key' || it.vttKind === 'key') && keyIds(it).includes(d.id);
const DOOR_HP = { wood: 25, metal: 70 };
const defaultMax = e => (/metal|cell|gate|rollup/.test((e.kind === 'door' ? e.doorType : e.interact?.doorType) || '') ? DOOR_HP.metal : DOOR_HP.wood) * (e.reinforced ? 2 : 1);
// porta-objeto: interact.hp = maxHp = 10 é o padrão de todo prop → "sem PV definido" (convenção do pacote E)
const propDefault = e => { const it = e.interact || {}; return !(it.maxHp > 0) || (it.maxHp === 10 && (it.hp ?? 10) === 10 && !it.hpSet); };
const maxOf = e => (e.kind === 'door' ? (e.maxHp > 0 ? e.maxHp : defaultMax(e)) : propDefault(e) ? defaultMax(e) : e.interact.maxHp);
const hpOf = e => { const m = maxOf(e); const v = e.kind === 'door' ? e.hp : propDefault(e) ? null : e.interact?.hp; return Math.round(typeof v === 'number' ? Math.min(m, v) : m); };

// ------------------------------------------------------------------ chave no chão (objeto pequeno; some do catálogo)
registerPrimitive('key:drop', {
  label: 'Chave (no chão)', category: 'Portas', icon: '🗝️', hidden: true, collider: 'none', surface: 'metal',
  defaults: { color: '#c9a24a' },
  build(p) {
    const color = /^#[0-9a-f]{3,8}$/i.test(p.color || '') ? p.color : '#c9a24a';
    const m = sharedMaterial('keydrop|' + color, () => new THREE.MeshStandardMaterial({ color, metalness: 0.85, roughness: 0.32 }));
    const g = sharedGeometry('keydrop|geo', () => {
      const parts = [];
      const bow = new THREE.TorusGeometry(0.045, 0.012, 6, 16); bow.rotateX(Math.PI / 2); bow.translate(-0.09, 0, 0); parts.push(bow);
      const shaft = new THREE.CylinderGeometry(0.009, 0.009, 0.15, 6); shaft.rotateZ(Math.PI / 2); shaft.translate(0.02, 0, 0); parts.push(shaft);
      const t1 = new THREE.BoxGeometry(0.014, 0.008, 0.035); t1.translate(0.075, 0, 0.018); parts.push(t1);
      const t2 = new THREE.BoxGeometry(0.012, 0.008, 0.025); t2.translate(0.05, 0, 0.013); parts.push(t2);
      return mergeSimple(parts);
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.position.y = 0.014; mesh.castShadow = true; mesh.receiveShadow = false;
    const root = new THREE.Group(); root.add(mesh);
    root.scale.setScalar(1.6); // visível no chão sem ser gigante
    return root;
  },
});
/** Junta geometrias simples (posição + normal, com índice) numa só. */
export function mergeSimple(list) {
  let nv = 0, ni = 0;
  for (const g of list) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), idx = new Uint32Array(ni);
  let ov = 0, oi = 0;
  for (const g of list) {
    pos.set(g.attributes.position.array, ov * 3); nor.set(g.attributes.normal.array, ov * 3);
    const n = g.attributes.position.count;
    if (g.index) for (let i = 0; i < g.index.count; i++) idx[oi++] = g.index.array[i] + ov;
    else for (let i = 0; i < n; i++) idx[oi++] = i + ov;
    ov += n;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere();
  out.userData.shared = true;
  return out;
}

export function install(app) {
  const st = app.store;
  const toastErr = err => app.toast(err?.message || String(err), 'error');
  const ents = () => Object.values(st.scene?.entities || {});
  const dist = (t, p) => Math.hypot(t.position[0] - p[0], t.position[2] - p[2]);
  const isDead = t => { try { return !!app.scenes.isDead?.(t); } catch { return false; } };
  const itemsOf = t => { try { const inv = app.inventory?.get?.(t.id); if (inv) return inv.items || []; } catch { /* sem pacote I */ } return t.inventory?.items || []; };

  /** Meus tokens vivos perto da porta (o mestre: selecionados, senão todos). */
  function nearMine(d, r = REACH) {
    const c = centerOf(d);
    if (st.isGM) {
      const sel = (app.interaction?.selectedEntities?.() || []).filter(x => x.kind === 'token');
      return (sel.length ? sel : ents().filter(x => x.kind === 'token')).filter(t => dist(t, c) <= r).sort((a, b) => dist(a, c) - dist(b, c));
    }
    return (st.myTokens?.() || []).filter(t => !isDead(t) && dist(t, c) <= r && Math.abs((t.position[1] || 0) - (c[1] || 0)) < 2.6).sort((a, b) => dist(a, c) - dist(b, c));
  }
  // V8 (2.4c): a chave-mestra (data.master) abre qualquer porta; a chave na MÃO (token.held.item) também vale
  const isMasterKey = it => !!it && (it.kind === 'key' || it.vttKind === 'key') && !!(it.data?.master || it.vttData?.master);
  const canOpenWith = (it, d) => opens(it, d) || isMasterKey(it);
  /** Chave desta porta num token meu perto (mochila ou mão) → { t, key } | null. */
  function myKeyFor(d) {
    for (const t of nearMine(d)) {
      const key = itemsOf(t).find(it => canOpenWith(it, d)) || (t.held?.item && canOpenWith(t.held.item, d) ? t.held.item : null);
      if (key) return { t, key };
    }
    return null;
  }
  const act = (d, action, tokenId) => st.interact(d.id, action, tokenId ? { tokenId } : undefined).catch(toastErr);

  // ---------------------------------------------------------------- arrombar (porta-objeto; a porta de parede já
  // tem "Arrombar (chute)" no menu do pacote E, que agora também usa a ação 'force' do servidor)
  function force(d) {
    const t = nearMine(d, 2.4)[0];
    if (!t) return app.toast('Aproxime o seu token da porta.', 'info');
    const c = centerOf(d);
    st.updateEntity(t.id, { facing: +Math.atan2(c[2] - t.position[2], c[0] - t.position[0]).toFixed(3) }).catch(() => { });
    app.arms?.animate?.(t.id, 'attack-thrust', { targetPoint: [c[0], (c[1] || 0) + 1, c[2]] });
    app.audio?.playOneShot('wood-hit', { position: [c[0], (c[1] || 0) + 1, c[2]] });
    app.cameras?.shake?.(0.05, 0.2);
    return act(d, 'force', t.id);
  }

  // ---------------------------------------------------------------- chaves (mestre)
  /** Ponto no chão ao lado da porta (do lado da câmera). */
  function besideDoor(d) {
    const c = centerOf(d).slice();
    let nx = 0, nz = 1;
    if (d.a && d.b) { const dx = d.b[0] - d.a[0], dz = d.b[1] - d.a[1], L = Math.hypot(dx, dz) || 1; nx = -dz / L; nz = dx / L; }
    else { const r = d.rotation?.[1] || 0; nx = Math.sin(r); nz = Math.cos(r); }
    const cam = app.engine.camera.position;
    if (nx * (cam.x - c[0]) + nz * (cam.z - c[2]) < 0) { nx = -nx; nz = -nz; }
    const x = c[0] + nx * 0.9, z = c[2] + nz * 0.9;
    const y = app.scenes.surfaceHeightAt?.(x, z, (c[1] || 0) + 0.5) ?? (c[1] || 0);
    return [x, Number.isFinite(y) ? y : (c[1] || 0), z];
  }
  function createKey(doorIds, opts = {}) {
    const d0 = st.entity(doorIds[0]);
    const msg = { sceneId: st.viewSceneId, doorIds, name: opts.name || '', icon: opts.icon || '🗝️', hidden: !!opts.hidden };
    if (opts.tokenId) msg.tokenId = opts.tokenId; else msg.position = opts.position || (d0 ? besideDoor(d0) : null);
    return app.socket.request('door.key.create', msg);
  }
  async function createKeyDialog(d) {
    const sel = (app.interaction?.selectedEntities?.() || []).filter(isDoor).map(x => x.id);
    const ids = sel.includes(d.id) && sel.length > 1 ? sel : [d.id];
    const name = h('input', { type: 'text', placeholder: ids.length > 1 ? `Chave (${ids.length} portas)` : `Chave — ${d.name || 'porta'}`, style: 'width:100%' });
    const icon = h('select', [['🗝️', '🗝️ Chave antiga'], ['🔑', '🔑 Chave'], ['💳', '💳 Cartão de acesso']].map(([v, l]) => h('option', { value: v }, l)));
    const toks = ents().filter(x => x.kind === 'token').sort((a, b) => dist(a, centerOf(d)) - dist(b, centerOf(d))).slice(0, 60);
    const where = h('select', [h('option', { value: '' }, '📍 No chão, ao lado da porta'), ...toks.map(t => h('option', { value: t.id }, `🎒 Inventário de ${t.name || 'token'}`))]);
    const hid = h('input', { type: 'checkbox' });
    const ok = await modal({
      title: '🗝️ Criar chave', width: 420,
      content: h('div',
        h('p.hint', ids.length > 1 ? `A chave abre as ${ids.length} portas selecionadas.` : 'Dica: selecione várias portas (Shift+clique) antes para uma chave que abre todas.'),
        h('label.form-row', h('span.form-label', 'Nome'), name),
        h('label.form-row', h('span.form-label', 'Ícone'), icon),
        h('label.form-row', h('span.form-label', 'Onde'), where),
        h('label.form-row', h('span.form-label', 'Oculta até alguém achar (só no chão)'), hid),
        h('p.hint', 'Só o mestre cria chaves. Quem tiver a chave num token perto da porta abre, tranca e destranca; ela pode ser passada de mão em mão pelo inventário.')),
      buttons: [{ label: 'Cancelar', value: false }, { label: 'Criar chave', value: true, primary: true }],
    });
    if (!ok) return null;
    try {
      const r = await createKey(ids, { name: name.value.trim(), icon: icon.value, tokenId: where.value || null, hidden: hid.checked });
      app.toast(r.where === 'token' ? `🗝️ ${r.name} entregue.` : `🗝️ ${r.name} colocada no chão${hid.checked ? ' (oculta)' : ''}.`, 'ok');
      return r;
    } catch (err) { toastErr(err); return null; }
  }
  async function keysOf(doorId) { return (await app.socket.request('door.keys', { sceneId: st.viewSceneId, doorId })).keys || []; }
  async function keysWindow(d) {
    const wid = 'doorkeys-' + d.id;
    const body = h('div.chest-win');
    const render = async () => {
      let list = [];
      try { list = await keysOf(d.id); } catch (err) { toastErr(err); }
      clear(body);
      body.append(h('p.hint', list.length ? `${list.length} chave(s) abrem esta porta:` : 'Nenhuma chave desta porta na cena.'));
      for (const k of list) {
        const holder = k.kind === 'actor' ? k.holder : k.dropped ? `no chão${k.hidden ? ' (oculta)' : ''}` : `com ${k.holder}`;
        body.append(h('div.form-row',
          h('span', `${k.name} — ${holder}${k.doors > 1 ? ` · abre ${k.doors} portas` : ''}`),
          k.kind !== 'actor' ? h('button.mini', { title: 'Mostrar onde está', onclick: () => { const e = st.entity(k.holderId); if (e?.position) app.cameras.focusOn?.(e.position); } }, '👁') : null,
          k.kind !== 'actor' ? h('button.mini.danger', { title: 'Apagar esta chave', onclick: () => app.socket.request('inv.remove', { sceneId: st.viewSceneId, entityId: k.holderId, itemId: k.itemId }).then(() => { if (st.entity(k.holderId)?.inventory?.dropped) st.deleteEntities([k.holderId]).catch(() => { }); render(); }).catch(toastErr) }, '🗑') : null));
      }
      body.append(h('div.panel-toolbar', h('button.mini', { onclick: () => createKeyDialog(st.entity(d.id) || d).then(r => r && render()) }, '🗝️ Criar chave…'), h('button.mini', { onclick: render }, '🔄 Atualizar')));
    };
    if (!isWindowOpen(wid)) openWindow(wid, { title: `🗝️ Chaves — ${d.name || 'porta'}`, content: body, width: 380 });
    render();
  }
  async function hpDialog(d) {
    const max = maxOf(d);
    const v = await prompt(`PV da porta (máximo = ${max}). Ex.: "40" ou "40/25" (máx/atual)`, `${max}/${hpOf(d)}`);
    if (!v) return;
    const [a, b] = String(v).split('/').map(s => Number(s.trim()));
    if (!(a > 0)) return app.toast('Número inválido.', 'error');
    const hp = Number.isFinite(b) ? Math.max(0, Math.min(a, b)) : a;
    set(d, { maxHp: Math.round(a), hp: Math.round(hp), ...(d.kind === 'door' ? {} : { hpSet: true }) });
  }
  /** Muda um campo da porta (porta de parede: no topo; porta-objeto: em interact). */
  function set(d, fields) {
    const ch = {};
    for (const [k, v] of Object.entries(fields)) ch[d.kind === 'door' ? k : 'interact.' + k] = v;
    return st.updateEntity(d.id, ch).catch(toastErr);
  }

  /** Linhas para a janela "Configurar porta" (build/doorsClient.js). */
  function configSection(e, setFn) {
    const row = (label, el, hint) => h('label.form-row', { title: hint || '' }, h('span.form-label', label), el);
    const locked = lockedOf(e);
    const max = maxOf(e);
    const hpx = e.kind === 'door' ? {} : { hpSet: true };
    const out = [h('h4', { style: 'margin:10px 0 4px' }, '🔑 Tranca, chave e arrombamento')];
    out.push(row('Trancada', h('input', { type: 'checkbox', checked: locked, onchange: ev => act(e, ev.target.checked ? 'lock' : 'unlock') })));
    out.push(row('Porta do mestre', h('input', { type: 'checkbox', checked: !!F(e, 'gmOnly'), onchange: ev => set(e, { gmOnly: ev.target.checked || null }) }), 'Jogadores não abrem, fecham, trancam, usam chave nem forçam a fechadura. Vínculos de botão/alavanca continuam.'));
    out.push(row('Pode ser arrombada/destruída', h('input', { type: 'checkbox', checked: !F(e, 'indestructible'), onchange: ev => set(e, { indestructible: ev.target.checked ? null : true }) })));
    out.push(row('PV máximos', h('input', { type: 'number', min: 1, max: 9999, step: 1, value: max, onchange: ev => { const v = Math.max(1, Math.round(+ev.target.value || 1)); set(e, { maxHp: v, hp: Math.min(v, hpOf(e)), ...hpx }); } })));
    out.push(row('PV atuais', h('input', { type: 'number', min: 0, max: 9999, step: 1, value: hpOf(e), onchange: ev => set(e, { hp: Math.max(0, Math.round(+ev.target.value || 0)), maxHp: max, ...hpx }) })));
    out.push(row('Fechadura aceita gazua', h('input', { type: 'checkbox', checked: !F(e, 'noPick'), onchange: ev => set(e, { noPick: ev.target.checked ? null : true }) }), '"Forçar a fechadura" (teste do pacote de regras). Desmarcado: só com a chave ou arrombando.'));
    out.push(h('div.panel-toolbar', h('button.mini', { onclick: () => createKeyDialog(e) }, '🗝️ Criar chave…'), h('button.mini', { onclick: () => keysWindow(e) }, '🔎 Onde estão as chaves'), brokenOf(e) ? h('button.mini', { onclick: () => act(e, 'repair') }, '🔧 Consertar') : null));
    void setFn;
    return out;
  }

  // ---------------------------------------------------------------- menu do botão direito
  app.contextMenuProviders.push(({ entity: e }) => {
    if (!isDoor(e) || !st.state || st.isSpectator) return null;
    const items = [];
    const locked = lockedOf(e), broken = brokenOf(e);
    if (st.isGM) {
      items.push({ header: `🔑 Tranca e chaves${F(e, 'gmOnly') ? ' · 👑 do mestre' : ''}` });
      const sel = (app.interaction?.selectedEntities?.() || []).filter(isDoor);
      items.push({ icon: '🗝️', label: sel.length > 1 && sel.some(x => x.id === e.id) ? `Criar chave para as ${sel.length} portas selecionadas…` : 'Criar chave para esta porta…', action: () => createKeyDialog(e) });
      items.push({ icon: '🔎', label: 'Onde estão as chaves desta porta…', action: () => keysWindow(e) });
      items.push(F(e, 'gmOnly') ? { icon: '👥', label: 'Deixar os jogadores usarem (não é mais porta do mestre)', action: () => set(e, { gmOnly: null }) } : { icon: '👑', label: 'Porta do mestre (jogadores não controlam)', action: () => set(e, { gmOnly: true }) });
      items.push(F(e, 'indestructible') ? { icon: '💥', label: 'Tornar destrutível (pode ser arrombada)', action: () => set(e, { indestructible: null }) } : { icon: '🛡️', label: 'Tornar indestrutível (não arromba)', action: () => set(e, { indestructible: true }) });
      items.push({ icon: '❤️', label: `PV da porta: ${hpOf(e)}/${maxOf(e)}…`, action: () => hpDialog(e) });
      if (isPropDoor(e)) {
        if (broken) items.push({ icon: '🔧', label: 'Consertar a porta', action: () => act(e, 'repair') });
        else items.push({ icon: '🦶', label: 'Arrombar (chute)', action: () => force(e) });
      }
      return items;
    }
    const near = nearMine(e)[0];
    if (!near) return locked ? [{ icon: '🔒', label: 'Trancada (chegue perto)', disabled: true, action: () => { } }] : null;
    if (F(e, 'gmOnly')) items.push({ icon: '👑', label: 'Porta do mestre — só o mestre abre e tranca', disabled: true, action: () => { } });
    else {
      const k = myKeyFor(e);
      if (k && !broken) items.push(locked ? { icon: '🔑', label: `Destrancar com ${k.key.name}`, action: () => act(e, 'key.unlock', k.t.id) } : { icon: '🔑', label: `Trancar com ${k.key.name}`, action: () => act(e, 'key.lock', k.t.id) });
      else if (locked) items.push({ icon: '🔒', label: 'Trancada — você não tem a chave', disabled: true, action: () => { } });
    }
    if (isPropDoor(e) && !broken && e.interact?.state !== 'open') items.push({ icon: '🦶', label: 'Arrombar (chute)', action: () => force(e) });
    return items;
  });

  // E (3ª pessoa): rótulo da porta trancada quando tenho a chave / porta do mestre
  app.interactLabelProviders?.unshift(e => {
    if (!isDoor(e) || st.isGM || brokenOf(e)) return null;
    if (F(e, 'gmOnly')) return '👑 Porta do mestre';
    if (lockedOf(e) && (e.kind === 'door' ? e.state !== 'open' : e.interact?.state !== 'open') && myKeyFor(e)) return '🔑 Destrancar com a chave e abrir';
    return null;
  });

  // pegar a chave do chão com E / duplo clique (vai direto para a mochila)
  app.defaultActions.unshift(e => {
    if (e?.kind !== 'prop' || e.primitive !== 'key:drop' || !e.inventory?.dropped) return null;
    return () => pickUp(e);
  });
  app.interactLabelProviders?.unshift(e => (e?.kind === 'prop' && e.primitive === 'key:drop' && e.inventory?.dropped ? `Pegar ${e.inventory.items?.[0]?.name || 'a chave'}` : null));
  async function pickUp(e) {
    const inv = app.inventory;
    const me = inv?.actingToken?.(e.id) || nearMine({ kind: 'prop', position: e.position }, 2.4)[0];
    if (!me || !inv?.move) return inv?.open ? inv.open(e.id) : app.toast('Chegue mais perto.', 'info');
    for (const it of [...(st.entity(e.id)?.inventory?.items || [])]) {
      try { await inv.move(e.id, me.id, it.id, it.qty, { as: me.id }); } catch (err) { toastErr(err); return; }
    }
    app.audio?.playOneShot('pickup', { volume: 0.5 });
    app.toast(`🗝️ ${me.name || 'Você'} pegou a chave.`, 'ok', 2000);
  }

  // ---------------------------------------------------------------- V8 (2.4c): arrastar chave / tábuas sobre a porta, a janela ou o baú
  const isOpening = e => (e?.kind === 'door' || e?.kind === 'window') && Array.isArray(e.a) && Array.isArray(e.b);
  const lockedBox = e => e?.kind === 'prop' && !isPropDoor(e) && (!!e.inventory?.locked || (!!e.interact?.locked && ['chest', 'storage'].includes(e.interact?.type)));
  const isPlankItem = it => !!it && !!(it.data?.plank || /t[aá]buas? de madeira/i.test(it.name || ''));
  const barOf = (e, s) => (e?.barricade && e.barricade[s]) || { planks: 0, hp: 0 };
  const barricadedC = e => isOpening(e) && (barOf(e, 'front').planks > 0 || barOf(e, 'back').planks > 0);
  /** Lado (front/back) em que um ponto está em relação à linha a→b (igual ao servidor). */
  function sideOf(e, p) {
    const dx = e.b[0] - e.a[0], dz = e.b[1] - e.a[1], L = Math.hypot(dx, dz) || 1;
    return ((p[0] - e.a[0]) * (-dz / L) + (p[2] - e.a[1]) * (dx / L)) >= 0 ? 'front' : 'back';
  }
  /** Porta/janela de parede mais perto de um ponto do chão (até r m): o clique pode cair na parede, não na folha. */
  function openingNear(pt, r = 0.8) {
    if (!pt) return null;
    let best = null, bd = r;
    for (const e of ents()) {
      if (!isOpening(e) || e.state === 'destroyed') continue;
      const ax = e.a[0], az = e.a[1], bx = e.b[0], bz = e.b[1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
      const k = Math.max(0, Math.min(1, ((pt[0] - ax) * dx + (pt[2] - az) * dz) / L2));
      const dd = Math.hypot(pt[0] - (ax + dx * k), pt[2] - (az + dz * k));
      if (dd < bd) { bd = dd; best = e; }
    }
    return best;
  }
  const pos3 = e => { const c = centerOf(e); return [c[0], (c[1] || 0) + 1.1, c[2]]; };
  const busy = new Set();
  /** Animação de martelar: o personagem vira para a abertura e dá marteladas (3 × 0,5 s = ~1,5 s). */
  async function hammer(tok, e, n = 3, ms = 500) {
    const c = centerOf(e), pt = pos3(e);
    st.updateEntity(tok.id, { facing: +Math.atan2(c[2] - tok.position[2], c[0] - tok.position[0]).toFixed(3) }).catch(() => { });
    for (let i = 0; i < n; i++) {
      app.arms?.animate?.(tok.id, 'attack-thrust', { targetPoint: pt });
      app.audio?.playOneShot('wood-hit', { position: pt, volume: 0.85 });
      app.cameras?.shake?.(0.02, 0.12);
      await new Promise(r => setTimeout(r, ms));
    }
  }
  /** Arrastar tábuas: anima ~1,5 s e pede ao servidor (que confere alcance, estado, lado e consome 1 tábua). */
  async function barricade(e, tok, itemId) {
    const key = e.id + '|' + tok.id;
    if (busy.has(key)) return;
    busy.add(key);
    try {
      await hammer(tok, e);
      await app.socket.request('door.useItem', { sceneId: st.viewSceneId, doorId: e.id, tokenId: tok.id, itemId });
      app.toast('🔨 Tábuas pregadas.', 'ok', 1800);
    } catch (err) { toastErr(err); } finally { busy.delete(key); }
  }
  /** Tirar as tábuas do meu lado (3 s). */
  async function unbarricade(e, tok, side = null) {
    const key = 'rm|' + e.id;
    if (busy.has(key)) return;
    busy.add(key);
    try {
      app.toast('🔨 Arrancando as tábuas…', 'info', 2500);
      await hammer(tok, e, 6, 500);
      await app.socket.request('door.barricade.remove', { sceneId: st.viewSceneId, doorId: e.id, tokenId: tok.id, side });
      app.audio?.playOneShot('wood-break', { position: pos3(e), volume: 0.7 });
    } catch (err) { toastErr(err); } finally { busy.delete(key); }
  }
  (app.inventoryDropTargets ||= []).push((item, ent, ctx) => {
    const key = item.kind === 'key' || item.vttKind === 'key';
    const plank = isPlankItem(item);
    if (!key && !plank) return false;
    let target = ent && (key ? (isDoor(ent) || lockedBox(ent)) : isOpening(ent)) ? ent : null;
    if (!target && key) { const o = openingNear(ctx.point); target = o?.kind === 'door' ? o : null; }
    if (!target && plank) target = openingNear(ctx.point);
    if (!target) return false;
    const tok = ctx.token;
    if (!tok) { app.toast('Escolha um personagem para usar o item.', 'info'); return true; }
    if (app.scenes.isDead?.(tok) && !st.isGM) { app.toast('☠️ Morto não faz nada.', 'info'); return true; }
    const c = centerOf(target);
    if (!st.isGM && dist(tok, c) > REACH + 0.4) { app.toast('Chegue mais perto (até 3 m) para usar o item.', 'info'); return true; }
    const itemId = ctx.held ? 'held' : ctx.itemId;
    if (plank) { barricade(target, tok, itemId); return true; }
    app.socket.request('door.useItem', { sceneId: st.viewSceneId, doorId: target.id, tokenId: tok.id, itemId })
      .then(() => { app.audio?.playOneShot('unlock', { position: pos3(target), volume: 0.9 }); app.toast(`🔑 Destrancou com ${item.name || 'a chave'} — a chave foi usada.`, 'ok', 2600); })
      .catch(toastErr);
    return true;
  });
  // menu: remover / usar tábuas, nas portas e nas janelas
  app.contextMenuProviders.push(({ entity: e }) => {
    if (!isOpening(e) || !st.state || st.isSpectator) return null;
    const items = [];
    if (st.isGM) {
      if (barricadedC(e)) {
        const tok = nearMine(e, 40)[0];
        for (const [s, lbl] of [['front', 'frente'], ['back', 'trás']]) if (barOf(e, s).planks && tok) items.push({ icon: '🔨', label: `Tirar as tábuas (${lbl}, ${barOf(e, s).planks})`, action: () => unbarricade(e, tok, s) });
      }
      return items.length ? items : null;
    }
    const near = nearMine(e)[0];
    if (!near) return null;
    const mine = sideOf(e, near.position);
    if (barOf(e, mine).planks > 0) items.push({ icon: '🔨', label: `Tirar as tábuas deste lado (${barOf(e, mine).planks}) — 3 s`, action: () => unbarricade(e, near) });
    else if (barricadedC(e)) items.push({ icon: '🔨', label: 'Há tábuas do outro lado — vá até lá para tirá-las', disabled: true, action: () => { } });
    const plank = itemsOf(near).find(isPlankItem);
    if (plank && !(e.kind === 'door' ? ['open', 'destroyed'].includes(e.state) : (e.open || e.state === 'destroyed')) && barOf(e, mine).planks < 3) items.push({ icon: '🪵', label: `Barricar com tábuas (${barOf(e, mine).planks}/3)`, action: () => barricade(e, near, plank.id) });
    return items.length ? items : null;
  });
  app.interactLabelProviders?.unshift(e => (barricadedC(e) && !st.isGM ? '🔨 Barricada — tire as tábuas do seu lado' : null));

  // ---------------------------------------------------------------- respostas do servidor (sons e avisos)
  st.on('interact', m => {
    const d = st.entity(m.entityId, m.sceneId);
    if (isOpening(d) && ['barricaded', 'barricade-hit', 'barricade-broken'].includes(m.result)) {
      app.audio?.playOneShot(m.result === 'barricade-broken' ? 'wood-break' : 'wood-hit', { position: pos3(d), volume: 0.8 });
      if (m.by === st.user.id && m.result === 'barricaded') app.toast('🔨 Barricada — tire as tábuas do seu lado para abrir.', 'info', 2600);
      return;
    }
    if (!isDoor(d)) return;
    const c = centerOf(d), pos = [c[0], (c[1] || 0) + 1.1, c[2]];
    const mine = m.by === st.user.id;
    // porta-objeto não tem som de tranca próprio (a de parede toca no doorView)
    if (isPropDoor(d) && ['key-lock', 'lock'].includes(m.result)) app.audio?.playOneShot('lock', { position: pos });
    if (isPropDoor(d) && ['key-unlock', 'unlock', 'key-open'].includes(m.result)) app.audio?.playOneShot('unlock', { position: pos });
    if (d.kind === 'door' && m.result === 'key-open') app.audio?.playOneShot('unlock', { position: pos, volume: 0.8 });
    if (m.result === 'kicked' || m.result === 'forced' || m.result === 'indestructible') app.audio?.playOneShot(m.result === 'forced' ? 'wood-break' : 'wood-hit', { position: pos });
    if (!mine) return;
    const T = { 'key-open': '🔑 Destrancou com a chave e abriu.', 'key-lock': '🔒 Porta trancada com a chave.', 'key-unlock': '🔓 Porta destrancada.', gmonly: '👑 Só o mestre controla esta porta.', forced: '💥 A porta cedeu!' };
    if (T[m.result]) app.toast(T[m.result], m.result === 'gmonly' ? 'info' : 'ok', 2200);
  });

  app.doorLocks = { createKey, createKeyDialog, keysOf, keysWindow, myKeyFor, force, configSection, isDoor, lockedOf, barricade, unbarricade };
}
