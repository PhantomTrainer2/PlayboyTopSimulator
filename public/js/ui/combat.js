// Rastreador de turnos e iniciativa: linha do tempo gráfica, ordenação automática, destaque do
// token ativo e contagem regressiva de efeitos/condições por rodada.
import { h, clear, contextMenu } from './dom.js';
import { deepClone, uid } from '../core/util.js';

export class CombatTracker {
  constructor(app) {
    this.app = app;
    this.timeline = h('div.timeline');
    document.body.appendChild(this.timeline);
    this.panel = null;
    app.store.on('combat', (c, prev, m) => this._onCombat(c, prev, m));
    app.store.on('load', () => this.refresh());
    app.store.on('actor.updated', () => this.refresh());
    app.scenes.on('entity.changed', e => { if (e.kind === 'token') this.refreshSoon(); });
  }

  get combat() { return this.app.store.state?.combat || { active: false, combatants: [] }; }

  refreshSoon() { clearTimeout(this._t); this._t = setTimeout(() => this.refresh(), 150); }

  _onCombat(c, prev, m) {
    this.refresh();
    if (m?.turnChanged && c.active) {
      const cur = c.combatants[c.turn];
      if (cur) {
        this.app.audio?.playOneShot('notify', { volume: 0.4 });
        if (cur.tokenId && this.app.store.ownsEntity(this.app.store.entity(cur.tokenId)) && !this.app.store.isGM) this.app.toast(`⚔️ É o seu turno, ${cur.name}!`, 'ok');
        this.app.director?.onTurn(cur);
      }
    }
  }

  /** Atualiza destaque no token ativo, linha do tempo e painel. */
  refresh() {
    const c = this.combat;
    const activeId = c.active ? c.combatants[c.turn]?.tokenId : null;
    for (const v of this.app.scenes.tokens()) v.activeTurn = v.e.id === activeId;
    this._renderTimeline();
    if (this.panel) this.renderPanel(this.panel);
  }

  _effectsOf(cb) {
    const st = this.app.store;
    const actor = st.actor(cb.actorId);
    const tok = cb.tokenId ? st.entity(cb.tokenId) : null;
    const list = (actor ? actor.effects : tok?.effects) || [];
    const sys = st.system(actor?.systemId);
    return list.map(f => ({ ...f, icon: f.icon || sys?.conditions?.find(x => x.id === f.conditionId)?.icon || '❗' }));
  }

