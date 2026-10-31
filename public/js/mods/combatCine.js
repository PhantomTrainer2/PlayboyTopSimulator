// V5, pedido 14 — início e fim de combate com animação e som, como em Fire Emblem (Fortune's Weave):
//  • "INÍCIO DE COMBATE": faixas diagonais entram, letreiro dourado carimba letra a letra, brilho atravessa, sai.
//  • Som do início: fanfarra / tambores de guerra / gongo / lâmina (sintetizados) ou arquivo importado do computador.
//  • Música durante o combate (opcional, arquivo): troca a trilha principal e volta a anterior no fim.
//  • Fim: "VITÓRIA!" quando todos os hostis caem (detecção automática pelo host de automação do mestre) ou
//    "FIM DO COMBATE" quando o mestre encerra — com som de vitória/sino ou arquivo; "sem som" também.
//  • Faixa "RODADA N" opcional a cada rodada.
// Configuração do mestre em room.state.combat.settings.cine (combat.update → servidor exige mestre e sincroniza).
// Cada cliente toca a animação/som localmente quando recebe a transição do combate (todos ao mesmo tempo).
import { h, clear } from '../ui/dom.js';
import { deepClone } from '../core/util.js';

const DEF = {
  enabled: true, theme: 'gold', startText: 'INÍCIO DE COMBATE', startSub: '', startSound: 'fanfare', startUrl: '', startName: '',
  endSound: 'victory', endUrl: '', endName: '', victoryText: 'VITÓRIA!', endText: 'FIM DO COMBATE', autoVictory: true,
  musicUrl: '', musicName: '', musicVolume: 0.6, volume: 0.85, roundBanner: false, maxSec: 20,
};
const START_SOUNDS = [['fanfare', '🎺 Fanfarra heroica'], ['drums', '🥁 Tambores de guerra'], ['gong', '🔔 Gongo'], ['blade', '⚔️ Lâmina desembainhando'], ['file', '📁 Arquivo importado'], ['none', '🔇 Sem som']];
const END_SOUNDS = [['victory', '🎺 Fanfarra de vitória'], ['calm', '🔔 Sino calmo'], ['gong', '🔔 Gongo'], ['file', '📁 Arquivo importado'], ['none', '🔇 Sem som']];
const THEMES = [['gold', 'Dourado'], ['crimson', 'Carmesim'], ['azure', 'Azul'], ['jade', 'Jade'], ['violet', 'Violeta']];

