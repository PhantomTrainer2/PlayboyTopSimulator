// V9 (3.3, pacote 4): quadrúpedes sem navegador. Pinta num ctx falso todos os bichos × animações × quadros × 8 direções (inteiro e
// sem cada membro) e confere: nada estoura, nenhum NaN, nada fora do quadro, a pata chega onde foi pedida e, no apoio, anda em
// velocidade constante. Uso: node tools/qa/tests/y9_f3c_quadrupedes_node.mjs
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
const root = new URL('../../../', import.meta.url);
register('data:text/javascript,' + encodeURIComponent(`
  export function resolve(spec, ctx, next) {
    if (spec === 'three') return { url: ${JSON.stringify(new URL('node_modules/three/build/three.module.js', root).href)}, shortCircuit: true };
    return next(spec, ctx);
  }`), pathToFileURL('./'));

const at = p => new URL('public/js/characters/creatures/' + p, root).href;
const { Pen, TAU } = await import(at('core.js'));
const { CREATURE_ANIMS, CREATURE_DATA, creatureRecipe } = await import(at('spec.js'));
const { quadruped } = await import(at('quadruped.js'));
const { MONSTERS } = await import(new URL('public/js/dnd/monsters.js', root).href);
const data = CREATURE_DATA.quadruped, sp = data.spec;

let bad = [], box, tx;
const see = (x, y) => {
  const X = tx[0] * x + tx[4], Y = tx[3] * y + tx[5];
  if (!Number.isFinite(X) || !Number.isFinite(Y)) { bad.push('NaN'); return; }
  box[0] = Math.min(box[0], X); box[1] = Math.min(box[1], Y); box[2] = Math.max(box[2], X); box[3] = Math.max(box[3], Y);
};
const ctx = {
  setTransform: (a, b, c, d, e, f) => { tx = [a, b, c, d, e, f]; }, save() { }, restore() { }, beginPath() { }, closePath() { }, clip() { }, fill() { }, stroke() { }, fillRect() { },
  moveTo: see, lineTo: see, quadraticCurveTo: (a, b, x, y) => see(x, y),
  ellipse: (x, y, rx, ry) => { see(x - rx, y - ry); see(x + rx, y + ry); }, arc: (x, y, r) => { see(x - r, y - r); see(x + r, y + r); },
  createLinearGradient: () => ({ addColorStop() { } }),
};
const H = 448, W = Math.round(H * sp.w / sp.u);
const LOST = ['armL', 'armR', 'legL', 'legR', 'head', 'handL', 'handR'];
const only = (process.env.ONLY || '').split(',').filter(Boolean);
const out = {};
let pass = true;
for (const id of Object.keys(data.ids)) {
  if (only.length && !only.includes(id)) continue;
  const m = MONSTERS.find(x => x.id === id), r = creatureRecipe(m), q = out[id] = { quadros: 0, fora: [], erros: [], falhaPata: 0, pior: null, topo: [9, -9], margem: [99, 99, 99, 99], pioresLados: {} };
  const paint = (anim, frame, theta, limbs = {}, plain = false, probe = null) => {
    const def = CREATURE_ANIMS[anim], n = def.frames, t = def.loop ? frame / n : n <= 1 ? 1 : frame / (n - 1);
    bad = []; box = [1e9, 1e9, -1e9, -1e9]; tx = [1, 0, 0, 1, 0, 0];
    const pen = new Pen(ctx, { theta, W, H, spec: sp });
    quadruped.paint(pen, r, { t, ph: t * TAU, frame, anim, det: 1, asym: plain ? {} : data.ids[id].asym || {}, limbs, data, probe });
    pen.flush();
    q.quadros++;
  };
  const tag = (a, f, d, extra = '') => `${a} f${f} d${d}${extra}`;
  try {
    for (const [anim, def] of Object.entries(CREATURE_ANIMS)) for (let f = 0; f < def.frames; f++) for (let d = 0; d < 8; d++) {
      const probe = [];
      paint(anim, f, d * Math.PI / 4, {}, false, probe);
      if (bad.length && q.erros.length < 5) q.erros.push(tag(anim, f, d, ' NaN'));
      const m4 = [box[0], box[1], W - box[2], H - box[3]];
      q.margem = q.margem.map((v, i) => Math.min(v, +m4[i].toFixed(1)));
      ['esq', 'topo', 'dir', 'base'].forEach((k, i) => { const w = q.pioresLados[k]?.[anim]; if (m4[i] < 3 && (!w || m4[i] < w[0])) (q.pioresLados[k] ||= {})[anim] = [+m4[i].toFixed(1), 'f' + f + ' d' + d]; });
      if (Math.min(...m4) < 1 && q.fora.length < 8) q.fora.push(tag(anim, f, d, ' ' + m4.map(v => v.toFixed(0)).join('/')));
      if (anim === 'cr_idle' && f === 0) { const top = (H - sp.g * H / sp.u - box[1]) / (H / sp.u); q.topo = [Math.min(q.topo[0], +top.toFixed(3)), Math.max(q.topo[1], +top.toFixed(3))]; }
      if (d === 0 && anim !== 'cr_dead' && anim !== 'cr_death') for (const p of probe) if (p.miss > 0.012) { q.falhaPata++; if (!q.pior || p.miss > q.pior.miss) q.pior = { em: tag(anim, f, p.i), miss: +p.miss.toFixed(3) }; }
    }
    for (const l of LOST) for (let d = 0; d < 8; d++) for (const anim of ['cr_idle', 'cr_walk', 'cr_dead']) { paint(anim, 0, d * Math.PI / 4, { [l]: true }); if (bad.length) q.erros.push('sem ' + l + ' NaN'); }
    // apoio: a pata no chão recua sempre no mesmo passo
    for (const anim of ['cr_walk', 'cr_run']) {
      const n = CREATURE_ANIMS[anim].frames, seq = [];
      for (let f = 0; f < n; f++) { const probe = []; paint(anim, f, 0, {}, false, probe); seq.push(Object.fromEntries(probe.map(p => [p.i, p.paw]))); }
      const vel = [];
      for (const k of Object.keys(seq[0])) {
        const ground = Math.min(...seq.map(s => s[k][1]));
        for (let f = 0; f < n; f++) { const a = seq[f][k], b = seq[(f + 1) % n][k]; if (a[1] - ground < 0.004 && b[1] - ground < 0.004) vel.push((a[2] - b[2]) * n); }
      }
      const mean = vel.reduce((a, b) => a + b, 0) / vel.length;
      // passo do chão por ciclo × o que o dollMedia assume (ritmo 1): nat/metros-por-unidade × duração do ciclo
      const def = CREATURE_ANIMS[anim], assumed = def.speed / 1.76 * (def.frames / def.fps);
      q[anim] = { porCiclo: +mean.toFixed(3), assumido: +assumed.toFixed(3), desvio: +(Math.max(...vel.map(v => Math.abs(v - mean))) / mean).toFixed(3) };
    }
  } catch (e) { q.erros.push(String(e.stack || e).slice(0, 600)); }
  if (q.erros.length || q.fora.length || q.falhaPata || q.topo[0] < 1.05 || q.topo[1] > 1.25) pass = false;
}
if (process.env.FULL !== '1') for (const q of Object.values(out)) delete q.fora;
console.log(JSON.stringify({ pass, criaturas: out }, null, process.env.FULL === '1' ? 1 : 0).replaceAll('},"', '},\n"'));
process.exit(pass ? 0 : 1);
