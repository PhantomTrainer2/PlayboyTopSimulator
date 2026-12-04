// V8 (S3, 1.5c): oclusão fracionária. Sala 10×10 com 4 paredes, uma PORTA na parede leste e uma JANELA na norte; fonte de
// som dentro da sala; mede o corte do passa-baixas (filter.frequency) e o ganho (occ.gain) da cadeia da fonte para o
// ouvinte (a) dentro da sala, (b) fora com porta/janela fechadas, (c) fora com a porta aberta (transição suave 6–18 kHz),
// (d) fora com a janela aberta, (e) ao lado da porta aberta (o som sai pela abertura).
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const roomId = await joinAsGM(page, base);
  const out = { roomId };
  await page.mouse.click(800, 450);
  await page.waitForTimeout(1200);
  out.build = (await mainEval(page, `
    const app = window.vtt, st = app.store, A = app.audio;
    const { createEntity } = await import('/js/shared/entities.js');
    const W = (a, b) => createEntity('wall', { a, b, thickness: 0.2, height: 3 });
    const ents = [
      W([-5, -5], [5, -5]), W([5, -5], [5, -1.2]), W([5, 1.2], [5, 5]), W([5, 5], [-5, 5]), W([-5, 5], [-5, -5]),
      createEntity('door', { name: 'PortaQA', a: [5, -1.2], b: [5, 1.2], state: 'closed', height: 2.2 }),
    ];
    // a parede norte vira duas partes com um vão de janela: janela em z=-5, x de -1,5 a 1,5
    ents[0] = W([-5, -5], [-1.5, -5]); ents.push(W([1.5, -5], [5, -5]), createEntity('window', { name: 'JanelaQA', a: [-1.5, -5], b: [1.5, -5], sill: 0.9, height: 1.2 }));
    await st.createEntities(ents);
    await new Promise(r => setTimeout(r, 2500));
    A.setListener = () => {}; // o laço da câmera não mexe no ouvinte durante o teste
    A.addSpot('qa-occ', { position: [0, 1, 0], loop: true, playing: true, refDistance: 2, maxDistance: 80 });
    const d = Object.values(st.scene.entities).find(e => e.name === 'PortaQA'), w = Object.values(st.scene.entities).find(e => e.name === 'JanelaQA');
    return { segs: app.scenes.segments.length, soundSegs: app.scenes.segments.filter(s => s.sound).length, door: d?.id, win: w?.id, portals: app.scenes.soundPortals.length };
  `, 60000)).r;
  const probe = (label, pos) => `
    const A = window.vtt.audio; A._listenerPos = ${JSON.stringify(pos)};
    for (const c of A._chains) c.nextCheck = 0;
    await new Promise(r => setTimeout(r, 1300));
    const c = A._spots.get('qa-occ').chain;
    return { label: ${JSON.stringify(label)}, hz: Math.round(c.filter.frequency.value), gain: +c.occ.gain.value.toFixed(3) };`;
  const setDoor = open => `
    const app = window.vtt; await app.store.updateEntity(${JSON.stringify(out.build?.door)}, { state: ${JSON.stringify(open ? 'open' : 'closed')} });
    await new Promise(r => setTimeout(r, 1800)); return app.scenes.view(${JSON.stringify(out.build?.door)}).angle;`;
  const setWin = open => `
    const app = window.vtt; await app.store.updateEntity(${JSON.stringify(out.build?.win)}, { open: ${open} });
    await new Promise(r => setTimeout(r, 2500)); return app.scenes.view(${JSON.stringify(out.build?.win)}).openT;`;
  const R = {};
  R.dentro = (await mainEval(page, probe('dentro da sala', [3, 1, 1]))).r;
  R.foraFechada = (await mainEval(page, probe('fora, porta e janela fechadas', [12, 1, 0]))).r;
  R.foraFechadaMuro = (await mainEval(page, probe('fora, 1 parede (lado oposto)', [-12, 1, 0]))).r;
  R.angFechada = (await mainEval(page, setDoor(true))).r;
  R.foraPortaAberta = (await mainEval(page, probe('fora, porta aberta (em frente)', [12, 1, 0]))).r;
  R.ladoPortaAberta = (await mainEval(page, probe('fora, diagonal à porta aberta (pelo vão)', [9, 1, 5.5]))).r;
  R.longeSemVao = (await mainEval(page, probe('fora, nos fundos (paredes)', [-12, 1, 0]))).r;
  await mainEval(page, setDoor(false));
  R.foraFechada2 = (await mainEval(page, probe('fora, porta fechada de novo', [12, 1, 0]))).r;
  R.janelaFechada = (await mainEval(page, probe('fora ao norte, janela fechada', [0, 1, -12]))).r;
  R.angJanela = (await mainEval(page, setWin(true))).r;
  R.janelaAberta = (await mainEval(page, probe('fora ao norte, janela aberta', [0, 1, -12]))).r;
  out.R = R;
  await mainEval(page, `window.vtt.audio.removeSpot('qa-occ'); return 1;`);
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  const hz = k => R[k]?.hz;
  out.pass = !!out.build?.door && out.build.soundSegs >= 7
    && hz('dentro') >= 19000
    && hz('foraFechada') >= 450 && hz('foraFechada') <= 900
    && hz('foraFechadaMuro') <= 800
    && R.angFechada > 0.9 && hz('foraPortaAberta') >= 6000 && hz('foraPortaAberta') <= 19000
    && hz('ladoPortaAberta') > 1500
    && hz('foraFechada2') >= 450 && hz('foraFechada2') <= 900
    && hz('janelaFechada') <= 900 && R.angJanela > 0.9 && hz('janelaAberta') >= 2500
    && R.foraPortaAberta.gain > R.foraFechada.gain * 1.8
    && !out.errors.length;
  return out;
};
