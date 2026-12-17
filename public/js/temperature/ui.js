// V5 (pacote O) — interface da temperatura: Ajustes → 🌡️ Temperatura (mestre), clima da cena, roupas quentes e
// fontes de calor editáveis, janela do token (de onde vem o frio/calor), aparelhos (ligar, ajustar, controle remoto,
// alcance que respeita paredes), roupas no inventário (vestir/tirar, valor térmico, editor do mestre), sliders de
// resistência dos quentes/gelados, linha na HUD do pacote N, sons dos aparelhos.
import * as THREE from 'three';
import { h, clear, openWindow, closeWindow, isWindowOpen } from '../ui/dom.js';
import {
  tempCfg, TEMP_DEFAULT, CLOTH_RULES, SOURCE_TYPES, DEVICE_SET, CLIMATES, SEASON_LABEL, climateOf, outdoorParts,
  itemWarmth, isClothing, buffOf, falloff, INSIDE_LABEL,
} from './model.js';
import { scanStructure, airSegments, AirGrid, levelOfY } from './space.js';
import { isClimate, isOn } from './devices.js';
import { SFX, playDevice, loopUrl, sfxPreviews } from './sounds.js';
import { earDist } from '../destruction/sounds.js'; // V9 (1.5c): distância "de ouvido" (ouvido/câmera, andares em dobro)
import { itemNutrition } from '../needs/nutrition.js';
import { thermalBuff } from '../needs/thermal.js';

