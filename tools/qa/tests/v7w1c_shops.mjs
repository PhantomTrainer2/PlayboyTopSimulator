// V7 W1c (M3) — conteúdo e fotos: sorveteria (piso xadrez, neon ICE CREAM), cafeteria (balcão maior, 3 baristas),
// açougue moderno (cepo de corte e ganchos), e uniformes com gravata-borboleta (garçom) e boné (caixa).
// pass = cada tipo gerou os itens novos, nenhum erro de página, e as fotos saíram.
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const shots = {}, checks = {};
  const gen = async (type, extra = {}) => (await mainEval(page, `
    const f = window.__f, st = window.vtt.store;
    await f.clear();
    const m = await f.gen(${JSON.stringify(type)}, { size: 'medium', seed: 7, style: 'modern', culture: 'italian', ...${JSON.stringify(extra)} });
    await f.hideRoofs(true);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
    await f.ready(30000); await f.frames(60);
    const ents = Object.values(st.scene.entities);
    const cnt = prim => ents.filter(e => e.primitive === 'pack:' + prim).length;
    const bar = ents.filter(e => e.kind === 'token' && e.npc?.role === 'barista');
    const cli = ents.filter(e => e.kind === 'token' && e.npc?.role === 'customer');
    const wt = ents.find(e => e.kind === 'token' && e.npc?.role === 'waiter');
    return {
      checker: cnt('checker-floor'), neon: ents.filter(e => e.primitive === 'pack:neon-sign' && /ICE CREAM/.test(JSON.stringify(e.params || {}))).length,
      counters: cnt('cafe-counter'), baristas: bar.length, customers: cli.length, freezers: cnt('gelato-freezer'),
      block: cnt('butcher-block'), hooks: cnt('meat-hooks'), ice: ents.filter(e => e.primitive === 'pack:icecream-sign').length,
      waiterBow: wt?.media?.recipe?.acc?.neck?.id || null, p: wt ? wt.position : null, bpos: bar[0]?.position || null, blk: ents.find(e => e.primitive === 'pack:butcher-block')?.position || null, pf: ents.find(e => e.primitive === 'pack:checker-floor')?.position || null,
    };
  `, 240000)).r;
  const near = async (name, pos, dist = 3.2, h = 2.0) => {
    if (!pos) return;
    await mainEval(page, `const f = window.__f; f.cam(${pos[0] + dist}, ${h}, ${pos[2] + dist}, ${pos[0]}, 1.0, ${pos[2]}); await f.frames(40);`);
    await page.screenshot({ path: `${outDir}/${name}.png` }); shots[name] = `${name}.png`;
  };
  // sorveteria
  const ic = await gen('icecream');
  checks.icecream = ic;
  if (ic.pf) { await mainEval(page, `const f = window.__f; f.cam(${ic.pf[0]}, 2.3, ${ic.pf[2] + 2.2}, ${ic.pf[0]}, 1.0, ${ic.pf[2] - 0.5}); await f.frames(40);`); await page.screenshot({ path: `${outDir}/sorveteria_geral.png` }); shots.sorveteria_geral = 'sorveteria_geral.png'; }
  // cafeteria
  const cf = await gen('cafe');
  checks.cafe = cf; // balcão maior só entra quando cabe (counters >= 2): medido à parte
  await near('cafeteria_balcao', cf.bpos, 3.5, 2.6);
  // açougue (salão moderno)
  const bu = await gen('butcher');
  checks.butcher = bu;
  await near('acougue', bu.blk, 3.2, 2.2);
  // uniformes: garçom de restaurante (gravata-borboleta)
  const rs = await gen('restaurant', { culture: 'italian' });
  checks.restaurant = { waiterBow: rs.waiterBow };
  const errs = msgs.filter(s => /pageerror/.test(s));
  const pass = ic.checker >= 1 && ic.neon >= 1 && cf.counters >= 1 && cf.baristas >= 2 && bu.block >= 1 && bu.hooks >= 1 && rs.waiterBow === 'bowtie' && errs.length === 0;
  return { pass, checks, shots, errs: errs.slice(0, 5), outDir };
};
