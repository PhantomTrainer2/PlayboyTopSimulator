// Diário (pacote H, pedido 58) — como o diário do Foundry: o mestre escreve entradas e escolhe quem pode
// ler/editar; cada jogador cria as próprias (privadas, ou compartilhadas). Texto rico simples, imagens
// (enviar, colar, arrastar ou da biblioteca), links para cenas, tokens, fichas e outras entradas.
// "📢 Mostrar aos jogadores" abre a entrada na tela deles. Sincronizado e salvo pelo servidor
// (server/mods/journal.js); o HTML é limpo nos dois lados (sanitize.js).
import { Emitter } from '../core/events.js';
import { h, clear, openWindow, closeWindow, isWindowOpen, modal, confirm, prompt } from '../ui/dom.js';
import { sanitizeHtml, htmlToText } from './sanitize.js';

const LEVEL_LABEL = { owner: '✍️ seu', edit: '✏️ pode editar', read: '👁 leitura', none: '🔒' };
const ICONS = ['📜', '📓', '📖', '🗺️', '🧭', '🏰', '⚔️', '🧪', '🔮', '👤', '🐉', '💀', '🗝️', '📌', '✉️', '🖼️'];

export class Journal extends Emitter {
  constructor(app) {
    super();
    this.app = app;
    this.entries = {};
    this.loaded = false;
    const s = app.socket;
    s.on('journal.upsert', m => {
      const had = this.entries[m.entry.id];
      this.entries[m.entry.id] = { ...m.entry, level: m.level };
      // aviso adiado: se o mestre estiver "mostrando" a entrada, o aviso de "mostrou" basta
      if (!had && this.loaded && m.entry.ownerId !== app.store.user?.id && m.entry.updatedBy !== app.store.user?.id) {
        const id = m.entry.id, title = m.entry.title;
        setTimeout(() => { if (this._shownAt?.[id] && Date.now() - this._shownAt[id] < 2000) return; app.toast(`📖 Nova entrada no diário: ${title}`, 'info', 4500); }, 400);
      }
      this.emit('changed', m.entry.id);
    });
    s.on('journal.removed', m => {
      if (!this.entries[m.id]) return;
      delete this.entries[m.id];
      if (isWindowOpen('journal-' + m.id)) closeWindow('journal-' + m.id);
      this.emit('changed', m.id);
    });
    s.on('journal.show', m => {
      const e = this.entries[m.id];
      if (!e) return;
      (this._shownAt ||= {})[m.id] = Date.now();
      app.toast(`📢 ${app.store.userName(m.by)} mostrou: ${e.title}`, 'info', 4000);
      this.open(m.id);
    });
    s.on('welcome', () => this.load());
    app.store.on('load', () => this.load());
  }

  get st() { return this.app.store; }

  async load() {
    try {
      const r = await this.app.socket.request('journal.list', {});
      this.entries = r.entries || {};
      this.loaded = true;
      this.emit('changed');
    } catch (e) { console.warn('[diário]', e?.message || e); }
  }

  list() { return Object.values(this.entries); }
  canEdit(e) { return ['owner', 'edit'].includes(e?.level); }
  isOwner(e) { return e?.level === 'owner'; }

  save(entry) { return this.app.socket.request('journal.save', { entry }); }
  remove(id) { return this.app.socket.request('journal.delete', { id }); }
  show(id, userIds, grant) { return this.app.socket.request('journal.show', { id, userIds, grant }); }

  async create(data = {}) {
    const gm = this.st.isGM;
    try {
      const r = await this.save({ title: data.title || 'Nova entrada', icon: data.icon || (gm ? '📜' : '📓'), folder: data.folder || '', html: data.html || '<p></p>', perms: { default: 'none' } });
      // espera o eco do servidor para abrir já editando
      const wait = Date.now();
      while (!this.entries[r.id] && Date.now() - wait < 3000) await new Promise(res => setTimeout(res, 50));
      this.open(r.id, { edit: true });
      return r.id;
    } catch (e) { this.app.toast(e.message, 'error'); return null; }
  }

