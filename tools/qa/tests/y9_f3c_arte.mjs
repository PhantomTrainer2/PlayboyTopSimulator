// V9 (3.3, pacote 7): arte dos monstros humanoides, pintada direto pelo pintor do boneco (sem mesa). Carrega DUAS vezes o grafo de
// módulos: /js-depois (código atual) e /js-antes (os 4 arquivos do pacote trocados pela cópia guardada em out/y9_f3c_arte/_antes; os
// demais são os atuais), e compara na mesma página:
//   folhas antes x depois (4 direções e ações), jogadores/NPC (o que mudou), pixel na borda do quadro e tempo de pintura (ABAB).
// Uso: GPU=1 node run.mjs http://localhost:3621 tests/y9_f3c_arte.mjs out/y9_f3c_arte   (ONLY=id,id  SHEET=0  PERF=0)
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mainEval } from '../lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '../../..');
const BEFORE = path.join(here, '../out/y9_f3c_arte/_antes');
const SWAPPED = { 'characters/paint/gear.js': 'gear.js', 'characters/paint/race.js': 'race.js', 'characters/horrorAnims.js': 'horrorAnims.js', 'dnd/monsters.js': 'monsters.js' };

const HELPERS = `
  const load = async base => ({
    P: await import(base + '/characters/painter.js'), F: await import(base + '/characters/framing.js'),
    M: await import(base + '/dnd/monsters.js'), L: await import(base + '/dnd/look.js'),
    C: await import(base + '/characters/catalog.js'), R: await import(base + '/dnd/races.js'),
  });
  const V = { antes: await load('/js-antes'), depois: await load('/js-depois') };
  const Y = window.__a = { V };
  const rnd = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const base = (o = {}) => ({ v: 2, name: 'Jogador', seed: 4242, base: 'masc', body: { height: 1.75, muscle: 0.5, weight: 0.3 }, face: { fv: 3, expression: 'neutral' }, hair: { style: 'crew', color: '#3e2a1c' },
    clothes: { top: ['tunic', '#2d5f8e'], bottom: ['trousers_med', '#3a2a1a'], shoes: ['med_boots', '#2a1d16'] }, ...o });
  const race = (id, sub, seed, o) => R => R.L.applyRaceLook(R.L.dollRecipe(base(o), 'Jogador'), R.R.resolveRace(id, sub), { rnd: rnd(seed) });
  const jogador = (id, sub, seed, o = {}) => R => { const r = race(id, sub, seed, o)(R); r.name = 'Jogador'; r.seed = 4242; r.face.fv = 3; return r; };
  const W = (type, mount) => ({ type, mount, color: '#c9ced6' });
  Y.people = {
    'jog-elfo': ['Jogador elfo', jogador('elfo', null, 11)],
    'jog-anao': ['Jogador anão', jogador('anao', null, 12)],
    'jog-orc': ['Jogador orc', jogador('orc', null, 13)],
    'jog-tiefling': ['Jogador tiefling', jogador('tiferino', null, 14)],
    'jog-draconato': ['Jogador draconato', jogador('draconato', null, 15)],
    'jog-goblin': ['Jogador goblin', jogador('goblin', null, 16)],
    'npc-lanca': ['NPC guarda com lança', R => { const r = R.L.dollRecipe({ ...base(), clothes: { top: ['tunic', '#5c1418'], bottom: ['trousers_med', '#2e3038'], shoes: ['med_boots', '#2a1d16'], armor: ['chainmail', '#6d737c'] }, acc: { hat: ['helmet_open', '#8e959e'] } }, 'Guarda'); r.weapons = [W('spear', 'hand')]; return r; }],
    'npc-asas': ['NPC alado com cajado', R => { const r = R.L.dollRecipe(base(), 'Alado'); r.acc.back = { id: 'wings_demon', color: '#3a1a1a' }; r.weapons = [W('staff', 'hand')]; return r; }],
    'npc-garcom': ['NPC garçom (bandeja)', R => R.L.dollRecipe(base(), 'Garçom')],
  };
  Y.recipe = (ver, id) => {
    const R = V[ver], p = Y.people[id];
    if (p) return p[1](R);
    const m = R.M.monsterById(id);
    return R.L.dollRecipe(m.art.doll, m.name);
  };
  Y.name = id => Y.people[id]?.[0] || V.depois.M.monsterById(id).name;
  Y.cv = null;
  // um quadro como o jogo pinta (auto = quadro da receita/animação), com solidify
  Y.paint = (ver, id, theta, anim, frame, H, reuse) => {
    const R = V[ver], P = R.P.prepare(Y.recipe(ver, id)), sp = R.F.frameSpec(P, anim);
    const Wd = Math.round(H * sp.aspect);
    let c = reuse && Y.cv;
    if (!c) { c = document.createElement('canvas'); c.getContext('2d', { willReadFrequently: true }); if (reuse) Y.cv = c; }
    c.width = Wd; c.height = H;
    const g = c.getContext('2d');
    R.P.paintFrame(g, P, { theta, anim, frame, W: Wd, H, auto: true, shadow: false });
    R.P.solidify(g, c);
    c.spec = sp;
    return c;
  };
  return V.depois.M.MONSTERS.filter(m => m.art?.doll).map(m => m.id);
`;

