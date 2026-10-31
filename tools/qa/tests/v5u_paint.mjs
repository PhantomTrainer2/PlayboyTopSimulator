// Pacote U: pinta raças (traços de raça) e armas novas do D&D no boneco e salva grades PNG para olhar.
import { writeFileSync } from 'node:fs';
import { joinGMdnd, mainEval, PAINT_GRID } from './v5u_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinGMdnd(page, base);
  const r0 = await mainEval(page, PAINT_GRID);
  const out = { grid: r0 };
  const save = (name, url) => { writeFileSync(`${outDir}/${name}.png`, Buffer.from(url.split(',')[1], 'base64')); return name; };
  const races = [['humano', 'padrao'], ['anao', 'montanha'], ['elfo', 'drow'], ['draconato', 'vermelho'], ['tiferino', 'asmodeus'], ['tabaxi'], ['kenku'], ['povo-lagarto'], ['minotauro'], ['satiro'], ['tortle'], ['goblin'],
    ['orc'], ['lebrino'], ['corujino'], ['forjado'], ['loxodonte'], ['centauro'], ['aarakocra'], ['fada'], ['golias'], ['genasi', 'fogo'], ['firbolg'], ['tritao']];
  const r1 = await mainEval(page, `
    const { resolveRace } = await import('/js/dnd/races.js');
    const { applyRaceLook } = await import('/js/dnd/look.js');
    const { randomRecipe } = await import('/js/characters/catalog.js');
    const list = ${JSON.stringify(races)};
    let seed = 11;
    const rs = list.map(([id, sub], i) => { const res = resolveRace(id, sub); let s = seed + i * 13; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; const base = randomRecipe(1000 + i * 7, { era: 'medieval', base: i % 3 === 1 ? 'fem' : 'masc' }); const r = applyRaceLook(base, res, { rnd }); r.name = res.fullName; return r; });
    const t0 = performance.now();
    const a = window.__paintGrid(rs.slice(0, 12), { theta: [-0.55, -0.55, -0.55, -1.2] });
    const b = window.__paintGrid(rs.slice(12), { theta: [-0.55, -0.55, -0.55, -1.2] });
    const c = window.__paintGrid(rs.slice(0, 12), { theta: [Math.PI * 0.85] });
    return { a, b, c, ms: Math.round(performance.now() - t0) };
  `, 120000);
  if (!r1.ok) return { pass: false, err: r1.e };
  out.races = [save('races_a', r1.r.a), save('races_b', r1.r.b), save('races_back', r1.r.c)];
  out.ms = r1.r.ms;
  // armas novas + escudo na mão esquerda
  const r2 = await mainEval(page, `
    const { randomRecipe } = await import('/js/characters/catalog.js');
    const pairs = [['sword','shield_heater'],['greataxe',null],['halberd',null],['rapier','dagger'],['scimitar','shield_round'],['morningstar','shield_tower'],['flail',null],['trident',null],['longbow',null],['heavycrossbow',null],['warpick','shield_heater'],['maul',null]];
    const rs = pairs.map(([m, o], i) => { const r = randomRecipe(500 + i, { era: 'medieval', base: 'masc' }); r.weapons = [{ type: m, mount: 'hand', color: '#c9ced6' }].concat(o ? [{ type: o, mount: 'offhand', color: '#a7adb6' }] : []); r.name = m + (o ? ' + ' + o : ''); return r; });
    return window.__paintGrid(rs, { theta: [-0.55, 0.6] });
  `, 120000);
  if (!r2.ok) return { pass: false, err: r2.e };
  out.weapons = save('weapons', r2.r);
  out.errors = msgs.filter(m => /error/i.test(m)).slice(0, 10);
  out.pass = !out.errors.length;
  return out;
};
