// Jogadores e voz: lista de usuários, papéis, convite, microfone P2P (WebRTC) e volumes.
import { h, clear, contextMenu, confirm, modal } from '../dom.js';
import { voiceFxRow, monitorButton, toggleMonitor, micTipHint } from '../../comms/voiceFxUI.js';

const ROUTE_LABEL = { p2p: '🟢 P2P', server: '🟠 servidor', connecting: '⏳' };
const ROUTE_TITLE = { p2p: 'Voz direta entre os navegadores (P2P)', server: 'Voz chegando pelo relé do servidor (a conexão direta não fechou)', connecting: 'Conectando a voz…' };

export function renderPlayersPanel(app, el) {
  const st = app.store;
  const list = h('div.user-list');
  const voiceBox = h('div.voice-box');
  el.append(
    h('div.panel-toolbar', h('button.primary', { onclick: () => app.showInvite() }, '✉️ Convidar amigos')),
    list,
    h('div.form-section', '🎙️ Voz'),
    voiceBox,
  );

  function draw() {
    clear(list);
    const users = Object.values(st.state.users).filter(u => !u.stream).sort((a, b) => (b.online - a.online) || (a.role === 'gm' ? -1 : 1));
    for (const u of users) {
      const level = app.audio?.getVoiceLevel?.(u.id) || 0;
      const row = h('div.user-row' + (u.online ? '' : '.offline'),
        h('span.user-dot', { style: { background: u.color } }),
        h('span.user-name', u.name, u.id === st.user.id ? ' (você)' : ''),
        h('span.user-role', u.role === 'gm' ? '👑 Mestre' : u.role === 'spectator' ? '👁 Espectador' : '🎲 Jogador'),
        h('span.speaking' + (level > 0.05 ? '.on' : ''), { dataset: { uid: u.id } }, '🔊'),
        u.id !== st.user.id && u.online ? h('span.vroute', { dataset: { uid: u.id } }) : null,
        u.id !== st.user.id && u.online ? h('input.vol', { type: 'range', min: 0, max: 2, step: 0.05, value: app.settings.userVolumes?.[u.id] ?? 1, title: 'Volume da voz', oninput: e => { (app.settings.userVolumes ||= {})[u.id] = Number(e.target.value); app.audio.setVoiceVolume(u.id, Number(e.target.value)); app.saveSettings(); } }) : null,
      );
      if (st.isGM && u.id !== st.user.id) row.addEventListener('contextmenu', ev => {
        ev.preventDefault();
        contextMenu(ev.clientX, ev.clientY, [
          { header: u.name },
          { icon: '👑', label: 'Tornar mestre', action: () => app.socket.request('user.role', { userId: u.id, role: 'gm' }) },
          { icon: '🎲', label: 'Tornar jogador', action: () => app.socket.request('user.role', { userId: u.id, role: 'player' }) },
          { icon: '👁', label: 'Tornar espectador', action: () => app.socket.request('user.role', { userId: u.id, role: 'spectator' }) },
          '-',
          { icon: '🚪', label: 'Remover da mesa', danger: true, action: async () => { if (await confirm('Remover jogador?', u.name)) app.socket.request('user.kick', { userId: u.id }); } },
        ]);
      });
      list.append(row);
    }
  }

  function drawVoice() { renderVoiceSettings(app, voiceBox); }

  draw();
  drawVoice();
  st.on('users', draw);
  app.rtc?.on('mic', drawVoice);
  // indicador de fala
  let n = 0;
  const timer = setInterval(() => {
    if (!list.isConnected) return clearInterval(timer);
    for (const s of list.querySelectorAll('.speaking')) {
      const lvl = app.audio?.getVoiceLevel?.(s.dataset.uid) || 0;
      s.classList.toggle('on', lvl > 0.04);
    }
    if (n++ % 7) return;
    for (const s of list.querySelectorAll('.vroute')) {
      const r = app.voiceRelay?.statusOfUser(s.dataset.uid) || null;
      s.textContent = ROUTE_LABEL[r] || '';
      s.title = ROUTE_TITLE[r] || '';
    }
  }, 150);
}

