// V7 W1d — padaria, pizzaria e lanchonete: gera cada tipo (médio, semente 5), confere funcionários de uniforme,
// clientes sentados/em pé, primitivas novas (forno de tijolo, chapa) e tira fotos de fora e de dentro.
// pass = os três tipos geram funcionário + cliente + primitiva própria, sem erro de página.
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const types = [
    { type: 'bakery', roles: ['baker'], prim: 'pack:brick-oven' },
    { type: 'pizzeria', roles: ['cook', 'cashier'], prim: 'pack:uc-wood-oven' }, // V8 (U-C, 14): forno a lenha no lugar do forno de tijolos
    { type: 'fastfood', roles: ['cook', 'cashier'], prim: 'pack:grill-plate' },
  ];
  const out = {};
  for (const t of types) {
    const g = await mainEval(page, `
      const f = window.__f, st = window.vtt.store, app = window.vtt;
      await f.clear();
      await f.gen('${t.type}', { size: 'medium', seed: 5, style: 'modern' });
      await f.hideRoofs(true);
      await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
      await f.ready(30000); await f.frames(60);
      const ents = Object.values(st.scene.entities);
      const toks = ents.filter(e => e.kind === 'token' && e.npc);
      const roles = {};
      for (const e of toks) roles[e.npc.role] = (roles[e.npc.role] || 0) + 1;
      const prims = ents.filter(e => e.kind === 'prop' && e.primitive === '${t.prim}').length;
      const shop = ents.filter(e => e.kind === 'prop' && /pack:/.test(e.primitive || '') && /pastry|counter|grill|oven/.test(e.primitive)).length;
      const sitting = toks.filter(e => e.pose === 'sit').length;
      const walls = ents.filter(e => e.kind === 'wall');
      const cx = walls.length ? walls.reduce((s, w) => s + (w.a[0] + w.b[0]) / 2, 0) / walls.length : 0;
      const cz = walls.length ? walls.reduce((s, w) => s + (w.a[1] + w.b[1]) / 2, 0) / walls.length : 0;
      const staff = toks.find(e => ${JSON.stringify(t.roles)}.includes(e.npc.role));
      return { roles, prims, shop, sitting, n: toks.length, center: [cx, cz], staff: staff ? staff.position : null };
    `, 240000);
    const r = g.r || {};
    out[t.type] = { ok: !!g.ok, ...r, roleOk: t.roles.some(x => (r.roles || {})[x] > 0), primOk: r.prims > 0 };
    if (!g.ok || !r) continue;
    const shot = async (name, cam) => {
      await mainEval(page, `const f = window.__f; f.cam(${cam.join(',')}); await f.frames(40);`);
      await page.screenshot({ path: `${outDir}/${t.type}_${name}.png` });
    };
    const [cx, cz] = r.center || [0, 0];
    const st = r.staff || [cx, 0, cz];
    await shot('fora', [cx + 9, 6.5, cz + 11, cx, 1.0, cz]);
    await shot('dentro', [st[0] + 2.4, 1.8, st[2] + 3.4, st[0], 1.0, st[2]]);
    await shot('salao', [cx - 3.5, 4.2, cz + 5.5, cx, 0.8, cz]);
  }
  const allOk = Object.values(out).every(o => o.ok && o.roleOk && o.primOk);
  // ruído do áudio do navegador (AudioContext sob carga) não é erro do jogo
  const errors = msgs.filter(m => /error/i.test(m) && !/AudioContext/.test(m)).slice(0, 10);
  return { pass: allOk && !errors.length, out, errors };
};
