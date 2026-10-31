// Motor de fórmulas e notação de dados (puro: roda no navegador e no Node).
// Tokenizer + parser Pratt. Nunca usa eval/new Function.
//
// Sintaxe suportada:
//   números, "strings", + - * / %, menos unário, !, parênteses
//   NdM, dM, d%, (expr)dM, @ref dM
//   modificadores: kh[n] kl[n] dh[n] dl[n] k[n], ! (explodir no máximo; !>=n), r<n r<=n rN (rerrolar 1x),
//                  cs>=n cs>n csN (contar sucessos), cf<=n (contar falhas), minN maxN
//   funções: floor ceil round trunc abs sign sqrt pow min max clamp if(cond,a,b)
//   comparadores: < <= > >= == != ; lógicos && ||
//   referências: @caminho.da.variavel (vars primeiro, depois data)
//   rótulos: 2d6[fogo] + 1d6[frio]

import { getPath, randomDie } from '../core/util.js';

export class FormulaError extends Error {
  constructor(message, pos) {
    super(message);
    this.name = 'FormulaError';
    this.pos = pos;
  }
}

const FUNCTIONS = new Set(['floor', 'ceil', 'round', 'trunc', 'abs', 'sign', 'sqrt', 'pow', 'min', 'max', 'clamp', 'if']);
const MAX_DICE_PER_TERM = 500;
const MAX_SIDES = 10000;
const MAX_EXPLOSIONS = 50;

// ---------------------------------------------------------------------------
// Tokenizer
// ---------------------------------------------------------------------------

const isDigit = c => c >= '0' && c <= '9';
const isIdentStart = c => /[A-Za-z_]/.test(c);
const isIdentChar = c => /[A-Za-z0-9_]/.test(c);
const isRefChar = c => /[\p{L}\p{N}_.]/u.test(c);

function tokenize(src) {
  const s = String(src);
  const tokens = [];
  let i = 0;
  const push = (t, v, pos) => tokens.push({ t, v, pos });
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    const start = i;
    // números
    if (isDigit(c) || (c === '.' && isDigit(s[i + 1] || ''))) {
      while (i < s.length && isDigit(s[i])) i++;
      if (s[i] === '.' && isDigit(s[i + 1] || '')) { i++; while (i < s.length && isDigit(s[i])) i++; }
      push('num', parseFloat(s.slice(start, i)), start);
      continue;
    }
    // referências @a.b.c ou @{caminho}
    if (c === '@') {
      i++;
      let path = '';
      if (s[i] === '{') {
        const end = s.indexOf('}', i);
        if (end < 0) throw new FormulaError('Referência @{...} sem "}" de fechamento', start);
        path = s.slice(i + 1, end).trim();
        i = end + 1;
      } else {
        while (i < s.length && isRefChar(s[i])) i++;
        path = s.slice(start + 1, i);
        // ponto final não faz parte do caminho
        while (path.endsWith('.')) { path = path.slice(0, -1); i--; }
      }
      if (!path) throw new FormulaError('Referência vazia após "@"', start);
      push('ref', path, start);
      continue;
    }
    // strings
    if (c === '"' || c === "'") {
      const end = s.indexOf(c, i + 1);
      if (end < 0) throw new FormulaError('Texto sem aspas de fechamento', start);
      push('str', s.slice(i + 1, end), start);
      i = end + 1;
      continue;
    }
    // rótulos [fogo]
    if (c === '[') {
      const end = s.indexOf(']', i + 1);
      if (end < 0) throw new FormulaError('Rótulo "[" sem "]" de fechamento', start);
      push('label', s.slice(i + 1, end).trim(), start);
      i = end + 1;
      continue;
    }
    // operador de dados "d"
    if ((c === 'd' || c === 'D')) {
      const n = s[i + 1] || '';
      if (isDigit(n) || n === '%' || n === '(' || n === '@') {
        push('d', 'd', start);
        i++;
        if (s[i] === '%') { push('pct', 100, i); i++; }
        continue;
      }
    }
    // identificadores (funções e modificadores)
    if (isIdentStart(c)) {
      while (i < s.length && isIdentChar(s[i])) i++;
      push('id', s.slice(start, i), start);
      continue;
    }
    // operadores
    const two = s.slice(i, i + 2);
    if (['<=', '>=', '==', '!=', '&&', '||'].includes(two)) { push('op', two, start); i += 2; continue; }
    if ('+-*/%(),<>!'.includes(c)) { push('op', c, start); i++; continue; }
    if (c === '=') { push('op', '==', start); i++; continue; }
    if (c === '×') { push('op', '*', start); i++; continue; }
    if (c === '÷') { push('op', '/', start); i++; continue; }
    throw new FormulaError(`Caractere inesperado "${c}" na posição ${i + 1}`, i);
  }
  tokens.push({ t: 'eof', v: null, pos: s.length });
  return tokens;
}

