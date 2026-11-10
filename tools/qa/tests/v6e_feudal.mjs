// V6 pacote E (item 25) — Japão feudal por dentro: família sentada no tatame em volta da mesa baixa (machiya), fregueses
// da casa de chá e alunos do dojo. Gera a vila pequena numa cena nova (como o diálogo), tira o telhado dessas
// construções e fotografa de cima. Prints: e-feudal-casa.png, e-feudal-chaya.png, e-feudal-dojo.png
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const ev = async (code, t = 300000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const out = {};
  out.made = await ev(`
    const t = window.__t, app = t.app, st = app.store;
    await import('/js/build/themes.js'); await import('/js/build/themeCity.js');
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: 'Vila feudal' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(sc.id, { 'vision.fogOfWar': false, 'environment.timeOfDay': 13, 'environment.timeSpeed': 0 });
    const g = await t.gen('japan-feudal', { size: 'small', seed: 12 });
    await t.sleep(12000);
    const E = Object.values(st.scene.entities);
    const pick = re => { const tk = E.find(e => e.kind === 'token' && e.pose === 'sit_floor' && e.groupId && re.test(e.groupId)); return tk ? { gid: tk.groupId, p: tk.position } : null; };
    const spots = { casa: pick(/^casa-jp/), chaya: pick(/^chaya/), dojo: (() => { const tk = E.find(e => e.kind === 'token' && e.npc?.role === 'student'); return tk ? { gid: tk.groupId, p: tk.position } : null; })() };
    const roofs = E.filter(e => e.primitive === 'roof' && Object.values(spots).some(s => s && s.gid === e.groupId)).map(e => e.id);
    if (roofs.length) await st.deleteEntities(roofs);
    window.__spots = spots;
    return { n: g.n, sitFloor: E.filter(e => e.pose === 'sit_floor').length, spots: Object.fromEntries(Object.entries(spots).map(([k, v]) => [k, !!v])), roofs: roofs.length };`);
  for (const k of ['casa', 'chaya', 'dojo']) {
    const ok = await ev(`const s = window.__spots['${k}']; if (!s) return false; window.__t.cam(s.p[0] + 3.5, 6.5, s.p[2] + 3.5, s.p[0], 0.4, s.p[2]); await window.__t.sleep(3000); return true;`);
    if (ok) await page.screenshot({ path: `${outDir}/e-feudal-${k}.png` });
  }
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  out.pass = out.made.sitFloor >= 4 && out.made.spots.casa && !out.errors.length;
  return out;
};
