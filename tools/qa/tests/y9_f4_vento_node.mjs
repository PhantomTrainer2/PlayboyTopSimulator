// V9 (4.1): vento único, sem navegador. Traduz para JS o GLSL QUE ESTÁ NO ARQUIVO (engine/wind.js: WIND_GLSL + WAVE_GLSL +
// SWAY_GLSL) e mede: oscilação p5–p95 da ponta (em alturas) de grama e flor, correlação no tempo no mesmo ponto
// (grama × flor, grama × copa), comprimento da haste (arco) e altura mínima da lâmina na tempestade. Confere também que os
// shaders da flora usam as funções novas. No código do último commit reprova (não existe SWAY_GLSL).
// Uso: node tools/qa/tests/y9_f4_vento_node.mjs
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
const root = new URL('../../../', import.meta.url);
register('data:text/javascript,' + encodeURIComponent(`
  export function resolve(spec, ctx, next) {
    if (spec === 'three') return { url: ${JSON.stringify(new URL('node_modules/three/build/three.module.js', root).href)}, shortCircuit: true };
    return next(spec, ctx);
  }`), pathToFileURL('./'));
const W = await import(new URL('public/js/engine/wind.js', root).href);
const out = { pass: false };
const done = () => { console.log(JSON.stringify(out, null, 1)); process.exit(out.pass ? 0 : 1); };
if (!W.SWAY_GLSL || !W.SWAY) { out.erro = 'wind.js não exporta SWAY/SWAY_GLSL'; done(); }

// ---------------------------------------------------------------- tradutor do subconjunto de GLSL usado pelo vento
function transpile(src) {
  src = src.replace(/\/\/[^\n]*/g, '').replace(/^\s*#[^\n]*$/gm, '').replace(/\buniform\s[^;]*;/g, '');
  const tk = src.match(/(\d+\.\d*|\.\d+|\d+)(e[-+]?\d+)?|[A-Za-z_]\w*|\+\+|--|\+=|-=|\*=|\/=|==|!=|<=|>=|&&|\|\||[-+*/<>=!?:()[\]{},;.]/g);
  let i = 0;
  const peek = () => tk[i], next = () => tk[i++];
  const need = t => { if (tk[i] !== t) throw new Error(`esperava ${t}, veio ${tk[i]} (${tk.slice(i - 6, i + 3).join(' ')})`); return tk[i++]; };
  const TYPES = /^(void|float|int|bool|vec2|vec3|vec4)$/;
  const OPS = { '||': 1, '&&': 2, '==': 3, '!=': 3, '<': 4, '>': 4, '<=': 4, '>=': 4, '+': 5, '-': 5, '*': 6, '/': 6 };
  const FN = { '+': 'add', '-': 'sub', '*': 'mul', '/': 'div' };
  const primary = () => {
    const t = next();
    if (t === '(') { const e = expr(); need(')'); return `(${e})`; }
    if (/^[\d.]/.test(t)) return String(Number(t));
    if (peek() === '(') { next(); const a = []; while (peek() !== ')') { a.push(expr()); if (peek() === ',') next(); } next(); return `${/^vtt/.test(t) ? t : '_.' + t}(${a.join(', ')})`; }
    return /^uWind/.test(t) ? `U.${t}` : t;
  };
  const postfix = () => {
    let e = primary();
    for (;;) {
      if (peek() === '.') { next(); e = `_.sw(${e}, '${next()}')`; } else if (peek() === '[') { next(); const k = expr(); need(']'); e = `${e}[${k}]`; }
      else if (peek() === '++') { next(); e += '++'; } else return e;
    }
  };
  const unary = () => (peek() === '-' ? (next(), `_.neg(${unary()})`) : peek() === '!' ? (next(), `!${unary()}`) : postfix());
  const binary = min => {
    let a = unary();
    while (OPS[peek()] >= min) { const op = next(), b = binary(OPS[op] + 1); a = FN[op] ? `_.${FN[op]}(${a}, ${b})` : `(${a} ${op} ${b})`; }
    return a;
  };
  const expr = () => { const c = binary(1); if (peek() !== '?') return c; next(); const a = expr(); need(':'); return `(${c} ? ${a} : ${expr()})`; };
  const simple = () => {
    if (TYPES.test(peek())) {
      next(); const d = [];
      for (;;) { const n = next(); need('='); d.push(`${n} = ${expr()}`); if (peek() !== ',') break; next(); }
      return `let ${d.join(', ')}`;
    }
    const l = expr();
    if (peek() === '=') { next(); return `${l} = ${expr()}`; }
    if (FN[peek()?.[0]] && peek()[1] === '=') { const op = next()[0]; return `${l} = _.${FN[op]}(${l}, ${expr()})`; }
    return l;
  };
  const stmt = () => {
    const t = peek();
    if (t === '{') { next(); let s = ''; while (peek() !== '}') s += stmt(); next(); return `{${s}}`; }
    if (t === 'if') { next(); need('('); const c = expr(); need(')'); let s = `if (${c}) ${stmt()}`; if (peek() === 'else') { next(); s += ` else ${stmt()}`; } return s; }
    if (t === 'for') { next(); need('('); const a = simple(); need(';'); const b = expr(); need(';'); const c = simple(); need(')'); return `for (${a}; ${b}; ${c}) ${stmt()}`; }
    if (t === 'return') { next(); const e = expr(); need(';'); return `return ${e};`; }
    if (t === 'break' || t === 'continue') { next(); need(';'); return `${t};`; }
    const s = simple(); need(';'); return s + ';';
  };
  let js = '';
  const names = [];
  while (i < tk.length) {
    if (!TYPES.test(peek())) throw new Error('topo inesperado: ' + peek());
    next(); const name = next(); need('(');
    const args = []; while (peek() !== ')') { next(); args.push(next()); if (peek() === ',') next(); }
    next(); names.push(name);
    js += `function ${name}(${args.join(', ')}) ${stmt()}\n`;
  }
  return new Function('_', 'U', js + `return { ${names.join(', ')} };`);
}
const isV = v => Array.isArray(v);
const map = (f, ...a) => { const v = a.find(isV); return v ? v.map((_, k) => f(...a.map(x => (isV(x) ? x[k] : x)))) : f(...a); };
const dot = (a, b) => a.reduce((s, x, k) => s + x * b[k], 0);
const G = {
  add: (a, b) => map((x, y) => x + y, a, b), sub: (a, b) => map((x, y) => x - y, a, b), mul: (a, b) => map((x, y) => x * y, a, b), div: (a, b) => map((x, y) => x / y, a, b),
  neg: a => map(x => -x, a), sin: a => map(Math.sin, a), cos: a => map(Math.cos, a), exp: a => map(Math.exp, a), abs: a => map(Math.abs, a), floor: a => map(Math.floor, a),
  fract: a => map(x => x - Math.floor(x), a), max: (a, b) => map(Math.max, a, b), min: (a, b) => map(Math.min, a, b), mix: (a, b, t) => map((x, y, k) => x + (y - x) * k, a, b, t),
  clamp: (a, l, h) => map((x, p, q) => Math.min(q, Math.max(p, x)), a, l, h), smoothstep: (a, b, v) => map((e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); }, a, b, v),
  dot, length: a => Math.sqrt(dot(a, a)), distance: (a, b) => Math.sqrt(dot(G.sub(a, b), G.sub(a, b))), normalize: a => { const l = G.length(a); return a.map(x => x / l); },
  vec2: (...a) => { const f = a.flat(); return f.length === 1 ? [f[0], f[0]] : f.slice(0, 2); }, vec3: (...a) => { const f = a.flat(); return f.length === 1 ? [f[0], f[0], f[0]] : f.slice(0, 3); },
  sw: (v, s) => (s.length === 1 ? v['xyzw'.indexOf(s)] : [...s].map(c => v['xyzw'.indexOf(c)])),
};
const U = { uWindGlobal: [0.6, 0.2], uWindGust: 0.5, uWindTime: 0, uWindZones: [], uWindZoneDirs: [], uWindZoneCount: 0, uWindTurb: 0 };
let F;
try { F = transpile(W.WIND_GLSL + W.WAVE_GLSL + W.SWAY_GLSL)(G, U); } catch (e) { out.erro = 'tradução do GLSL: ' + e.message; done(); }

