// V8 W2 pacote H (item 45) — máquinas de guerra: andador, colosso, canhão de cerco, transporte blindado, caça e o
// tanque já existente. Para cada uma: constrói pelo catálogo (veh:*), conta malhas e triângulos, anima uma vez (pivôs),
// aquece com app.scenes.warmObject e mede os programas de sombreador ANTES/DEPOIS (custo de hitch: as máquinas novas
// reusam o material do tanque, então não devem criar programa novo). pass = todas constroem, animam, têm assento e
// nenhuma cria mais de 2 programas novos no conjunto.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const r = await mainEval(page, `
    const app = window.vtt;
    const V = await import('/js/vehicles/catalog.js');
    const ids = ['veh:war-tank', 'veh:war-walker', 'veh:war-colossus', 'veh:war-artillery', 'veh:war-transport', 'veh:war-fighter'];
    const progs = () => { try { return app.engine.renderer.info.programs.length; } catch (e) { return -1; } };
    const out = [];
    const p0 = progs();
    for (const id of ids) {
      const d = V.VEHICLES.get(id);
      if (!d) { out.push({ id, missing: true }); continue; }
      const res = d.build({});
      let tris = 0, meshes = 0; const mats = new Set();
      res.root.traverse(o => { if (o.isMesh) { meshes++; mats.add(o.material); const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
      let animOk = true, animErr = '';
      try { res.parts.animate?.({ speed: 3, dt: 0.016, t: 1, vy: 0 }); res.parts.animate?.({ speed: 0, dt: 0.016, t: 2, vy: 0 }); } catch (e) { animOk = false; animErr = String(e.message || e); }
      const before = progs();
      let warmErr = '';
      try { await app.scenes.warmObject(res.root); } catch (e) { warmErr = String(e.message || e); }
      const after = progs();
      out.push({ id, label: d.label, meshes, tris: Math.round(tris), materials: mats.size, seats: res.meta.seats.length, type: res.meta.type, animOk, animErr, warmErr, progsNew: after - before, sizeOk: !!res.meta.size });
    }
    return { progsStart: p0, progsEnd: progs(), rows: out };`, 240000);
  if (!r.ok) throw new Error(r.e);
  const errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  const rows = r.r.rows;
  const newProgs = rows.filter(x => x.id !== 'veh:war-tank').reduce((a, x) => a + Math.max(0, x.progsNew || 0), 0);
  const pass = !errors.length && rows.every(x => !x.missing && x.animOk && x.seats >= 1 && x.meshes >= 1 && !x.warmErr) && newProgs <= 2;
  return { progsStart: r.r.progsStart, progsEnd: r.r.progsEnd, newProgsAfterTank: newProgs, rows, errors, pass };
};
