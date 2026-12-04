// V8 (S3, 1.5b): a música da boate sai das caixas de som (fonte espacial de música de área): volume pela distância do
// "ouvido", ZERO fora do raio. Antes ligava direto no barramento de música e tocava no mapa inteiro.
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const roomId = await joinAsGM(page, base);
  const out = { roomId };
  await page.mouse.click(800, 450);
  await page.waitForTimeout(1200);
  out.build = (await mainEval(page, `
    const app = window.vtt, st = app.store, A = app.audio;
    await A.unlock();
    const { createEntity } = await import('/js/shared/entities.js');
    await st.createEntities([createEntity('prop', { name: 'CaixaQA', primitive: 'pack:club-speaker', position: [0, 0, 0] }), createEntity('prop', { name: 'PistaQA', primitive: 'pack:dance-floor', position: [3, 0, 0] })]);
    await new Promise(r => setTimeout(r, 2000));
    await app.places.show.set({ on: true, mode: 'balada' });
    await new Promise(r => setTimeout(r, 1500));
    A.setEar = () => {};
    const s = app.places.music.state();
    return { state: s, ctx: A.ctx.state, show: app.places.show.state().on, props: Object.values(st.scene.entities).filter(e => String(e.primitive).startsWith('pack:')).length };
  `, 60000)).r;
  const probe = (label, ear) => `
    const A = window.vtt.audio; A._earPos = ${JSON.stringify(ear)};
    for (const c of A._chains) c.nextCheck = 0;
    await new Promise(r => setTimeout(r, 1500));
    const c = [...A._chains].find(c => c.busName === 'music' && c.area && c.position);
    return c ? { label: ${JSON.stringify(label)}, gain: +c.occ.gain.value.toFixed(3), presence: +c.presence.toFixed(3), pos: c.position.map(n => +n.toFixed(1)) } : { label: ${JSON.stringify(label)}, none: true };`;
  const R = {};
  R.perto = (await mainEval(page, probe('perto das caixas (2 m)', [2, 1.6, 2]))).r;
  R.meio = (await mainEval(page, probe('a 15 m', [15, 1.6, 0]))).r;
  R.longe = (await mainEval(page, probe('a 60 m', [60, 1.6, 0]))).r;
  R.muitoLonge = (await mainEval(page, probe('a 200 m', [200, 1.6, 150]))).r;
  R.volta = (await mainEval(page, probe('de volta perto', [1, 1.6, 1]))).r;
  out.R = R;
  out.state = (await mainEval(page, `return window.vtt.places.music.state();`)).r;
  await mainEval(page, `await window.vtt.places.show.set({ on: false }); return 1;`);
  await page.waitForTimeout(2200);
  out.after = (await mainEval(page, `const A = window.vtt.audio; return { st: window.vtt.places.music.state(), musicChains: [...A._chains].filter(c => c.busName === 'music' && c.area).length };`)).r;
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  out.pass = out.build?.state?.playing === true && out.build.state.spatial === true
    && R.perto?.gain > 0.5 && R.meio?.gain < R.perto?.gain && R.longe?.gain === 0 && R.muitoLonge?.gain === 0 && R.volta?.gain > 0.5
    && out.after?.st?.playing === false && out.after.musicChains === 0 && !out.errors.length;
  return out;
};
