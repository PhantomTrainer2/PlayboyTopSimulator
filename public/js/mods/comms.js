// Pacote H — Comunicação (cliente): voz por proximidade com paredes abafando (74), eco por ambiente e
// zonas de voz (75), rádio com canal e apertar-para-falar (73), celular com mensagens e ligações (76),
// zonas que bloqueiam/interferem no sinal (77). Instala app.comms:
//   app.comms.state   — CommsState (config, celulares, conversas, ligações, transmissões)
//   app.comms.devices — rádios/celulares na cena, token de voz de cada usuário
//   app.comms.voice   — VoiceRouter (parâmetros por par no VoiceGraph de net/rtc.js; debug())
//   app.comms.radio / .phone — interfaces (abrir, transmitir, ligar…)
//   app.comms.signalAt(tipo, pos) · voiceEnvAt(pos) · debug()
import { CommsState } from '../comms/state.js';
import { VoiceChanger } from '../comms/voiceChanger.js';
import { toggleMonitor } from '../comms/voiceFxUI.js';
import { Devices } from '../comms/devices.js';
import { VoiceRouter } from '../comms/voice.js';
import { RadioUI } from '../comms/radio.js';
import { PhoneUI } from '../comms/phone.js';
import { CommsDock } from '../comms/dock.js';
import { installZoneTools, invalidateZones, invalidateReverb, openSignalEditor, openVoiceZoneEditor, signalAt, voiceEnvAt } from '../comms/zones.js';
import { registerCommsPrimitives, isRadioProp, isPhoneProp } from '../comms/primitives.js';
import { renderCommsPanel } from '../comms/gmPanel.js';
import { injectCommsStyle } from '../comms/style.js';
import { h, modal } from '../ui/dom.js';

