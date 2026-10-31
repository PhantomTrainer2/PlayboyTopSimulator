// V5-Q1: prints das animações (boneco pintado) — urinar em pé de lado (jato até o alvo), agachada, tapando o nariz,
// tomando banho no chuveiro, vomitando, apertado; e o token de imagem comum agachado. Confere a animação de cada um.
import { joinAsGM } from '../lib.mjs';
import { ev, sleep, look, bathScene, waitFor, bathCfg, setBars } from './v5q_lib.mjs';

export default async ({ page, base, outDir }) => {
  const out = { steps: {} };
  const S = out.steps;
  await joinAsGM(page, base);
  await ev(page, `const st = window.vtt.store; await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 13, 'environment.timeSpeed': 0, weather: { type: 'none', intensity: 0 } }); return true;`);
  await bathCfg(page, { accChance: 0, stink: false, fillS: 600 });
  const id = await bathScene(page, { door: 'open', tokens: [
    { name: 'Leo', sex: 'm', at: [8, 0, 8], facing: 0 }, { name: 'Bia', sex: 'f', at: [10, 0, 8], facing: 0 },
    { name: 'Nina', sex: 'f', at: [12, 0, 8], facing: Math.PI / 2 }, { name: 'Ana', sex: 'f', at: [3.0, 0, 1.8] }, { name: 'Rui', sex: 'm', at: [14, 0, 8], facing: Math.PI / 2 },
  ] });
  const anim = n => ev(page, `return window.vtt.scenes.view('${id[n]}')?.custom?.controller?.curAnim || null;`);
  await setBars(page, [id.Leo, id.Bia], { bladder: 99 });
  await setBars(page, [id.Rui], { bladder: 93 });
  await ev(page, `const r = (t, a) => window.vtt.socket.request('bath.token', { sceneId: window.vtt.store.viewSceneId, tokenIds: [t], act: a }); await r('${id.Leo}', 'pee'); await r('${id.Bia}', 'pee'); await window.vtt.socket.request('bath.token', { sceneId: window.vtt.store.viewSceneId, tokenIds: ['${id.Nina}'], nose: true }); await r('${id.Nina}', 'vomit'); return true;`);
  await sleep(1800);
  S.anims = { leo: await anim('Leo'), bia: await anim('Bia'), nina: await anim('Nina'), rui: await anim('Rui') };
  await look(page, [8.4, 0.2, 8.4], { yaw: 90, dist: 2.6, height: 0.6, wait: 1200 });
  await page.screenshot({ path: `${outDir}/q-v-pee-stand-side.png` });
  await look(page, [10, 0, 8], { yaw: 60, dist: 2.2, height: 0.6, wait: 800 });
  await page.screenshot({ path: `${outDir}/q-v-pee-squat.png` });
  await look(page, [12, 0.4, 8], { yaw: 20, dist: 2.2, height: 0.6, wait: 800 });
  await page.screenshot({ path: `${outDir}/q-v-vomit.png` });
  await look(page, [14, 0.3, 8], { yaw: 0, dist: 2.2, height: 0.5, wait: 800 });
  await page.screenshot({ path: `${outDir}/q-v-urgent.png` });
  // nariz tapado (sem ação) e banho
  await waitFor(page, `return !window.vtt.store.entity('${id.Nina}').bath?.act;`, 10000);
  await ev(page, `await window.vtt.socket.request('bath.token', { sceneId: window.vtt.store.viewSceneId, tokenIds: ['${id.Nina}'], nose: true }); return true;`); // vomitar solta o nariz
  await sleep(1500);
  S.nose = await anim('Nina');
  await look(page, [12, 0.9, 8], { yaw: 0, dist: 1.6, height: 0.4, wait: 1200 });
  await page.screenshot({ path: `${outDir}/q-v-nose.png` });
  await ev(page, `const st = window.vtt.store; await st.updateEntity('${id.Ana}', { position: [3.45, 0.06, 0.55], facing: Math.PI / 2 }); await window.vtt.socket.request('bath.shower', { sceneId: st.viewSceneId, id: '${id.shower}', on: true }); return true;`);
  await sleep(2500);
  S.shower = await anim('Ana');
  await look(page, [3.2, 0.2, 0.9], { yaw: -50, dist: 2.0, height: 0.7, wait: 1200 });
  await page.screenshot({ path: `${outDir}/q-v-shower.png` });
  S.ok = /pee_stand/.test(S.anims.leo || '') && /pee_squat/.test(S.anims.bia || '') && /vomit/.test(S.anims.nina || '') && /~X/.test(S.anims.rui || '') && /~..N/.test(S.nose || '') && /shower/.test(S.shower || '');
  out.pass = S.ok;
  return out;
};
