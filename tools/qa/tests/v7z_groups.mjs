// V7 (Z, diagnóstico): quais paredes/portas/pisos do cyberpunk pertencem a um grupo de prédio COM telhado.
// O corte por andar do cityLod (mods/cityLod.js, rebuild) só cobre grupos com entidade de telhado (roof + footprint + groupId);
// o resto fica sempre desenhado. Só lê o mapa gerado; não muda nada.
// SIZE=large SEED=4 TYPE=cyberpunk node run.mjs http://localhost:3479 tests/v7z_groups.mjs out/v7z_groups
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const SIZE = process.env.SIZE || 'large', SEED = +(process.env.SEED || 4), TYPE = process.env.TYPE || 'cyberpunk';
  await mainEval(page, `await window.__t.quality('alta'); await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) {} return 1;`, 60000);
  const g = await mainEval(page, `
    const t = window.__t, st = t.app.store, app = t.app;
    const _rq = app.socket.request.bind(app.socket); app.socket.request = (t2, p2 = {}, to = 15000) => _rq(t2, p2, Math.max(to, 240000));
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    const gen = await t.gen('${TYPE}', { size: '${SIZE}', seed: ${SEED} });
    const E = gen.map.entities;
    const roofed = new Set(E.filter(e => e.groupId && e.roof && e.footprint).map(e => e.groupId));
    const tally = {};
    for (const e of E) {
      const isStruct = e.kind === 'wall' || e.kind === 'door' || e.primitive === 'floor' || e.kind === 'stairs' || /stairs|door|wall/.test(e.primitive || '');
      if (!isStruct) continue;
      const key = (e.kind || '') + '/' + (e.primitive || '') + '/' + (e.groupId ? 'grupo' : 'sem-grupo') + '/' + (e.groupId && roofed.has(e.groupId) ? 'com-telhado' : 'SEM-TELHADO');
      tally[key] = (tally[key] || 0) + 1;
    }
    const top = Object.entries(tally).sort((a, b) => b[1] - a[1]).slice(0, 25);
    await t.sleep(4000);
    const cl0 = { has: typeof app.cityLod, stats: app.cityLod?.stats || null, settingsOn: app.settings?.cityLod };
    app.cityLod?.set({ near: 1 }); await t.sleep(4000);
    const cl1 = app.cityLod?.stats || null;
    return { n: E.length, roofedGroups: roofed.size, top, cl0, cl1 };
  `, 600000);
  return { pass: !!g.r, r: g.r, e: g.e ? String(g.e).slice(0, 300) : undefined };
};