// ---------------------------------------------------------------------------
// Parser Pratt
// ---------------------------------------------------------------------------

const BINARY_BP = {
  '||': 20, '&&': 30, '==': 35, '!=': 35,
  '<': 40, '<=': 40, '>': 40, '>=': 40,
  '+': 50, '-': 50, '*': 60, '/': 60, '%': 60,
};
const UNARY_BP = 70;
const DICE_BP = 80;
const LABEL_BP = 90;
const COMPARATORS = new Set(['<', '<=', '>', '>=', '==', '!=']);

class Parser {
  constructor(tokens, src) { this.tokens = tokens; this.i = 0; this.src = src; }
  peek() { return this.tokens[this.i]; }
  next() { return this.tokens[this.i++]; }
  isOp(tok, v) { return tok.t === 'op' && tok.v === v; }
  expectOp(v) {
    const tok = this.next();
    if (!this.isOp(tok, v)) throw new FormulaError(`Esperado "${v}" na posição ${tok.pos + 1}`, tok.pos);
    return tok;
  }

  lbp(tok) {
    if (tok.t === 'op' && BINARY_BP[tok.v] !== undefined) return BINARY_BP[tok.v];
    if (tok.t === 'd') return DICE_BP;
    if (tok.t === 'label') return LABEL_BP;
    return 0;
  }

  parse() {
    if (this.peek().t === 'eof') throw new FormulaError('Fórmula vazia', 0);
    const node = this.expr(0);
    const tok = this.peek();
    if (tok.t !== 'eof') {
      throw new FormulaError(`Trecho inesperado "${describe(tok)}" na posição ${tok.pos + 1}`, tok.pos);
    }
    return node;
  }

  expr(rbp) {
    let tok = this.next();
    let left = this.nud(tok);
    while (rbp < this.lbp(this.peek())) {
      tok = this.next();
      left = this.led(tok, left);
    }
    return left;
  }

  nud(tok) {
    switch (tok.t) {
      case 'num': return { type: 'num', value: tok.v };
      case 'str': return { type: 'str', value: tok.v };
      case 'ref': return { type: 'ref', path: tok.v };
      case 'd': return this.diceRest(null, tok);
      case 'op':
        if (tok.v === '(') {
          const e = this.expr(0);
          this.expectOp(')');
          return { type: 'group', expr: e };
        }
        if (tok.v === '-' || tok.v === '+' || tok.v === '!') {
          return { type: 'unary', op: tok.v, arg: this.expr(UNARY_BP) };
        }
        break;
      case 'id': {
        const name = tok.v.toLowerCase();
        if (this.isOp(this.peek(), '(')) {
          if (!FUNCTIONS.has(name)) throw new FormulaError(`Função desconhecida "${tok.v}"`, tok.pos);
          this.next();
          const args = [];
          if (!this.isOp(this.peek(), ')')) {
            for (;;) {
              args.push(this.expr(0));
              if (this.isOp(this.peek(), ',')) { this.next(); continue; }
              break;
            }
          }
          this.expectOp(')');
          checkArity(name, args.length, tok.pos);
          return { type: 'call', name, args };
        }
        if (name === 'true') return { type: 'num', value: 1 };
        if (name === 'false') return { type: 'num', value: 0 };
        throw new FormulaError(`Identificador desconhecido "${tok.v}" (use @ para referências)`, tok.pos);
      }
      case 'eof':
        throw new FormulaError('Fórmula terminou inesperadamente', tok.pos);
      default: break;
    }
    throw new FormulaError(`Trecho inesperado "${describe(tok)}" na posição ${tok.pos + 1}`, tok.pos);
  }

