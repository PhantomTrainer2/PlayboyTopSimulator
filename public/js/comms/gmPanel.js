// Aba do mestre "📡 Comunicação" (pacote H): regras da voz (proximidade, paredes, eco), voz do mestre
// (narrador ou pelo token), ambiente de voz da cena e zonas, sinal de rádio/celular (cena e zonas),
// rádios e celulares (criar, dar a tokens, vincular a jogadores, operar NPCs) e diagnóstico ao vivo.
import { h, clear, modal, confirm } from '../ui/dom.js';
import { VOICE_ENVS, VOICE_ENV, ENGINE_TO_VOICE } from './voiceFx.js';
import { SIGNAL_MODES, openSignalEditor, openVoiceZoneEditor } from './zones.js';
import { primitiveEntities } from '../ui/objectCatalog.js';
import { relevant } from './devices.js';
import { voiceFxRow, monitorButton } from './voiceFxUI.js';

export function renderCommsPanel(app, el) {
  const comms = app.comms, st = app.store, cs = comms.state;
  const secs = {};
  const section = (key, title) => { const body = h('div.comms-sec'); secs[key] = body; el.append(h('div.form-section', title), body); return body; };
  const chk = (label, checked, on, title) => h('label.check-row', { title }, h('input', { type: 'checkbox', checked: !!checked, onchange: e => on(e.target.checked) }), label);
  const err = e => app.toast(e.message, 'error');
  const sc = () => st.scene;
  const selToken = () => app.interaction.selectedEntities().find(e => e.kind === 'token') || null;
  const scenePatch = ch => st.updateScene(st.viewSceneId, ch).catch(err);

  el.append(h('p.hint', 'Voz por proximidade entre os tokens: paredes e portas fechadas abafam, cada lugar tem seu eco, e rádio/celular levam a voz longe (se houver sinal).'));

  // ---------------------------------------------------------------- regras da voz
  const voice = section('voice', '🗣️ Voz da mesa');
  function drawVoice() {
    clear(voice);
    const c = cs.config;
    const set = ch => cs.setConfig(ch).catch(err);
    voice.append(
      chk('Voz por proximidade (alcance entre os tokens)', c.proximity, v => set({ proximity: v }), 'Desligado: todos se ouvem como numa chamada (rádio e celular continuam com filtro).'),
      h('label.form-row', h('span.form-label', `Alcance: ${c.range} m`), h('input', { type: 'range', min: 6, max: 80, step: 1, value: c.range, onchange: e => set({ range: +e.target.value }) })),
      chk('Paredes e portas abafam a voz', c.walls, v => set({ walls: v })),
      h('label.form-row', h('span.form-label', `Força do abafamento: ${(+c.wallStrength).toFixed(1)}×`), h('input', { type: 'range', min: 0.3, max: 2.5, step: 0.1, value: c.wallStrength, onchange: e => set({ wallStrength: +e.target.value }) })),
      chk('Eco do ambiente na voz (zonas e cena)', c.reverb, v => set({ reverb: v })),
      chk('Jogadores podem criar o próprio celular', c.playersCreatePhones, v => set({ playersCreatePhones: v })),
      h('div.panel-toolbar',
        h('button.mini', { title: 'Liga/desliga todo o processamento de voz deste navegador (diagnóstico)', onclick: () => { const on = !app.rtc.audioEngine; comms.voice.setEnabled(on); app.toast(on ? 'Voz processada ligada.' : 'Voz processada desligada (como antes do pacote H).', 'info'); } }, '⏯ Processamento local')),
    );
  }

  // ---------------------------------------------------------------- voz do mestre
  const gmv = section('gm', '🎭 Sua voz (mestre)');
  function drawGM() {
    clear(gmv);
    const as = cs.speakAs[st.user.id];
    const tok = as && sc()?.entities[as];
    gmv.append(h('div',
      h('div.hint', tok ? `Falando pelo token “${tok.name || 'token'}” (paredes, distância e eco valem para você).` : 'Narrador: todos ouvem você limpo, sem efeitos.'),
      h('div.panel-toolbar',
        h('button.mini', { onclick: () => { const t = selToken(); if (!t) return app.toast('Selecione um token (NPC) na cena.', 'info'); cs.speakAsToken(t.id).catch(err); } }, '🗣️ Falar pelo token selecionado'),
        tok ? h('button.mini', { onclick: () => cs.speakAsToken(null).catch(err) }, '📢 Voltar a narrar') : null),
      chk('Ouvir a partir do token selecionado (em vez de ouvir tudo)', !!comms.gmListenToken, v => {
        const t = selToken();
        if (v && !t) { app.toast('Selecione um token primeiro.', 'info'); drawGM(); return; }
        comms.gmListenToken = v ? t.id : null; drawGM();
      }),
      comms.gmListenToken ? h('div.hint', `Ouvindo como: ${sc()?.entities[comms.gmListenToken]?.name || '?'}`) : null,
    ));
  }

  // ---------------------------------------------------------------- filtros de voz (V5)
  const vfx = section('vfx', '🎛️ Filtros de voz');
  function drawVfx() {
    clear(vfx);
    const users = Object.values(st.state.users || {}).filter(u => !u.stream && u.role !== 'spectator')
      .sort((a, b) => (b.role === 'gm') - (a.role === 'gm') || String(a.name).localeCompare(String(b.name)));
    vfx.append(
      h('div.hint', 'Muda a voz de cada pessoa para todos (grave, robô, demônio, fantasma, rádio…). ⚙️ ajusta tom, distorção, eco e mais; 🔒 impede o jogador de trocar.'),
      chk('Jogadores podem escolher o próprio filtro (Ajustes → Voz)', cs.config.playersVoiceFx, v => cs.setConfig({ playersVoiceFx: v }).catch(err)),
      ...users.map(u => voiceFxRow(app, u)),
      h('div.panel-toolbar', monitorButton(app)),
    );
  }

  // ---------------------------------------------------------------- ambiente de voz
  const amb = section('amb', '🌄 Eco da voz (ambiente)');
  function drawAmb() {
    clear(amb);
    const scc = sc()?.comms || {};
    const preset = scc.voicePreset || 'none';
    amb.append(h('div',
      h('label.form-row', h('span.form-label', 'Padrão da cena'), h('select', { onchange: e => scenePatch({ 'comms.voicePreset': e.target.value, 'comms.voiceWet': VOICE_ENV[e.target.value]?.wet ?? 0 }) }, VOICE_ENVS.map(v => h('option', { value: v.id, selected: v.id === preset }, v.label)))),
      preset !== 'none' ? h('label.form-row', h('span.form-label', 'Quantidade'), h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: scc.voiceWet ?? VOICE_ENV[preset]?.wet ?? 0.3, onchange: e => scenePatch({ 'comms.voiceWet': +e.target.value }) })) : null,
      h('div.panel-toolbar', h('button.mini', { onclick: () => app.interaction.setTool('comms-voicezone') }, '🗣️ Desenhar zona de voz'), h('span.hint', 'caverna, masmorra, cânion…')),
    ));
    const zones = Object.values(sc()?.entities || {}).filter(e => e.kind === 'reverb');
    for (const z of zones) {
      const vp = z.voice?.preset || ENGINE_TO_VOICE[z.preset] || 'hall';
      amb.append(h('div.comms-row',
        h('span.grow', z.name || 'Zona'),
        h('select.mini-sel', { onchange: e => st.updateEntity(z.id, { voice: { ...(z.voice || {}), preset: e.target.value, wet: VOICE_ENV[e.target.value]?.wet ?? 0.3 } }).catch(err) }, VOICE_ENVS.map(v => h('option', { value: v.id, selected: v.id === vp }, v.label))),
        h('button.mini', { title: 'Editar', onclick: () => openVoiceZoneEditor(app, z.id) }, '✏️'),
        h('button.mini', { title: 'Ir até a zona', onclick: () => app.cameras.focusOn(z.position) }, '🎯')));
    }
  }

  // ---------------------------------------------------------------- sinal
  const sig = section('sig', '📶 Sinal de rádio e celular');
  function drawSig() {
    clear(sig);
    const scc = sc()?.comms || {};
    sig.append(
      chk('A cena tem sinal de rádio', scc.radio !== false, v => scenePatch({ 'comms.radio': v })),
      chk('A cena tem sinal de celular', scc.phone !== false, v => scenePatch({ 'comms.phone': v })),
      h('div.panel-toolbar', h('button.mini', { onclick: () => app.interaction.setTool('comms-signal') }, '📶 Desenhar zona de sinal'), h('span.hint', 'sem sinal, interferência ou antena')),
    );
    const label = m => SIGNAL_MODES.find(x => x[0] === m)?.[1]?.split(' ')[0] || '—';
    for (const z of Object.values(sc()?.entities || {}).filter(e => e.kind === 'signal')) {
      sig.append(h('div.comms-row',
        h('span.grow', z.name || 'Zona de sinal'),
        h('span.hint', `📻${label(z.radio)} 📱${label(z.phone)}`),
        h('button.mini', { title: 'Editar', onclick: () => openSignalEditor(app, z.id) }, '✏️'),
        h('button.mini', { title: 'Ir até a zona', onclick: () => app.cameras.focusOn(z.position) }, '🎯'),
        h('button.mini', { title: 'Excluir', onclick: async () => { if (await confirm('Excluir zona de sinal?', z.name || '')) st.deleteEntities([z.id]); } }, '🗑')));
    }
  }

  // ---------------------------------------------------------------- rádios
  const rad = section('rad', '📻 Rádios na cena');
  function drawRad() {
    clear(rad);
    const list = comms.devices.radios();
    if (!list.length) rad.append(h('div.hint', 'Nenhum rádio. Dê um rádio a um token (vira item do inventário) ou coloque um no mapa.'));
    for (const r of list) {
      rad.append(h('div.comms-row',
        h('span.grow', `${r.on ? '🟢' : '⚫'} ${r.name}${r.holder ? ' — ' + (r.holder.name || 'token') : r.placed ? ' (no mapa)' : ' — ' + (r.entity.name || 'objeto')}`),
        h('input.mini-in', { type: 'text', value: r.channel, title: 'Canal', onchange: e => comms.radio.set(r, { channel: e.target.value }) }),
        h('button.mini', { title: r.on ? 'Desligar' : 'Ligar', onclick: () => comms.radio.set(r, { on: !r.on }) }, '⏻')));
    }
    rad.append(h('div.panel-toolbar',
      h('button.mini', { onclick: () => giveRadio() }, '🎁 Dar rádio ao token selecionado'),
      h('button.mini', { onclick: () => placeObject('comms:radio-base') }, '📡 Rádio de base no mapa'),
      h('button.mini', { onclick: () => comms.radio.open() }, '📻 Abrir rádio')));
  }
  async function giveRadio() {
    const t = selToken();
    if (!t) return app.toast('Selecione um token.', 'info');
    const ch = await askText('Canal do rádio', '1');
    if (ch == null) return;
    const item = { kind: 'radio', name: 'Rádio comunicador', icon: '📻', qty: 1, data: { channel: ch || '1', on: true, volume: 1 } };
    try {
      if (app.inventory?.add) await app.inventory.add(t.id, item);
      else await st.updateEntity(t.id, { inventory: { slots: t.inventory?.slots || 12, items: [...(t.inventory?.items || []), { ...item, id: 'it' + Math.random().toString(36).slice(2, 10) }] } });
      app.toast(`📻 Rádio (canal ${ch || '1'}) entregue a ${t.name || 'token'}.`, 'ok');
    } catch (e) { err(e); }
  }
  function placeObject(prim) {
    const p = app.cameras.target.toArray();
    st.createEntities(primitiveEntities(prim, [p[0], p[1] || 0, p[2]])).then(r => app.interaction.select?.([r.ids[0]])).catch(err);
  }

  // ---------------------------------------------------------------- celulares
  const ph = section('ph', '📱 Celulares');
  function drawPh() {
    clear(ph);
    const list = Object.values(cs.phones).sort((a, b) => (a.npc - b.npc) || String(a.name).localeCompare(String(b.name)));
    if (!list.length) ph.append(h('div.hint', 'Nenhum celular ainda.'));
    for (const p of list) {
      const owners = (p.owners || []).map(id => st.userName(id)).join(', ');
      const tok = p.tokenId && sc()?.entities[p.tokenId];
      ph.append(h('div.comms-row',
        h('span.grow', h('b', `${p.npc ? '🎭 ' : ''}${p.name}`), h('small', ` ${p.number}${owners ? ' · ' + owners : ''}${tok ? ' · ♟️' + (tok.name || '') : ''}`)),
        h('button.mini', { title: 'Abrir este celular', onclick: () => comms.phone.open(p.id, 'home') }, '📱'),
        h('button.mini', { title: 'Editar / vincular', onclick: () => editPhone(p) }, '✏️'),
        h('button.mini', { title: 'Excluir', onclick: async () => { if (await confirm('Excluir celular?', `${p.name} (${p.number}) — as conversas dele somem.`)) cs.deletePhone(p.id).catch(err); } }, '🗑')));
    }
    ph.append(h('div.panel-toolbar',
      h('button.mini', { onclick: () => editPhone(null) }, '➕ Novo celular'),
      h('button.mini', { onclick: () => givePhone() }, '🎁 Dar celular ao token selecionado'),
      h('button.mini', { onclick: () => placeObject('comms:phone') }, '📱 Celular no mapa')));
  }
  async function givePhone() {
    const t = selToken();
    if (!t) return app.toast('Selecione um token.', 'info');
    const owners = [...new Set([...(t.ownerIds || []), ...(st.actor(t.actorId)?.ownerIds || [])])].filter(id => st.state.users[id]?.role !== 'gm');
    try {
      const r = await cs.savePhone({ name: `Celular de ${t.name || 'token'}`, owners, tokenId: t.id, npc: !owners.length });
      const item = { kind: 'phone', name: 'Celular', icon: '📱', qty: 1, data: { phoneId: r.id } };
      if (app.inventory?.add) await app.inventory.add(t.id, item).catch(() => {});
      app.toast(`📱 Celular ${r.number} entregue a ${t.name || 'token'}${owners.length ? ' (' + owners.map(id => st.userName(id)).join(', ') + ')' : ' (NPC)'}.`, 'ok', 5000);
    } catch (e) { err(e); }
  }
  async function editPhone(p) {
    const players = Object.values(st.state.users).filter(u => !u.stream);
    const d = p ? JSON.parse(JSON.stringify(p)) : { name: 'Celular', number: '', owners: [], tokenId: null, npc: false, signal: true };
    const tokens = Object.values(sc()?.entities || {}).filter(e => e.kind === 'token');
    const name = h('input', { type: 'text', value: d.name });
    const num = h('input', { type: 'text', value: d.number || '', placeholder: 'automático' });
    const npc = h('input', { type: 'checkbox', checked: !!d.npc });
    const signal = h('input', { type: 'checkbox', checked: d.signal !== false });
    const tok = h('select', h('option', { value: '' }, '— nenhum (fica com o dono)'), tokens.map(t => h('option', { value: t.id, selected: t.id === d.tokenId }, t.name || t.id)));
    const boxes = players.map(u => h('label.check-row', h('input', { type: 'checkbox', checked: (d.owners || []).includes(u.id), dataset: { uid: u.id } }), `${u.name}${u.role === 'gm' ? ' (mestre)' : ''}`));
    const ok = await modal({
      title: p ? `📱 ${p.name}` : '📱 Novo celular', width: 420,
      content: h('div.form',
        h('label.form-row', h('span.form-label', 'Nome'), name),
        h('label.form-row', h('span.form-label', 'Número'), num),
        h('div.form-section', 'Vinculado a (pode ser 1, 2, todos…)'), ...boxes,
        h('label.check-row', npc, 'Celular de NPC (o mestre atende e responde)'),
        h('label.form-row', h('span.form-label', 'Está com o token'), tok),
        h('label.check-row', signal, 'Tem sinal (desmarque para “sem chip/quebrado”)')),
      buttons: [{ label: 'Cancelar', value: false }, { label: 'Salvar', primary: true, value: true }],
    });
    if (!ok) return;
    const owners = boxes.map(b => b.querySelector('input')).filter(i => i.checked).map(i => i.dataset.uid);
    cs.savePhone({ ...(p ? { id: p.id } : {}), name: name.value, number: num.value, owners, npc: npc.checked, tokenId: tok.value || null, signal: signal.checked }).catch(err);
  }

  // ---------------------------------------------------------------- diagnóstico
  const dbg = section('dbg', '🔎 Voz agora (diagnóstico)');
  function drawDbg() {
    if (!el.isConnected || !el.closest('.tab-pane.active')) return;
    clear(dbg);
    const info = comms.voice.info;
    const rl = app.voiceRelay;
    if (rl) {
      const users = Object.values(st.state.users || {}).filter(u => u.online && !u.stream && u.id !== st.user.id);
      const lab = { p2p: '🟢 direta (P2P)', server: '🟠 pelo servidor', connecting: '⏳ conectando' };
      if (users.length) dbg.append(h('div.hint', 'Conexão da voz: ' + users.map(u => `${u.name} ${lab[rl.statusOfUser(u.id)] || '—'}`).join(' · ')));
    }
    if (!app.rtc.graphs?.size) { dbg.append(h('div.hint', 'Ninguém com microfone ligado (ou voz processada desligada).')); return; }
    for (const g of app.rtc.graphs.values()) {
      const i = info.get(g.userId) || {};
      const d = i.direct || {};
      dbg.append(h('div.comms-dbg',
        h('b', st.userName(g.userId)), ' ',
        h('span', i.proximity ? `${i.dist ?? '?'} m · paredes ${i.walls ?? 0} · ${d.dB ?? '?'} dB · ${d.cutoff ?? '?'} Hz` : 'direto (narrador/sem token)'),
        d.env ? h('span', ` · eco ${VOICE_ENV[d.env]?.label || d.env}`) : null,
        i.radio ? h('span', ` · 📻 ${i.radio.via} ${i.radio.dB} dB sinal ${Math.round(i.radio.q * 100)}%`) : null,
        i.phone ? h('span', ` · 📱 ${i.phone.via} ${i.phone.dB} dB`) : null));
    }
  }

  async function askText(title, value) {
    const input = h('input', { type: 'text', value });
    return modal({ title, content: input, buttons: [{ label: 'Cancelar', value: null }, { label: 'OK', primary: true, value: () => input.value }] });
  }

  const drawAll = () => { drawVoice(); drawGM(); drawVfx(); drawAmb(); drawSig(); drawRad(); drawPh(); drawDbg(); };
  drawAll();
  // redesenho adiado (e nunca no meio de uma edição dentro do painel)
  const deb = fn => {
    let t = null;
    const run = () => {
      if (t) return; // agrupa rajadas (gerar um mapa cria centenas de entidades)
      t = setTimeout(() => {
        t = null;
        if (!el.isConnected) return;
        const a = document.activeElement;
        if (a && a !== document.body && el.contains(a) && /INPUT|SELECT|TEXTAREA/.test(a.tagName)) run(); else fn();
      }, 250);
    };
    return run;
  };
  const dVoice = deb(drawVoice), dGM = deb(drawGM), dAmb = deb(drawAmb), dSig = deb(drawSig), dRad = deb(drawRad), dPh = deb(drawPh), dAll = deb(drawAll);
  const dVfx = deb(drawVfx);
  cs.on('config', dVoice);
  cs.on('config', dVfx);
  cs.on('voicefx', dVfx);
  st.on('users', dVfx);
  cs.on('speakAs', dGM);
  cs.on('phones', dPh);
  st.on('scene.updated', () => { dAmb(); dSig(); });
  st.on('view.scene', dAll);
  st.on('entity.created', (sid, e) => { if (e?.kind === 'reverb') dAmb(); else if (e?.kind === 'signal') dSig(); else if (relevant(e)) dRad(); });
  st.on('entity.deleted', (sid, ids, removed) => {
    for (const e of removed || []) { if (e.kind === 'reverb') dAmb(); else if (e.kind === 'signal') dSig(); else if (relevant(e)) dRad(); }
  });
  st.on('entity.updated', (sid, e, ch) => {
    if (e.kind === 'reverb') dAmb();
    else if (e.kind === 'signal') dSig();
    else if (ch && Object.keys(ch).some(k => /^(inventory|comms)/.test(k))) dRad();
  });
  setInterval(drawDbg, 700);
}