export function install(app) {
  const st = app.store;
  injectCommsStyle();
  registerCommsPrimitives();
  const comms = app.comms = {};
  comms.state = new CommsState(app);
  comms.devices = new Devices(app);
  comms.voice = new VoiceRouter(app, comms);
  // filtros de voz: o microfone passa pela cadeia antes de ir para os pares (P2P e relé)
  comms.changer = new VoiceChanger(app.audio);
  if (app.rtc) {
    app.rtc.micProcessor = raw => comms.changer.attach(raw);
    app.rtc.micProcessorStop = () => comms.changer.detach();
  }
  const applyMyFx = () => comms.changer.setFx(comms.state.voiceFx?.[app.store.user?.id] || null);
  comms.state.on('voicefx', applyMyFx);
  app.rtc?.on('mic', on => { if (!on) toggleMonitor(app, false); });
  comms.radio = new RadioUI(app, comms);
  comms.phone = new PhoneUI(app, comms);
  comms.dock = new CommsDock(app, comms);
  comms.signalAt = (type, pos) => signalAt(app, type, pos);
  comms.voiceEnvAt = pos => voiceEnvAt(app, pos);
  comms.debug = () => comms.voice.debug();
  comms.gmListenToken = null;
  installZoneTools(app);

  // estado do servidor (não vem no welcome)
  st.on('load', () => { comms.state.sync(); invalidateZones(); invalidateReverb(); });
  st.on('view.scene', () => { invalidateZones(); invalidateReverb(); });
  const touch = kind => { if (kind === 'signal') invalidateZones(); if (kind === 'reverb') invalidateReverb(); };
  st.on('entity.created', (sid, e) => touch(e?.kind));
  st.on('entity.deleted', (sid, ids, removed) => { for (const e of removed || []) touch(e?.kind); });
  st.on('scenes', () => { invalidateZones(); invalidateReverb(); });

  // aba do mestre
  app.extraPanels.push({ id: 'comms', icon: '📡', label: 'Comunicação', gm: true, render: el => renderCommsPanel(app, el) });

  // celular vibrando perto (efeito sincronizado)
  app.registerFx('comms.buzz', fx => comms.phone.playBuzz(fx));

  // rádio e celular como itens do inventário (pacote I). O mod do inventário instala DEPOIS deste
  // (ordem alfabética), então o registro espera o fim da instalação (o 'load' do store vem depois).
  let kindsDone = false;
  const registerKinds = () => {
    if (kindsDone || !app.inventory?.registerKind) return;
    kindsDone = true;
    app.inventory.registerKind('radio', {
      label: 'Rádio', icon: '📻', useLabel: () => 'Abrir o rádio',
      use: ctx => { comms.radio.active = { entityId: ctx.entityId, itemId: ctx.item.id }; comms.radio.open(true); },
    });
    app.inventory.registerKind('phone', {
      label: 'Celular', icon: '📱', useLabel: () => 'Abrir o celular',
      use: async ctx => {
        let id = ctx.item.data?.phoneId;
        if (!id || !comms.state.phones[id]) {
          try { id = (await app.socket.request('comms.phone.ensure', { sceneId: st.viewSceneId, entityId: ctx.entityId, itemId: ctx.item.id })).id; }
          catch (e) { app.toast(e.message, 'error'); return; }
          // o eco do servidor (comms.phone) chega logo em seguida
          for (let i = 0; i < 20 && !comms.state.phones[id]; i++) await new Promise(r => setTimeout(r, 50));
        }
        if (!comms.state.canOperate(comms.state.phones[id])) { app.toast('📱 Este celular não é seu.', 'info'); return; }
        comms.phone.open(id, 'home');
      },
    });
  };
  registerKinds();
  queueMicrotask(registerKinds);
  st.once('load', registerKinds);

  // objetos no mapa: duplo clique / E
  async function usePhoneProp(e) {
    const pid = e.comms?.phoneId;
    const p = pid && comms.state.phones[pid];
    if (p && comms.state.canOperate(p)) return comms.phone.open(p.id, 'home');
    if (!st.isGM) return app.toast(p ? '📱 Este celular não é seu.' : '📱 Celular sem dono — o mestre precisa vinculá-lo.', 'info');
    return linkPhoneProp(e);
  }
  async function linkPhoneProp(e) {
    const phones = Object.values(comms.state.phones);
    const sel = h('select', h('option', { value: '__new' }, '➕ Criar um celular novo'), phones.map(p => h('option', { value: p.id, selected: p.id === e.comms?.phoneId }, `${p.name} · ${p.number}`)));
    const ok = await modal({ title: '📱 Este objeto é o celular…', content: sel, buttons: [{ label: 'Cancelar', value: false }, { label: 'Vincular', primary: true, value: true }] });
    if (!ok) return;
    let id = sel.value;
    if (id === '__new') id = (await comms.state.savePhone({ name: e.name || 'Celular', npc: true }).catch(err => { app.toast(err.message, 'error'); return {}; })).id;
    if (id) st.updateEntity(e.id, { comms: { ...(e.comms || {}), type: 'phone', phoneId: id } }).catch(err => app.toast(err.message, 'error'));
  }
  app.defaultActions.push(e => {
    if (isRadioProp(e)) return () => { comms.radio.active = { entityId: e.id, itemId: null }; comms.radio.open(true); };
    if (isPhoneProp(e)) return () => usePhoneProp(e);
    if (e?.kind === 'signal' && st.isGM) return () => openSignalEditor(app, e.id);
    return null;
  });
  app.interactLabelProviders?.push(e => (isRadioProp(e) ? 'Usar o rádio' : isPhoneProp(e) ? 'Usar o celular' : null));

  // botão direito
  app.contextMenuProviders.push(({ entity: e }) => {
    if (!e) return null;
    const gm = st.isGM;
    const out = [];
    if (e.kind === 'reverb' && gm) out.push({ icon: '🗣️', label: 'Eco da voz nesta zona…', action: () => openVoiceZoneEditor(app, e.id) });
    if (e.kind === 'signal' && gm) out.push({ icon: '📶', label: 'Editar zona de sinal…', action: () => openSignalEditor(app, e.id) });
    if (isRadioProp(e)) out.push({ icon: '📻', label: 'Usar o rádio', action: () => { comms.radio.active = { entityId: e.id, itemId: null }; comms.radio.open(true); } });
    if (isPhoneProp(e)) {
      out.push({ icon: '📱', label: 'Usar o celular', action: () => usePhoneProp(e) });
      if (gm) out.push({ icon: '🔗', label: 'Vincular a um celular…', action: () => linkPhoneProp(e) });
    }
    if (e.kind === 'token' && gm) {
      const as = comms.state.speakAs[st.user.id] === e.id;
      out.push({ icon: '🗣️', label: as ? 'Parar de falar por este token' : 'Falar por este token (voz sai dele)', action: () => comms.state.speakAsToken(as ? null : e.id).catch(err => app.toast(err.message, 'error')) });
    }
    return out;
  });
}
