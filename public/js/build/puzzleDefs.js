// V5 (62) — pacote T2: definições dos ENIGMAS (dados puros: cliente, gerador e servidor).
// Modelo:
//   - "controlador" = nota OCULTA (camada do mestre — nunca chega aos jogadores) com `puzzle: { kind, title, hint,
//     solution, start, mode, target, solved, progress, effects:[{ targetId, action }], undo, … }`;
//   - "peças" = objetos visíveis com `interact: { type: 'puzzle', puzzle: <id do controlador>, role, idx, … }`
//     (alavanca, placa de pressão, estátua, pedra de runa, balança e pesos, espelhos, fonte e cristal do feixe,
//     painel de fios, placa com a inscrição). O SERVIDOR (server/mods/puzzles.js) decide tudo: jogador só pede
//     'toggle' perto da peça; a solução fica no controlador oculto.
//   - "efeitos" quando resolve: abrir/destrancar portas, acender luzes, revelar baús/objetos, abrir paredes secretas,
//     desarmar armadilhas — desfeitos no "resetar" do mestre (puzzle.undo).
export const PUZZLE_KINDS = {
  levers: { label: 'Alavancas em sequência', icon: '🕹️', desc: 'Puxe as alavancas na ordem certa (os símbolos dão a pista)' },
  plates: { label: 'Placas de pressão', icon: '⬛', desc: 'Pise nas placas na ordem certa — pisou errado, tudo volta' },
  statues: { label: 'Estátuas giratórias', icon: '🗿', desc: 'Gire as estátuas até todas apontarem para onde a inscrição manda' },
  runes: { label: 'Enigma de runas', icon: '🔣', desc: 'Gire as pedras até mostrarem os símbolos do enigma' },
  scale: { label: 'Pesos na balança', icon: '⚖️', desc: 'Ponha na balança os pesos que igualam o contrapeso' },
  mirrors: { label: 'Espelhos e feixe de luz', icon: '🔦', desc: 'Gire os espelhos até o feixe de luz acertar o cristal' },
  keys: { label: 'Portas trancadas e chaves', icon: '🗝️', desc: 'Labirinto de salas: cada chave abre a porta da próxima' },
  traps: { label: 'Armadilha desarmável', icon: '💣', desc: 'Corredor com armadilhas: corte o fio certo do painel para desarmar' },
  // V8 (D1, 5.1a): condição composta — sem peças; resolve quando os enigmas de `requires` estão resolvidos (E = todos, OU = qualquer um)
  gate: { label: 'Condição composta (E / OU)', icon: '🔀', desc: 'Abre quando TODOS (E) ou QUALQUER (OU) dos enigmas ligados estiverem resolvidos', virtual: true },
};
export const PUZZLE_IDS = Object.keys(PUZZLE_KINDS);
/** Tipos que o gerador sorteia (a condição composta não tem sala própria). */
export const GENERATOR_IDS = PUZZLE_IDS.filter(k => !PUZZLE_KINDS[k].virtual);
/** V8 (D1): dificuldades do gerador de masmorra de enigmas ('' = clássico, sem extras). */
export const DIFFICULTIES = [['easy', 'Fácil — enigmas diretos, sem dano ao errar'], ['medium', 'Médio — pistas acumuladas, iscas'], ['hard', 'Difícil — iscas, tempo, enigma de volta à entrada, condição E']];
export const GATE_MODES = [['and', 'E — todos resolvidos'], ['or', 'OU — qualquer um resolvido']];

/** Símbolos gravados (alavancas, placas, runas): [id, nome, enigma]. */
export const SYMBOLS = [
  ['sun', 'Sol', 'o que aquece o dia'], ['moon', 'Lua', 'a que guia a noite'], ['star', 'Estrela', 'a que mostra o norte aos viajantes'],
  ['fire', 'Fogo', 'o que devora a madeira'], ['water', 'Água', 'a que corre para o mar'], ['leaf', 'Folha', 'a que cai no outono'],
  ['eye', 'Olho', 'o que tudo vê'], ['skull', 'Caveira', 'o fim de toda vida'],
];
export const symName = i => SYMBOLS[i]?.[1] ?? '?';
/** Direções das estátuas (bússola; N = −Z do mundo). */
export const DIRS = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'];
export const DIR_NAMES = ['norte', 'nordeste', 'leste', 'sudeste', 'sul', 'sudoeste', 'oeste', 'noroeste'];
/** Vetor (x, z) da direção k. */
export const dirVec = k => [Math.sin(k * Math.PI / 4), -Math.cos(k * Math.PI / 4)];
/** Direção (0–7) mais próxima de "olhar de a para b" (pontos [x, z]). */
export const dirToward = (a, b) => ((Math.round(Math.atan2(b[0] - a[0], -(b[1] - a[1])) / (Math.PI / 4)) % 8) + 8) % 8;
/** Giro Y (rad) que faz o +Z local de uma peça apontar para a direção k. */
export const dirYaw = k => Math.PI - k * Math.PI / 4;
/** Cores dos fios do painel de armadilha: [cor, nome]. */
export const WIRES = [['#d0201a', 'vermelho'], ['#2050d8', 'azul'], ['#20a040', 'verde'], ['#e0c020', 'amarelo'], ['#f0f0f0', 'branco']];
export const WIRE_HINTS = ['da cor do sangue', 'da cor do céu sem nuvens', 'da cor da folha nova', 'da cor do ouro', 'da cor do osso limpo'];
/** Ações dos efeitos (o que o enigma resolvido faz num alvo). */
export const EFFECT_ACTIONS = [['open', 'Abrir (porta/parede/baú)'], ['unlock', 'Destrancar'], ['on', 'Acender / ligar'], ['off', 'Apagar / desligar'], ['reveal', 'Revelar (aparece)'], ['hide', 'Esconder'], ['disarm', 'Desarmar armadilha'], ['toggle', 'Alternar']];