  _renderTimeline() {
    const c = this.combat;
    const st = this.app.store;
    clear(this.timeline);
    const waiting = !!c.awaitingInitiative;
    this.timeline.classList.toggle('show', (!!c.active || waiting) && c.combatants.length > 0);
    if (!c.active && !waiting) return;
    if (waiting) {
      this.timeline.append(h('div.tl-round', '🎲 Iniciativa'));
      for (const cb of c.combatants) {
        if (cb.hidden && !st.isGM) continue;
        const mine = !st.isGM && cb.tokenId && st.ownsEntity(st.entity(cb.tokenId));
        this.timeline.append(h('div.tl-item' + (cb.initiative == null ? '.pending' : ''), { title: `${cb.name} — ${cb.initiative ?? 'aguardando rolagem'}`, onclick: () => (mine && cb.initiative == null ? this.rollOne(cb) : this._focus(cb)) },
          cb.img ? h('img', { src: cb.img, alt: '' }) : h('div.tl-initial', (cb.name || '?')[0]),
          h('div.tl-init', cb.initiative ?? '?')));
      }
      const myPending = c.combatants.filter(cb => cb.initiative == null && cb.tokenId && !st.isGM && st.ownsEntity(st.entity(cb.tokenId)));
      if (myPending.length) this.timeline.append(h('button.tl-next', { onclick: () => myPending.forEach(cb => this.rollOne(cb)) }, '🎲 Rolar minha iniciativa'));
      if (st.isGM) this.timeline.append(h('button.tl-next', { onclick: () => this.start(true) }, '▶ Começar mesmo assim'));
      return;
    }
    this.timeline.append(h('div.tl-round', `Rodada ${c.round}`));
    const n = c.combatants.length;
    // ordem a partir do turno atual
    for (let k = 0; k < Math.min(n, 12); k++) {
      const i = (c.turn + k) % n;
      const cb = c.combatants[i];
      if (cb.hidden && !this.app.store.isGM) continue;
      const fx = this._effectsOf(cb);
      const owners = (() => { const e = cb.tokenId && st.entity(cb.tokenId); const ids = [...(e?.ownerIds || []), ...(st.actor(cb.actorId)?.ownerIds || [])]; return [...new Set(ids)].map(id => st.userName(id)).join(', '); })();
      const el = h('div.tl-item' + (k === 0 ? '.active' : '') + (cb.defeated ? '.defeated' : '') + (cb.hidden ? '.hidden' : ''),
        { title: `${cb.name} — iniciativa ${cb.initiative ?? '?'}${owners ? ' — ' + owners : ''}${st.isGM ? ' (clique: opções)' : ''}`, onclick: ev => (st.isGM ? this._gmMenu(cb, ev) : this._focus(cb)) },
        cb.img ? h('img', { src: cb.img, alt: '' }) : h('div.tl-initial', (cb.name || '?')[0]),
        h('div.tl-init', cb.initiative ?? '–'),
        fx.length ? h('div.tl-fx', fx.slice(0, 3).map(f => h('span', { title: `${f.label || f.conditionId}${f.rounds != null ? ` (${f.rounds})` : ''}` }, f.icon))) : null,
      );
      this.timeline.append(el);
    }
    const cur = c.combatants[c.turn];
    const mine = cur && (st.isGM || (cur.tokenId && st.ownsEntity(st.entity(cur.tokenId))));
    if (c.settings?.limitDistance && cur) this.timeline.append(h('div.tl-move', { title: 'Deslocamento usado neste turno' }, `🦶 ${(cur.moved || 0).toFixed(1)}/${cur.speed ?? c.settings.speed ?? 9}`));
    // V8 (2.1b): economia de ações do combatente da vez (1 ação + 1 ação bônus por turno; o mestre ajusta os ataques por ação)
    if (c.settings?.restrict && cur) {
      const lim = Math.max(1, Number(c.settings.attacksPerAction) || 1), used = cur.acted || 0;
      this.timeline.append(h('div.tl-act', { title: `Ação: ${used}/${lim} usada(s) neste turno · Ação bônus: ${cur.bonus ? 'usada' : 'livre'}` }, `Ação ${used >= lim ? '✗' : '✓'}${lim > 1 ? ` ${Math.max(0, lim - used)}/${lim}` : ''} · Bônus ${cur.bonus ? '✗' : '✓'}`));
    }
    if (c.settings?.restrict) this.timeline.append(h('div.tl-lock', { title: c.settings.freeMove ? 'Movimento livre liberado pelo mestre' : 'Só quem está no turno pode agir' }, c.settings.freeMove ? '🔓' : '🔒'));
    if (mine) this.timeline.append(h('button.tl-next', { onclick: () => this.next() }, st.isGM ? 'Próximo ▶' : 'Encerrar turno ▶'));
  }

  _gmMenu(cb, ev) {
    contextMenu(ev.clientX, ev.clientY + 10, [
      { header: cb.name },
      { icon: '▶', label: 'Definir como turno atual', action: () => this.setTurn(cb.id) },
      { icon: '🎯', label: 'Focar câmera', action: () => this._focus(cb) },
      { icon: '🎥', label: 'Câmera de todos nas costas dele', action: () => this.app.cinematicOTS?.(cb.tokenId, true) },
      { icon: '💀', label: cb.defeated ? 'Reviver' : 'Marcar derrotado', action: () => this.patchCombatant(cb.id, { defeated: !cb.defeated }) },
      '-',
      { icon: '🗑', label: 'Remover do combate', danger: true, action: () => this.remove(cb.id) },
    ]);
  }

  _focus(cb) {
    const v = cb.tokenId && this.app.scenes.view(cb.tokenId);
    if (v) { this.app.cameras.focusOn(v.displayPos); this.app.interaction.select([cb.tokenId]); }
  }

  // ---------------------------------------------------------------- ações do mestre
  async _save(combat) {
    await this.app.socket.request('combat.update', { combat });
  }

  _isPlayerCombatant(cb) {
    const e = cb.tokenId && this.app.store.entity(cb.tokenId);
    if (e) return this.app.scenes.isPlayerOwned(e);
    const a = this.app.store.actor(cb.actorId);
    return !!a && (a.ownerIds || []).some(id => this.app.store.state.users[id]?.role === 'player');
  }