// ações: nome, ângulo, animação, fração do ciclo
const ACTS = [['andar', 90, 'walk', 0.2], ['atacar', 45, 'attack_slash', 0.45], ['atacar (frente)', 0, 'attack_overhead', 0.3], ['dano', 0, 'hurt', 0.3], ['morto', 0, 'dead', 0]];
const DIRS = [['frente', 0, 'idle', 0], ['lado 90', 90, 'idle', 0], ['costas', 180, 'idle', 0], ['lado 270', -90, 'idle', 0]];

const sheet = (ids, cols, H) => `
  const Y = window.__a, ids = ${JSON.stringify(ids)}, cols = ${JSON.stringify(cols)};
  const CW = 200, CH = ${H}, n = cols.length, GAP = 14;
  const c = document.createElement('canvas'); c.width = CW * n * 2 + GAP; c.height = 26 + CH * ids.length;
  const g = c.getContext('2d'); g.fillStyle = '#7d828c'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#747983'; g.fillRect(0, 0, CW * n, c.height);
  g.fillStyle = '#000'; g.font = 'bold 15px sans-serif';
  for (const [k, ver] of ['antes', 'depois'].entries()) cols.forEach((col, i) => g.fillText(ver + ': ' + col[0], k * (CW * n + GAP) + i * CW + 8, 18));
  ids.forEach((id, r) => {
    const y = 26 + r * CH;
    g.strokeStyle = '#333'; g.strokeRect(0, y, c.width, CH);
    // uma escala por linha (antes e depois iguais): px por unidade do corpo
    const imgs = ['antes', 'depois'].map(ver => cols.map(([, deg, anim, f]) => { const A = Y.V[ver]; return Y.paint(ver, id, deg * Math.PI / 180, anim, Math.floor(f * 12), 560); }));
    const all = imgs.flat();
    const box = im => { const d = im.getContext('2d').getImageData(0, 0, im.width, im.height).data; let x0 = im.width, x1 = -1, y0 = im.height, y1 = -1; for (let p = 3, q = 0; p < d.length; p += 4, q++) if (d[p] > 127) { const x = q % im.width, yy = (q / im.width) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy; } return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }; };
    const bs = all.map(box);
    const un = im => im.spec.u / im.height;
    const k = Math.min(...all.map((im, i) => bs[i] ? Math.min((CW - 4) / (bs[i].w * un(im)), (CH - 8) / (bs[i].h * un(im))) : Infinity));
    imgs.forEach((row, v) => row.forEach((im, i) => { const b = bs[v * n + i]; if (!b) return; const f = k * un(im); g.drawImage(im, b.x, b.y, b.w, b.h, v * (CW * n + GAP) + i * CW + (CW - b.w * f) / 2, y + CH - 4 - b.h * f, b.w * f, b.h * f); }));
    g.fillStyle = '#000'; g.fillText(Y.name(id), 6, y + 16);
  });
  return c.toDataURL('image/png');
`;

// detalhe: uma linha por personagem, 8 direções, recorte só do terço de cima (cabeça e tronco) ou inteiro
const zoom = (ids, cols, ver) => `
  const Y = window.__a, ids = ${JSON.stringify(ids)}, cols = ${JSON.stringify(cols)}, ver = ${JSON.stringify(ver)};
  const CW = 230, CH = 340;
  const c = document.createElement('canvas'); c.width = CW * cols.length; c.height = CH * ids.length;
  const g = c.getContext('2d'); g.fillStyle = '#7d828c'; g.fillRect(0, 0, c.width, c.height);
  g.font = 'bold 15px sans-serif';
  ids.forEach((id, r) => cols.forEach(([label, deg, anim, f], i) => {
    const im = Y.paint(ver, id, deg * Math.PI / 180, anim, f, 768);
    const sp = im.spec, k = im.height / sp.u, feet = im.height - sp.g * k;
    const s = CW / (0.56 * k); // 0,56 unidade de largura
    g.save(); g.beginPath(); g.rect(i * CW, r * CH, CW, CH); g.clip();
    g.drawImage(im, i * CW + CW / 2 - im.width / 2 * s, r * CH + 24 - (feet - 1.13 * k) * s, im.width * s, im.height * s);
    g.restore(); g.fillStyle = '#000'; g.fillText(Y.name(id) + ' ' + label, i * CW + 4, r * CH + 16);
  }));
  return c.toDataURL('image/png');
`;

