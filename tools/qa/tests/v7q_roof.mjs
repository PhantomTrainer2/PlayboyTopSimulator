// V7-Q item 6: "o telhado para de renderizar quando você está no topo dele e o player atravessa o teto e cai dentro
// da casa". Casa gerada (telhado plano e de duas águas), modo de telhado "🏠 esconder" (o que esconde o telhado ao
// entrar), token do mestre seguido em 3ª pessoa EM CIMA do telhado: o telhado tem que continuar visível e ser chão
// (altura sob o token = telhado), e o token não pode cair andando por cima. Dentro da casa o telhado continua sumindo.
// OLD=1 serve o levels.js sem o conserto (para comparar).
import { mainEval, joinAsGM } from '../lib.mjs';
import { routeSwap } from './v6d_lib.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));

export default async ({ page, base, outDir, msgs }) => {
  if (process.env.OLD === '1') await routeSwap(page, { 'engine/levels.js': [['      if (Number.isFinite(f.roofY) && tv.displayPos.y >= f.roofY - 0.35) continue;\n', '']] });
  await joinAsGM(page, base);
  const out = {};
  for (const roof of ['flat', 'gable']) {
    const r = await mainEval(page, `
      const app = window.vtt, st = app.store;
      const ids0 = Object.keys(st.scene.entities); if (ids0.length) await st.deleteEntities(ids0);
      const G = await import('/js/engine/generators.js');
      const { createEntity } = await import('/js/shared/entities.js');
      const hres = G.generateHouse({ width: 9, depth: 7.5, floors: 1, roof: '${roof}', style: 'modern', seed: 7, furnish: false });
      await st.createEntities(hres.entities);
      app.settings.roofMode = 'hide';
      // espera o telhado existir na cena (o servidor dá ids novos) e a malha dele ficar pronta
      let roofE = null;
      for (let i = 0; i < 60; i++) { roofE = Object.values(st.scene.entities).find(e => e.roof && e.footprint); if (roofE && app.scenes.view(roofE.id)?.content) break; await new Promise(r => setTimeout(r, 250)); }
      const f = roofE.footprint;
      const cx = (f.minX + f.maxX) / 2, cz = (f.minZ + f.maxZ) / 2;
      await new Promise(r => setTimeout(r, 2500));
      const surf = (x, z) => app.scenes.surfaceHeightAt(x, z, 20);
      const yTop = surf(cx, cz);
      const tok = createEntity('token', { name: 'Telhadista', position: [cx, yTop + 0.02, cz], size: [1, 1.7], vision: { enabled: true, range: 30, mode: 'normal' } });
      await st.createEntities([tok]);
      await new Promise(r => setTimeout(r, 1500));
      const id = Object.values(st.scene.entities).find(e => e.name === 'Telhadista').id;
      const v = app.scenes.view(id);
      app.interaction.select?.([id]);
      app.cameras.follow?.(v);
      await new Promise(r => setTimeout(r, 1500));
      const roofV = app.scenes.view(roofE.id);
      window.__qaRoof = { id, roofId: roofE.id, cx, cz, yTop, f };
      return { yTop: +yTop.toFixed(2), roofY: roofE.position[1], hiddenOnRoof: app.levels.hidden.has(roofE.id), shadowOnly: !!roofV._shadowOnly, under: +surf(cx, cz).toFixed(2), tokY: +v.displayPos.y.toFixed(2), mode: app.cameras.mode };`, 60000);
    out[roof] = { on: r.r || r.e };
    await page.screenshot({ path: `${outDir}/${roof}_onroof.png` });
    // anda por cima do telhado (movimento local, como o arrasto do jogador) e confere a altura
    const walk = await mainEval(page, `
      const app = window.vtt, st = app.store, R = window.__qaRoof;
      const v = app.scenes.view(R.id);
      const pts = [];
      for (let k = 1; k <= 6; k++) {
        const x = R.cx + (k % 2 ? 1.2 : -1.2), z = R.cz + (k - 3) * 0.6;
        const y = app.scenes.surfaceHeightAt(x, z, v.displayPos.y + 0.6, R.id);
        await st.moveToken(R.id, [x, y, z]);
        await new Promise(r => setTimeout(r, 700));
        pts.push({ y: +v.displayPos.y.toFixed(2), hid: app.levels.hidden.has(R.roofId) });
      }
      return { pts, minY: Math.min(...pts.map(p => p.y)), anyHidden: pts.some(p => p.hid) };`, 60000);
    out[roof].walk = walk.r || walk.e;
    // dentro da casa: o telhado continua sumindo no modo "esconder"
    const inside = await mainEval(page, `
      const app = window.vtt, st = app.store, R = window.__qaRoof;
      const v = app.scenes.view(R.id);
      await st.moveToken(R.id, [R.cx, 0.02, R.cz]);
      v.displayPos.set(R.cx, 0.02, R.cz); v.targetPos.copy(v.displayPos); v.fall = null;
      // (o eco do servidor pode recomeçar a "queda" do alto do telhado: espera o token chegar ao piso)
      for (let i = 0; i < 40 && !(v.displayPos.y < 0.5 && app.levels.hidden.has(R.roofId)); i++) await new Promise(r => setTimeout(r, 150));
      return { hidden: app.levels.hidden.has(R.roofId), y: +app.scenes.view(R.id).displayPos.y.toFixed(2) };`, 30000);
    out[roof].inside = inside.r || inside.e;
    await page.screenshot({ path: `${outDir}/${roof}_inside.png` });
  }
  await mainEval(page, `window.vtt.settings.roofMode = 'xray'; return true;`);
  out.errs = msgs.filter(m => /pageerror/.test(m)).slice(0, 5);
  const ok = o => o?.on && !o.on.hiddenOnRoof && !o.on.shadowOnly && o.on.under > 2.5 && o.walk && !o.walk.anyHidden && o.walk.minY > 2.5 && o.inside?.hidden === true;
  out.pass = ok(out.flat) && ok(out.gable) && !out.errs.length;
  return out;
};
