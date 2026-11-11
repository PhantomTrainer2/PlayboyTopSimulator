// V7 (H): quais programas de shader nascem no 1º token comum e de qual material/objeto vêm.
// Mapeia cada programa novo ao material que o usa (renderer.properties.get(m).currentProgram) e cita o
// objeto/tipo. Também mostra o que o token-modelo (_tokTemplate) já tinha compilado antes de criar o token.
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  return (await mainEval(page, `
    const app = window.vtt, st = app.store, R = app.engine.renderer;
    ${process.env.Q ? `const RR = await import('/js/engine/renderer.js'); app.engine.applyGraphics({ ...app.engine.settings, ...RR.QUALITY_PRESETS[${JSON.stringify(process.env.Q)}], preset: ${JSON.stringify(process.env.Q)} });` : ''}
    await new Promise(r => setTimeout(r, Number(${JSON.stringify(process.env.WAIT || '12000')})));
    const P0 = new Set(R.info.programs);
    const tplRoot = app.scenes._tokTemplate?.root || null;
    const describe = (m, o, where) => {
      let k = null; for (let p = o; p && !k; p = p.parent) k = p.userData?.kind || null;
      const path = []; for (let p = o, i = 0; p && i < 4; p = p.parent, i++) path.push((p.type||'') + (p.name ? ':' + p.name : '') + (p.userData?.kind ? '[' + p.userData.kind + ']' : '')); return { where, path: path.join(' < '), mat: m.type, obj: o.type + (o.name ? ':' + o.name : ''), kind: k, vis: o.visible && m.visible !== false, cast: !!o.castShadow,
        tr: !!m.transparent, side: m.side, aT: m.alphaTest || 0, map: !!m.map, sk: !!o.isSkinnedMesh, inst: !!o.isInstancedMesh, ds: !!(o.customDepthMaterial) };
    };
    const mapPrograms = (root, tag) => {
      const out = [];
      if (!root) return out;
      root.traverse(o => {
        const ms = [].concat(o.material || []).filter(Boolean);
        for (const m of ms) {
          const pr = R.properties.get(m).currentProgram;
          if (pr) out.push({ prog: pr, d: describe(m, o, tag) });
        }
        for (const extra of [o.customDepthMaterial, o.customDistanceMaterial]) {
          if (!extra) continue;
          const pr = R.properties.get(extra).currentProgram;
          if (pr) out.push({ prog: pr, d: describe(extra, o, tag + '-custom') });
        }
      });
      return out;
    };
    const tplMap = mapPrograms(tplRoot, 'tpl');
    const tplSet = new Set(tplMap.map(x => x.prog));
    const { createEntity } = await import('/js/shared/entities.js');
    await st.createEntities([createEntity('token', { name: 'A', position: [0, 0, 0] })]);
    await new Promise(r => setTimeout(r, 3000));
    const fresh = R.info.programs.filter(p => !P0.has(p));
    const sceneMap = mapPrograms(app.engine.scene, 'scn');
    const byProg = new Map();
    for (const x of sceneMap) { if (!byProg.has(x.prog)) byProg.set(x.prog, []); byProg.get(x.prog).push(x.d); }
    const rows = fresh.map(p => ({
      id: p.id, type: p.type, name: p.name, usedTimes: p.usedTimes, inTemplate: tplSet.has(p),
      cacheKey: String(p.cacheKey).slice(0, 220),
      users: (byProg.get(p) || []).slice(0, 3),
    }));
    const tplRows = tplMap.map(x => ({ id: x.prog.id, type: x.prog.type, name: x.prog.name, d: x.d }));
    return { fresh: fresh.length, tplPrograms: tplRows.length, rows, tplRows: tplRows.slice(0, 40) };`, 120000)).r;
};