  /**
   * Inicia o combate: NPCs rolam iniciativa sozinhos; se faltar a dos jogadores, o combate fica
   * "aguardando iniciativa" e começa automaticamente quando todos rolarem (a barra se organiza sozinha).
   */
  async start(force = false) {
    const c = deepClone(this.combat);
    c.settings ||= {};
    if (!c.combatants.length) {
      const sel = this.app.interaction.selectedEntities().filter(e => e.kind === 'token');
      if (sel.length) return this.addTokens(sel.map(e => e.id), true);
      return this.app.toast('Adicione tokens ao combate (selecione e clique em "Adicionar").', 'error');
    }
    for (const cb of c.combatants) if (cb.initiative == null && !this._isPlayerCombatant(cb)) cb.initiative = await this._rollInit(cb, true);
    const missing = c.combatants.filter(cb => cb.initiative == null);
    this._sort(c);
    if (missing.length && !force) {
      c.active = false; c.awaitingInitiative = true; c.round = 0; c.turn = 0;
      await this._save(c);
      await this.app.postChat({ type: 'system', text: `⚔️ **Combate!** Rolem iniciativa: ${missing.map(m => m.name).join(', ')} — o turno começa sozinho quando todos rolarem.` });
      return;
    }
    for (const cb of c.combatants) if (cb.initiative == null) cb.initiative = 0;
    this._sort(c);
    c.active = true; c.awaitingInitiative = false; c.round = 1; c.turn = 0;
    await this._save(c);
    await this.app.postChat({ type: 'system', text: '⚔️ **Combate iniciado!**' + (c.settings.restrict ? ' Movimento restrito ao turno de cada um.' : '') });
  }

  async setTurn(id) {
    const c = deepClone(this.combat);
    const i = c.combatants.findIndex(x => x.id === id);
    if (i < 0) return;
    if (!c.active) { c.active = true; c.awaitingInitiative = false; c.round = Math.max(1, c.round || 0); }
    c.turn = i;
    await this._save(c);
  }

  async setSettings(changes) {
    const c = deepClone(this.combat);
    c.settings = { ...(c.settings || {}), ...changes };
    await this._save(c);
  }

  async end() {
    await this._save({ active: false, round: 0, turn: 0, combatants: [], settings: this.combat.settings || {} });
    await this.app.postChat({ type: 'system', text: '🏳️ Combate encerrado.' });
  }

  async addTokens(ids, startAfter = false) {
    const st = this.app.store;
    if (!st.isGM) {
      for (const id of ids) await this.app.socket.request('combat.join', { tokenId: id }).catch(e => this.app.toast(e.message, 'error'));
      return;
    }
    const c = deepClone(this.combat);
    for (const id of ids) {
      const e = st.entity(id);
      if (!e || e.kind !== 'token' || c.combatants.some(x => x.tokenId === id)) continue;
      const a = st.actor(e.actorId);
      c.combatants.push({ id: uid('cb'), tokenId: id, actorId: e.actorId || null, name: e.name || a?.name || 'Token', img: (e.media?.type === 'image' ? e.media.url : null) || a?.img || null, initiative: null, hidden: !!e.hidden, defeated: false });
    }
    await this._save(c);
    if (startAfter) this.start();
  }

  async rollAll(onlyNPC = false) {
    const st = this.app.store;
    const c = deepClone(this.combat);
    for (const cb of c.combatants) {
      if (cb.initiative != null && onlyNPC) continue;
      if (onlyNPC && this.app.scenes.isPlayerOwned(st.entity(cb.tokenId) || {})) continue;
      cb.initiative = await this._rollInit(cb, true);
    }
    this._sort(c);
    await this._save(c);
  }

  async _rollInit(cb, gmRoll = false) {
    const st = this.app.store;
    const actor = st.actor(cb.actorId);
    const sys = st.system(actor?.systemId);
    const formula = sys?.initiative || '1d20';
    try {
      const r = await this.app.rollFormula(actor && !actor.stub ? formula : '1d20', { actorId: actor && !actor.stub ? actor.id : null, flavor: `Iniciativa — ${cb.name}`, rollMode: gmRoll && cb.hidden ? 'gm' : 'public', tokenId: cb.tokenId });
      return r.total;
    } catch (e) {
      this.app.toast(e.message, 'error');
      return 0;
    }
  }

  async rollOne(cb) {
    const v = await this._rollInit(cb);
    if (this.app.store.isGM) {
      const c = deepClone(this.combat);
      const x = c.combatants.find(y => y.id === cb.id);
      if (x) x.initiative = v;
      this._sort(c);
      await this._save(c);
    } else {
      await this.app.socket.request('combat.player', { combatantId: cb.id, action: 'initiative', value: v });
    }
  }