const r1 = n => Math.round(n * 10) / 10;
const fmt = n => `${Math.round(n)} °C`;
const sgn = n => (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(r1(n)).toString().replace('.', ',');
const FOODISH = new Set(['food', 'drink', 'fruit', 'ingredient', 'potion']);
const FRONT_OFF = { fireplace: 0.55, 'fireplace-modern': 0.45, 'ac-split': 0.5, 'ac-portable': 0.4, 'heater-oil': 0.3, 'heater-panel': 0.35 };
const MODE_LABEL = { cool: '❄️ Resfriar', heat: '♨️ Aquecer', fan: '🌀 Ventilar' };

export function installTemperatureUI(app) {
  const st = app.store;
  let cfg = tempCfg(st.state?.settings);
  st.on('room', () => { cfg = tempCfg(st.state?.settings); });
  st.on('load', () => { cfg = tempCfg(st.state?.settings); });
  const toastErr = err => app.toast(err?.message || String(err), 'error');
  const req = (t, payload = {}) => app.socket.request(t, { sceneId: st.viewSceneId, ...payload });
  const devName = e => e.name || (e.interact?.device === 'heater' ? 'Aquecedor' : 'Ar-condicionado');
  const myToken = () => {
    const f = app.cameras?.mode === 'follow' ? app.cameras.followTarget?.e : null;
    if (f?.kind === 'token' && app.interaction.canControl(f)) return st.entity(f.id) || f;
    const sel = app.interaction.selectedEntities().filter(e => e.kind === 'token' && app.interaction.canControl(e));
    if (sel.length) return sel[0];
    return st.myTokens?.()[0] || null;
  };
  injectStyle();

  // ================================================================ HUD (linha extra na HUD do pacote N)
  (app.needsHudExtras ||= []).push({
    sig(tok) {
      if (!cfg.on || (!cfg.show && !st.isGM) || !tok.thermo) return '';
      const now = app.socket.serverNow?.() ?? Date.now();
      const b = tok.tbuff || {};
      const bs = ['cold', 'heat'].map(k => (b[k] && b[k].u > now ? `${k}${b[k].v}:${Math.ceil((b[k].u - now) / 60000)}` : '')).join('');
      return `${tok.thermo.f},${tok.thermo.a},${tok.thermo.i},${tok.thermo.s || ''},${bs}`;
    },
    el(tok) {
      if (!cfg.on || (!cfg.show && !st.isGM) || !tok.thermo) return null;
      const t = tok.thermo;
      const now = app.socket.serverNow?.() ?? Date.now();
      const line = h('div.tp-hud', { title: `Temperatura sentida (ar no lugar ${fmt(t.a)}, ${INSIDE_LABEL[t.i] || ''}). Clique para ver de onde vem.`, onclick: () => tokenDialog(tok.id) },
        h('span', '🌡️'), h('b', fmt(t.f)), h('span.hint', `ar ${fmt(t.a)}`), t.s ? h('span', t.s) : null, t.i >= 3 ? h('span', { title: 'Dentro de casa' }, '🏠') : null);
      const out = [line];
      const b = tok.tbuff || {};
      for (const k of ['heat', 'cold']) {
        if (!b[k] || !(b[k].u > now)) continue;
        out.push(h('div.tp-buff', { title: `Resistência ao ${k === 'heat' ? 'calor' : 'frio'} por consumível ${k === 'heat' ? 'gelado' : 'quente'} (minutos reais)` },
          `${k === 'heat' ? '🧊 Resist. ao calor' : '♨️ Resist. ao frio'} +${Math.round(b[k].v)} °C · ${Math.ceil((b[k].u - now) / 60000)} min`));
      }
      return out.length === 1 ? line : h('div', ...out);
    },
  });

  // ================================================================ Ajustes → Temperatura
  app.settingsSections.push({
    title: '🌡️ Temperatura e clima',
    render(outer) {
      const box = h('div');
      outer.append(box);
      const draw = () => {
        clear(box);
        if (!st.isGM) { box.append(h('div.hint', 'Frio e calor dos personagens seguem o clima da cena, roupas e fontes de calor. O mestre configura a mesa.')); return; }
        const save = changes => app.socket.request('temp.cfg', { changes }).then(draw).catch(toastErr);
        const chk = (k, label, title) => h('label.check-row', { title }, h('input', { type: 'checkbox', checked: !!cfg[k], onchange: ev => save({ [k]: ev.target.checked }) }), label);
        const numIn = (k, label, min, max, step, title) => h('label.form-row', { title }, h('span', label), h('input', { type: 'number', min, max, step, value: cfg[k], onchange: ev => save({ [k]: +ev.target.value }) }));
        const nc = app.needs?.cfg?.();
        if (nc && (!nc.on || nc.needs?.cold?.on === false)) box.append(h('div.hint', '⚠️ As barras de 🥶 Frio / 🥵 Calor ficam em Ajustes → 🍖 Necessidades (precisam estar ligadas).'));
        box.append(
          chk('on', 'Simular temperatura (frio e calor) nesta mesa'),
          chk('autoStates', 'Animação automática: estados "🥶 com frio" / "🥵 com calor" (tremer, abraçar o corpo, abanar)'),
          chk('tint', 'Pele perde a cor no frio (pálida/azulada) e fica corada no calor'),
          chk('show', 'Jogadores veem a temperatura sentida na HUD'),
          chk('doll', 'A roupa do boneco pintado conta (casaco, capa, luvas…)'),
          h('div.nd-sec', 'Ritmo e limites'),
          numIn('tau', 'Segundos reais para esfriar/aquecer (~63%)', 5, 3600, 5, 'Quanto menor, mais rápido a barra segue a temperatura (com o relógio parado ou correndo)'),
          numIn('tauH', 'Horas de jogo para o mesmo', 0.05, 24, 0.05),
          numIn('comfortLo', 'Conforto: abaixo de (°C) sente frio', -30, 30, 1),
          numIn('comfortHi', 'Conforto: acima de (°C) sente calor', 0, 50, 1),
          numIn('coldMax', 'Frio máximo (barra 100) em °C', -80, 10, 1),
          numIn('heatMax', 'Calor máximo (barra 100) em °C', 25, 90, 1),
          numIn('wetChill', 'Encharcado sente (°C a menos)', 0, 30, 0.5),
          h('div.nd-quick',
            h('button.mini', { onclick: () => sceneDialog() }, '🌡️ Clima desta cena…'),
            h('button.mini', { onclick: () => clothesDialog() }, '🧥 Roupas quentes…'),
            h('button.mini', { onclick: () => sourcesDialog() }, '🔥 Fontes de calor…')),
          h('div.hint', 'Botão direito num token → "🌡️ Temperatura…" mostra de onde vem o frio/calor. Fogueiras, lareiras, ar-condicionado e aquecedores: botão direito → configurar raio e força (o alcance respeita paredes e portas).'));
      };
      draw();
      const off = st.on('room', () => { if (box.isConnected) setTimeout(draw, 0); else off(); });
    },
  });

  // ================================================================ clima da cena (mestre)
  function sceneDialog() {
    if (!st.isGM) return;
    const wid = 'temp-scene';
    const body = h('div.tp-dlg');
    const draw = () => {
      const sc = st.scene;
      if (!sc) return;
      clear(body);
      const C = climateOf(sc);
      const raw = { ...(sc.temperature || {}) };
      const save = ch => st.updateScene(st.viewSceneId, { temperature: { ...raw, ...ch } }).then(() => setTimeout(draw, 50)).catch(toastErr);
      const P = outdoorParts(sc);
      const out = P.air + P.wx + P.wind;
      const sel = (k, opts, val) => h('select', { onchange: ev => save({ [k]: ev.target.value }) }, ...opts.map(([v, l]) => h('option', { value: v, selected: v === val }, l)));
      const num = (k, label, min, max, step, val, title) => h('label.form-row', { title }, h('span', label), h('input', { type: 'number', min, max, step, value: val, onchange: ev => save({ [k]: ev.target.value === '' ? null : +ev.target.value }) }));
      body.append(
        h('div.tp-now', `Agora ao ar livre: ${fmt(out)} `, h('span.hint', `(ar ${fmt(P.air)}${P.wx ? ` · chuva/neve ${sgn(P.wx)}` : ''}${Math.abs(P.wind) >= 0.5 ? ` · vento ${sgn(P.wind)}` : ''} · ${sc.environment?.sky === false ? 'cena interna' : 'hora ' + r1(sc.environment?.timeOfDay ?? 14)} h)`)),
        h('label.form-row', h('span', 'Modo'), sel('mode', [['auto', 'Automático (clima + estação + hora + tempo)'], ['fixed', 'Fixo (o mestre define)']], C.mode)));
      if (C.mode === 'auto') {
        body.append(
          h('label.form-row', h('span', 'Clima'), sel('climate', Object.entries(CLIMATES).map(([id, c]) => [id, `${c.label} (média ${c.mean} °C)`]), C.climate)),
          h('label.form-row', h('span', 'Estação'), sel('season', Object.entries(SEASON_LABEL), C.season)));
      } else {
        body.append(num('base', 'Temperatura (°C)', -60, 60, 1, C.base), num('day', 'Variação dia/noite (± °C)', 0, 25, 1, C.day));
      }
      body.append(
        num('offset', 'Ajuste (± °C)', -40, 40, 1, C.offset, 'Soma na temperatura do ar (onda de frio, calorão…)'),
        num('indoor', 'Dentro de casa tende a (°C)', -10, 35, 1, C.indoor, 'Temperatura para onde o isolamento puxa'),
        num('insul', 'Isolamento das construções (0–1)', 0, 1, 0.05, C.insul, '0 = como lá fora · 1 = sempre a temperatura de dentro'),
        num('cave', 'Cena interna / masmorra (°C)', -30, 50, 1, C.cave, 'Usado quando o céu da cena está desligado (modo automático)'),
        h('div.hint', 'Chuva esfria (−2 a −5 °C), neve deixa o ar abaixo de zero e o vento esfria ao ar livre. Dentro de casa: sem vento/chuva e o isolamento puxa para a temperatura de dentro.'),
        h('div.nd-quick', h('button.mini', { onclick: () => st.updateScene(st.viewSceneId, { temperature: null }).then(draw).catch(toastErr) }, '↺ Padrão')));
    };
    draw();
    openWindow(wid, { title: '🌡️ Clima da cena (mestre)', content: body, width: 440 });
    const off = st.on('scene.updated', () => { if (isWindowOpen(wid)) draw(); else off(); });
  }

  // ================================================================ roupas quentes (mestre)
  function clothesDialog() {
    if (!st.isGM) return;
    const wid = 'temp-clothes';
    const body = h('div.tp-dlg');
    let rows = cfg.clothes.map(r => ({ ...r }));
    const save = () => app.socket.request('temp.cfg', { changes: { clothes: rows } }).then(() => app.toast('🧥 Roupas salvas.', 'ok', 1500)).catch(toastErr);
    const draw = () => {
      clear(body);
      body.append(h('div.hint', 'Palavras do nome do item (ou da peça do boneco: coat, hoodie, cloak…) separadas por "|". A primeira regra que casa vale. "Frio" = °C a mais quando faz frio; "Calor" = °C de proteção no calor (negativo = esquenta). O valor definido no próprio item (✏️ Editar) vale mais que a regra.'));
      const tbl = h('div.tp-rules', h('div.tp-rule.head', h('span', 'Nome'), h('span', 'Palavras'), h('span', '🥶 Frio'), h('span', '🥵 Calor'), h('span', '')));
      rows.forEach((r, i) => {
        tbl.append(h('div.tp-rule',
          h('input', { value: r.label, oninput: ev => { r.label = ev.target.value; } }),
          h('input', { value: r.match, oninput: ev => { r.match = ev.target.value; } }),
          h('input', { type: 'number', step: 0.5, value: r.cold, oninput: ev => { r.cold = +ev.target.value; } }),
          h('input', { type: 'number', step: 0.5, value: r.heat, oninput: ev => { r.heat = +ev.target.value; } }),
          h('span', h('button.mini', { title: 'Subir', onclick: () => { if (i) { [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]]; draw(); } } }, '↑'), h('button.mini.danger', { onclick: () => { rows.splice(i, 1); draw(); } }, '🗑'))));
      });
      body.append(tbl, h('div.nd-quick',
        h('button.mini', { onclick: () => { rows.push({ label: 'Nova roupa', match: 'palavra', cold: 3, heat: 0 }); draw(); } }, '➕ Regra'),
        h('button.mini.primary', { onclick: save }, '💾 Salvar'),
        h('button.mini', { onclick: () => { rows = CLOTH_RULES.map(r => ({ ...r })); app.socket.request('temp.cfg', { changes: { clothes: null } }).then(draw).catch(toastErr); } }, '↺ Padrão')));
    };
    draw();
    openWindow(wid, { title: '🧥 Roupas quentes (mestre)', content: body, width: 620 });
  }

  // ================================================================ fontes de calor (mestre)
  function sourcesDialog() {
    if (!st.isGM) return;
    const wid = 'temp-sources';
    const body = h('div.tp-dlg');
    const draw = () => {
      clear(body);
      body.append(h('div.hint', 'Padrões da mesa por tipo. Força: °C no centro (fogo) ou o máximo que o aparelho tira/põe. Raio em metros (contorna paredes; porta fechada segura). "Derrete o frio" = quantas vezes mais rápido a barra de frio baixa perto dela. Cada objeto pode ter o seu (botão direito → 🌡️).'));
      const tbl = h('div.tp-rules.src', h('div.tp-rule.head', h('span', 'Fonte'), h('span', 'Força °C'), h('span', 'Raio m'), h('span', 'Derrete ×'), h('span', '')));
      for (const [id, d] of Object.entries(cfg.sources)) {
        const send = (k, v) => app.socket.request('temp.cfg', { changes: { sources: { [id]: { [k]: v } } } }).catch(toastErr);
        tbl.append(h('div.tp-rule',
          h('span', `${d.icon} ${d.label}`),
          h('input', { type: 'number', step: 0.5, value: d.power, onchange: ev => send('power', +ev.target.value) }),
          h('input', { type: 'number', step: 0.5, min: 0.5, max: 30, value: d.radius, onchange: ev => send('radius', +ev.target.value) }),
          h('input', { type: 'number', step: 0.25, min: 0.2, max: 20, value: d.melt, onchange: ev => send('melt', +ev.target.value) }),
          h('button.mini', { title: 'Voltar ao padrão', onclick: () => app.socket.request('temp.cfg', { changes: { sources: { [id]: null } } }).then(() => setTimeout(draw, 80)).catch(toastErr) }, '↺')));
      }
      body.append(tbl);
    };
    draw();
    openWindow(wid, { title: '🔥 Fontes de calor e frio (mestre)', content: body, width: 560 });
    const off = st.on('room', () => { if (isWindowOpen(wid)) setTimeout(draw, 0); else off(); });
  }

  // ================================================================ token: de onde vem a temperatura
  function tokenDialog(id) {
    const tok0 = st.entity(id);
    if (!tok0) return;
    const wid = 'temp-tok-' + id;
    const body = h('div.tp-dlg');
    let info = null, timer = null;
    const load = () => req('temp.info', { tokenId: id }).then(r => { info = r.info; draw(); }).catch(err => { clear(body); body.append(h('div.hint', err.message)); });
    const draw = () => {
      const tok = st.entity(id);
      if (!tok || !info) return;
      clear(body);
      const I = info;
      const line = (label, val, title) => h('div.inv-stat', { title }, h('span', label), h('span', val));
      body.append(
        h('div.tp-now', `🌡️ Sentida: ${fmt(I.felt)} `, h('span.hint', `(no frio ${fmt(I.Fc)} · no calor ${fmt(I.Fh)})`)),
        h('div.tp-bars', bar('🥶 Frio', tok.needs?.cold ?? 0, I.target.cold, '#7cc8ff'), bar('🥵 Calor', tok.needs?.heat ?? 0, I.target.heat, '#ff8a4a')),
        line('Ao ar livre', `${fmt(I.out)} (ar ${fmt(I.air)}${I.wx ? `, chuva/neve ${sgn(I.wx)}` : ''}${Math.abs(I.wind) >= 0.5 ? `, vento ${sgn(I.wind)}` : ''})`),
        line('Lugar', `${INSIDE_LABEL[I.inside]}${I.covered ? ' · telhado' : ''} · paredes ${Math.round(I.encl * 100)}% → ${fmt(I.ambient)}`));
      for (const s of I.sources) line && body.append(line(`${s.kind === 'ac' ? '❄️' : s.kind === 'heater' ? '♨️' : s.kind === 'cold' ? '🧊' : '🔥'} ${s.name || (s.kind === 'ac' ? 'Ar-condicionado' : s.kind === 'heater' ? 'Aquecedor' : 'Fogo')}`, `${sgn(s.eff)} °C a ${String(s.d).replace('.', ',')} m`, 'Distância pelo caminho que contorna as paredes'));
      body.append(line('No lugar (com fontes)', fmt(I.local)));
      const cl = I.clothes.length ? I.clothes.map(c => `${c.name} (${sgn(c.cold)}/${sgn(c.heat)})`).join(', ') : 'nenhuma roupa quente';
      body.append(line('🧥 Roupas', `frio ${sgn(I.cloth.cold)} · calor ${sgn(I.cloth.heat)}`, cl), h('div.hint.tp-cl', cl));
      if (I.buff.cold || I.buff.heat) body.append(line('🛡️ Resistências', `${I.buff.cold ? `frio +${I.buff.cold} °C ` : ''}${I.buff.heat ? `calor +${I.buff.heat} °C` : ''}`));
      if (I.wet > 0.05) body.append(line('💧 Molhado', `${Math.round(I.wet * 100)}% (−${r1(I.wet * cfg.wetChill)} °C)`));
      if (I.thermal.cold || I.thermal.heat || I.thermal.immune) body.append(line('⚙️ Ajuste do mestre', I.thermal.immune ? 'não sente frio nem calor' : `frio ${sgn(I.thermal.cold)} · calor ${sgn(I.thermal.heat)}`));
      // dono: roupas
      if (app.interaction.canControl(tok)) body.append(h('div.nd-quick', h('button.mini', { onclick: () => clothesOf(id) }, '🧥 Vestir / tirar roupas…')));
      if (st.isGM) {
        const th = { cold: tok.thermal?.cold ?? 0, heat: tok.thermal?.heat ?? 0, immune: !!tok.thermal?.immune };
        const sendTh = () => req('temp.token', { tokenIds: [id], thermal: th }).then(load).catch(toastErr);
        body.append(h('div.nd-sec', '⚙️ Mestre'),
          h('label.form-row', { title: 'Resistência natural ao frio (pelagem, raça…)' }, h('span', 'Resiste ao frio (°C)'), h('input', { type: 'number', step: 1, value: th.cold, onchange: ev => { th.cold = +ev.target.value; sendTh(); } })),
          h('label.form-row', h('span', 'Resiste ao calor (°C)'), h('input', { type: 'number', step: 1, value: th.heat, onchange: ev => { th.heat = +ev.target.value; sendTh(); } })),
          h('label.check-row', h('input', { type: 'checkbox', checked: th.immune, onchange: ev => { th.immune = ev.target.checked; sendTh(); } }), 'Não sente frio nem calor (morto-vivo, robô…)'),
          h('div.nd-quick',
            h('button.mini', { onclick: () => req('temp.token', { tokenIds: [id], buff: { cold: { v: 8, min: 5 } } }).then(load).catch(toastErr) }, '♨️ Resistência ao frio (5 min)'),
            h('button.mini', { onclick: () => req('temp.token', { tokenIds: [id], buff: { heat: { v: 8, min: 5 } } }).then(load).catch(toastErr) }, '🧊 Resistência ao calor (5 min)'),
            h('button.mini', { onclick: () => req('temp.token', { tokenIds: [id], clearBuff: true }).then(load).catch(toastErr) }, '✖ Tirar resistências'),
            app.needs?.dialog ? h('button.mini', { onclick: () => app.needs.dialog([id]) }, '🍖 Barras…') : null));
      }
    };
    body.append(h('div.hint', 'Calculando…'));
    openWindow(wid, { title: `🌡️ Temperatura — ${tok0.name || 'token'}`, content: body, width: 430, onClose: () => clearInterval(timer) });
    load();
    timer = setInterval(() => { if (!isWindowOpen(wid)) { clearInterval(timer); return; } load(); }, 2500);
  }
  const bar = (label, v, target, color) => h('div.tp-bar', { title: `Agora ${Math.round(v)} → indo para ${Math.round(target)}` },
    h('span', label), h('div.nh-track', h('i', { style: { width: Math.round(v) + '%', background: color } }), h('em', { style: { left: Math.round(target) + '%' } })), h('span', `${Math.round(v)}→${Math.round(target)}`));

  // ================================================================ roupas do token (vestir/tirar)
  function clothesOf(id) {
    const wid = 'temp-wear-' + id;
    const body = h('div.tp-dlg');
    const draw = () => {
      const tok = st.entity(id);
      if (!tok) return closeWindow(wid);
      clear(body);
      const items = (app.inventory?.get(id)?.items || []).filter(it => isClothing(cfg, it));
      if (!items.length) body.append(h('div.hint', 'Nenhuma roupa na mochila deste personagem. (Casacos, agasalhos, capas, luvas, gorros… O mestre dá pela aba 🧺 Itens.)'));
      for (const it of items) {
        const w = itemWarmth(cfg, it);
        const on = (tok.worn || []).includes(it.id);
        body.append(h('div.tp-wear',
          h('span', it.icon || '👕'), h('span.grow', it.name, h('span.hint', ` frio ${sgn(w.cold)} · calor ${sgn(w.heat)}`)),
          h('button.mini' + (on ? '' : '.primary'), { onclick: () => req('temp.wear', { tokenId: id, itemId: it.id, on: !on }).then(() => setTimeout(draw, 60)).catch(toastErr) }, on ? '👕 Tirar' : '🧥 Vestir')));
      }
      const doll = tok.media?.type === 'doll' && cfg.doll;
      if (doll) body.append(h('div.hint', 'A roupa do boneco (casaco, capa, luvas…) também conta.'));
    };
    draw();
    openWindow(wid, { title: `🧥 Roupas — ${st.entity(id)?.name || ''}`, content: body, width: 380 });
    const off = st.on('entity.updated', (sid, e) => { if (!isWindowOpen(wid)) return off(); if (e?.id === id) draw(); });
  }

  // ================================================================ aparelhos: painel (botões ou controle remoto)
  function devicePanel(id, viaRemote = null) {
    const wid = 'temp-dev';
    const body = h('div.tp-dlg.tp-remote');
    let cur = id;
    const send = payload => req('temp.device', { id: cur, tokenId: viaRemote || myToken()?.id || null, ...payload }).catch(toastErr);
    const draw = () => {
      const e = st.entity(cur);
      if (!e) return closeWindow(wid);
      clear(body);
      const it = e.interact || {};
      const heater = it.device === 'heater';
      const on = isOn(e);
      if (viaRemote) {
        const tok = st.entity(viaRemote);
        const list = devicesNear(tok, 15).filter(d => remoteOk(tok, d));
        if (list.length > 1) body.append(h('label.form-row', h('span', 'Aparelho'), h('select', { onchange: ev => { cur = ev.target.value; draw(); } }, ...list.map(d => h('option', { value: d.id, selected: d.id === cur }, `${devName(d)} (${r1(dist(tok, d))} m)`)))));
      }
      body.append(
        h('div.tp-lcd' + (on ? '.on' : ''), on ? `${Math.round(it.set ?? DEVICE_SET[heater ? 'heater' : 'ac'])}°` : '— —', h('small', on ? (heater ? '♨️ aquecendo' : MODE_LABEL[it.mode || 'cool']) : 'desligado')),
        h('div.nd-quick',
          h('button.mini' + (on ? '.danger' : '.primary'), { onclick: () => send({ on: !on }) }, on ? '⏻ Desligar' : '⏻ Ligar'),
          h('button.mini', { title: 'Baixar a temperatura', onclick: () => send({ set: (Number(it.set ?? 22) || 22) - 1 }) }, '−'),
          h('button.mini', { title: 'Subir a temperatura', onclick: () => send({ set: (Number(it.set ?? 22) || 22) + 1 }) }, '+')),
        heater ? null : h('div.nd-quick', ...Object.entries(MODE_LABEL).map(([m, l]) => h('button.mini' + ((it.mode || 'cool') === m ? '.primary' : ''), { onclick: () => send({ mode: m }) }, l))),
        h('div.hint', viaRemote ? '🎛️ Controle remoto: até 15 m, apontado para o aparelho (sem parede no caminho).' : it.remote ? 'Este aparelho só obedece ao controle remoto.' : 'Botões no próprio aparelho (chegue perto).'));
      if (st.isGM) body.append(h('div.nd-quick', h('button.mini', { onclick: () => deviceConfig(cur) }, '⚙️ Configurar (mestre)…'), h('button.mini', { onclick: () => showRange(st.entity(cur)) }, '👁 Alcance')));
    };
    draw();
    openWindow(wid, { title: viaRemote ? '🎛️ Controle remoto' : `${isClimateHeater(st.entity(id)) ? '♨️' : '❄️'} ${devName(st.entity(id))}`, content: body, width: 300 });
    const off = st.on('entity.updated', (sid, e) => { if (!isWindowOpen(wid)) return off(); if (e?.id === cur) draw(); });
  }
  const isClimateHeater = e => e?.interact?.device === 'heater';
  const dist = (a, b) => Math.hypot(a.position[0] - b.position[0], a.position[2] - b.position[2]);
  const devicesNear = (tok, R) => (tok ? Object.values(st.scene?.entities || {}).filter(e => isClimate(e) && !e.hidden && dist(tok, e) <= R).sort((a, b) => dist(tok, a) - dist(tok, b)) : []);
  const remoteIds = it => { const d = it?.data?.deviceIds; return Array.isArray(d) ? d : typeof d === 'string' ? d.split(/[\s,;]+/).filter(Boolean) : []; };
  const remoteOk = (tok, dev) => {
    const items = [...(app.inventory?.get(tok.id)?.items || []), ...(tok.held?.item ? [tok.held.item] : [])]; // V8 (2.4c): o controle na mão também vale (como no servidor)
    return items.some(it => it.kind === 'remote' && (!remoteIds(it).length || remoteIds(it).includes(dev.id)));
  };

  // mestre: configuração do aparelho
  function deviceConfig(id) {
    if (!st.isGM) return;
    const wid = 'temp-devcfg-' + id;
    const body = h('div.tp-dlg');
    const draw = () => {
      const e = st.entity(id);
      if (!e) return closeWindow(wid);
      clear(body);
      const it = e.interact || {};
      const type = it.device === 'heater' ? 'heater' : 'ac';
      const d = cfg.sources[type];
      const send = c => req('temp.device', { id, cfg: c }).then(() => setTimeout(draw, 60)).catch(toastErr);
      body.append(
        h('label.form-row', { title: 'Até onde esfria/aquece (m). Contorna paredes; porta fechada segura o ar no cômodo.' }, h('span', 'Raio (m)'), h('input', { type: 'range', min: 1, max: 20, step: 0.5, value: it.radius ?? d.radius, oninput: ev => { ev.target.nextSibling.textContent = ev.target.value + ' m'; }, onchange: ev => send({ radius: +ev.target.value }) }), h('span.hint', `${it.radius ?? d.radius} m`)),
        h('label.form-row', { title: 'Quanto pode tirar/pôr de °C no máximo' }, h('span', 'Força (°C)'), h('input', { type: 'range', min: 1, max: 30, step: 1, value: it.power ?? d.power, oninput: ev => { ev.target.nextSibling.textContent = ev.target.value + ' °C'; }, onchange: ev => send({ power: +ev.target.value }) }), h('span.hint', `${it.power ?? d.power} °C`)),
        h('label.check-row', h('input', { type: 'checkbox', checked: !!it.remote, onchange: ev => send({ remote: ev.target.checked }) }), 'Só funciona com controle remoto'),
        h('div.nd-quick',
          h('button.mini', { onclick: () => send({ radius: null, power: null }) }, '↺ Padrão da mesa'),
          h('button.mini', { onclick: () => showRange(st.entity(id)) }, '👁 Mostrar alcance'),
          h('button.mini', { onclick: () => giveRemote(id) }, '🎛️ Dar controle remoto…')),
        h('div.hint', `Padrão da mesa: ${d.radius} m, ${d.power} °C (Ajustes → 🌡️ → Fontes de calor). Sons: aba 🔊 Sons → "Ar-condicionado e aquecedor".`));
    };
    draw();
    openWindow(wid, { title: `⚙️ ${devName(st.entity(id))} (mestre)`, content: body, width: 380 });
  }
  /** Mestre: põe um controle remoto (ligado a este aparelho) no inventário do token selecionado. */
  function giveRemote(id) {
    const sel = app.interaction.selectedEntities().filter(e => e.kind === 'token');
    if (!sel.length) return app.toast('Selecione o token que vai receber o controle.', 'info');
    const e = st.entity(id);
    for (const t of sel) app.inventory.add(t.id, { kind: 'remote', name: `Controle — ${devName(e)}`, icon: '🎛️', qty: 1, weight: 0.1, data: { deviceIds: [id] } }).then(() => app.toast(`🎛️ Controle dado a ${t.name}.`, 'ok')).catch(toastErr);
  }

  // mestre: fonte de calor de qualquer objeto (lareira com outro raio, forno, bloco de gelo…)
  function sourceDialog(id) {
    if (!st.isGM) return;
    const wid = 'temp-src-' + id;
    const body = h('div.tp-dlg');
    const draw = () => {
      const e = st.entity(id);
      if (!e) return closeWindow(wid);
      clear(body);
      const prim = String(e.primitive || '').replace(/^pack:/, '');
      const fireish = e.interact?.type === 'fire' || SOURCE_TYPES[prim];
      const d = cfg.sources[SOURCE_TYPES[prim] ? prim : 'fire'];
      const o = { ...(e.heat || {}) };
      const save = () => st.updateEntity(id, { heat: Object.keys(o).length ? o : null }).then(draw).catch(toastErr);
      const num = (k, label, min, max, step, def, title) => h('label.form-row', { title }, h('span', label), h('input', { type: 'number', min, max, step, value: o[k] ?? '', placeholder: def != null ? `padrão ${def}` : '', onchange: ev => { if (ev.target.value === '') delete o[k]; else o[k] = +ev.target.value; save(); } }));
      body.append(
        h('div.hint', fireish ? 'Vazio = padrão da mesa para este tipo de fogo. Vale só quando aceso.' : 'Qualquer objeto pode aquecer (forno, caldeira) ou esfriar (bloco de gelo, câmara fria: força negativa).'),
        num('power', 'Força (°C no centro)', -40, 60, 1, fireish ? d.power : null),
        num('radius', 'Raio (m)', 0.5, 30, 0.5, fireish ? d.radius : 4, 'Contorna paredes; porta fechada segura'),
        num('melt', 'Derrete o frio ×', 0.2, 20, 0.25, fireish ? d.melt : 2, 'Quantas vezes mais rápido a barra de frio baixa perto'),
        h('label.check-row', h('input', { type: 'checkbox', checked: !!o.off, onchange: ev => { if (ev.target.checked) o.off = true; else delete o.off; save(); } }), 'Não aquece (só decoração)'),
        h('div.nd-quick', h('button.mini', { onclick: () => showRange(st.entity(id)) }, '👁 Mostrar alcance'), h('button.mini', { onclick: () => st.updateEntity(id, { heat: null }).then(draw).catch(toastErr) }, '↺ Padrão')));
    };
    draw();
    openWindow(wid, { title: `🌡️ Fonte de calor — ${st.entity(id)?.name || ''}`, content: body, width: 380 });
  }

  // ================================================================ alcance (mapa de calor no chão, mestre)
  let rangeMesh = null, rangeT = null;
  async function showRange(e) {
    if (!e || !st.isGM) return;
    hideRange();
    const prim = String(e.primitive || '').replace(/^pack:/, '');
    const it = e.interact || {};
    const climate = isClimate(e);
    const type = climate ? (it.device === 'heater' ? 'heater' : 'ac') : (SOURCE_TYPES[prim] ? prim : e.burn ? 'burning' : 'fire');
    const d = cfg.sources[type];
    const R = climate ? (it.radius ?? d.radius) : (e.heat?.radius ?? d.radius);
    const cold = climate ? (it.device !== 'heater' && (it.mode || 'cool') !== 'heat') : (e.heat?.power ?? d.power) < 0;
    const S = scanStructure(st.scene.entities);
    const lvl = levelOfY(e.position[1]);
    const area = { x0: e.position[0] - R - 3, z0: e.position[2] - R - 3, x1: e.position[0] + R + 3, z1: e.position[2] + R + 3 };
    const grid = new AirGrid(airSegments(S, lvl), area);
    const off = FRONT_OFF[prim] ?? (climate ? 0.4 : 0);
    const ry = e.rotation?.[1] || 0;
    const F = grid.field(e.position[0] + Math.sin(ry) * off, e.position[2] + Math.cos(ry) * off, R + 1);
    const cv = document.createElement('canvas');
    cv.width = F.w; cv.height = F.h;
    const g = cv.getContext('2d');
    const img = g.createImageData(F.w, F.h);
    for (let j = 0; j < F.h; j++) for (let i = 0; i < F.w; i++) {
      const w = falloff(F.d[j * F.w + i] + off, R);
      const p = (j * F.w + i) * 4;
      if (cold) { img.data[p] = 70; img.data[p + 1] = 170; img.data[p + 2] = 255; } else { img.data[p] = 255; img.data[p + 1] = 110; img.data[p + 2] = 40; }
      img.data[p + 3] = w > 0 ? Math.round(40 + w * 140) : 0;
    }
    g.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false });
    const c = F.c;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(F.w * c, F.h * c), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(grid.x0 + (F.i0 + F.w / 2) * c, (lvl * 3) + 0.05, grid.z0 + (F.j0 + F.h / 2) * c);
    // (flipY da textura + giro de −90° em X: a linha 0 do canvas já cai no menor z)
    mesh.renderOrder = 6;
    mesh.userData.noAO = true;
    try { await app.scenes.warmObject?.(mesh); } catch { }
    rangeMesh = mesh;
    app.scenes.root.add(mesh);
    app.toast(`👁 Alcance de ${devName(e)}: ${R} m (contornando paredes; porta fechada segura). Some em 12 s.`, 'info', 4000);
    rangeT = setTimeout(hideRange, 12000);
  }
  function hideRange() {
    clearTimeout(rangeT);
    if (!rangeMesh) return;
    rangeMesh.removeFromParent();
    rangeMesh.geometry.dispose(); rangeMesh.material.map?.dispose(); rangeMesh.material.dispose();
    rangeMesh = null;
  }

  // ================================================================ menus
  app.interactLabelProviders?.push(e => (isClimate(e) ? `${isOn(e) ? 'Desligar' : 'Ligar'} ${isClimateHeater(e) ? 'o aquecedor' : 'o ar-condicionado'}` : null));
  app.contextMenuProviders.push(({ entity: e }) => {
    const out = [];
    if (!e) {
      if (st.isGM) out.push({ icon: '🌡️', label: 'Clima / temperatura da cena…', action: () => sceneDialog() });
      return out;
    }
    if (e.kind === 'token') {
      if (cfg.on && (st.isGM || app.interaction.canControl(e))) {
        const t = e.thermo;
        out.push({ icon: '🌡️', label: `Temperatura…${t ? ` (${fmt(t.f)})` : ''}`, action: () => tokenDialog(e.id) });
        if (app.interaction.canControl(e)) out.push({ icon: '🧥', label: 'Vestir / tirar roupas…', action: () => clothesOf(e.id) });
      }
      return out;
    }
    if (isClimate(e)) {
      out.push({ icon: '⏻', label: `${isOn(e) ? 'Desligar' : 'Ligar'} ${isClimateHeater(e) ? 'o aquecedor' : 'o ar-condicionado'}`, action: () => req('temp.device', { id: e.id, tokenId: myToken()?.id || null, on: !isOn(e) }).catch(toastErr) });
      out.push({ icon: '🎛️', label: 'Ajustar temperatura…', action: () => { const tok = myToken(); devicePanel(e.id, tok && remoteOk(tok, e) && (e.interact?.remote || dist(tok, e) > 2.6) ? tok.id : null); } });
      if (st.isGM) out.push({ icon: '⚙️', label: 'Configurar aparelho (raio, força)…', action: () => deviceConfig(e.id) });
      return out;
    }
    if (st.isGM && e.kind === 'prop') {
      const prim = String(e.primitive || '').replace(/^pack:/, '');
      const fire = e.interact?.type === 'fire' || SOURCE_TYPES[prim];
      out.push({ icon: '🌡️', label: fire ? 'Fonte de calor (raio, força)…' : (e.heat ? 'Fonte de calor/frio…' : 'Tornar fonte de calor/frio…'), action: () => sourceDialog(e.id) });
    }
    return out;
  });

  // ================================================================ inventário: roupas, controle remoto, resistência térmica
  const inv = app.inventory;
  if (inv) {
    inv.detailExtras ||= []; inv.editorExtras ||= []; inv.slotDecor ||= []; inv.tipExtras ||= [];
    inv.detailExtras.push(kctx => {
      const it = kctx.item;
      if (!isClothing(cfg, it)) return null;
      const w = itemWarmth(cfg, it);
      const tok = typeof kctx.ref === 'string' && !kctx.ref.startsWith('actor:') ? st.entity(kctx.ref) : null;
      const worn = !!tok?.worn?.includes(it.id);
      const box = h('div', h('div.inv-stat', { title: w.own ? 'Valor definido pelo mestre neste item' : `Regra: ${w.label}` }, h('span', '🧥 Roupa'), h('span.hint', `frio ${sgn(w.cold)} °C · calor ${sgn(w.heat)} °C${worn ? ' · VESTIDA' : ''}`)));
      if (tok?.kind === 'token' && (kctx.own || st.isGM)) box.append(h('div.inv-actions', h('button.mini' + (worn ? '' : '.primary'), { onclick: () => req('temp.wear', { tokenId: tok.id, itemId: it.id, on: !worn }).then(() => kctx.rerender?.()).catch(toastErr) }, worn ? '👕 Tirar' : '🧥 Vestir')));
      return box;
    });
    inv.slotDecor.push((it, cell, ref) => {
      const tok = typeof ref === 'string' ? st.entity(ref) : null;
      if (tok?.worn?.includes(it.id)) { cell.classList.add('tp-worn'); cell.append(h('span.tp-worn-badge', { title: 'Vestida' }, '🧥')); }
    });
    inv.editorExtras.push(v => {
      if (!st.isGM) return null;
      v.data ||= {};
      const out = [];
      if (v.kind === 'generic' || v.kind === 'clothing') {
        const base = itemWarmth(cfg, { ...v, data: { ...v.data, warm: null } });
        const wv = { ...(v.data.warm || {}) };
        const sync = () => { if (wv.cold == null && wv.heat == null) delete v.data.warm; else v.data.warm = { ...wv }; };
        const row = (k, label) => h('label.form-row', h('span', label), h('input', { type: 'number', step: 0.5, min: -30, max: 40, value: wv[k] ?? '', placeholder: base ? `regra ${base[k]}` : 'não é roupa', oninput: ev => { if (ev.target.value === '') delete wv[k]; else wv[k] = +ev.target.value; sync(); } }));
        out.push(h('div.nd-sec', `🧥 Roupa quente${base ? ` (regra "${base.label}": frio ${sgn(base.cold)}, calor ${sgn(base.heat)})` : ''}`), row('cold', '🥶 Aquece no frio (°C)'), row('heat', '🥵 Protege do calor (°C)'));
      }
      if (FOODISH.has(v.kind)) {
        const n0 = itemNutrition({ ...v, data: { ...v.data, thermal: null } });
        const th = { ...(v.data.thermal || {}) };
        const sync = () => { if (th.res == null && th.min == null) delete v.data.thermal; else v.data.thermal = { ...th }; };
        const kind = n0.temp === 'cold' ? 'calor' : n0.temp === 'hot' ? 'frio' : null;
        const nat = n0.temp ? thermalBuff(n0.temp, `${v.name} ${v.kind}`) : { tres: 0, tmin: 0 };
        const slider = (k, label, max, step, natV, unit) => {
          const val = h('span.hint', `${th[k] ?? natV}${unit}${th[k] == null ? ' (natural)' : ''}`);
          return h('label.form-row', h('span', label), h('input', { type: 'range', min: 0, max, step, value: th[k] ?? natV, oninput: ev => { th[k] = +ev.target.value; val.textContent = `${th[k]}${unit}`; sync(); } }), val);
        };
        out.push(h('div.nd-sec', kind ? `🛡️ Resistência ao ${kind} (item ${n0.temp === 'cold' ? '🧊 gelado' : '🔥 quente'}; natural: +${nat.tres} °C por ${nat.tmin} min)` : '🛡️ Resistência térmica (marque 🔥 Quente ou 🧊 Gelado na Nutrição acima)'));
        if (kind) out.push(slider('res', 'Resistência (°C)', 20, 0.5, nat.tres, ' °C'), slider('min', 'Duração (min reais)', 60, 0.5, nat.tmin, ' min'),
          h('div.nd-quick', h('button.mini', { onclick: ev => { delete th.res; delete th.min; sync(); ev.target.textContent = '✔ natural'; } }, '↺ Valores naturais')));
      }
      return out.length ? out : null;
    });
    // controle remoto
    inv.registerKind('remote', {
      label: 'Controle remoto', icon: '🎛️', stack: false,
      useLabel: () => '🎛️ Usar controle',
      use: async ctx => {
        const tok = ctx.token;
        if (!tok) throw new Error('Use o controle com um personagem');
        const list = devicesNear(tok, 15).filter(d => !remoteIds(ctx.item).length || remoteIds(ctx.item).includes(d.id));
        if (!list.length) { app.toast('🎛️ Nenhum ar-condicionado/aquecedor ao alcance (15 m).', 'info'); return; }
        devicePanel(list[0].id, tok.id);
      },
      details: kctx => {
        const ids = remoteIds(kctx.item);
        return h('div.inv-stat', h('span', 'Controla'), h('span.hint', ids.length ? ids.map(id => devName(st.entity(id) || { interact: {} })).join(', ') : 'qualquer ar-condicionado/aquecedor (universal)'));
      },
      fields: [{ key: 'deviceIds', label: 'Aparelhos (ids, vazio = universal)', placeholder: 'id do ar-condicionado' }],
    });
    // V8 (2.4c): arrastar o controle remoto (do inventário ou da mão) sobre o ar-condicionado/aquecedor abre o painel — o item NÃO é consumido
    (app.inventoryDropTargets ||= []).push((item, ent, ctx) => {
      if (item.kind !== 'remote' || !ent || !isClimate(ent)) return false;
      const tok = ctx.token;
      if (!tok) { app.toast('Use o controle com um personagem.', 'info'); return true; }
      if (remoteIds(item).length && !remoteIds(item).includes(ent.id)) { app.toast('🎛️ Este controle não é deste aparelho.', 'info'); return true; }
      if (dist(tok, ent) > 15) { app.toast('🎛️ Longe demais (até 15 m do aparelho).', 'info'); return true; }
      // mão: o servidor (temp.device → remoteFor) já reconhece o controle em token.held.item, então abre direto (o item continua na mão).
      // solo (saco/contêiner no chão): o servidor só vê mochila e mão, então o controle vai primeiro para a mochila (mesmo caminho do
      // fusível — mods/dropTargets.js app.dropSource) e só então o painel abre. Em nenhum caso o controle é consumido.
      if (!ctx.held && ctx.ref && !String(ctx.ref).startsWith('actor:') && st.entity(ctx.ref)?.kind !== 'token') {
        (app.dropSource?.toBackpack(item, ctx) || Promise.resolve(false)).then(ok => { if (ok) devicePanel(ent.id, tok.id); }).catch(toastErr);
        return true;
      }
      devicePanel(ent.id, tok.id);
      return true;
    });
  }

  // ================================================================ sons dos aparelhos
  const prevState = new Map(); // id → 'on|set|mode'
  const keyOf = e => `${isOn(e) ? 1 : 0}|${e.interact?.set ?? ''}|${e.interact?.mode ?? ''}`;
  const seed = () => { prevState.clear(); for (const e of Object.values(st.scene?.entities || {})) if (isClimate(e)) prevState.set(e.id, keyOf(e)); };
  st.on('load', seed); st.on('view.scene', seed);
  st.on('entity.created', (sid, e) => { if (sid === st.viewSceneId && isClimate(e)) prevState.set(e.id, keyOf(e)); });
  const soundPos = e => [e.position[0], (e.position[1] || 0) + (String(e.primitive).includes('split') ? 2.3 : 0.6), e.position[2]];
  st.on('entity.updated', (sid, e) => {
    if (sid !== st.viewSceneId || !isClimate(e)) return;
    const was = prevState.get(e.id), now = keyOf(e);
    if (was === now) return;
    prevState.set(e.id, now);
    if (!was) return;
    const [a] = was.split('|'), [b] = now.split('|');
    const heater = isClimateHeater(e);
    if (a !== b) playDevice(app, b === '1' ? (heater ? SFX.heatOn : SFX.acOn) : (heater ? SFX.heatOff : SFX.acOff), soundPos(e));
    else playDevice(app, SFX.beep, soundPos(e), 0.7);
  });
  app.registerFx?.('temp.remote', () => { }); // o bipe sai do próprio aparelho (mudança de estado)
  const spots = new Set(), acVol = new Map();
  const AC_RANGE = 10, AC_MAX = 4; // V9 (1.5c)
  const smoothAc = (x0, x1, x) => { const t = Math.max(0, Math.min(1, (x - x0) / (x1 - x0))); return t * t * (3 - 2 * t); };
  let lt = 0;
  app.frameHooks.push(dt => {
    if ((lt += dt) < 0.5) return;
    lt = 0;
    const a = app.audio;
    if (!a?.ctx || a.ctx.state !== 'running') return;
    // V9 (1.5c): som LOCAL — alcance de ~10 m a partir do ouvido/câmera (o mais perto), com o andar contando em dobro (antes só olhava x/z, 22 m:
    // dezenas de aparelhos de prédios e andares vizinhos tocavam juntos); só os AC_MAX mais perto tocam e o volume cai a zero na borda.
    const cand = [];
    for (const id of prevState.keys()) {
      const e = st.entity(id);
      if (!e || !isOn(e) || (e.hidden && !st.isGM)) continue;
      const p = soundPos(e);
      const sid = 'tmploop-' + id;
      const d = earDist(a, p);
      if (d > AC_RANGE + (spots.has(sid) ? 1.5 : 0)) continue; // histerese: quem já toca não pisca na borda
      cand.push({ id, sid, e, p, d });
    }
    cand.sort((x, y) => x.d - y.d);
    const want = new Set();
    for (let i = 0; i < cand.length && i < AC_MAX; i++) {
      const { sid, e, p, d } = cand[i];
      want.add(sid);
      const heater = isClimateHeater(e);
      const rg = 1 - smoothAc(AC_RANGE * 0.55, AC_RANGE, d);
      const base = heater ? 0.22 : String(e.primitive).includes('portable') ? 0.5 : 0.3;
      const vol = base * rg;
      if (!spots.has(sid) || !a._spotStates?.has?.(sid)) {
        a.addSpot(sid, { url: loopUrl(heater ? 'heater' : 'ac'), sid: heater ? SFX.heatLoop : SFX.acLoop, position: p, loop: true, playing: true, volume: vol, refDistance: 1.2, maxDistance: 30, rolloff: 1.4 });
        spots.add(sid); acVol.set(sid, vol);
      } else if (Math.abs((acVol.get(sid) ?? -1) - vol) > 0.015) { a.updateSpot(sid, { volume: vol }); acVol.set(sid, vol); }
    }
    for (const sid of [...spots]) if (!want.has(sid)) { a.removeSpot(sid); spots.delete(sid); acVol.delete(sid); }
  });
  st.on('view.scene', () => { for (const id of spots) app.audio?.removeSpot(id); spots.clear(); acVol.clear(); });
  app.sfxPreviews = { ...(app.sfxPreviews || {}), ...sfxPreviews(app) };

  return { sceneDialog, clothesDialog, sourcesDialog, tokenDialog, clothesOf, devicePanel, deviceConfig, sourceDialog, showRange, hideRange, get cfg() { return cfg; } };
}

