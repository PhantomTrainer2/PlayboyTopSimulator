// V8 (B2, 2.3e): mira livre pelo mouse (caminho do cliente: ponteiro → raio do cenário → yaw/pitch → prévia local imediata → op 'aim' ~8×/s).
// Sem a câmera de mira (Y) o jato usa o ponto sob o ponteiro; mexer o mouse para cima/baixo muda o pitch e o ponto de queda.
import { joinAsGM } from '../lib.mjs';
import { ev, sleep, look, q2Scene, tryReq, fwCfg } from './v5q2_lib.mjs';

export default async ({ page, base, outDir }) => {
  const out = { steps: {} };
  const S = out.steps;
  await joinAsGM(page, base);
  const id = await q2Scene(page, {
    terrain: false, lake: null,
    props: [{ name: 'Caminhão QA', prim: 'veh:firetruck', at: [-8, 0, 12], extra: { noCompanions: true } }],
    tokens: [{ name: 'Op', sex: 'm', at: [0, 0, 0], facing: 0 }],
  });
  await fwCfg(page, { jetFlow: 15 });
  await sleep(8000);
  await tryReq(page, 'fw.hose', { tokenId: id.Op, op: 'take', srcId: id['Caminhão QA'] });
  await ev(page, `const app = window.vtt; app.interaction.select(['${id.Op}']); return true;`);
  // câmera atrás do token olhando para +x (o ponto do cenário sob o ponteiro fica à frente)
  await look(page, [3, 0, 0], { yaw: -90, dist: 9, height: 3.2, wait: 900 });
  // contagem das atualizações de nozzle.dir que chegam (rede ~8×/s no máximo)
  await ev(page, `const st = window.vtt.store; window.__dirUp = []; st.on('entity.updated', (sid, e, ch) => { if (e.id === '${id.Op}' && ch && 'nozzle.dir' in ch) window.__dirUp.push(performance.now()); }); return true;`);
  const box = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  await page.mouse.move(box.x + box.w * 0.62, box.y + box.h * 0.75, { steps: 4 });
  await page.keyboard.press('F7');
  await sleep(900);
  const on = await ev(page, `return !!window.vtt.store.entity('${id.Op}')?.nozzle?.on;`);
  const dirNow = () => ev(page, `const R = window.vtt.firewater.render; const d = R.localDir.get('${id.Op}'); const s = window.vtt.store.entity('${id.Op}').nozzle.dir || null; return { local: d ? { yaw: +d.yaw.toFixed(3), pitch: +d.pitch.toFixed(3) } : null, server: s };`);
  // 1) ponteiro embaixo (perto) → pitch baixo; ponteiro mais alto (longe) → pitch maior
  await page.mouse.move(box.x + box.w * 0.62, box.y + box.h * 0.85, { steps: 6 });
  await sleep(700);
  const lo = await dirNow();
  await page.screenshot({ path: `${outDir}/b2-aim-low.png` });
  await page.mouse.move(box.x + box.w * 0.62, box.y + box.h * 0.45, { steps: 6 });
  await sleep(700);
  const hi = await dirNow();
  await page.screenshot({ path: `${outDir}/b2-aim-high.png` });
  // 2) prévia imediata: logo depois do movimento o valor local já mudou (o servidor demora ≥ 1 ida e volta)
  const before = (await dirNow()).local;
  await page.mouse.move(box.x + box.w * 0.62, box.y + box.h * 0.9, { steps: 1 });
  await sleep(110);
  const after = await dirNow();
  S.preview = { before, after, ok: !!before && !!after.local && Math.abs(after.local.pitch - before.pitch) > 0.01 };
  // 3) taxa de envio: mexe o mouse por 2 s e conta as mensagens que chegaram
  await ev(page, `window.__dirUp.length = 0; return true;`);
  const t0 = Date.now();
  for (let i = 0; i < 40; i++) { await page.mouse.move(box.x + box.w * (0.5 + 0.2 * Math.sin(i / 3)), box.y + box.h * (0.6 + 0.2 * Math.cos(i / 4))); await sleep(50); }
  const dt = (Date.now() - t0) / 1000;
  const n = await ev(page, `return window.__dirUp.length;`);
  S.rate = { n, perSec: +(n / dt).toFixed(1), ok: n > 4 && n / dt <= 9.5 };
  S.pitch = { lo, hi, ok: !!lo.local && !!hi.local && hi.local.pitch > lo.local.pitch + 0.03 && !!hi.server };
  // 4) ponto fixo (menu "Mirar aqui") vence a mira livre; "voltar à mira livre" devolve
  const aimPt = await tryReq(page, 'fw.hose', { tokenId: id.Op, op: 'aim', aim: [6, 0, 2] });
  await sleep(700);
  const fixed = await ev(page, `const n = window.vtt.store.entity('${id.Op}').nozzle; return { aim: n.aim || null, dir: n.dir || null, local: !!window.vtt.firewater.render.localDir.get('${id.Op}') };`);
  await tryReq(page, 'fw.hose', { tokenId: id.Op, op: 'aim', aim: null });
  await page.mouse.move(box.x + box.w * 0.6, box.y + box.h * 0.6, { steps: 3 });
  await sleep(700);
  const freeAgain = await ev(page, `const n = window.vtt.store.entity('${id.Op}').nozzle; return { aim: n.aim || null, dir: !!n.dir, local: !!window.vtt.firewater.render.localDir.get('${id.Op}') };`);
  S.fixedPoint = { aimPt: aimPt.ok, fixed, freeAgain, ok: !!fixed.aim && !fixed.dir && !fixed.local && !freeAgain.aim && freeAgain.dir && freeAgain.local };
  // 5) servidor valida: valores absurdos/NaN são recusados ou limitados
  const bad = await tryReq(page, 'fw.hose', { tokenId: id.Op, op: 'aim', dir: { yaw: 1e9, pitch: 9 } });
  await sleep(200);
  const lim = await ev(page, `const d = window.vtt.store.entity('${id.Op}').nozzle.dir; return d ? { yaw: d.yaw, pitch: d.pitch } : null;`);
  const nan = await tryReq(page, 'fw.hose', { tokenId: id.Op, op: 'aim', dir: { yaw: 'x', pitch: null } });
  S.validate = { bad: bad.ok, lim, nanOk: nan.ok, ok: !lim || (Math.abs(lim.yaw) <= Math.PI + 1e-6 && lim.pitch <= 1.2 + 1e-6) };
  S.on = on;
  out.pass = [S.on, S.preview.ok, S.rate.ok, S.pitch.ok, S.fixedPoint.ok, S.validate.ok].every(Boolean);
  return out;
};
