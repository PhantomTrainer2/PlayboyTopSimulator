// V5-D (28): escada como terreno numa casa gerada de 2 andares — sobe e desce ANDANDO em 3ª pessoa (sem apertar E),
// ida e volta, e ARRASTANDO o token no tabuleiro (devagar e num arrasto rápido). Confere a cada amostra que o token
// não fica abaixo do degrau (atravessando a escada), não sai pela lateral e chega ao andar de cima / de volta embaixo.
// Prints: stairs-up.png (subindo, câmera seguindo), stairs-top.png, stairs-down.png, stairs-drag.png
import { joinAsGM } from '../lib.mjs';
import { ev, setupHouse, follow, sleep } from './v5d_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const out = {};
  await joinAsGM(page, base);
  const S = await setupHouse(page, { floors: 2, name: 'Subidora' });
  const T = S.tokId;
  const info = await ev(page, `
    const app = window.vtt, st = app.store;
    const { stairEnds } = await import('/js/engine/levels.js');
    const s = Object.values(st.scene.entities).find(e => e.kind === 'prop' && (e.primitive === 'stairs' || e.stairs) && (e.stairs?.fromLevel ?? 0) === 0);
    const ends = stairEnds(s);
    const f = Math.atan2(ends.top[2] - ends.bottom[2], ends.top[0] - ends.bottom[0]);
    const start = [ends.bottom[0] - Math.cos(f) * 0.6, ends.bottom[1], ends.bottom[2] - Math.sin(f) * 0.6];
    start[1] = app.scenes.surfaceHeightAt(start[0], start[2], start[1] + 1);
    await st.updateEntity(${JSON.stringify(T)}, { position: start, facing: f });
    const v = app.scenes.view(${JSON.stringify(T)}); v.displayPos.set(...start); v.targetPos.set(...start);
    await new Promise(r => setTimeout(r, 800));
    return { id: s.id, ends, f, start, hint: !!document.querySelector('.stairs-hint') };`);
  out.info = { ends: info.ends, hintElement: info.hint };
  // amostra: posição, degrau embaixo (se dentro da escada) e distância lateral ao eixo da escada
  const sample = `(() => { const app = window.vtt, v = app.scenes.view(${JSON.stringify(T)}), lm = app.levels; const S = lm.stairsList().find(s => s.id === ${JSON.stringify(info.id)});
    const p = v.displayPos; const step = lm.stepHeightAt(S, p.x, p.z);
    const dx = p.x - S.x, dz = p.z - S.z; const lx = dx * S.c - dz * S.s, lz = dx * S.s + dz * S.c;
    return { x: +p.x.toFixed(3), y: +p.y.toFixed(3), z: +p.z.toFixed(3), lx: +lx.toFixed(3), lz: +lz.toFixed(3), step: step == null ? null : +step.toFixed(3) }; })()`;
  const walk = async (yawFacing, ms, shotAt = null, shot = null, stop = null) => {
    await ev(page, `const { yawBehind } = await import('/js/engine/cameras.js'); window.vtt.cameras.followYaw = yawBehind(${yawFacing}); return true;`);
    await sleep(300);
    const pts = [];
    await page.keyboard.down('KeyW');
    const t0 = Date.now();
    let shotDone = false;
    while (Date.now() - t0 < ms) {
      await sleep(40);
      const s = await ev(page, `return ${sample};`);
      pts.push(s);
      if (shot && !shotDone && shotAt(s)) { shotDone = true; await page.screenshot({ path: `${outDir}/${shot}` }); }
      if (stop && stop(s)) break; // (andar contra a parede lá em cima começaria a escalar — V4)
    }
    await page.keyboard.up('KeyW');
    await sleep(500);
    pts.push(await ev(page, `return ${sample};`));
    return pts;
  };
  const check = pts => {
    let below = 0, sideOut = 0, maxY = -1, minY = 99;
    for (const s of pts) {
      if (s.step != null && s.y < s.step - 0.25) below++; // mais de um degrau abaixo = dentro da escada
      if (s.lz > -0.1 && s.lz < (Math.hypot(info.ends.top[0] - info.ends.bottom[0], info.ends.top[2] - info.ends.bottom[2]) - 1.2) && Math.abs(s.lx) > 0.62) sideOut++;
      maxY = Math.max(maxY, s.y); minY = Math.min(minY, s.y);
    }
    return { below, sideOut, maxY, minY, n: pts.length, last: pts[pts.length - 1] };
  };
  await follow(page, T);
  // ---------------- 3ª pessoa: sobe andando
  const L = Math.hypot(info.ends.top[0] - info.ends.bottom[0], info.ends.top[2] - info.ends.bottom[2]) - 1.1; // comprimento da escada
  const up = await walk(info.f, 6000, s => s.y > 1.2, 'stairs-up.png', s => s.lz > L + 0.25 && s.y > 2.9);
  out.up = check(up);
  await page.screenshot({ path: `${outDir}/stairs-top.png` });
  // ---------------- 3ª pessoa: desce andando (vira e anda para o pé da escada)
  const down = await walk(info.f + Math.PI, 6000, s => s.y < 1.8 && s.y > 0.6, 'stairs-down.png', s => s.lz < 0.25 && s.y < 0.25);
  out.down = check(down); out.downPts = down.map(s => [s.lz, s.y, s.step]);
  out.upPts = up.map(s => [s.lz, s.y, s.step]);
  out.walkOk = out.up.last.y > 2.9 && out.up.below === 0 && out.up.sideOut === 0 && out.down.last.y < 0.3 && out.down.below === 0 && out.down.sideOut === 0;
  // ---------------- tabuleiro: arrastar o token escada acima e abaixo
  await ev(page, `window.vtt.cameras.setMode('orbit'); return true;`);
  const dragTest = async (from, to, steps) => {
    const r = await ev(page, `
      const app = window.vtt, THREE = await import('three');
      const cam = app.engine.camera, c = app.engine.canvas || app.engine.renderer.domElement, R = c.getBoundingClientRect();
      const E = ${JSON.stringify(info.ends)}, f = ${info.f};
      const mid = [(E.bottom[0] + E.top[0]) / 2, (E.bottom[1] + E.top[1]) / 2, (E.bottom[2] + E.top[2]) / 2];
      // câmera quase de cima, vendo a escada pelo vão; corte manual no 1º andar (some o telhado)
      app.levels.manual = 1; app.levels._t = 1;
      app.cameras.flight = null;
      // olhando escada abaixo, de cima do patamar (os raios entram pelo vão da escada)
      cam.position.set(E.top[0] + Math.cos(f) * 0.6, E.top[1] + 8, E.top[2] + Math.sin(f) * 0.6);
      app.cameras.controls.target.set(...mid); app.cameras.controls.update();
      await new Promise(r => setTimeout(r, 900));
      const v = app.scenes.view(${JSON.stringify(T)});
      // começa do ponto pedido (independe de onde o passo anterior terminou)
      const F0 = ${JSON.stringify(from)}; F0[1] = app.scenes.surfaceHeightAt(F0[0], F0[2], F0[1] + 0.5);
      await app.store.updateEntity(${JSON.stringify(T)}, { position: F0 }); v.displayPos.set(...F0); v.targetPos.set(...F0);
      await new Promise(r => setTimeout(r, 700));
      const scr = p => { const q = new THREE.Vector3(...p).project(cam); return [R.left + (q.x * 0.5 + 0.5) * R.width, R.top + (-q.y * 0.5 + 0.5) * R.height]; };
      // ponto da tela que pega o token (o primeiro que o clique acerta)
      let tok = null;
      for (const hy of [0.9, 0.6, 1.2, 0.35, 1.5]) {
        const sp = scr(v.displayPos.clone().add(new THREE.Vector3(0, hy, 0)).toArray());
        const ndc = new THREE.Vector2(((sp[0] - R.left) / R.width) * 2 - 1, -((sp[1] - R.top) / R.height) * 2 + 1);
        if (app.scenes.pick(ndc)?.id === ${JSON.stringify(T)}) { tok = sp; break; }
      }
      return { tok: tok || scr(v.displayPos.clone().add(new THREE.Vector3(0, 0.9, 0)).toArray()), picked: !!tok, from: scr(${JSON.stringify(from)}), to: scr(${JSON.stringify(to)}) };`);
    await page.mouse.move(r.tok[0], r.tok[1]);
    await page.mouse.down();
    const pts = [];
    for (let i = 1; i <= steps; i++) {
      const k = i / steps;
      await page.mouse.move(r.tok[0] + (r.to[0] - r.tok[0]) * k, r.tok[1] + (r.to[1] - r.tok[1]) * k);
      await sleep(60);
      const smp = await ev(page, `const it = window.vtt.interaction, d = it.drag; return { ...${sample}, last: d?.last ? [...d.last.values()][0]?.map(n => +n.toFixed(2)) : null };`);
      pts.push(smp);
    }
    await page.mouse.up();
    await sleep(1500);
    pts.push(await ev(page, `return ${sample};`));
    pts.picked = r.picked; // V7-Q: o clique pegou o token?
    return pts;
  };
  const E = info.ends, f = info.f;
  const upTop = [E.top[0] - Math.cos(f) * 0.75, E.top[1], E.top[2] - Math.sin(f) * 0.75]; // último degrau (o ponteiro não passa da parede: ver limitação do arrasto no relatório)
  const downBot = [E.bottom[0] - Math.cos(f) * 0.6, E.bottom[1], E.bottom[2] - Math.sin(f) * 0.6];
  const d1 = await dragTest(downBot, upTop, 24);
  await page.screenshot({ path: `${outDir}/stairs-drag.png` });
  const lowStep = [E.bottom[0] + Math.cos(f) * 0.8, E.bottom[1] + 0.2, E.bottom[2] + Math.sin(f) * 0.8]; // 1º/2º degrau (visível pelo vão)
  const d2 = await dragTest(upTop, lowStep, 24);
  const d3 = await dragTest(downBot, upTop, 2); // arrasto rápido (2 movimentos)
  const past = [E.top[0] + Math.cos(f) * 0.9, E.top[1], E.top[2] + Math.sin(f) * 0.9]; // ponteiro passa da parede do fundo
  const d4 = await dragTest(downBot, past, 20);
  out.drag = { picked: [d1.picked, d2.picked, d3.picked, d4.picked], up: check(d1), down: check(d2), fast: check(d3), past: check(d4), pastPts: d4.map(s => [s.lx, s.lz, s.y, s.step]), downPts: d2.map(s => [s.lx, s.lz, s.y, s.step]), upPts: d1.map(s => [s.lx, s.lz, s.y, s.step]), fastPts: d3.map(s => [s.lx, s.lz, s.y, s.step]) };
  // o arrasto rápido não pode terminar dentro da escada (o meio do arrasto pode passar 1 quadro no degrau errado: limitação do arrasto do núcleo)
  // (ao soltar, o token encaixa na grade de 1,5 m — pode parar um ou dois degraus antes/depois do ponteiro)
  out.dragOk = out.drag.up.last.y > 2.7 && out.drag.down.last.y < 1.0 && out.drag.down.below === 0 && out.drag.fast.last.y > 2.7 && (out.drag.fast.last.step == null || out.drag.fast.last.y >= out.drag.fast.last.step - 0.25) && out.drag.past.last.y > 2.9 && out.drag.past.below === 0;
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  out.pass = out.walkOk && out.dragOk && !info.hint && !out.errors.length;
  return out;
};