// ---------------------------------------------------------------- medidas
const rnd = (() => { let a = 1234567; return () => { a = (a * 48271) % 2147483647; return a / 2147483647; }; })();
const POINTS = Array.from({ length: 24 }, () => ({ p: [(rnd() - 0.5) * 60, (rnd() - 0.5) * 60], ph: [rnd(), rnd(), rnd()], ang: rnd() * Math.PI * 2, rz: rnd() }));
const N = 1500, DT = 0.217;
const q = (a, f) => { const s = [...a].sort((x, y) => x - y); return s[Math.round((s.length - 1) * f)]; };
const corr = (a, b) => { const ma = a.reduce((s, x) => s + x, 0) / a.length, mb = b.reduce((s, x) => s + x, 0) / b.length; let s = 0, sa = 0, sb = 0; for (let k = 0; k < a.length; k++) { s += (a[k] - ma) * (b[k] - mb); sa += (a[k] - ma) ** 2; sb += (b[k] - mb) ** 2; } return s / Math.sqrt(sa * sb); };
const avg = a => a.reduce((s, x) => s + x, 0) / a.length;
/** Composição do shader da flora: vento + inclinação própria (aRand.z), limitada a 1,35 rad. */
const lean = (pt, ph, kind, own) => {
  const [fx, mx] = W.SWAY[kind], l = F.vttLean(pt.p, ph, fx, mx);
  l[0] += Math.sin(pt.ang) * (pt.rz - 0.5) * own; l[1] += -Math.cos(pt.ang) * (pt.rz - 0.5) * own;
  const L = Math.hypot(l[0], l[1]); if (L > 1.35) { l[0] *= 1.35 / L; l[1] *= 1.35 / L; }
  return l;
};
function measure(wind) {
  U.uWindGlobal = wind;
  const d = G.length(wind) > 0 ? G.normalize(wind) : [1, 0];
  const acc = { grass: [], flower: [], tall: [], under: [], crown: [], cf: [], cc: [], minH: 9 };
  for (const pt of POINTS) {
    const s = { grass: [], flower: [], tall: [], under: [], crown: [] };
    for (let k = 0; k < N; k++) {
      U.uWindTime = k * DT;
      const tip = (kind, ph, own) => { const a = F.vttArc(lean(pt, ph, kind, own), 1, 1); if (kind === 'grass') acc.minH = Math.min(acc.minH, 1 + a[1]); return a[0] * d[0] + a[2] * d[1]; };
      s.grass.push(tip('grass', pt.ph[0], 0.55)); s.tall.push(tip('tall', pt.ph[0], 0.55));
      s.flower.push(tip('flower', pt.ph[1], 0.2)); s.under.push(tip('under', pt.ph[1], 0.2));
      s.crown.push(F.vttCrown(pt.p, pt.ph[2], 8, 1));
    }
    for (const k of Object.keys(s)) acc[k].push(q(s[k], 0.95) - q(s[k], 0.05));
    if (G.length(wind) > 0) { acc.cf.push(corr(s.grass, s.flower)); acc.cc.push(corr(s.grass, s.crown)); }
  }
  const r3 = x => +x.toFixed(3);
  return { grama: r3(avg(acc.grass)), alta: r3(avg(acc.tall)), flor: r3(avg(acc.flower)), baixa: r3(avg(acc.under)), copa8m_m: r3(avg(acc.crown)),
    corrGramaFlor: acc.cf.length ? r3(avg(acc.cf)) : null, corrGramaCopa: acc.cc.length ? r3(avg(acc.cc)) : null, alturaMinLamina: r3(acc.minH) };
}
out.calmo = measure([0.2, 0.07]);
out.padrao = measure([0.6, 0.2]);
out.forte = measure([1.8, 0.6]);

