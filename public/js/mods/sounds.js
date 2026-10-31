// V5 (pedidos 2 e 42) — Sons da mesa editáveis pelo mestre.
// Todo som do tabuleiro tem um id no registro (sounds/catalog.js): portas por tipo, móveis, gerador e
// disjuntor, chuva, vento, trovão, raio, fogo, armas, passos por piso, água, itens, rádio/celular, veículos,
// sangue e todos os sons das classes e de cada habilidade. O mestre pode, por id: importar um arquivo de áudio
// (ou escolher um da Biblioteca, ou "outro som do jogo"), mudar volume e tom/velocidade, silenciar, ouvir a
// prévia e voltar ao original. Salvo na mesa (room.state.sounds, servidor valida: só o mestre grava) e
// sincronizado para todos; o motor de áudio (engine/audio.js, sfx*) aplica nos pontos que tocam som.
// Interface: aba "🔊 Sons" (mestre: categorias, busca, prévia), "🔊 Sons deste objeto…" no menu do botão
// direito (porta, janela, gerador, móvel, veículo; no chão: clima) e os sons das habilidades na aba 🎭 Classes.
import { h, clear, openWindow, getWindow } from '../ui/dom.js';
import { SOUND_CATS, SOUND_DEFS, SOUND_BY_ID, GAME_SOUNDS, abilitySoundId } from '../sounds/catalog.js';
import { pickAssetDialog } from '../ui/panels/libraryPanel.js';
import { playG, loopUrl } from '../build/sounds.js';
import { doorTypeOf } from '../build/doorTypes.js';
import { playClassSound, isClassSynth } from '../classes/sound.js';
import { playWeaponSound } from '../engine/weapons.js';
import { playWaterSound } from '../water/sounds.js';
import { playItemSound } from '../items/sounds.js';
import { radioClick, ringOnce, ringback, beep, buzz } from '../comms/sounds.js';
import { playSplat, playDismember, playPool, playIgnite, playHiss, playBoom, playCreak, FireSounds } from '../destruction/sounds.js';
import { synth as actionSynth } from '../actions/util.js';
import { playLayerAt } from '../actions/footsteps.js';
import { ENGINES, createEngineVoice } from '../vehicles/sound.js';

const AUDIO_EXT = /\.(mp3|ogg|oga|wav|flac|m4a|aac|opus|weba|webm)$/i;
const ACCEPT = 'audio/*,.mp3,.ogg,.oga,.wav,.flac,.m4a,.aac,.opus';
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const RELOAD_BASE = { pistol: 'pistola', revolver: 'revolver', rifle: 'fuzil', shotgun: 'escopeta', sniper: 'sniper', bow: 'arco', crossbow: 'besta', launcher: 'bazuca', throwable: 'granada' };
const DESTR = { splat: playSplat, dismember: playDismember, pool: playPool, ignite: playIgnite, hiss: playHiss, boom: playBoom, creak: playCreak };
const COMMS = { 'radio-press': a => radioClick(a, 'press'), 'radio-release': a => radioClick(a, 'release'), 'radio-nosignal': a => radioClick(a, 'nosignal'), ring: a => ringOnce(a), ringback: a => ringback(a, 0.3), 'beep-msg': a => beep(a, 'msg'), 'beep-end': a => beep(a, 'end'), 'beep-busy': a => beep(a, 'busy'), buzz: a => buzz(a) };

const CSS = `
.sfx-panel{display:flex;flex-direction:column;gap:6px}
.sfx-bar{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.sfx-bar input[type=search]{flex:1;min-width:120px}
.sfx-info{font-size:11px;color:var(--text-dim)}
.sfx-cat>summary{cursor:pointer;font-weight:600;padding:4px 6px;border-radius:8px;background:var(--panel-2);border:1px solid var(--border);margin-top:4px}
.sfx-cat>summary .n{font-weight:400;font-size:11px;color:var(--text-dim)}
.sfx-cat>summary .mod{color:#ffd166;font-size:11px}
.sfx-sub{font-size:11px;font-weight:700;color:var(--accent-2);margin:6px 0 2px 4px;letter-spacing:.03em}
.sfx-row{display:flex;gap:4px;align-items:center;padding:3px 4px 3px 8px;border-radius:7px;font-size:12px}
.sfx-row:hover{background:var(--panel-3)}
.sfx-row .lb{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sfx-row .chip{font-size:10px;padding:0 6px;border-radius:999px;background:var(--panel-3);border:1px solid var(--border);white-space:nowrap;max-width:120px;overflow:hidden;text-overflow:ellipsis}
.sfx-row .chip.on{border-color:#ffd166;color:#ffd166}
.sfx-row .chip.mute{border-color:#e5484d;color:#ff8f93}
.sfx-ed{margin:2px 0 8px 8px;padding:7px 9px;border-radius:10px;background:var(--panel-2);border:1px solid var(--border);display:flex;flex-direction:column;gap:5px;font-size:12px}
.sfx-ed .src{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.sfx-ed .src b{max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sfx-ed .rowx{display:grid;grid-template-columns:110px 1fr 54px;gap:6px;align-items:center}
.sfx-ed .rowx output{text-align:right;font-variant-numeric:tabular-nums}
.sfx-ed .btns{display:flex;gap:4px;flex-wrap:wrap}
.sfx-ed .hint{font-size:11px;color:var(--text-dim)}
.sfx-ed input[type=range]:disabled{opacity:.4}
.sfx-ed.dragover{outline:2px dashed var(--accent)}
.sfx-win .sfx-title{font-weight:600;margin:6px 0 2px}
`;

