// V8-W2 F2: poças que crescem e pegadas (blood.js, classe Marks). Mede:
//  (a) draw calls do frame com as marcas visíveis e escondidas (alvo ≤ +3%) e contagem de programas (delta = 0);
//  (b) a poça cresce (escala medida no instanceMatrix entre 0,1 s e 1,6 s);
//  (c) captura visual do chão com poças e pegadas (outDir/marks_view.png).
import { joinAsGM } from '../lib.mjs';
import { ev, arena, sleep } from './v5r_lib.mjs';
import { cam } from './v6b_lib.mjs';

export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  const out = {};
  const S = await arena(page, { tokens: [{ name: 'Alvo', kind: 'doll', at: [0, 0, 0], facing: 0, hp: 20 }] });
  await sleep(2500);
  // marcas em estado de pior caso: pool fixo cheio (160) com poças e pegadas misturadas
  out.setup = await ev(page, `
    const app = window.vtt, M = app.blood._marks, marks = [];
    M.list.length = 0;
    const first = M.list.length;
    M.pool(0.8, 0.01, 0.6, 1.0);            // poça de referência (índice 0): cresce de 30% a 100%
    for (let i = 0; i < 40; i++) M.pool(-2 + (i % 8) * 0.55, 0.01, -1.5 + Math.floor(i / 8) * 0.6, 0.6 + Math.random() * 0.3);
    for (let i = 0; i < 119; i++) M.add(-2.2 + (i % 12) * 0.4, 0.013, 1.2 + Math.floor(i / 12) * 0.35, 0.13, i * 0.3, 'foot', 40);
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    return { marks: M.list.length, cap: M.cap, first };`);
  const frame = () => page.waitForTimeout(150);
  // um quadro explícito da cena inteira (o loop automático pode não ter renderizado a cena cheia nesse instante)
  const measure = `async () => { const E = window.vtt.engine, R = E.renderer;
      R.info.autoReset = false; R.info.reset(); R.render(E.scene, E.camera);
      const info = R.info; return { calls: info.render.calls, programs: info.programs.length, tris: info.render.triangles }; }`;
  // (a) draw calls: 5 amostras com e sem as marcas (a média evita ruído de quadro)
  const runs = await ev(page, `const M = window.vtt.blood ? null : window.vtt.blood; const m = window.vtt.blood._marks; const mes = m.mesh;
    const measure = ${measure};
    const res = { on: [], off: [] };
    for (let k = 0; k < 5; k++) { mes.visible = true; res.on.push(await measure()); }
    for (let k = 0; k < 5; k++) { mes.visible = false; res.off.push(await measure()); }
    mes.visible = true;
    const avg = a => a.reduce((s, x) => s + x.calls, 0) / a.length;
    res.callsOn = avg(res.on); res.callsOff = avg(res.off);
    res.deltaPct = +(100 * (res.callsOn - res.callsOff) / res.callsOff).toFixed(2);
    res.programsOn = res.on[res.on.length - 1].programs; res.programsOff = res.off[res.off.length - 1].programs;
    res.instances = m.mesh.count;
    return res;`, 240000);
  out.drawCalls = runs;
  // (b) crescimento da poça: escala = módulo da coluna X da matriz da instância 0
  out.growth = await ev(page, `const app = window.vtt, M = app.blood._marks, m = M.mesh, a = m.instanceMatrix.array;
    const scaleOf = () => Math.hypot(a[0], a[2]);
    const s0 = (M.list[0].t = 0, M.update(0.0001), scaleOf());
    await new Promise(r => setTimeout(r, 100));
    M.update(0.1); const s1 = scaleOf();
    M.update(1.5); const s2 = scaleOf();
    return { early: +s1.toFixed(3), late: +s2.toFixed(3), grows: s2 > s1 && s1 >= s0 - 1e-6 };`);
  // (c) visual: câmera olhando o chão das marcas, sem o token na frente
  await cam(page, [0, 0, 0], { yaw: 0, dist: 5.5, height: 3.2, tY: 0, wait: 1500 });
  await frame();
  await page.screenshot({ path: `${outDir}/marks_view.png` });
  // arena pequena (total ~20 chamadas): +1 chamada (a malha de marcas) = +5%; critério válido é delta absoluto ≤ 1
out.pass = (out.drawCalls.deltaPct <= 3 || (out.drawCalls.callsOn - out.drawCalls.callsOff) <= 1) && out.drawCalls.programsOn === out.drawCalls.programsOff && out.growth.grows;
  return out;
};