export function install(app) {
  injectStyle();
  const st = app.store;
  const cfg = () => ({ ...DEF, ...(st.state?.combat?.settings?.cine || {}) });
  let current = null; // som de arquivo tocando (para cortar no fim)

  // ------------------------------------------------------------ transições do combate (todos os clientes)
  st.on('combat', (c, prev) => {
    if (!c || !prev) return;
    const on = x => !!(x?.active || x?.awaitingInitiative);
    const k = cfg();
    if (on(c) && !on(prev) && (c.combatants || []).length) {
      play(app, 'start', k);
      if (st.isAutomationHost) startMusic(app, k);
    } else if (c.victoryAt && c.victoryAt !== prev.victoryAt && on(c)) {
      play(app, 'victory', k);
      if (st.isAutomationHost) restoreMusic(app);
    } else if (!on(c) && on(prev)) {
      if (!prev.victoryAt) play(app, 'end', k);
      if (st.isAutomationHost) restoreMusic(app);
    } else if (k.roundBanner && c.active && prev.active && c.round > (prev.round || 0) && c.round > 1) {
      banner(k, `RODADA ${c.round}`, '', 'round');
    }
  });

  function play(app, kind, k, local = false) {
    if (kind === 'start') {
      const n = (st.state?.combat?.combatants || []).filter(cb => !cb.hidden).length;
      if (k.enabled) banner(k, k.startText || DEF.startText, k.startSub || (n ? `${n} combatentes` : ''), 'start');
      sound(k.startSound, k.startUrl, k, 'start');
    } else {
      const text = kind === 'victory' ? k.victoryText || DEF.victoryText : k.endText || DEF.endText;
      if (k.enabled) banner(k, text, kind === 'victory' ? 'Todos os inimigos foram derrotados' : '', kind);
      stopCurrent(0.6);
      sound(k.endSound, k.endUrl, k, kind);
    }
  }

  function sound(id, url, k, kind) {
    const vol = Math.max(0, Math.min(1.5, +k.volume || 0));
    if (!id || id === 'none' || vol <= 0) return;
    if (id === 'file') { if (url) playFile(url, vol, kind === 'start' ? +k.maxSec || 20 : 40); return; }
    try { app.audio.unlock?.(); synth(app.audio, id, vol); } catch (err) { console.warn('[combate] som', err); }
  }

  /** Arquivo importado: tocado pelo motor de áudio (barramento Música) com corte suave depois de maxSec. */
  function playFile(url, vol, maxSec) {
    const au = app.audio;
    stopCurrent(0.3);
    if (!au?.ctx || typeof au._loadBuffer !== 'function' || typeof au.oneShotOutput !== 'function') { au?.playOneShot?.(url, { volume: vol, bus: 'music' }); return; }
    au._loadBuffer(url).then(buf => {
      if (!buf || au.ctx.state !== 'running') return;
      const out = au.oneShotOutput({ volume: vol, bus: 'music' });
      const g = au.ctx.createGain();
      g.connect(out.node);
      const src = au.ctx.createBufferSource();
      src.buffer = buf; src.connect(g); src.start();
      const len = Math.min(buf.duration, maxSec);
      if (buf.duration > maxSec) { g.gain.setValueAtTime(1, au.ctx.currentTime + len - 1.5); g.gain.linearRampToValueAtTime(0.0001, au.ctx.currentTime + len); src.stop(au.ctx.currentTime + len + 0.05); }
      out.done(len);
      current = { src, g, ctx: au.ctx };
      src.onended = () => { if (current?.src === src) current = null; };
    }).catch(err => console.warn('[combate] arquivo de som', err));
  }
  function stopCurrent(fade = 0.5) {
    if (!current) return;
    const { src, g, ctx } = current;
    current = null;
    try { g.gain.cancelScheduledValues(ctx.currentTime); g.gain.setValueAtTime(g.gain.value, ctx.currentTime); g.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + fade); src.stop(ctx.currentTime + fade + 0.05); } catch { }
  }

  // ------------------------------------------------------------ música durante o combate (host do mestre)
  function startMusic(app, k) {
    if (!k.musicUrl) return;
    const a = st.state.audio || {};
    const changes = { bgm: { url: k.musicUrl, name: k.musicName || 'Música de combate', playing: true, startedAt: app.socket.serverNow(), offset: 0, volume: +k.musicVolume || 0.6, loop: true, combat: true } };
    if (!a.bgm?.combat) changes.combatPrev = a.bgm ? deepClone(a.bgm) : { none: true };
    app.socket.request('audio.update', { changes }).catch(err => app.toast(err.message, 'error'));
  }
  function restoreMusic(app) {
    const a = st.state.audio || {};
    if (!a.combatPrev && !a.bgm?.combat) return;
    const prev = a.combatPrev;
    const bgm = prev && !prev.none ? { ...prev, startedAt: app.socket.serverNow(), offset: prev.offset || 0 } : null;
    app.socket.request('audio.update', { changes: { bgm, combatPrev: null } }).catch(err => app.toast(err.message, 'error'));
  }

  // ------------------------------------------------------------ vitória automática (só o host de automação)
  let vt = null;
  const checkVictory = () => {
    clearTimeout(vt);
    vt = setTimeout(() => {
      const c = st.state?.combat;
      if (!st.isAutomationHost || !c?.active || c.victoryAt || !cfg().autoVictory) return;
      const hostile = (c.combatants || []).map(cb => ({ cb, e: cb.tokenId ? st.entity(cb.tokenId, st.state.activeSceneId) : null })).filter(x => x.e?.disposition === 'hostile');
      if (!hostile.length) return;
      if (hostile.every(({ cb, e }) => cb.defeated || e.pose === 'dead' || e.dead === true || app.scenes.isDead?.(e))) app.socket.request('combat.update', { changes: { victoryAt: Date.now() } }).catch(() => { });
    }, 500);
  };
  st.on('combat', checkVictory);
  st.on('actor.updated', checkVictory);
  app.scenes.on('entity.changed', e => { if (e?.kind === 'token' && st.state?.combat?.active) checkVictory(); });

  // ------------------------------------------------------------ configuração (aba ⚔️, só o mestre)
  // o painel ⚔️ é redesenhado a cada mudança de token/ficha: com a mesma configuração devolvemos a MESMA seção
  // (o texto digitado não se perde) e devolvemos o foco ao campo que estava em uso
  let open = false, lastBox = null, lastKey = '', lastFocus = null;
  (app.combatPanelSections ||= []).push((el, { gm }) => {
    if (!gm) return null;
    const k = cfg();
    const key = JSON.stringify(k);
    if (lastBox && key === lastKey) {
      const f = lastFocus;
      if (f && lastBox.contains(f)) queueMicrotask(() => { try { const n = f.selectionStart; f.focus(); if (n != null) f.setSelectionRange(n, n); } catch { } });
      return lastBox;
    }
    lastKey = key;
    const save = changes => app.combat.setSettings({ cine: { ...cfg(), ...changes } }).catch(err => app.toast(err.message, 'error'));
    const box = h('details.combat-settings.cc-settings', { open, ontoggle: e => { open = e.target.open; } }, h('summary', '🎬 Início e fim de combate (animação e sons)'));
    const row = (label, input) => h('label.form-row', h('span.form-label', label), input);
    const text = (key, ph) => h('input', { type: 'text', value: k[key] || '', placeholder: ph, maxLength: 40, onchange: e => save({ [key]: e.target.value.trim() }) });
    const select = (key, opts) => h('select', { onchange: e => save({ [key]: e.target.value }) }, opts.map(([v, l]) => h('option', { value: v, selected: k[key] === v }, l)));
    const fileRow = (urlKey, nameKey, soundKey, label) => {
      const name = h('span.cc-file', k[urlKey] ? '🎵 ' + (k[nameKey] || 'arquivo') : 'nenhum arquivo');
      const input = h('input', { type: 'file', accept: 'audio/*', style: { display: 'none' }, onchange: async e => {
        const f = e.target.files?.[0]; if (!f) return;
        try { app.toast(`Enviando ${f.name}…`, 'info', 2000); const a = await upload(app, f); save({ [urlKey]: a.url, [nameKey]: a.name || f.name, ...(soundKey ? { [soundKey]: 'file' } : {}) }); } catch (err) { app.toast('Falha ao enviar: ' + err.message, 'error'); }
      } });
      return h('div.cc-filerow', h('span.form-label', label), name, input,
        h('button.mini', { title: 'Importar um arquivo de áudio do computador (MP3, OGG, WAV…)', onclick: () => input.click() }, '📁 Importar'),
        h('button.mini', { title: 'Escolher um áudio já enviado (Biblioteca)', onclick: async () => { const { pickAssetDialog } = await import('../ui/panels/libraryPanel.js'); const url = await pickAssetDialog(app, 'audio'); if (url === '') save({ [urlKey]: '', [nameKey]: '' }); else if (url) { const as = st.state.assets.find(x => x.url === url); save({ [urlKey]: url, [nameKey]: as?.name || 'arquivo', ...(soundKey ? { [soundKey]: 'file' } : {}) }); } } }, '🗂️'),
        k[urlKey] ? h('button.mini', { title: 'Tirar o arquivo', onclick: () => save({ [urlKey]: '', [nameKey]: '', ...(soundKey && k[soundKey] === 'file' ? { [soundKey]: 'none' } : {}) }) }, '✕') : null);
    };
    const vol = (key, label, max = 1) => {
      const out = h('span.range-val', Math.round((+k[key] || 0) * 100) + '%');
      return row(label, h('div.range-wrap', h('input', { type: 'range', min: 0, max, step: 0.05, value: +k[key] || 0, oninput: e => { out.textContent = Math.round(e.target.value * 100) + '%'; }, onchange: e => save({ [key]: +e.target.value }) }), out));
    };
    box.append(
      h('label.check-row', h('input', { type: 'checkbox', checked: k.enabled, onchange: e => save({ enabled: e.target.checked }) }), 'Animação na tela (para todos)'),
      row('Texto do início', text('startText', DEF.startText)),
      row('Subtítulo', text('startSub', 'automático: nº de combatentes')),
      row('Cor', select('theme', THEMES)),
      row('Som do início', select('startSound', START_SOUNDS)),
      fileRow('startUrl', 'startName', 'startSound', 'Arquivo do início'),
      row('Tocar o arquivo até (s)', h('input', { type: 'number', min: 3, max: 600, value: k.maxSec, onchange: e => save({ maxSec: Math.max(3, Math.min(600, +e.target.value || 20)) }) })),
      fileRow('musicUrl', 'musicName', null, 'Música durante o combate'),
      vol('musicVolume', 'Volume da música'),
      h('div.form-section', 'Fim do combate'),
      h('label.check-row', h('input', { type: 'checkbox', checked: k.autoVictory, onchange: e => save({ autoVictory: e.target.checked }) }), 'Vitória automática quando todos os hostis forem derrotados'),
      row('Texto da vitória', text('victoryText', DEF.victoryText)),
      row('Texto do fim', text('endText', DEF.endText)),
      row('Som do fim/vitória', select('endSound', END_SOUNDS)),
      fileRow('endUrl', 'endName', 'endSound', 'Arquivo do fim'),
      vol('volume', 'Volume dos sons', 1.5),
      h('label.check-row', h('input', { type: 'checkbox', checked: k.roundBanner, onchange: e => save({ roundBanner: e.target.checked }) }), 'Faixa "RODADA N" a cada nova rodada'),
      h('div.panel-toolbar',
        h('button.mini', { title: 'Só para você', onclick: () => play(app, 'start', cfg(), true) }, '▶ Prévia do início'),
        h('button.mini', { title: 'Só para você', onclick: () => play(app, 'victory', cfg(), true) }, '▶ Prévia da vitória'),
        h('button.mini', { title: 'Só para você', onclick: () => play(app, 'end', cfg(), true) }, '▶ Prévia do fim')),
      h('div.hint', 'Todos veem e ouvem juntos quando o combate começa e termina. A música de combate substitui a trilha principal e a anterior volta no fim.'),
    );
    box.addEventListener('focusin', e => { lastFocus = e.target; });
    box.addEventListener('focusout', e => { const t = e.target; setTimeout(() => { if (lastFocus === t && t.isConnected && document.activeElement !== t) lastFocus = null; }, 0); });
    lastBox = box;
    return box;
  });

  app.combatCine = { play: (kind, local = true) => play(app, kind, cfg(), local), config: cfg, stop: () => stopCurrent(0.3) };
}

