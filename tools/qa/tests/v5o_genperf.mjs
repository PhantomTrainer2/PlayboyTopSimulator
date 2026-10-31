// V5-O (diagnóstico A/B): cidade pequena gerada com × sem ar-condicionado nos cômodos — tempo de criação, até as vistas
// ficarem prontas, e da troca do carro "de enfeite" antigo (mods/vehicleFix.js, que o v5f_gen confere em 9 s).
import { joinAsGM } from '../lib.mjs';
import { ev, sleep } from './v5o_lib.mjs';

export default async ({ page, base, msgs }) => {
  const out = { runs: [] };
  await joinAsGM(page, base);
  for (const noAC of [false, true, false, true]) {
    const r = await ev(page, `
      const app = window.vtt, st = app.store;
      globalThis.__vttNoAC = ${noAC};
      const ids = Object.keys(st.scene.entities); if (ids.length) await st.deleteEntities(ids);
      await new Promise(r => setTimeout(r, 1500));
      const { generateMap } = await import('/js/engine/generators.js');
      await import('/js/build/establishments.js'); await import('/js/build/church.js');
      const t0 = performance.now();
      const m = generateMap('city', { size: 'small', seed: 3 });
      const tGen = performance.now() - t0;
      for (let i = 0; i < m.entities.length; i += 300) await st.createEntities(m.entities.slice(i, i + 300));
      const tCreate = performance.now() - t0;
      const { createEntity } = await import('/js/shared/entities.js');
      await st.createEntities([createEntity('prop', { name: 'Carro', primitive: 'pack:modern-car', params: { color: '#2255aa' }, position: [0, 0.02, 0], rotation: [0, 0.5, 0], collider: 'box' })]);
      const t1 = performance.now();
      let tConv = null, worst = 0, last = performance.now();
      while (performance.now() - t1 < 15000) {
        await new Promise(r => requestAnimationFrame(r));
        const now = performance.now(); worst = Math.max(worst, now - last); last = now;
        if (!Object.values(st.scene.entities).some(e => e.primitive === 'pack:modern-car')) { tConv = now - t1; break; }
      }
      const ac = Object.values(st.scene.entities).filter(e => e.primitive === 'pack:ac-split').length;
      return { noAC: ${noAC}, ents: m.entities.length, ac, tGen: Math.round(tGen), tCreate: Math.round(tCreate), tConv: tConv && Math.round(tConv), worstFrame: Math.round(worst) };`, 120000);
    out.runs.push(r);
  }
  out.pass = out.runs.every(r => r.tConv != null);
  out.errors = msgs.filter(m => /pageerror|\[error\]/.test(m)).slice(0, 8);
  return out;
};
