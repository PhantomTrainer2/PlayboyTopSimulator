// V6-F: custo das montarias antes × depois (ORIG=1 serve o mounts.js de antes). Mede:
//  - construção da malha na página (cache frio: módulo novo com ?v=), perto + malha de longe, por espécie;
//  - triângulos perto/longe e desenhos (malhas visíveis) de cada montaria;
//  - trava ao surgir: pior quadro e programas de shader novos ao criar a 1ª montaria da sessão e depois uma de cada
//    espécie (objeto de verdade, como o mestre faz). Q=ultra para o preset ultra.
import { joinAsGM } from '../lib.mjs';
import { ev, origRoute } from './v6f_lib.mjs';

const LIST = [['horse', 'mount:horse'], ['donkey', 'mount:donkey'], ['camel', 'mount:camel'], ['wolf', 'mount:wolf'], ['bear', 'mount:bear'], ['elephant', 'mount:elephant'], ['mammoth', 'mount:psychic-elephant']];
export default async ({ page, base, msgs }) => {
  const orig = !!process.env.ORIG;
  if (orig) await origRoute(page);
  await joinAsGM(page, base);
  const out = { tag: orig ? 'antes' : 'depois', q: process.env.Q || 'padrão' };
  await ev(page, `const app = window.vtt;
    ${process.env.Q ? `const R = await import('/js/engine/renderer.js'); app.engine.applyGraphics({ ...app.engine.settings, ...R.QUALITY_PRESETS[${JSON.stringify(process.env.Q)}], preset: ${JSON.stringify(process.env.Q)} });` : ''}
    await new Promise(r => setTimeout(r, 10000)); return 1;`, 60000);
  // trava ao surgir (antes de qualquer outra coisa usar o módulo das montarias)
  out.spawn = [];
  let x = -18;
  for (const [sp, prim] of LIST) {
    x += 6;
    const r = await ev(page, `
      const app = window.vtt, st = app.store;
      const { createEntity } = await import('/js/shared/entities.js');
      const p0 = app.engine.renderer.info.programs.length;
      const ts = []; let last = performance.now(), stop = false;
      const loop = () => { const n = performance.now(); ts.push(n - last); last = n; if (!stop) requestAnimationFrame(loop); };
      requestAnimationFrame(loop);
      await new Promise(r => setTimeout(r, 1000));
      const before = ts.length;
      await st.createEntities([createEntity('prop', { name: 'P ${sp}', primitive: '${prim}', position: [${x}, 0, -6], rotation: [0, 0, 0] })]);
      await new Promise(r => setTimeout(r, 3500));
      stop = true;
      const pre = ts.slice(2, before), post = ts.slice(before);
      const mx = a => Math.round(Math.max(...a));
      return { sp: '${sp}', preMax: mx(pre), postMax: mx(post), slow: post.filter(x => x > 100).length, newPrograms: app.engine.renderer.info.programs.length - p0 };`, 90000);
    out.spawn.push(r);
  }
  // triângulos e desenhos por montaria (objetos criados acima)
  out.mesh = await ev(page, `const app = window.vtt, st = app.store, res = {};
    for (const e of Object.values(st.scene.entities)) if (e.name?.startsWith('P ')) {
      const v = app.scenes.view(e.id); let near = 0, far = 0, meshes = 0; const mats = new Set();
      v?.content?.traverse(m => { if (m.isMesh && m.geometry) { const c = (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3; if (m.visible) { near += c; meshes++; } else far += c; mats.add(m.material?.uuid); } });
      res[e.name.slice(2)] = { tris: Math.round(near), far: Math.round(far), meshes, mats: mats.size };
    }
    return res;`);
  // construção (cache frio, módulo novo)
  out.build = await ev(page, `const M = await import('/js/vehicles/mounts.js?v=' + Date.now() + Math.random());
    const P = { horse: { coat: 'baio', tack: 'medieval' }, donkey: {}, camel: {}, wolf: {}, bear: {}, elephant: {}, mammoth: { coat: 'mamute', tack: 'nenhum' } };
    const res = {};
    for (const sp of Object.keys(P)) { const t0 = performance.now(); M.buildMount(sp, P[sp]); res[sp] = +(performance.now() - t0).toFixed(1); }
    return res;`, 60000);
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  out.pass = !out.errors.length && out.spawn.every(s => s.postMax != null);
  return out;
};