  led(tok, left) {
    if (tok.t === 'd') return this.diceRest(left, tok);
    if (tok.t === 'label') { left.label = tok.v; return left; }
    if (tok.t === 'op' && BINARY_BP[tok.v] !== undefined) {
      const right = this.expr(BINARY_BP[tok.v]);
      return { type: 'bin', op: tok.v, left, right };
    }
    throw new FormulaError(`Trecho inesperado "${describe(tok)}"`, tok.pos);
  }

  // Operando simples para faces / modificadores: número, @ref, (expr), -número
  operand(ctxMsg) {
    const tok = this.next();
    if (tok.t === 'num') return { type: 'num', value: tok.v };
    if (tok.t === 'pct') return { type: 'num', value: 100 };
    if (tok.t === 'ref') return { type: 'ref', path: tok.v };
    if (this.isOp(tok, '(')) {
      const e = this.expr(0);
      this.expectOp(')');
      return { type: 'group', expr: e };
    }
    if (this.isOp(tok, '-')) {
      const n = this.operand(ctxMsg);
      return { type: 'unary', op: '-', arg: n };
    }
    throw new FormulaError(`${ctxMsg} (posição ${tok.pos + 1})`, tok.pos);
  }

  comparator(defaultCmp) {
    const tok = this.peek();
    if (tok.t === 'op' && COMPARATORS.has(tok.v)) { this.next(); return tok.v; }
    if (defaultCmp) return defaultCmp;
    throw new FormulaError(`Esperado comparador (<, <=, >, >=, =) na posição ${tok.pos + 1}`, tok.pos);
  }

  diceRest(countNode, dTok) {
    const sides = this.operand('Esperado número de faces após "d"');
    const node = { type: 'dice', count: countNode, sides, mods: [] };
    for (;;) {
      const tok = this.peek();
      if (tok.t === 'id') {
        let m;
        const v = tok.v.toLowerCase();
        if ((m = /^(kh|kl|dh|dl|k)(\d*)$/.exec(v))) {
          this.next();
          node.mods.push({ type: m[1] === 'k' ? 'kh' : m[1], n: m[2] ? parseInt(m[2], 10) : 1 });
          continue;
        }
        if ((m = /^r(\d*)$/.exec(v))) {
          this.next();
          if (m[1]) node.mods.push({ type: 'reroll', cmp: '==', n: { type: 'num', value: parseInt(m[1], 10) } });
          else {
            const cmp = this.comparator();
            node.mods.push({ type: 'reroll', cmp, n: this.operand('Esperado valor após comparador de rerrolagem') });
          }
          continue;
        }
        if ((m = /^(cs|cf)(\d*)$/.exec(v))) {
          this.next();
          const kind = m[1];
          if (m[2]) node.mods.push({ type: kind, cmp: '==', n: { type: 'num', value: parseInt(m[2], 10) } });
          else {
            const cmp = this.comparator(kind === 'cs' ? '>=' : '<=');
            node.mods.push({ type: kind, cmp, n: this.operand('Esperado valor para contagem de sucessos/falhas') });
          }
          continue;
        }
        if ((m = /^(min|max)(\d+)$/.exec(v))) {
          this.next();
          node.mods.push({ type: m[1], n: parseInt(m[2], 10) });
          continue;
        }
        break;
      }
      if (this.isOp(tok, '!')) {
        this.next();
        const nt = this.peek();
        if (nt.t === 'op' && COMPARATORS.has(nt.v) && nt.v !== '!=') {
          this.next();
          node.mods.push({ type: 'explode', cmp: nt.v, n: this.operand('Esperado valor após "!" de explosão') });
        } else {
          node.mods.push({ type: 'explode' });
        }
        continue;
      }
      break;
    }
    return node;
  }
}

function describe(tok) {
  if (tok.t === 'eof') return 'fim';
  return String(tok.v);
}

function checkArity(name, n, pos) {
  const ar = { floor: [1, 1], ceil: [1, 1], round: [1, 2], trunc: [1, 1], abs: [1, 1], sign: [1, 1], sqrt: [1, 1],
    pow: [2, 2], min: [1, 99], max: [1, 99], clamp: [3, 3], if: [2, 3] }[name];
  if (ar && (n < ar[0] || n > ar[1])) {
    throw new FormulaError(`Função ${name}() recebeu ${n} argumento(s); esperado ${ar[0] === ar[1] ? ar[0] : `${ar[0]}–${ar[1]}`}`, pos);
  }
}