async function upload(app, file) {
  const res = await fetch(`/api/rooms/${app.store.state.id}/assets?name=${encodeURIComponent(file.name)}&folder=${encodeURIComponent('Combate')}`, { method: 'POST', headers: { 'x-session': app.session }, body: file });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || res.statusText);
  return j;
}

// ------------------------------------------------------------------ letreiro animado (DOM + CSS, ~3 s)
let live = null;
function banner(k, text, sub, kind) {
  live?.remove();
  const small = kind === 'round';
  const el = h('div.cc-cine.cc-' + (k.theme || 'gold') + '.cc-k-' + kind + (small ? '.cc-small' : ''),
    h('div.cc-shade'),
    h('div.cc-band.cc-band-a'), h('div.cc-band.cc-band-b'),
    h('div.cc-text',
      h('div.cc-line'),
      h('div.cc-main', [...String(text)].map((ch, i) => h('span', { style: { animationDelay: `${(0.18 + i * 0.035).toFixed(3)}s, ${(1.0 + i * 0.03).toFixed(3)}s` } }, ch === ' ' ? ' ' : ch))),
      sub ? h('div.cc-sub', sub) : null,
      h('div.cc-line')),
    h('div.cc-sparks', Array.from({ length: small ? 6 : 16 }, (_, i) => h('i', { style: { left: (8 + Math.random() * 84).toFixed(1) + '%', top: (35 + Math.random() * 30).toFixed(1) + '%', animationDelay: (0.25 + Math.random() * 0.9).toFixed(2) + 's' } }))));
  document.body.append(el);
  live = el;
  setTimeout(() => { el.remove(); if (live === el) live = null; }, small ? 2000 : 3300);
}