export function install(app) {
  const st = app.store;
  const audio = app.audio;
  if (!audio?.sfxDefine) { console.warn('[sons] motor de áudio sem registro de sons'); return; }
  if (!document.getElementById('sfx-style')) document.head.appendChild(h('style#sfx-style', CSS));

  // ---------------------------------------------------------------- registro → motor
  const hooks = [];
  for (const d of SOUND_DEFS) for (const [ns, key] of d.hooks) hooks.push({ id: d.id, ns, key });
  audio.sfxDefine(hooks);
  // "outro som do jogo" que o motor não sintetiza (sons das classes)
  audio.sfxFallback = (name, o) => { if (isClassSynth(name)) playClassSound(app, name, { position: o.position || null, volume: o.volume ?? 1, rate: o.rate || 1, raw: true }); };
  // motor de veículo trocado por um arquivo em loop (o tom acompanha a rotação) — gancho em vehicles/audio.js
  audio.sfxEngineVoice = (ctx, dest, kind) => engineVoice(audio, ctx, dest, kind);

  const listeners = new Set();
  const emit = () => { for (const fn of [...listeners]) { try { fn(); } catch (err) { console.warn('[sons]', err); } } };
  let motorSig = '';
  const apply = () => {
    const map = st.state?.sounds || {};
    // arquivos grandes (> 1,5 MB) não são decodificados de antemão: só no 1º uso (memória dos jogadores)
    const sizes = new Map((st.state?.assets || []).map(a => [a.url, a.size || 0]));
    const enriched = {};
    for (const [id, r] of Object.entries(map)) enriched[id] = r?.url && sizes.get(r.url) > 1.5e6 ? { ...r, big: true } : r;
    audio.sfxSet(enriched);
    // motores dos veículos: refaz as vozes se algum motor mudou (as outras trocas valem no próximo som)
    const sig = JSON.stringify(Object.entries(map).filter(([id]) => id.startsWith('veiculo.motor.')));
    if (sig !== motorSig) {
      motorSig = sig;
      const va = app.vehicles?.manager?.audio;
      if (va?.chains) for (const id of [...va.chains.keys()]) va.quiet(id);
    }
    emit();
  };
  if (st.state) apply();
  st.on('load', apply);
  app.socket.on?.('sounds', m => { if (st.state) st.state.sounds = m.sounds || {}; apply(); });
  // arquivo decodificado depois: os motores dos veículos que já tocam passam a usar o arquivo
  audio.onSfxChange(() => {
    const va = app.vehicles?.manager?.audio;
    if (!va?.chains || !motorSig || motorSig === '[]') return;
    for (const [id, c] of va.chains) if (c.eng && c.eng._sfxWaiting && audio.sfxBuffer(audio.sfxAt('motor', c.engKind))) va.quiet(id);
  });

  // raio: o estalo no clarão (sem arquivo não toca nada — o trovão perto já tem o estalo)
  app.engine?.on?.('lightning', ({ near } = {}) => {
    const rec = audio.sfxOf('clima.raio');
    if (rec) audio.sfxRoute(rec, { volume: near ? 1 : 0.55, indoor: true });
  });

  // ---------------------------------------------------------------- gravar (só mestre; servidor confere)
  const current = id => st.state?.sounds?.[id] || null;
  const timers = new Map();
  function save(id, rec) {
    if (!st.isGM) { app.toast('Só o mestre edita os sons da mesa.', 'error'); return Promise.resolve(); }
    const value = normalize(rec);
    // aplica na hora aqui (os sliders respondem sem esperar o servidor); o servidor difunde a versão final
    const map = { ...(st.state.sounds || {}) };
    if (value) map[id] = value; else delete map[id];
    st.state.sounds = map;
    apply();
    clearTimeout(timers.get(id));
    return new Promise(resolve => timers.set(id, setTimeout(() => {
      timers.delete(id);
      app.socket.request('sounds.set', { id, value }).catch(err => app.toast(err.message, 'error')).finally(resolve);
    }, 180)));
  }
  const patch = (id, ch) => save(id, { ...(current(id) || {}), ...ch });
  const reset = id => save(id, null);
  async function resetMany(ids) {
    if (!st.isGM) return;
    await app.socket.request('sounds.reset', ids ? { ids } : {}).catch(err => app.toast(err.message, 'error'));
  }

  async function importFile(id, file) {
    if (!file) return;
    if (!AUDIO_EXT.test(file.name) && !(file.type || '').startsWith('audio/')) { app.toast(`"${file.name}" não é um arquivo de áudio.`, 'error'); return; }
    try {
      app.toast(`Enviando ${file.name}…`, 'info', 1500);
      const res = await fetch(`/api/rooms/${st.state.id}/assets?name=${encodeURIComponent(file.name)}&folder=${encodeURIComponent('Sons da mesa')}`, { method: 'POST', headers: { 'x-session': app.session }, body: file });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || res.statusText);
      await patch(id, { url: j.url, name: cleanName(j.name || file.name), synth: null, mute: false });
      app.toast(`🔊 "${label(id)}" agora usa ${cleanName(file.name)}.`, 'ok');
    } catch (err) { app.toast(`Falha ao enviar ${file.name}: ${err.message}`, 'error'); }
  }
  function chooseFile(id) {
    const inp = h('input', { type: 'file', accept: ACCEPT, style: { display: 'none' }, onchange: () => { importFile(id, inp.files?.[0]); inp.remove(); } });
    document.body.appendChild(inp);
    inp.click();
  }
  async function fromLibrary(id) {
    const url = await pickAssetDialog(app, 'audio');
    if (!url) return;
    const as = st.state.assets.find(a => a.url === url);
    await patch(id, { url, name: cleanName(as?.name || url.split('/').pop()), synth: null, mute: false });
  }

  // ---------------------------------------------------------------- prévia (só para quem clicou)
  const listenerAt = (dx = 0) => { const L = audio._listenerPos || [0, 1.6, 0]; return [L[0] + dx, L[1], L[2]]; };
  let pvVoice = null;
  function preview(id, original = false) {
    if (!audio.unlocked) audio.unlock();
    const d = SOUND_BY_ID.get(id);
    if (!d) return;
    const run = fn => (original ? audio.sfxOriginal(fn) : fn());
    const rec = original ? null : audio.sfxOf(id);
    if (d.kind === 'ability') { run(() => app.classes?.preview?.(d.ab)); return; }
    if (d.pv === 'rain' || d.pv === 'wind' || d.pv === 'roof') {
      const prev = audio._weather ? { ...audio._weather } : { rain: 0, wind: 0 };
      const prevIn = audio._indoor;
      run(() => { audio.setWeatherSound({ rain: d.pv === 'wind' ? 0 : 1, wind: d.pv === 'wind' ? 1 : 0 }); if (d.pv === 'roof') audio.setIndoor(1); });
      clearTimeout(preview._wx);
      preview._wx = setTimeout(() => { audio.setWeatherSound(prev); audio.setIndoor(prevIn); }, 4000);
      return;
    }
    if (d.pv === 'gen') {
      const sid = '__sfx-pv-gen';
      audio.addSpot(sid, { url: loopUrl('gen-loop'), sid: original ? null : 'gerador.motor', position: listenerAt(1.5), loop: true, playing: true, volume: 0.7, refDistance: 1.5, maxDistance: 30 });
      setTimeout(() => audio.removeSpot(sid), 4000);
      return;
    }
    if (d.pv === 'fire') {
      const fs = new FireSounds(app, 1);
      const f = [{ id: 'pv', pos: listenerAt(1.5), size: 2 }];
      run(() => fs.sync(f));
      setTimeout(() => run(() => fs.sync(f)), 400);
      setTimeout(() => fs.clear(), 4500);
      return;
    }
    if (d.pv === 'engine') { previewEngine(d.hooks[0][1], original); return; }
    if (app.sfxPreviews?.[id]) { app.sfxPreviews[id](original, rec); return; } // V5 (O): sons de módulos com prévia própria
    const [ns, key] = d.hooks[0] || [];
    if (!ns) { // sons só com id (janela, raio): a prévia é o próprio arquivo ou o som de onde herda
      const base = { 'janela.abrir': 'door-open', 'janela.fechar': 'door-close', 'janela.quebrar': 'glass' }[id];
      if (rec) audio.sfxRoute(rec, { volume: 0.9, indoor: id === 'clima.raio' });
      else if (base) run(() => audio.playOneShot(base, { volume: 0.8 }));
      else app.toast('Sem som próprio: importe um arquivo para este som.', 'info');
      return;
    }
    run(() => playHook(ns, key, run));
  }
  function playHook(ns, key, run) {
    switch (ns) {
      case 'sfx': audio.playOneShot(key, { volume: 0.85 }); break;
      case 'g': playG(app, key, { volume: 0.9 }); break;
      case 'destr': DESTR[key]?.(app, null); break;
      case 'arma': playWeaponSound(app, key === 'dry' ? 'empty' : key, null, 0.8); break;
      case 'recarga': app.gunSounds?.reload?.({ base: RELOAD_BASE[key] || 'pistola', kind: key === 'bow' ? 'bow' : undefined }, null, { dur: 1.4 }); break;
      case 'passo': for (let i = 0; i < 4; i++) setTimeout(() => run(() => playLayerAt(app, listenerAt(0.4), key, 1.2)), i * 420); break;
      case 'acao': actionSynth(app, key, null, 1); break;
      case 'agua': playWaterSound(app, key, null, 0.9); break;
      case 'item': playItemSound(app, key, { volume: 0.8 }, key === 'click' ? true : undefined); break;
      case 'comms': COMMS[key]?.(app); break;
      case 'classe': playClassSound(app, key, { volume: 0.9 }); break;
      case 'veic': app.vehicles?.manager?.audio?.clip?.(key, listenerAt(1)); break;
      case 'buzina': {
        const va = app.vehicles?.manager?.audio;
        if (!va) break;
        va.horn('__sfx-pv', listenerAt(1), key, true);
        setTimeout(() => va.horn('__sfx-pv', null, null, false), 900);
        break;
      }
      default: break;
    }
  }
  function previewEngine(kind, original) {
    const ctx = audio.ctx;
    if (!ctx || ctx.state !== 'running') return;
    try { pvVoice?.dispose(); } catch { }
    const g = ctx.createGain(); g.gain.value = 0.9; g.connect(audio.buses.effects);
    const v = (original ? null : engineVoice(audio, ctx, g, kind)) || createEngineVoice(ctx, g, kind);
    pvVoice = v;
    const P = ENGINES[kind] || ENGINES.car4, t = ctx.currentTime;
    const d = v.starter(t + 0.05);
    // acelera e volta: ouve a rotação subindo
    v.set?.(P.idle * 2.4, 0.9, t + d + 0.3, 1, 0.5);
    v.set?.(P.idle, 0.1, t + d + 1.6, 1, 0.4);
    setTimeout(() => { if (pvVoice === v) pvVoice = null; const dd = v.shutdown(ctx.currentTime); setTimeout(() => { v.dispose(); g.disconnect(); }, dd * 1000 + 300); }, (d + 3) * 1000);
  }

  // ---------------------------------------------------------------- interface
  const label = id => SOUND_BY_ID.get(id)?.label || id;
  const isMod = id => !!current(id);

  /** Linha de estado (fichas) de um som. */
  function chips(id) {
    const r = current(id);
    if (!r) return [h('span.chip', 'original')];
    const out = [];
    if (r.mute) out.push(h('span.chip.mute', '🔇 mudo'));
    if (r.url) out.push(h('span.chip.on', { title: r.name || r.url }, '📁 ' + (r.name || 'arquivo')));
    if (r.synth) out.push(h('span.chip.on', '🎲 ' + (GAME_SOUNDS.find(g => g.name === r.synth)?.label || r.synth)));
    if ((r.volume ?? 1) !== 1) out.push(h('span.chip.on', `🔉 ${Math.round((r.volume ?? 1) * 100)}%`));
    if ((r.rate ?? 1) !== 1) out.push(h('span.chip.on', `🎚️ ${(+r.rate).toFixed(2)}×`));
    return out;
  }

  /** Editor de um som (elemento que se redesenha quando o registro muda). */
  function editor(id, { compact = false } = {}) {
    const d = SOUND_BY_ID.get(id);
    const el = h('div.sfx-ed', { dataset: { sfx: id } });
    let dragging = false;
    const draw = () => {
      clear(el);
      const r = current(id) || {};
      const vol = r.volume ?? 1, rate = r.rate ?? 1;
      const pitchOk = !!(d?.pitch || r.url);
      const src = r.url ? h('span', '📁 ', h('b', { title: r.url }, r.name || 'arquivo importado'))
        : r.synth ? h('span', '🎲 ', h('b', GAME_SOUNDS.find(g => g.name === r.synth)?.label || r.synth))
        : h('span', { style: { color: 'var(--text-dim)' } }, d?.silent ? 'Sem som próprio (padrão)' : d?.kind === 'ability' ? 'Original: sons sintetizados da animação' : 'Original (som do jogo)');
      const synthSel = h('select', { title: 'Trocar por outro som do jogo', onchange: ev => { if (ev.target.value) patch(id, { synth: ev.target.value, url: null, name: null, mute: false }); } },
        h('option', { value: '' }, '🎲 Outro som do jogo…'), GAME_SOUNDS.map(g => h('option', { value: g.name, selected: g.name === r.synth }, g.label)));
      const slider = (lb, value, { min, max, step, fmt, key, disabled = false, title = '' }) => {
        const out = h('output', fmt(value));
        const inp = h('input', { type: 'range', min, max, step, value, disabled, title,
          oninput: () => { dragging = true; out.textContent = fmt(+inp.value); patch(id, { [key]: +inp.value }); },
          onchange: () => { dragging = false; } });
        return h('div.rowx', h('span', lb), inp, out);
      };
      add(el,
        compact ? null : h('div.sfx-title', d?.label || id),
        h('div.src', h('span', 'Fonte:'), src),
        h('div.btns',
          h('button.mini', { title: 'Enviar um arquivo de áudio do computador (também dá para arrastar aqui)', onclick: () => chooseFile(id) }, '📁 Importar arquivo…'),
          h('button.mini', { title: 'Escolher um áudio já enviado (Biblioteca)', onclick: () => fromLibrary(id) }, '🗂️ Da Biblioteca…'),
          d?.kind === 'loop' ? null : synthSel,
          r.url || r.synth ? h('button.mini', { title: 'Volta para o som original (mantém volume e tom)', onclick: () => patch(id, { url: null, name: null, synth: null }) }, '✕ Tirar arquivo') : null),
        slider('Volume', vol, { min: 0, max: 3, step: 0.05, key: 'volume', fmt: v => Math.round(v * 100) + '%' }),
        slider('Tom / velocidade', rate, { min: 0.5, max: 2, step: 0.01, key: 'rate', fmt: v => (+v).toFixed(2) + '×', disabled: !pitchOk, title: pitchOk ? '' : 'Este som é sintetizado na hora: importe um arquivo para mudar o tom' }),
        h('label.check-row', h('input', { type: 'checkbox', checked: !!r.mute, onchange: ev => patch(id, { mute: ev.target.checked }) }), '🔇 Silenciar este som'),
        d?.kind === 'ability' && (r.url || r.synth) ? h('div.rowx', h('span', 'O arquivo toca'),
          h('select', { onchange: ev => patch(id, { mode: ev.target.value === 'each' ? 'each' : null }) },
            h('option', { value: 'once', selected: r.mode !== 'each' }, 'uma vez por uso (no 1º som da animação)'),
            h('option', { value: 'each', selected: r.mode === 'each' }, 'em cada som da animação (cada tiro, cada golpe…)')), h('span')) : null,
        h('div.btns',
          h('button.mini.primary', { title: 'Ouvir como está agora (só você)', onclick: () => preview(id, false) }, '▶ Ouvir'),
          h('button.mini', { title: 'Ouvir o som original do jogo (só você)', onclick: () => preview(id, true) }, '▶ Original'),
          h('button.mini.danger', { disabled: !current(id), onclick: () => reset(id) }, '↺ Voltar ao original')),
        d?.note ? h('div.hint', d.note) : null,
        !pitchOk ? h('div.hint', 'Tom/velocidade: só com arquivo importado (o original é sintetizado na hora).') : null,
      );
    };
    draw();
    // arrastar um arquivo de áudio para cima do editor
    el.addEventListener('dragover', ev => { if ([...(ev.dataTransfer?.items || [])].some(i => i.kind === 'file')) { ev.preventDefault(); el.classList.add('dragover'); } });
    el.addEventListener('dragleave', () => el.classList.remove('dragover'));
    el.addEventListener('drop', ev => { ev.preventDefault(); ev.stopPropagation(); el.classList.remove('dragover'); const f = ev.dataTransfer?.files?.[0]; if (f) importFile(id, f); });
    const redraw = () => {
      if (!el.isConnected) { listeners.delete(redraw); return; }
      if (dragging || (el.contains(document.activeElement) && document.activeElement?.type === 'range')) return;
      draw();
    };
    listeners.add(redraw);
    el.addEventListener('pointerup', () => { dragging = false; });
    return el;
  }

  function row(id, openSet) {
    const d = SOUND_BY_ID.get(id);
    const wrap = h('div');
    const line = h('div.sfx-row', { dataset: { sfxRow: id } });
    const drawLine = () => {
      clear(line);
      add(line, h('span.lb', { title: `${d.label}\nid: ${id}` }, d.label), chips(id),
        h('button.mini', { title: 'Ouvir (só você)', onclick: () => preview(id, false) }, '▶'),
        h('button.mini', { title: 'Editar este som', onclick: toggle }, openSet.has(id) ? '▴' : '✏️'));
    };
    let ed = null;
    function toggle() {
      if (openSet.has(id)) { openSet.delete(id); ed?.remove(); ed = null; }
      else { openSet.add(id); ed = editor(id, { compact: true }); wrap.append(ed); }
      drawLine();
    }
    drawLine();
    wrap.append(line);
    if (openSet.has(id)) { ed = editor(id, { compact: true }); wrap.append(ed); }
    const upd = () => { if (!line.isConnected) { listeners.delete(upd); return; } drawLine(); };
    upd._el = line;
    listeners.add(upd);
    return wrap;
  }

  /** Lista navegável (categorias → grupos → sons). opts: { ids (restringe), q, cat, onlyMod } */
  function renderList(el, opts = {}) {
    for (const fn of listeners) if (fn._el && !fn._el.isConnected) listeners.delete(fn); // linhas de listas antigas
    const openSet = opts.openSet || new Set();
    const openCats = opts.openCats || new Set();
    const q = (opts.q || '').trim().toLowerCase();
    const want = d => (!opts.ids || opts.ids.includes(d.id)) && (!opts.cat || d.cat === opts.cat) && (!opts.onlyMod || isMod(d.id))
      && (!q || d.label.toLowerCase().includes(q) || d.id.includes(q) || (d.sub || '').toLowerCase().includes(q));
    const list = SOUND_DEFS.filter(want);
    if (!list.length) { el.append(h('div.empty', 'Nenhum som encontrado.')); return; }
    for (const c of SOUND_CATS) {
      const items = list.filter(d => d.cat === c.id);
      if (!items.length) continue;
      const nMod = items.filter(d => isMod(d.id)).length;
      const det = h('details.sfx-cat', { open: openCats.has(c.id) || !!q || !!opts.ids || list.length < 30 },
        h('summary', `${c.icon} ${c.label} `, h('span.n', `(${items.length})`), nMod ? h('span.mod', ` • ${nMod} alterado${nMod > 1 ? 's' : ''}`) : null));
      let built = false;
      const build = () => {
        if (built) return;
        built = true;
        let sub = null;
        for (const d of items) {
          if ((d.sub || null) !== sub) { sub = d.sub || null; if (sub) det.append(h('div.sfx-sub', sub)); }
          det.append(row(d.id, openSet));
        }
      };
      det.addEventListener('toggle', () => { if (det.open) { openCats.add(c.id); build(); } else openCats.delete(c.id); });
      if (det.open) build();
      el.append(det);
    }
  }

  /** Painel completo (aba "🔊 Sons" do mestre e janela). */
  function renderPanel(host, init = {}) {
    clear(host);
    // filho próprio: a aba controla o display do elemento dela (esconder/mostrar)
    const el = h('div.sfx-panel');
    host.append(el);
    const state = { q: init.q || '', cat: init.cat || '', onlyMod: false, openSet: new Set(), openCats: new Set() };
    const body = h('div');
    const info = h('div.sfx-info');
    const search = h('input', { type: 'search', placeholder: '🔍 Buscar som (porta, chuva, fúria, pistola…)', value: state.q, oninput: () => { state.q = search.value; draw(); } });
    const catSel = h('select', { onchange: () => { state.cat = catSel.value; draw(); } },
      h('option', { value: '' }, 'Todas as categorias'), SOUND_CATS.map(c => h('option', { value: c.id, selected: c.id === state.cat }, `${c.icon} ${c.label}`)));
    const onlyMod = h('input', { type: 'checkbox', onchange: () => { state.onlyMod = onlyMod.checked; draw(); } });
    const draw = () => {
      clear(body);
      const n = Object.keys(st.state?.sounds || {}).length;
      info.textContent = `${SOUND_DEFS.length} sons no tabuleiro · ${n} alterado${n === 1 ? '' : 's'}. Troque por um arquivo, mude volume e tom ou silencie; vale para todos na hora.`;
      renderList(body, state);
    };
    el.append(
      h('div.sfx-bar', search, catSel),
      h('div.sfx-bar', h('label.check-row', onlyMod, 'Só os alterados'),
        h('button.mini.danger', { style: { marginLeft: 'auto' }, onclick: async () => { if (!Object.keys(st.state?.sounds || {}).length) return; if (window.confirm('Voltar TODOS os sons da mesa ao original?')) await resetMany(null); } }, '↺ Restaurar todos')),
      info, body);
    draw();
    // contagem de alterados (as linhas se atualizam sozinhas)
    const upd = () => {
      if (!el.isConnected) { listeners.delete(upd); return; }
      const n = Object.keys(st.state?.sounds || {}).length;
      info.textContent = info.textContent.replace(/\d+ alterados?/, `${n} alterado${n === 1 ? '' : 's'}`);
    };
    listeners.add(upd);
    return { draw, state };
  }

  /** Janela com os editores de alguns sons (menu do objeto, classe). */
  function openSounds(ids, title = '🔊 Sons') {
    const wid = 'sfx-win-' + ids.join('|').slice(0, 80);
    const content = h('div.sfx-panel');
    if (ids.length <= 4) for (const id of ids) content.append(editor(id));
    else renderList(content, { ids, openCats: new Set(SOUND_CATS.map(c => c.id)) });
    openWindow(wid, { title, content, width: 470, height: ids.length > 4 ? Math.min(640, innerHeight - 120) : null, className: 'sfx-win' });
    return getWindow(wid);
  }
  function openPanel(init = {}) {
    const content = h('div');
    openWindow('sfx-panel', { title: '🔊 Sons da mesa', content, width: 520, height: Math.min(720, innerHeight - 100), className: 'sfx-win' });
    renderPanel(content, init);
  }

  // aba do mestre
  app.extraPanels.push({ icon: '🔊', label: 'Sons', gm: true, render(el) { renderPanel(el); } });

  // ---------------------------------------------------------------- menu do botão direito (mestre)
  app.contextMenuProviders.push(({ entity: e } = {}) => {
    if (!st.isGM) return null;
    const ids = idsForEntity(app, e);
    if (!ids?.length) return null;
    return [{ icon: '🔊', label: e ? 'Sons deste objeto…' : 'Sons do clima…', action: () => openSounds(ids, e ? `🔊 ${e.name || 'Objeto'}` : '🔊 Clima') }];
  });

  app.sfx = {
    defs: SOUND_DEFS, cats: SOUND_CATS, byId: SOUND_BY_ID, abilityId: abilitySoundId,
    get: current, set: (id, rec) => save(id, rec), patch, reset, resetAll: () => resetMany(null), resetMany,
    preview, importFile, fromLibrary, editor, openSounds, openPanel, renderPanel,
    onChange: fn => { listeners.add(fn); return () => listeners.delete(fn); },
    /** Abre os editores dos sons de uma classe (aba 🎭 Classes). */
    openClass: (classId, title) => openSounds(SOUND_DEFS.filter(d => d.cls === classId).map(d => d.id), title || '🔊 Sons da classe'),
    openAbility: key => { const id = abilitySoundId(key); return openSounds([id], `🔊 ${label(id)}`); },
  };
}

