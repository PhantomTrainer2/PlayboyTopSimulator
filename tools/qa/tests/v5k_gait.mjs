// V5-K (99): estilos de andar (delicado, feminino, rebolando, bruto, desengonçado, elegante, com postura, cansado,
// gingado). Medidas objetivas pelo esqueleto do desenho (unidades de altura do corpo, ciclo inteiro) para andar e
// correr: balanço do quadril, largura do passo, amplitude dos braços, braços afastados do corpo, sobe-e-desce,
// comprimento da passada, inclinação do tronco. No app: boneco/PNG andando e correndo com o estilo (quadro pintado)
// e o token comum balançando mais "rebolando" que normal. Prints de frente e de lado no meio da caminhada.
import { joinAsGM } from '../lib.mjs';
import { ev, setup, look, anims, sleep } from './v5k_lib.mjs';

const STYLES = ['', 'delicate', 'feminine', 'swagger', 'brute', 'clumsy', 'elegant', 'upright', 'tired', 'cool'];

export default async ({ page, base, outDir, msgs }) => {
  const out = {};
  await joinAsGM(page, base);
  // ---- medidas
  out.metrics = await ev(page, `const C = window.vtt.characters, res = {};
    const rng = a => Math.max(...a) - Math.min(...a), mean = a => a.reduce((x, y) => x + y, 0) / a.length;
    for (const base of ['walk', 'run']) for (const s of ${JSON.stringify(STYLES)}) {
      const name = s ? base + '_' + s : base, J = [];
      for (let i = 0; i < 24; i++) J.push(C.sampleJoints(name, i / 24));
      res[name] = {
        hipSway: +rng(J.map(j => j.hip[0])).toFixed(3),
        width: +mean(J.map(j => Math.abs(j.legL.ankle[0] - j.legR.ankle[0]))).toFixed(3),
        armSwing: +mean([rng(J.map(j => j.armL.hand[2])), rng(J.map(j => j.armR.hand[2]))]).toFixed(3),
        armOut: +mean(J.map(j => (j.armL.hand[0] - j.armL.shoulder[0]) - (j.armR.hand[0] - j.armR.shoulder[0]))).toFixed(3),
        bob: +rng(J.map(j => j.hip[1])).toFixed(3),
        stride: +rng(J.map(j => j.legL.ankle[2] - j.legR.ankle[2])).toFixed(3),
        lean: +mean(J.map(j => j.neck[2] - j.hip[2])).toFixed(3),
        headBob: +rng(J.map(j => j.head[1] - j.chest[1])).toFixed(3),
      };
    }
    return res;`);
  const M = out.metrics, N = M.walk, R = M.run;
  const diff = (a, b) => Object.keys(a).filter(k => Math.abs(a[k] - b[k]) > Math.max(0.006, Math.abs(b[k]) * 0.25));
  out.diffWalk = Object.fromEntries(STYLES.slice(1).map(s => [s, diff(M['walk_' + s], N)]));
  out.diffRun = Object.fromEntries(STYLES.slice(1).map(s => [s, diff(M['run_' + s], R)]));
  out.checks = {
    swaggerHips: M.walk_swagger.hipSway > N.hipSway * 1.8,
    feminineLine: M.walk_feminine.width < N.width * 0.5,
    bruteWide: M.walk_brute.width > N.width * 1.5 && M.walk_brute.armOut > N.armOut + 0.03,
    elegantSmooth: M.walk_elegant.bob < N.bob && M.walk_elegant.stride > N.stride,
    tiredLean: M.walk_tired.lean > N.lean + 0.02 && M.walk_tired.armSwing < N.armSwing,
    clumsyFlail: M.walk_clumsy.armSwing > N.armSwing * 1.3,
    delicateShort: M.walk_delicate.stride < N.stride * 0.85,
    uprightArms: M.walk_upright.armSwing > N.armSwing && M.walk_upright.lean < N.lean,
    coolBounce: M.walk_cool.bob > N.bob * 1.5,
  };
  // ---- no app
  const S = await setup(page, { tree: null, wallZ: -8, tokens: [
    { name: 'Rebola', kind: 'doll', at: [-6, 0, 0] }, { name: 'Bruto', kind: 'doll', at: [-6, 0, 1.6] }, { name: 'Elegante', kind: 'doll', at: [-6, 0, 3.2] },
    { name: 'Png', kind: 'png', at: [-6, 0, -1.6] }, { name: 'ImgNormal', kind: 'image', at: [-6, 0, -3.4] }, { name: 'ImgRebola', kind: 'image', at: [-6, 0, -5] },
  ] });
  const ids = S.ids;
  await ev(page, `const so = window.vtt.social, I = ${JSON.stringify(ids)};
    await so.setWalkStyle([I.Rebola, I.ImgRebola], 'swagger'); await so.setWalkStyle([I.Bruto, I.Png], 'brute'); await so.setWalkStyle([I.Elegante], 'elegant'); return 1;`);
  await sleep(800);
  // anda devagar (passos de 0,25 m) em +X; mede a animação e o balanço do token comum no meio
  const walk = (dist, step, ms) => ev(page, `const app = window.vtt, I = ${JSON.stringify(ids)}, rolls = { n: [0, 0], r: [0, 0] };
    const start = {}; for (const [k, id] of Object.entries(I)) start[k] = app.store.entity(id).position.slice();
    let seen = {};
    for (let i = 1; i * ${step} <= ${dist}; i++) {
      for (const [k, id] of Object.entries(I)) { const p = start[k]; app.store.moveToken(id, [p[0] + i * ${step}, 0, p[2]], 0); }
      await new Promise(r => setTimeout(r, ${ms}));
      const fx = k => app.scenes.view(I[k]).act?.socFx?.roll || 0;
      rolls.n = [Math.min(rolls.n[0], fx('ImgNormal')), Math.max(rolls.n[1], fx('ImgNormal'))];
      rolls.r = [Math.min(rolls.r[0], fx('ImgRebola')), Math.max(rolls.r[1], fx('ImgRebola'))];
      if (i === 6) for (const k of ['Rebola', 'Bruto', 'Elegante', 'Png']) seen[k] = app.scenes.view(I[k]).custom?.controller?.curAnim;
    }
    return { seen, rollNormal: +(rolls.n[1] - rolls.n[0]).toFixed(3), rollSwagger: +(rolls.r[1] - rolls.r[0]).toFixed(3) };`, 120000);
  await look(page, [-3.5, 0, -0.5], { yaw: 90, dist: 11, height: 1.0, wait: 200 });
  const shot = (async () => { await sleep(1400); await page.screenshot({ path: `${outDir}/gait-front.png` }); })();
  out.walk = await walk(5, 0.22, 110);
  await shot;
  await look(page, [-0.5, 0, -0.5], { yaw: 18, dist: 12, height: 2.6, wait: 200 });
  const shot2 = (async () => { await sleep(1400); await page.screenshot({ path: `${outDir}/gait-side.png` }); })();
  out.walk2 = await walk(4, 0.22, 110);
  await shot2;
  // correr com o estilo (modo de andar "correr")
  await ev(page, `const I = ${JSON.stringify(ids)}; for (const id of [I.Rebola, I.Bruto, I.Png]) await window.vtt.actions.setGait(id, 'run'); return 1;`);
  await sleep(500);
  out.run = await ev(page, `const app = window.vtt, I = ${JSON.stringify(ids)}; const seen = {};
    for (let i = 1; i <= 12; i++) { for (const k of ['Rebola', 'Bruto', 'Png']) { const p = app.store.entity(I[k]).position; app.store.moveToken(I[k], [p[0] - 0.6, 0, p[2]], Math.PI); }
      await new Promise(r => setTimeout(r, 110)); if (i === 8) for (const k of ['Rebola', 'Bruto', 'Png']) seen[k] = app.scenes.view(I[k]).custom?.controller?.curAnim; }
    return seen;`, 60000);
  out.pageErrors = msgs.filter(m => /pageerror/.test(m));
  out.pass = Object.values(out.checks).every(Boolean) && Object.values(out.diffWalk).every(d => d.length >= 1) && Object.values(out.diffRun).every(d => d.length >= 1)
    && out.walk.seen.Rebola === 'walk_swagger' && out.walk.seen.Bruto === 'walk_brute' && out.walk.seen.Elegante === 'walk_elegant' && (!S.puppetOk || out.walk.seen.Png === 'walk_brute')
    && out.walk.rollSwagger > out.walk.rollNormal + 0.08
    && out.run.Rebola === 'run_swagger' && out.run.Bruto === 'run_brute' && (!S.puppetOk || out.run.Png === 'run_brute')
    && !out.pageErrors.length;
  return out;
};
