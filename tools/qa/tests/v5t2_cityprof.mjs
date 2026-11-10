// Pacote T2 (V5, 67) — diagnóstico: quanto cada categoria de objeto custa (desenhos/triângulos) na cidade medieval,
// escondendo uma categoria por vez no mesmo quadro (visão geral e rua). Informativo.
import { joinGMsys, mainEval, T2 } from './v5t2_lib.mjs';
const SIZE = process.env.SIZE || 'large', SEED = Number(process.env.SEED || 4), LAYOUT = process.env.LAYOUT || 'round';

export default async function run({ page, base, outDir }) {
  const out = {};
  await joinGMsys(page, base, 'dnd5e');
  await mainEval(page, T2);
  await mainEval(page, `await __t2.quality('alta'); return 1;`);
  const g = await mainEval(page, `const r = await __t2.gen('medieval-city', { size: '${SIZE}', seed: ${SEED}, layout: '${LAYOUT}' }); return { n: r.n, createMs: r.createMs, worst: r.worstFrame };`, 600000);
  out.gen = g.ok ? g.r : g.e;
  await new Promise(r => setTimeout(r, 8000));
  const cats = `[
    ['terreno', e => e.kind === 'terrain'], ['árvores', e => e.primitive === 'tree'], ['tokens', e => e.kind === 'token'],
    ['paredes', e => e.kind === 'wall'], ['portas+janelas', e => e.kind === 'door' || e.kind === 'window'],
    ['torres', e => e.primitive === 'pack:castle-tower'], ['ameias', e => e.primitive === 'pack:battlement'],
    ['plantações', e => e.primitive === 'pack:crop-field'], ['animais', e => /pack:(cow|sheep|deer|boar|rabbit|chicken)/.test(e.primitive || '')],
    ['montarias', e => /^mount:/.test(e.primitive || '')], ['acampamentos', e => /^acampamento-/.test(e.groupId || '')],
    ['telhados', e => e.roof], ['pisos', e => e.primitive === 'floor'], ['vegetação baixa', e => /pack:(bush|rock|stump|log|rock-cluster|mushroom|flowers)$/.test(e.primitive || '')],
    ['água', e => e.kind === 'water'], ['cercas', e => e.primitive === 'fence'], ['sebes/canteiros', e => /pack:(hedge|flower-bed)/.test(e.primitive || '')],
    ['móveis (resto)', e => e.kind === 'prop' && !!e.groupId && !e.roof && e.primitive !== 'floor'],
  ]`;
  const prof = async () => mainEval(page, `
    const app = window.vtt, R = app.engine.renderer, P = app.engine.postfx;
    // média de 12 quadros (a sombra é redesenhada só de vez em quando: um quadro só engana)
    const frame = async () => { await new Promise(r => requestAnimationFrame(r)); await new Promise(r => requestAnimationFrame(r)); let c = 0, t = 0; for (let i = 0; i < 12; i++) { R.info.autoReset = false; R.info.reset(); await new Promise(r => requestAnimationFrame(r)); c += R.info.render.calls; t += R.info.render.triangles; } R.info.autoReset = true; return { calls: Math.round(c / 12), tris: Math.round(t / 12) }; };
    const all = await frame();
    const rows = [];
    for (const [name, f] of ${cats}) {
      const vs = [...app.scenes.views.values()].filter(v => v.e && f(v.e) && v.root);
      const prev = vs.map(v => v.root.visible);
      vs.forEach(v => { v.root.visible = false; });
      const r = await frame();
      vs.forEach((v, i) => { v.root.visible = prev[i]; });
      const again = await frame();
      rows.push([name, vs.length, Math.round((all.calls + again.calls) / 2 - r.calls), Math.round(((all.tris + again.tris) / 2 - r.tris) / 1000) + 'k']);
    }
    return { all: { calls: all.calls, tris: Math.round(all.tris / 1000) + 'k' }, rows };`, 120000);
  await mainEval(page, `__t2.cam(0, 155, 125, 0, 0, 0); await __t2.sleep(3000); return 1;`);
  const a = await prof();
  out.geral = a.ok ? a.r : a.e;
  await mainEval(page, `__t2.cam(36, 1.8, 2.2, 70, 2.2, 0); await __t2.sleep(3000); return 1;`);
  const b = await prof();
  out.rua = b.ok ? b.r : b.e;
  return out;
}
