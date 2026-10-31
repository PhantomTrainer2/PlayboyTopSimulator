// Áudio: trilha principal com playlist (arquivos do computador, da Biblioteca ou links do YouTube), faixas
// simultâneas (camadas), soundboard do mestre com efeitos por botão, ambiência global, músicas de área no mapa
// e o mixer local. Tudo fica no estado da mesa (audio.update) e toca sincronizado em todos pelo startedAt/offset.
import { h, clear, modal, buildForm, contextMenu, confirm } from '../dom.js';
import { deepClone, uid, setPath } from '../../core/util.js';
import { parseYouTube, REVERB_PRESETS } from '../../engine/audio.js';
import { pickAssetDialog } from './libraryPanel.js';

const AUDIO_EXT = /\.(mp3|ogg|oga|wav|flac|m4a|aac|opus|weba)$/i;
const ACCEPT = 'audio/*,.mp3,.ogg,.oga,.wav,.flac,.m4a,.aac,.opus';
const MODES = [['list', '🔁 Repetir a lista'], ['one', '🔂 Repetir a faixa'], ['once', '⏹ Lista uma vez']];
const PAD_COLORS = ['#7c5cff', '#e5484d', '#f5a524', '#2fbf71', '#2f8fff', '#ff6ac1', '#8d99ae', '#b5651d'];
const NO_FX = { echo: 0, reverb: 0, reverbPreset: 'hall', muffle: 0, radio: 0, distort: 0 };
// predefinições rápidas do editor de botão
const PAD_PRESETS = [
  ['Normal', { rate: 1, fx: { ...NO_FX } }],
  ['Caverna', { rate: 1, fx: { ...NO_FX, reverb: 0.8, reverbPreset: 'cave', echo: 0.25 } }],
  ['Atrás da parede', { rate: 1, fx: { ...NO_FX, muffle: 0.8 } }],
  ['Rádio / telefone', { rate: 1, fx: { ...NO_FX, radio: 0.9, distort: 0.15 } }],
  ['Monstro', { rate: 0.7, fx: { ...NO_FX, distort: 0.35, reverb: 0.35, reverbPreset: 'hall' } }],
  ['Fantasma', { rate: 1.08, fx: { ...NO_FX, echo: 0.7, reverb: 0.7, reverbPreset: 'cave' } }],
  ['Esquilo', { rate: 1.7, fx: { ...NO_FX } }],
];

const fmtTime = s => {
  if (!Number.isFinite(s) || s < 0) return '--:--';
  s = Math.floor(s);
  const m = Math.floor(s / 60), r = s % 60;
  return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
};
const cleanName = n => String(n || 'áudio').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_]+/g, ' ').trim().slice(0, 80) || 'áudio';
const srcIcon = t => (t?.yt ? '📺' : '🎵');

const CSS = `
.au-main .au-title { display: flex; align-items: center; gap: 6px; min-width: 0; }
.au-main .au-title span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.au-progress { display: flex; align-items: center; gap: 8px; margin: 6px 0 2px; }
.au-progress input { flex: 1; }
.au-time { font-size: 11px; color: var(--text-dim); font-variant-numeric: tabular-nums; white-space: nowrap; }
.au-ctrls button { min-width: 38px; }
.au-tools { flex-wrap: wrap; gap: 6px; }
.au-yt { display: flex; gap: 6px; margin: 6px 0; }
.au-yt input { flex: 1; min-width: 0; }
.au-row { gap: 6px; padding: 4px 6px; }
.au-row .pl-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.au-row button.mini { padding: 2px 6px; }
.au-grip { cursor: grab; color: var(--text-dim); user-select: none; }
.au-row.dragging { opacity: .45; }
.au-row.drop-before { box-shadow: inset 0 2px 0 var(--accent); }
.au-row.drop-after { box-shadow: inset 0 -2px 0 var(--accent); }
.au-pl.over { outline: 2px dashed var(--accent); outline-offset: 2px; border-radius: 10px; }
.au-loop { display: inline-flex; align-items: center; gap: 2px; font-size: 12px; cursor: pointer; }
.au-dim { color: var(--text-dim); }
.au-pads { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 6px; margin: 6px 0; }
.au-pad-wrap { position: relative; }
.au-pad { width: 100%; min-height: 64px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; padding: 6px 4px;
  background: color-mix(in srgb, var(--pad, #7c5cff) 22%, var(--panel-2)); border: 1px solid color-mix(in srgb, var(--pad, #7c5cff) 55%, transparent); border-radius: 10px; }
.au-pad:hover:not(:disabled) { background: color-mix(in srgb, var(--pad, #7c5cff) 36%, var(--panel-2)); }
.au-pad.playing { box-shadow: 0 0 0 2px var(--pad, #7c5cff), 0 0 14px color-mix(in srgb, var(--pad, #7c5cff) 60%, transparent); }
.au-pad-icon { font-size: 20px; line-height: 1; }
.au-pad-name { font-size: 11px; line-height: 1.15; max-width: 100%; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.au-pad-fx { font-size: 9px; color: var(--text-dim); letter-spacing: .02em; }
.au-pad-edit { position: absolute; top: 2px; right: 2px; padding: 0 4px; font-size: 11px; line-height: 16px; border-radius: 6px; background: rgba(0,0,0,.35); border-color: transparent; }
.au-presets { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 6px; }
`;
let styled = false;
function injectStyle() {
  if (styled) return;
  styled = true;
  document.head.appendChild(h('style', { id: 'audio-panel-css' }, CSS));
}