const _cache = new Map();
/** Converte a fórmula em AST (com cache). Lança FormulaError. */
export function parseFormula(str) {
  const key = String(str ?? '');
  const hit = _cache.get(key);
  if (hit) return hit;
  const ast = new Parser(tokenize(key), key).parse();
  if (_cache.size > 800) _cache.clear();
  _cache.set(key, ast);
  return ast;
}

// ---------------------------------------------------------------------------
// Avaliação
// ---------------------------------------------------------------------------

function toNum(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string') { const n = Number(v); return v.trim() !== '' && Number.isFinite(n) ? n : 0; }
  if (v && typeof v === 'object' && 'value' in v) return toNum(v.value);
  return 0;
}

/** Resolve @caminho: primeiro em vars (pela 1ª parte do caminho), depois em data. undefined se não existir. */
export function resolveRef(path, data, vars) {
  const first = String(path).split('.')[0];
  let v;
  if (vars && Object.prototype.hasOwnProperty.call(vars, first)) v = getPath(vars, path);
  else v = getPath(data, path);
  if (v && typeof v === 'object' && !Array.isArray(v) && 'value' in v) v = v.value;
  if (typeof v === 'boolean') v = v ? 1 : 0;
  if (typeof v === 'string') {
    const n = Number(v);
    if (v.trim() !== '' && Number.isFinite(n)) v = n;
  }
  return v;
}

function compare(op, a, b) {
  if ((typeof a === 'string' || typeof b === 'string') && (op === '==' || op === '!=')) {
    const eq = String(a ?? '').toLowerCase() === String(b ?? '').toLowerCase();
    return op === '==' ? eq : !eq;
  }
  const x = toNum(a), y = toNum(b);
  switch (op) {
    case '<': return x < y;
    case '<=': return x <= y;
    case '>': return x > y;
    case '>=': return x >= y;
    case '==': return x === y;
    case '!=': return x !== y;
    default: return false;
  }
}

function hasDiceNode(node) {
  if (!node || typeof node !== 'object') return false;
  if (node.type === 'dice') return true;
  switch (node.type) {
    case 'group': return hasDiceNode(node.expr);
    case 'unary': return hasDiceNode(node.arg);
    case 'bin': return hasDiceNode(node.left) || hasDiceNode(node.right);
    case 'call': return node.args.some(hasDiceNode);
    default: return false;
  }
}

function evalNode(node, ctx) {
  switch (node.type) {
    case 'num': return node.value;
    case 'str': return node.value;
    case 'ref': {
      const v = resolveRef(node.path, ctx.data, ctx.vars);
      if (v === undefined || v === null || (typeof v === 'object')) {
        ctx.warnings.add(`Referência @${node.path} não encontrada (usando 0)`);
        return 0;
      }
      return v;
    }
    case 'group': return evalNode(node.expr, ctx);
    case 'unary': {
      const v = evalNode(node.arg, ctx);
      if (node.op === '-') return -toNum(v);
      if (node.op === '!') return toNum(v) ? 0 : 1;
      return toNum(v);
    }
    case 'bin': {
      const op = node.op;
      if (op === '&&') return toNum(evalNode(node.left, ctx)) && toNum(evalNode(node.right, ctx)) ? 1 : 0;
      if (op === '||') return toNum(evalNode(node.left, ctx)) || toNum(evalNode(node.right, ctx)) ? 1 : 0;
      const a = evalNode(node.left, ctx), b = evalNode(node.right, ctx);
      if (COMPARATORS.has(op)) return compare(op, a, b) ? 1 : 0;
      const x = toNum(a), y = toNum(b);
      switch (op) {
        case '+': return x + y;
        case '-': return x - y;
        case '*': return x * y;
        case '/': if (y === 0) { ctx.warnings.add('Divisão por zero (usando 0)'); return 0; } return x / y;
        case '%': if (y === 0) { ctx.warnings.add('Módulo por zero (usando 0)'); return 0; } return x % y;
        default: return 0;
      }
    }
    case 'call': return evalCall(node, ctx);
    case 'dice': {
      if (ctx.diceResults && ctx.diceResults.has(node)) return ctx.diceResults.get(node).subtotal;
      const mode = ctx.diceMode || 'error';
      if (mode === 'error') throw new FormulaError('Esta fórmula não pode conter rolagem de dados');
      const count = node.count ? Math.max(0, Math.floor(toNum(evalNode(node.count, ctx)))) : 1;
      const sides = Math.max(1, Math.floor(toNum(evalNode(node.sides, ctx))));
      const keep = keptCount(node, count);
      if (node.mods.some(m => m.type === 'cs' || m.type === 'cf')) return 0;
      if (mode === 'max') return keep * sides;
      if (mode === 'min') return keep;
      return keep * (sides + 1) / 2;
    }
    default:
      throw new FormulaError(`Nó desconhecido: ${node.type}`);
  }
}

