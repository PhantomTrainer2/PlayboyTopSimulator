// V7 pacote V2 (bloco 1) — contagem sem criar na cena: castelo, acampamentos, escadaria de torii, colinas, campos,
// estátuas (tanuki/kitsune/gatos) e letreiros de Tóquio, por tamanho e semente. Informativo (pass = algo gerado).
// CFG="japan-feudal:small:4,japan-feudal:medium:4,japan-modern:medium:4" (padrão: 3 sementes de cada)
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await import('/js/build/themes.js'); await import('/js/build/themeFeudal.js'); try { await import('/js/build/themeCity.js'); } catch (e) { console.warn('[t] themeCity', e.message); } return 1;`, 120000);
  const CFG = (process.env.CFG || 'japan-feudal:small:4,japan-feudal:small:5,japan-feudal:medium:4,japan-feudal:medium:5,japan-feudal:large:4,japan-modern:small:4,japan-modern:medium:4,japan-modern:medium:5,japan-modern:large:4').split(',');
  const out = [];
  for (const c of CFG) {
    const [type, size, seed] = c.split(':');
    const r = await mainEval(page, `
      const G = await import('/js/engine/generators.js');
      const m = G.generateMap('${type}', { size: '${size}', seed: ${seed} });
      const E = m.entities, P = E.filter(e => e.kind === 'prop');
      const cnt = re => P.filter(p => re.test(String(p.primitive || ''))).length;
      const B = m.scene.bounds;
      const castle = P.filter(p => /castle-jp/.test(p.primitive)).map(p => [+p.position[0].toFixed(1), +p.position[2].toFixed(1)]);
      const camps = P.filter(p => /bandit-camp/.test(p.primitive)).map(p => [+p.position[0].toFixed(1), +p.position[2].toFixed(1)]);
      const stairs = P.filter(p => /torii-stair/.test(p.primitive)).map(p => [+p.position[0].toFixed(1), +p.position[2].toFixed(1)]);
      const hills = cnt(/hill-jp/);
      const statues = cnt(/tanuki-stone|kitsune-stone|cat-jp/); const water = E.filter(e => e.kind === 'water').length;
      const signs = cnt(/jp-sign|neon-anim|chochin/);
      const streets = P.filter(p => p.primitive === 'floor' && /Rua|Avenida/.test(p.name || '')).length;
      return { n: E.length, bounds: B.size, castle, camps, stairs, hills, fields: cnt(/flower-field/), sakura: cnt(/sakura/), statues, tanuki: cnt(/tanuki-stone/), kitsune: cnt(/kitsune-stone/), cat: cnt(/cat-jp/), signs, streets, izakaya: P.filter(p => /jp-izakaya|jp-ramen/.test(p.name||'')).length, npcs: E.filter(e => e.kind === 'token').length, travelers: E.filter(e => e.kind === 'token' && e.npc?.role === 'traveler').length, toriiStair: cnt(/torii-stair/), water, pondMoat: E.filter(e => e.kind === 'water' && /Fosso/.test(e.name || '')).length };`, 240000);
    out.push({ cfg: c, ...(r.r || { err: String(r.e).slice(0, 300) }) });
  }
  return { out, pass: out.every(o => !o.err) };
};
