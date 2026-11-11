import { joinAsGM } from '../lib.mjs';
import { ev, arena, sleep, req } from './v5r_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await req(page, 'room.settings', { changes: { 'gore.glory': true, 'gore.master': true } });
  const S = await arena(page, { tokens: [{ name: 'Heroi', kind: 'doll', at: [0, 0, 0], facing: 0, hp: 30 }, { name: 'Alvo', kind: 'doll', at: [1.2, 0, 0], facing: Math.PI, hp: 4, hostile: true }] });
  const I = S.ids;
  await ev(page, `window.vtt.interaction.select([${JSON.stringify(I.Heroi)}]); return 1;`);
  await sleep(300);
  return await ev(page, `const app = window.vtt, st = app.store, e = st.entity(${JSON.stringify(I.Alvo)});
    const cfg = (st.state?.settings || {}).gore;
    const sel = (app.interaction?.selectedEntities?.() || []);
    const sel2 = (app.interaction?.selectedEntities?.() || []).filter(x => x.kind === "token" && x.id !== e.id); const A2 = sel2.find(x => st.isGM || st.ownsEntity(x)); const outs = app.contextMenuProviders.map((fn, i) => { try { const r = fn({ entity: e, point: null }) || []; return r.length ? [i, r.map(x => x.label || x.header)] : null; } catch (err) { return [i, "ERR " + err.message]; } }).filter(Boolean); return { outs, A2: A2 && A2.name, kindE: e.kind, cfgG: !!cfg?.glory, cfgM: cfg?.master, cfg, glory: e.glory, ko: e.ko, dead: app.scenes.isDead(e), selN: sel.length, selKinds: sel.map(x => x.kind + ':' + x.name), isGM: st.isGM, hasOwn: typeof st.ownsEntity, provN: app.contextMenuProviders.length, hasInter: !!app.interaction };`);
};
