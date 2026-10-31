// Pacote U: retratos (cabeça) das raças para conferir chifres, focinhos, bicos, orelhas e padrões de pele.
import { writeFileSync } from 'node:fs';
import { joinGMdnd, mainEval } from './v5u_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinGMdnd(page, base);
  const races = [['draconato', 'vermelho'], ['draconato', 'azul'], ['tiferino', 'zariel'], ['tabaxi'], ['kenku'], ['povo-lagarto'], ['minotauro'], ['satiro'], ['tortle'], ['goblin'], ['orc'], ['lebrino'],
    ['corujino'], ['forjado'], ['loxodonte'], ['aarakocra'], ['leonino'], ['kobold'], ['thri-kreen'], ['giff'], ['tritao'], ['firbolg'], ['aasimar', 'protetor'], ['githyanki']];
  const r = await mainEval(page, `
    const { resolveRace } = await import('/js/dnd/races.js');
    const { applyRaceLook } = await import('/js/dnd/look.js');
    const { randomRecipe, normalize } = await import('/js/characters/catalog.js');
    const { paintPortrait } = await import('/js/characters/painter.js');
    const list = ${JSON.stringify(races)};
    const S = 200, cols = 8;
    const c = document.createElement('canvas'); c.width = S * cols; c.height = S * Math.ceil(list.length / cols);
    const g = c.getContext('2d');
    list.forEach(([id, sub], i) => {
      const res = resolveRace(id, sub); let s = 7 + i * 31; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
      const base = randomRecipe(2000 + i * 3, { era: 'medieval', base: i % 2 ? 'fem' : 'masc' });
      base.acc.hat = { id: 'none' }; base.acc.glasses = { id: 'none' }; base.acc.mask = { id: 'none' };
      const rec = normalize(applyRaceLook(base, res, { rnd }));
      const l = document.createElement('canvas'); l.width = l.height = S;
      paintPortrait(l, rec, S, { theta: i % 3 === 2 ? -1.25 : -0.45 });
      g.drawImage(l, (i % cols) * S, Math.floor(i / cols) * S);
      g.fillStyle = '#fff'; g.font = '12px sans-serif'; g.fillText(res.fullName, (i % cols) * S + 4, Math.floor(i / cols) * S + 14);
    });
    return c.toDataURL('image/png');
  `, 120000);
  if (!r.ok) return { pass: false, err: r.e };
  writeFileSync(outDir + '/faces.png', Buffer.from(r.r.split(',')[1], 'base64'));
  const errors = msgs.filter(m => /error/i.test(m)).slice(0, 10);
  return { pass: !errors.length, errors };
};