// ------------------------------------------------------------------ sons sintetizados (Web Audio, sem arquivos)
function synth(au, id, vol) {
  if (!au?.ctx || au.ctx.state !== 'running' || typeof au.oneShotOutput !== 'function') return;
  const ctx = au.ctx, out = au.oneShotOutput({ volume: vol, bus: 'music' });
  const t0 = ctx.currentTime + 0.03;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(out.node);
  const env = (t, a, peak, d, dest = comp) => { const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); g.connect(dest); return g; };
  const osc = (type, f, t, dur, dest, detune = 0) => { const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = detune; o.connect(dest); o.start(t); o.stop(t + dur + 0.05); return o; };
  const lp = (f, dest, q = 0.7) => { const b = ctx.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = f; b.Q.value = q; b.connect(dest); return b; };
  let nb = null;
  const noise = (t, dur, dest) => { if (!nb) { nb = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } const s = ctx.createBufferSource(); s.buffer = nb; s.loop = true; s.connect(dest); s.start(t); s.stop(t + dur); return s; };
  const N = m => 440 * Math.pow(2, (m - 69) / 12); // nota MIDI → Hz
  // metal "brass": 3 serras desafinadas num passa-baixas que abre e fecha
  const brass = (m, t, dur, peak = 0.22) => {
    const g = env(t, 0.04, peak, dur);
    const f = lp(600, g, 2); f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(3200, t + 0.08); f.frequency.exponentialRampToValueAtTime(900, t + dur);
    for (const d of [-7, 0, 7]) osc('sawtooth', N(m), t, dur + 0.1, f, d);
  };
  const timp = (t, f = 70, peak = 0.9) => { const g = env(t, 0.005, peak, 0.9); const o = osc('sine', f, t, 1, g); o.frequency.exponentialRampToValueAtTime(f * 0.6, t + 0.6); noise(t, 0.08, env(t, 0.002, 0.25, 0.08, lp(900, comp))); };
  const bell = (f, t, dur, peak = 0.25) => { for (const [r, a] of [[1, 1], [2.76, 0.5], [5.4, 0.25], [8.93, 0.12]]) osc('sine', f * r, t, dur, env(t, 0.005, peak * a, dur * (1.1 - r / 12))); };
  let dur = 2;
  switch (id) {
    case 'fanfare': // "ta-ta-TAAA": quinta, quinta, oitava + acorde maior + tímpanos
      brass(67, t0, 0.14); brass(67, t0 + 0.17, 0.14); brass(72, t0 + 0.34, 1.4, 0.26);
      brass(76, t0 + 0.34, 1.4, 0.16); brass(79, t0 + 0.34, 1.4, 0.13); brass(60, t0 + 0.34, 1.5, 0.18);
      timp(t0); timp(t0 + 0.17, 75, 0.6); timp(t0 + 0.34, 55, 1);
      noise(t0 + 0.34, 1.2, env(t0 + 0.34, 0.01, 0.06, 1.1, lp(6000, comp))); // prato
      dur = 2.2; break;
    case 'drums': // tambores de guerra acelerando e batida final
      [0, 0.42, 0.74, 0.98, 1.16, 1.3, 1.42].forEach((d, i) => timp(t0 + d, 58 + (i % 2) * 8, 0.55 + i * 0.06));
      timp(t0 + 1.62, 46, 1.2); noise(t0 + 1.62, 1.3, env(t0 + 1.62, 0.01, 0.12, 1.2, lp(3000, comp)));
      dur = 3.2; break;
    case 'gong':
      bell(110, t0, 4.5, 0.35); bell(166, t0 + 0.01, 3.5, 0.12); noise(t0, 0.3, env(t0, 0.005, 0.15, 0.3, lp(2000, comp)));
      dur = 4.8; break;
    case 'blade': { // whoosh subindo + "shiiing" metálico
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 3; bp.connect(env(t0, 0.25, 0.4, 0.35));
      bp.frequency.setValueAtTime(800, t0); bp.frequency.exponentialRampToValueAtTime(6000, t0 + 0.5); noise(t0, 0.7, bp);
      bell(2200, t0 + 0.42, 1.6, 0.12); bell(3100, t0 + 0.44, 1.3, 0.08);
      timp(t0 + 0.42, 90, 0.5); dur = 2.2; break;
    }
    case 'victory': // arpejo maior subindo + acorde final brilhante
      [[72, 0], [76, 0.13], [79, 0.26], [84, 0.39]].forEach(([m, d]) => { brass(m, t0 + d, 0.16, 0.18); osc('triangle', N(m + 12), t0 + d, 0.18, env(t0 + d, 0.01, 0.08, 0.16)); });
      for (const m of [72, 76, 79, 84]) brass(m, t0 + 0.6, 1.6, 0.13);
      brass(48, t0 + 0.6, 1.7, 0.2); timp(t0 + 0.6, 60, 1);
      for (const m of [84, 88, 91]) bell(N(m), t0 + 0.6, 1.8, 0.05);
      dur = 2.6; break;
    case 'calm':
      bell(N(76), t0, 2.4, 0.2); bell(N(71), t0 + 0.45, 2.8, 0.18); bell(N(64), t0 + 0.9, 3.2, 0.14);
      dur = 4.2; break;
    default: return;
  }
  out.done(dur + 0.5);
}