export class AudioPanel {
  constructor(app) {
    this.app = app;
    this.el = null;
    this._ytDraft = '';
    this._advanced = '';
    app.store.on('audio', a => { this.apply(a); this.refresh(); });
    app.store.on('load', () => this.apply(app.store.state.audio));
    // músicas/sons no mapa mudaram → a lista da aba acompanha
    const soundChanged = (sid, e) => { if (e?.kind === 'sound' && sid === app.store.viewSceneId) this.refreshSoon(); };
    app.store.on('entity.created', soundChanged);
    app.store.on('entity.updated', soundChanged);
    app.store.on('entity.deleted', () => this.refreshSoon());
    app.store.on('view.scene', () => this.refreshSoon());
    // soundboard: o servidor repassa o clique do mestre para todos (inclusive ele)
    app.socket.on('audio.pad', m => this.onPad(m));
    if (app.audio) app.audio.onWarn = text => app.toast(text, 'info', 8000);
    this._timer = setInterval(() => this._tick(), 500);
  }

  get state() { return this.app.store.state?.audio || { bgm: null, ambience: [], playlist: [] }; }

  /** Aplica o estado global no motor de áudio (todos os clientes). */
  apply(a) {
    const audio = this.app.audio;
    if (!audio || !a) return;
    audio.setBGM(a.bgm && (a.bgm.url || a.bgm.yt) ? a.bgm : null);
    audio.setMusicLayers?.(a.layers || []);
    audio.setAmbience((a.ambience || []).filter(x => x.url));
    audio.setPads?.(a.pads || []);
  }

  async save(next) {
    try { await this.app.socket.request('audio.update', { audio: next }); }
    catch (e) { this.app.toast(e.message, 'error'); }
  }

  /** Lê o estado atual, aplica a mudança e grava (sempre a partir do mais recente). */
  edit(fn) { const a = deepClone(this.state); if (fn(a) === false) return; return this.save(a); }

  now() { return this.app.socket.serverNow(); }
  mode(a = this.state) { return a.playMode || (a.bgm?.loop === true ? 'one' : 'list'); }

  refresh() { if (this.el) this.render(this.el); }
  refreshSoon() {
    clearTimeout(this._refreshT);
    this._refreshT = setTimeout(() => { if (this.el?.isConnected) this.render(this.el); }, 150);
  }

  // ------------------------------------------------------------------ trilha principal
  /** Posição atual (s) de uma faixa pelo relógio do servidor (vale mesmo se o navegador segurar o play). */
  posOf(t, dur = NaN) {
    if (!t) return 0;
    let p = +t.offset || 0;
    if (t.playing !== false && t.startedAt) p += (this.now() - t.startedAt) / 1000;
    if (Number.isFinite(dur) && dur > 0 && t.loop !== false) p %= dur;
    return Math.max(0, p);
  }

  playItem(t) {
    return this.edit(a => {
      a.bgm = { itemId: t.id, url: t.url || null, yt: t.yt || null, name: t.name, playing: true, startedAt: this.now(), offset: t.start || 0, volume: a.bgm?.volume ?? 0.6, loop: this.mode(a) === 'one' };
    });
  }
  /** Biblioteca → "Tocar como trilha": entra na playlist (se não estiver) e toca. */
  async playBGM(asset) {
    let item = (this.state.playlist || []).find(p => p.url === asset.url);
    if (!item) {
      item = { id: uid('pl'), url: asset.url, name: cleanName(asset.name) };
      await this.edit(a => { (a.playlist ||= []).push(item); });
    }
    return this.playItem(item);
  }
  toggleBGM() {
    return this.edit(a => {
      if (!a.bgm) return false;
      if (a.bgm.playing) { a.bgm.offset = this.posOf(a.bgm, this.app.audio.getTrackInfo?.('bgm')?.duration); a.bgm.playing = false; }
      else { a.bgm.playing = true; a.bgm.startedAt = this.now(); }
    });
  }
  stopBGM() { return this.edit(a => { a.bgm = null; }); }
  next(dir = 1) { return this.app.socket.request('audio.next', { dir }).catch(e => this.app.toast(e.message, 'error')); }
  seek(frac) {
    const d = this.app.audio.getTrackInfo?.('bgm')?.duration;
    if (!(d > 0)) return;
    return this.edit(a => {
      if (!a.bgm) return false;
      a.bgm.offset = Math.max(0, Math.min(d - 0.5, frac * d));
      a.bgm.startedAt = this.now();
    });
  }
  setMode(v) {
    return this.edit(a => {
      a.playMode = v;
      if (!a.bgm) return;
      // re-ancora a posição: uma faixa que já deu várias voltas em loop não "termina" ao desligar o loop
      const d = this.app.audio.getTrackInfo?.('bgm')?.duration;
      if (a.bgm.playing && d > 0) { a.bgm.offset = this.posOf(a.bgm, d); a.bgm.startedAt = this.now(); }
      a.bgm.loop = v === 'one';
    });
  }

