// Interface dos filtros de voz (V5): linha por pessoa (efeito pronto, ajuste fino, trava do mestre),
// editor com controles deslizantes que valem na hora e "ouvir minha voz" para testar o microfone/filtro.
import { h, modal } from '../ui/dom.js';
import { VOICE_FX_PRESETS, VOICE_FX_FIELDS, resolveVoiceFx } from './voiceChanger.js';

const fmt = v => (Math.abs(v) >= 100 ? Math.round(v) : +(+v).toFixed(2));

/** Posso mudar o filtro desta pessoa? (mestre: todos; jogador: o próprio, se liberado e não travado) */
export function canEditVoiceFx(app, userId) {
  const cs = app.comms?.state;
  if (!cs) return false;
  if (app.store.isGM) return true;
  return userId === app.store.user?.id && !!cs.config.playersVoiceFx && !cs.voiceFx[userId]?.locked;
}

export function voiceFxRow(app, user) {
  const cs = app.comms.state;
  const gm = app.store.isGM;
  const fx = cs.voiceFx[user.id] || null;
  const locked = !!fx?.locked;
  const can = canEditVoiceFx(app, user.id);
  const err = e => app.toast(e.message, 'error');
  const keep = gm && locked ? { locked: true } : {};
  const cur = fx?.preset || 'none';
  const sel = h('select', {
    disabled: !can,
    onchange: e => { const p = e.target.value; cs.setVoiceFx(user.id, p === 'none' && !keep.locked ? null : { preset: p, ...keep }).catch(err); },
  },
  Object.entries(VOICE_FX_PRESETS).map(([k, v]) => h('option', { value: k, selected: cur === k }, v.label)),
  cur === 'custom' ? h('option', { value: 'custom', selected: true }, '🎛️ Personalizado') : null);
  return h('div.vfx-row',
    h('span.vfx-name', user.name),
    sel,
    h('button.mini', { title: 'Ajuste fino (tom, robô, distorção, eco…)', disabled: !can, onclick: () => openVoiceFxEditor(app, user.id) }, '⚙️'),
    gm ? h('button.mini', { title: locked ? 'Travado: o jogador não pode trocar. Clique para destravar.' : 'Destravado. Clique para travar (o jogador não troca o próprio filtro).', onclick: () => cs.setVoiceFx(user.id, { ...(fx || { preset: 'none' }), locked: !locked }).catch(err) }, locked ? '🔒' : '🔓') : null,
  );
}

export async function openVoiceFxEditor(app, userId) {
  const cs = app.comms.state;
  const saved = cs.voiceFx[userId] || null;
  const vals = resolveVoiceFx(saved);
  const locked = app.store.isGM && !!saved?.locked;
  let t = null;
  const push = () => {
    clearTimeout(t);
    t = setTimeout(() => cs.setVoiceFx(userId, { preset: 'custom', ...vals, ...(locked ? { locked: true } : {}) }).catch(e => app.toast(e.message, 'error')), 200);
  };
  const outs = {}, inputs = {};
  const rows = VOICE_FX_FIELDS.map(([k, label, a, b, step]) => {
    outs[k] = h('b', String(fmt(vals[k])));
    inputs[k] = h('input', { type: 'range', min: a, max: b, step, value: vals[k], oninput: e => { vals[k] = +e.target.value; outs[k].textContent = String(fmt(vals[k])); push(); } });
    return h('label.form-row', h('span.form-label', label, ': ', outs[k]), inputs[k]);
  });
  const presets = h('div.vfx-presets', Object.entries(VOICE_FX_PRESETS).map(([k, v]) => h('button.mini', {
    onclick: () => {
      Object.assign(vals, resolveVoiceFx({ preset: k }));
      for (const [f] of VOICE_FX_FIELDS) { inputs[f].value = vals[f]; outs[f].textContent = String(fmt(vals[f])); }
      push();
    },
  }, v.label)));
  const mine = userId === app.store.user?.id;
  await modal({
    title: `🎛️ Filtro de voz — ${app.store.userName?.(userId) || app.store.state.users[userId]?.name || ''}`,
    content: h('div.vfx-editor',
      h('div.hint', 'Vale na hora para todos que ouvem essa pessoa (voz direta, rádio, celular e relé).'),
      presets, ...rows,
      mine ? monitorButton(app) : h('div.hint', 'Peça para a pessoa falar enquanto você ajusta.')),
    buttons: [{ label: 'Fechar', primary: true, value: true }],
  });
}

