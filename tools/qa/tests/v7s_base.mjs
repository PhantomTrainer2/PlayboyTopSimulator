// V7-S: retrato do estado atual (antes/depois) — lanterna do token à noite (boneco, imagem comum) vista de lado e em
// 3ª pessoa, e o sangue de um golpe de espada (no meio do jato e depois). Só prints + números (onde sai o facho).
// Prints: s-base-lantern-side.png, s-base-lantern-tp.png, s-base-blood-mid.png, s-base-blood-after.png
import { joinAsGM } from '../lib.mjs';
import { ev, arena, look, sleep } from './v5r_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const out = {};
  await joinAsGM(page, base);
  const S = await arena(page, {
    tokens: [
      { name: 'Lanterna', kind: 'doll', at: [-2, 0, 0], facing: 0, hp: 30 },
      { name: 'Imagem', kind: 'image', at: [-2, 0, 2.5], facing: 0, hp: 30 },
      { name: 'Espadachim', kind: 'doll', at: [2, 0, 0], facing: 0, hp: 30 },
      { name: 'Alvo', kind: 'doll', at: [3.2, 0, 0], facing: Math.PI, hp: 300 },
    ],
  });
  const I = S.ids;
  out.ids = I;
  await ev(page, `
    const app = window.vtt, st = app.store;
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 22.5, 'environment.timeSpeed': 0 });
    const g = { on: true, onAt: Date.now(), battery: 1, life: 600, range: 14, angle: 0.45, mount: 'hand_r', durability: 10, color: '#fff2d6' };
    await st.updateEntity(${JSON.stringify(I.Lanterna)}, { gear: { flashlight: g } });
    await st.updateEntity(${JSON.stringify(I.Imagem)}, { gear: { flashlight: g } });
    await app.arms.equip(${JSON.stringify(I.Espadachim)}, 'tpl:espada');
    return 1;`);
  await sleep(4000);
  const where = async () => ev(page, `
    const app = window.vtt, rigs = app.items?.gear?.rigs || app.inventory?.gear?.rigs || null;
    const res = {};
    for (const [k, id] of Object.entries(${JSON.stringify({ Lanterna: I.Lanterna, Imagem: I.Imagem })})) {
      const v = app.scenes.view(id);
      let L = null;
      app.engine.scene.traverse(o => { if (o.isSpotLight && o.name === 'lanterna:' + id) L = o; });
      res[k] = L ? { y: +(L.position.y - v.displayPos.y).toFixed(2), h: v.e.size?.[1], fwd: +Math.hypot(L.position.x - v.displayPos.x, L.position.z - v.displayPos.z).toFixed(2) } : null;
    }
    return res;`);
  out.light = await where();
  await look(page, [-2, 0, 1.2], { yaw: 90, dist: 5, height: 0.9, wait: 2500 });
  await page.screenshot({ path: `${outDir}/s-base-lantern-side.png` });
  await ev(page, `const app = window.vtt; app.cameras.setMode('follow', { view: app.scenes.view(${JSON.stringify(I.Lanterna)}) }); await new Promise(r => setTimeout(r, 1500)); return 1;`);
  await page.screenshot({ path: `${outDir}/s-base-lantern-tp.png` });
  // sangue: golpe lateral de verdade
  await look(page, [3, 0, 0], { yaw: 10, dist: 4.2, height: 1.2, wait: 1200 });
  await ev(page, `window.vtt.arms.attackTarget(${JSON.stringify(I.Espadachim)}, ${JSON.stringify(I.Alvo)}, { style: 'slash', formula: '2', visibleRoll: false, approach: false }); return 1;`, 30000);
  await sleep(430);
  await page.screenshot({ path: `${outDir}/s-base-blood-mid.png` });
  await sleep(260);
  await page.screenshot({ path: `${outDir}/s-base-blood-mid2.png` });
  await sleep(2500);
  await page.screenshot({ path: `${outDir}/s-base-blood-after.png` });
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  out.pass = !out.errors.length;
  return out;
};
