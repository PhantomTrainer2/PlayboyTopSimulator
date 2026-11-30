// W5 A1b — mão de apoio no cabo (rig.js `armL.gripTo: 'R'`). Dentro do jogo (renderer real):
//  (1) para cada clipe de duas mãos e cada quadro, distância palma esquerda ↔ ponto do cabo (palma direita + eixo da lâmina × gripOffset)
//      ≤ 3 cm (0,03 · 1,76 m ≈ 0,017 u) quando alcançável — em 6 corpos (receita padrão + 5 sementes); quadros fora de alcance são CONTADOS e informados;
//  (2) sanidade: sem NaN, cotovelo 0..π, flexão do punho esquerdo ≤ 100°, cotovelo não atravessa o eixo do tronco; clipes de duas mãos têm gripTo em todos os quadros;
//  (3) folhas de quadros (guarda + contato + acompanhamento) de 3 armas em <outDir>/grip-<clipe>.png (perfil d2, frente d0 e 3/4 d1).
//   node run.mjs http://localhost:3887 tests/w5_a1b_grip.mjs out/w5_a1b_grip > out/w5_a1b_grip.json
import { writeFileSync, mkdirSync } from 'node:fs';
import { mainEval } from '../lib.mjs';

// gk_uppercut fica de fora: no preparo a lâmina vai ao quadril direito e a mão esquerda não alcança (folga > 30 cm)
const CLIPS = [
  ['atk_heavy', 'greatsword'], ['atk_heavy_sweep', 'greataxe'], ['atk_spear', 'spear'], ['atk_blunt_smash', 'hammer'], ['attack_overhead', 'sword'],
  ['gk_overhead_big', 'greatsword'], ['gk_impale', 'spear'], ['gk_stab_down', 'sword'], ['gk_lift', 'spear'],
];
const SHEETS = [['atk_heavy', 'greatsword'], ['atk_spear', 'spear'], ['atk_blunt_smash', 'hammer'], ['atk_heavy_sweep', 'greataxe']];