// pixel na borda (cortado) em todas as direções e animações, e diferença antes x depois
const audit = (id) => `
  const Y = window.__a, id = ${JSON.stringify(id)};
  const out = { borda: {}, dif: 0, difMax: 0, onde: '' };
  const anims = ['idle', 'walk', 'run', 'attack_slash', 'attack_thrust', 'attack_overhead', 'hurt', 'death', 'dead', 'svc_walk_tray'];
  let sum = 0, n = 0;
  for (const ver of ['antes', 'depois']) out.borda[ver] = 0;
  for (const anim of anims) for (let d = 0; d < 8; d++) for (const f of [0, 4, 8]) {
    const px = ['antes', 'depois'].map(ver => {
      const c = Y.paint(ver, id, d * Math.PI / 4, anim, f, 256);
      const a = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, w = c.width, h = c.height;
      let cut = 0;
      for (let x = 0; x < w; x++) { if (a[x * 4 + 3] > 127) cut++; if (a[((h - 1) * w + x) * 4 + 3] > 127) cut++; }
      for (let y = 0; y < h; y++) { if (a[y * w * 4 + 3] > 127) cut++; if (a[(y * w + w - 1) * 4 + 3] > 127) cut++; }
      if (cut) out.borda[ver]++;
      return { a, w, h };
    });
    const [p, q] = px;
    let dd = 0, u = 0;
    if (p.w !== q.w || p.h !== q.h) { dd = 1; u = 1; }
    else for (let i = 0; i < p.a.length; i += 4) { const x = p.a[i + 3] > 127, y = q.a[i + 3] > 127; if (!x && !y) continue; u++; if (x !== y || Math.abs(p.a[i] - q.a[i]) > 2 || Math.abs(p.a[i + 1] - q.a[i + 1]) > 2 || Math.abs(p.a[i + 2] - q.a[i + 2]) > 2) dd++; }
    const r = u ? dd / u : 0; sum += r; n++;
    if (r > out.difMax) { out.difMax = r; out.onde = anim + ' d' + d + ' f' + f; }
  }
  out.dif = +(sum / n).toFixed(4); out.difMax = +out.difMax.toFixed(4); out.quadros = n;
  return out;
`;

// tempo de pintura por quadro (ms), ABAB na mesma página
const perf = (ids, H) => `
  const Y = window.__a, ids = ${JSON.stringify(ids)}, H = ${H};
  const work = [['idle', 0], ['walk', 3], ['walk', 9], ['attack_slash', 5]];
  const times = {};
  const run = (ver, id) => {
    const t0 = performance.now(); let n = 0;
    for (let d = 0; d < 8; d++) for (const [anim, f] of work) { const c = Y.paint(ver, id, d * Math.PI / 4, anim, f, H, true); c.getContext('2d').getImageData(0, 0, 1, 1); n++; }
    return (performance.now() - t0) / n;
  };
  for (const id of ids) { run('antes', id); run('depois', id); times[id] = { antes: [], depois: [] }; }
  for (let round = 0; round < 5; round++) for (const id of ids) for (const ver of round % 2 ? ['depois', 'antes'] : ['antes', 'depois']) times[id][ver].push(run(ver, id));
  const med = a => [...a].sort((x, y) => x - y)[a.length >> 1];
  const out = {};
  for (const id of ids) out[id] = [+med(times[id].antes).toFixed(2), +med(times[id].depois).toFixed(2)];
  return out;
`;

