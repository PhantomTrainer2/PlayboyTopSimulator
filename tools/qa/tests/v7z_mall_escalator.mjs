// V7 pacote Z (item 33, bloco 2) — escada rolante animada no shopping. Confere: cada escada "Escada rolante…" ganha o
// grupo de pisadas animadas, o degrau fixo sai do desenho, as pisadas mudam de posição com o tempo (a escada anda) e
// a escada continua no mapa (stairs). Tira uma foto de perto. Env: SIZE (medium), SEED (4), TAG.
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const SIZE = process.env.SIZE || 'medium', SEED = Number(process.env.SEED || 4), TAG = process.env.TAG || 'esc';
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const g = await mainEval(page, `
    const f = window.__f, st = window.vtt.store;
    await f.clear();
    await f.gen('mall', { size: ${JSON.stringify(SIZE)}, seed: ${SEED}, style: 'modern', culture: 'italian' });
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
    await f.ready(60000);
    await new Promise(r => setTimeout(r, 2500));
    const escs = f.ents(e => e.kind === 'prop' && /Escada rolante/.test(e.name || ''));
    return { n: escs.length, stairs: escs.filter(e => e.primitive === 'stairs' || e.stairs).length, ids: escs.map(e => e.id), pos: escs.map(e => e.position) };`, 300000);
  if (!g.ok) return { pass: false, e: g.e };
  const sample = () => mainEval(page, `
    const out = [];
    for (const id of ${JSON.stringify(g.r.ids)}) {
      const v = window.vtt.scenes.view(id);
      const grp = v?.root?.children?.find(c => c.name === 'Escada rolante (animação)');
      const zs = grp ? (grp.userData.treadZ || []).slice().sort((a, b) => a - b) : null;
      const meshes = grp ? grp.children.filter(m => m.isMesh).length : 0;
      out.push({ hasGroup: !!grp, meshes, fixedHidden: v?.content?.children?.[0]?.visible === false, zs });
    }
    return out;`);
  await mainEval(page, `await new Promise(r => setTimeout(r, 1200)); return 1;`);
  const a = (await sample()).r;
  await mainEval(page, `await new Promise(r => setTimeout(r, 900)); return 1;`);
  const b = (await sample()).r;
  const moved = a.map((x, i) => JSON.stringify(x.zs) !== JSON.stringify(b[i].zs) && (x.zs || []).length > 0);
  const e0 = g.r.ids[0];
  await mainEval(page, `const f = window.__f; const e = window.vtt.store.entity(${JSON.stringify(e0)}); f.cam(e.position[0] + 4.5, e.position[1] + 3.2, e.position[2] + 4.5, e.position[0], e.position[1] + 1.2, e.position[2]); await f.frames(20); return 1;`);
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${outDir}/v7z_${TAG}.png` });
  const bad = msgs.filter(m => /pageerror|\[error\]/i.test(m) && !/favicon|ERR_|404/.test(m));
  const pass = g.r.n >= 1 && g.r.stairs === g.r.n && a.every(x => x.hasGroup && x.fixedHidden && x.meshes === 3) && moved.every(Boolean) && !bad.length;
  return { pass, n: g.r.n, a: a.map(x => ({ ...x, zs: x.zs && x.zs.slice(0, 6) })), b: b.map(x => ({ ...x, zs: x.zs && x.zs.slice(0, 6) })), moved, bad: bad.slice(0, 5) };
};
