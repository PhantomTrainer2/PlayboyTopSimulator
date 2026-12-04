// V8 P-BODY (A2b): curvatura da silhueta do glúteo (Node puro, sem navegador). Monta o tronco como o pintor (rig + body.js), grava o
// caminho aberto do tronco (torsoOpenPath, o mesmo usado na pele) amostrando as Béziers e mede o MAIOR ângulo de virada entre cordas
// de ~0,008 unidades na faixa do quadril (nível "belly" até o fundo da pelve), nas direções de 3/4 e perfil (as costas ficam à direita
// ou à esquerda da tela conforme a direção). Pass: máx < LIMIT graus em todas as direções, sexos e corpos. Env: BODYDIR=<cópia de public/js com body.js
// antigo> compara um "antes" (ex. o snapshot), LIMIT.
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../../..');
const alt = process.env.BODYDIR;
const imp = p => import(pathToFileURL(path.join(alt || path.join(ROOT, 'public/js'), p)).href);
const R = await imp('characters/rig.js'); const B = await imp('characters/paint/body.js');
const C = await import(pathToFileURL(path.join(ROOT, 'public/js/characters/catalog.js')).href);
const A = await import(pathToFileURL(path.join(ROOT, 'public/js/characters/anims.js')).href);
const LIMIT = +(process.env.LIMIT || 26);
const DIRT = [0, 45, 90, 135, 180, 225, 270, 315].map(d => d * Math.PI / 180);
function mkRec(sex, body, bt) {
  const r = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)); r.base = sex; Object.assign(r.body, C.BASE_PRESETS[sex].body, body || {}); r.body.height = sex === 'fem' ? 1.64 : 1.76;
  if (bt) C.applyBodyType(r, bt);
  return C.normalize(r);
}
function sample(buildFn) {
  const pts = []; let cx = 0, cy = 0, sx = 0, sy = 0;
  const rec = {
    beginPath() { }, closePath() { }, moveTo(x, y) { cx = x; cy = y; sx = x; sy = y; pts.push([x, y]); }, lineTo(x, y) { pts.push([x, y]); cx = x; cy = y; },
    bezierCurveTo(a, b, c, d, x, y) { for (let i = 1; i <= 12; i++) { const t = i / 12, u = 1 - t; pts.push([u * u * u * cx + 3 * u * u * t * a + 3 * u * t * t * c + t * t * t * x, u * u * u * cy + 3 * u * u * t * b + 3 * u * t * t * d + t * t * t * y]); } cx = x; cy = y; },
    quadraticCurveTo(a, b, x, y) { for (let i = 1; i <= 12; i++) { const t = i / 12, u = 1 - t; pts.push([u * u * cx + 2 * u * t * a + t * t * x, u * u * cy + 2 * u * t * b + t * t * y]); } cx = x; cy = y; },
  };
  buildFn(rec); void sx; void sy;
  return pts;
}
// reamostra a polilinha em passos de arco iguais e mede a virada entre cordas
function maxTurn(pts, y0, y1, step = 0.008) {
  const out = []; let acc = 0, last = pts[0]; out.push(last);
  for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - last[0], pts[i][1] - last[1]); acc += d; if (acc >= step) { out.push(pts[i]); last = pts[i]; acc = 0; } }
  let m = 0, at = null;
  for (let i = 1; i < out.length - 1; i++) {
    const a = out[i - 1], b = out[i], c = out[i + 1];
    if (b[1] < y0 || b[1] > y1) continue;
    const t1 = Math.atan2(b[1] - a[1], b[0] - a[0]), t2 = Math.atan2(c[1] - b[1], c[0] - b[0]);
    let d = Math.abs(t2 - t1); if (d > Math.PI) d = 2 * Math.PI - d;
    if (d > m) { m = d; at = b; }
  }
  return { deg: m * 180 / Math.PI, at };
}
const cases = [];
for (const sex of ['masc', 'fem']) for (const [bn, bo, bt] of [['padrao', {}, null], ['curv', {}, 'curvilineo'], ['atl', {}, 'atletico'], ['gordo', { weight: 0.9, butt: 0.8 }, null]]) cases.push({ sex, bn, rec: mkRec(sex, bo, bt) });
const rows = []; let worst = 0;
for (const cs of cases) {
  const D = R.measure(cs.rec);
  const fd = A.frameData('idle', 0, { D });
  const J = R.solve(D, fd.pose);
  for (let di = 0; di < 8; di++) {
    const th = DIRT[di];
    const S = { J, D, pr: R.makeProjector(th), theta: th, breath: 0, toon: D.toon };
    const n = J.levels.length;
    const o = B.torsoOutline(S, 0, n - 1, 0);
    const pts = sample(B.torsoOpenPath ? B.torsoOpenPath(o) : B.torsoPathFrom(o, 'crotch'));
    const yb = o.L[n - 3].y; // do nível 'belly' para baixo (y da tela cresce para baixo)
    const bot = Math.max(...pts.map(p => p[1]));
    const m = maxTurn(pts, yb, bot + 1);
    // só 3/4 e perfil (as costas à vista de lado): dirs 1,2,3,5,6,7
    if ([1, 2, 3, 5, 6, 7].includes(di)) worst = Math.max(worst, m.deg);
    rows.push({ sex: cs.sex, body: cs.bn, dir: di, deg: +m.deg.toFixed(1), lvl: m.at ? o.L.map((p, i) => [Math.abs(p.y - m.at[1]), i]).sort((a, b) => a[0] - b[0])[0][1] : -1, side: m.at ? (Math.abs(m.at[0] - o.R[n - 2].x) < Math.abs(m.at[0] - o.L[n - 2].x) ? 'R' : 'L') : '', ...(process.env.DBG && cs.sex === 'fem' && cs.bn === 'curv' && di === 1 ? { at: m.at, R: o.R.map(p => [+p.x.toFixed(3), +p.y.toFixed(3)]), L: o.L.map(p => [+p.x.toFixed(3), +p.y.toFixed(3)]) } : {}) });
  }
}
const pass = worst < LIMIT;
console.log(JSON.stringify({ pass, worst: +worst.toFixed(1), limit: LIMIT, rows: rows.filter(r => process.env.DBG ? (r.at || r.deg > 24) : [1, 2, 3].includes(r.dir)) }));
process.exit(pass ? 0 : 1);
