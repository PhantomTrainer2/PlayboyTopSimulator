// Atalhos de teclado configuráveis. Cada ação tem um id, um rótulo e teclas padrão; o jogador pode trocar em
// ⚙️ Ajustes → Atalhos (salvo no navegador).
//
//   app.keys.register('jump', { label: 'Pular', keys: ['Space'], group: 'Personagem' })
//   app.keys.on('jump', ev => { ... })            // ao apertar (fora de campos de texto)
//   app.keys.isDown('run')                         // está pressionada agora?
//   app.keys.label('jump') → "Espaço"
//
// V8 (1.4): UM espaço de teclas só. As teclas padrão de TODAS as ações do jogo moram em DEFAULT_BINDS (abaixo) — quem
// chama register() recebe o padrão desta tabela (o `keys:` passado só vale para ids que não estão nela). Uma "tecla"
// é uma string: 'KeyZ', 'Space', 'ControlLeft' (modificador sozinho) ou combinada com modificadores ('Ctrl+KeyZ',
// 'Ctrl+Shift+KeyZ', 'Ctrl+Space', 'Ctrl+ArrowLeft'). Regras de casamento:
//   · tecla simples NÃO dispara com Ctrl/Alt/Meta apertados (Ctrl+Z não é o Z da habilidade); Shift é ignorado
//     (Shift é a tecla de correr);
//   · combinação com Ctrl/Alt exige exatamente aqueles modificadores (inclusive Shift);
//   · aliases (ALIASES) seguem as teclas de outra ação e não são regraváveis (ex.: entrar no veículo = Interagir).
// A validação (validate/rebind) recusa: tecla já usada, tecla fixa da mesa (FIXED), atalho do navegador
// (BROWSER_RESERVED) e a tecla do push-to-talk. Este arquivo não toca em window/document ao ser importado (um teste
// Node o importa para conferir que a tabela não tem duplicados nem reservados).
import { Emitter } from '../core/events.js';

const STORE_KEY = 'vtt:keys:v2';
const OLD_STORE_KEY = 'vtt:keys';

// ------------------------------------------------------------------------------------------ tabela única de padrões
export const DEFAULT_BINDS = {
  // movimento / personagem
  'move.forward': ['KeyW', 'ArrowUp'],
  'move.back': ['KeyS', 'ArrowDown'],
  'move.left': ['KeyA', 'ArrowLeft'],
  'move.right': ['KeyD', 'ArrowRight'],
  'move.run': ['ShiftLeft'],
  'move.jump': ['Space'],
  'move.flip': ['Ctrl+Space'],        // Ctrl apertado NO AR depois do pulo (ou Ctrl+Espaço) — a Fase 2 anima o flip
  'move.crouch': ['ControlLeft'],     // no chão (Ctrl solto sem combinar alterna)
  'move.gait': ['KeyO'],
  'act.exit': ['KeyU'],
  'interact': ['KeyF'],
  // câmeras
  'camera.orbit': ['Digit1'],
  'camera.iso': ['Digit2'],
  'camera.follow': ['Digit3'],
  'camera.free': ['Digit4'],
  'camera.mouseLook': ['KeyY'],
  'camera.rotL': ['Ctrl+ArrowLeft'],  // gira a câmera tática/isométrica (antes Q)
  'camera.rotR': ['Ctrl+ArrowRight'], // (antes E)
  // habilidades de classe (6 primeiras; 7–9 existem mas ficam sem tecla até o jogador escolher)
  'class.slot1': ['KeyQ'], 'class.slot2': ['KeyE'], 'class.slot3': ['KeyZ'],
  'class.slot4': ['KeyX'], 'class.slot5': ['KeyC'], 'class.slot6': ['KeyV'],
  'class.slot7': [], 'class.slot8': [], 'class.slot9': [],
  // animais
  'animal.attack': ['KeyR'],          // dedicada: coice, garra, mordida… (Fase 2 implementa o efeito)
  // modo ação (armas)
  'act.mode': ['Digit5'],
  'act.draw': ['Tab'],
  'act.reload': ['Digit6'],
  'act.style': ['Digit7'],
  'act.detonate': ['Digit8'],
  // comunicação, inventário e itens
  'comms.phone': ['KeyK'],
  'comms.radio': ['KeyG'],
  'inventory.open': ['KeyI'],
  'items.stow': ['KeyB'],
  'items.flashlight': ['KeyL'],
  'items.nvg': ['KeyN'],
  'water.fish': ['KeyP'],
  'fw.jet': ['F7'],
  'bath.pee': ['F8'], 'bath.poo': ['F9'], 'bath.both': [], 'bath.nose': [],
  'rules.flip': [],
  // veículos e montarias (alguns são ALIASES — ver abaixo)
  'veh.horn': ['KeyH'],
  'veh.sigL': ['Digit9'],
  'veh.sigR': ['Digit0'],
  'veh.hazard': ['Minus'],
  'veh.siren': ['KeyJ'],
  'veh.engine': ['Equal'],
  'veh.tip': ['Backslash'],
  // mesa e edição
  'target.toggle': ['KeyT'],
  'tool.select': ['Semicolon'],
  'tool.measure': ['KeyM'],
  'tool.template': ['Quote'],
  'tool.ping': ['Slash'],
  'gizmo.move': ['Insert'],
  'gizmo.rotate': ['Home'],
  'gizmo.scale': ['End'],
  'edit.hide': ['NumpadDecimal'],
  'creative.toggle': ['F4'],
  'undo': ['Ctrl+KeyZ'],
  'redo': ['Ctrl+Shift+KeyZ', 'Ctrl+KeyY'],
  'edit.duplicate': ['Ctrl+KeyD'],
  'edit.copy': ['Ctrl+KeyC'],
  'edit.cut': ['Ctrl+KeyX'],
  'edit.paste': ['Ctrl+KeyV'],
};

