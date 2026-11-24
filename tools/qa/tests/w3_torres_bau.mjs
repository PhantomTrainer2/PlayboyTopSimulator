// V7 W3 (item 17): baús nas torres de dois andares da cidade medieval. Node, sem navegador.
// Gera medieval-city (medium) nas sementes 1-3 com o gerador da mesa, separa as torres pelo groupId ('torre-...') e
// conta, por torre: andares, baús (interact.type === 'chest') e pessoas (kind 'token'). Também conta as entidades
// totais do mapa e as luzes reais (kind 'light') por semente, para comparar antes/depois da edição.
// pass = toda torre de dois andares tem ao menos um baú; entidades totais dentro de +4% e luzes reais sem aumento
// em relação à linha de base (arquivo tools/qa/out/w3/torres_bau_base.json, quando existir).
// Env: SEEDS (padrão 1,2,3), SIZE (padrão medium), BASE=1 grava a linha de base.
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
await import(new URL('build/establishments.js', root));
await import(new URL('build/monsterCamp.js', root));
try { await import(new URL('build/dungeonPuzzles.js', root)); } catch (err) { if (!/Cannot find module|ERR_MODULE_NOT_FOUND/.test(String(err))) console.warn('dungeonPuzzles', err); }
await import(new URL('build/city.js', root));
await import(new URL('build/medieval.js', root));

const SEEDS = (process.env.SEEDS || '1,2,3').split(',').map(Number);
const SIZE = process.env.SIZE || 'medium';
const OUT = new URL('../out/w3/', import.meta.url);
mkdirSync(OUT, { recursive: true });

const res = { size: SIZE, seeds: {}, pass: true };
for (const seed of SEEDS) {
  const m = G.generateMap('medieval-city', { size: SIZE, seed });
  const ents = m.entities;
  const towers = new Map();
  for (const e of ents) {
    const g = e.groupId;
    if (typeof g !== 'string' || !g.startsWith('torre-')) continue;
    if (!towers.has(g)) towers.set(g, { groupId: g, levels: new Set(), chests: 0, tokens: 0, lights: 0, names: [] });
    const t = towers.get(g);
    if (e.primitive !== 'roof') t.levels.add(e.level ?? 0); // o telhado fica num nível acima do último andar
    if (e.interact?.type === 'chest') { t.chests++; t.names.push(e.name); }
    if (e.kind === 'token') t.tokens++;
    if (e.kind === 'light') t.lights++;
  }
  const list = [...towers.values()].map(t => ({ groupId: t.groupId, floors: t.levels.size, chests: t.chests, tokens: t.tokens, lights: t.lights, chestNames: t.names }));
  const two = list.filter(t => t.floors === 2);
  const lights = ents.filter(e => e.kind === 'light' && !e.fire).length;
  const sum = {
    entities: ents.length,
    towers: list.length,
    towers2F: two.length,
    towers2FWithChest: two.filter(t => t.chests > 0).length,
    chestsTotal: list.reduce((a, t) => a + t.chests, 0),
    tokensInTowers: list.reduce((a, t) => a + t.tokens, 0),
    lightsReal: lights,
    perTower: list,
  };
  res.seeds[seed] = sum;
  console.log(`semente ${seed}: entidades ${sum.entities}, torres ${sum.towers} (2 andares ${sum.towers2F}, com baú ${sum.towers2FWithChest}), baús ${sum.chestsTotal}, pessoas nas torres ${sum.tokensInTowers}, luzes reais ${lights}`);
  if (sum.towers2FWithChest < sum.towers2F) res.pass = false;
}

const basePath = new URL('torres_bau_base.json', OUT);
if (process.env.BASE === '1') writeFileSync(basePath, JSON.stringify(res, null, 2));
if (existsSync(basePath)) {
  const base = JSON.parse(readFileSync(basePath, 'utf8'));
  res.vsBase = {};
  for (const s of SEEDS) {
    const b = base.seeds[s], c = res.seeds[s];
    if (!b) continue;
    const dEnt = (c.entities - b.entities) / b.entities * 100;
    res.vsBase[s] = { entitiesDeltaPct: +dEnt.toFixed(2), lightsDelta: c.lightsReal - b.lightsReal, chestsDelta: c.chestsTotal - b.chestsTotal };
    if (dEnt > 4 || c.lightsReal > b.lightsReal) res.pass = false;
  }
}
writeFileSync(new URL('torres_bau.json', OUT), JSON.stringify(res, null, 2));
console.log(JSON.stringify(res.vsBase || {}, null, 2));
console.log('pass:', res.pass);