  _sort(c) {
    const curId = c.combatants[c.turn]?.id;
    c.combatants.sort((a, b) => (b.initiative ?? -999) - (a.initiative ?? -999) || (a.name || '').localeCompare(b.name || ''));
    if (c.active && curId) c.turn = Math.max(0, c.combatants.findIndex(x => x.id === curId));
  }

  async next() {
    const st = this.app.store;
    const c = deepClone(this.combat);
    if (!c.active || !c.combatants.length) return;
    const ending = c.combatants[c.turn];
    if (ending) await this._tickEffects(ending);
    if (!st.isGM) { await this.app.socket.request('combat.player', { combatantId: ending.id, action: 'endTurn' }).catch(e => this.app.toast(e.message, 'error')); return; }
    let guard = 0;
    do {
      c.turn++;
      if (c.turn >= c.combatants.length) { c.turn = 0; c.round++; }
    } while (c.combatants[c.turn]?.defeated && ++guard < c.combatants.length);
    await this._save(c);
  }

  async prev() {
    const c = deepClone(this.combat);
    if (!c.active) return;
    c.turn--;
    if (c.turn < 0) { c.turn = c.combatants.length - 1; c.round = Math.max(1, c.round - 1); }
    await this._save(c);
  }

  /** Contagem regressiva das condições ao fim do turno do combatente. */
  async _tickEffects(cb) {
    const st = this.app.store;
    const actor = st.actor(cb.actorId);
    const tok = cb.tokenId ? st.entity(cb.tokenId) : null;
    const list = (actor && !actor.stub ? actor.effects : tok?.effects) || [];
    if (!list.some(f => typeof f.rounds === 'number')) return;
    if (!st.isGM && !(actor ? st.ownsActor(actor) : st.ownsEntity(tok))) return;
    const expired = [];
    const next = [];
    for (const f of list) {
      if (typeof f.rounds !== 'number') { next.push(f); continue; }
      const r = f.rounds - 1;
      if (r <= 0) expired.push(f); else next.push({ ...f, rounds: r });
    }
    if (actor && !actor.stub) await st.updateActor(actor.id, { effects: next });
    else if (tok) await st.updateEntity(tok.id, { effects: next });
    if (expired.length) {
      const sys = st.system(actor?.systemId);
      const names = expired.map(f => f.label || sys?.conditions?.find(x => x.id === f.conditionId)?.label || f.conditionId).join(', ');
      await this.app.postChat({ type: 'system', text: `⏳ ${cb.name}: efeito encerrado — ${names}` });
    }
  }

  async patchCombatant(id, changes) {
    const c = deepClone(this.combat);
    const x = c.combatants.find(y => y.id === id);
    if (!x) return;
    Object.assign(x, changes);
    if ('initiative' in changes) this._sort(c);
    await this._save(c);
  }

  async remove(id) {
    const c = deepClone(this.combat);
    const i = c.combatants.findIndex(y => y.id === id);
    if (i < 0) return;
    c.combatants.splice(i, 1);
    if (c.turn >= c.combatants.length) c.turn = 0;
    await this._save(c);
  }