/** Ações que SEGUEM as teclas de outra (mesmo gesto, contexto diferente). Não são regraváveis nem contam como duplicata. */
export const ALIASES = {
  'veh.enter': 'interact',            // entrar/sair do veículo ou montaria = Interagir
  'veh.handbrake': 'move.jump',       // freio de mão / pular montaria / ollie = Pular
  'veh.up': 'move.jump',              // subir (helicóptero, elefante) / cabrar (avião) = Pular
  'veh.down': 'move.run',             // descer (helicóptero) / picar (avião) = Correr
  'veh.lights': 'items.flashlight',   // faróis (dirigindo) = lanterna (a pé)
  'veh.fire': 'animal.attack',        // laser do elefante psíquico = ataque do animal
  'camera.free.up': 'move.jump',      // câmera livre: sobe
  'camera.free.down': 'move.crouch',  // câmera livre: desce
  'act.climb': 'interact',            // V9 (2.2a): Escalar = Interagir (F), só de frente para parede/objeto escalável (o aviso mostra)
};

/** Teclas FIXAS da mesa: não são regraváveis e nenhuma ação pode usá-las. */
export const FIXED = [
  { id: 'fixed.esc', label: 'Cancelar / soltar o mouse / sair do modo', keys: ['Escape'] },
  { id: 'fixed.ui', label: 'Esconder / mostrar a interface', keys: ['F1'] },
  { id: 'fixed.sidebar', label: 'Minimizar / abrir a barra lateral', keys: ['F2'] },
  { id: 'fixed.del', label: 'Apagar a seleção', keys: ['Delete', 'Backspace'] },
  { id: 'fixed.enter', label: 'Confirmar / enviar', keys: ['Enter', 'NumpadEnter'] },
  { id: 'fixed.ptt', label: 'Falar no microfone (push-to-talk; a tecla se escolhe em Ajustes)', keys: ['Backquote'] },
  { id: 'fixed.creative', label: 'Modo Criativo (F4, mestre): girar , . · escalar [ ] · subir/descer PgUp PgDn', keys: ['Comma', 'Period', 'BracketLeft', 'BracketRight', 'PageUp', 'PageDown'] },
];

