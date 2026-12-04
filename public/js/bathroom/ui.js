// V5 (pacote Q1) — interface do banheiro e da higiene (cliente): atalhos (T urinar, M evacuar), menus do botão direito
// (token, chão = "urinar aqui", vaso, chuveiro), painel do vaso (descarga, jogar item, desentupir, mestre: entupimento,
// registro, consertar, secar), janela do mestre por token (sliders das barras, sexo da animação, máscara, nariz, ações
// na hora), notificação de urgência SÓ para o dono (segurar / fazer aqui), prompt de tapar o nariz (canto, não atrapalha
// os outros prompts), linha na HUD do pacote N, Ajustes → 🚽 Banheiro e higiene, inventário (tamanho do item, máscara),
// sons em 3D e animação (boneco/PNG pelos quadros novos; token comum pela camada de pose).
import * as THREE from 'three';
import { h, clear, openWindow, closeWindow, isWindowOpen, contextMenu } from '../ui/dom.js';
import { registerTokenAddon } from '../engine/entities/tokenView.js';
import { condAnimName } from '../characters/conditionAnims.js';
import { showBubble } from '../actions/poses.js';
import { sit } from '../actions/furniture.js';
import { myFocus } from '../needs/client.js';
import { needsCfg, needOn, needValue } from '../needs/registry.js';
import {
  bathCfg, BATH_DEFAULT, isToilet, isWasher, isTub, toiletFront, bowlPoint, sexOf, itemSize, sizeText, maskPower, dollMask, isPlunger,
  stinkAt, insideWasher, KIND_SIZES, KIND_LABELS, propPoint,
} from './model.js';
import { SFX, playBath, loopUrl, sfxPreviews } from './sounds.js';

const pct = v => Math.round(Math.max(0, Math.min(100, Number(v) || 0)));
const REACH = 2.3;

