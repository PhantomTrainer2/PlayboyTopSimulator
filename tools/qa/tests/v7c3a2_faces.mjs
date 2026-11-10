// V7 pacote C3a2 (item 46): folhas de ROSTO para olhar (sem pass/fail de estética).
//   SET=few    padrão, padrão fem e 4 aleatórios: frente, ¾ e perfil em close (retrato) + 3 quadros inteiros
//   SET=rand   30 NPCs aleatórios (eras mistas): retrato ¾ em grade (confere variedade)
//   SET=races  tiferino, draconato, elfa, orc, tabaxi, anão, goblin, gnomo, halfling: frente/¾/perfil
//   SET=expr   o mesmo rosto nas 15 expressões de EXPRESSIONS: retrato de frente
//   TAG=nome (sufixo do PNG), PS=tamanho do retrato (padrão 300), OLD=1 serve a versão do último commit (antes)
// Saída: <out>/c3a2-<SET>-<TAG>.png e JSON com ms por retrato.
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const SET = process.env.SET || 'few', TAG = process.env.TAG || 'x', PS = +(process.env.PS || 300);
  if (process.env.OLD) {
    const { routeOld } = await import('./v7e2_lib.mjs');
    await routeOld(page);
  }
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const C = await import('/js/characters/catalog.js');
    const I = await import('/js/characters/index.js');
    const SET = ${JSON.stringify(SET)}, PS = ${PS};
    const list = [];
    const add = (label, rec) => list.push({ label, r: C.normalize(rec) });
    const fem = () => { const f = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)); f.base = 'fem'; Object.assign(f.body, C.BASE_PRESETS.fem.body); Object.assign(f.face, C.BASE_PRESETS.fem.face); f.hair.style = 'long'; f.hair.facial = 'none'; f.hair.color = '#6e4a2a'; f.clothes.outer = { id: 'none' }; f.clothes.top = { id: 'blouse', color: '#c0352d' }; return f; };
    if (SET === 'few') {
      add('padrão', C.DEFAULT_RECIPE); add('padrão fem', fem());
      for (const s of [11, 22, 33, 44]) add('aleatório ' + s, C.randomRecipe(s, { era: s % 2 ? 'moderno' : 'medieval' }));
    }
    if (SET === 'rand') {
      for (let i = 0; i < 30; i++) add('n' + (i + 1), C.randomRecipe(700 + i * 37, { era: i % 3 === 2 ? 'medieval' : 'moderno' }));
    }
    if (SET === 'races') {
      const mk = (label, base, o) => { const r = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)); r.base = base; Object.assign(r.body, C.BASE_PRESETS[base].body, o.body || {}); Object.assign(r.face, C.BASE_PRESETS[base].face, o.face || {}); r.hair = { ...r.hair, facial: 'none', ...(o.hair || {}) }; r.feat = { ...r.feat, ...(o.feat || {}) }; add(label, r); };
      mk('tiferino', 'fem', { body: { skin: '#9a3b38' }, hair: { style: 'long_wavy', color: '#1f1712' }, feat: { horns: 'tiefling', tail: 'devil' } });
      mk('draconato', 'masc', { body: { skin: '#5a7a4a' }, hair: { style: 'bald' }, feat: { snout: 'dragon', pattern: 'scales', horns: 'dragon', tail: 'reptile' } });
      mk('elfa', 'fem', { body: { skin: '#fde3d0' }, face: { ears: 'long' }, hair: { style: 'very_long', color: '#efe0b8' } });
      mk('orc', 'masc', { body: { skin: '#a4c08f', muscle: 0.9 }, feat: { tusks: 'big' }, hair: { style: 'mohawk', color: '#0f0c0b' } });
      mk('tabaxi', 'fem', { body: { skin: '#c79e5f' }, feat: { snout: 'cat', topEars: 'cat', pattern: 'fur', tail: 'cat' }, hair: { style: 'bob' } });
      mk('anão', 'masc', { body: { height: 1.3, muscle: 0.8, weight: 0.5 }, hair: { style: 'balding', color: '#9a3417', facial: 'long' } });
      mk('goblin', 'masc', { body: { height: 1.05, skin: '#7d9a4a' }, face: { ears: 'goblin' }, hair: { style: 'bald' } });
      mk('gnomo', 'masc', { body: { height: 1.0, skin: '#e8b48a' }, face: { ears: 'long' }, hair: { style: 'balding', color: '#e0dcd4', facial: 'long' } });
      mk('halfling', 'fem', { body: { height: 0.92, skin: '#e9c49a' }, face: { ears: 'pointed' }, hair: { style: 'bob', color: '#8a5a2a' } });
    }
    const exprs = [['neutral','neutra'],['happy','feliz'],['sad','triste'],['angry','raiva'],['scared','medo'],['surprised','surpresa'],['sleep','sono'],['serene','serena'],['flirty','deboche'],['pain','dor'],['disgusted','nojo'],['rage','fúria'],['drunk','bêbada'],['dizzy','tonta'],['dead','morta']];
    if (SET === 'expr') { const base = C.DEFAULT_RECIPE; for (const [k, lb] of exprs) add(lb, { ...JSON.parse(JSON.stringify(base)), face: { ...base.face, expression: k } }); }
    // cada item: retrato de frente (theta 0) e ¾ (0.6) e perfil (1.57); quadro inteiro se few/races
    const views = SET === 'expr' ? [{ t: 0.0001 }] : [{ t: 0.0001 }, { t: 0.6 }, { t: 1.57 }];
    const per = SET === 'rand' ? 6 : SET === 'expr' ? 5 : 3;
    const rowsN = Math.ceil(list.length / per);
    const cellW = PS * views.length + 10, cellH = PS + 26;
    const cv = document.createElement('canvas'); cv.width = per * cellW; cv.height = rowsN * cellH;
    const g = cv.getContext('2d'); g.fillStyle = '#2b2b38'; g.fillRect(0, 0, cv.width, cv.height);
    const times = [];
    list.forEach((it, i) => {
      const x0 = (i % per) * cellW, y0 = Math.floor(i / per) * cellH;
      views.forEach((v, j) => {
        const t0 = performance.now();
        const c = I.renderPortrait(it.r, PS, { theta: v.t, expr: SET === 'expr' ? undefined : undefined });
        times.push(performance.now() - t0);
        g.drawImage(c, x0 + j * PS, y0 + 22, PS, PS);
      });
      g.fillStyle = '#fff'; g.font = 'bold 14px sans-serif'; g.fillText(it.label, x0 + 4, y0 + 15);
    });
    window.__c3a2 = cv.toDataURL('image/png');
    const avg = times.reduce((a, b) => a + b, 0) / times.length;
    return { n: list.length, msAvg: +avg.toFixed(2), msMax: +Math.max(...times).toFixed(1), w: cv.width, h: cv.height };
  `, 300000);
  if (!r.ok) throw new Error(r.e);
  const url = (await mainEval(page, `return window.__c3a2;`, 60000)).r.split(',')[1];
  const file = `${outDir}/c3a2-${SET}-${TAG}.png`;
  writeFileSync(file, Buffer.from(url, 'base64'));
  const errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  return { ...r.r, file, errors, pass: !errors.length && r.r.n > 0 };
};
