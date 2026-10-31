// Atalhos de teclado configuráveis. Cada ação tem um id, um rótulo e teclas padrão (KeyboardEvent.code);
// o jogador pode trocar em ⚙️ Ajustes → Atalhos (salvo no navegador).
//
//   app.keys.register('jump', { label: 'Pular', keys: ['Space'], group: 'Personagem' })
//   app.keys.on('jump', ev => { ... })            // ao apertar (fora de campos de texto)
//   app.keys.isDown('run')                         // está pressionada agora?
//   app.keys.label('jump') → "Espaço"
import { Emitter } from '../core/events.js';

const STORE_KEY = 'vtt:keys';
const NAMES = {
  Space: 'Espaço', ControlLeft: 'Ctrl', ControlRight: 'Ctrl dir.', ShiftLeft: 'Shift', ShiftRight: 'Shift dir.',
  AltLeft: 'Alt', AltRight: 'Alt Gr', Enter: 'Enter', Escape: 'Esc', Tab: 'Tab', Backspace: '⌫',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', CapsLock: 'Caps',
};
export const keyName = code => NAMES[code] || (code?.startsWith('Key') ? code.slice(3) : code?.startsWith('Digit') ? code.slice(5) : code?.replace('Numpad', 'Num ') || '—');

const isTyping = () => {
  const a = document.activeElement;
  return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable);
};

export class KeyBindings extends Emitter {
  constructor() {
    super();
    this.actions = new Map();   // id → { label, keys, group, defaults }
    this.down = new Set();      // códigos pressionados
    try { this.custom = JSON.parse(localStorage.getItem(STORE_KEY) || '{}'); } catch { this.custom = {}; }
    this.enabled = true;
    window.addEventListener('keydown', ev => this._key(ev, true));
    window.addEventListener('keyup', ev => this._key(ev, false));
    window.addEventListener('blur', () => this.down.clear());
  }

  register(id, { label = id, keys = [], group = 'Geral', hint = '' } = {}) {
    const prev = this.actions.get(id);
    this.actions.set(id, { id, label, group, hint, defaults: keys.slice(), keys: this.custom[id] || prev?.keys || keys.slice() });
    this.emit('changed');
    return id;
  }

  keysOf(id) { return this.actions.get(id)?.keys || []; }
  label(id) { return this.keysOf(id).map(keyName).join(' / ') || '—'; }
  matches(ev, id) { return this.keysOf(id).includes(ev.code); }
  isDown(id) { return this.enabled && this.keysOf(id).some(k => this.down.has(k)); }

  rebind(id, keys) {
    const a = this.actions.get(id);
    if (!a) return;
    a.keys = keys.slice();
    this.custom[id] = a.keys;
    try { localStorage.setItem(STORE_KEY, JSON.stringify(this.custom)); } catch { }
    this.emit('changed');
  }

  reset(id) {
    const a = this.actions.get(id);
    if (!a) return;
    a.keys = a.defaults.slice();
    delete this.custom[id];
    try { localStorage.setItem(STORE_KEY, JSON.stringify(this.custom)); } catch { }
    this.emit('changed');
  }

  /** Ouve uma ação: fn(ev) — retorne true para impedir o comportamento padrão do navegador. */
  on(id, fn, { up = false } = {}) { return super.on((up ? 'up:' : 'down:') + id, fn); }

  _key(ev, isDown) {
    if (isDown) { if (isTyping()) return; this.down.add(ev.code); } else this.down.delete(ev.code);
    if (!this.enabled || (isDown && ev.repeat)) return;
    for (const a of this.actions.values()) {
      if (!a.keys.includes(ev.code)) continue;
      let handled = false;
      for (const fn of [...(this._handlers.get((isDown ? 'down:' : 'up:') + a.id) || [])]) {
        try { if (fn(ev)) handled = true; } catch (err) { console.error('[atalho ' + a.id + ']', err); }
      }
      if (handled) ev.preventDefault();
    }
  }

  /** Interface de configuração (⚙️ Ajustes → Atalhos). */
  renderSettings(h) {
    const groups = new Map();
    for (const a of this.actions.values()) { if (!groups.has(a.group)) groups.set(a.group, []); groups.get(a.group).push(a); }
    const root = h('div.keys-settings');
    for (const [g, list] of groups) {
      root.append(h('div.form-section', g));
      for (const a of list) {
        const btn = h('button.key-btn', { title: 'Clique e aperte a nova tecla (Esc cancela, Backspace limpa)' }, this.label(a.id));
        btn.addEventListener('click', () => {
          btn.textContent = '… aperte uma tecla';
          const cap = ev => {
            ev.preventDefault(); ev.stopPropagation();
            window.removeEventListener('keydown', cap, true);
            if (ev.code === 'Escape') { btn.textContent = this.label(a.id); return; }
            this.rebind(a.id, ev.code === 'Backspace' ? [] : [ev.code]);
            btn.textContent = this.label(a.id);
          };
          window.addEventListener('keydown', cap, true);
        });
        root.append(h('div.form-row.key-row', h('span.form-label', { title: a.hint }, a.label), btn,
          h('button.mini', { title: 'Voltar ao padrão', onclick: () => { this.reset(a.id); btn.textContent = this.label(a.id); } }, '↺')));
      }
    }
    return root;
  }
}

/** Ações básicas do jogo (os módulos registram as suas). */
export function registerDefaultKeys(keys) {
  const G = 'Movimento (3ª pessoa)';
  keys.register('move.forward', { label: 'Andar para frente', keys: ['KeyW', 'ArrowUp'], group: G });
  keys.register('move.back', { label: 'Andar para trás', keys: ['KeyS', 'ArrowDown'], group: G });
  keys.register('move.left', { label: 'Andar para a esquerda', keys: ['KeyA', 'ArrowLeft'], group: G });
  keys.register('move.right', { label: 'Andar para a direita', keys: ['KeyD', 'ArrowRight'], group: G });
  keys.register('move.run', { label: 'Correr', keys: ['ShiftLeft'], group: G });
  keys.register('move.jump', { label: 'Pular', keys: ['Space'], group: G });
  keys.register('move.crouch', { label: 'Agachar', keys: ['ControlLeft', 'KeyC'], group: G });
  keys.register('interact', { label: 'Interagir (porta, escada, veículo…)', keys: ['KeyE'], group: G });
  keys.register('undo', { label: 'Desfazer (com Ctrl)', keys: ['KeyZ'], group: 'Edição' });
}