/** Botão "ouvir minha voz" (retorno do próprio microfone já com filtro; use fone de ouvido). */
export function monitorButton(app) {
  const btn = h('button.mini', { onclick: () => { toggleMonitor(app); paint(); } });
  const paint = () => { btn.textContent = app.comms?._monitor ? '🔇 Parar de me ouvir' : '🎧 Ouvir minha voz (use fone)'; };
  paint();
  return btn;
}

/** V8 (1.5a): dica do microfone para os Ajustes (o que a página NÃO controla: modo "comunicação" do Windows e Bluetooth). */
export function micTipHint() {
  return h('div.hint', { title: 'Sobre áudio picotado/baixo depois de ligar o microfone' },
    '🎧 Áudio baixo ou chiando depois de ligar o microfone? No Windows: Configurações → Sistema → Som → Mais configurações de som → aba "Comunicações" → "Não fazer nada". ' +
    'Em fone Bluetooth, o microfone troca o fone para o modo de telefone (qualidade baixa): prefira microfone embutido/USB ou um fone com cabo.');
}

/** Desliga o retorno da própria voz e solta TODOS os nós (nada fica preso a uma captura morta). */
function dropMonitor(c) {
  const m = c?._monitor;
  if (!m) return;
  for (const n of m) { try { n.disconnect(); } catch { /* ignora */ } }
  const t = m.track;
  if (t) { try { t.removeEventListener('ended', m.onEnd); } catch { /* ignora */ } }
  c._monitor = null;
}

/**
 * "Ouvir minha voz": desligado por padrão, só liga a pedido. V8 (1.5a): a captura e o retorno ficam no MESMO AudioContext;
 * o retorno desliga sozinho quando a captura acaba (mic desligado/trocado) e mostra o aviso "use fone" (sem fone, o
 * alto-falante volta para o microfone e vira microfonia).
 */
export function toggleMonitor(app, force) {
  const c = app.comms;
  if (!c) return false;
  const on = force ?? !c._monitor;
  dropMonitor(c);
  if (!on) return false;
  const A = app.audio, ctx = A?.ctx, s = app.rtc?.localStream;
  const tr = s?.getAudioTracks?.()[0];
  if (!ctx || !s || !tr || tr.readyState === 'ended') { app.toast('Ligue o microfone primeiro.', 'info'); return false; }
  const src = ctx.createMediaStreamSource(s);
  const g = ctx.createGain(); g.gain.value = 0.7;
  src.connect(g); g.connect(A.buses.voice);
  const m = [src, g];
  m.track = tr;
  m.onEnd = () => { if (c._monitor === m) dropMonitor(c); };
  tr.addEventListener('ended', m.onEnd);
  c._monitor = m;
  guardMonitor(app);
  app.toast('🎧 Use fone de ouvido: sem fone, o som do alto-falante volta para o microfone (microfonia/chiado).', 'info');
  A.resumeNow?.();
  return true;
}

/** Garante (1×) que o retorno da voz desliga sozinho quando o microfone para ou troca de dispositivo. */
export function guardMonitor(app) {
  if (!app.rtc || app.rtc._monitorGuard) return;
  app.rtc._monitorGuard = true;
  const off = () => { if (app.comms?._monitor) toggleMonitor(app, false); };
  app.rtc.on('mic.stopped', off);
  app.rtc.on('mic', on => { if (!on) off(); });
}