function injectStyle() {
  if (document.getElementById('cc-style')) return;
  const s = document.createElement('style');
  s.id = 'cc-style';
  s.textContent = `
.cc-cine { position: fixed; inset: 0; z-index: 8500; pointer-events: none; overflow: hidden; display: flex; align-items: center; justify-content: center; --c1: #ffe29a; --c2: #d4a017; --c3: #7a4b00; --band: rgba(16, 12, 4, .82); --glow: rgba(255, 196, 64, .55); }
.cc-crimson { --c1: #ffd0c8; --c2: #e5484d; --c3: #5c0a0e; --band: rgba(22, 4, 6, .84); --glow: rgba(255, 70, 70, .5); }
.cc-azure { --c1: #d6f0ff; --c2: #3aa0ff; --c3: #0b2e5c; --band: rgba(3, 10, 22, .84); --glow: rgba(70, 160, 255, .5); }
.cc-jade { --c1: #d8ffe9; --c2: #2fbf71; --c3: #0b4a2a; --band: rgba(3, 18, 10, .84); --glow: rgba(60, 220, 140, .45); }
.cc-violet { --c1: #efe0ff; --c2: #a56bff; --c3: #3a1470; --band: rgba(12, 4, 22, .84); --glow: rgba(170, 110, 255, .5); }
.cc-shade { position: absolute; inset: 0; background: radial-gradient(ellipse at center, rgba(0,0,0,.15), rgba(0,0,0,.55)); animation: cc-fade 3.3s ease both; }
.cc-band { position: absolute; left: -20%; right: -20%; top: 50%; height: 170px; margin-top: -85px; background: var(--band); transform: skewY(-4deg); box-shadow: 0 0 40px rgba(0,0,0,.6); border-top: 2px solid var(--c2); border-bottom: 2px solid var(--c2); animation: cc-band-a 3.3s cubic-bezier(.2,.8,.2,1) both; }
.cc-band-b { height: 8px; margin-top: 96px; background: linear-gradient(90deg, transparent, var(--c2), var(--c1), var(--c2), transparent); border: 0; transform: skewY(-4deg); animation-name: cc-band-b; opacity: .9; }
.cc-text { position: relative; text-align: center; transform: skewY(-4deg); animation: cc-out 3.3s ease both; }
.cc-main { font: italic 900 clamp(38px, 6.4vw, 92px)/1.1 Georgia, 'Times New Roman', serif; letter-spacing: .06em; white-space: nowrap; position: relative;
  filter: drop-shadow(0 3px 0 rgba(0,0,0,.65)) drop-shadow(0 0 18px var(--glow)); }
/* o degradê vai em cada letra (letras animadas não entram no background-clip do pai) */
.cc-main span { display: inline-block; opacity: 0; animation: cc-stamp .38s cubic-bezier(.2,1.4,.4,1) both, cc-glint .45s ease-in-out;
  background: linear-gradient(180deg, var(--c1) 10%, var(--c2) 55%, var(--c3) 100%); -webkit-background-clip: text; background-clip: text; color: transparent; }
.cc-sub { margin-top: 10px; font: 600 clamp(13px, 1.4vw, 19px) Inter, system-ui, sans-serif; letter-spacing: .32em; text-transform: uppercase; color: var(--c1); text-shadow: 0 2px 6px #000; animation: cc-sub 3.3s ease both; }
.cc-line { height: 2px; margin: 10px auto; width: min(60vw, 720px); background: linear-gradient(90deg, transparent, var(--c2), var(--c1), var(--c2), transparent); animation: cc-line 3.3s ease both; }
.cc-sparks i { position: absolute; width: 6px; height: 6px; border-radius: 50%; background: var(--c1); box-shadow: 0 0 10px var(--c2), 0 0 20px var(--glow); opacity: 0; animation: cc-spark 1.6s ease-out both; }
.cc-small .cc-band { height: 90px; margin-top: -45px; }
.cc-small .cc-band-b { height: 5px; margin-top: 52px; }
.cc-small .cc-main { font-size: clamp(26px, 3.6vw, 52px); }
.cc-small .cc-shade { display: none; }
.cc-small .cc-band, .cc-small .cc-text, .cc-small .cc-line { animation-duration: 2s; }
@keyframes cc-fade { 0% { opacity: 0; } 12%, 80% { opacity: 1; } 100% { opacity: 0; } }
@keyframes cc-band-a { 0% { transform: skewY(-4deg) translateX(-110%); } 14%, 78% { transform: skewY(-4deg) translateX(0); } 100% { transform: skewY(-4deg) translateX(110%); } }
@keyframes cc-band-b { 0% { transform: skewY(-4deg) translateX(110%); } 18%, 76% { transform: skewY(-4deg) translateX(0); } 100% { transform: skewY(-4deg) translateX(-110%); } }
@keyframes cc-stamp { 0% { opacity: 0; transform: translateY(-40px) scale(2.2) rotate(-6deg); filter: blur(6px); } 100% { opacity: 1; transform: none; filter: none; } }
@keyframes cc-glint { 50% { filter: brightness(2.1); } }
@keyframes cc-out { 0%, 78% { opacity: 1; transform: skewY(-4deg) translateX(0); } 100% { opacity: 0; transform: skewY(-4deg) translateX(18%); } }
@keyframes cc-sub { 0%, 22% { opacity: 0; letter-spacing: .9em; } 36%, 78% { opacity: 1; letter-spacing: .32em; } 100% { opacity: 0; } }
@keyframes cc-line { 0%, 15% { transform: scaleX(0); } 30%, 80% { transform: scaleX(1); } 100% { transform: scaleX(0); opacity: 0; } }
@keyframes cc-spark { 0% { opacity: 0; transform: translateY(0) scale(.4); } 20% { opacity: 1; } 100% { opacity: 0; transform: translateY(-90px) scale(1.2); } }
.cc-settings .cc-filerow { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; margin: 4px 0; }
.cc-settings .cc-file { flex: 1; min-width: 80px; font-size: 12px; color: var(--text-dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
`;
  document.head.append(s);
}