async function pageDist(args) {
  const R = await import('/js/characters/rig.js');
  const A = await import('/js/characters/anims.js');
  const C = await import('/js/characters/catalog.js');
  const recs = [C.DEFAULT_RECIPE, ...[1, 7, 42, 99, 12345].map(s => C.randomRecipe(s))];
  const { sub3, add3, sc3, len3, lerp3, app } = R;
  const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const out = {};
  for (const name of args.clips) {
    const def = A.ANIMS[name];
    const o = { frames: def.frames, bodies: recs.length, checked: 0, reach: 0, far: 0, maxNear: 0, maxFarGap: 0, noGrip: 0, bad: [], warn: [], worstNear: '' };
    for (let ri = 0; ri < recs.length; ri++) {
      const D = R.measure(C.normalize(recs[ri]));
      for (let f = 0; f < def.frames; f++) {
        const pose = A.frameData(name, f, { armed: null, D }).pose;
        pose.twoHand = true; // o painter liga isto para armas de duas mãos com a mão esquerda livre (casos positivos abaixo)
        if (!pose.armL || pose.armL.gripTo !== 'R') { o.noGrip++; continue; }
        const J = R.solve(D, pose), L = J.armL, Rr = J.armR;
        o.checked++;
        let b = Rr.blade ? Rr.blade : app(Rr.Rw, [0, -0.35, 1]); b = sc3(b, 1 / len3(b));
        const off = pose.armL.gripOffset ?? R.GRIP_OFFSET;
        const X = add3(lerp3(Rr.W, Rr.T, 0.45), sc3(b, off));
        const palmL = lerp3(L.W, L.T, 0.45);
        const dist = len3(sub3(palmL, X));
        // alcance: punho-alvo = X − dedos·0,45·mão; ombro → punho-alvo ≤ (braço + antebraço)·0,9995
        const fdir = sc3(sub3(L.T, L.W), 1 / len3(sub3(L.T, L.W)));
        const Wt = sub3(X, sc3(fdir, D.hand * 0.45));
        const reachable = len3(sub3(Wt, L.S)) <= (D.upper + D.fore) * 0.9995;
        // sanidade
        const all = [L.E, L.W, L.T, palmL, ...L.Ra, ...L.Rf, ...L.Rw];
        if (all.flat().some(v => !Number.isFinite(v))) o.bad.push(`NaN ${ri}/${f}`);
        const u = sc3(sub3(L.E, L.S), 1 / len3(sub3(L.E, L.S))), fd = sc3(sub3(L.W, L.E), 1 / len3(sub3(L.W, L.E)));
        const elbow = Math.acos(Math.max(-1, Math.min(1, dot(u, fd))));
        const wrist = Math.acos(Math.max(-1, Math.min(1, dot(fd, fdir)))) * 180 / Math.PI;
        if (wrist > 100) o.bad.push(`punho ${wrist.toFixed(0)}° ${ri}/${f}`);
        if (!(elbow >= 0 && elbow <= Math.PI)) o.bad.push(`cotovelo ${ri}/${f}`);
        // AVISO (não reprova): penetração profunda no tronco (seção elíptica do nível mais próximo no espaço; raio² < 0,55 no cotovelo, < 0,4 no punho; encostar na barriga/peito é ok)
        for (const [nm, p, lim] of [['cotovelo', L.E, 0.55], ['punho', L.W, 0.4]]) {
          let best = null, bd = Infinity;
          for (let i = 1; i < J.levels.length; i++) { const dd = len3(sub3(J.levels[i].c, p)); if (dd < bd) { bd = dd; best = J.levels[i]; } }
          const q = R.appT(best.R, sub3(p, best.c));
          if ((q[0] / (best.hw + 0.01)) ** 2 + (q[2] / ((q[2] >= 0 ? best.zf : best.zb) + 0.01)) ** 2 < lim) o.warn.push(nm + ' no tronco ' + ri + '/q' + f);
        }
        if (reachable) { o.reach++; if (dist > o.maxNear) { o.maxNear = dist; o.worstNear = ri + '/q' + f; } if (dist > 0.03 / 1.76) o.bad.push(`dist ${(dist * 176).toFixed(1)} cm ${ri}/q${f}`); }
        else { o.far++; o.maxFarGap = Math.max(o.maxFarGap, dist); }
      }
    }
    o.maxNearCm = +(o.maxNear * 176).toFixed(2); o.maxFarGapCm = +(o.maxFarGap * 176).toFixed(1);
    o.nWarn = o.warn.length; o.warn = o.warn.slice(0, 8); o.bad = o.bad.slice(0, 12);
    out[name] = o;
  }
  return out;
}