function injectStyle() {
  if (document.getElementById('temp-style')) return;
  const s = document.createElement('style');
  s.id = 'temp-style';
  s.textContent = `
.tp-hud { display: flex; align-items: center; gap: 5px; margin-top: 3px; padding: 2px 4px; border-radius: 7px; background: rgba(120, 180, 255, .07); cursor: pointer; font-size: 11px; }
.tp-hud b { font-size: 12px; }
.tp-hud .hint { font-size: 10px; opacity: .7; }
.tp-buff { margin-top: 2px; font-size: 10px; padding: 1px 4px; border-radius: 6px; background: rgba(255, 255, 255, .06); }
.tp-dlg { display: flex; flex-direction: column; gap: 5px; }
.tp-now { font-size: 15px; font-weight: 700; }
.tp-bars { display: flex; flex-direction: column; gap: 3px; }
.tp-bar { display: grid; grid-template-columns: 70px 1fr 54px; align-items: center; gap: 6px; font-size: 11px; }
.tp-bar .nh-track { position: relative; height: 7px; border-radius: 4px; background: rgba(255, 255, 255, .1); overflow: visible; }
.tp-bar .nh-track i { display: block; height: 100%; border-radius: 4px; }
.tp-bar .nh-track em { position: absolute; top: -3px; width: 2px; height: 13px; background: #fff; opacity: .8; }
.tp-cl { font-size: 10px; margin-top: -3px; }
.tp-rules { display: flex; flex-direction: column; gap: 3px; max-height: 420px; overflow: auto; }
.tp-rule { display: grid; grid-template-columns: 1.2fr 2fr 60px 60px 70px; gap: 4px; align-items: center; }
.tp-rules.src .tp-rule { grid-template-columns: 1.6fr 70px 70px 70px 34px; }
.tp-rule.head { font-size: 10px; opacity: .7; font-weight: 700; }
.tp-rule input { width: 100%; min-width: 0; }
.tp-wear { display: flex; align-items: center; gap: 6px; }
.tp-wear .grow { flex: 1; }
.tp-lcd { font: 700 30px monospace; text-align: center; padding: 8px; border-radius: 10px; background: #0b0f12; color: #39505a; letter-spacing: 2px; }
.tp-lcd.on { color: #7fd8ff; text-shadow: 0 0 8px #3fb8ff; }
.tp-lcd small { display: block; font: 600 11px system-ui; letter-spacing: 0; opacity: .8; }
.tp-worn { box-shadow: inset 0 0 0 2px rgba(120, 200, 255, .55); }
.tp-worn-badge { position: absolute; left: 2px; top: 1px; font-size: 10px; pointer-events: none; }
`;
  document.head.append(s);
}
