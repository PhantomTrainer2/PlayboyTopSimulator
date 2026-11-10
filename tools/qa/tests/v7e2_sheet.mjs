// V7 pacote E2 (item 46 + easter eggs) — folha de bonecos pintados direto pelo pintor (sem mesa): frente, 3/4, perfil
// e retrato de cada receita, mais o tempo de pintura. Variáveis:
//   SET=diag (padrão: padrão + aleatórios + NPCs de cidade + alguns easter eggs) | eggs (os 22) | all
//   TAG=nome (sufixo dos arquivos, ex.: antes/depois)   H=altura do quadro em px (padrão 330)   PER=linhas por folha
//   OLD=1 serve characters/** e npc/eggCatalog.js da versão do último commit (antes) — comparação na mesma rodada
// Saída: <out>/e2-<SET>-<TAG>-<n>.png e o JSON com ms por quadro.
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const SET = process.env.SET || 'diag', TAG = process.env.TAG || 'x', H = +(process.env.H || 330), PER = +(process.env.PER || 4);
  if (process.env.OLD) {
    const { routeOld } = await import('./v7e2_lib.mjs');
    await routeOld(page);
  }
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const ev = async (code, t = 240000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const info = await ev(`
    const C = await import('/js/characters/catalog.js');
    const I = await import('/js/characters/index.js');
    const { EGG_CHARS } = await import('/js/npc/eggCatalog.js');
    const { eggRecipe } = await import('/js/npc/easterEggs.js');
    const SET = ${JSON.stringify(SET)}, H = ${H};
    const list = [];
    const add = (label, r) => list.push({ label, r: C.normalize(r) });
    if (SET === 'diag' || SET === 'all') {
      add('padrão', C.DEFAULT_RECIPE);
      const fem = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)); fem.base = 'fem'; Object.assign(fem.body, C.BASE_PRESETS.fem.body); Object.assign(fem.face, C.BASE_PRESETS.fem.face); fem.hair.style = 'long'; fem.hair.facial = 'none'; fem.hair.color = '#6e4a2a'; fem.clothes.outer = { id: 'none' }; fem.clothes.top = { id: 'blouse', color: '#c0352d' };
      add('padrão fem', fem);
      for (const [i, s] of [11, 22, 33, 44, 55, 66, 77, 88].entries()) add('aleatório ' + s, C.randomRecipe(s, { era: i % 3 === 2 ? 'medieval' : 'moderno' }));
      for (const s of [5, 9]) add('medieval ' + s, C.randomRecipe(s, { era: 'medieval' }));
      add('feudal 3', C.randomRecipe(3, { era: 'feudal' }));
      add('cyber 4', C.randomRecipe(4, { era: 'cyberpunk' }));
      const elder = C.randomRecipe(101, { base: 'masc' }); elder.body.age = 0.92; elder.hair.color = '#c9c9c9'; add('idoso', elder);
      const kid = C.randomRecipe(102, { base: 'fem' }); kid.body.height = 1.2; kid.body.age = 0; kid.body.breasts = 0; add('criança', kid);
    }
    if (SET === 'races') {
      const mk = (label, base, o) => { const r = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)); r.base = base; Object.assign(r.body, C.BASE_PRESETS[base].body, o.body || {}); Object.assign(r.face, C.BASE_PRESETS[base].face, o.face || {}); r.hair = { ...r.hair, facial: 'none', ...(o.hair || {}) }; r.feat = { ...r.feat, ...(o.feat || {}) }; add(label, r); };
      mk('tiferino', 'fem', { body: { skin: '#9a3b38' }, hair: { style: 'long_wavy', color: '#1f1712' }, feat: { horns: 'tiefling', tail: 'devil' } });
      mk('draconato', 'masc', { body: { skin: '#5a7a4a' }, hair: { style: 'bald' }, feat: { snout: 'dragon', pattern: 'scales', horns: 'dragon', tail: 'reptile' } });
      mk('elfa', 'fem', { body: { skin: '#fde3d0' }, face: { ears: 'long' }, hair: { style: 'very_long', color: '#efe0b8' } });
      mk('orc', 'masc', { body: { skin: '#a4c08f', muscle: 0.9 }, feat: { tusks: 'big' }, hair: { style: 'mohawk', color: '#0f0c0b' } });
      mk('tabaxi', 'fem', { body: { skin: '#c79e5f' }, feat: { snout: 'cat', topEars: 'cat', pattern: 'fur', tail: 'cat' }, hair: { style: 'bob' } });
      mk('anão', 'masc', { body: { height: 1.3, muscle: 0.8, weight: 0.5 }, hair: { style: 'balding', color: '#9a3417', facial: 'long' } });
    }
    if (SET === 'few') {
      add('padrão', C.DEFAULT_RECIPE);
      const fem = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)); fem.base = 'fem'; Object.assign(fem.body, C.BASE_PRESETS.fem.body); Object.assign(fem.face, C.BASE_PRESETS.fem.face); fem.hair.style = 'long'; fem.hair.facial = 'none'; fem.hair.color = '#6e4a2a'; fem.clothes.outer = { id: 'none' }; fem.clothes.top = { id: 'blouse', color: '#c0352d' };
      add('padrão fem', fem);
    }
    const eggIds = SET === 'eggs' || SET === 'all' ? Object.keys(EGG_CHARS) : SET === 'diag' ? ['house', 'chase', 'jane', 'sherlock', 'cuddy', 'ezio'] : SET === 'few' ? ['house', 'cuddy'] : (${JSON.stringify(process.env.EGGS || '')} ? ${JSON.stringify(process.env.EGGS || '')}.split(',') : []);
    for (const id of eggIds) add(EGG_CHARS[id].name, eggRecipe(id, C));
    if (${JSON.stringify(process.env.MODE || '')} === 'faces') {
      // close dos rostos: retrato 3/4 e de frente, 4 personagens por linha
      const PS = ${+(process.env.PS || 280)}, per = ${+(process.env.PER || 4)}, rowsN = Math.ceil(list.length / per);
      const cv = document.createElement('canvas'); cv.width = per * PS * 2; cv.height = rowsN * (PS + 16);
      const g = cv.getContext('2d'); g.fillStyle = '#556'; g.fillRect(0, 0, cv.width, cv.height);
      list.forEach((it, i) => {
        const x = (i % per) * PS * 2, y = Math.floor(i / per) * (PS + 16);
        g.drawImage(I.renderPortrait(it.r, PS), x, y + 16);
        g.drawImage(I.renderPortrait(it.r, PS, { theta: 0.0001 }), x + PS, y + 16);
        g.fillStyle = '#fff'; g.font = 'bold 13px sans-serif'; g.fillText(it.label, x + 4, y + 12);
      });
      window.__e2sheets = [cv.toDataURL('image/png')];
      return { n: list.length, sheets: 1, frameMsAvg: 0, frameMsMax: 0, portraitMs: 0 };
    }
    // pinta: frente, 3/4, perfil (idle) + retrato
    const W = Math.round(H * 0.72), PS = Math.round(H * 0.8);
    const rows = [];
    const times = [];
    for (const it of list) {
      const cells = [];
      for (const dir of [0, 1, 2, 7]) {
        const t0 = performance.now();
        const c = I.renderFrame(it.r, { dir, anim: 'idle', height: H });
        times.push(performance.now() - t0);
        cells.push(c);
      }
      const t1 = performance.now();
      cells.push(I.renderPortrait(it.r, PS));
      rows.push({ label: it.label, cells, pms: performance.now() - t1 });
    }
    const per = ${PER};
    const sheets = [];
    for (let s = 0; s < rows.length; s += per) {
      const part = rows.slice(s, s + per);
      const cw = W * 4 + PS + 24, chh = H + 18;
      const cv = document.createElement('canvas'); cv.width = cw * 1; cv.height = part.length * chh;
      const g = cv.getContext('2d');
      part.forEach((row, j) => {
        const y = j * chh;
        const gr = g.createLinearGradient(0, y, 0, y + chh); gr.addColorStop(0, '#7f9a74'); gr.addColorStop(1, '#5d6f55');
        g.fillStyle = gr; g.fillRect(0, y, cw, chh);
        row.cells.forEach((c, i) => { const x = i < 4 ? i * W : 4 * W + 12; g.drawImage(c, x, y + 16 + (i < 4 ? 0 : (H - PS) / 2)); });
        g.fillStyle = '#fff'; g.font = 'bold 13px sans-serif'; g.fillText(row.label, 6, y + 13);
      });
      sheets.push(cv.toDataURL('image/png'));
    }
    window.__e2sheets = sheets;
    const avg = times.reduce((a, b) => a + b, 0) / times.length;
    return { n: list.length, sheets: sheets.length, frameMsAvg: +avg.toFixed(1), frameMsMax: +Math.max(...times).toFixed(1), portraitMs: +(rows.reduce((a, r) => a + r.pms, 0) / rows.length).toFixed(1) };`);
  const files = [];
  for (let i = 0; i < info.sheets; i++) {
    const url = (await ev(`return window.__e2sheets[${i}];`)).split(',')[1];
    const f = `${outDir}/e2-${SET}${process.env.MODE ? '-' + process.env.MODE : ''}-${TAG}-${i + 1}.png`;
    writeFileSync(f, Buffer.from(url, 'base64'));
    files.push(f);
  }
  const errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  return { ...info, files, errors, pass: !errors.length && info.n > 0 };
};