// Atalhos do NAVEGADOR (a página não consegue impedir todos): nenhuma ação pode usá-los.
const CTRL_LETTERS_OK = new Set(['KeyZ', 'KeyY', 'KeyX', 'KeyC', 'KeyV', 'KeyD']); // edição que a mesa usa
export const BROWSER_RESERVED = [
  'Ctrl+KeyW', 'Ctrl+KeyT', 'Ctrl+KeyN', 'Ctrl+KeyR', 'Ctrl+KeyL', 'Ctrl+KeyQ', 'Ctrl+KeyP', 'Ctrl+KeyS', 'Ctrl+KeyO', 'Ctrl+KeyU',
  'Ctrl+KeyF', 'Ctrl+KeyG', 'Ctrl+KeyH', 'Ctrl+KeyJ', 'Ctrl+KeyK', 'Ctrl+KeyE', 'Ctrl+KeyB', 'Ctrl+KeyI', 'Ctrl+KeyM', 'Ctrl+KeyA',
  'Ctrl+Shift+KeyT', 'Ctrl+Shift+KeyN', 'Ctrl+Shift+KeyW', 'Ctrl+Shift+KeyR', 'Ctrl+Shift+KeyQ', 'Ctrl+Shift+KeyI', 'Ctrl+Shift+KeyJ',
  'Ctrl+Shift+KeyC', 'Ctrl+Shift+KeyDelete', 'Ctrl+Shift+Delete', 'Ctrl+Tab', 'Ctrl+Shift+Tab', 'Ctrl+PageUp', 'Ctrl+PageDown',
  'Ctrl+Digit0', 'Ctrl+Digit1', 'Ctrl+Digit2', 'Ctrl+Digit3', 'Ctrl+Digit4', 'Ctrl+Digit5', 'Ctrl+Digit6', 'Ctrl+Digit7', 'Ctrl+Digit8', 'Ctrl+Digit9',
  'Ctrl+Minus', 'Ctrl+Equal', 'Ctrl+F5', 'Ctrl+F4', 'Ctrl+Backspace',
  'Alt+F4', 'Alt+Tab', 'Alt+ArrowLeft', 'Alt+ArrowRight', 'Alt+Home', 'Alt+Space', 'Alt+Escape', 'Alt+Enter', 'Alt+KeyD', 'Alt+KeyF', 'Alt+KeyE',
  'F3', 'F5', 'F6', 'F10', 'F11', 'F12', 'ContextMenu', 'PrintScreen', 'OSLeft', 'OSRight',
];

