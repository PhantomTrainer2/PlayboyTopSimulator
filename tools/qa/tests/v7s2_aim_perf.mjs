// V7-S2 (item 2): custo da mira no quadro. Três tokens de boneco (um com lanterna e pistola, dois parados) numa arena;
// a câmera vai para 3ª pessoa seguindo o token de mira e o mouse anda em CÍRCULOS (ritmo de quem mira com o mouse).
// Duas fases: Y LIGADO (mira ativa: o corpo/braço acompanha o mouse) e Y DESLIGADO (mouse só gira a câmera).
// Mede: pior quadro e p95 (ms), quadros pintados (worker + principal), misses, fila máxima e códigos de mira distintos
// trocados por segundo. O pior quadro é o que o jogador sente; a fila mostra se a pintura está atrasando.
// Env: CIRC_MS (duração de cada fase, padrão 6000), RADIUS (px, padrão 110).
import { mainEval, joinAsGM } from '../lib.mjs';
import { ev, arena, look, sleep } from './v5r_lib.mjs';

export default async ({ page, base, outDir }) => {
  const out = {};
  await joinAsGM(page, base);
  const S = await arena(page, {
    tokens: [
      { name: 'Mirando', kind: 'doll', at: [0, 0, 0], facing: -Math.PI / 2, hp: 30 },
      { name: 'Parado A', kind: 'doll', at: [-3, 0, 2], facing: Math.PI / 2, hp: 30 },
      { name: 'Parado B', kind: 'doll', at: [3, 0, 2], facing: Math.PI / 2, hp: 30 },
    ],
  });
  const I = S.ids;
  await ev(page, `
    const app = window.vtt, st = app.store;
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 22.5, 'environment.timeSpeed': 0 });
    const g = { on: true, onAt: Date.now(), battery: 1, life: 600, range: 14, angle: 0.45, mount: 'hand_r', durability: 10, color: '#fff2d6' };
    await st.updateEntity(${JSON.stringify(I.Mirando)}, { gear: { flashlight: g } });
    await app.arms.equip(${JSON.stringify(I.Mirando)}, 'tpl:pistola');
    return 1;`);
  await sleep(4000);
  await look(page, [0, 0, 0], { yaw: 60, dist: 4.2, height: 1.0, wait: 1500 });
  await ev(page, `const app = window.vtt; app.cameras.setMode('follow', { view: app.scenes.view(${JSON.stringify(I.Mirando)}) }); await new Promise(r => setTimeout(r, 900)); return 1;`);
  const box = await page.evaluate(() => { const r = document.querySelector('.scene-canvas')?.getBoundingClientRect(); return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : { x: 600, y: 400 }; });
  const CIRC = +(process.env.CIRC_MS || 6000), R = +(process.env.RADIUS || 260);

  // medição: frames do navegador + contadores do serviço de quadros, enquanto o mouse faz o círculo
  const phase = async label => {
    await ev(page, `
      const D = await import('/js/characters/dollMedia.js'); const svc = D.service();
      window.__pf = { ts: [], st0: { ...svc.stats }, q: 0, codes: new Set(), last: '' };
      const v = window.vtt.scenes.view(${JSON.stringify(I.Mirando)});
      const tick = () => { const n = performance.now(); window.__pf.ts.push(n - (window.__pf.t || n)); window.__pf.t = n; const c = v?.custom?.controller?._hf?.aim || ''; if (c !== window.__pf.last) { window.__pf.codes.add(c); window.__pf.last = c; } window.__pf.q = Math.max(window.__pf.q, svc.queue.length); if (window.__pf.run) requestAnimationFrame(tick); };
      window.__pf.run = true; requestAnimationFrame(tick); return 1;`);
    // PROF=1: perfil de CPU (CDP) da fase — diz quais funções ocupam o quadro pior
    let cdp = null;
    if (process.env.PROF) { cdp = await page.context().newCDPSession(page); await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start'); }
    const t0 = Date.now();
    let k = 0;
    while (Date.now() - t0 < CIRC) {
      const a = (k++ / 14) * Math.PI * 2; // ~14 passos por volta
      await page.mouse.move(box.x + Math.cos(a) * R, box.y + Math.sin(a) * R);
      await sleep(40);
    }
    if (cdp) { const { profile } = await cdp.send('Profiler.stop'); const fs = await import('node:fs'); fs.writeFileSync(`${outDir}/aimprof-${label.replace(/\W+/g, '_')}.cpuprofile`, JSON.stringify(profile)); }
    const r = await ev(page, `
      const D = await import('/js/characters/dollMedia.js'); const svc = D.service();
      const P = window.__pf; P.run = false;
      const ts = P.ts.slice(5).sort((a, b) => a - b);
      const pct = p => +ts[Math.min(ts.length - 1, Math.floor(ts.length * p))].toFixed(1);
      const s1 = svc.stats, s0 = P.st0;
      const painted = (s1.painted - s0.painted) + (s1.mainPainted - s0.mainPainted);
      return { label: ${JSON.stringify(label)}, frames: ts.length, worst: +ts[ts.length - 1].toFixed(1), p95: pct(0.95), median: pct(0.5),
        painted, mainPainted: s1.mainPainted - s0.mainPainted, misses: s1.misses - s0.misses, maxQueue: P.q, codesSeen: P.codes.size,
        paintMsAvg: painted ? +(((s1.paintMs - s0.paintMs)) / painted).toFixed(2) : 0 };`, 60000);
    return r.r || r;
  };

  // Y desligado: primeiro com a mira desligada (o mouse só gira a câmera)
  await page.keyboard.press('Escape'); await sleep(400);
  out.yOff = await phase('Y desligado');
  // Y ligado: mira ativa (tecla Y, modo "aperta e solta")
  await page.mouse.click(box.x, box.y); await sleep(200);
  await page.keyboard.press('KeyY'); await sleep(700);
  out.engaged = await ev(page, `return { active: !!window.vtt.aim?.active, engaged: !!window.vtt.aim?.engaged };`);
  out.yOn = await phase('Y ligado');
  await page.screenshot({ path: `${outDir}/v7s2-aim-perf.png` });
  out.pass = !!out.engaged.active && out.yOn.frames > 50 && out.yOn.painted >= 0;
  return out;
};
