// V6-F: cavalos/mula de carruagem e carroça (usam o mesmo modelo sem arreio + coalheira) — parados e andando, 3 ângulos.
import { joinAsGM } from '../lib.mjs';
import { RETRY } from './v5l_lib.mjs';
import { ev, origRoute, cam, grabCanvas, sheet } from './v6f_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const orig = !!process.env.ORIG;
  const tag = orig ? 'antes' : 'depois';
  if (orig) await origRoute(page);
  await joinAsGM(page, base);
  const ids = await ev(page, `const app = window.vtt, st = app.store; ${RETRY}
    await retry(() => st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 10.5, 'environment.timeSpeed': 0 }));
    const { createEntity } = await import('/js/shared/entities.js');
    await retry(() => st.createEntities([createEntity('prop', { name: 'Carruagem', primitive: 'veh:carriage', position: [0, 0, 0], rotation: [0, 0, 0] }), createEntity('prop', { name: 'Carroça', primitive: 'veh:cart', position: [14, 0, 0], rotation: [0, 0, 0] })]));
    const by = n => Object.values(st.scene.entities).find(e => e.name === n)?.id;
    for (let i = 0; i < 80; i++) { const ok = ['Carruagem', 'Carroça'].every(n => app.scenes.view(by(n))?.content?.userData?.veh); if (ok) break; await new Promise(r => setTimeout(r, 250)); }
    await new Promise(r => setTimeout(r, 1500));
    return { car: by('Carruagem'), cart: by('Carroça') };`, 90000);
  const rows = [];
  for (const [n, id, x, zh] of [['carruagem', ids.car, 0, 3.3], ['carroça', ids.cart, 14, 2.5]]) {
    for (const sp of [0, 2.5]) {
      await ev(page, `const h = window.vtt.scenes.view(${JSON.stringify(id)}).content.userData.veh; if (!h.parts._o) h.parts._o = h.parts.animate; h.parts.animate = S => { S.speed = ${sp}; S.near = true; S.dist = 5; return h.parts._o(S); }; await new Promise(r => setTimeout(r, 900)); return 1;`);
      const cells = [];
      for (const [lab, yaw] of [['¾', 40], ['lado', 90], ['frente', 0]]) {
        await cam(page, [x, 0, zh], { yaw, dist: 4.2, height: 1.1, tY: 1.1, wait: 500 });
        cells.push({ label: lab, b64: await grabCanvas(page) });
      }
      rows.push({ label: `${n} ${sp ? 'andando' : 'parada'}`, cells });
    }
  }
  await sheet(browser, `${outDir}/${tag}_tracao.png`, rows, { cw: 300, ch: 240 });
  const errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  return { ids, errors, pass: !errors.length && !!ids.car && !!ids.cart };
};