/** append que ignora null/false e achata listas (Element.append escreveria "null"). */
const add = (el, ...kids) => { for (const k of kids.flat(Infinity)) if (k != null && k !== false) el.append(k); return el; };
const cleanName = n => String(n || 'áudio').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_]+/g, ' ').trim().slice(0, 80) || 'áudio';

/** Só o que difere do original (o servidor faz a mesma limpeza). */
function normalize(r) {
  if (!r) return null;
  const out = {};
  if (r.url) { out.url = r.url; if (r.name) out.name = r.name; }
  if (r.volume != null && Math.abs(r.volume - 1) > 0.001) out.volume = Math.round(clamp(+r.volume, 0, 3) * 100) / 100;
  if (r.rate != null && Math.abs(r.rate - 1) > 0.001) out.rate = Math.round(clamp(+r.rate, 0.25, 4) * 100) / 100;
  if (r.mute) out.mute = true;
  if (r.synth && !r.url) out.synth = r.synth;
  if (r.mode === 'each') out.mode = 'each';
  return Object.keys(out).length && (out.url || out.mute || out.synth || out.volume != null || out.rate != null) ? out : null;
}

/** Ids do registro ligados a um objeto do mapa (menu do botão direito). */
function idsForEntity(app, e) {
  if (!e) return ['clima.chuva', 'clima.vento', 'clima.chuva.telhado', 'clima.trovao', 'clima.trovao.longe', 'clima.raio'];
  const it = e.interact || {};
  if (e.kind === 'door' || it.doorType || /^door:/.test(e.primitive || '')) {
    const s = doorTypeOf(e).sound || 'wood';
    return [`porta.${s}.abrir`, `porta.${s}.fechar`, 'porta.trancar', 'porta.destrancar'];
  }
  if (e.kind === 'window') return ['janela.abrir', 'janela.fechar', 'janela.quebrar'];
  if (it.type === 'breaker') return ['gerador.ligar', 'gerador.desligar', 'gerador.falha', 'gerador.motor', 'energia.disjuntor', 'energia.cilindro.por', 'energia.cilindro.tirar', 'energia.queda'];
  if (it.type === 'storage') {
    const F = { wardrobe: 'wardrobe', cabinet: 'cabinet', drawer: 'drawer', fridge: 'fridge', freezer: 'freezer', locker: 'locker', coffin: 'coffin', microwave: 'microwave', washer: 'cabinet', oven: 'cabinet', bin: 'bin', safe: 'safe', crate: 'crate' }[it.furniture] || 'cabinet';
    return [`movel.${F}.abrir`, `movel.${F}.fechar`];
  }
  if (e.primitive === 'chest' || it.type === 'chest') return ['objeto.bau', 'item.pegar'];
  if (e.primitive === 'lever' || it.type === 'lever' || it.type === 'button') return ['objeto.alavanca'];
  if (it.type === 'destructible') return ['explosao.generica', 'impacto.madeira.quebrar', 'impacto.desmoronamento'];
  const meta = app.vehicles?.manager?.metaOf?.(e.id);
  if (meta) {
    const out = [];
    if (meta.sound && ENGINES[meta.sound]) out.push('veiculo.motor.' + meta.sound);
    const hk = app.vehicles.manager.hornKind?.(e, meta);
    if (typeof hk === 'string') out.push('veiculo.buzina.' + hk);
    out.push('veiculo.door-open', 'veiculo.door-close', 'veiculo.lock', 'veiculo.unlock', 'veiculo.ignition-fail');
    return out;
  }
  if (e.kind === 'emitter' && e.effect === 'fire') return ['fogo.crepitar', 'fogo.ignicao'];
  return null;
}