function keptCount(node, count) {
  let k = count;
  for (const m of node.mods) {
    if (m.type === 'kh' || m.type === 'kl') k = Math.min(k, m.n);
    else if (m.type === 'dh' || m.type === 'dl') k = Math.max(0, k - m.n);
  }
  return k;
}

function evalCall(node, ctx) {
  const a = node.args;
  const n = i => toNum(evalNode(a[i], ctx));
  switch (node.name) {
    case 'if': {
      const c = toNum(evalNode(a[0], ctx));
      if (c) return evalNode(a[1], ctx);
      return a[2] ? evalNode(a[2], ctx) : 0;
    }
    case 'floor': return Math.floor(n(0));
    case 'ceil': return Math.ceil(n(0));
    case 'round': {
      if (a.length > 1) { const p = Math.pow(10, n(1)); return Math.round(n(0) * p) / p; }
      return Math.round(n(0));
    }
    case 'trunc': return Math.trunc(n(0));
    case 'abs': return Math.abs(n(0));
    case 'sign': return Math.sign(n(0));
    case 'sqrt': return Math.sqrt(Math.max(0, n(0)));
    case 'pow': return Math.pow(n(0), n(1));
    case 'min': return Math.min(...a.map((_, i) => n(i)));
    case 'max': return Math.max(...a.map((_, i) => n(i)));
    case 'clamp': return Math.min(n(2), Math.max(n(1), n(0)));
    default: throw new FormulaError(`Função desconhecida "${node.name}"`);
  }
}

/**
 * Avalia uma expressão sem dados (valores derivados).
 * opts.dice: 'error' (padrão) | 'average' | 'max' | 'min' — como tratar termos de dados.
 */
export function evaluate(expr, data = {}, vars = {}, opts = {}) {
  return evaluateDetailed(expr, data, vars, opts).value;
}

/** Igual a evaluate, mas retorna { value, warnings }. */
export function evaluateDetailed(expr, data = {}, vars = {}, opts = {}) {
  if (typeof expr === 'number') return { value: expr, warnings: [] };
  if (expr === null || expr === undefined || String(expr).trim() === '') return { value: 0, warnings: [] };
  const ast = parseFormula(expr);
  const ctx = { data: data || {}, vars: vars || {}, warnings: new Set(), diceMode: opts.dice || 'error' };
  const v = toNum(evalNode(ast, ctx));
  return { value: v, warnings: [...ctx.warnings] };
}

/** true se a fórmula contém termos de dados (não lança erro: fórmula inválida → false). */
export function formulaHasDice(expr) {
  try { return hasDiceNode(parseFormula(expr)); } catch { return false; }
}

/** Valida a sintaxe. Retorna null se ok ou a mensagem de erro. */
export function validateFormula(expr) {
  try { parseFormula(expr); return null; } catch (e) { return e.message; }
}

// ---------------------------------------------------------------------------
// Rolagem
// ---------------------------------------------------------------------------

/** Rolador padrão (crypto RNG). requests: [{sides, count}] → number[][] */
export async function defaultRoller(requests) {
  return requests.map(r => Array.from({ length: r.count }, () => randomDie(r.sides)));
}