// ------------------------------------------------------------------------------------------ especificação de tecla
const MOD_CODE = /^(Control|Shift|Alt|Meta|OS)(Left|Right)$/;
export const isModCode = code => MOD_CODE.test(code || '');
const NAMES = {
  Space: 'Espaço', ControlLeft: 'Ctrl', ControlRight: 'Ctrl dir.', ShiftLeft: 'Shift', ShiftRight: 'Shift dir.',
  AltLeft: 'Alt', AltRight: 'Alt Gr', Enter: 'Enter', NumpadEnter: 'Num Enter', Escape: 'Esc', Tab: 'Tab', Backspace: '⌫',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', CapsLock: 'Caps', Backquote: '`', Minus: '-', Equal: '=',
  Semicolon: ';', Quote: "'", Slash: '/', Backslash: '\\', Comma: ',', Period: '.', BracketLeft: '[', BracketRight: ']',
  Insert: 'Ins', Delete: 'Del', Home: 'Home', End: 'End', PageUp: 'PgUp', PageDown: 'PgDn', NumpadDecimal: 'Num .',
  NumpadAdd: 'Num +', NumpadSubtract: 'Num -', NumpadMultiply: 'Num *', NumpadDivide: 'Num /',
};
// V8: rótulo da tecla no layout REAL do teclado (ABNT2: Semicolon = Ç, Quote = ~, Slash = ;, BracketRight = [ …) — o
// código físico continua sendo o que casa; só o nome exibido muda. Chrome/Edge expõem navigator.keyboard.getLayoutMap().
let _layout = null;
try { navigator.keyboard?.getLayoutMap?.().then(m => { _layout = m; }).catch(() => { }); } catch { }
const PUNCT = /^(Semicolon|Quote|Slash|Backslash|IntlBackslash|IntlRo|Comma|Period|BracketLeft|BracketRight|Backquote|Minus|Equal)$/;
const layoutName = code => { const k = PUNCT.test(code || '') && _layout?.get?.(code); return k ? k.toUpperCase() : null; };
const baseName = code => layoutName(code) || NAMES[code] || (code?.startsWith('Key') ? code.slice(3) : code?.startsWith('Digit') ? code.slice(5) : code?.replace('Numpad', 'Num ') || '—');

/** 'Ctrl+Shift+KeyZ' → { code, ctrl, alt, shift, meta }. */
export function parseSpec(spec) {
  const parts = String(spec || '').split('+').filter(Boolean);
  const code = parts.pop() || '';
  const sp = { code, ctrl: false, alt: false, shift: false, meta: false };
  for (const m of parts) { const k = m.toLowerCase(); if (k === 'ctrl') sp.ctrl = true; else if (k === 'alt') sp.alt = true; else if (k === 'shift') sp.shift = true; else if (k === 'meta') sp.meta = true; }
  return sp;
}
export const specString = sp => [sp.ctrl && 'Ctrl', sp.alt && 'Alt', sp.shift && 'Shift', sp.meta && 'Meta', sp.code].filter(Boolean).join('+');
/** Nome para o jogador ('Ctrl+Z', 'Ctrl+Espaço', 'Espaço'). */
export const keyName = spec => {
  const sp = parseSpec(spec);
  return [sp.ctrl && 'Ctrl', sp.alt && 'Alt', sp.shift && 'Shift', sp.meta && 'Meta', baseName(sp.code)].filter(Boolean).join('+') || '—';
};
/** Tecla de um KeyboardEvent como especificação ('Ctrl+KeyZ'); modificador sozinho vira o próprio código. */
export function specOf(ev) {
  if (isModCode(ev.code)) return ev.code;
  return specString({ code: ev.code, ctrl: !!ev.ctrlKey, alt: !!ev.altKey, shift: !!ev.shiftKey, meta: !!ev.metaKey });
}
/** Chave de comparação: duas teclas com a mesma chave NÃO podem coexistir (Shift só conta junto de Ctrl/Alt). */
export function conflictKey(spec) {
  const sp = typeof spec === 'string' ? parseSpec(spec) : spec;
  if (isModCode(sp.code)) return '|' + sp.code;
  return `${sp.ctrl ? 'C' : ''}${sp.alt ? 'A' : ''}${sp.meta ? 'M' : ''}${(sp.ctrl || sp.alt) && sp.shift ? 'S' : ''}|${sp.code}`;
}
const RESERVED_KEYS = new Set(BROWSER_RESERVED.map(conflictKey));
const FIXED_KEYS = new Map(FIXED.flatMap(f => f.keys.map(k => [conflictKey(k), f])));
/** Atalho do navegador? (todo Ctrl+letra que a mesa não usa também conta.) */
export function isBrowserReserved(spec) {
  const sp = parseSpec(spec);
  if (sp.meta || /^(OS|Meta)/.test(sp.code)) return true;
  if (sp.code === 'AltLeft' || sp.code === 'AltRight') return true; // Alt sozinho abre o menu do navegador
  if (RESERVED_KEYS.has(conflictKey(sp))) return true;
  if (sp.ctrl && /^Key[A-Z]$/.test(sp.code) && !CTRL_LETTERS_OK.has(sp.code)) return true;
  if (sp.ctrl && /^F\d+$/.test(sp.code)) return true;
  return false;
}
/** Tecla fixa da mesa? devolve { id, label } ou null. */
export const fixedOf = spec => FIXED_KEYS.get(conflictKey(spec)) || null;

/** Confere uma tabela id → [teclas] (usada pelo teste Node): duplicadas, reservadas, fixas. */
export function auditBinds(table = DEFAULT_BINDS) {
  const seen = new Map(), problems = [];
  for (const [id, keys] of Object.entries(table)) {
    for (const k of keys) {
      const ck = conflictKey(k);
      if (isBrowserReserved(k)) problems.push({ kind: 'browser', id, key: k });
      else if (fixedOf(k)) problems.push({ kind: 'fixed', id, key: k, with: fixedOf(k).id });
      if (seen.has(ck)) problems.push({ kind: 'dup', id, key: k, with: seen.get(ck) });
      else seen.set(ck, id);
    }
  }
  return problems;
}

let activeCapture = null; // captura de tecla em andamento no painel de Ajustes (só uma por vez)

const isTyping = () => {
  const a = document.activeElement;
  return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable);
};

/** O evento casa com a especificação? (apertar: modificadores exatos; soltar: só o código.) */
function specMatches(sp, ev, isDown = true) {
  if (sp.code !== ev.code) return false;
  if (isModCode(sp.code) || !isDown) return true;
  if (!!ev.metaKey !== sp.meta) return false;
  if (!!ev.ctrlKey !== sp.ctrl || !!ev.altKey !== sp.alt) return false;
  if ((sp.ctrl || sp.alt) && !!ev.shiftKey !== sp.shift) return false;
  return true;
}

export class KeyBindings extends Emitter {
  constructor() {
    super();
    this.actions = new Map();   // id → { label, keys, group, defaults, alias?, air? }
    this.down = new Set();      // códigos pressionados
    this.custom = this._loadCustom();
    this.enabled = true;
    this.extraReserved = new Map(); // conflictKey → rótulo (ex.: a tecla do push-to-talk escolhida em Ajustes)
    this.airborne = null;       // () => bool — o movimento informa se o personagem está no ar (flip)
    this._parsed = new Map();
    window.addEventListener('keydown', ev => this._key(ev, true));
    window.addEventListener('keyup', ev => this._key(ev, false));
    window.addEventListener('blur', () => this.clearDown());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.clearDown(); });
  }

  /** Esquece as teclas "apertadas" (perdeu o foco: o keyup nunca chega). */
  clearDown() { this.down.clear(); }

  _loadCustom() {
    try {
      const v2 = localStorage.getItem(STORE_KEY);
      if (v2) return JSON.parse(v2) || {};
      // migração da V7: as escolhas do jogador valem se não brigarem com o novo mapa (auditoria depois do registro)
      const old = JSON.parse(localStorage.getItem(OLD_STORE_KEY) || '{}');
      return old && typeof old === 'object' ? old : {};
    } catch { return {}; }
  }
  _save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(this.custom)); } catch { /* sem armazenamento */ } }

  register(id, { label = id, keys = [], group = 'Geral', hint = '', air = false } = {}) {
    const prev = this.actions.get(id);
    const alias = ALIASES[id] || null;
    const def = alias ? [] : (Object.prototype.hasOwnProperty.call(DEFAULT_BINDS, id) ? DEFAULT_BINDS[id] : keys).slice();
    const cur = alias ? [] : (this.custom[id] || prev?.keys || def.slice());
    this.actions.set(id, { id, label, group, hint, alias, air: !!air, defaults: def, keys: cur.slice() });
    this._parsed.clear();
    this._scheduleAudit();
    this.emit('changed');
    return id;
  }

  _scheduleAudit() {
    if (this._auditQueued) return;
    this._auditQueued = true;
    Promise.resolve().then(() => { this._auditQueued = false; this.auditCustom(); });
  }
  /** Escolhas salvas que hoje brigam (tecla repetida, reservada, fixa) voltam ao padrão — o bug antigo não ressuscita. */
  auditCustom() {
    const taken = new Map();
    for (const a of this.actions.values()) if (!a.alias && !this.custom[a.id]) for (const k of a.keys) taken.set(conflictKey(k), a.id);
    let changed = false;
    for (const a of this.actions.values()) {
      if (a.alias || !this.custom[a.id]) continue;
      const ok = this.custom[a.id].every(k => !isBrowserReserved(k) && !fixedOf(k) && !this.extraReserved.has(conflictKey(k)) && !taken.has(conflictKey(k)));
      if (ok) for (const k of this.custom[a.id]) taken.set(conflictKey(k), a.id);
      else { delete this.custom[a.id]; a.keys = a.defaults.slice(); for (const k of a.keys) taken.set(conflictKey(k), a.id); changed = true; }
    }
    if (changed) { this._parsed.clear(); this._save(); this.emit('changed'); }
  }

  /** Teclas da ação (um alias devolve as da ação que ele segue). */
  keysOf(id) {
    const a = this.actions.get(id);
    if (!a) return [];
    return a.alias ? this.keysOf(a.alias) : a.keys;
  }
  label(id) { return this.keysOf(id).map(keyName).join(' / ') || '—'; }
  _specs(id) {
    let p = this._parsed.get(id);
    if (!p) { p = this.keysOf(id).map(parseSpec); this._parsed.set(id, p); }
    return p;
  }
  matches(ev, id, isDown = true) { return this._specs(id).some(sp => specMatches(sp, ev, isDown)); }
  /** Apertada agora? (combinações conferem Ctrl/Alt; tecla simples ignora modificadores.) */
  isDown(id) {
    if (!this.enabled) return false;
    const ctrl = this.down.has('ControlLeft') || this.down.has('ControlRight'), alt = this.down.has('AltLeft') || this.down.has('AltRight');
    return this._specs(id).some(sp => this.down.has(sp.code) && (isModCode(sp.code) || ((!sp.ctrl || ctrl) && (!sp.alt || alt))));
  }

  /** Pode esta ação usar esta tecla? → { ok } ou { ok:false, why:'dup'|'browser'|'fixed'|'ptt'|'alias'|'shift'|'bad', msg, with } */
  validate(id, spec) {
    const a = this.actions.get(id);
    if (!a) return { ok: false, why: 'bad', msg: 'Ação desconhecida.' };
    if (a.alias) return { ok: false, why: 'alias', msg: `Esta ação usa a mesma tecla de “${this.actions.get(a.alias)?.label || a.alias}” — mude lá.` };
    const sp = parseSpec(spec), shown = keyName(spec);
    if (!sp.code) return { ok: false, why: 'bad', msg: 'Tecla inválida.' };
    if (isBrowserReserved(spec)) return { ok: false, why: 'browser', msg: `⛔ ${shown} é um atalho do navegador (fechar aba, recarregar, ferramentas…) e não pode ser usado. Escolha outra tecla.` };
    const f = fixedOf(spec);
    if (f) return { ok: false, why: 'fixed', with: f.id, msg: `⛔ ${shown} é reservada da mesa (${f.label}). Escolha outra tecla.` };
    const px = this.extraReserved.get(conflictKey(spec));
    if (px) return { ok: false, why: 'ptt', msg: `⛔ ${shown} é reservada da mesa (${px}). Escolha outra tecla.` };
    if (sp.shift && !sp.ctrl && !sp.alt && !isModCode(sp.code)) return { ok: false, why: 'shift', msg: `⛔ Shift sozinho com outra tecla não vale (Shift é usado para correr). Use Ctrl+Shift+… ou outra tecla.` };
    const ck = conflictKey(spec);
    for (const o of this.actions.values()) {
      if (o.alias || o.id === id) continue;
      if (o.keys.some(k => conflictKey(k) === ck)) return { ok: false, why: 'dup', with: o.id, msg: `⛔ ${shown} já está em uso por “${o.label}”. Escolha outra tecla (ou libere aquela primeiro).` };
    }
    return { ok: true };
  }

  /** Troca as teclas de uma ação, com validação rígida (NÃO troca nada sozinho). → { ok, ... } */
  rebind(id, keys) {
    const a = this.actions.get(id);
    if (!a) return { ok: false, why: 'bad', msg: 'Ação desconhecida.' };
    const list = (keys || []).filter(Boolean);
    for (const k of list) { const v = this.validate(id, k); if (!v.ok) return v; }
    if (new Set(list.map(conflictKey)).size !== list.length) return { ok: false, why: 'dup', msg: 'Teclas repetidas na mesma ação.' };
    a.keys = list.slice();
    this.custom[id] = a.keys;
    this._parsed.clear();
    this._save();
    this.emit('changed');
    return { ok: true };
  }

  reset(id) {
    const a = this.actions.get(id);
    if (!a || a.alias) return { ok: true };
    // voltar ao padrão também não pode criar duplicata (alguém pode ter ocupado a tecla)
    for (const k of a.defaults) {
      const ck = conflictKey(k);
      for (const o of this.actions.values()) if (!o.alias && o.id !== id && o.keys.some(x => conflictKey(x) === ck)) return { ok: false, why: 'dup', with: o.id, msg: `⛔ O padrão (${keyName(k)}) está em uso por “${o.label}”. Mude aquela ação antes.` };
    }
    a.keys = a.defaults.slice();
    delete this.custom[id];
    this._parsed.clear();
    this._save();
    this.emit('changed');
    return { ok: true };
  }

  /** Reserva uma tecla da mesa que não é uma ação deste registro (ex.: o push-to-talk escolhido em Ajustes). */
  setReserved(code, label) {
    for (const [k, v] of [...this.extraReserved]) if (v === label) this.extraReserved.delete(k);
    if (code) this.extraReserved.set(conflictKey(code), label);
    this.auditCustom();
  }

  /** Ouve uma ação: fn(ev) — retorne true para impedir o comportamento padrão do navegador. */
  on(id, fn, { up = false } = {}) { return super.on((up ? 'up:' : 'down:') + id, fn); }

  _key(ev, isDown) {
    if (isDown) { if (isTyping()) return; this.down.add(ev.code); } else this.down.delete(ev.code);
    if (!this.enabled || (isDown && ev.repeat)) return;
    const kind = isDown ? 'down:' : 'up:';
    for (const a of this.actions.values()) {
      let hit = this.matches(ev, a.id, isDown);
      // combinação 'Ctrl+Espaço': também vale apertando o Ctrl com o Espaço já segurado — ou, em ações "no ar", em pleno salto
      if (!hit && isDown && isModCode(ev.code)) {
        const isCtrl = /^Control/.test(ev.code), isAlt = /^Alt/.test(ev.code);
        hit = (isCtrl || isAlt) && this._specs(a.id).some(sp => !isModCode(sp.code) && ((isCtrl && sp.ctrl) || (isAlt && sp.alt))
          && sp.ctrl === !!ev.ctrlKey && sp.alt === !!ev.altKey && sp.shift === !!ev.shiftKey && !ev.metaKey
          && (this.down.has(sp.code) || (a.air && !!this.airborne?.())));
      }
      if (!hit) continue;
      let handled = false;
      for (const fn of [...(this._handlers.get(kind + a.id) || [])]) {
        try { if (fn(ev)) handled = true; } catch (err) { console.error('[atalho ' + a.id + ']', err); }
      }
      if (handled) ev.preventDefault();
    }
  }

  /** Interface de configuração (⚙️ Ajustes → Atalhos): todas as ações, mais as teclas fixas da mesa. */
  renderSettings(h) {
    const groups = new Map();
    for (const a of this.actions.values()) { if (!groups.has(a.group)) groups.set(a.group, []); groups.get(a.group).push(a); }
    const root = h('div.keys-settings');
    root.append(h('div.hint', 'Cada tecla vale para UMA ação só. Se a tecla já estiver em uso, for reservada da mesa ou for atalho do navegador, o jogo avisa e não troca — escolha outra.'));
    for (const [g, list] of groups) {
      root.append(h('div.form-section', g));
      for (const a of list) {
        if (a.alias) {
          root.append(h('div.form-row.key-row', h('span.form-label', { title: a.hint }, a.label), h('span.key-alias', { title: 'Usa a mesma tecla da outra ação (muda lá)' }, `= ${this.label(a.id)} (${this.actions.get(a.alias)?.label || a.alias})`)));
          continue;
        }
        const warn = h('div.key-warn');
        warn.style.cssText = 'display:none;color:#ff8a7a;font-size:12px;margin:2px 0 6px 0;font-weight:600';
        const btn = h('button.key-btn', { title: 'Clique e aperte a nova tecla (Esc cancela, Backspace limpa; combine com Ctrl para atalhos como Ctrl+Z)' }, this.label(a.id));
        const show = msg => { warn.textContent = msg || ''; warn.style.display = msg ? '' : 'none'; };
        btn.addEventListener('click', () => {
          activeCapture?.(); // uma captura por vez (clicar de novo não empilha ouvintes)
          btn.textContent = '… aperte uma tecla';
          show('');
          let lone = null; // modificador apertado sozinho (vira a tecla se for solto sem combinar)
          const stop = () => {
            window.removeEventListener('keydown', cap, true); window.removeEventListener('keyup', capUp, true);
            window.removeEventListener('pointerdown', away, true); window.removeEventListener('blur', stop);
            if (activeCapture === stop) activeCapture = null;
            btn.textContent = this.label(a.id);
          };
          // sem armadilha de teclado: sair do botão (clique fora, janela sem foco, painel fechado/removido) cancela a captura
          const away = ev => { if (ev.target !== btn) { show(''); stop(); } };
          activeCapture = stop;
          const apply = spec => {
            const r = this.rebind(a.id, [spec]);
            if (!r.ok) { show(r.msg); btn.textContent = '… aperte outra tecla'; return false; }
            show(''); stop(); return true;
          };
          const cap = ev => {
            if (!btn.isConnected || btn.offsetParent === null) { stop(); return; } // painel fechado: a tecla segue para o jogo
            ev.preventDefault(); ev.stopPropagation();
            if (ev.repeat) return;
            if (isModCode(ev.code)) { lone = ev.code; return; } // espera: pode ser o início de Ctrl+Z
            lone = null;
            if (ev.code === 'Escape') { show(''); stop(); return; }
            if (ev.code === 'Backspace' && !ev.ctrlKey && !ev.altKey) { const r = this.rebind(a.id, []); if (r.ok) { show(''); stop(); } return; }
            apply(specOf(ev));
          };
          const capUp = ev => {
            if (lone && ev.code === lone) { const l = lone; lone = null; ev.preventDefault(); ev.stopPropagation(); apply(l); }
          };
          window.addEventListener('keydown', cap, true);
          window.addEventListener('keyup', capUp, true);
          window.addEventListener('pointerdown', away, true);
          window.addEventListener('blur', stop);
        });
        root.append(h('div.form-row.key-row', h('span.form-label', { title: a.hint }, a.label), btn,
          h('button.mini', { title: 'Voltar ao padrão', onclick: () => { const r = this.reset(a.id); show(r.ok ? '' : r.msg); btn.textContent = this.label(a.id); } }, '↺')), warn);
      }
    }
    root.append(h('div.form-section', 'Teclas fixas da mesa (não mudam)'));
    for (const f of FIXED) root.append(h('div.form-row.key-row', h('span.form-label', f.label), h('span.key-alias', f.keys.map(keyName).join(' / '))));
    return root;
  }
}

/** Ações básicas do jogo (os módulos registram as suas). */
export function registerDefaultKeys(keys) {
  const G = 'Movimento (3ª pessoa)';
  keys.register('move.forward', { label: 'Andar para frente', group: G });
  keys.register('move.back', { label: 'Andar para trás', group: G });
  keys.register('move.left', { label: 'Andar para a esquerda', group: G });
  keys.register('move.right', { label: 'Andar para a direita', group: G });
  keys.register('move.run', { label: 'Correr', group: G });
  keys.register('move.jump', { label: 'Pular', group: G });
  keys.register('move.flip', { label: 'Flip (Ctrl no ar depois do pulo, ou Ctrl+Espaço)', group: G, air: true });
  keys.register('move.crouch', { label: 'Agachar (no chão)', group: G });
  keys.register('interact', { label: 'Interagir (porta, escada, veículo, montaria…)', group: G });
  const C = 'Câmera';
  keys.register('camera.orbit', { label: 'Câmera tática (orbital)', group: C });
  keys.register('camera.iso', { label: 'Câmera isométrica', group: C });
  keys.register('camera.follow', { label: 'Câmera em 3ª pessoa', group: C });
  keys.register('camera.free', { label: 'Câmera livre (voo)', group: C });
  keys.register('camera.rotL', { label: 'Girar a câmera tática/isométrica para a esquerda', group: C });
  keys.register('camera.rotR', { label: 'Girar a câmera tática/isométrica para a direita', group: C });
  keys.register('camera.free.up', { label: 'Câmera livre: subir', group: C });
  keys.register('camera.free.down', { label: 'Câmera livre: descer', group: C });
  const A = 'Animais';
  keys.register('animal.attack', { label: 'Ataque de animal (coice, garra, mordida…)', group: A });
  const M = 'Modo ação (armas)';
  keys.register('act.mode', { label: 'Ligar/desligar o modo ação', group: M });
  keys.register('act.draw', { label: 'Sacar / guardar a arma', group: M });
  keys.register('act.reload', { label: 'Recarregar', group: M });
  keys.register('act.style', { label: 'Trocar o estilo (3ª pessoa ↔ mira livre)', group: M });
  keys.register('act.detonate', { label: 'Detonar cargas', group: M });
  const E = 'Mesa e edição';
  keys.register('target.toggle', { label: 'Marcar / desmarcar alvo (sob o mouse)', group: E });
  keys.register('tool.select', { label: 'Ferramenta: selecionar / mover', group: E });
  keys.register('tool.measure', { label: 'Ferramenta: régua 3D', group: E });
  keys.register('tool.template', { label: 'Ferramenta: área de efeito', group: E });
  keys.register('tool.ping', { label: 'Ferramenta: marcar ponto (ping)', group: E });
  keys.register('gizmo.move', { label: 'Mestre: gizmo mover', group: E });
  keys.register('gizmo.rotate', { label: 'Mestre: gizmo girar', group: E });
  keys.register('gizmo.scale', { label: 'Mestre: gizmo escalar', group: E });
  keys.register('edit.hide', { label: 'Mestre: esconder / mostrar a seleção', group: E });
  keys.register('undo', { label: 'Desfazer', group: 'Edição' });
  keys.register('redo', { label: 'Refazer', group: 'Edição' });
  keys.register('edit.duplicate', { label: 'Mestre: duplicar a seleção', group: 'Edição' });
  keys.register('edit.copy', { label: 'Mestre: copiar a seleção', group: 'Edição' });
  keys.register('edit.cut', { label: 'Mestre: recortar a seleção', group: 'Edição' });
  keys.register('edit.paste', { label: 'Mestre: colar', group: 'Edição' });
}
