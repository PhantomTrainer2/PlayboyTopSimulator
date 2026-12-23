// Pacote K — Regras: configuração da mesa (o mestre liga/desliga cada teste) e rótulos.
// Tudo fica em room.settings.rules (gravado pelo servidor; difundido em 'room.updated').

/** Ações que podem pedir teste (contrato V4 §3.2) → rótulo, chave de perícia padrão e CD padrão. */
export const ACTIONS = {
  destroy:   { label: 'Destruir/arrombar',   icon: '🦶', key: 'strength',  dc: 13, on: true },
  steal:     { label: 'Roubar/furtar',       icon: '🫳', key: 'sleight',   dc: 13, on: true },
  hide:      { label: 'Esconder-se',           icon: '🙈', key: 'stealth',   dc: 12, on: true },
  climb:     { label: 'Escalar',               icon: '🧗', key: 'climb',     dc: 12, on: true },
  jump:      { label: 'Pular',      icon: '⤴️', key: 'jump',      dc: 12, on: false },
  drive:     { label: 'Dirigir',    icon: '🚗', key: 'driving',   dc: 12, on: false },
  pilot:     { label: 'Pilotar',    icon: '🛩️', key: 'piloting',  dc: 13, on: false },
  lockpick:  { label: 'Abrir fechadura',       icon: '🗝️', key: 'lockpick',  dc: 15, on: true },
  drink:     { label: 'Beber',      icon: '🍺', key: 'fortitude', dc: 12, on: false },
  grab:      { label: 'Agarrar',               icon: '🤼', key: 'grapple',   dc: 12, on: true },
  breakfree: { label: 'Soltar-se',             icon: '💪', key: 'athletics', dc: 12, on: true },
  swim:      { label: 'Nadar',                 icon: '🏊', key: 'swim',      dc: 10, on: false },
  sneak:     { label: 'Andar furtivo',         icon: '🐾', key: 'stealth',   dc: 12, on: false },
  throw:     { label: 'Arremessar',            icon: '🎯', key: 'throw',     dc: 12, on: false },
  repair:    { label: 'Consertar (ferramenta)', icon: '🔧', key: 'repair', dc: 12, on: true }, // V8 (2.4d): vaso/pia/hidrante quebrado
  flip:      { label: 'Flip no ar (Ctrl)',     icon: '🤸', key: 'acrobatics', dc: 12, on: true }, // V8 (2.1f): sucesso = giro completo; falha = queda de mau jeito (−2 PV)
  lift:      { label: 'Levantar (Força)', icon: '💪', key: 'strength', dc: 13, on: true }, // V9 (2.3f): móvel pesado (caixote, mesa, pedra) — olhar embaixo
  push:      { label: 'Empurrar móvel (Força)', icon: '🫸', key: 'strength', dc: 12, on: true }, // V9 (F3P-1): o móvel muda de lugar
};

/** Chaves de perícia (as 13 do contrato + extras usadas pelas ações). */
export const KEYS = {
  athletics: 'Atletismo', acrobatics: 'Acrobacia', stealth: 'Furtividade', sleight: 'Prestidigitação / Ladinagem',
  strength: 'Força', dexterity: 'Destreza / Agilidade', constitution: 'Constituição / Vigor', perception: 'Percepção',
  attack: 'Ataque', driving: 'Direção', piloting: 'Pilotagem', survival: 'Sobrevivência', intimidation: 'Intimidação',
  // extras
  climb: 'Escalar', jump: 'Saltar', swim: 'Nadar', lockpick: 'Abrir fechaduras', throw: 'Arremessar',
  grapple: 'Agarrar (luta)', fortitude: 'Fortitude / resistência', repair: 'Consertar (mecânica / ferramentas)',
};

export const ROLL_MODES = [['public', '🌐 Pública (todos veem)'], ['gm', '🔒 Oculta (só o mestre e quem rolou)'], ['blind', '🙈 Às cegas (só o mestre)']];
export const WHO_ROLLS = [['auto', '⚡ Automático (rola na hora)'], ['click', '🖱️ O jogador clica para rolar (o mestre rola direto)']];

export const FLIP_DEFAULTS = { allowed: false, radius: 8, tokens: true, knock: true, dice: true, power: 1, cooldown: 20 };

/** Configuração efetiva (padrões + o que o mestre mudou). */
export function rulesConfig(app) {
  const r = app.store.state?.settings?.rules || {};
  const actions = {};
  for (const [id, def] of Object.entries(ACTIONS)) {
    const s = r.actions?.[id] || {};
    actions[id] = { on: s.on ?? def.on, dc: Number.isFinite(+s.dc) && s.dc !== null && s.dc !== '' ? +s.dc : def.dc, key: s.key || '' };
  }
  return {
    on: r.on !== false,
    mode: ['public', 'gm', 'blind'].includes(r.mode) ? r.mode : 'public',
    who: r.who === 'click' ? 'click' : 'auto',
    showFloat: r.showFloat !== false,
    actions,
    flip: { ...FLIP_DEFAULTS, ...(r.flip || {}) },
  };
}

/** Grava uma mudança (só o mestre): caminho relativo a settings.rules. */
export function setRule(app, path, value) {
  return app.socket.request('room.settings', { changes: { ['rules.' + path]: value } }).catch(e => app.toast(e.message, 'error'));
}