  // ---------------------------------------------------------------- painel lateral
  renderPanel(el) {
    this.panel = el;
    clear(el);
    const st = this.app.store;
    const c = this.combat;
    const gm = st.isGM;
    const bar = h('div.panel-toolbar',
      gm ? h('button', { onclick: () => this.addTokens(this.app.interaction.selectedEntities().filter(e => e.kind === 'token').map(e => e.id)) }, '➕ Adicionar selecionados') : h('button', { onclick: () => this.addTokens(st.myTokens().map(e => e.id)) }, '➕ Entrar no combate'),
      gm ? h('button', { onclick: () => this.rollAll(true) }, '🎲 Rolar NPCs') : null,
      gm ? h('button', { onclick: () => this.rollAll(false) }, '🎲 Rolar todos') : null,
    );
    const ctl = gm ? h('div.panel-toolbar',
      !c.active ? h('button.primary', { onclick: () => this.start() }, '▶ Iniciar combate') : h('button.danger', { onclick: () => this.end() }, '■ Encerrar'),
      c.active ? h('button', { onclick: () => this.prev() }, '◀ Anterior') : null,
      c.active ? h('button.primary', { onclick: () => this.next() }, 'Próximo ▶') : null,
    ) : null;
    const s = c.settings || {};
    const settingsBox = gm ? h('details.combat-settings', { open: !!s.restrict },
      h('summary', '⚙️ Regras do combate'),
      h('label.check-row', h('input', { type: 'checkbox', checked: !!s.restrict, onchange: e => this.setSettings({ restrict: e.target.checked }) }), 'Restringir: jogadores só movem/agem no próprio turno'),
      h('label.check-row', h('input', { type: 'checkbox', checked: !!s.freeMove, onchange: e => this.setSettings({ freeMove: e.target.checked }) }), '🔓 Liberar movimento livre agora (mestre permite)'),
      h('label.form-row', { title: 'Quantos ataques/habilidades de Ação cada um faz por turno (com "restringir" ligado). Padrão 1.' }, h('span.form-label', 'Ataques por ação (por turno)'), h('input', { type: 'number', min: 1, max: 10, step: 1, value: s.attacksPerAction ?? 1, onchange: e => this.setSettings({ attacksPerAction: Math.max(1, Math.min(10, Math.round(Number(e.target.value)) || 1)) }) })),
      h('label.check-row', h('input', { type: 'checkbox', checked: !!s.limitDistance, onchange: e => this.setSettings({ limitDistance: e.target.checked }) }), 'Limitar deslocamento por turno'),
      h('label.form-row', h('span.form-label', 'Deslocamento (unidades da cena)'), h('input', { type: 'number', min: 0, step: 0.5, value: s.speed ?? 9, onchange: e => this.setSettings({ speed: Number(e.target.value) || 9 }) })),
    ) : null;
    // seções de módulos (V5: app.combatPanelSections.push((el, { gm }) => elemento | null) — ex.: animação de início/fim)
    const extra = (this.app.combatPanelSections || []).map(fn => { try { return fn(el, { gm }) || null; } catch (err) { console.warn('[combate]', err); return null; } });
    el.append(...[h('div.combat-head', c.active ? `Rodada ${c.round}` : c.awaitingInitiative ? '🎲 Aguardando iniciativas' : 'Fora de combate'), ctl, bar, settingsBox, ...extra].filter(Boolean));
    const list = h('div.combat-list');
    c.combatants.forEach((cb, i) => {
      if (cb.hidden && !gm) return;
      const own = gm || (cb.tokenId && st.ownsEntity(st.entity(cb.tokenId)));
      const fx = this._effectsOf(cb);
      const init = h('input.cb-init', { type: 'number', value: cb.initiative ?? '', disabled: !own, onchange: e => gm ? this.patchCombatant(cb.id, { initiative: Number(e.target.value) }) : this.app.socket.request('combat.player', { combatantId: cb.id, action: 'initiative', value: Number(e.target.value) }) });
      const row = h('div.cb-row' + (c.active && i === c.turn ? '.active' : '') + (cb.defeated ? '.defeated' : '') + (cb.hidden ? '.hidden' : ''),
        cb.img ? h('img.cb-img', { src: cb.img }) : h('div.cb-img.ph', (cb.name || '?')[0]),
        h('div.cb-main', h('div.cb-name', cb.name, cb.hidden ? ' 👁‍🗨' : ''), h('div.cb-fx', fx.map(f => h('span.fx-chip', { title: f.label || f.conditionId }, f.icon, f.rounds != null ? h('sub', f.rounds) : null)))),
        own ? h('button.mini', { title: 'Rolar iniciativa', onclick: () => this.rollOne(cb) }, '🎲') : null,
        init,
      );
      row.addEventListener('click', ev => { if (ev.target.tagName !== 'INPUT' && ev.target.tagName !== 'BUTTON') this._focus(cb); });
      if (gm) row.addEventListener('contextmenu', ev => {
        ev.preventDefault();
        contextMenu(ev.clientX, ev.clientY, [
          { icon: '👁', label: cb.hidden ? 'Revelar' : 'Ocultar dos jogadores', action: () => this.patchCombatant(cb.id, { hidden: !cb.hidden }) },
          { icon: '💀', label: cb.defeated ? 'Reviver' : 'Marcar derrotado', action: () => this.patchCombatant(cb.id, { defeated: !cb.defeated }) },
          { icon: '🎯', label: 'Tornar turno atual', action: () => { const cc = deepClone(this.combat); cc.turn = i; this._save(cc); } },
          '-',
          { icon: '🗑', label: 'Remover do combate', danger: true, action: () => this.remove(cb.id) },
        ]);
      });
      list.append(row);
    });
    if (!c.combatants.length) list.append(h('div.empty', 'Nenhum combatente. Selecione tokens na cena e adicione.'));
    el.append(list);
  }
}
