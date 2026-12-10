// V8 (D2, 5.2c) — vendinhas: 17 tipos x (medieval, fantasia) + japonesa/moderna (não podem piorar) + tendas com `tiers`.
// Mede triângulos e desenhos (malhas) por barraca, programas antes/depois de criar, e tira fotos em terceira pessoa.
import { joinGMsys, T2, D2, ev } from './x5_d2_lib.mjs';
import { settleWarm } from './warm_lib.mjs';

const KINDS = ['fruit', 'bread', 'fish', 'butcher', 'flowers', 'smith', 'spices', 'toys', 'wine', 'pottery', 'jeweler', 'books', 'herbs', 'cloth', 'curio', 'healer', 'exotic'];
const TENTS = ['fruit', 'bread', 'cloth', 'pots', 'apoth', 'fish', 'meat', 'smith', 'tavern'];
const SHOTS = (process.env.SHOTS || 'fruit,butcher,smith,wine,herbs,cloth,jeweler').split(',');

export default async ({ page, outDir, base, msgs }) => {
  const res = { stalls: {}, tents: {}, shots: [] };
  await joinGMsys(page, base, 'dnd5e');
  await ev(page, T2); await ev(page, D2);
  await ev(page, `await __t2.quality('high'); return 1;`);
  await ev(page, `await __t2.clear(); return 1;`, 120000);
  res.warm0 = await settleWarm(page);
  const prog0 = await ev(page, `return __d2.info().programs;`);
  // fileiras: z=0 medieval, z=-6 fantasia, z=-12 japonesa/moderna, z=-18 tendas
  const mk = (prim, params, x, z, name) => ({ kind: 'prop', name, primitive: prim, params, position: [x, 0, z], rotation: [0, 0, 0], scale: [1, 1, 1], collider: 'box', noCompanions: true });
  const ents = [];
  KINDS.forEach((k, i) => { ents.push(mk('pack:market-stall', { kind: k, style: 'medieval' }, i * 3.4, 0, 'med-' + k)); ents.push(mk('pack:market-stall', { kind: k, style: 'fantasy' }, i * 3.4, -6, 'fan-' + k)); });
  ['fruit', 'smith', 'wine', 'cloth'].forEach((k, i) => { ents.push(mk('pack:market-stall', { kind: k, style: 'japanese' }, i * 3.4, -12, 'jp-' + k)); ents.push(mk('pack:market-stall', { kind: k, style: 'modern' }, (i + 5) * 3.4, -12, 'mod-' + k)); });
  TENTS.forEach((g, i) => ents.push(mk('pack:market-tent', { goods: g, color: '#b3201f', tiers: 1 }, i * 4.2, -18, 'tent-' + g)));
  const ids = await ev(page, `
    const st = window.vtt.store; const out = [];
    const ents = ${JSON.stringify(ents)};
    for (let i = 0; i < ents.length; i += 40) { const r = await st.createEntities(ents.slice(i, i + 40)); out.push(...(r?.ids || [])); }
    await __d2.settle(2500);
    return out;`, 300000);
  // triângulos / malhas por entidade
  const info = await ev(page, `
    const app = window.vtt, out = {};
    for (const id of ${JSON.stringify(ids)}) {
      const v = app.scenes.views.get(id), e = app.store.scene.entities[id]; if (!v) continue;
      const root = v.content || v.root; let tris = 0, meshes = 0;
      root?.traverse?.(o => { if (o.isMesh) { meshes++; const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
      out[e.name] = { tris: Math.round(tris), meshes, hasContent: !!v.content };
    }
    return out;`);
  res.info = info;
  res.warm1 = await settleWarm(page);
  const prog1 = await ev(page, `return __d2.info().programs;`);
  res.programs = { before: prog0, after: prog1 };
  for (const k of SHOTS) {
    for (const [row, pre, z] of [['med', 'med-', 0], ['fan', 'fan-', -6]]) {
      if (row === 'fan' && k !== SHOTS[0]) continue;
      const i = KINDS.indexOf(k), x = i * 3.4;
      await ev(page, `__t2.cam(${x + 2.2}, 1.9, ${z + 4.2}, ${x}, 1.25, ${z}); await __t2.frames(40); return 1;`);
      const f = `${outDir}/stall_${row}_${k}.png`; await page.screenshot({ path: f }); res.shots.push(f);
    }
  }
  // vista geral e tendas
  await ev(page, `__t2.cam(27, 9, 12, 27, 0.5, -3); await __t2.frames(40); return 1;`);
  await page.screenshot({ path: `${outDir}/stall_row_all.png` });
  for (const g of ['smith', 'apoth']) {
    const i = TENTS.indexOf(g), x = i * 4.2;
    await ev(page, `__t2.cam(${x + 2.5}, 2.0, ${-18 + 5}, ${x}, 1.2, -18); await __t2.frames(40); return 1;`);
    await page.screenshot({ path: `${outDir}/tent_${g}.png` });
  }
  res.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  const tri = Object.entries(info).filter(([n]) => n.startsWith('med-')).map(([, v]) => v.tris);
  res.maxMedTris = Math.max(...tri); res.meanMedTris = Math.round(tri.reduce((a, b) => a + b, 0) / tri.length);
  res.pass = !res.errors.length && res.programs.after - res.programs.before <= 2 && res.warm0?.settled !== false && res.warm1?.settled !== false;
  return res;
};