// Substitui if(...) com condição sem dados pelo ramo escolhido (para não rolar dados do ramo descartado).
function resolveStaticIfs(node, ctx) {
  switch (node.type) {
    case 'group': return { ...node, expr: resolveStaticIfs(node.expr, ctx) };
    case 'unary': return { ...node, arg: resolveStaticIfs(node.arg, ctx) };
    case 'bin': return { ...node, left: resolveStaticIfs(node.left, ctx), right: resolveStaticIfs(node.right, ctx) };
    case 'call': {
      if (node.name === 'if' && !hasDiceNode(node.args[0])) {
        const c = toNum(evalNode(node.args[0], ctx));
        const chosen = c ? node.args[1] : (node.args[2] || { type: 'num', value: 0 });
        const r = resolveStaticIfs(chosen, ctx);
        if (node.label && !r.label) return { ...r, label: node.label };
        return r;
      }
      return { ...node, args: node.args.map(x => resolveStaticIfs(x, ctx)) };
    }
    case 'dice': return { ...node, mods: node.mods.map(m => ({ ...m })) };
    default: return { ...node };
  }
}

function collectDice(node, out) {
  switch (node.type) {
    case 'dice': out.push(node); break;
    case 'group': collectDice(node.expr, out); break;
    case 'unary': collectDice(node.arg, out); break;
    case 'bin': collectDice(node.left, out); collectDice(node.right, out); break;
    case 'call': node.args.forEach(a => collectDice(a, out)); break;
    default: break;
  }
  return out;
}

function sanitizeRolled(arr, sides, count) {
  const out = [];
  for (let i = 0; i < count; i++) {
    let v = Array.isArray(arr) ? Math.round(Number(arr[i])) : NaN;
    if (!Number.isFinite(v) || v < 1 || v > sides) v = randomDie(sides);
    out.push(v);
  }
  return out;
}

async function callRoller(roller, requests) {
  if (!requests.length) return [];
  let res;
  try { res = await roller(requests.map(r => ({ sides: r.sides, count: r.count }))); } catch (e) {
    console.warn('[formula] roller falhou, usando RNG padrão', e);
    res = null;
  }
  return requests.map((r, i) => sanitizeRolled(res && res[i], r.sides, r.count));
}

function cmpMatch(cmp, v, n) { return compare(cmp, v, n); }

function fmtNum(n) {
  if (typeof n !== 'number') return String(n);
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
}

function modsToString(mods, nums) {
  return mods.map((m, i) => {
    const n = nums[i];
    switch (m.type) {
      case 'kh': case 'kl': case 'dh': case 'dl': return m.type + m.n;
      case 'explode': return m.cmp ? `!${m.cmp}${n}` : '!';
      case 'reroll': return `r${m.cmp === '==' ? '' : m.cmp}${n}`;
      case 'cs': case 'cf': return `${m.type}${m.cmp === '==' ? '' : m.cmp}${n}`;
      case 'min': case 'max': return m.type + m.n;
      default: return '';
    }
  }).join('');
}

/**
 * Rola uma fórmula completa.
 * @param {string} formula
 * @param {object} data   dados da ficha (efetivos)
 * @param {{roller?: Function, vars?: object}} opts  roller: async ([{sides,count}]) => number[][]
 * @returns {Promise<RollResult>}
 */