export function installBathUI(app, R) {
  const st = app.store;
  const cfg = () => bathCfg(st.state?.settings);
  const ncfg = () => needsCfg(st.state?.settings);
  const toastErr = err => app.toast(err?.message || String(err), 'error');
  const req = (t, payload) => app.socket.request(t, { sceneId: st.viewSceneId, ...payload });
  const serverNow = () => app.socket?.serverNow?.() ?? Date.now();
  const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const r3 = n => Math.round(n * 1000) / 1000;
  const alive = e => !!e && !app.scenes.isDead?.(e);
  injectStyle();

  // ================================================================ token que age
  const focusTok = () => myFocus(app);
  /** Meu token mais perto de um ponto (o mestre: o selecionado). */
  function actingNear(pos, max = Infinity) {
    const sel = app.interaction.selectedEntities().filter(e => e.kind === 'token' && app.interaction.canControl(e) && alive(e));
    const list = sel.length ? sel : st.isGM ? [] : (st.myTokens?.() || []).filter(alive);
    let best = null, bd = max;
    for (const t of list) { const d = flat(t.position, pos); if (d <= bd) { bd = d; best = t; } }
    return best || (sel.length === 1 ? sel[0] : null);
  }
  const canAct = e => e?.kind === 'token' && app.interaction.canControl(e) && alive(e) && !e.vehicleId && !e.mountId;

  /** Anda até um ponto (o servidor confere a distância depois). */
  async function walkTo(tok, pos, face = null) {
    const d = flat(tok.position, pos);
    if (d < 0.25) { if (face != null) await st.updateEntity(tok.id, { facing: r3(face) }).catch(() => { }); return; }
    const f = face ?? Math.atan2(pos[2] - tok.position[2], pos[0] - tok.position[0]);
    await st.moveToken(tok.id, pos.map(r3), r3(f));
    await sleep(Math.min(4500, 350 + d * 380));
  }

  // ================================================================ urinar / evacuar
  async function relieve(kind, { toiletId = null, at = null, tokenId = null } = {}) {
    const tok = tokenId ? st.entity(tokenId) : focusTok();
    if (!canAct(tok)) return app.toast('Selecione o seu personagem.', 'info');
    try {
      if (toiletId) {
        const t = st.entity(toiletId);
        const sex = sexOf(tok, st.actor(tok.actorId));
        const seated = tok.pose === 'sit' && tok.furniture?.id === toiletId;
        if (kind !== 'pee' || sex === 'f') { if (!seated) { await sit(app, tok.id, toiletId); await sleep(250); } }
        else if (!seated) {
          const fp = toiletFront(t, 0.5);
          await walkTo(st.entity(tok.id), [fp[0], tok.position[1], fp[2]], Math.atan2(t.position[2] - fp[2], t.position[0] - fp[0]));
        }
        return await req('bath.relieve', { tokenId: tok.id, kind, toiletId });
      }
      if (at) {
        const d = flat(tok.position, at);
        const ang = Math.atan2(at[2] - tok.position[2], at[0] - tok.position[0]);
        // em pé (masculino, xixi): para a meio metro e o jato alcança; agachado (feminino / nº 2): vai até o lugar
        const squat = kind !== 'pee' || sexOf(tok, st.actor(tok.actorId)) === 'f';
        if (squat ? d > 0.3 : d > 1.3) await walkTo(tok, squat ? [at[0], tok.position[1], at[2]] : [at[0] - Math.cos(ang) * 0.55, tok.position[1], at[2] - Math.sin(ang) * 0.55], ang);
        return await req('bath.relieve', { tokenId: tok.id, kind, at });
      }
      return await req('bath.relieve', { tokenId: tok.id, kind });
    } catch (err) { toastErr(err); return null; }
  }
  const stopAct = id => req('bath.stop', { tokenId: id }).catch(toastErr);
  const nose = (id, on) => req('bath.nose', { tokenId: id, on }).catch(toastErr);

  // ================================================================ atalhos
  // F8/F9: as letras já têm dono (T marca alvo sobre o token, M/X/P/V são ferramentas, F/Q são do modo ação)
  app.keys.register('bath.pee', { label: 'Urinar aqui (bexiga ≥ 1%)', keys: ['F8'], group: 'Banheiro' });
  app.keys.register('bath.poo', { label: 'Evacuar aqui (intestino ≥ 1%)', keys: ['F9'], group: 'Banheiro' });
  app.keys.register('bath.both', { label: 'Urinar e evacuar ao mesmo tempo', keys: [], group: 'Banheiro' });
  app.keys.register('bath.nose', { label: 'Tapar / soltar o nariz', keys: [], group: 'Banheiro' });
  const keyAct = kind => () => {
    const tok = focusTok();
    if (!canAct(tok) || !cfg().on) return false;
    if (tok.bath?.act) { stopAct(tok.id); return true; }
    const seatT = tok.pose === 'sit' && tok.furniture?.id && isToilet(st.entity(tok.furniture.id)) ? tok.furniture.id : null;
    relieve(kind, { tokenId: tok.id, toiletId: seatT });
    return true;
  };
  app.keys.on('bath.pee', keyAct('pee'));
  app.keys.on('bath.poo', keyAct('poo'));
  app.keys.on('bath.both', keyAct('both'));
  app.keys.on('bath.nose', () => { const tok = focusTok(); if (!canAct(tok)) return false; nose(tok.id, !tok.bath?.nose); return true; });

  // ================================================================ menus do botão direito
  let lastXY = [200, 200];
  window.addEventListener('contextmenu', ev => { lastXY = [ev.clientX, ev.clientY]; }, true);
  const sub = (icon, label, items) => ({ icon, label: label + ' ▸', action: () => setTimeout(() => contextMenu(lastXY[0], lastXY[1], items), 0) });
  const relieveItems = (tok, opts, where) => {
    const items = [];
    const nc = ncfg();
    const b = needOn(nc, 'bladder') ? needValue(tok, 'bladder') : 0, w = needOn(nc, 'bowel') ? needValue(tok, 'bowel') : 0;
    if (b >= 1) items.push({ icon: '💦', label: `Urinar ${where} (${pct(b)}%)`, action: () => relieve('pee', opts) });
    if (w >= 1) items.push({ icon: '💩', label: `Evacuar ${where} (${pct(w)}%)`, action: () => relieve('poo', opts) });
    if (b >= 1 && w >= 1) items.push({ icon: '🚽', label: `Os dois ${where}`, action: () => relieve('both', opts) });
    return items;
  };
  app.contextMenuProviders.push(({ entity: e, point }) => {
    const c = cfg();
    if (!c.on || !st.state) return null;
    const out = [];
    // chão: urinar/evacuar onde o jogador aponta
    if (!e && point) {
      const p = point.toArray();
      const tok = actingNear(p, 12);
      if (canAct(tok) && !tok.bath?.act) out.push(...relieveItems(tok, { at: p, tokenId: tok.id }, 'aqui'));
      if (st.isGM) {
        const L = R.layer;
        if (L?.list?.some(f => Math.hypot(f.x - p[0], f.z - p[2]) < 2.5)) out.push({ icon: '🧽', label: 'Limpar a sujeira aqui (raio 2,5 m)', action: () => req('bath.clean', { at: p, r: 2.5 }).catch(toastErr) });
      }
      return out;
    }
    if (!e) return null;
    if (e.kind === 'token') {
      const items = [];
      if (canAct(e)) {
        if (e.bath?.act) items.push({ icon: '🛑', label: 'Parar', action: () => stopAct(e.id) });
        else items.push(...relieveItems(e, { tokenId: e.id }, 'aqui'));
        items.push({ icon: '🤏', label: e.bath?.nose ? 'Soltar o nariz' : 'Tapar o nariz', action: () => nose(e.id, !e.bath?.nose) });
        const masks = maskItems(e.id);
        if (e.bath?.mask) items.push({ icon: '😷', label: `Tirar ${e.bath.mask.name || 'a máscara'}`, action: () => req('bath.mask', { tokenId: e.id, itemId: null }).catch(toastErr) });
        else for (const m of masks.slice(0, 3)) items.push({ icon: '😷', label: `Pôr ${m.name}`, action: () => req('bath.mask', { tokenId: e.id, itemId: m.id }).catch(toastErr) });
      }
      if (st.isGM) {
        const sel = app.interaction.selectedEntities().filter(x => x.kind === 'token').map(x => x.id);
        const ids = sel.includes(e.id) ? sel : [e.id];
        out.push({ icon: '🚽', label: `Banheiro e higiene…${ids.length > 1 ? ` · ${ids.length} tokens` : ''}`, action: () => tokenDialog(ids) });
      }
      if (items.length) out.push(sub('🚽', 'Banheiro', [{ header: `🚽 ${e.name || 'Token'}` }, ...items]));
      return out;
    }
    if (e.kind !== 'prop') return null;
    if (isToilet(e)) {
      const tok = actingNear(e.position, 8);
      out.push({ icon: '🚽', label: 'Vaso sanitário…', action: () => toiletPanel(e.id) });
      if (canAct(tok) && !e.wreck && !tok.bath?.act) out.push(...relieveItems(tok, { toiletId: e.id, tokenId: tok.id }, 'no vaso'));
      if (!e.wreck) out.push({ icon: '🌊', label: 'Dar descarga', action: () => flush(e.id) });
      if (!e.wreck && (st.isGM || (tok && hasPlunger(tok.id)))) out.push({ icon: '🪠', label: `Desentupir${e.bath?.clog >= 1 ? ' (ENTUPIDO)' : ''}`, action: () => plunge(e.id) });
      if (st.isGM && e.wreck) out.push({ icon: e.bath?.shut ? '🚰' : '🔧', label: e.bath?.shut ? 'Abrir o registro' : 'Fechar o registro (para o jato)', action: () => req('bath.toilet', { id: e.id, shut: !e.bath?.shut }).catch(toastErr) }); // V8 (2.4d): o conserto agora é a ação única "🔧 Consertar (mestre)" (mods/leaks.js → leak.fix)
      return out;
    }
    if (isWasher(e)) {
      const tub = isTub(e);
      out.push({ icon: tub ? '🛁' : '🚿', label: e.bath?.on ? 'Fechar a água' : 'Abrir a água', action: () => showerToggle(e) });
      const tok = actingNear(e.position, 10);
      if (canAct(tok)) out.push({ icon: '🧼', label: tub ? 'Tomar banho na banheira' : 'Tomar banho', action: () => takeShower(e, tok) });
      return out;
    }
    return out.length ? out : null;
  });

  // ================================================================ vaso
  const hasPlunger = id => (app.inventory?.get?.(id)?.items || []).some(isPlunger) || isPlunger(st.entity(id)?.held?.item);
  const maskItems = id => (app.inventory?.get?.(id)?.items || []).filter(it => maskPower(it) > 0);
  async function approachProp(e, tok, d = 0.9) {
    if (!tok || flat(tok.position, e.position) <= 1.7) return;
    const ang = Math.atan2(e.position[2] - tok.position[2], e.position[0] - tok.position[0]);
    await walkTo(tok, [e.position[0] - Math.cos(ang) * d, tok.position[1], e.position[2] - Math.sin(ang) * d], ang);
  }
  async function flush(id) {
    const e = st.entity(id);
    const tok = actingNear(e.position, 10);
    try {
      if (tok && !st.isGM) await approachProp(e, tok);
      const r = await req('bath.flush', { id, tokenId: tok?.id });
      if (r?.clogged) app.toast('🌊 O vaso está entupido — a água está transbordando!', 'error', 4000);
    } catch (err) { toastErr(err); }
  }
  async function plunge(id) {
    const e = st.entity(id);
    const tok = actingNear(e.position, 10);
    if (!tok) return app.toast('Selecione o seu personagem.', 'info');
    try {
      await approachProp(e, tok, 0.75);
      const r = await req('bath.plunge', { id, tokenId: tok.id });
      app.toast(r.clog < 1 ? `🪠 ${r.clog > 0 ? `Entupimento: ${pct(r.clog * 100)}%` : 'Desentupido!'}` : `🪠 Ainda entupido (${pct(r.clog * 100)}%)`, 'info', 2200);
    } catch (err) { toastErr(err); }
  }
  async function toss(id, itemId) {
    const e = st.entity(id);
    const tok = actingNear(e.position, 10);
    if (!tok) return app.toast('Selecione o seu personagem.', 'info');
    try { await approachProp(e, tok); await req('bath.toss', { id, tokenId: tok.id, itemId }); } catch (err) { toastErr(err); }
  }

  function toiletPanel(id) {
    const wid = 'bath-toilet-' + id;
    const body = h('div.bath-dlg');
    const draw = () => {
      const e = st.entity(id);
      if (!e) { closeWindow(wid); return; }
      clear(body);
      const b = e.bath || {};
      const clog = Number(b.clog) || 0, pee = Number(b.bowl?.pee) || 0, poo = Number(b.bowl?.poo) || 0;
      const items = Array.isArray(b.items) ? b.items : [];
      const tok = actingNear(e.position, 10);
      const status = e.wreck ? (b.shut ? '🔧 Quebrado (registro fechado)' : '💥 Quebrado — jorrando água!') : clog >= 1 ? '🌊 ENTUPIDO' : poo > 0.01 ? '💩 Com cocô (dê descarga)' : pee > 0.01 ? '💦 Com xixi (dê descarga)' : '✨ Limpo';
      body.append(h('div.bath-status', status),
        h('div.bath-row', h('span', 'Entupimento'), h('div.bath-meter', h('i', { style: { width: pct(clog * 100) + '%', background: clog >= 1 ? '#e5484d' : clog > 0.6 ? '#e8a23a' : '#5aa9e6' } })), h('span.hint', pct(clog * 100) + '%')));
      if (st.isGM) {
        const out = h('span.hint', pct(clog * 100) + '%');
        body.append(h('label.bath-row', { title: 'Mestre: quanto o vaso está entupido (100% = entupido: a descarga transborda)' }, h('span', '🎚️ Definir'),
          h('input', { type: 'range', min: 0, max: 100, step: 1, value: pct(clog * 100), style: { flex: 1 }, oninput: ev => { out.textContent = ev.target.value + '%'; }, onchange: ev => req('bath.toilet', { id, clog: +ev.target.value / 100 }).catch(toastErr) }), out));
      }
      body.append(h('div.nd-sec', `Itens no vaso (${items.length})`));
      if (!items.length) body.append(h('div.hint', 'Nada além de água.'));
      items.forEach((it, i) => body.append(h('div.bath-item', h('span', `${it.i || '📦'} ${it.n}`), h('span.hint', `${sizeText(it.s)} (${Math.round((it.s || 0) * 100)}%)`),
        st.isGM ? h('button.mini', { title: 'Tirar este item (mestre)', onclick: () => req('bath.toilet', { id, removeItem: i }).catch(toastErr) }, '✕') : null)));
      const acts = h('div.nd-quick');
      if (!e.wreck) {
        if (canAct(tok)) {
          acts.append(h('button.mini', { onclick: () => sit(app, tok.id, id) }, '🪑 Sentar'));
          for (const it of relieveItems(tok, { toiletId: id, tokenId: tok.id }, 'no vaso')) acts.append(h('button.mini', { onclick: it.action }, `${it.icon} ${it.label.replace(' no vaso', '')}`));
        }
        acts.append(h('button.mini.primary', { onclick: () => flush(id) }, '🌊 Dar descarga'));
        if (canAct(tok)) acts.append(h('button.mini', { onclick: () => tossList(id, tok) }, '🗑️ Jogar item no vaso…'));
        if (st.isGM || (tok && hasPlunger(tok.id))) acts.append(h('button.mini', { onclick: () => plunge(id) }, '🪠 Desentupir'));
        if (items.length && canAct(tok)) acts.append(h('button.mini', { title: 'Enfia a mão no vaso e pega os itens de volta (dá nojo)', onclick: () => req('bath.retrieve', { id, tokenId: tok.id }).catch(toastErr) }, '🧤 Tirar os itens'));
      }
      body.append(acts);
      if (canAct(tok) && !st.isGM && !hasPlunger(tok.id)) body.append(h('div.hint', '🪠 Sem desentupidor na mochila.'));
      if (st.isGM) {
        const flood = R.layer?.floods?.[id];
        body.append(h('div.nd-sec', 'Mestre'), h('div.nd-quick',
          h('button.mini', { onclick: () => req('bath.toilet', { id, clear: true }).catch(toastErr) }, '🧽 Limpar o vaso'),
          e.wreck ? h('button.mini', { onclick: () => req('bath.toilet', { id, shut: !b.shut }).catch(toastErr) }, b.shut ? '🚰 Abrir o registro' : '🔧 Fechar o registro') : null,
          e.wreck ? h('button.mini', { onclick: () => app.socket.request('leak.fix', { sceneId: st.viewSceneId, id }).catch(toastErr) }, '🛠️ Consertar') : null, // V8 (2.4d): rota única
          flood ? h('button.mini', { onclick: () => req('bath.toilet', { id, dry: true }).catch(toastErr) }, `💧 Secar a inundação (${Math.round(flood.a)} m²)`) : null),
        h('div.hint', 'Itens grandes entopem (o tamanho de cada item fica no ✏️ Editar do item e por tipo em Ajustes → 🚽 Banheiro). Entupido + descarga = a água transborda e se espalha pelo cômodo (porta fechada segura). Vaso destruído jorra água até fechar o registro.'));
      }
    };
    draw();
    openWindow(wid, { title: `🚽 ${st.entity(id)?.name || 'Vaso sanitário'}`, content: body, width: 400 });
    const off = st.on('entity.updated', (sid, e) => { if (!isWindowOpen(wid)) { off?.(); return; } if (e?.id === id || e?.kind === 'filth') draw(); });
  }
  function tossList(id, tok) {
    const wid = 'bath-toss-' + id;
    const items = app.inventory?.get?.(tok.id)?.items || [];
    const c = cfg();
    const body = h('div.bath-dlg', h('div.hint', `${tok.name}: escolha o que jogar no vaso (tamanho → pode entupir).`));
    if (!items.length) body.append(h('div.hint', 'A mochila está vazia.'));
    for (const it of items) {
      const s = itemSize(it, c);
      body.append(h('div.bath-item', h('span', `${it.icon || '📦'} ${it.name}${it.qty > 1 ? ' ×' + it.qty : ''}`), h('span.hint', `${sizeText(s)} (${Math.round(s * 100)}%)`),
        h('button.mini', { onclick: () => { closeWindow(wid); toss(id, it.id); } }, '🗑️ Jogar')));
    }
    openWindow(wid, { title: '🗑️ Jogar no vaso', content: body, width: 380 });
  }

  // ================================================================ chuveiro / banheira
  async function showerToggle(e, on = undefined) {
    const tok = actingNear(e.position, 10);
    try {
      if (tok && !st.isGM) await approachProp(e, tok, 1.1);
      await req('bath.shower', { id: e.id, tokenId: tok?.id, on });
    } catch (err) { toastErr(err); }
  }
  async function takeShower(e, tok) {
    try {
      const tub = isTub(e);
      const ry = e.rotation?.[1] || 0;
      const p = e.position;
      // V6 (18): na banheira o quadril fica perto da cabeceira (+x local) e o corpo olha para a torneira (−x local),
      // com as pernas ao longo da banheira
      if (tub) { const q = propPoint(e, 0.3, 0.08, 0); await walkTo(tok, q, Math.atan2(Math.sin(ry), -Math.cos(ry))); }
      else await walkTo(tok, [p[0], p[1] + 0.06, p[2]], ry + Math.PI / 2);
      if (!st.entity(e.id)?.bath?.on) await req('bath.shower', { id: e.id, tokenId: tok.id, on: true });
    } catch (err) { toastErr(err); }
  }

  // ================================================================ janela do mestre por token
  function tokenDialog(ids) {
    ids = [].concat(ids).filter(id => st.entity(id)?.kind === 'token');
    if (!ids.length || !st.isGM) return;
    const wid = 'bath-token-' + ids[0];
    const body = h('div.bath-dlg');
    const draw = () => {
      const e = st.entity(ids[0]);
      if (!e) { closeWindow(wid); return; }
      clear(body);
      const nc = ncfg();
      const b = e.bath || {};
      if (ids.length > 1) body.append(h('div.hint', `${ids.length} tokens selecionados (os valores mostrados são de ${e.name}).`));
      if (!cfg().on || !nc.on) body.append(h('div.hint', '⚠️ O banheiro (ou as necessidades) está desligado nesta mesa — Ajustes.'));
      for (const [id, label] of [['bladder', '💦 Bexiga'], ['bowel', '💩 Intestino'], ['disgust', '🤢 Nojo'], ['dirt', '🧼 Sujeira/suor']]) {
        const v = pct(needValue(e, id));
        const out = h('span.nd-out', v + '%');
        body.append(h('div.nd-row', h('span.nd-lbl', label + (needOn(nc, id) ? '' : ' (desligada)')),
          h('input', { type: 'range', min: 0, max: 100, step: 1, value: v, style: { flex: 1 }, oninput: ev => { out.textContent = ev.target.value + '%'; }, onchange: ev => req('needs.set', { tokenIds: ids, values: { [id]: +ev.target.value } }).catch(toastErr) }), out));
      }
      const autoSex = sexOf({ ...e, bath: { ...b, sex: null } }, st.actor(e.actorId));
      body.append(h('label.form-row', h('span', 'Sexo (animação)'), h('select', { onchange: ev => req('bath.token', { tokenIds: ids, sex: ev.target.value || null }).catch(toastErr) },
        h('option', { value: '', selected: !b.sex }, `Automático (${autoSex === 'f' ? 'feminino' : 'masculino'})`),
        h('option', { value: 'm', selected: b.sex === 'm' }, 'Masculino (urina em pé)'), h('option', { value: 'f', selected: b.sex === 'f' }, 'Feminino (urina agachada/sentada)'))));
      const chk = (label, on, fn, title) => h('label.check-row', { title }, h('input', { type: 'checkbox', checked: !!on, onchange: ev => fn(ev.target.checked) }), label);
      body.append(h('div.nd-quick',
        chk('🤏 Tapando o nariz', b.nose, v => req('bath.token', { tokenIds: ids, nose: v }).catch(toastErr)),
        chk('😷 Máscara (anula o fedor)', b.mask, v => req('bath.token', { tokenIds: ids, mask: v ? 1 : null }).catch(toastErr)),
        chk('🦨 Sujo (fez na roupa)', b.soiled, v => req('bath.token', { tokenIds: ids, soiled: v ? 'pee' : null }).catch(toastErr)),
        chk('😖 Segurando', b.hold, v => req('bath.token', { tokenIds: ids, hold: v ? 'pee' : null }).catch(toastErr))));
      const A = (label, act) => h('button.mini', { onclick: () => req('bath.token', { tokenIds: ids, act }).catch(toastErr) }, label);
      body.append(h('div.nd-sec', 'Na hora'), h('div.nd-quick', A('💦 Urinar', 'pee'), A('💩 Evacuar', 'poo'), A('🚽 Os dois', 'both'), A('😳 Acidente (xixi)', 'accident-pee'), A('😳 Acidente (nº 2)', 'accident-poo'), A('🤮 Vomitar', 'vomit'), A('🛑 Parar', 'stop'),
        h('button.mini', { onclick: () => req('bath.token', { tokenIds: ids, wash: true }).catch(toastErr) }, '🚿 Banho instantâneo'),
        h('button.mini', { onclick: () => req('bath.token', { tokenIds: ids, debuff: false }).catch(toastErr) }, '✨ Tirar a penalidade do vômito')),
      h('div.nd-sec', 'Simulação deste token'), h('div.nd-quick',
        h('button.mini', { onclick: () => req('needs.set', { tokenIds: ids, on: true }).catch(toastErr) }, '✅ Sempre ligado'),
        h('button.mini', { onclick: () => req('needs.set', { tokenIds: ids, on: false }).catch(toastErr) }, '⛔ Desligado'),
        h('button.mini', { onclick: () => req('needs.set', { tokenIds: ids, on: null }).catch(toastErr) }, '↺ Padrão da mesa')),
      h('div.hint', b.act ? `Agora: ${b.act.k} (${Math.round(Math.max(0, Math.min(1, (serverNow() - b.act.t0) / b.act.d)) * 100)}%)` : 'O nojo sobe perto de fedor (poças, fezes, vômito, gente imunda); com o máximo, vomita e perde 1 em todos os atributos por alguns minutos.'));
    };
    draw();
    openWindow(wid, { title: `🚽 Banheiro e higiene — ${st.entity(ids[0])?.name || 'token'}`, content: body, width: 470 });
    const off = st.on('entity.updated', (sid, e) => { if (!isWindowOpen(wid)) { off?.(); return; } if (ids.includes(e?.id)) draw(); });
  }

  // ================================================================ Ajustes → Banheiro e higiene
  app.settingsSections.push({
    title: '🚽 Banheiro e higiene',
    render(outer) {
      const box = h('div');
      outer.append(box);
      const draw = () => {
        clear(box);
        if (!st.isGM) { box.append(h('div.hint', 'Bexiga, intestino, nojo e sujeira dos personagens. Atalhos: T urinar, M evacuar (⌨️ Atalhos). O mestre configura a mesa.')); return; }
        const c = cfg();
        const save = changes => app.socket.request('bath.cfg', { changes }).then(draw).catch(toastErr);
        const chk = (k, label, title) => h('label.check-row', { title }, h('input', { type: 'checkbox', checked: !!c[k], onchange: ev => save({ [k]: ev.target.checked }) }), label);
        const num = (k, label, min, max, step, title) => h('label.form-row', { title }, h('span', label), h('input', { type: 'number', min, max, step, value: c[k], onchange: ev => save({ [k]: +ev.target.value }) }));
        const nc = ncfg();
        if (!nc.on || ['bladder', 'bowel', 'disgust', 'dirt'].some(id => !needOn(nc, id))) box.append(h('div.hint', '⚠️ As barras 💦 Bexiga, 💩 Intestino, 🤢 Nojo e 🧼 Sujeira ligam/desligam (e têm taxa) em Ajustes → 🍖 Necessidades.'));
        box.append(
          chk('on', 'Usar o sistema de banheiro e higiene nesta mesa'),
          chk('npcs', 'NPCs também (todo token gerado já vem com o sistema)'),
          h('div.nd-sec', '💦 Bexiga e 💩 intestino'),
          num('drinkMul', 'Bebidas enchem a bexiga ×', 0, 10, 0.1), num('foodMul', 'Comidas enchem o intestino ×', 0, 10, 0.1),
          num('fillS', 'Segundos reais para a bebida chegar à bexiga (~63%)', 5, 3600, 5), num('bowelS', 'Idem comida → intestino', 5, 7200, 5),
          chk('accidents', 'Acidentes a partir de 90% (notificação só para o dono: segurar ou fazer aqui)'),
          num('accChance', 'Chance de acidente por minuto real (%)', 0, 100, 1), num('holdRate', 'Segurando: sobe % por minuto real', 0, 60, 0.5), num('answerS', 'Segundos para responder (sem resposta = segura)', 5, 300, 1),
          num('dryPee', 'Poça de urina seca em (min reais, 0 = nunca)', 0, 1440, 1), num('dryVomit', 'Vômito seca em (min reais, 0 = nunca)', 0, 1440, 1),
          h('div.nd-sec', '🤢 Fedor e nojo'),
          chk('stink', 'Fedor (raio proporcional) e nojo'), num('stinkMul', 'Raio do fedor ×', 0.1, 5, 0.1), num('disgustMul', 'Velocidade do nojo ×', 0, 20, 0.1), num('disgustDecay', 'Nojo que some por segundo longe do fedor', 0, 50, 0.1),
          chk('conRes', 'Constituição / Vigor resistem ao nojo'), num('nose', 'Tapando o nariz: fração do nojo (0–1)', 0, 1, 0.05),
          chk('vomit', 'Nojo no máximo → vomita'), num('vomitPen', 'Penalidade em TODOS os atributos ao vomitar', 0, 10, 1), num('vomitMin', 'Minutos reais da penalidade', 0.1, 600, 0.5),
          h('div.nd-sec', '🧼 Sujeira e banho'),
          chk('dirtOn', 'Sujeira/suor acumula com atividade (correr, combate) e calor'), num('dirtMul', 'Atividade ×', 0, 20, 0.1), num('heatMul', 'Calor ×', 0, 10, 0.1), num('washRate', 'Chuveiro tira por segundo', 0.5, 100, 0.5),
          h('div.nd-sec', '🚽 Vaso e inundação'),
          chk('flood', 'Entupido + descarga = a água se espalha (respeitando paredes e portas)'), num('floodFlush', 'm² de água por descarga entupida', 0, 100, 1), num('floodRate', 'Vaso quebrado: m² por segundo', 0, 10, 0.05),
          num('floodMax', 'Área máxima por vaso (m²)', 5, 2000, 5), num('floodDry', 'A água seca em (min reais, 0 = nunca)', 0, 1440, 1),
          chk('geyser', 'Vaso destruído jorra água para cima (até fechar o registro / consertar)'), num('plungeK', 'Força do desentupidor ×', 0.1, 5, 0.1),
          h('div.nd-quick',
            h('button.mini', { onclick: () => sizesDialog() }, '📏 Tamanho dos itens por tipo…'),
            h('button.mini', { onclick: () => req('bath.clean', { all: true }).then(r => app.toast(`🧽 ${r.removed} sujeira(s) limpa(s)`, 'info', 1800)).catch(toastErr) }, '🧽 Limpar toda a sujeira desta cena'),
            h('button.mini', { onclick: () => save(Object.fromEntries(Object.keys(BATH_DEFAULT).map(k => [k, BATH_DEFAULT[k]]))) }, '↺ Padrões')),
          h('div.hint', 'Botão direito num token → "🚽 Banheiro e higiene…" (sliders, sexo da animação, máscara, ações na hora). Botão direito num vaso → painel (entupimento, itens, registro). Itens: ✏️ Editar → tamanho (entope o vaso) e força da máscara.'));
      };
      draw();
      const off = st.on('room', () => { if (box.isConnected) draw(); else off?.(); });
    },
  });
  function sizesDialog() {
    const wid = 'bath-sizes';
    const body = h('div.bath-dlg', h('div.hint', 'Tamanho de cada tipo de item (1 = entope o vaso sozinho). Vale quando o item não tem tamanho próprio (✏️ Editar) e o nome não diz (papel, moeda, espada, armadura…).'));
    const c = cfg();
    for (const [k, def] of Object.entries(KIND_SIZES)) {
      const cur = c.sizes?.[k];
      body.append(h('label.form-row', h('span', KIND_LABELS[k] || k), h('input', { type: 'number', min: 0, max: 3, step: 0.05, value: cur ?? '', placeholder: String(def), onchange: ev => app.socket.request('bath.cfg', { changes: { sizes: { [k]: ev.target.value === '' ? null : +ev.target.value } } }).catch(toastErr) })));
    }
    openWindow(wid, { title: '📏 Tamanho dos itens (vaso)', content: body, width: 360 });
  }

  // ================================================================ HUD (linha extra do pacote N)
  (app.needsHudExtras ||= []).push({
    sig(tok) {
      const b = tok.bath;
      const nc = ncfg();
      const bl = needOn(nc, 'bladder') ? Math.floor(needValue(tok, 'bladder')) : 0, bw = needOn(nc, 'bowel') ? Math.floor(needValue(tok, 'bowel')) : 0;
      return `${cfg().on ? 1 : 0}|${b?.act?.k || ''}${b?.act?.t0 || ''}|${b?.hold ? Object.keys(b.hold).join('') : ''}|${b?.nose ? 1 : 0}|${b?.mask?.id || ''}|${b?.soiled?.k || ''}|${bl >= 1 ? 1 : 0}${bw >= 1 ? 1 : 0}`;
    },
    el(tok, { mini } = {}) {
      if (!cfg().on) return null;
      const b = tok.bath || {};
      const nc = ncfg();
      const line = h('div.bath-hud');
      if (b.act) line.append(h('span.bath-chip', { title: 'Em andamento' }, { pee: '💦 urinando', poo: '💩 evacuando', both: '🚽 no banheiro', vomit: '🤮 vomitando', plunge: '🪠 desentupindo' }[b.act.k] || '…'));
      if (b.hold) line.append(h('span.bath-chip.warn', { title: `Segurando: sobe ${cfg().holdRate}% por minuto real; em 100% acontece na roupa` }, `😖 segurando ${b.hold.pee ? 'o xixi' : ''}${b.hold.pee && b.hold.poo ? ' e ' : ''}${b.hold.poo ? 'o nº 2' : ''}`));
      if (b.nose) line.append(h('span.bath-chip', '🤏 nariz tapado'));
      if (b.mask) line.append(h('span.bath-chip', { title: b.mask.name }, '😷 máscara'));
      if (b.soiled) line.append(h('span.bath-chip.warn', { title: 'Precisa de um banho' }, '🦨 sujo'));
      const own = canAct(tok);
      if (own && !mini && !b.act) {
        if (needOn(nc, 'bladder') && needValue(tok, 'bladder') >= 1) line.append(h('button.mini', { title: `Urinar aqui (${app.keys.label('bath.pee')}) · botão direito no chão ou no vaso escolhe o lugar`, onclick: () => keyAct('pee')() }, `💦 ${app.keys.label('bath.pee')}`));
        if (needOn(nc, 'bowel') && needValue(tok, 'bowel') >= 1) line.append(h('button.mini', { title: `Evacuar aqui (${app.keys.label('bath.poo')})`, onclick: () => keyAct('poo')() }, `💩 ${app.keys.label('bath.poo')}`));
      }
      if (own && b.act && b.act.k !== 'vomit') line.append(h('button.mini', { onclick: () => stopAct(tok.id) }, '🛑 Parar'));
      return line.childNodes.length ? line : null;
    },
  });

  // ================================================================ notificação de urgência (só o dono recebe do servidor)
  const urgeBox = h('div.bath-urge');
  urgeBox.style.display = 'none';
  document.body.append(urgeBox);
  let urgeTimer = 0;
  app.socket.on('bath.urge', m => {
    if (st.isSpectator) return;
    clear(urgeBox);
    const left = h('div.bath-urge-bar', h('i'));
    const answer = choice => { urgeBox.style.display = 'none'; clearInterval(urgeTimer); app.socket.request('bath.answer', { sceneId: m.sceneId, tokenId: m.tokenId, choice, k: m.k }).catch(toastErr); };
    urgeBox.append(
      h('div.bath-urge-t', `${m.k === 'pee' ? '😖' : '😣'} ${m.name} está MUITO apertado(a)${m.k === 'pee' ? ' para fazer xixi' : ' (nº 2)'}!`),
      h('div.hint', `Segurar: sobe ${m.rate ?? 1}% por minuto; em 100% acontece na roupa. Ou fazer aqui mesmo.`),
      h('div.nd-quick', h('button.mini.primary', { onclick: () => answer('hold') }, '😣 Segurar'), h('button.mini', { onclick: () => answer('here') }, m.k === 'pee' ? '💦 Fazer aqui' : '💩 Fazer aqui')),
      left);
    urgeBox.style.display = '';
    urgeBox.dataset.token = m.tokenId;
    clearInterval(urgeTimer);
    const total = Math.max(1000, m.until - serverNow());
    urgeTimer = setInterval(() => {
      const k = Math.max(0, (m.until - serverNow()) / total);
      left.firstChild.style.width = (k * 100) + '%';
      if (k <= 0) { clearInterval(urgeTimer); urgeBox.style.display = 'none'; }
    }, 200);
    app.audio?.playOneShot?.('notify', { volume: 0.5 });
  });
  app.socket.on('bath.urgeEnd', m => { if (urgeBox.dataset.token === m.tokenId) { urgeBox.style.display = 'none'; clearInterval(urgeTimer); if (m.auto) app.toast('😣 Sem resposta: segurando…', 'info', 2500); } });

  // ================================================================ prompt "tapar o nariz" (perto do fedor; canto esquerdo, não cobre os outros)
  const nosePill = h('button.bath-nose');
  nosePill.style.display = 'none';
  document.body.append(nosePill);
  const srcs = [];
  let noseFor = null;
  nosePill.addEventListener('click', () => { const t = noseFor && st.entity(noseFor); if (t) nose(t.id, !t.bath?.nose); });
  setInterval(() => {
    if (!st.state || app.isStream) return;
    const c = cfg();
    const tok = c.on && c.stink ? focusTok() : null;
    let show = false, txt = '';
    if (canAct(tok) && needOn(ncfg(), 'disgust')) {
      const masked = Math.max(dollMask(tok), Number(tok.bath?.mask?.p) || 0) >= 1;
      R.stink(srcs);
      const ex = masked ? 0 : stinkAt(srcs, tok.position[0], tok.position[1], tok.position[2], tok.id);
      if (tok.bath?.nose) { show = true; txt = `✋ Soltar o nariz${app.keys.label('bath.nose') !== '—' ? ` (${app.keys.label('bath.nose')})` : ''}`; }
      else if (ex > 0.02) { show = true; txt = `🤏 Tapar o nariz — que fedor!${app.keys.label('bath.nose') !== '—' ? ` (${app.keys.label('bath.nose')})` : ''}`; }
    }
    noseFor = show ? tok.id : null;
    if (show) { if (nosePill.textContent !== txt) nosePill.textContent = txt; nosePill.style.display = ''; }
    else if (nosePill.style.display !== 'none') nosePill.style.display = 'none';
  }, 500);

  // ================================================================ efeitos e sons sincronizados
  app.registerFx('bath.fx', fx => {
    const p = fx.p;
    R.burst(fx.k, p);
    const sid = fx.k === 'flush' ? SFX.flush : fx.k === 'overflow' || fx.k === 'clog' ? SFX.clog : fx.k === 'plunge' ? SFX.plunge : fx.k === 'splat' ? SFX.vomit : SFX.plop;
    if (p) playBath(app, sid, p, fx.k === 'plop' ? 0.7 : 0.9);
    if (fx.k === 'overflow') setTimeout(() => p && playBath(app, SFX.clog, p, 0.7), 1500);
  });
  // loops: xixi (por ação), chuveiro aberto, jato do vaso quebrado
  const loops = new Map();
  setInterval(() => {
    const a = app.audio;
    if (!a || !st.state) return;
    const want = new Map();
    for (const id of R.actTokens) {
      const e = st.entity(id);
      const act = e?.bath?.act;
      if (act && (act.k === 'pee' || act.k === 'both') && !act.acc && (act.v?.pee || 0) > 0) want.set('bathpee-' + id, { url: loopUrl('pee'), sid: SFX.pee, position: e.position, volume: 0.45 });
      if (act?.k === 'vomit' && !loops.has('bathvom-' + id)) { want.set('bathvom-' + id, null); playBath(app, SFX.vomit, e.position, 0.9); }
      else if (act?.k === 'vomit') want.set('bathvom-' + id, null);
    }
    for (const w of R.washers) if (w.bath?.on) want.set('bathshw-' + w.id, { url: loopUrl('shower'), sid: SFX.shower, position: [w.position[0], w.position[1] + 1.2, w.position[2]], volume: 0.5 });
    const c = cfg();
    for (const t of R.toilets) if (t.wreck && !t.bath?.shut && c.geyser) want.set('bathgey-' + t.id, { url: loopUrl('geyser'), sid: SFX.geyser, position: [t.position[0], t.position[1] + 0.6, t.position[2]], volume: 0.75 });
    for (const [k] of loops) if (!want.has(k)) { if (!k.startsWith('bathvom-')) a.removeSpot(k); loops.delete(k); }
    for (const [k, o] of want) {
      if (loops.has(k)) continue;
      loops.set(k, 1);
      if (o) a.addSpot(k, { ...o, loop: true, playing: true, refDistance: 1.5, maxDistance: 28 });
    }
  }, 500);
  app.sfxPreviews = { ...(app.sfxPreviews || {}), ...sfxPreviews(app) };

  // ================================================================ banho em água grande (rio/lago/mar): o dono avisa o servidor
  setInterval(() => {
    if (!st.state || st.isSpectator || !cfg().on || !app.water?.surfaceAt) return;
    for (const tok of (st.myTokens?.() || [])) {
      if (!alive(tok) || !(needValue(tok, 'dirt') > 0.5 || tok.bath?.soiled)) continue;
      const v = app.scenes.view(tok.id);
      if (!v) continue;
      const p = v.displayPos;
      const s = app.water.surfaceAt(p.x, p.z, { y: p.y });
      if (!s?.entityId) continue;
      const deep = app.water.isSwimming?.(v) || (s.y - p.y > 0.45) || ((s.depth || 0) >= 0.6 && p.y <= s.y + 0.1);
      if (deep) req('bath.wash', { tokenId: tok.id, waterId: s.entityId }).catch(() => { });
    }
  }, 2000);

  // ================================================================ inventário: tamanho do item, máscara, desentupidor
  function hookInventory() {
    const inv = app.inventory;
    if (!inv || inv._bathHooked) return;
    inv._bathHooked = true;
    inv.detailExtras ||= []; inv.editorExtras ||= [];
    inv.detailExtras.push(kctx => {
      const it = kctx.item;
      if (!it) return null;
      const s = itemSize(it, cfg());
      const box = h('div', h('div.inv-stat', { title: '1 = entope o vaso sozinho (o mestre muda no ✏️ Editar)' }, h('span', '🚽 Tamanho'), h('span.hint', `${sizeText(s)} (${Math.round(s * 100)}%)`)));
      const tok = typeof kctx.ref === 'string' && !kctx.ref.startsWith('actor:') ? st.entity(kctx.ref) : null;
      const mp = maskPower(it);
      if (mp > 0 && tok?.kind === 'token' && (kctx.own || st.isGM)) {
        const on = tok.bath?.mask?.id === it.id;
        box.append(h('div.inv-stat', h('span', '😷 Máscara'), h('span.hint', mp >= 1 ? 'anula o fedor' : `reduz o fedor ${Math.round(mp * 100)}%`)),
          h('div.inv-actions', h('button.mini' + (on ? '' : '.primary'), { onclick: () => req('bath.mask', { tokenId: tok.id, itemId: on ? null : it.id }).then(() => kctx.rerender?.()).catch(toastErr) }, on ? '😷 Tirar a máscara' : '😷 Pôr a máscara')));
      }
      if (isPlunger(it) && tok?.kind === 'token' && (kctx.own || st.isGM)) {
        const t = R.toilets.filter(x => !x.wreck).sort((a, b) => flat(a.position, tok.position) - flat(b.position, tok.position))[0];
        if (t && flat(t.position, tok.position) < 12) box.append(h('div.inv-actions', h('button.mini', { onclick: () => plunge(t.id) }, '🪠 Desentupir o vaso mais perto')));
      }
      return box;
    });
    inv.editorExtras.push(v => {
      if (!st.isGM) return null;
      v.data ||= {};
      const base = itemSize({ ...v, data: { ...v.data, size: undefined } }, cfg());
      const cur = v.data.size;
      const out = h('span.hint', cur != null && cur !== '' ? `${Math.round(cur * 100)}%` : `padrão ${Math.round(base * 100)}%`);
      const rng = h('input', { type: 'range', min: 0, max: 200, step: 1, value: Math.round((cur ?? base) * 100), style: { flex: 1 }, oninput: ev => { v.data.size = +ev.target.value / 100; out.textContent = ev.target.value + '%'; } });
      const mask = v.data.mask ?? '';
      return [h('div.nd-sec', '🚽 Banheiro'),
        h('label.form-row', { title: 'Tamanho para o vaso sanitário: 100% entope sozinho; pequenos acumulam aos poucos' }, h('span', '📏 Tamanho'), rng, out,
          h('button.mini', { type: 'button', title: 'Voltar ao padrão', onclick: ev => { ev.preventDefault(); delete v.data.size; rng.value = Math.round(base * 100); out.textContent = `padrão ${Math.round(base * 100)}%`; } }, '↺')),
        h('label.form-row', { title: 'Máscara: quanto protege do fedor' }, h('span', '😷 Máscara'), h('select', { onchange: ev => { if (ev.target.value === '') delete v.data.mask; else v.data.mask = +ev.target.value; } },
          h('option', { value: '', selected: mask === '' }, `Padrão (${maskPower({ ...v, data: { ...v.data, mask: undefined } }) ? 'é máscara' : 'não é máscara'})`),
          h('option', { value: '0', selected: mask === 0 }, 'Não é máscara'), h('option', { value: '0.6', selected: mask === 0.6 }, 'Reduz 60%'), h('option', { value: '1', selected: mask === 1 }, 'Anula o fedor'))),
        h('label.check-row', h('input', { type: 'checkbox', checked: !!v.data.plunger, onchange: ev => { if (ev.target.checked) v.data.plunger = true; else delete v.data.plunger; } }), '🪠 Serve de desentupidor')];
    });
  }

  // ================================================================ animação (depois que os outros mods instalam)
  const bathAnimFor = (v, e) => {
    const b = e?.bath;
    const o = v._bthAnim || (v._bthAnim = { anim: '', t: null });
    o.t = null;
    const act = b?.act;
    if (act) {
      if (act.k === 'vomit') { o.anim = 'vomit'; return o; }
      if (act.k === 'plunge') { o.anim = 'plunge'; return o; }
      if (act.acc) return null;
      if (act.k === 'pee') { o.anim = act.sex === 'f' ? 'pee_squat' : 'pee_stand'; return o; }
      o.anim = 'poo_squat';
      return o;
    }
    // V6 (18): banheira = sentado/reclinado dentro dela; chuveiro continua em pé
    for (const w of R.washers) if (w.bath?.on && insideWasher(w, e.position)) { o.anim = isTub(w) ? 'bath_tub' : 'shower'; return o; }
    return null;
  };
  function lateHooks() {
    const soc = (app.social ||= {});
    const prevFor = soc.animFor;
    soc.animFor = (v, e) => bathAnimFor(v, e) || (prevFor ? prevFor(v, e) : null);
    // tapando o nariz: troca o código de braços da animação composta do pacote N por 'N'
    const prevCond = app.condAnim;
    app.condAnim = (view, anim) => {
      const e = view.e;
      if (e?.bath?.nose && !e.vehicleId && !e.mountId && !e.climbing) {
        const base = view._nd?.code || '____';
        let code = view._bthNose;
        if (!code || view._bthNoseOf !== base) { code = base[0] + base[1] + 'N' + base[3]; view._bthNose = code; view._bthNoseOf = base; }
        return condAnimName(anim, code);
      }
      return prevCond ? prevCond(view, anim) : anim;
    };
    // respingos/molhado ao pisar na inundação e nas poças
    if (app.water?.puddleAt && !app.water._bathWrapped) {
      const orig = app.water.puddleAt;
      app.water.puddleAt = (x, z) => Math.max(orig(x, z) || 0, R.wetAt(x, z));
      app.water._bathWrapped = true;
    }
    hookInventory();
  }
  setTimeout(lateHooks, 0);

  // token comum (imagem/sprite/modelo): agachar, curvar para vomitar, pulinhos de apertado
  const _cam = new THREE.Vector3(), _toCam = new THREE.Vector3(), _right = new THREE.Vector3(), _q = new THREE.Quaternion();
  registerTokenAddon({
    tick(view, dt, t, camera) {
      const e = view.e;
      const act = e?.bath?.act, squirm = view._nd?.mods?.leg === 'squirm';
      if (!act && !squirm) return;
      if (view.custom?.controller?.isDoll || view.custom?.controller?.isPuppet) return;
      const P = view.act;
      if (!P?.group || e.vehicleId || e.mountId || P.lie > 0.1 || e.pose) return;
      const g = P.group;
      if (act && !act.acc && act.k !== 'plunge') {
        if (act.k === 'vomit') {
          camera.getWorldPosition(_cam);
          _toCam.set(_cam.x - view.displayPos.x, 0, _cam.z - view.displayPos.z);
          if (_toCam.lengthSq() < 1e-4) _toCam.set(0, 0, 1);
          _toCam.normalize();
          _right.set(_toCam.z, 0, -_toCam.x);
          g.quaternion.premultiply(_q.setFromAxisAngle(_right, -0.32 - 0.06 * Math.abs(Math.sin(t * 7))));
        } else if (act.k === 'poo' || act.k === 'both' || act.sex === 'f') g.scale.y *= 0.68;
      } else if (squirm) {
        g.position.y += 0.025 * Math.abs(Math.sin(t * 9));
        g.scale.y *= 1 - 0.03 * Math.abs(Math.sin(t * 9 + 1));
      }
    },
  });

  // ================================================================ duplo clique / E: vaso abre o painel; chuveiro abre/fecha a água
  app.defaultActions?.unshift((e) => {
    if (e?.kind !== 'prop' || !cfg().on) return null;
    if (isToilet(e)) return () => toiletPanel(e.id);
    if (isWasher(e)) return () => showerToggle(e);
    return null;
  });
  app.interactLabelProviders?.unshift(e => {
    if (e?.kind !== 'prop' || !cfg().on) return null;
    if (isToilet(e)) return e.wreck ? 'Vaso quebrado' : 'Usar o vaso sanitário';
    if (isWasher(e)) return e.bath?.on ? 'Fechar a água' : 'Abrir a água';
    return null;
  });

  // balões quando a ação começa (todos veem)
  st.on('entity.updated', (sid, e, ch) => {
    if (sid !== st.viewSceneId || e?.kind !== 'token' || !ch || !('bath.act' in ch)) return;
    const act = e.bath?.act;
    if (!act) return;
    const v = app.scenes.view(e.id);
    if (!v) return;
    showBubble(v, act.k === 'vomit' ? '🤮' : act.acc ? '😳' : act.k === 'plunge' ? '🪠' : act.k === 'poo' ? '💩' : act.k === 'both' ? '🚽' : '💦', 2);
  });

  return { relieve, toiletPanel, tokenDialog, sizesDialog, flush, plunge, toss, showerToggle, takeShower, nose, stopAct, bathAnimFor };
}