/** Pista padrão (inscrição) a partir da solução. pieces = peças ordenadas por idx. */
export function defaultHint(p, pieces = []) {
  const syms = i => SYMBOLS[pieces.find(q => q.interact?.idx === i)?.interact?.sym ?? i];
  switch (p.kind) {
    case 'levers': return p.mode === 'pattern'
      ? `Para cima ficam ${p.solution.map((v, i) => (v ? symName(pieces[i]?.interact?.sym ?? i) : null)).filter(Boolean).join(', ') || 'nenhuma'}; as outras descansam.`
      : `Desperte-os na ordem dos antigos: ${p.solution.map(i => syms(i)?.[2]).filter(Boolean).join('; depois, ')}.`;
    case 'plates': return `Pise como o peregrino: ${p.solution.map(i => syms(i)?.[1]).filter(Boolean).join(' → ')}. Quem erra o caminho volta ao começo.`;
    case 'statues': return p.target ? `Que todos os guardiões olhem para ${p.target}.` : `Os guardiões olham para ${p.solution.map(k => DIR_NAMES[k]).join(', ')}.`;
    case 'runes': return `Da esquerda para a direita: ${p.solution.map(s => SYMBOLS[s]?.[2]).join('; ')}.`;
    case 'scale': return `O prato da direita pesa ${p.target}. Dê à balança o mesmo peso e a passagem se abre.`;
    case 'mirrors': return 'A luz da tocha eterna deve tocar o cristal. Gire os espelhos.';
    case 'traps': return `O mecanismo cala quando se corta o fio ${WIRE_HINTS[p.solution?.[0] ?? 0]}. Os outros acordam a armadilha.`;
    case 'keys': return 'Cada chave abre a porta seguinte. Procure bem — nos ossos, nos caixotes, nos cantos.';
    case 'gate': return p.mode === 'or' ? 'Qualquer um dos mecanismos ligados basta.' : 'Todos os mecanismos ligados precisam estar ativos ao mesmo tempo.';
    default: return '';
  }
}

// ------------------------------------------------------------------ feixe de luz (espelhos)
/**
 * Percorre o feixe na grade. grid = { o:[x,z] (centro da célula 0,0), ax:[x,z], az:[x,z] (vetores das colunas e linhas),
 * cs, w, h, y, src:{ i, j, d:[di,dj] }, rcv:{ i, j }, blocks:[[i,j]] }; mirrors = Map("i,j" → dir 0 '/' | 1 '\').
 * → { hit, cells:[[i,j]…], points:[[x,y,z]…] (pontos de mundo: saída, curvas e fim) }
 */
export function traceBeam(grid, mirrors) {
  const W = (i, j) => [grid.o[0] + grid.ax[0] * i * grid.cs + grid.az[0] * j * grid.cs, grid.y ?? 1, grid.o[1] + grid.ax[1] * i * grid.cs + grid.az[1] * j * grid.cs];
  let i = grid.src.i, j = grid.src.j, [di, dj] = grid.src.d;
  const pts = [W(i, j)];
  const cells = [];
  const blocked = new Set((grid.blocks || []).map(b => b.join(',')));
  for (let step = 0; step < 96; step++) {
    i += di; j += dj;
    if (i < 0 || j < 0 || i >= grid.w || j >= grid.h || blocked.has(i + ',' + j)) {
      const e = W(i - di * 0.5, j - dj * 0.5);
      pts.push(e);
      return { hit: false, cells, points: pts };
    }
    cells.push([i, j]);
    if (i === grid.rcv.i && j === grid.rcv.j) { pts.push(W(i, j)); return { hit: true, cells, points: pts }; }
    const m = mirrors.get(i + ',' + j);
    if (m !== undefined) {
      pts.push(W(i, j));
      if (m === 0) [di, dj] = [-dj, -di]; else [di, dj] = [dj, di];
    }
  }
  return { hit: false, cells, points: pts };
}
/** Orientação (0 '/', 1 '\') que leva o feixe que entra com (di,dj) para sair com (oi,oj); null se impossível. */
export function mirrorFor([di, dj], [oi, oj]) {
  if (-dj === oi && -di === oj) return 0;
  if (dj === oi && di === oj) return 1;
  return null;
}