// Casos NEGATIVOS: arma de uma mão / escudo / arco / desarmado / lanterna na esquerda nos clipes compartilhados → o painter NÃO liga pose.twoHand
// e solve() sai idêntico ao da pose sem as chaves gripTo (diferença 0); casos POSITIVOS (duas mãos, esquerda livre) ligam.
async function pageNeg(args) {
  const R = await import('/js/characters/rig.js');
  const A = await import('/js/characters/anims.js');
  const C = await import('/js/characters/catalog.js');
  const P = await import('/js/characters/painter.js');
  const K = await import('/js/characters/combatAnims.js');
  const flat = (o, p, out) => { if (typeof o === 'number') out.push([p, o]); else if (Array.isArray(o)) o.forEach((v, i) => flat(v, p + '[' + i + ']', out)); else if (o && typeof o === 'object') for (const k of Object.keys(o)) flat(o[k], p + '.' + k, out); return out; };
  const strip = pose => { const q = JSON.parse(JSON.stringify(pose)); delete q.twoHand; if (q.armL) { delete q.armL.gripTo; delete q.armL.gripOffset; } return q; };
  const mk = ws => { const r = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)); r.weapons = ws.map(([type, mount]) => ({ type, mount, color: '#aab2bd' })); return C.normalize(r); };
  const defs = n => ({ base: n, name: n });
  // [nome, receita, wdef (arsenal), flash, esperado]
  const cases = [
    ['adaga', mk([['dagger', 'hand']]), null, '', false], ['espada', mk([['sword', 'hand']]), null, '', false],
    ['espada curta+escudo', mk([['shortsword', 'hand'], ['shield_round', 'offhand']]), null, '', false],
    ['espada longa+escudo', mk([['sword', 'hand'], ['shield_heater', 'offhand']]), null, '', false],
    ['montante+escudo', mk([['greatsword', 'hand'], ['shield_round', 'offhand']]), null, '', false],
    ['arco', mk([['longbow', 'hand']]), null, '', false], ['desarmado', mk([]), null, '', false],
    ['montante+lanterna esquerda', mk([['greatsword', 'hand']]), null, 'hl', false],
    ['arsenal adaga', mk([]), defs('adaga'), '', false], ['arsenal espada', mk([]), { ...defs('espada'), name: 'Espada longa' }, '', false], ['arsenal katana', mk([]), defs('katana'), '', false],
    ['arsenal machado', mk([]), defs('machado'), '', false], ['arsenal arco', mk([]), { ...defs('arco'), kind: 'bow' }, '', false], ['arsenal fuzil', mk([]), { ...defs('fuzil'), kind: 'firearm' }, '', false],
    ['montante', mk([['greatsword', 'hand']]), null, '', true], ['machado grande', mk([['greataxe', 'hand']]), null, '', true], ['martelo de guerra', mk([['hammer', 'hand']]), null, '', true],
    ['lança', mk([['spear', 'hand']]), null, '', true], ['naginata', mk([['naginata', 'hand']]), null, '', true], ['cajado', mk([['staff', 'hand']]), null, '', true],
    ['arsenal montante', mk([]), defs('montante'), '', true], ['arsenal nodachi', mk([]), defs('nodachi'), '', true], ['arsenal lança', mk([]), defs('lanca'), '', true],
    ['arsenal martelo', mk([]), defs('martelo'), '', true], ['arsenal cajado', mk([]), { ...defs('cajado'), kind: 'magic' }, '', true], ['arsenal naginata', mk([]), defs('naginata'), '', true],
  ];
  const out = { cases: {}, bad: [] };
  for (const [nome, rec, wdef, flash, want] of cases) {
    const D = R.measure(C.normalize(rec));
    const got = P.gripTwoHand(rec, wdef, flash, !!wdef);
    if (got !== want) out.bad.push(nome + ': gripTwoHand ' + got + ' esperado ' + want);
    let n = 0, maxDiff = 0;
    for (const clip of args.clips) {
      const def = A.ANIMS[clip];
      for (let f = 0; f < def.frames; f++) {
        const pose = A.frameData(clip, f, { armed: 'blade', D }).pose;
        if (got) pose.twoHand = true;
        const J = R.solve(D, pose), J0 = R.solve(D, strip(pose));
        const a = flat(J, 'J', []), b = flat(J0, 'J', []);
        if (a.length !== b.length) { if (!got) out.bad.push(nome + ' ' + clip + ' q' + f + ': formas diferentes'); n++; continue; }
        if (!got) { for (let i = 0; i < a.length; i++) maxDiff = Math.max(maxDiff, Math.abs(a[i][1] - b[i][1])); if (J.armR.gripBack !== undefined) out.bad.push(nome + ' gripBack'); }
        n++;
      }
    }
    if (!got && maxDiff !== 0) out.bad.push(nome + ': diferença ' + maxDiff);
    out.cases[nome] = { duasMaos: got, quadros: n, maxDiff: got ? null : maxDiff };
  }
  return out;
}

async function pageSheet(args) {
  const { name, weapon, dirs } = args;
  const C = await import('/js/characters/catalog.js');
  const I = await import('/js/characters/index.js');
  const A = await import('/js/characters/anims.js');
  const def = A.ANIMS[name], n = def.frames;
  const rec = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE));
  rec.weapons = [{ type: weapon, mount: 'hand', color: '#aab2bd' }];
  const H = 220, W = Math.round(H * 0.8), cols = 9, per = Math.ceil(n / cols);
  const cv = document.createElement('canvas'); cv.width = cols * W; cv.height = dirs.length * per * (H + 14);
  const g = cv.getContext('2d'); g.fillStyle = '#7d8590'; g.fillRect(0, 0, cv.width, cv.height); g.font = '11px sans-serif';
  const cf = def.contact != null ? Math.round(def.contact * (n - 1)) : -1;
  let r = 0;
  for (const d of dirs) for (let p = 0; p < per; p++, r++) {
    const y0 = r * (H + 14);
    for (let k = 0; k < cols; k++) {
      const f = p * cols + k; if (f >= n) break;
      const c = I.renderFrame(rec, { dir: d, anim: name, frame: f, height: H });
      g.drawImage(c, k * W, y0 + 14);
      g.fillStyle = f === cf ? '#ff5a4a' : '#fff'; g.fillText((k === 0 ? 'd' + d + ' ' : '') + 'q' + f + (f === cf ? '*' : ''), k * W + 3, y0 + 11);
    }
  }
  return { png: cv.toDataURL('image/png').split(',')[1], n };
}

