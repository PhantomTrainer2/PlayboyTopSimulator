// Painel de chat: mensagens, rolagens (com espera da animação dos dados 3D), cartões de
// habilidade e comandos (/r, /gmr, /br, /sr, /w, /em, /ooc, /clear).
import { h, clear, contextMenu } from './dom.js';
import { escapeHtml, formatTime } from '../core/util.js';
import { parseFormula } from '../shared/formula.js';

const HELP = `Comandos: /r 1d20+5 [descrição] · /gmr (só mestre) · /br (às cegas) · /sr (só eu) · /w Nome mensagem · /em ação · /ooc fora do jogo${''}`;

export class ChatPanel {
  constructor(app, container) {
    this.app = app;
    this.el = container;
    this.reveal = new Map(); // messageId|rollId → Promise (animação em andamento)
    this.list = h('div.chat-list');
    this.input = h('textarea.chat-input', { rows: 2, placeholder: 'Mensagem ou /r 1d20+3 …', onkeydown: e => this._onKey(e) });
    this.speakerSel = h('select.chat-speaker', { title: 'Falar como' });
    this.modeSel = h('select.chat-mode', { title: 'Modo das rolagens' },
      h('option', { value: 'public' }, '🌐 Pública'), h('option', { value: 'gm' }, '🔒 Mestre'), h('option', { value: 'blind' }, '🙈 Às cegas'), h('option', { value: 'self' }, '👤 Só eu'));
    const quick = h('div.chat-quick', ['d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100'].map(d => h('button.die-btn', { title: 'Rolar 1' + d, onclick: e => this.app.rollFormula('1' + d, { flavor: '', rollMode: this.modeSel.value, actorId: this.speaker().actorId, multiplier: e.shiftKey }) }, d)));
    this.el.append(this.list, h('div.chat-controls', this.speakerSel, this.modeSel), quick, this.input, h('div.chat-help', HELP));
    this._refreshSpeakers();
    app.store.on('actors', () => this._refreshSpeakers());
    app.store.on('load', () => { this._refreshSpeakers(); this.renderAll(); });
    app.store.on('chat.message', (m, anim) => this.add(m, anim));
    app.store.on('chat.deleted', id => this.list.querySelector(`[data-id="${id}"]`)?.remove());
    app.store.on('chat.cleared', () => clear(this.list));
    app.store.on('chat.updated', (id, m) => { const old = this.list.querySelector(`[data-id="${id}"]`); if (old && m) old.replaceWith(this.render(m)); });
    app.interaction?.on('selection', () => this._refreshSpeakers());
    this.renderAll();
  }

  _refreshSpeakers() {
    const st = this.app.store;
    if (!st.state) return;
    const prev = this.speakerSel.value;
    clear(this.speakerSel);
    this.speakerSel.append(h('option', { value: '' }, '🧑 ' + (st.user?.name || 'Eu')));
    const actors = Object.values(st.state.actors).filter(a => !a.stub && st.ownsActor(a));
    for (const a of actors) this.speakerSel.append(h('option', { value: a.id }, '🎭 ' + a.name));
    this.speakerSel.value = [...this.speakerSel.options].some(o => o.value === prev) ? prev : (actors.length && !st.isGM ? actors[0].id : '');
  }

  /** Quem está falando agora (ficha e token). */
  speaker() {
    const st = this.app.store;
    let actorId = this.speakerSel.value || null;
    let tokenId = null;
    const sel = this.app.interaction?.selectedEntities().find(e => e.kind === 'token');
    if (sel && (st.isGM || st.ownsEntity(sel))) {
      if (!actorId || sel.actorId === actorId) { tokenId = sel.id; actorId = sel.actorId || actorId; }
    }
    if (actorId && !tokenId) tokenId = Object.values(st.scene?.entities || {}).find(e => e.kind === 'token' && e.actorId === actorId)?.id || null;
    return { actorId, tokenId };
  }

  renderAll() {
    clear(this.list);
    for (const m of this.app.store.state?.chat || []) this.list.appendChild(this.render(m));
    this.list.scrollTop = this.list.scrollHeight;
  }

  /** Nova mensagem: se houver animação de dados, espera terminar para revelar o resultado. */
  add(m, anim) {
    const el = this.render(m, true);
    this.list.appendChild(el);
    const scroll = () => { this.list.scrollTop = this.list.scrollHeight; };
    scroll();
    let wait = null;
    if (m.roll?.id && this.reveal.has(m.roll.id)) wait = this.reveal.get(m.roll.id);
    else if (anim && m.userId !== this.app.store.user.id) wait = this.app.playDiceAnim(anim, m.diceTheme);
    if (wait) {
      el.classList.add('rolling');
      wait.finally(() => { el.classList.remove('rolling'); el.replaceWith(this.render(m)); this.app.onRollRevealed?.(m); scroll(); });
    } else {
      this.app.onRollRevealed?.(m);
    }
    if (m.userId !== this.app.store.user.id) this.app.unreadChat?.();
  }