/**
 * Voz de motor de veículo pelo registro: arquivo em loop com o tom acompanhando a rotação (mesma interface
 * de createEngineVoice), original com volume do mestre, ou mudo. null = original sem mudança.
 */
function engineVoice(audio, ctx, dest, kind) {
  const rec = audio.sfxAt('motor', kind);
  if (!rec) return null;
  const P = ENGINES[kind] || ENGINES.car4;
  const setT = (p, v, t, tc) => { try { p.setTargetAtTime(v, t, tc); } catch { p.value = v; } };
  if (rec.mute || rec.volume <= 0) {
    const v = { profile: P, id: kind, rpm: 0, load: 0, set() { return v; }, setSpeed() { }, fadeIn() { return v; }, starter() { return 0.3; }, shutdown() { return 0.1; }, dispose() { } };
    return v;
  }
  const buf = audio.sfxBuffer(rec);
  if (!buf) {
    // sem arquivo (ou ainda carregando): o motor sintetizado com o volume do mestre
    const g = ctx.createGain(); g.gain.value = rec.volume; g.connect(dest);
    const v = createEngineVoice(ctx, g, kind);
    const d0 = v.dispose;
    v.dispose = (t, fade) => { d0(t, fade); setTimeout(() => { try { g.disconnect(); } catch { } }, 1500); };
    v._sfxWaiting = !!rec.url;
    return v;
  }
  const out = ctx.createGain(); out.gain.value = 0.0001; out.connect(dest);
  const src = ctx.createBufferSource();
  src.buffer = buf; src.loop = true; src.connect(out);
  const base = rec.rate || 1;
  src.playbackRate.value = base;
  src.start(ctx.currentTime, Math.random() * Math.max(0, buf.duration - 0.05));
  const level = 0.8 * rec.volume;
  const rateOf = (rpm, k = 1) => clamp(base * Math.pow(Math.max(1, rpm) / P.idle, 0.8) * k, 0.25, 4);
  const v = {
    profile: P, id: kind, out, master: out, rpm: P.idle, load: 0,
    set(rpm, load, t = ctx.currentTime, k = 1, tc = 0.05) {
      v.rpm = rpm; v.load = clamp(load, 0, 1);
      setT(src.playbackRate, rateOf(rpm, k), t, tc);
      setT(out.gain, level * (0.6 + 0.4 * v.load), t, 0.08);
      return v;
    },
    setSpeed() { },
    fadeIn(t = ctx.currentTime, d = 0.15) { setT(out.gain, level * 0.6, t, d / 3); return v; },
    starter(t = ctx.currentTime) {
      try {
        src.playbackRate.cancelScheduledValues(t); out.gain.cancelScheduledValues(t);
        src.playbackRate.setValueAtTime(base * 0.35, t); src.playbackRate.linearRampToValueAtTime(base * 1.25, t + 0.8); src.playbackRate.linearRampToValueAtTime(base, t + 1.3);
        out.gain.setValueAtTime(0.0001, t); out.gain.linearRampToValueAtTime(level * 0.6, t + 0.4);
      } catch { }
      return 1.4;
    },
    shutdown(t = ctx.currentTime) { setT(src.playbackRate, base * 0.3, t, 0.25); setT(out.gain, 0.0001, t + 0.2, 0.2); return 1.0; },
    dispose(t = ctx.currentTime, fade = 0.12) {
      setT(out.gain, 0.0001, t, fade / 3);
      try { src.stop(t + fade + 0.05); } catch { }
      setTimeout(() => { try { out.disconnect(); } catch { } }, fade * 1000 + 250);
    },
  };
  return v;
}