// quadros grandes: guarda (q0), preparo, contato e acompanhamento em perfil (d2) e 3/4 (d1) — para ver a mão de apoio no cabo
async function pageBig(args) {
  const { name, weapon, frames } = args;
  const C = await import('/js/characters/catalog.js');
  const I = await import('/js/characters/index.js');
  const rec = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE));
  rec.weapons = [{ type: weapon, mount: 'hand', color: '#aab2bd' }];
  const H = 520, W = 400, dirs = [2, 1];
  const cv = document.createElement('canvas'); cv.width = frames.length * W; cv.height = dirs.length * H;
  const g = cv.getContext('2d'); g.fillStyle = '#7d8590'; g.fillRect(0, 0, cv.width, cv.height); g.font = '14px sans-serif'; g.fillStyle = '#fff';
  dirs.forEach((d, r) => frames.forEach((f, k) => { const c = I.renderFrame(rec, { dir: d, anim: name, frame: f, height: H }); g.drawImage(c, k * W + (W - c.width) / 2, r * H); g.fillText('q' + f + ' d' + d, k * W + 6, r * H + 16); }));
  return { png: cv.toDataURL('image/png').split(',')[1] };
}

export default async ({ page, base, outDir }) => {
  mkdirSync(outDir, { recursive: true });
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const d = await mainEval(page, 'return (' + pageDist.toString() + ')(' + JSON.stringify({ clips: CLIPS.map(c => c[0]) }) + ')', 240000);
  if (!d.ok) return { pass: false, err: d.e };
  const neg = await mainEval(page, 'return (' + pageNeg.toString() + ')(' + JSON.stringify({ clips: CLIPS.map(c => c[0]) }) + ')', 240000);
  if (!neg.ok) return { pass: false, err: neg.e };
  let pass = !neg.r.bad.length;
  const dist = d.r;
  const summary = {};
  for (const [name, o] of Object.entries(dist)) {
    const ok = o.checked > 0 && o.noGrip === 0 && o.bad.length === 0;
    if (!ok) pass = false;
    summary[name] = { ok, quadros: o.checked, alcancaveis: o.reach, foraDeAlcance: o.far, maxDistAlcancavel_cm: o.maxNearCm, pior: o.worstNear, maxFolgaForaAlcance_cm: o.maxFarGapCm, semGripTo: o.noGrip, problemas: o.bad, avisosTronco: o.nWarn, exemplosAviso: o.warn };
  }
  const sheets = {};
  for (const [name, weapon] of SHEETS) {
    const r = await mainEval(page, 'return (' + pageSheet.toString() + ')(' + JSON.stringify({ name, weapon, dirs: [2, 0, 1] }) + ')', 240000);
    if (!r.ok) { sheets[name] = { err: r.e.split('\n')[0] }; pass = false; continue; }
    writeFileSync(outDir + '/grip-' + name + '.png', Buffer.from(r.r.png, 'base64'));
    sheets[name] = { n: r.r.n, weapon };
  }
  const BIG = [['atk_heavy', 'greatsword', [0, 4, 7, 9, 12]], ['atk_spear', 'spear', [0, 2, 3, 5, 8]], ['atk_blunt_smash', 'hammer', [0, 4, 7, 9, 12]]];
  for (const [name, weapon, frames] of BIG) {
    const r = await mainEval(page, 'return (' + pageBig.toString() + ')(' + JSON.stringify({ name, weapon, frames }) + ')', 240000);
    if (!r.ok) { sheets['big-' + name] = { err: r.e.split(String.fromCharCode(10))[0] }; pass = false; continue; }
    writeFileSync(outDir + '/grip-big-' + name + '.png', Buffer.from(r.r.png, 'base64'));
    sheets['big-' + name] = { weapon, frames };
  }
  return { pass, negativos: neg.r, summary, sheets };
};