  render(m, fresh = false) {
    const st = this.app.store;
    const user = st.state.users[m.userId];
    const sp = m.speaker || {};
    const actor = sp.actorId ? st.actor(sp.actorId) : null;
    const img = sp.img || actor?.img;
    const cls = ['chat-msg', 'type-' + m.type];
    if (m.whisper?.length) cls.push('whisper');
    if (m.rollMode && m.rollMode !== 'public') cls.push('private');
    const head = h('div.msg-head',
      img ? h('img.msg-avatar', { src: img, alt: '' }) : h('span.msg-dot', { style: { background: user?.color || '#888' } }),
      h('span.msg-name', sp.name || user?.name || '???'),
      sp.name && user && sp.name !== user.name ? h('span.msg-user', `(${user.name})`) : null,
      m.whisper?.length ? h('span.msg-tag', '🤫 sussurro para ' + m.whisper.map(id => st.userName(id)).join(', ')) : null,
      m.rollMode === 'gm' ? h('span.msg-tag', '🔒 mestre') : m.rollMode === 'blind' ? h('span.msg-tag', '🙈 às cegas') : m.rollMode === 'self' ? h('span.msg-tag', '👤 privada') : null,
      h('span.msg-time', formatTime(m.ts)),
    );
    const body = h('div.msg-body');
    if (m.type === 'emote') body.append(h('em', `${sp.name || user?.name} ${m.text}`));
    else if (m.type === 'system') body.innerHTML = fmtText(m.text);
    else if (m.type === 'ooc') body.append(h('span.ooc', '(( '), h('span', { html: fmtText(m.text) }), h('span.ooc', ' ))'));
    else if (m.type === 'card') body.append(this.renderCard(m));
    else if (m.text) body.innerHTML = fmtText(m.text);
    if (m.roll) body.append(this.renderRoll(m, m.roll));
    for (const r of m.rolls || []) body.append(this.renderRoll(m, r));
    const el = h('div.' + cls.join('.'), { dataset: { id: m.id } }, m.type === 'system' ? null : head, body);
    el.addEventListener('contextmenu', ev => {
      ev.preventDefault();
      if (!st.isGM && m.userId !== st.user.id) return;
      contextMenu(ev.clientX, ev.clientY, [{ icon: '🗑', label: 'Apagar mensagem', danger: true, action: () => this.app.socket.request('chat.delete', { id: m.id }) }]);
    });
    return el;
  }

  renderRoll(m, r) {
    const dice = [];
    for (const t of r.terms || []) {
      if (!t.results?.length) continue;
      const g = h('span.dice-group', { title: t.notation || '' });
      for (const d of t.results) {
        const c = ['die', 'd' + (t.sides || '')];
        if (d.kept === false) c.push('dropped');
        if (d.crit || (t.sides && d.value === t.sides && t.sides === 20)) c.push('crit');
        if (d.fumble || (t.sides === 20 && d.value === 1)) c.push('fumble');
        if (d.exploded) c.push('exploded');
        g.append(h('span.' + c.join('.'), String(d.value)));
      }
      if (t.label) g.append(h('span.dice-label', t.label));
      dice.push(g);
    }
    const total = h('div.roll-total' + (r.isCrit ? '.crit' : '') + (r.isFumble ? '.fumble' : ''), String(r.total));
    const box = h('div.roll',
      m.flavor || r.flavor ? h('div.roll-flavor', m.flavor || r.flavor) : null,
      h('div.roll-formula', r.formula),
      dice.length ? h('div.roll-dice', dice) : null,
      r.breakdown ? h('div.roll-breakdown', r.breakdown) : null,
      total,
      r.outcome ? h('div.roll-outcome.' + (r.outcome.success ? 'success' : 'fail'), r.outcome.label) : null,
      !r.outcome && r.isCrit ? h('div.roll-note.crit', '✨ CRÍTICO!') : !r.outcome && r.isFumble ? h('div.roll-note.fumble', '💀 FALHA CRÍTICA') : null,
    );
    // botões de aplicação nos alvos
    const st = this.app.store;
    if (!st.isSpectator && !r.rules) { // testes de perícia (pacote de regras) não aplicam dano/cura
      const act = (mult, heal = false) => this.app.applyRollToTargets(Math.floor(r.total * mult), heal);
      box.append(h('div.roll-actions',
        h('button.mini', { title: 'Aplicar dano aos alvos', onclick: () => act(1) }, '⚔ Dano'),
        h('button.mini', { title: 'Metade do dano', onclick: () => act(0.5) }, '½'),
        h('button.mini', { title: 'Dobro do dano', onclick: () => act(2) }, '×2'),
        h('button.mini', { title: 'Curar alvos', onclick: () => act(1, true) }, '❤ Cura'),
      ));
    }
    return box;
  }

