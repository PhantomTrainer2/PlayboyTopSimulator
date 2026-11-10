// V6 pacote D — fotos de perto de objetos de um mapa gerado (para conferir tochas, lockers, duplicatas…).
// Env: MAP (village), SIZE (small), SEED (1), PRIM (regex do primitive, padrão torch-wall), NAME (regex do nome),
// N (máx. fotos, 6), DIST (4), H (1.6), HOUR (hora do dia, 21 = noite), Q (qualidade, high), TAG (sufixo dos arquivos).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS, D_HELPERS } from './v6d_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  const E = process.env;
  const MAP = E.MAP || 'village', SIZE = E.SIZE || 'small', SEED = E.SEED || '1', PRIM = E.PRIM || 'torch-wall', NAME = E.NAME || '', N = Number(E.N || 6);
  const TAG = E.TAG || `${MAP}_${SEED}`;
  const r = await mainEval(page, `
    ${T_HELPERS} ${D_HELPERS}
    const T = window.__t, app = T.app, st = app.store;
    await T.quality('${E.Q || 'high'}');
    const g = await T.gen('${MAP}', { size: '${SIZE}', seed: '${SEED}' });
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': ${Number(E.HOUR || 21)}, 'environment.timeSpeed': 0, 'vision.fogOfWar': false });
    const re = new RegExp(${JSON.stringify(PRIM)}), rn = new RegExp(${JSON.stringify(NAME || '.')});
    const list = Object.values(st.scene.entities).filter(e => (re.test(e.primitive || '') || re.test(e.kind)) && rn.test(e.name || ''));
    // espera os objetos-alvo saírem da fila de compilação (warmObject) — num mapa grande pode levar dezenas de s
    for (let i = 0; i < 300 && list.slice(0, ${N}).some(e => !app.scenes.view(e.id)?.content); i++) await T.sleep(200);
    return { n: g.n, found: list.length, items: list.slice(0, 40).map(e => ({ id: e.id, name: e.name, prim: e.primitive, p: e.position, ry: e.rotation?.[1], g: String(e.groupId || '').slice(0, 14) })) };
  `, 300000);
  const shots = [];
  if (r.ok) for (const it of r.r.items.slice(0, N)) {
    // alvo = centro da caixa do modelo (o objeto pode estar deslocado da origem), ou a posição + YOFF
    await mainEval(page, `${D_HELPERS} await window.__d.look(${it.p[0]}, ${it.p[1]}, ${it.p[2]}, 6, 3, 0); await new Promise(r => setTimeout(r, 1500));`, 30000);
    const bb = (await mainEval(page, `const THREE = await import('three'); const v = window.vtt.scenes.view('${it.id}'); if (!v?.root) return null; v.root.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(v.root); return b.isEmpty() ? null : { min: b.min.toArray().map(x => +x.toFixed(2)), max: b.max.toArray().map(x => +x.toFixed(2)) };`)).r;
    const c = bb && !E.YOFF ? bb.min.map((v, k) => (v + bb.max[k]) / 2) : [it.p[0], it.p[1] + Number(E.YOFF || 0), it.p[2]];
    await mainEval(page, `${D_HELPERS} await window.__d.look(${c[0]}, ${c[1]}, ${c[2]}, ${Number(E.DIST || 4)}, ${Number(E.H || 1.6)}, ${(it.ry || 0) + 0.5});`, 30000);
    it.bb = bb;
    const f = `${outDir}/v6d_${TAG}_${shots.length}.png`;
    await page.screenshot({ path: f });
    shots.push({ f, ...it });
  }
  return { pass: !!r.ok, r: r.ok ? { n: r.r.n, found: r.r.found } : r.e, shots, errors: msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8) };
};