function injectStyle() {
  if (document.getElementById('bath-style')) return;
  const s = document.createElement('style');
  s.id = 'bath-style';
  s.textContent = `
.bath-dlg { display: flex; flex-direction: column; gap: 6px; }
.bath-status { font-weight: 700; font-size: 13px; }
.bath-row { display: flex; align-items: center; gap: 8px; }
.bath-row > span:first-child { flex: 0 0 96px; }
.bath-meter { flex: 1; height: 8px; border-radius: 5px; background: rgba(255,255,255,.1); overflow: hidden; }
.bath-meter i { display: block; height: 100%; border-radius: 5px; transition: width .3s; }
.bath-item { display: flex; align-items: center; gap: 8px; }
.bath-item > span:first-child { flex: 1; }
.bath-hud { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; align-items: center; }
.bath-hud button.mini { padding: 1px 6px; font-size: 11px; }
.bath-chip { font-size: 10.5px; padding: 1px 6px; border-radius: 999px; background: rgba(120, 160, 90, .28); }
.bath-chip.warn { background: rgba(229, 72, 77, .32); }
.bath-urge { position: fixed; left: 50%; top: 96px; transform: translateX(-50%); z-index: 60; min-width: 300px; max-width: 420px; padding: 10px 12px; border-radius: 12px;
  background: linear-gradient(135deg, rgba(40, 22, 22, .95), rgba(18, 12, 14, .92)); border: 1px solid rgba(229, 72, 77, .55); box-shadow: 0 10px 30px rgba(0,0,0,.5); display: flex; flex-direction: column; gap: 6px; }
.bath-urge-t { font-weight: 700; font-size: 13px; }
.bath-urge-bar { height: 4px; border-radius: 3px; background: rgba(255,255,255,.12); overflow: hidden; }
.bath-urge-bar i { display: block; height: 100%; width: 100%; background: #e5484d; transition: width .2s linear; }
.bath-nose { position: fixed; left: 14px; bottom: 132px; z-index: 46; padding: 5px 12px; border-radius: 999px; font-size: 12px; cursor: pointer;
  background: rgba(70, 95, 40, .9); color: #f2ffe0; border: 1px solid rgba(160, 210, 90, .6); box-shadow: 0 4px 14px rgba(0,0,0,.35); }
.bath-nose:hover { filter: brightness(1.15); }
body.ui-hidden .bath-nose, body.stream .bath-nose, body.stream .bath-urge { display: none !important; }
`;
  document.head.append(s);
}