  renderCard(m) {
    const c = m.card || {};
    const card = h('div.chat-card', { style: c.color ? { '--card-color': c.color } : {} },
      h('div.card-head', c.icon ? h('span.card-icon', c.icon) : null, h('span.card-title', c.title || 'Habilidade'), c.cost ? h('span.card-cost', c.cost) : null),
      c.subtitle ? h('div.card-sub', c.subtitle) : null,
      c.description ? h('div.card-desc', { html: fmtText(c.description) }) : null,
    );
    const btns = h('div.card-actions');
    if (c.formula) btns.append(h('button.mini', { onclick: () => this.app.rollFormula(c.formula, { actorId: m.speaker?.actorId, flavor: c.title }) }, '🎲 ' + (c.actionLabel || 'Rolar')));
    if (c.condition?.id) btns.append(h('button.mini', { onclick: () => this.app.applyConditionToTargets(c.condition.id, c.condition.rounds) }, '✚ Aplicar condição'));
    if (c.area) btns.append(h('button.mini', { onclick: () => this.app.startTemplate(c.area) }, '🔺 Posicionar área'));
    if (c.save) btns.append(h('button.mini', { onclick: () => this.app.collectiveSave({ saveId: c.save.id, dc: c.save.dc, title: c.title }) }, '🛡 Teste dos alvos'));
    if (btns.childNodes.length) card.append(btns);
    return card;
  }

  _onKey(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const text = this.input.value.trim();
      if (!text) return;
      this.input.value = '';
      this.send(text);
    }
  }

  async send(text) {
    const app = this.app;
    const sp = this.speaker();
    const speaker = app.speakerFor(sp.actorId, sp.tokenId);
    const m = /^\/(\w+)\s*(.*)$/s.exec(text);
    try {
      if (!m) return await app.postChat({ type: 'text', text, speaker });
      const [, cmd, rest] = m;
      const rollCmd = { r: 'public', roll: 'public', gmr: 'gm', br: 'blind', sr: 'self' }[cmd];
      if (rollCmd) {
        const { formula, flavor } = splitFormula(rest);
        return await app.rollFormula(formula.trim() || '1d20', { actorId: sp.actorId, tokenId: sp.tokenId, flavor, rollMode: cmd === 'r' || cmd === 'roll' ? this.modeSel.value : rollCmd });
      }
      if (cmd === 'w' || cmd === 'whisper') {
        const users = Object.values(app.store.state.users);
        const target = users.sort((a, b) => b.name.length - a.name.length).find(u => rest.toLowerCase().startsWith(u.name.toLowerCase()));
        if (!target) return app.toast('Jogador não encontrado. Use /w Nome mensagem', 'error');
        return await app.postChat({ type: 'text', text: rest.slice(target.name.length).trim(), whisper: [target.id], speaker });
      }
      if (cmd === 'em' || cmd === 'me') return await app.postChat({ type: 'emote', text: rest, speaker });
      if (cmd === 'ooc') return await app.postChat({ type: 'ooc', text: rest, speaker: { name: app.store.user.name } });
      if (cmd === 'clear' && app.store.isGM) return await app.socket.request('chat.clear');
      if (cmd === 'help' || cmd === 'ajuda') return app.toast(HELP, 'info', 8000);
      app.toast('Comando desconhecido: /' + cmd, 'error');
    } catch (err) {
      app.toast(err.message, 'error');
    }
  }
}

/** Texto seguro com **negrito**, *itálico* e quebras de linha. */
export function fmtText(s) {
  return escapeHtml(s)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/\*(.+?)\*/g, '<i>$1</i>')
    .replace(/\n/g, '<br>');
}

/** Separa "1d20+5 Ataque com espada" em fórmula e descrição (aceita também "fórmula # descrição"). */
export function splitFormula(text) {
  const hash = text.indexOf('#');
  if (hash >= 0) return { formula: text.slice(0, hash).trim(), flavor: text.slice(hash + 1).trim() };
  const parts = text.trim().split(/\s+/);
  for (let i = parts.length; i > 0; i--) {
    const f = parts.slice(0, i).join(' ');
    try { parseFormula(f); return { formula: f, flavor: parts.slice(i).join(' ') }; } catch { /* tenta menor */ }
  }
  return { formula: text.trim(), flavor: '' };
}
