// V9 (3.2g) — imagens do metrô (critério de aceite). Para cada cidade: mapa médio com `metro: true`, o trem é congelado
// no tempo pela própria entidade da linha (`metro.run = { on:false, off }`) e a câmera fotografa plataforma, rua,
// interior em 3ª pessoa, portas, escada, noite e a visão de cima (Auto e T).
// Uso (em tools/qa): CITIES=city GPU=1 node run.mjs http://localhost:3641 tests/y9_f3b_metrocli_img.mjs out/y9_f3b_metrocli
//   CITIES=city,japan-modern,cyberpunk,horror-city · SHOTS=plat,shut,street,inside,stairs,night,top · Q=media|alta
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
import { writeFileSync } from 'node:fs';

export const LIB = `
  const app = window.vtt, st = app.store, wait = ms => new Promise(r => setTimeout(r, ms));
  const L = await import('/js/shared/metroLine.js');
  // o OrbitControls não deixa a câmera abaixo do alvo: nas fotos da rua o limite sai
  const cam = (a, b) => { window.__t.cam(...a, ...b); const c = app.cameras.controls; c.maxPolarAngle = Math.PI; app.engine.camera.position.set(...a); c.target.set(...b); c.update(); };
  const lineE = () => Object.values(st.scene.entities).find(e => e.metro?.line);
  const stationE = k => { const all = Object.values(st.scene.entities); return all.filter(e => /metro-station/.test(e.primitive || '')).find(e => L.lineOfStation(all, e)?.st === k); };
  const local = (e, x, y, z) => { const c = Math.cos(e.rotation[1]), s = Math.sin(e.rotation[1]); return [e.position[0] + c * x + s * z, y, e.position[2] - s * x + c * z]; };
  /** Congela a linha: trem 0 parado na estação k há \`tau\` s, ou (run) a \`frac\` do trecho que sai dela. */
  const freeze = async (k, tau, frac) => {
    const e = lineE(), tt = L.timetable(e.metro.line);
    const at = tt.segs.findIndex(q => q.dwell && q.st === k);
    let t = tt.segs[at].t + tau;
    if (frac !== undefined) {
      let j = at + 1; while (j < tt.segs.length && !tt.segs[j].dwell) j++;
      const a = tt.segs[at].t + tt.segs[at].dur, b = j < tt.segs.length ? tt.segs[j].t : tt.T;
      t = a + (b - a) * frac;
    }
    await st.updateEntities([{ id: e.id, changes: { 'metro.run': { on: false, t0: 0, off: Math.round(t * 1000) } } }]);
    await wait(900);
    return app.metro.trains()[0];
  };
`;
export const run = (page, code, timeout = 120000) => mainEval(page, LIB + code, timeout).then(r => { if (!r.ok) throw new Error(r.e); return r.r; });

/** Cena nova com a cidade (tamanho médio, metrô ligado). */
export async function makeCity(page, type, extra = '') {
  return run(page, `
    const t = window.__t;
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: 'metro ${type}' }) });
    st.viewScene(sc.id); await wait(1500);
    const g = await t.gen('${type}', { size: 'medium', seed: 3, metro: true, night: false ${extra} });
    const m = g.map, flat = {};
    for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    flat['vision.fogOfWar'] = false; flat['vision.globalLight'] = true; flat.bounds = m.scene.bounds;
    await st.updateScene(st.viewSceneId, flat);
    await app.socket.request('scene.activate', { id: st.viewSceneId }, 30000);
    await wait(12000);
    for (let i = 0; i < 100 && !app.metro?.stats?.ready; i++) await wait(300);
    const e = lineE();
    return { scene: sc.id, line: e?.id || null, st: e?.metro.line.st.map(s => s.name), env: st.scene.environment, stats: app.metro?.stats };
  `, 900000);
}

