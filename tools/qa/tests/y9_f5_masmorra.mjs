// V9 (F5-P8): masmorra e caverna no navegador. O que o teste em Node (y9_f5_masmorra_node.mjs) não vê: aparência,
// desenhos por vista, programas compilados em jogo e erros de página.
// Uso: GPU=1 node run.mjs http://localhost:<porta> tests/y9_f5_masmorra.mjs out/f5_masmorra
// Env: SIZE (medium), SEED (7), PART (dungeon,cave). Contra o commit anterior reprova em "pedra úmida" e "caverna com teto",
// e as imagens servem de "antes".
// pass = paredes em stone-wet, teto e formações na caverna, ≤ 40 desenhos a mais por vista, 0 programas compilados
// andando a câmera depois de aquecido e nenhum erro de página.
import { mainEval, joinAsGM } from '../lib.mjs';

const SIZE = process.env.SIZE || 'medium', SEED = Number(process.env.SEED || 7);
const PARTS = (process.env.PART || 'dungeon,cave').split(',');

export default async ({ page, base, outDir, msgs }) => {
  const out = { size: SIZE, seed: SEED, checks: {}, views: {} };
  await page.setViewportSize({ width: 1300, height: 850 });
  await joinAsGM(page, base);
  const ev = async (code, t = 300000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };

  for (const type of PARTS) {
    // 1) gera, cria e espera todas as vistas montadas e os programas pararem de compilar
    const info = await ev(`
      const app = window.vtt, st = app.store, R = app.engine.renderer;
      const { generateMap } = await import('/js/engine/generators.js');
      const { createScene } = await import('/js/shared/entities.js');
      const { createInBatches } = await import('/js/ui/generatorDialog.js');
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const m = generateMap('${type}', { size: '${SIZE}', seed: ${SEED}, material: 'stone', furnish: true, lights: true, traps: true });
      const r = await app.socket.request('scene.create', { scene: createScene({ ...m.scene, name: 'QA ${type}' }) });
      await createInBatches(app, m.entities, r.id);
      st.viewScene(r.id);
      await app.socket.request('scene.activate', { id: r.id });
      const list = () => Object.values(st.state.scenes[r.id].entities);
      for (let i = 0; i < 400 && list().some(e => e.kind === 'prop' && !app.scenes.view(e.id)); i++) await sleep(250);
      let last = -1, same = 0;
      for (let i = 0; i < 240 && same < 12; i++) { await sleep(250); const n = R.info.programs.length; same = n === last ? same + 1 : 0; last = n; }
      const E = list();
      const walls = E.filter(e => e.kind === 'wall');
      return {
        sid: r.id, entities: E.length, lights: E.filter(e => e.kind === 'light').length,
        wet: walls.filter(e => e.material === 'stone-wet').length, walls: walls.length,
        ceiling: E.filter(e => e.primitive === 'pack:cave-ceiling').length,
        formations: E.filter(e => e.primitive === 'pack:cave-formations').length,
        noView: E.filter(e => e.kind === 'prop' && !app.scenes.view(e.id)).length,
      };
    `, 900000);
    out[type] = info;

    // 2) pontos de vista escolhidos a partir do próprio mapa
    const views = await ev(`
      const E = Object.values(window.vtt.store.state.scenes['${info.sid}'].entities);
      const V = [];
      const floors = E.filter(e => e.primitive === 'floor');
      const along = f => (f.params.w >= f.params.d ? [1, 0] : [0, 1]);
      const corridor = (name, f, h) => { const [x, , z] = f.position, [ux, uz] = along(f), L = Math.max(f.params.w, f.params.d) / 2 - 0.4; V.push({ name, cam: [x - ux * L, h, z - uz * L], at: [x + ux * L, 0.4, z + uz * L] }); };
      const torch = E.find(e => e.kind === 'light');
      if ('${type}' === 'dungeon') {
        const corr = floors.filter(e => /corredor/i.test(e.name || '')).sort((a, b) => Math.max(b.params.w, b.params.d) - Math.max(a.params.w, a.params.d));
        if (corr[0]) corridor('corredor', corr[0], 2.3);
        const rooms = floors.filter(e => e.name === 'Piso'), used = new Set();
        const inRoom = (f, re) => E.filter(e => re.test(e.primitive || '') && Math.abs(e.position[0] - f.position[0]) < f.params.w / 2 && Math.abs(e.position[2] - f.position[2]) < f.params.d / 2).length;
        for (const [name, re] of [['sala-prisao', /cage|bars|straw|shackle|chain/], ['sala-deposito', /barrel|crate/], ['sala-santuario', /altar|candel|skull/], ['sala-generica', /brazier|pillar|rubble/]]) {
          const f = rooms.filter(r => !used.has(r.id)).sort((a, b) => inRoom(b, re) - inRoom(a, re))[0];
          if (!f) continue;
          used.add(f.id);
          const [x, , z] = f.position;
          V.push({ name, cam: [x - f.params.w * 0.42, 3.1, z + f.params.d * 0.42], at: [x + f.params.w * 0.1, 0.2, z - f.params.d * 0.1] });
        }
      } else {
        const F = E.filter(e => e.primitive === 'pack:cave-formations').flatMap(e => e.params.items);
        const start = E.find(e => e.kind === 'note' && e.name === 'Entrada').position;
        const col = F.find(f => f[0] === 'c'), pool = E.find(e => e.primitive === 'pack:cave-pools')?.params.pools[0];
        V.push({ name: 'entrada', cam: [start[0] + 3.5, 1.9, start[2] + 2], at: [start[0] - 2, 1.6, start[2] - 1] });
        if (col) V.push({ name: 'coluna', cam: [col[1] + 4, 1.8, col[2] + 2], at: [col[1], 2, col[2]] });
        if (pool) V.push({ name: 'poca', cam: [pool[0] + 2.5, 1.7, pool[1] + 2], at: [pool[0], 0.1, pool[1]] });
      }
      // pedra de perto, com a luz rasante da tocha
      const near = E.filter(e => e.kind === 'wall' && torch).map(w => ({ w, d: Math.hypot((w.a[0] + w.b[0]) / 2 - torch.position[0], (w.a[1] + w.b[1]) / 2 - torch.position[2]) })).sort((a, b) => a.d - b.d)[0];
      if (near) {
        const w = near.w, dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1], L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L;
        const mx = (w.a[0] + w.b[0]) / 2, mz = (w.a[1] + w.b[1]) / 2;
        const side = Math.sign((torch.position[0] - mx) * -uz + (torch.position[2] - mz) * ux) || 1;
        V.push({ name: 'pedra-perto', cam: [mx - ux * 0.9 - uz * side * 0.55, 1.6, mz - uz * 0.9 + ux * side * 0.55], at: [mx + ux * 0.6, 1.3, mz + uz * 0.6] });
      }
      V.push({ name: 'de-cima', cam: [0, 46, 4], at: [0, 0, 0] });
      return V;
    `);

    // 3) por vista: imagem, desenhos com e sem o que é novo, programas
    const progs0 = await ev(`return window.vtt.engine.renderer.info.programs.length;`);
    out.views[type] = [];
    for (const v of views) {
      const r = await ev(`
        const app = window.vtt, R = app.engine.renderer, P = app.engine.postfx;
        const raf = () => new Promise(r => requestAnimationFrame(r));
        app.cameras.setMode('orbit'); app.engine.camera.position.set(...${JSON.stringify(v.cam)}); app.cameras.controls.target.set(...${JSON.stringify(v.at)}); app.cameras.controls.update();
        for (let i = 0; i < 40; i++) await raf();
        const calls = async () => { const tot = [], was = R.info.autoReset, o0 = P.render; R.info.autoReset = false; P.render = function (...a) { R.info.reset(); try { return o0.apply(this, a); } finally { tot.push(R.info.render.calls); } }; for (let k = 0; k < 600 && tot.length < 20; k++) await raf(); P.render = o0; R.info.autoReset = was; tot.sort((x, y) => x - y); return tot[tot.length >> 1] ?? 0; };
        const fresh = Object.values(app.store.scene.entities).filter(e => /^pack:(dng-fill|dng-drip|cave-)/.test(e.primitive || '')).map(e => app.scenes.view(e.id)?.root).filter(Boolean).filter(o => o.visible);
        const all = await calls();
        for (const o of fresh) o.visible = false;
        const without = await calls();
        for (const o of fresh) o.visible = true;
        for (let i = 0; i < 10; i++) await raf();
        return { calls: all, added: all - without, programs: R.info.programs.length };
      `);
      out.views[type].push({ name: v.name, ...r });
      await page.screenshot({ path: `${outDir}/f5_${type}_${v.name}.png` });
    }
    const progs1 = await ev(`return window.vtt.engine.renderer.info.programs.length;`);
    info.programs = { antes: progs0, depois: progs1 };
  }

  const each = fn => PARTS.every(t => fn(out[t], t));
  out.checks.allViews = each(i => i.noView === 0);
  if (PARTS.includes('dungeon')) out.checks.wetStone = out.dungeon.wet > 0;
  if (PARTS.includes('cave')) out.checks.caveCeiling = out.cave.ceiling > 0 && out.cave.formations > 0;
  out.checks.drawsAdded = each((i, t) => out.views[t].every(v => v.added <= 40));
  out.checks.noCompileInGame = each(i => i.programs.depois === i.programs.antes);
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  out.checks.noErrors = out.errors.length === 0;
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