export async function rollFormula(formula, data = {}, opts = {}) {
  const roller = opts.roller || defaultRoller;
  const vars = opts.vars || {};
  const ast0 = parseFormula(formula);
  const ctx = { data: data || {}, vars, warnings: new Set(), diceMode: 'error', diceResults: new Map() };
  const ast = resolveStaticIfs(ast0, ctx);
  const nodes = collectDice(ast, []);

  // Fase 1: avalia quantidade/faces/operandos dos modificadores
  const infos = nodes.map(node => {
    if ((node.count && hasDiceNode(node.count)) || hasDiceNode(node.sides)) {
      throw new FormulaError('Dados aninhados (ex.: (1d4)d6) não são suportados');
    }
    let count = node.count ? Math.floor(toNum(evalNode(node.count, ctx))) : 1;
    if (count < 0) count = 0;
    if (count > MAX_DICE_PER_TERM) { ctx.warnings.add(`Quantidade de dados limitada a ${MAX_DICE_PER_TERM}`); count = MAX_DICE_PER_TERM; }
    let sides = Math.floor(toNum(evalNode(node.sides, ctx)));
    if (sides < 1) throw new FormulaError(`Dado com ${sides} faces é inválido`);
    if (sides > MAX_SIDES) throw new FormulaError(`Dado com mais de ${MAX_SIDES} faces não é suportado`);
    const modNums = node.mods.map(m => (m.n && typeof m.n === 'object') ? toNum(evalNode(m.n, ctx)) : m.n);
    return { node, count, sides, modNums, dice: [], subtotal: 0 };
  });

  // Fase 2: lote inicial
  const initial = infos.filter(f => f.count > 0);
  const firstRes = await callRoller(roller, initial.map(f => ({ sides: f.sides, count: f.count })));
  initial.forEach((f, i) => {
    f.dice = firstRes[i].map(v => ({ value: v, kept: true, exploded: false }));
  });

  // Fase 3: rerrolagens (uma vez por dado)
  const rerollReq = [];
  for (const f of infos) {
    const rr = f.node.mods.map((m, i) => ({ m, n: f.modNums[i] })).filter(x => x.m.type === 'reroll');
    if (!rr.length) continue;
    const idx = f.dice.map((d, i) => (rr.some(x => cmpMatch(x.m.cmp, d.value, x.n)) ? i : -1)).filter(i => i >= 0);
    if (idx.length) rerollReq.push({ f, idx });
  }
  if (rerollReq.length) {
    const res = await callRoller(roller, rerollReq.map(r => ({ sides: r.f.sides, count: r.idx.length })));
    rerollReq.forEach((r, k) => {
      r.idx.forEach((di, j) => {
        const d = r.f.dice[di];
        d.rerolledFrom = d.value;
        d.value = res[k][j];
      });
    });
  }

  // Fase 4: explosões (rodadas em lote)
  const exploding = infos.filter(f => f.node.mods.some(m => m.type === 'explode'));
  const extraCount = new Map();
  for (let round = 0; round < MAX_EXPLOSIONS && exploding.length; round++) {
    const req = [];
    for (const f of exploding) {
      const mi = f.node.mods.findIndex(m => m.type === 'explode');
      const m = f.node.mods[mi];
      const pending = f.dice.filter(d => !d.exploded && (m.cmp ? cmpMatch(m.cmp, d.value, f.modNums[mi]) : d.value === f.sides));
      if (f.sides <= 1 && !m.cmp) continue;
      const used = extraCount.get(f) || 0;
      const allowed = Math.min(pending.length, MAX_EXPLOSIONS - used);
      if (allowed <= 0) continue;
      pending.slice(0, allowed).forEach(d => { d.exploded = true; });
      extraCount.set(f, used + allowed);
      req.push({ f, count: allowed });
    }
    if (!req.length) break;
    const res = await callRoller(roller, req.map(r => ({ sides: r.f.sides, count: r.count })));
    req.forEach((r, k) => {
      for (const v of res[k]) r.f.dice.push({ value: v, kept: true, exploded: false, fromExplosion: true });
    });
  }

  // Fase 5: min/max, manter/descartar, sucessos
  for (const f of infos) {
    f.node.mods.forEach((m, i) => {
      if (m.type === 'min') f.dice.forEach(d => { if (d.value < m.n) { d.natural = d.natural ?? d.value; d.value = m.n; } });
      if (m.type === 'max') f.dice.forEach(d => { if (d.value > m.n) { d.natural = d.natural ?? d.value; d.value = m.n; } });
    });
    for (const m of f.node.mods) {
      if (!['kh', 'kl', 'dh', 'dl'].includes(m.type)) continue;
      const kept = f.dice.map((d, i) => ({ d, i })).filter(x => x.d.kept);
      const asc = [...kept].sort((a, b) => a.d.value - b.d.value || a.i - b.i);
      const desc = [...kept].sort((a, b) => b.d.value - a.d.value || a.i - b.i);
      let drop = [];
      if (m.type === 'kh') drop = desc.slice(m.n);
      else if (m.type === 'kl') drop = asc.slice(m.n);
      else if (m.type === 'dh') drop = desc.slice(0, m.n);
      else if (m.type === 'dl') drop = asc.slice(0, m.n);
      drop.forEach(x => { x.d.kept = false; });
    }
    const csMods = f.node.mods.map((m, i) => ({ m, n: f.modNums[i] })).filter(x => x.m.type === 'cs' || x.m.type === 'cf');
    for (const d of f.dice) {
      const nat = d.natural ?? d.value;
      d.crit = f.sides > 1 && nat === f.sides;
      d.fumble = f.sides > 1 && nat === 1;
    }
    if (csMods.length) {
      let total = 0;
      for (const d of f.dice) {
        if (!d.kept) continue;
        for (const x of csMods) {
          if (cmpMatch(x.m.cmp, d.value, x.n)) {
            if (x.m.type === 'cs') { d.success = true; total += 1; } else { d.failure = true; total -= 1; }
          }
        }
      }
      f.subtotal = total;
      f.successCount = true;
    } else {
      f.subtotal = f.dice.reduce((s, d) => s + (d.kept ? d.value : 0), 0);
    }
    ctx.diceResults.set(f.node, f);
  }

  // Fase 6: total
  const totalRaw = evalNode(ast, ctx);
  const total = toNum(totalRaw);

  const terms = infos.map(f => ({
    notation: `${f.count}d${f.sides}${modsToString(f.node.mods, f.modNums)}`,
    sides: f.sides,
    count: f.count,
    results: f.dice.map(d => {
      const r = { value: d.value, kept: d.kept, exploded: !!d.exploded, crit: !!d.crit, fumble: !!d.fumble };
      if (d.rerolledFrom !== undefined) r.rerolledFrom = d.rerolledFrom;
      if (d.fromExplosion) r.fromExplosion = true;
      if (d.success) r.success = true;
      if (d.failure) r.failure = true;
      return r;
    }),
    subtotal: f.subtotal,
    successes: f.successCount ? f.subtotal : undefined,
    label: f.node.label || null,
  }));

  // crítico/falha: primeiro termo d20 com exatamente um dado mantido
  let isCrit = false, isFumble = false;
  const main = terms.find(t => t.sides === 20);
  if (main) {
    const kept = main.results.filter(r => r.kept);
    if (kept.length === 1) {
      isCrit = kept[0].value === 20;
      isFumble = kept[0].value === 1;
    }
  }

  const termByNode = new Map(infos.map((f, i) => [f.node, terms[i]]));
  const breakdownExpr = renderNode(ast, ctx, termByNode, true);
  const expanded = renderNode(ast, ctx, termByNode, false);

  return {
    formula: String(formula),
    expanded,
    total,
    terms,
    breakdown: `${breakdownExpr} = ${fmtNum(total)}`,
    isCrit,
    isFumble,
    warnings: [...ctx.warnings],
  };
}

