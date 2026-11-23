// V8 W2 D6 — mensagens de queda ao gerar hospital/escola/igreja. Grava todo texto de chat com "caiu de" durante a
// geração e conta NPCs com y acima do solo (surfaceHeightAt). Env: TYPE, SIZE, SEED, STYLE.
// pass = zero mensagens "caiu de" e zero NPC no ar.
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const SIZE = process.env.SIZE || 'medium';
  const TYPE = process.env.TYPE || 'hospital';
  const SEED = Number(process.env.SEED || 4);
  const r = await mainEval(page, `
    const f = window.__f, app = window.vtt, st = app.store;
    window.__fallLog = [];
    const origChat = app.postChat;
    app.postChat = function (m) { try { if (/caiu de/.test(m?.text || '')) window.__fallLog.push(m.text); } catch {} return origChat.call(this, m); };
    await f.clear();
    await f.gen(${JSON.stringify(TYPE)}, { size: ${JSON.stringify(SIZE)}, seed: ${SEED}, style: ${JSON.stringify(process.env.STYLE || 'modern')} });
    await f.ready(60000); await f.frames(120);
    const ents = Object.values(st.scene.entities);
    const npcs = ents.filter(e => e.kind === 'token' && e.npc);
    const air = [];
    for (const e of npcs) {
      const v = app.scenes.view(e.id);
      const g = app.scenes.surfaceHeightAt(e.position[0], e.position[2], e.position[1] + 0.5, e.id);
      if (v && v.displayPos.y - g > 0.35) air.push({ id: e.id, name: e.name, role: e.npc.role, L: e.level || 0, y: e.position[1], dy: +v.displayPos.y.toFixed(2), g: +Number(g).toFixed(2) });
    }
    const falls = window.__fallLog.slice();
    return { n: npcs.length, falls, air: air.slice(0, 10), airN: air.length, levels: [...new Set(npcs.map(e => e.level || 0))] };
  `, 300000);
  const errs = msgs.filter(m => /pageerror/.test(m)).slice(0, 5);
  if (!r.ok) return { pass: false, type: TYPE, size: SIZE, seed: SEED, genError: String(r.e).slice(0, 400), errs };
  const pass = r.r.falls.length === 0 && r.r.airN === 0 && errs.length === 0;
  return { pass, type: TYPE, size: SIZE, seed: SEED, ...r.r, errs };
};
