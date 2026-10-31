// V5 pacote M — item 106: aparência de pinheiros e arbustos (perto e longe; dia, outono, inverno com neve).
// ORIG=1 → "antes" (arquivos originais servidos por page.route). Q=alta|ultra. Prints em <out>/look_<tag>_*.png.
import { joinAsGM } from '../lib.mjs';
import { routeOrig, setup, showcase, shot, ev, sleep } from './v5m_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const orig = await routeOrig(page);
  await joinAsGM(page, base);
  const Q = process.env.Q || 'alta', TAG = (orig ? 'antes' : 'agora') + '_' + Q;
  const out = { tag: TAG };
  await setup(page, { Q, hour: 15.5 });
  out.ids = await showcase(page);
  await sleep(3000);
  const P = (n) => `${outDir}/look_${TAG}_${n}.png`;
  await shot(page, P('perto'), [0.5, 2.0, 10.5], [-0.5, 1.6, -3]);
  await shot(page, P('arbustos'), [0.6, 1.3, 6.4], [0.6, 0.5, 2]);
  await shot(page, P('pinheiro'), [-4.5, 3.2, 3.5], [-5.5, 4.2, -4]);
  await shot(page, P('longe'), [22, 14, 26], [-1, 2, -3]);
  // contraluz (sol atrás das copas)
  await ev(page, `await window.vtt.store.updateScene(window.vtt.store.viewSceneId, { 'environment.timeOfDay': 17.6 }); return 1;`);
  await sleep(2500);
  await shot(page, P('contraluz'), [-2, 2.2, -16], [-3, 4, -3]);
  // outono
  await ev(page, `await window.vtt.store.updateScene(window.vtt.store.viewSceneId, { 'environment.timeOfDay': 14, 'nature.season': 2.15 }); return 1;`);
  await sleep(3500);
  await shot(page, P('outono'), [0.5, 2.0, 10.5], [-0.5, 1.6, -3]);
  // inverno com neve acumulada
  await ev(page, `const st = window.vtt.store; await st.updateScene(st.viewSceneId, { 'nature.season': 3.2, weather: { ...(st.scene.weather || {}), type: 'snow', intensity: 0.35, snowCover: { enabled: true, maxHeight: 0.2, accumulateMinutes: 1, startedAt: (window.vtt.socket.serverNow?.() ?? Date.now()) - 600000 } } }); return 1;`);
  await sleep(5000);
  await shot(page, P('inverno'), [0.5, 2.0, 10.5], [-0.5, 1.6, -3]);
  await shot(page, P('inverno_pinheiro'), [-4.5, 3.2, 3.5], [-5.5, 4.2, -4]);
  // inverno sem neve caindo (só a estação)
  await ev(page, `const st = window.vtt.store; await st.updateScene(st.viewSceneId, { weather: { ...(st.scene.weather || {}), type: 'clear', intensity: 0, snowCover: null } }); return 1;`);
  await sleep(4000);
  await shot(page, P('inverno_seco'), [0.5, 2.0, 10.5], [-0.5, 1.6, -3]);
  out.stats = await ev(page, `return window.vtt.nature.forest.stats();`);
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 15);
  out.pass = !out.errors.length;
  return out;
};