function renderDiceResults(term) {
  const parts = term.results.map(r => {
    let s = String(r.value);
    if (r.rerolledFrom !== undefined) s = `${r.rerolledFrom}→${s}`;
    if (r.exploded) s += '!';
    if (r.success) s += '✓';
    if (!r.kept) s = '~' + s;
    return s;
  });
  return `(${parts.join(', ')})`;
}

function renderNode(node, ctx, termByNode, withResults) {
  let s;
  switch (node.type) {
    case 'num': s = fmtNum(node.value); break;
    case 'str': s = `"${node.value}"`; break;
    case 'ref': {
      const v = resolveRef(node.path, ctx.data, ctx.vars);
      s = (v === undefined || v === null || typeof v === 'object') ? '0' : (typeof v === 'number' ? fmtNum(v) : `"${v}"`);
      break;
    }
    case 'group': s = `(${renderNode(node.expr, ctx, termByNode, withResults)})`; break;
    case 'unary': s = `${node.op}${renderNode(node.arg, ctx, termByNode, withResults)}`; break;
    case 'bin': s = `${renderNode(node.left, ctx, termByNode, withResults)} ${node.op} ${renderNode(node.right, ctx, termByNode, withResults)}`; break;
    case 'call': s = `${node.name}(${node.args.map(a => renderNode(a, ctx, termByNode, withResults)).join(', ')})`; break;
    case 'dice': {
      const t = termByNode.get(node);
      s = t ? t.notation : 'd?';
      if (withResults && t) s += ' ' + renderDiceResults(t);
      break;
    }
    default: s = '?';
  }
  if (node.label) s += `[${node.label}]`;
  return s;
}

/** Média simples da fórmula (dados = média) — útil para exibir "8d8 (36)". */
export function averageOf(expr, data = {}, vars = {}) {
  try { return evaluate(expr, data, vars, { dice: 'average' }); } catch { return null; }
}