export default async ({ page, base, outDir }) => {
  const cities = (process.env.CITIES || 'city').split(',');
  const want = new Set((process.env.SHOTS || 'plat,shut,street,inside,stairs,night,top').split(','));
  const out = { cities: {} };
  const save = () => writeFileSync(outDir + '/img.json', JSON.stringify(out, null, 1));
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await run(page, `await window.__t.quality('${process.env.Q || 'media'}'); return true;`);
  for (const city of cities) {
    const info = out.cities[city] = await makeCity(page, city);
    save();
    if (!info.line) continue;
    // custo parado na plataforma, ABAB na MESMA cena (metrô desenhado × escondido por camada): separa o custo do ruído
    if (city === 'city') {
      info.abab = await run(page, `
        await window.__t.quality('media'); await freeze(1, 8);
        const e = stationE(1), F = e.params.floor, s = e.params.side;
        cam(local(e, -8, F + 1.75, s * 4.3), local(e, 4, F + 1, s * 0.8)); await wait(3000);
        const isMetro = o => { if (o.name === 'metro-frota') return true; const x = o.userData?.entityId && st.entity(o.userData.entityId); return !!x && (/metro-/.test(x.primitive || '') || !!x.ride || x.npc?.role === 'commuter'); };
        const touched = [];
        app.engine.scene.traverse(o => { if (isMetro(o)) o.traverse(c => { if (c.isMesh || c.isSprite) touched.push([c, c.layers.mask]); }); });
        const runs = [];
        for (let i = 0; i < 6; i++) {
          const hide = i % 2 === 1;
          for (const [c, mask] of touched) c.layers.mask = hide ? (1 << 31) : mask;
          await wait(800);
          const m = await window.__t.measure(150);
          runs.push({ metro: !hide, calls: m.calls, cpu: m.cpu, gpu: m.gpu });
        }
        for (const [c, mask] of touched) c.layers.mask = mask;
        await window.__t.quality('${process.env.Q || 'media'}'); await wait(2000);
        return runs;`, 300000);
      save();
      console.error('[abab] ' + JSON.stringify(info.abab));
    }
    const shot = async name => {
      const y = await run(page, `await window.__t.frames(40);
        for (const v of app.scenes.tokens()) if (v.plate) v.plate.visible = false;
        for (const b of document.querySelectorAll('button')) { const r = b.getBoundingClientRect(); if (r.bottom > innerHeight - 170 && r.right > innerWidth - 120) b.style.visibility = 'hidden'; }
        await window.__t.frames(2); return +app.engine.camera.position.y.toFixed(2);`);
      (info.camY ||= {})[name] = y;
      await page.screenshot({ path: `${outDir}/${city}_${name}.png` });
    };
    // interface fora da foto (o viewport ocupa a janela toda)
    await run(page, `document.body.classList.add('ui-hidden'); await wait(800); return true;`);
    await page.addStyleTag({ content: '.topbar,.toolbar,.sidebar,.hotbar,.hud-box,.hud-toggle,.fps,.level-widget,.tp-look,.toast,.toasts{display:none!important}' });
    const look = (k, a, b) => run(page, `const e = stationE(${k}), s = e.params.side, F = e.params.floor; const A = local(e, ${a[0]}, F + ${a[1]}, ${a[2]} * s), B = local(e, ${b[0]}, F + ${b[1]}, ${b[2]} * s); cam(A, B); return true;`);
    const k = 1;
    if (want.has('plat') || want.has('shut')) {
      for (const [name, tau] of [['plat', 8], ['shut', 17]]) {
        if (!want.has(name)) continue;
        await run(page, `await freeze(${k}, ${tau}); return true;`);
        await look(k, [-8.2, 1.75, 4.3], [1.5, 1.0, 0.8]);
        await shot(name === 'plat' ? 'plataforma_portas_abertas' : 'plataforma_portas_fechadas');
        await look(k, [-1.5, 1.6, 4.4], [1.9, 1.0, 0.6]);
        await shot(name === 'plat' ? 'porta_aberta_perto' : 'porta_fechada_perto');
      }
    }
    if (want.has('street')) {
      await run(page, `
        const tr = await freeze(${k}, 0, 0.5), P = tr.cars[0], s = lineE().metro.line.floor;
        const nx = -P.dz, nz = P.dx;
        cam([P.x + nx * 11 + P.dx * 9, 1.7, P.z + nz * 11 + P.dz * 9], [P.x, s - 0.6, P.z]); return true;`);
      await shot('viaduto_rua');
      await run(page, `
        const tr = app.metro.trains()[0], P = tr.cars[1], s = lineE().metro.line.floor, nx = -P.dz, nz = P.dx;
        cam([P.x + nx * 8 + P.dx * 10, s + 3.2, P.z + nz * 8 + P.dz * 10], [P.x - P.dx * 3, s + 0.8, P.z - P.dz * 3]); return true;`);
      await shot('trem_no_viaduto');
    }
    if (want.has('stairs')) {
      await run(page, `await freeze(${k}, 8); return true;`);
      await run(page, `const e = stationE(${k}), p = e.params, s = p.side, x1 = p.stair.x1, dir = Math.sign(p.stair.x0 - p.stair.x1), lat = Math.abs(p.stair.z);
        cam(local(e, x1 - dir * 6, 2.2, s * (lat + 6.5)), local(e, x1 + dir * 7, 4.8, s * 3.5)); return true;`);
      await shot('escada');
    }
    if (want.has('inside')) {
      await run(page, `await freeze(${k}, 8); return true;`);
      const info2 = await run(page, `
        const { createEntity } = await import('/js/shared/entities.js');
        const e = stationE(${k}), p = e.params;
        const tr = app.metro.trains()[0], car = 1, P = tr.cars[car];
        const door = L.toLocal(P, ...[local(e, 0, 0, p.side * 2.2)].map(a => [a[0], a[2]])[0], {});
        const dx = door.x < 0 ? -2.1 : 2.1, w = L.toWorld(P, dx, tr.side * 2.0, {});
        const tk = createEntity('token', { name: 'Ana', position: [w.x, p.floor, w.z] });
        // cidade fantasma: trem vazio (só a personagem)
        const gente = Object.values(st.scene.entities).some(x => x.npc?.role === 'commuter');
        const extra = (gente ? [0, 1, 2] : []).map(i => createEntity('token', { name: 'Passageiro ' + (i + 1), position: [w.x, p.floor, w.z] }));
        const npc = Object.values(st.scene.entities).find(x => x.npc?.role === 'commuter')?.npc || { role: 'commuter', era: 'modern' };
        [tk, ...extra].forEach((x, i) => { x.npc = { ...npc, seed: 9001 + i * 77 }; });
        const folk = await import('/js/npc/cityFolk.js'); await folk.dressGenerated(app, [tk, ...extra]);
        const made = (await st.createEntities([tk, ...extra])).ids; await wait(2500);
        tk.id = made[0]; extra.forEach((x, i) => { x.id = made[i + 1]; });
        const line = lineE().id;
        await app.socket.request('metro.board', { sceneId: st.viewSceneId, id: tk.id, line, train: 0, car });
        const seats = [2, 9, 14];
        for (let i = 0; i < extra.length; i++) {
          const s = L.SEATS[seats[i]];
          await app.socket.request('metro.board', { sceneId: st.viewSceneId, id: extra[i].id, line, train: 0, car });
          try { await app.socket.request('metro.walk', { sceneId: st.viewSceneId, id: extra[i].id, x: s.x, z: Math.sign(s.z) * 0.5, f: s.f, final: true }); await app.socket.request('metro.sit', { sceneId: st.viewSceneId, id: extra[i].id, seat: seats[i] }); } catch (err) { console.warn('[t] sentar', err.message); }
          await wait(400);
        }
        await app.socket.request('metro.walk', { sceneId: st.viewSceneId, id: tk.id, x: 0.9, z: 0.1, f: Math.PI, final: true }).catch(err => console.warn('[t] andar', err.message));
        await wait(2500);
        app.interaction.clearSelection?.();
        window.__tk = tk.id;
        app.cameras.setMode('follow', { view: app.scenes.view(tk.id) });
        await window.__t.frames(60);
        return { ride: st.entity(tk.id).ride, all: extra.map(x => st.entity(x.id).ride) };`);
      out.cities[city].riders = info2;
      // câmera de 3ª pessoa atrás do personagem, olhando ao longo do vagão
      const follow = (yaw, dist, pitch) => run(page, `
        const tr = app.metro.trains()[0], e = st.entity(window.__tk), P = tr.cars[e.ride.c], c = app.cameras;
        const a = L.toWorld(P, e.ride.x + ${dist}, ${yaw}, {}), b = L.toWorld(P, e.ride.x - 1.5, 0, {});
        c.setMode('orbit'); app.engine.camera.position.set(a.x, P.y + ${pitch}, a.z); c.controls.target.set(b.x, P.y + 1.0, b.z); c.controls.update();
        return true;`);
      await run(page, `app.cameras.setMode('follow', { view: app.scenes.view(window.__tk) }); await window.__t.frames(50); return true;`);
      await shot('interior_3a_pessoa');
      await follow(0.25, 2.9, 1.75);
      await shot('interior_corredor');
      await follow(-7, 3, 3.2);
      await shot('interior_de_fora_janela');
    }
    if (want.has('top')) {
      await run(page, `await freeze(${k}, 8); return true;`);
      await run(page, `app.cameras.setMode('orbit'); app.levels.manual = null; const e = stationE(${k}); cam([e.position[0], 58, e.position[2] + 14], [e.position[0], 0, e.position[2]]); await wait(800); return true;`);
      await shot('topo_auto');
      await run(page, `app.levels.manual = 0; await wait(900); return true;`);
      await shot('topo_T');
      await run(page, `app.levels.manual = null; await wait(500); return true;`);
    }
    if (want.has('night')) {
      await run(page, `await st.updateScene(st.viewSceneId, { 'environment.sky': true, 'environment.skyPreset': 'night', 'environment.timeOfDay': 23, 'environment.ambient': 0.6 }); await freeze(${k}, 8); await wait(2500); return true;`);
      await look(k, [-9.5, 2.3, 5.5], [1, 0.8, 0.5]);
      await shot('noite_plataforma');
      await run(page, `
        const tr = await freeze(${k}, 0, 0.5), P = tr.cars[0], s = lineE().metro.line.floor, nx = -P.dz, nz = P.dx;
        cam([P.x + nx * 11 + P.dx * 7, 1.9, P.z + nz * 11 + P.dz * 7], [P.x, s - 0.6, P.z]); return true;`);
      await shot('noite_viaduto');
    }
    save();
  }
  return out;
};