// comprimento da haste: poligonal de 200 trechos sobre o arco, para inclinações de 0 a 1,35 rad
let worst = 0;
for (let a = 0.01; a <= 1.35; a += 0.01) {
  let len = 0, prev = [0, 0, 0];
  for (let k = 1; k <= 200; k++) { const s = k / 200, v = F.vttArc([a * 0.8, a * 0.6], 1.7, s), p = [v[0], 1.7 * s + v[1], v[2]]; len += Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]); prev = p; }
  worst = Math.max(worst, Math.abs(len / 1.7 - 1));
}
out.erroComprimento = +worst.toFixed(5);
U.uWindGlobal = [0, 0]; U.uWindTime = 3.3;
out.vento0 = { inclinacao: F.vttLean([3, 4], 0.3, W.SWAY.grass[0], W.SWAY.grass[1]), copa: F.vttCrown([3, 4], 0.3, 8, 1) };

// ---------------------------------------------------------------- os shaders usam as funções novas
const read = f => readFileSync(new URL('public/js/' + f, root), 'utf8').split('\r\n').join('\n');
const nat = read('engine/nature.js'), jp = read('build/assetsJpFlora.js'), wind = read('engine/wind.js');
const block = (s, a, b) => s.slice(s.indexOf(a), s.indexOf(b, s.indexOf(a) + a.length));
const uses = {
  flora: /vttLean\(gBase\.xz, aRand\.x/.test(block(nat, 'const FLORA_MAIN', 'const FLORA_COLOR')) && /vttArc\(/.test(block(nat, 'const FLORA_MAIN', 'const FLORA_COLOR')),
  grama: /vttLean\(/.test(block(nat, 'const GRASS_MAIN', 'const GRASS_COLOR')) && /vttArc\(/.test(block(nat, 'const GRASS_MAIN', 'const GRASS_COLOR')),
  copa: /vttCrown\(/.test(block(nat, 'vec3 vttTreeSway', 'const TREE_VERT')),
  fruta: /vttCrown\(/.test(block(nat, '_ensureFruit() {', '_updateFruit() {')),
  bambu: /vttCrown\(/.test(block(jp, 'const BAMBOO_SWAY', 'const FLOWER_SWAY')),
  florJp: /vttLean\(/.test(block(jp, 'const FLOWER_SWAY', 'function swayMaterial')),
  plantasSoltas: /vttLean\(/.test(wind.slice(wind.indexOf('export function windSwayMaterial'))),
};
out.usa = uses;
out.pass = out.padrao.grama >= 0.30 && out.padrao.grama <= 0.40 && out.padrao.flor >= 0.09 && out.padrao.flor <= 0.15
  && [out.calmo, out.padrao, out.forte].every(m => m.corrGramaFlor >= 0.9 && m.corrGramaCopa >= 0.85)
  && out.erroComprimento <= 0.01 && out.forte.alturaMinLamina > 0.3 && G.length(out.vento0.inclinacao) === 0 && out.vento0.copa === 0
  && Object.values(uses).every(Boolean);
done();