// ------------------------------------------------------------------ validação das edições do mestre
const isInt = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
/** Confere e normaliza uma edição do mestre. n = nº de peças da função (alavancas, placas, estátuas, runas…). */
export function sanitizeEdit(p, ch, counts = {}) {
  const out = {};
  if (typeof ch.title === 'string') out.title = ch.title.slice(0, 60);
  if (typeof ch.hint === 'string') out.hint = ch.hint.slice(0, 600);
  if (ch.onFail === 'reset' || ch.onFail === 'trap') out.onFail = ch.onFail;
  if (typeof ch.failDamage === 'string' && /^[0-9dD+\- ]{1,20}$/.test(ch.failDamage)) out.failDamage = ch.failDamage.replace(/\s+/g, '');
  if (typeof ch.locked === 'boolean') out.locked = ch.locked; // trava as peças depois de resolvido
  // V8 (D1, 5.1a): encadeamento, condição E/OU, tempo e pistas acumuladas
  if (ch.requires !== undefined) {
    if (!Array.isArray(ch.requires)) throw new Error('Pré-requisitos inválidos');
    const ids = [...new Set(ch.requires.map(String))];
    if (ids.length > 8 || ids.some(i => !/^[\w-]{1,64}$/.test(i))) throw new Error('Pré-requisitos inválidos (até 8 enigmas)');
    out.requires = ids;
  }
  if (p.kind === 'gate' && ch.mode !== undefined) { if (ch.mode === 'and' || ch.mode === 'or') out.mode = ch.mode; else throw new Error('Condição inválida (E / OU)'); }
  if (ch.timerSec !== undefined) {
    const t = Number(ch.timerSec);
    if (!ch.timerSec && ch.timerSec !== 0) out.timerSec = 0;
    else if (Number.isInteger(t) && (t === 0 || (t >= 5 && t <= 3600))) out.timerSec = t;
    else throw new Error('Tempo inválido (0 = sem tempo, ou 5 a 3600 s)');
  }
  if (Array.isArray(ch.fragments)) out.fragments = ch.fragments.slice(0, 6).map(x => String(x ?? '').slice(0, 300));
  const n = counts.main || 0;
  if (Array.isArray(ch.solution) && p.kind !== 'gate') {
    const s = ch.solution.map(Number);
    if (p.kind === 'levers' && (ch.mode ?? p.mode) === 'pattern') { if (s.length === n && s.every(v => v === 0 || v === 1) && s.some(v => v)) out.solution = s; else throw new Error('Combinação inválida'); }
    else if (p.kind === 'levers' || p.kind === 'plates') { if (s.length >= 1 && s.length <= 12 && s.every(v => isInt(v, 0, n - 1))) out.solution = s; else throw new Error('Sequência inválida'); }
    else if (p.kind === 'statues') { if (s.length === n && s.every(v => isInt(v, 0, 7))) out.solution = s; else throw new Error('Direções inválidas'); }
    else if (p.kind === 'runes') { if (s.length === n && s.every(v => isInt(v, 0, SYMBOLS.length - 1))) out.solution = s; else throw new Error('Símbolos inválidos'); }
    else if (p.kind === 'traps') { if (s.length === 1 && isInt(s[0], 0, Math.max(0, (counts.wires || 3) - 1))) out.solution = s; else throw new Error('Fio inválido'); }
  }
  if (ch.mode !== undefined && p.kind === 'levers') { if (ch.mode === 'sequence' || ch.mode === 'pattern') out.mode = ch.mode; }
  if (Array.isArray(ch.start)) {
    const s = ch.start.map(Number);
    const max = p.kind === 'statues' ? 7 : p.kind === 'runes' ? SYMBOLS.length - 1 : p.kind === 'mirrors' ? 1 : -1;
    if (max >= 0 && s.length === (counts.start ?? n) && s.every(v => isInt(v, 0, max))) out.start = s;
  }
  if (ch.target !== undefined && p.kind === 'scale') { const t = Number(ch.target); if (isInt(t, 1, 500)) out.target = t; else throw new Error('Peso-alvo inválido'); }
  if (typeof ch.target === 'string' && p.kind === 'statues') out.target = ch.target.slice(0, 60);
  if (Array.isArray(ch.effects)) {
    const acts = new Set(EFFECT_ACTIONS.map(a => a[0]));
    out.effects = ch.effects.slice(0, 24).filter(f => f && typeof f.targetId === 'string' && /^[\w-]{1,64}$/.test(f.targetId) && acts.has(f.action)).map(f => ({ targetId: f.targetId, action: f.action }));
  }
  return out;
}
