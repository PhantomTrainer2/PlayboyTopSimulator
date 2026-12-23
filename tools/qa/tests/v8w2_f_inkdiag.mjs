// V8-W2 F: diagnóstico do rastro de tinta nas armas 3D (katana/naginata/nodachi): o que a fita vê em cada quadro.
import { joinAsGM } from '../lib.mjs';
import { ev, look, sleep } from './v5l_lib.mjs';
export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  const ids = await ev(page, `
    const app = window.vtt, st = app.store, C = app.characters;
    const { QUALITY_PRESETS } = await import('/js/engine/renderer.js');
    await app.applyGraphics({ ...QUALITY_PRESETS['ultra'], preset: 'ultra' });
    const { createEntity } = await import('/js/shared/entities.js');
    const R = C.DEFAULT_RECIPE, f = Math.PI / 2;
    const doll = (name, x) => createEntity('token', { name, position: [x, 0, 0], facing: f, media: C.media(R), size: C.tokenSize(R), collider: { radius: 0.25, height: 1.7 } });
    const list = [doll('Katana', -4.5), doll('Nodachi', 1.5), doll('Naginata', -1.5)];
    for (const [i, x] of [-4.5, -1.5, 1.5].entries()) list.push(createEntity('token', { name: 'Alvo' + i, position: [x, 0, 1.6], facing: -f }));
    await st.createEntities(list);
    await new Promise(r => setTimeout(r, 1500));
    const by = n => Object.values(st.scene.entities).find(e => e.kind === 'token' && e.name === n)?.id || null;
    const ids = {}; for (const n of ['Katana', 'Nodachi', 'Naginata', 'Alvo0', 'Alvo1', 'Alvo2']) ids[n] = by(n);
    await app.arms.equip(ids.Katana, 'tpl:katana'); await app.arms.equip(ids.Nodachi, 'tpl:nodachi'); await app.arms.equip(ids.Naginata, 'tpl:naginata');
    await new Promise(r => setTimeout(r, 3000));
    return ids;`, 120000);
  await look(page, [-1.5, 0, 0.6], { yaw: 0, dist: 11, height: 2.4, wait: 1500 });
  const out = {};
  for (const [who, tgt] of [['Katana', 'Alvo0'], ['Nodachi', 'Alvo1'], ['Naginata', 'Alvo2']]) {
    out[who] = await ev(page, `
      const app = window.vtt, I = app.inkTrails, log = []; const s0 = { ...I.stats };
      const p = app.arms.attackTarget(${JSON.stringify(ids[who])}, ${JSON.stringify(ids[tgt])}, { noDamage: true, style: 'slash' });
      const t0 = performance.now();
      await new Promise(res => { const f = () => {
        const s = I.active.find(a => a.tokenId === ${JSON.stringify(ids[who])});
        const v = app.scenes.view(${JSON.stringify(ids[who])}), H = v?.custom?.controller?._hf;
        log.push([Math.round(performance.now() - t0), s ? s.r.n : -1, H ? H.anim + ':' + H.frame : '-', s ? (s.blade ? 'b' : '') + (s.synth ? 'syn' : '') : '', I.active.length]);
        if (performance.now() - t0 < 1500) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
      await p;
      const d = {}; for (const k in I.stats) d[k] = I.stats[k] - s0[k];
      return { d, log: log.filter((x, i) => i % 2 === 0 || x[1] >= 0).slice(0, 60) };`, 60000);
  }
  return out;
};
