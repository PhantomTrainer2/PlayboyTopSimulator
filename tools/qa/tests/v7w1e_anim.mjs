// V7 W1e (item 3) — animações do supermercado: repositor com caixas (svc_restock) e freguês da fila do caixa com
// cesta (svc_basket). Confere o mapeamento pelo hook de social (app.social.animFor) e tira foto de perto dos dois.
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const g = await mainEval(page, `
    const f = window.__f, st = window.vtt.store, app = window.vtt;
    await f.clear();
    await f.gen('market-big', { size: 'large', seed: 5, style: 'modern', culture: 'italian' });
    await f.hideRoofs(true);
    const roof = Object.values(st.scene.entities).find(e => e.roof);
    const rv = roof && app.scenes.view(roof.id); if (rv?.root) rv.root.visible = false;
    await f.ready(60000); await f.frames(30);
    const ents = Object.values(st.scene.entities);
    const r = ents.find(e => e.kind === 'token' && e.npc?.role === 'restocker');
    const q = ents.find(e => e.kind === 'token' && e.queue === true);
    const anim = e => { const v = app.scenes.view(e.id); const o = app.social?.animFor?.(v, e); return o?.anim || null; };
    return { hasSocial: !!app.social, restocker: r ? { id: r.id, pos: r.position, rot: r.facing, anim: anim(r) } : null, queue: q ? { id: q.id, pos: q.position, rot: q.facing, anim: anim(q) } : null, queues: ents.filter(e => e.kind === 'token' && e.queue === true).length };
  `, 240000);
  const d = g.r;
  const near = async (name, e, side) => {
    const [x, , z] = e.pos, rot = e.rot || 0;
    // câmera à frente do boneco (olhando para ele), 1,9 m, altura 1,5 m; "side" tira um pouco do ângulo
    const fx = Math.sin(rot), fz = Math.cos(rot);
    const cx = x + fx * 1.9 + side * fz * 0.4, cz = z + fz * 1.9 - side * fx * 0.4;
    await mainEval(page, `const f = window.__f; f.cam(${cx}, 1.5, ${cz}, ${x}, 1.0, ${z}); await f.frames(40); return 1;`);
    await page.screenshot({ path: `${outDir}/${name}.png` });
  };
  const shots = [];
  if (d.restocker) { await near('v7w1e_repositor', d.restocker, 1); shots.push('v7w1e_repositor'); }
  if (d.queue) { await near('v7w1e_fila', d.queue, -1); shots.push('v7w1e_fila'); }
  const pass = !!d.restocker && !!d.queue && d.restocker.anim === 'svc_restock' && d.queue.anim === 'svc_basket';
  return { pass, restocker: d.restocker?.anim ?? null, queue: d.queue?.anim ?? null, queues: d.queues, hasSocial: d.hasSocial, shots };
};