  // ================================================================ aba
  renderPanel(el) {
    const st = this.st;
    const search = h('input', { type: 'search', placeholder: '🔎 Procurar no diário…' });
    const list = h('div.jr-list');
    el.append(
      h('div.panel-toolbar', h('button.primary', { onclick: () => this.create() }, '➕ Nova entrada'), search),
      list,
      h('p.hint', st.isGM ? 'Suas entradas começam privadas: use 🔐 para escolher quem lê/edita e 📢 para mostrar na tela dos jogadores.' : 'Suas entradas são só suas (o mestre também vê). Use 🔐 para compartilhar com outros jogadores.'),
    );
    const draw = () => {
      clear(list);
      const q = search.value.trim().toLowerCase();
      const users = st.state?.users || {};
      const all = this.list().filter(e => !q || (e.title || '').toLowerCase().includes(q) || htmlToText(e.html).toLowerCase().includes(q) || (e.folder || '').toLowerCase().includes(q));
      if (!all.length) { list.append(h('div.empty', q ? 'Nada encontrado.' : 'O diário está vazio.')); return; }
      const byGM = e => users[e.ownerId]?.role === 'gm' || (e.gm && !users[e.ownerId]);
      const groups = new Map();
      for (const e of all) {
        const g = byGM(e) ? (e.folder ? `📁 ${e.folder}` : '📜 Do mestre') : e.ownerId === st.user.id ? (e.folder ? `📁 ${e.folder}` : '📓 Minhas anotações') : `🤝 De ${st.userName(e.ownerId)}`;
        if (!groups.has(g)) groups.set(g, []);
        groups.get(g).push(e);
      }
      for (const [g, items] of [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
        list.append(h('div.form-section', g));
        for (const e of items.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))) {
          const shared = e.perms && (e.perms.default !== 'none' || Object.values(e.perms.users || {}).some(v => v && v !== 'none'));
          list.append(h('button.jr-item', { onclick: () => this.open(e.id) },
            h('span.jr-icon', e.icon || '📜'),
            h('span.jr-main', h('b', e.title || 'Sem título'), h('small', htmlToText(e.html).slice(0, 80) || '—')),
            h('span.jr-badge', { title: e.level === 'owner' ? (shared ? 'Compartilhada' : 'Privada') : '' }, e.level === 'owner' ? (shared ? '👥' : '🔒') : LEVEL_LABEL[e.level]?.split(' ')[0] || '')));
        }
      }
    };
    search.addEventListener('input', draw);
    this.on('changed', draw);
    draw();
  }

  // ================================================================ janela da entrada
  open(id, { edit = false } = {}) {
    const e = this.entries[id];
    if (!e) return;
    const wid = 'journal-' + id;
    const body = h('div.jr-win');
    const w = openWindow(wid, { title: `${e.icon || '📜'} ${e.title}`, content: body, width: 560, height: 560, className: 'journal-win', onClose: () => { off(); } });
    const off = this.on('changed', cid => {
      if (cid && cid !== id) return;
      if (!this.entries[id]) return;
      if (w.state?.editing) { w.state.remoteChanged = true; this._notice(w); return; }
      this._renderView(w, id);
    });
    w.state = { editing: false };
    if (edit && this.canEdit(e)) this._renderEdit(w, id); else this._renderView(w, id);
  }

  _notice(w) {
    const n = w.body.querySelector('.jr-notice');
    if (n) n.style.display = '';
  }

  _renderView(w, id) {
    const e = this.entries[id];
    const st = this.st;
    w.state.editing = false;
    w.titleEl.textContent = `${e.icon || '📜'} ${e.title}`;
    const body = w.body.querySelector('.jr-win') || w.body;
    clear(body);
    const content = h('div.jr-content');
    content.innerHTML = sanitizeHtml(e.html || '');
    for (const a of content.querySelectorAll('a[href]:not([data-link])')) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
    content.addEventListener('click', ev => this._onLink(ev));
    const when = e.updatedAt ? new Date(e.updatedAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '';
    body.append(
      h('div.jr-head',
        h('div.jr-meta', `por ${st.userName(e.ownerId)}${when ? ' · ' + when : ''}${e.updatedBy && e.updatedBy !== e.ownerId ? ' (editado por ' + st.userName(e.updatedBy) + ')' : ''}`),
        h('div.panel-toolbar',
          this.canEdit(e) ? h('button.mini.primary', { onclick: () => this._renderEdit(w, id) }, '✏️ Editar') : null,
          this.isOwner(e) ? h('button.mini', { onclick: () => this.permsDialog(id) }, '🔐 Permissões') : null,
          this.isOwner(e) ? h('button.mini', { onclick: () => this.showDialog(id) }, '📢 Mostrar') : null,
          this.isOwner(e) ? h('button.mini.danger', { onclick: async () => { if (await confirm('Apagar a entrada?', e.title)) this.remove(id).catch(err => this.app.toast(err.message, 'error')); } }, '🗑') : null)),
      content,
    );
    if (!htmlToText(e.html) && !/<img/i.test(e.html || '')) content.append(h('p.hint', this.canEdit(e) ? 'Entrada vazia — clique em ✏️ Editar.' : '(vazia)'));
  }

  _renderEdit(w, id) {
    const e = this.entries[id];
    const app = this.app, st = this.st;
    w.state = { editing: true, remoteChanged: false, baseRev: e.rev };
    const body = w.body.querySelector('.jr-win') || w.body;
    clear(body);
    const title = h('input.jr-title', { type: 'text', value: e.title || '', maxlength: 120, placeholder: 'Título' });
    const iconBtn = h('button.jr-iconbtn', { title: 'Ícone', onclick: async () => { const v = await pickIcon(e.icon); if (v) { iconBtn.textContent = v; iconBtn.dataset.v = v; } } }, e.icon || '📜');
    iconBtn.dataset.v = e.icon || '📜';
    const folder = this.isOwner(e) ? h('input.jr-folder', { type: 'text', value: e.folder || '', placeholder: 'Pasta (opcional)', maxlength: 60 }) : null;
    const ed = h('div.jr-editor', { contenteditable: 'true', spellcheck: 'true' });
    ed.innerHTML = sanitizeHtml(e.html || '<p></p>');
    for (const inp of [title, folder].filter(Boolean)) inp.addEventListener('keydown', ev => ev.stopPropagation());
    ed.addEventListener('keydown', ev => {
      ev.stopPropagation();
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 's') { ev.preventDefault(); save(false); }
    });
    const cmd = (c, v = null) => { ed.focus(); document.execCommand(c, false, v); };
    const insertHtml = html => { ed.focus(); restoreSel(); document.execCommand('insertHTML', false, sanitizeHtml(html)); };
    let savedRange = null;
    const keepSel = () => { const s = window.getSelection(); if (s.rangeCount && ed.contains(s.anchorNode)) savedRange = s.getRangeAt(0).cloneRange(); };
    const restoreSel = () => { if (!savedRange) return; const s = window.getSelection(); s.removeAllRanges(); s.addRange(savedRange); };
    ed.addEventListener('keyup', keepSel); ed.addEventListener('mouseup', keepSel); ed.addEventListener('blur', keepSel);
    const tb = (label, title2, fn) => h('button.jr-tb', { title: title2, onmousedown: ev => ev.preventDefault(), onclick: fn }, label);
    const uploadImages = async files => {
      for (const f of files) {
        if (!/^image\//.test(f.type)) continue;
        try { const a = await app.uploadFile(f); insertHtml(`<img src="${a.url}" alt="${(f.name || '').replace(/"/g, '')}">`); }
        catch (err) { app.toast('Imagem: ' + err.message, 'error'); }
      }
    };
    ed.addEventListener('paste', ev => {
      const files = [...(ev.clipboardData?.files || [])].filter(f => /^image\//.test(f.type));
      if (files.length) { ev.preventDefault(); keepSel(); uploadImages(files); return; }
      const html = ev.clipboardData?.getData('text/html');
      if (html) { ev.preventDefault(); document.execCommand('insertHTML', false, sanitizeHtml(html)); }
    });
    ed.addEventListener('drop', ev => {
      const files = [...(ev.dataTransfer?.files || [])].filter(f => /^image\//.test(f.type));
      if (files.length) { ev.preventDefault(); uploadImages(files); }
    });
    const fileIn = h('input', { type: 'file', accept: 'image/*', multiple: true, style: { display: 'none' }, onchange: ev => { uploadImages([...ev.target.files]); ev.target.value = ''; } });
    const toolbar = h('div.jr-toolbar',
      tb('B', 'Negrito (Ctrl+B)', () => cmd('bold')), tb('I', 'Itálico (Ctrl+I)', () => cmd('italic')), tb('U', 'Sublinhado', () => cmd('underline')), tb('S̶', 'Riscado', () => cmd('strikeThrough')),
      tb('H1', 'Título', () => cmd('formatBlock', 'H2')), tb('H2', 'Subtítulo', () => cmd('formatBlock', 'H3')), tb('¶', 'Parágrafo', () => cmd('formatBlock', 'P')),
      tb('•', 'Lista', () => cmd('insertUnorderedList')), tb('1.', 'Lista numerada', () => cmd('insertOrderedList')), tb('❝', 'Citação', () => cmd('formatBlock', 'BLOCKQUOTE')), tb('―', 'Linha', () => cmd('insertHorizontalRule')),
      h('input.jr-color', { type: 'color', value: '#e8b04b', title: 'Cor do texto', onmousedown: keepSel, onchange: ev => { restoreSel(); cmd('foreColor', ev.target.value); } }),
      tb('🔗', 'Link (endereço)', async () => { keepSel(); const u = await prompt('Endereço do link', 'https://'); if (u) { restoreSel(); const sel = window.getSelection()?.toString(); if (sel) cmd('createLink', u); else insertHtml(`<a href="${u.replace(/"/g, '')}">${u.replace(/</g, '&lt;')}</a>`); } }),
      tb('🖼️', 'Imagem (enviar do computador)', () => { keepSel(); fileIn.click(); }),
      tb('🗂️', 'Imagem da biblioteca / endereço', async () => { keepSel(); const u = await app.pickAsset?.('image'); if (u) insertHtml(`<img src="${u}">`); }),
      tb('🗺️', 'Link para uma cena', async () => { keepSel(); const r = await this._pick('scene'); if (r) insertHtml(`<a data-link="scene:${r.id}" href="#">🗺️ ${esc(r.name)}</a>&nbsp;`); }),
      tb('♟️', 'Link para um token', async () => { keepSel(); const r = await this._pick('token'); if (r) insertHtml(`<a data-link="token:${r.id}" href="#">♟️ ${esc(r.name)}</a>&nbsp;`); }),
      tb('📄', 'Link para uma ficha', async () => { keepSel(); const r = await this._pick('actor'); if (r) insertHtml(`<a data-link="actor:${r.id}" href="#">📄 ${esc(r.name)}</a>&nbsp;`); }),
      tb('📖', 'Link para outra entrada', async () => { keepSel(); const r = await this._pick('entry', id); if (r) insertHtml(`<a data-link="entry:${r.id}" href="#">📖 ${esc(r.name)}</a>&nbsp;`); }),
      tb('⌫', 'Limpar formatação', () => cmd('removeFormat')),
      fileIn,
    );
    const status = h('span.jr-status');
    const save = async (close) => {
      const html = sanitizeHtml(ed.innerHTML);
      const data = { id, title: title.value.trim() || 'Sem título', icon: iconBtn.dataset.v, html, baseRev: w.state.baseRev };
      if (folder) data.folder = folder.value.trim();
      status.textContent = 'Salvando…';
      try {
        const r = await this.save(data);
        w.state.baseRev = r.rev;
        status.textContent = '✔ Salvo';
        setTimeout(() => { if (status.isConnected) status.textContent = ''; }, 1500);
        if (close) { w.state.editing = false; this._renderView(w, id); }
      } catch (err) {
        status.textContent = '';
        if (/^CONFLITO/.test(err.message)) {
          const choice = await modal({ title: '⚠️ Alguém salvou antes', content: h('p', 'Outra pessoa alterou esta entrada enquanto você editava.'), buttons: [{ label: 'Cancelar', value: null }, { label: 'Descartar as minhas', value: 'reload' }, { label: 'Sobrescrever com as minhas', primary: true, danger: true, value: 'force' }] });
          if (choice === 'force') { data.force = true; try { const r = await this.save(data); w.state.baseRev = r.rev; if (close) this._renderView(w, id); } catch (e2) { app.toast(e2.message, 'error'); } }
          if (choice === 'reload') this._renderEdit(w, id);
        } else app.toast(err.message, 'error');
      }
    };
    body.append(
      h('div.jr-edit-head', iconBtn, title, folder),
      h('div.jr-notice', { style: { display: 'none' } }, '⚠️ Esta entrada foi alterada por outra pessoa enquanto você editava. ', h('button.mini', { onclick: () => this._renderEdit(w, id) }, 'Recarregar')),
      toolbar, ed,
      h('div.form-actions', status, h('button', { onclick: () => { w.state.editing = false; this._renderView(w, id); } }, 'Cancelar'), h('button', { onclick: () => save(false) }, '💾 Salvar'), h('button.primary', { onclick: () => save(true) }, '✔ Salvar e fechar')),
    );
    setTimeout(() => ed.focus(), 30);
  }

  async _pick(kind, exceptId = null) {
    const st = this.st;
    let opts = [];
    if (kind === 'scene') opts = Object.values(st.state.scenes || {}).map(s => ({ id: s.id, name: s.name || 'Cena' }));
    if (kind === 'token') {
      const sel = this.app.interaction.selectedEntities().filter(e => e.kind === 'token');
      opts = [...sel, ...Object.values(st.scene?.entities || {}).filter(e => e.kind === 'token' && !sel.includes(e))].map(e => ({ id: e.id, name: e.name || st.actor(e.actorId)?.name || 'Token' }));
    }
    if (kind === 'actor') opts = Object.values(st.state.actors || {}).filter(a => !a.stub || st.isGM).map(a => ({ id: a.id, name: a.name || 'Ficha' }));
    if (kind === 'entry') opts = this.list().filter(e => e.id !== exceptId).map(e => ({ id: e.id, name: e.title }));
    if (!opts.length) { this.app.toast('Nada para escolher.', 'info'); return null; }
    const sel = h('select', opts.map((o, i) => h('option', { value: i }, o.name)));
    const ok = await modal({ title: { scene: '🗺️ Link para cena', token: '♟️ Link para token', actor: '📄 Link para ficha', entry: '📖 Link para entrada' }[kind], content: sel, buttons: [{ label: 'Cancelar', value: false }, { label: 'Inserir', primary: true, value: true }] });
    return ok ? opts[+sel.value] : null;
  }

  _onLink(ev) {
    const a = ev.target.closest('a[data-link]');
    if (!a) return;
    ev.preventDefault();
    const [kind, id] = a.dataset.link.split(':');
    const app = this.app, st = this.st;
    if (kind === 'entry') { if (this.entries[id]) this.open(id); else app.toast('Você não tem acesso a essa entrada.', 'info'); return; }
    if (kind === 'actor') { const ac = st.actor(id); if (ac && !ac.stub) app.openSheet(id); else app.toast('Você não pode ver essa ficha.', 'info'); return; }
    if (kind === 'scene') {
      if (st.isGM && st.state.scenes[id]) { st.viewScene(id); app.toast(`🗺️ Vendo “${st.state.scenes[id].name}” (só você). Ative em 🗺️ Cenas para levar os jogadores.`, 'info', 5000); return; }
      app.toast(id === st.state.activeSceneId ? 'Você já está nessa cena.' : 'Essa cena não está aberta para os jogadores.', 'info');
      return;
    }
    if (kind === 'token') {
      const e = st.entity(id);
      if (!e) return app.toast('Esse token não está nesta cena (ou está escondido).', 'info');
      app.cameras.focusOn(e.position);
      if (st.isGM || st.ownsEntity(e)) app.interaction.select([id]);
    }
  }

  // ================================================================ diálogos
  async permsDialog(id) {
    const e = this.entries[id];
    if (!e) return;
    const st = this.st;
    const LV = [['none', '🔒 Nenhum'], ['read', '👁 Ler'], ['edit', '✏️ Editar']];
    const def = h('select', LV.map(([v, l]) => h('option', { value: v, selected: (e.perms?.default || 'none') === v }, l)));
    const users = Object.values(st.state.users || {}).filter(u => !u.stream && u.id !== e.ownerId && u.role !== 'gm');
    const rows = users.map(u => {
      const s = h('select', { dataset: { uid: u.id } }, h('option', { value: '' }, '— padrão'), LV.map(([v, l]) => h('option', { value: v, selected: e.perms?.users?.[u.id] === v }, l)));
      return h('label.form-row', h('span.form-label', h('span.jr-dot', { style: { background: u.color } }), ' ', u.name), s);
    });
    const ok = await modal({
      title: `🔐 Quem vê “${e.title}”`, width: 420,
      content: h('div.form', h('label.form-row', h('span.form-label', 'Todos os jogadores'), def), h('div.form-section', 'Por jogador'), rows.length ? rows : h('div.hint', 'Nenhum outro jogador na mesa ainda.'), h('p.hint', 'O mestre sempre vê tudo.')),
      buttons: [{ label: 'Cancelar', value: false }, { label: 'Salvar', primary: true, value: true }],
    });
    if (!ok) return;
    const perms = { default: def.value, users: {} };
    for (const r of rows) { const s = r.querySelector('select'); if (s.value) perms.users[s.dataset.uid] = s.value; }
    this.save({ id, perms }).catch(err => this.app.toast(err.message, 'error'));
  }

  async showDialog(id) {
    const e = this.entries[id];
    if (!e) return;
    const st = this.st;
    const users = Object.values(st.state.users || {}).filter(u => !u.stream && u.online && u.id !== st.user.id);
    if (!users.length) return this.app.toast('Ninguém online para mostrar.', 'info');
    const boxes = users.map(u => h('label.check-row', h('input', { type: 'checkbox', checked: true, dataset: { uid: u.id } }), u.name));
    const grant = h('input', { type: 'checkbox', checked: true });
    const ok = await modal({ title: `📢 Mostrar “${e.title}”`, content: h('div', ...boxes, h('label.check-row', grant, 'Dar permissão de leitura a quem ainda não tem')), buttons: [{ label: 'Cancelar', value: false }, { label: 'Mostrar', primary: true, value: true }] });
    if (!ok) return;
    const ids = boxes.map(b => b.querySelector('input')).filter(i => i.checked).map(i => i.dataset.uid);
    if (!ids.length) return;
    try { const r = await this.show(id, ids.length === users.length ? null : ids, grant.checked); this.app.toast(`📢 Mostrada para ${r.shown} pessoa(s).`, 'ok'); }
    catch (err) { this.app.toast(err.message, 'error'); }
  }
}

const esc = s => String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function pickIcon(cur) {
  let chosen = null;
  const grid = h('div.jr-icons', ICONS.map(i => h('button.jr-iconbtn' + (i === cur ? '.on' : ''), { onclick: ev => { chosen = i; for (const b of grid.children) b.classList.toggle('on', b === ev.currentTarget); } }, i)));
  const ok = await modal({ title: 'Ícone', content: grid, buttons: [{ label: 'Cancelar', value: false }, { label: 'OK', primary: true, value: true }] });
  return ok ? chosen : null;
}
