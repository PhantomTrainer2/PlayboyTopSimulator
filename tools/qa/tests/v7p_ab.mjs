// V7 pacote P: A/B de trechos de código na MESMA sessão (mestre parado num mapa gerado), alternando em blocos.
// AB='{"com":"<js>","sem":"<js>"}' (cada trecho roda antes de medir o bloco); MAP, SIZE, Q, VIEW=top|street, ROUNDS=4
import { mainEval, joinAsGM, P_HELPERS, genMap } from './v7p_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const MAP = process.env.MAP || 'city', SIZE = process.env.SIZE || 'medium', Q = process.env.Q || 'media';
  await joinAsGM(page, base);
  await mainEval(page, `${P_HELPERS} await __p.quality(${JSON.stringify(Q)}); return 1;`);
  const out = { MAP, SIZE, Q };
  out.gen = await genMap(page, MAP, SIZE);
  await mainEval(page, `
    const app = window.vtt, b = app.store.scene.bounds, cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2;
    app.cameras.setMode('orbit');
    if (${JSON.stringify(process.env.VIEW || 'top')} === 'street') { app.engine.camera.position.set(cx + 6, 2.2, cz + 9); app.cameras.controls.target.set(cx - 10, 1.4, cz - 20); }
    else { app.engine.camera.position.set(cx + 14, 22, cz + 18); app.cameras.controls.target.set(cx, 0, cz); }
    app.cameras.controls.update();
    await new Promise(r => setTimeout(r, 3000)); return 1;`, 180000);
  const AB = JSON.parse(process.env.AB);
  const res = {};
  for (let round = 0; round < Number(process.env.ROUNDS || 4); round++) {
    for (const [name, code] of Object.entries(AB)) {
      const r = (await mainEval(page, `${P_HELPERS} ${code}; await __p.sleep(800); return await __p.measure(2500);`, 60000));
      if (!r.ok) { out.err = r.e; return out; }
      (res[name] ||= []).push(r.r);
    }
  }
  const med = a => a.slice().sort((x, y) => x - y)[a.length >> 1];
  for (const [k, arr] of Object.entries(res)) out[k] = { fps: med(arr.map(x => x.fps)), loopMs: med(arr.map(x => x.loopMs)), renderMs: med(arr.map(x => x.renderMs)), gpuMs: med(arr.map(x => x.gpuMs ?? -1)), p95: med(arr.map(x => x.p95)), all: arr.map(x => x.loopMs) };
  out.log = (await mainEval(page, `return window.__abLog || null;`)).r; // trechos podem empurrar números em window.__abLog
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  return out;
};