/** Controles de voz (microfone, apertar-para-falar, voz espacial) — usado na aba Jogadores e em Ajustes. */
export function renderVoiceSettings(app, voiceBox) {
  const redraw = () => renderVoiceSettings(app, voiceBox);
  clear(voiceBox);
  const rtc = app.rtc;
  const on = rtc?.micEnabled;
  const secure = window.isSecureContext;
  const meter = h('div.mic-meter', { title: 'Nível do seu microfone' }, h('i'));
  voiceBox.append(...[
    !secure ? h('div.warn', '⚠️ Microfone exige HTTPS ou localhost. Use o link do "npm run share" para convidar.') : null,
    h('div.panel-toolbar',
      h('button' + (on ? '.danger' : '.primary'), { disabled: !secure, onclick: async () => { try { await app.toggleMic(); redraw(); } catch (e) { app.toast(e.message, 'error'); } } }, on ? '🔇 Desligar microfone' : '🎙️ Ligar microfone'),
      on ? monitorButton(app) : null,
    ),
    on ? meter : null,
    h('label.check-row', h('input', { type: 'checkbox', checked: !!app.settings.pushToTalk, onchange: e => { app.settings.pushToTalk = e.target.checked; app.saveSettings(); app.applyPushToTalk(); } }), 'Apertar para falar (segure a tecla ', h('kbd', { Backquote: "'" }[app.settings.pttKey || 'Backquote'] || app.settings.pttKey), ')'),
    h('label.check-row', h('input', { type: 'checkbox', checked: !!app.settings.spatialVoice, onchange: e => { app.settings.spatialVoice = e.target.checked; app.saveSettings(); } }), 'Voz espacial (sai da posição do token, com reverb da sala)'),
    h('button.mini', { onclick: () => chooseDevice(app).then(redraw) }, '🎧 Escolher microfone'),
    h('label.form-row', h('span.form-label', 'Conexão da voz'), h('select', { onchange: e => { app.settings.voiceRoute = e.target.value; app.saveSettings(); } },
      [['auto', 'Automática (direta; pelo servidor se falhar)'], ['server', 'Sempre pelo servidor'], ['p2p', 'Só direta (P2P)']].map(([v, l]) => h('option', { value: v, selected: (app.settings.voiceRoute || 'auto') === v }, l)))),
    h('div.hint', 'A voz tenta ir direto entre os navegadores (P2P). Se a rede de alguém bloquear, ela passa automaticamente pelo servidor da mesa.'),
  ].filter(Boolean));
  // filtro da minha voz (quando o mestre libera — ou mostra o que ele escolheu)
  const cs = app.comms?.state;
  const me = app.store.state?.users?.[app.store.user?.id];
  if (cs && me) {
    const mine = cs.voiceFx[me.id];
    if (app.store.isGM || cs.config.playersVoiceFx) voiceBox.append(h('div.form-section', '🎛️ Filtro da minha voz'), voiceFxRow(app, me));
    else if (mine && mine.preset !== 'none') voiceBox.append(h('div.hint', '🎛️ O mestre colocou um filtro na sua voz.'));
  }
  // mixer local: barramentos + volume de cada pessoa
  const vols = app.settings.volumes;
  const bus = (key, label) => h('label.form-row', h('span.form-label', label), h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: vols[key], oninput: e => { vols[key] = Number(e.target.value); app.audio.setVolumes(vols); app.saveSettings(); } }));
  voiceBox.append(h('div.form-section', '🎚️ Mixer (só para você)'), bus('master', 'Geral'), bus('music', 'Música'), bus('ambience', 'Ambiência'), bus('effects', 'Efeitos/3D'), bus('voice', 'Vozes'),
    bus('fire', 'Fogo'), micTipHint()); // V5 pacote A: volume do crepitar dos incêndios (sub-barramento "fire")
  const others = Object.values(app.store.state?.users || {}).filter(u => u.online && !u.stream && u.id !== app.store.user?.id);
  for (const u of others) {
    voiceBox.append(h('label.form-row', h('span.form-label', '🗣️ ' + u.name),
      h('input', { type: 'range', min: 0, max: 2, step: 0.05, value: app.settings.userVolumes?.[u.id] ?? 1, title: 'Volume da voz desta pessoa (só para você)', oninput: e => { (app.settings.userVolumes ||= {})[u.id] = Number(e.target.value); app.audio.setVoiceVolume(u.id, Number(e.target.value)); app.saveSettings(); } })));
  }
  if (!others.length) voiceBox.append(h('div.hint', 'Ninguém mais online agora.'));
  if (on) {
    const bar = meter.firstChild;
    const t = setInterval(() => {
      if (!meter.isConnected) return clearInterval(t);
      bar.style.width = Math.round(Math.min(1, app.audio?.getVoiceLevel?.(app.store.user.id) || 0) * 100) + '%';
    }, 100);
  }
  if (!on) toggleMonitor(app, false);
}

async function chooseDevice(app) {
  if (!navigator.mediaDevices?.enumerateDevices) return app.toast('Indisponível neste navegador.', 'error');
  const devs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput');
  const sel = h('select', h('option', { value: '' }, 'Padrão do sistema'), devs.map(d => h('option', { value: d.deviceId, selected: d.deviceId === app.settings.micDevice }, d.label || 'Microfone')));
  const ok = await modal({ title: 'Microfone', content: sel, buttons: [{ label: 'Cancelar', value: false }, { label: 'Usar', primary: true, value: true }] });
  if (!ok) return;
  app.settings.micDevice = sel.value || null;
  app.saveSettings();
  if (app.rtc.micEnabled) { await app.rtc.stopMic(); await app.rtc.setMic(true, app.settings.micDevice); app.attachLocalMic(); }
}