  // ------------------------------------------------------------------ playlist
  async addToPlaylist(asset) {
    await this.edit(a => { (a.playlist ||= []).push({ id: uid('pl'), url: asset.url, name: cleanName(asset.name) }); });
  }
  move(id, d) {
    return this.edit(a => {
      const pl = a.playlist || [];
      const i = pl.findIndex(p => p.id === id), j = i + d;
      if (i < 0 || j < 0 || j >= pl.length) return false;
      [pl[i], pl[j]] = [pl[j], pl[i]];
    });
  }
  reorder(id, targetId, after) {
    if (id === targetId) return;
    return this.edit(a => {
      const pl = a.playlist || [];
      const i = pl.findIndex(p => p.id === id);
      if (i < 0) return false;
      const [it] = pl.splice(i, 1);
      let j = pl.findIndex(p => p.id === targetId);
      if (j < 0) j = pl.length - 1;
      pl.splice(after ? j + 1 : j, 0, it);
    });
  }
  sortPlaylist() { return this.edit(a => { (a.playlist || []).sort((x, y) => String(x.name).localeCompare(String(y.name), 'pt-BR', { numeric: true })); }); }
  shufflePlaylist() {
    return this.edit(a => {
      const pl = a.playlist || [];
      for (let i = pl.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pl[i], pl[j]] = [pl[j], pl[i]]; }
    });
  }
  removeItem(id) { return this.edit(a => { a.playlist = (a.playlist || []).filter(p => p.id !== id); }); }

  async addYouTube(link) {
    const y = parseYouTube(link);
    if (!y) {
      this.app.toast(/list=/.test(link || '') ? 'Links de playlist do YouTube não entram direto: abra um vídeo da playlist e cole o link dele.' : 'Link do YouTube não reconhecido. Use um link de vídeo (youtube.com/watch?v=… ou youtu.be/…).', 'error', 6000);
      return null;
    }
    let name = 'YouTube • ' + y.id;
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 5000);
      const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent('https://www.youtube.com/watch?v=' + y.id)}`, { signal: ctl.signal });
      clearTimeout(t);
      if (r.ok) name = (await r.json()).title || name;
    } catch { /* sem internet: fica o nome genérico */ }
    const item = { id: uid('pl'), yt: y.id, start: y.start || 0, name: String(name).slice(0, 120) };
    this._ytDraft = '';
    await this.edit(a => { (a.playlist ||= []).push(item); });
    this.app.toast(`📺 "${item.name}" entrou na playlist.`, 'ok');
    return item;
  }

  /** Envia arquivos de áudio do computador como assets da mesa e coloca na playlist/soundboard/ambiência. */
  async importFiles(files, target = 'playlist') {
    const app = this.app;
    const ok = files.filter(f => AUDIO_EXT.test(f.name) || (f.type || '').startsWith('audio/'));
    if (ok.length < files.length) app.toast(`${files.length - ok.length} arquivo(s) ignorado(s): não são áudio.`, 'error');
    if (!ok.length) return [];
    const folder = target === 'pads' ? 'Soundboard' : target === 'ambience' ? 'Ambiência' : 'Músicas';
    const assets = [];
    for (const f of ok) {
      try {
        app.toast(`Enviando ${f.name}…`, 'info', 1200);
        const res = await fetch(`/api/rooms/${app.store.state.id}/assets?name=${encodeURIComponent(f.name)}&folder=${encodeURIComponent(folder)}`, { method: 'POST', headers: { 'x-session': app.session }, body: f });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j.error || res.statusText);
        assets.push(j);
      } catch (e) { app.toast(`Falha ao enviar ${f.name}: ${e.message}`, 'error'); }
    }
    if (assets.length) await this.addAssets(assets, target);
    return assets;
  }

  addAssets(assets, target) {
    return this.edit(a => {
      for (const as of assets) {
        if (target === 'pads') (a.pads ||= []).push(this.newPad(as, a.pads.length));
        else if (target === 'ambience') (a.ambience ||= []).push({ id: uid('amb'), url: as.url, name: cleanName(as.name), volume: 0.5, playing: true, startedAt: this.now() });
        else if (!(a.playlist ||= []).some(p => p.url === as.url)) a.playlist.push({ id: uid('pl'), url: as.url, name: cleanName(as.name) });
      }
    }).then(() => this.app.toast(`${assets.length} áudio(s) adicionado(s).`, 'ok'));
  }

  async pickFromLibrary(target) {
    const url = await pickAssetDialog(this.app, 'audio');
    if (!url) return;
    const as = this.app.store.state.assets.find(x => x.url === url) || { url, name: url.split('/').pop() };
    return this.addAssets([as], target);
  }

  // ------------------------------------------------------------------ camadas simultâneas
  addLayer(t) {
    return this.edit(a => {
      (a.layers ||= []).push({ id: uid('ly'), itemId: t.id, url: t.url || null, yt: t.yt || null, name: t.name, playing: true, startedAt: this.now(), offset: t.start || 0, volume: 0.6, loop: true });
    });
  }
  toggleLayer(id, on = null) {
    return this.edit(a => {
      const l = (a.layers || []).find(x => x.id === id);
      if (!l) return false;
      const play = on ?? !(l.playing !== false);
      if (play === (l.playing !== false)) return false;
      if (!play) { l.offset = this.posOf(l, this.app.audio.getTrackInfo?.(id)?.duration); l.playing = false; }
      else { l.playing = true; l.startedAt = this.now(); }
    });
  }
  allLayers(on) {
    return this.edit(a => {
      for (const l of a.layers || []) {
        if (on === (l.playing !== false)) continue;
        if (!on) { l.offset = this.posOf(l, this.app.audio.getTrackInfo?.(l.id)?.duration); l.playing = false; }
        else { l.playing = true; l.startedAt = this.now(); }
      }
    });
  }
  setLayer(id, ch) {
    return this.edit(a => {
      const l = (a.layers || []).find(x => x.id === id);
      if (!l) return false;
      if ('loop' in ch && l.playing !== false) {
        const d = this.app.audio.getTrackInfo?.(id)?.duration;
        if (d > 0) { l.offset = this.posOf(l, d); l.startedAt = this.now(); }
      }
      Object.assign(l, ch);
    });
  }
  removeLayer(id) { return this.edit(a => { a.layers = (a.layers || []).filter(l => l.id !== id); }); }

  // ------------------------------------------------------------------ ambiência
  async addAmbience(asset) {
    await this.edit(a => { (a.ambience ||= []).push({ id: uid('amb'), url: asset.url, name: cleanName(asset.name), volume: 0.5, playing: true, startedAt: this.now() }); });
  }

  // ------------------------------------------------------------------ soundboard
  newPad(asset, i = 0) {
    return { id: uid('pad'), name: cleanName(asset.name), url: asset.url, size: asset.size || 0, icon: '🔊', color: PAD_COLORS[i % PAD_COLORS.length], volume: 1, rate: 1, loop: false, playing: false, startedAt: 0, fx: { ...NO_FX } };
  }
  /** Clique no botão: efeito avulso vai para todos; botão em loop liga/desliga (fica no estado da mesa). */
  firePad(p) {
    if (p.loop) {
      return this.edit(a => {
        const x = (a.pads || []).find(y => y.id === p.id);
        if (!x) return false;
        x.playing = !x.playing;
        x.startedAt = this.now();
      });
    }
    if (this.app.audio.isPadPlaying?.(p.id)) return this.app.socket.request('audio.pad', { id: p.id, action: 'stop' }).catch(e => this.app.toast(e.message, 'error'));
    return this.app.socket.request('audio.pad', { id: p.id }).catch(e => this.app.toast(e.message, 'error'));
  }
  async stopAllPads() {
    await this.app.socket.request('audio.pad', { action: 'stopAll' }).catch(() => {});
    if ((this.state.pads || []).some(p => p.loop && p.playing)) await this.edit(a => { for (const p of a.pads || []) p.playing = false; });
  }
  onPad(m) {
    const audio = this.app.audio;
    if (m.action === 'stopAll') audio.stopAllPads?.();
    else {
      const p = (this.state.pads || []).find(x => x.id === m.id);
      if (!p) return;
      if (m.action === 'stop') audio.stopPad?.(p.id);
      else audio.playPad?.(p, { at: m.at });
    }
    setTimeout(() => this._paintPads(), 60);
  }
  padMenu(p, x, y) {
    contextMenu(x, y, [
      { header: p.name },
      { icon: '▶', label: 'Tocar para todos', action: () => this.firePad(p) },
      { icon: '🎧', label: 'Ouvir só eu (pré-escuta)', action: () => this.app.audio.playPad?.({ ...p, id: 'preview:' + p.id }) },
      { icon: '⚙', label: 'Editar efeitos…', action: () => this.editPad(p.id) },
      { icon: '⧉', label: 'Duplicar', action: () => this.edit(a => { const i = (a.pads || []).findIndex(z => z.id === p.id); if (i >= 0) a.pads.splice(i + 1, 0, { ...deepClone(a.pads[i]), id: uid('pad'), name: a.pads[i].name + ' (2)', playing: false }); }) },
      { icon: '←', label: 'Mover para a esquerda', action: () => this.movePad(p.id, -1) },
      { icon: '→', label: 'Mover para a direita', action: () => this.movePad(p.id, 1) },
      '-',
      { icon: '🗑', label: 'Remover botão', danger: true, action: async () => { if (await confirm('Remover este botão da soundboard?', p.name)) this.edit(a => { a.pads = (a.pads || []).filter(z => z.id !== p.id); }); } },
    ]);
  }
  movePad(id, d) {
    return this.edit(a => {
      const L = a.pads || [];
      const i = L.findIndex(p => p.id === id), j = i + d;
      if (i < 0 || j < 0 || j >= L.length) return false;
      [L[i], L[j]] = [L[j], L[i]];
    });
  }
  async editPad(id) {
    const cur = (this.state.pads || []).find(p => p.id === id);
    if (!cur) return;
    const d = deepClone(cur);
    d.fx = { ...NO_FX, ...(d.fx || {}) };
    d.rate ??= 1;
    d.volume ??= 1;
    const fields = [
      { path: 'name', label: 'Nome' },
      { path: 'icon', label: 'Ícone (emoji)' },
      { path: 'color', label: 'Cor', type: 'color' },
      { section: 'Som' },
      { path: 'volume', label: 'Volume', type: 'range', min: 0, max: 1.5 },
      { path: 'rate', label: 'Velocidade / tom', type: 'range', min: 0.5, max: 2, hint: '< 1 = mais lento e grave · > 1 = mais rápido e agudo' },
      { path: 'loop', label: 'Repetir até parar (loop — o botão vira liga/desliga)', type: 'checkbox' },
      { section: 'Efeitos' },
      { path: 'fx.echo', label: 'Eco', type: 'range' },
      { path: 'fx.reverb', label: 'Reverberação', type: 'range' },
      { path: 'fx.reverbPreset', label: 'Ambiente do reverb', type: 'select', options: REVERB_PRESETS.map(p => [p.id, p.label]), show: o => o.fx.reverb > 0 },
      { path: 'fx.muffle', label: 'Abafado (atrás da parede)', type: 'range' },
      { path: 'fx.radio', label: 'Rádio / telefone', type: 'range' },
      { path: 'fx.distort', label: 'Distorção', type: 'range' },
    ];
    const holder = h('div');
    const draw = () => {
      clear(holder);
      const form = buildForm(d, fields, (path, v) => { setPath(d, path, v); form.refresh(); });
      holder.append(form);
    };
    const presets = h('div.au-presets', PAD_PRESETS.map(([label, pr]) => h('button.mini', { type: 'button', onclick: () => { d.rate = pr.rate; d.fx = { ...d.fx, ...deepClone(pr.fx) }; draw(); } }, label)));
    draw();
    const test = h('button', { type: 'button', onclick: () => this.app.audio.playPad?.({ ...d, id: 'preview:' + d.id }) }, '🎧 Testar só para mim');
    const r = await modal({
      title: `🎛️ Botão: ${cur.name}`, width: 460,
      content: h('div', h('div.hint', 'Predefinições:'), presets, holder, h('div.panel-toolbar', test)),
      buttons: [{ label: '🗑 Remover', danger: true, value: 'del' }, { label: 'Cancelar', value: null }, { label: 'Salvar', primary: true, value: 'save' }],
    });
    if (r === 'del') return this.edit(a => { a.pads = (a.pads || []).filter(p => p.id !== id); });
    if (r !== 'save') return;
    return this.edit(a => {
      const i = (a.pads || []).findIndex(p => p.id === id);
      if (i < 0) return false;
      d.name = String(d.name || cur.name).slice(0, 60);
      d.icon = String(d.icon || '🔊').slice(0, 8);
      if (!d.loop) d.playing = false;
      a.pads[i] = d;
    });
  }

  // ------------------------------------------------------------------ músicas de área (sons no mapa)
  async addAreaMusic() {
    const app = this.app;
    const url = await pickAssetDialog(app, 'audio');
    if (!url) return;
    const as = app.store.state.assets.find(x => x.url === url);
    const t = app.cameras.target;
    const { createEntity } = await import('../../shared/entities.js');
    const r = await app.store.createEntity(createEntity('sound', {
      name: '🎵 ' + cleanName(as?.name || 'Música da área'), url, position: [t.x, t.y + 1, t.z],
      area: true, radius: 12, inner: 4, bus: 'music', duck: 0.8, volume: 0.8, loop: true, playing: true, startedAt: this.now(),
    })).catch(e => { app.toast(e.message, 'error'); return null; });
    const id = r?.ids?.[0];
    if (id) {
      app.toast('🎵 Música de área criada no centro da câmera. Ajuste o raio e o efeito na música geral no inspetor (arraste o 🔊 para mover).', 'ok', 7000);
      import('../inspector.js').then(m => m.openInspector(app, id)).catch(() => {});
    }
  }

  // ------------------------------------------------------------------ laço (avanço automático, progresso)
  _tick() {
    const app = this.app, st = app.store;
    if (!st.state) return;
    // fim da faixa principal → próxima (só um cliente do mestre envia; o servidor ignora repetidos)
    const a = this.state, b = a.bgm;
    if (st.isAutomationHost && b && b.playing && b.loop === false && this.mode(a) !== 'one') {
      const d = app.audio.getTrackInfo?.('bgm')?.duration;
      if (d > 1 && this.posOf(b, NaN) >= d - 0.25) {
        const key = (b.itemId || b.url || b.yt) + '|' + b.startedAt;
        if (this._advanced !== key) {
          this._advanced = key;
          app.socket.request('audio.next', { from: b.itemId ?? null, auto: true }).catch(() => {});
        }
      }
    }
    if (this.el?.isConnected && this.el.offsetParent) { this._updateProgress(); this._paintPads(); }
  }

  _updateProgress() {
    const p = this._progress;
    if (!p || !p.seek.isConnected) return;
    const b = this.state.bgm;
    const info = this.app.audio.getTrackInfo?.('bgm');
    const d = info?.duration;
    const pos = this.posOf(b, d);
    p.time.textContent = `${fmtTime(pos)} / ${fmtTime(d)}`;
    if (!p.seek.matches(':active')) p.seek.value = d > 0 ? Math.min(1, pos / d) : 0;
    p.seek.disabled = !(d > 0);
    if (p.warn) p.warn.textContent = info?.failed ? (b?.yt ? '⚠️ O YouTube não carregou neste navegador (sem internet, bloqueado ou vídeo não permite incorporação).' : '⚠️ Não foi possível carregar este arquivo.') : '';
  }

  _paintPads() {
    const audio = this.app.audio;
    for (const [id, btn] of this._padEls || []) {
      const p = (this.state.pads || []).find(x => x.id === id);
      btn.classList.toggle('playing', !!(audio.isPadPlaying?.(id) || (p?.loop && p.playing)));
    }
  }

  // ------------------------------------------------------------------ interface
  render(el) {
    injectStyle();
    this.el = el;
    const top = el.scrollTop;
    clear(el);
    const app = this.app;
    const st = app.store;
    const a = this.state;
    const add = parts => el.append(...parts.filter(Boolean)); // (append(null) viraria o texto "null")
    if (st.isGM) {
      add([...this._mainSection(a), ...this._playlistSection(a), ...this._layersSection(a), ...this._padsSection(a), ...this._ambienceSection(a), ...this._spotsSection()]);
    } else {
      // jogadores: só o que está tocando
      const names = [a.bgm?.playing ? a.bgm.name : null, ...(a.layers || []).filter(l => l.playing !== false).map(l => l.name)].filter(Boolean);
      el.append(h('div.form-section', '🎼 Tocando agora'), h('div.now-playing', names.length ? names.map(n => h('div', '▶ ', n)) : h('div.hint', 'Nenhuma música no momento.')));
    }
    add(this._mixerSection());
    el.scrollTop = top;
    this._updateProgress();
  }

  _mainSection(a) {
    const b = a.bgm;
    const pl = a.playlist || [];
    const time = h('span.au-time', '');
    const seek = h('input', { type: 'range', min: 0, max: 1, step: 0.001, value: 0, title: 'Arraste para pular (todos acompanham)', onchange: e => this.seek(Number(e.target.value)) });
    const warn = h('div.warn', '');
    this._progress = { time, seek, warn };
    const box = h('div.now-playing.au-main',
      b ? h('div.au-title', h('b', b.playing ? '▶' : '⏸'), h('span', { title: b.yt ? 'YouTube: ' + b.yt : b.url }, `${srcIcon(b)} ${b.name || b.url || b.yt}`)) : h('div.hint', pl.length ? 'Nada tocando — ▶ toca a playlist do começo.' : 'Nada tocando. Importe músicas ou cole um link do YouTube abaixo.'),
      b ? h('div.au-progress', seek, time) : null,
      warn,
      h('div.panel-toolbar.au-ctrls',
        h('button', { title: 'Faixa anterior', disabled: !pl.length, onclick: () => this.next(-1) }, '⏮'),
        b ? h('button', { onclick: () => this.toggleBGM() }, b.playing ? '⏸ Pausar' : '▶ Continuar') : h('button.primary', { disabled: !pl.length, onclick: () => this.next(1) }, '▶ Tocar'),
        h('button', { title: 'Próxima faixa', disabled: !pl.length, onclick: () => this.next(1) }, '⏭'),
        h('button', { title: 'Parar', disabled: !b, onclick: () => this.stopBGM() }, '⏹'),
      ),
      h('label.form-row', h('span.form-label', 'No fim'), h('select', { title: 'O que acontece quando a faixa termina: vai para a próxima (e recomeça a lista), repete a mesma faixa ou toca a lista uma vez e para', onchange: e => this.setMode(e.target.value) }, MODES.map(([v, l]) => h('option', { value: v, selected: v === this.mode(a) }, l)))),
      b ? h('label.form-row', h('span.form-label', 'Volume'), h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: b.volume ?? 0.6, onchange: e => this.edit(s => { if (!s.bgm) return false; s.bgm.volume = Number(e.target.value); }) })) : null,
    );
    return [h('div.form-section', '🎼 Trilha principal (BGM / OST)'), box];
  }

  _playlistSection(a) {
    const pl = a.playlist || [];
    const files = h('input', { type: 'file', multiple: true, accept: ACCEPT, style: { display: 'none' }, onchange: e => { this.importFiles([...e.target.files], 'playlist'); e.target.value = ''; } });
    const ytIn = h('input', { type: 'text', placeholder: '🔗 Cole um link do YouTube…', value: this._ytDraft || '', oninput: e => { this._ytDraft = e.target.value; }, onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); this.addYouTube(ytIn.value); } } });
    const list = h('div.playlist.au-pl');
    pl.forEach((t, i) => list.append(this._plRow(a, t, i, pl.length)));
    if (!pl.length) list.append(h('div.hint', 'Playlist vazia: importe vários arquivos de uma vez, cole links do YouTube ou arraste áudios do computador para cá.'));
    // soltar arquivos do computador direto na lista
    list.addEventListener('dragover', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); list.classList.add('over'); } });
    list.addEventListener('dragleave', e => { if (e.target === list) list.classList.remove('over'); });
    list.addEventListener('drop', e => {
      list.classList.remove('over');
      if (!e.dataTransfer?.files?.length) return;
      e.preventDefault();
      this.importFiles([...e.dataTransfer.files], 'playlist');
    });
    return [
      h('div.form-section', `📋 Playlist (${pl.length})`),
      h('div.panel-toolbar.au-tools',
        h('button', { title: 'Importar músicas do computador (escolha várias de uma vez)', onclick: () => files.click() }, '📂 Importar'),
        h('button', { title: 'Escolher um áudio que já está na Biblioteca', onclick: () => this.pickFromLibrary('playlist') }, '🗂️ Biblioteca'),
        h('button.mini', { title: 'Ordenar de A a Z', disabled: pl.length < 2, onclick: () => this.sortPlaylist() }, 'A–Z'),
        h('button.mini', { title: 'Embaralhar a ordem', disabled: pl.length < 2, onclick: () => this.shufflePlaylist() }, '🔀'),
      ),
      h('div.au-yt', ytIn, h('button', { title: 'Adicionar o vídeo do YouTube à playlist (só o áudio toca)', onclick: () => this.addYouTube(ytIn.value) }, '📺 Adicionar')),
      list, files,
    ];
  }

  _plRow(a, t, i, n) {
    const b = a.bgm;
    const active = !!b && (b.itemId ? b.itemId === t.id : ((t.url && b.url === t.url) || (t.yt && b.yt === t.yt)));
    const row = h('div.pl-row.au-row' + (active ? '.active' : ''), { draggable: true, dataset: { id: t.id } },
      h('span.au-grip', { title: 'Arraste para reordenar' }, '⠿'),
      h('button.mini', { title: 'Tocar como trilha principal', onclick: () => this.playItem(t) }, active && b.playing ? '🔊' : '▶'),
      h('span.pl-name', { title: t.yt ? 'YouTube: ' + t.yt : t.url }, `${srcIcon(t)} ${t.name}`),
      h('button.mini', { title: 'Subir', disabled: i === 0, onclick: () => this.move(t.id, -1) }, '↑'),
      h('button.mini', { title: 'Descer', disabled: i === n - 1, onclick: () => this.move(t.id, 1) }, '↓'),
      h('button.mini', { title: 'Tocar junto (nova faixa simultânea)', onclick: () => this.addLayer(t) }, '＋'),
      h('button.mini', { title: 'Remover da playlist', onclick: () => this.removeItem(t.id) }, '✕'),
    );
    row.addEventListener('dragstart', e => { e.dataTransfer.setData('application/x-vtt-pl', t.id); e.dataTransfer.effectAllowed = 'move'; row.classList.add('dragging'); });
    row.addEventListener('dragend', () => row.classList.remove('dragging'));
    row.addEventListener('dragover', e => {
      if (![...e.dataTransfer.types].includes('application/x-vtt-pl')) return;
      e.preventDefault();
      const r = row.getBoundingClientRect();
      const after = e.clientY > r.top + r.height / 2;
      row.classList.toggle('drop-before', !after);
      row.classList.toggle('drop-after', after);
    });
    row.addEventListener('dragleave', () => row.classList.remove('drop-before', 'drop-after'));
    row.addEventListener('drop', e => {
      const id = e.dataTransfer.getData('application/x-vtt-pl');
      if (!id) return;
      e.preventDefault();
      e.stopPropagation();
      const after = row.classList.contains('drop-after');
      row.classList.remove('drop-before', 'drop-after');
      this.reorder(id, t.id, after);
    });
    return row;
  }

  _layersSection(a) {
    const L = a.layers || [];
    const list = h('div.playlist');
    for (const l of L) {
      const on = l.playing !== false;
      list.append(h('div.pl-row.au-row',
        h('button.mini', { title: on ? 'Pausar esta faixa' : 'Tocar esta faixa', onclick: () => this.toggleLayer(l.id) }, on ? '⏸' : '▶'),
        h('span.pl-name', { title: l.name }, `${srcIcon(l)} ${l.name}`),
        h('input.vol', { type: 'range', min: 0, max: 1, step: 0.01, value: l.volume ?? 0.6, title: 'Volume desta faixa', onchange: e => this.setLayer(l.id, { volume: Number(e.target.value) }) }),
        h('label.au-loop', { title: 'Repetir esta faixa' }, h('input', { type: 'checkbox', checked: l.loop !== false, onchange: e => this.setLayer(l.id, { loop: e.target.checked }) }), '🔁'),
        h('button.mini', { title: 'Remover esta faixa', onclick: () => this.removeLayer(l.id) }, '✕'),
      ));
    }
    if (!L.length) list.append(h('div.hint', 'Toque várias músicas ao mesmo tempo (ex.: base calma + tambores de batalha): use o ＋ de uma faixa da playlist. Cada faixa tem play/pausa, volume e repetição próprios.'));
    return [
      h('div.form-section', `🎚️ Faixas simultâneas (${L.length})`),
      L.length ? h('div.panel-toolbar', h('button.mini', { onclick: () => this.allLayers(true) }, '▶ Tocar todas'), h('button.mini', { onclick: () => this.allLayers(false) }, '⏸ Pausar todas')) : null,
      list,
    ];
  }

  _padsSection(a) {
    const pads = a.pads || [];
    const files = h('input', { type: 'file', multiple: true, accept: ACCEPT, style: { display: 'none' }, onchange: e => { this.importFiles([...e.target.files], 'pads'); e.target.value = ''; } });
    const grid = h('div.au-pads');
    this._padEls = new Map();
    for (const p of pads) {
      const fx = p.fx || {};
      const tags = [p.loop ? '🔁' : '', (p.rate ?? 1) !== 1 ? `×${(+p.rate).toFixed(2)}` : '', fx.echo > 0 ? 'eco' : '', fx.reverb > 0 ? 'reverb' : '', fx.muffle > 0 ? 'abaf.' : '', fx.radio > 0 ? 'rádio' : '', fx.distort > 0 ? 'dist.' : ''].filter(Boolean).join(' · ');
      const btn = h('button.au-pad', {
        title: `${p.name}\nClique: ${p.loop ? 'liga/desliga o loop' : 'toca para todos (clique de novo para parar)'} · botão direito: mais opções`,
        onclick: () => this.firePad(p),
        oncontextmenu: e => { e.preventDefault(); e.stopPropagation(); this.padMenu(p, e.clientX, e.clientY); },
      }, h('span.au-pad-icon', p.icon || '🔊'), h('span.au-pad-name', p.name), tags ? h('span.au-pad-fx', tags) : null);
      btn.style.setProperty('--pad', /^#[0-9a-f]{3,8}$/i.test(p.color || '') ? p.color : PAD_COLORS[0]);
      this._padEls.set(p.id, btn);
      grid.append(h('div.au-pad-wrap', btn, h('button.au-pad-edit', { title: 'Editar volume e efeitos', onclick: e => { e.stopPropagation(); this.editPad(p.id); } }, '⚙')));
    }
    if (!pads.length) grid.append(h('div.hint', { style: { gridColumn: '1 / -1' } }, 'Importe efeitos (porta rangendo, rugido, risada…) e toque para todos com um clique. ⚙ ajusta volume, velocidade/tom, eco, reverb, abafado, rádio, distorção e loop.'));
    return [
      h('div.form-section', `🎛️ Soundboard (${pads.length}) — toca para todos`),
      h('div.panel-toolbar.au-tools',
        h('button', { title: 'Importar áudios do computador (cada um vira um botão)', onclick: () => files.click() }, '📂 Importar'),
        h('button', { title: 'Escolher um áudio que já está na Biblioteca', onclick: () => this.pickFromLibrary('pads') }, '🗂️ Biblioteca'),
        h('button.danger', { title: 'Para todos os botões em todos os jogadores', disabled: !pads.length, onclick: () => this.stopAllPads() }, '⏹ Parar tudo'),
      ),
      grid, files,
    ];
  }

  _ambienceSection(a) {
    const amb = h('div.playlist');
    const files = h('input', { type: 'file', multiple: true, accept: ACCEPT, style: { display: 'none' }, onchange: e => { this.importFiles([...e.target.files], 'ambience'); e.target.value = ''; } });
    for (const l of a.ambience || []) {
      amb.append(h('div.pl-row.au-row',
        h('input', { type: 'checkbox', checked: l.playing !== false, title: 'Tocando', onchange: e => this.edit(s => { const x = (s.ambience || []).find(y => y.id === l.id); if (!x) return false; x.playing = e.target.checked; x.startedAt = this.now(); }) }),
        h('span.pl-name', l.name),
        h('input.vol', { type: 'range', min: 0, max: 1, step: 0.01, value: l.volume ?? 0.5, onchange: e => this.edit(s => { const x = (s.ambience || []).find(y => y.id === l.id); if (!x) return false; x.volume = Number(e.target.value); }) }),
        h('button.mini', { onclick: () => this.edit(s => { s.ambience = (s.ambience || []).filter(y => y.id !== l.id); }) }, '✕'),
      ));
    }
    if (!a.ambience?.length) amb.append(h('div.hint', 'Vento, tempestade, estática sobrenatural… (importe aqui ou Biblioteca → botão direito → Ambiência)'));
    return [
      h('div.form-section', '🌧️ Ambiência global'),
      h('div.panel-toolbar.au-tools', h('button.mini', { title: 'Importar ambiências do computador', onclick: () => files.click() }, '📂 Importar'), h('button.mini', { title: 'Escolher um áudio que já está na Biblioteca', onclick: () => this.pickFromLibrary('ambience') }, '🗂️ Biblioteca')),
      amb, files,
    ];
  }

  _spotsSection() {
    const app = this.app, st = app.store;
    const ents = Object.values(st.scene?.entities || {}).filter(e => e.kind === 'sound');
    const list = h('div.playlist');
    for (const e of ents) {
      const on = e.playing !== false && !!e.url;
      list.append(h('div.pl-row.au-row',
        h('button.mini', { title: on ? 'Pausar' : 'Tocar', disabled: !e.url, onclick: () => st.updateEntity(e.id, { playing: !on, startedAt: this.now() }).catch(err => app.toast(err.message, 'error')) }, on ? '⏸' : '▶'),
        h('span.pl-name', { title: e.url || 'sem áudio' }, `${e.area ? '🎵' : '🔊'} ${e.name || 'Som'}`, e.area ? h('small.au-dim', ` · raio ${e.radius ?? 12} m${e.duck > 0 ? ` · música geral −${Math.round(e.duck * 100)}%` : ''}`) : null),
        h('button.mini', { title: 'Mostrar no mapa', onclick: () => app.cameras.focusOn(e.position) }, '🎯'),
        h('button.mini', { title: 'Editar (área, raio, canal, efeito na música geral…)', onclick: () => import('../inspector.js').then(m => m.openInspector(app, e.id)) }, '✏️'),
      ));
    }
    if (!ents.length) list.append(h('div.hint', 'Nenhum som no mapa desta cena.'));
    return [
      h('div.form-section', '📍 Músicas e sons no mapa'),
      h('div.panel-toolbar.au-tools', h('button', { title: 'Cria uma música que só se ouve perto daquele lugar (taverna, templo, festa…)', onclick: () => this.addAreaMusic() }, '➕ Música numa área')),
      list,
      h('div.hint', '🎵 Música de área: sem direção, o volume cai com a distância até o raio; pode abaixar ou calar a música geral de quem está dentro. 🔊 Som pontual 3D: ferramenta 🔊 na barra lateral. Zonas de reverb: ferramenta 🎚️.'),
    ];
  }

  _mixerSection() {
    const app = this.app;
    const vols = app.settings.volumes;
    vols.fire ??= 1;
    const row = (key, label, title) => h('label.form-row', { title }, h('span.form-label', label), h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: vols[key] ?? 1, oninput: e => { vols[key] = Number(e.target.value); app.audio.setVolumes(vols); app.saveSettings(); } }));
    return [
      h('div.form-section', '🎚️ Mixer (só para você)'),
      row('master', 'Geral'), row('music', 'Música', 'Trilha, faixas simultâneas, YouTube e músicas de área'), row('ambience', 'Ambiência', 'Chuva, vento e ambiências'), row('effects', 'Efeitos/3D', 'Sons do mapa, armas, passos e soundboard'), row('fire', 'Fogo', 'Crepitar e ignição dos incêndios'), row('voice', 'Voz'),
      h('label.form-row', h('span.form-label', 'Ouvinte'), h('select', { onchange: e => { app.settings.listener = e.target.value; app.saveSettings(); } },
        h('option', { value: 'camera', selected: app.settings.listener === 'camera' }, 'Câmera'),
        h('option', { value: 'token', selected: app.settings.listener === 'token' }, 'Meu token'))),
    ];
  }
}