export default async ({ page, base, outDir }) => {
  const route = async (prefix, swap) => page.route('**/' + prefix + '/**', async r => {
    const rel = new URL(r.request().url()).pathname.replace(new RegExp('^/' + prefix + '/'), '');
    let file = path.join(ROOT, 'public/js', rel);
    if (swap && SWAPPED[rel]) file = path.join(BEFORE, SWAPPED[rel]);
    if (!existsSync(file)) return r.fulfill({ status: 404, body: '' });
    return r.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: readFileSync(file, 'utf8') });
  });
  await route('js-antes', true);
  await route('js-depois', false);
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  const L = await mainEval(page, HELPERS, 60000);
  if (!L.ok) return { pass: false, erro: L.e };
  const only = (process.env.ONLY || '').split(',').filter(Boolean);
  const giants = ['troll', 'ogro', 'gigante-colina'];
  const people = ['jog-elfo', 'jog-anao', 'jog-orc', 'jog-tiefling', 'jog-draconato', 'jog-goblin', 'npc-lanca', 'npc-asas', 'npc-garcom'];
  const monsters = L.r.filter(id => !only.length || only.includes(id));
  const who = [...monsters, ...people.filter(id => !only.length || only.includes(id))];
  const out = { total: L.r.length, auditoria: {}, falhas: {} };
  const png = async (name, code) => {
    const s = await mainEval(page, code, 120000);
    if (s.ok) writeFileSync(path.join(outDir, name + '.png'), Buffer.from(s.r.split(',')[1], 'base64'));
    else out.falhas[name] = s.e.slice(0, 600);
  };
  // ZOOM=1: cada escolhido em 8 direções, grande (para olhar o detalhe)
  if (process.env.ZOOM === '1') {
    const all = [0, 45, 90, 135, 180, -135, -90, -45].map(a => ['' + a, a, 'idle', 0]);
    for (let i = 0; i < who.length; i += 4) await png('zoom_' + String(i / 4 + 1).padStart(2, '0'), zoom(who.slice(i, i + 4), all, process.env.ANTES === '1' ? 'antes' : 'depois'));
    out.pass = !Object.keys(out.falhas).length;
    return out;
  }
  if (process.env.SHEET !== '0') {
    for (let i = 0; i < who.length; i += 5) {
      const ids = who.slice(i, i + 5), n = String(i / 5 + 1).padStart(2, '0');
      await png('dir_' + n, sheet(ids, DIRS, 300));
      await png('acao_' + n, sheet(ids, ACTS, 260));
    }
  }
  if (process.env.AUDIT !== '0') {
    for (const id of who) {
      const r = await mainEval(page, audit(id), 120000);
      if (!r.ok) { out.falhas[id] = r.e.slice(0, 600); continue; }
      out.auditoria[id] = r.r;
      if (!giants.includes(id) && r.r.borda.depois > r.r.borda.antes) out.falhas[id] = 'cortado na borda: ' + r.r.borda.antes + ' -> ' + r.r.borda.depois;
    }
  }
  // tempo POR BONECO: todo boneco que o pacote muda, mais jogadores/NPC; quem passar de 10% é medido de novo (ruído ~5%)
  if (process.env.PERF !== '0') {
    const sample = only.length ? who : [...monsters.filter(id => out.auditoria[id] ? out.auditoria[id].difMax > 0 : true), ...people, 'cavaleiro'];
    out.ms = {};
    for (const H of [256, 448]) {
      const rows = {};
      for (let i = 0; i < sample.length; i += 6) {
        const r = await mainEval(page, perf(sample.slice(i, i + 6), H), 600000);
        if (!r.ok) { out.falhas['perf' + H + '_' + i] = r.e.slice(0, 600); continue; }
        Object.assign(rows, r.r);
      }
      const remedidos = {};
      for (const [id, [a, d]] of Object.entries(rows)) if (d / a > 1.10) {
        const r = await mainEval(page, perf([id], H), 600000);
        if (r.ok) { remedidos[id] = { primeira: rows[id], segunda: r.r[id] }; rows[id] = r.r[id]; }
      }
      const ratio = Object.fromEntries(Object.entries(rows).map(([id, [a, d]]) => [id, +(d / a).toFixed(3)]));
      const soma = k => Object.values(rows).reduce((t, x) => t + x[k], 0);
      out.ms[H] = { porBoneco: rows, razaoPorBoneco: ratio, remedidos, total: [+soma(0).toFixed(2), +soma(1).toFixed(2)], razao: +(soma(1) / soma(0)).toFixed(3) };
      const fora = Object.entries(ratio).filter(([, v]) => v > 1.10);
      if (out.ms[H].razao > 1.10) out.falhas['perf' + H] = 'pintura +' + Math.round((out.ms[H].razao - 1) * 100) + '% (total)';
      if (fora.length) out.falhas['perfBoneco' + H] = fora.map(([id, v]) => id + ' +' + Math.round((v - 1) * 100) + '%').join(', ');
    }
  }
  out.pass = !Object.keys(out.falhas).length;
  return out;
};
