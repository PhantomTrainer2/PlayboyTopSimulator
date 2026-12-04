// V8 (D1, 5.1c) — masmorra modular: gera (tempo), confere as 4 zonas (objetos-chave presentes e com malha real), luzes reais
// por sala, tamanhos de câmara/corredor e tira capturas em 3ª pessoa de cada zona (câmera 'follow' atrás de um token).
// SIZE=medium SEED=7 SHOTS=1
import { joinGMsys, T2, D1, ev, genMap } from './x5_d1_lib.mjs';

export default async ({ page, outDir, base, msgs }) => {
  const size = process.env.SIZE || 'medium', seed = Number(process.env.SEED || 7);
  const out = { size, seed, checks: {} };
  const ok = (k, v, info) => { out.checks[k] = v ? true : (info ?? false); };
  await joinGMsys(page, base, 'dnd5e');
  await ev(page, T2); await ev(page, D1);
  await ev(page, `await __t2.clear(); return 1;`, 120000);
  const mk = await ev(page, `const r = await __t2.make('dungeon-modular', { size: ${JSON.stringify(size)}, seed: ${seed} }); return { ms: r.ms, n: r.map.entities.length };`, 120000);
  out.make = mk;
  ok('gera em < 3 s', mk.ms < 3000, mk);
  out.gen = await genMap(page, 'dungeon-modular', { size, seed });
  const info = await ev(page, `
    const ents = __d1.ents(), by = n => ents.filter(e => (e.name || '').includes(n));
    const kinds = {}; for (const e of ents) kinds[e.kind] = (kinds[e.kind] || 0) + 1;
    const lights = ents.filter(e => e.kind === 'light');
    const room = e => (/\\((.+)\\)/.exec(e.name || '') || [])[1] || '?';
    const perRoom = {}; for (const l of lights) { const r = room(l); (perRoom[r] ||= { real: 0, shadow: 0, cold: 0 }); perRoom[r].real++; if (l.castShadow) perRoom[r].shadow++; if (/frio/i.test(l.name)) perRoom[r].cold++; }
    const floors = ents.filter(e => e.kind === 'prop' && /^Piso \\(/.test(e.name || '') && !/soleira/.test(e.name)).map(e => ({ n: e.name, x: e.position[0], z: e.position[2], w: e.params.w, d: e.params.d }));
    const vaults = ents.filter(e => /dng-vault|dng-chamber-vault/.test(e.primitive || '')).map(e => ({ p: e.primitive, h: e.params.h ?? e.params.crown, w: e.params.w, d: e.params.d ?? e.params.len }));
    const names = ['Escada de pedra', 'Mesa do corpo da guarda', 'Portão lacrado', 'Porta da cela 1', 'Potro', 'Jaula suspensa', 'Bancada de alquimia', 'Estante de frascos', 'Alavanca do portão do poço', 'Poço fundo', 'Baú da cripta', 'Sarcófago', 'Caixote do carcereiro', 'Pilar de pedra'];
    const present = Object.fromEntries(names.map(n => [n, by(n).length]));
    const doors = ents.filter(e => e.kind === 'door').map(e => ({ n: e.name, s: e.state }));
    const walls = ents.filter(e => e.kind === 'wall'), lint = walls.filter(w => w.bottom > 0.5);
    return { kinds, perRoom, floors, vaults, present, doors, walls: walls.length, lintels: lint.length, noClimb: walls.filter(w => w.climb === false).length, totalLights: lights.length, shadowLights: lights.filter(l => l.castShadow).length, scene: { climbDefault: window.vtt.store.scene.climbDefault ?? null } };`);
  out.info = info;
  for (const [n, c] of Object.entries(info.present)) ok('zona: ' + n, c > 0, c);
  ok('4 zonas com pisos próprios', ['Posto de guarda', 'Galeria de celas', 'Interrogatório e alquimia', 'Cripta e poço'].every(z => info.floors.some(f => f.n.includes(z))), info.floors.map(f => f.n));
  ok('luzes reais ≤ 6 por sala', Object.values(info.perRoom).every(r => r.real <= 6), info.perRoom);
  ok('luzes com sombra ≤ 1 por sala', Object.values(info.perRoom).every(r => r.shadow <= 1), info.perRoom);
  ok('paredes todas climb:false', info.noClimb === info.walls, [info.noClimb, info.walls]);
  ok('verga acima das portas', info.lintels > 0, info.lintels);
  const chambers = info.vaults.filter(v => v.p === 'dng-chamber-vault' && v.h >= 4.5);
  ok('câmaras 8×8 ou 10×12 com h 4,5–5', chambers.length >= 3 && chambers.every(v => (v.w === 8 && v.d === 8) || (v.w === 10 && v.d === 12)), chambers);
  // espera as malhas
  await ev(page, `for (let i = 0; i < 200; i++) { const n = __d1.ents().filter(e => /dng-/.test(e.primitive || '') || /^pack:dng/.test(e.primitive || '')).length; const v = window.vtt.scenes.viewsOf('prop').filter(v => v.content && /dng-/.test(v.e.primitive || '')).length; if (v >= n * 0.98) break; await __d1.sleep(200); } await __d1.sleep(800); return 1;`, 90000);
  const mesh = await ev(page, `
    const THREE = window.__THREE, vs = window.vtt.scenes.viewsOf('prop').filter(v => v.content && /dng-/.test(v.e.primitive || ''));
    let empty = [], tris = 0, meshes = 0;
    for (const v of vs) { let m = 0; v.content.traverse(o => { if (o.isMesh) { m++; const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3; } }); meshes += m; if (!m) empty.push(v.e.primitive + ':' + v.e.name); }
    return { views: vs.length, meshes, tris: Math.round(tris), empty: [...new Set(empty)].slice(0, 12) };`);
  out.mesh = mesh;
  ok('toda peça dng-* tem malha', mesh.empty.length === 0 && mesh.views > 0, mesh);
  if (process.env.SHOTS !== '0') {
    const gw = info.floors.find(f => f.n.includes('Galeria')).w;
    // [tag, piso, dx, dz (posição do token relativa ao centro do piso), tx, tz (alvo), dist, pitch]
    const shots = [
      ['A', 'Posto de guarda', 0.6, 1.2, -2.5, -1.2, 3.0, 0.4], ['A_stairs', 'Posto de guarda', -1.6, 0.0, -6.5, 0.0, 3.0, 0.35],
      ['B', 'Galeria de celas', -(gw / 2 - 1.2), 0.0, 4, 0, 1.6, 0.25], ['B_cell', 'Cela 1', 0.0, 0.8, 0, -2, 1.8, 0.45],
      ['C', 'Interrogatório e alquimia', -1.8, 0.0, 3.0, 0.0, 3.0, 0.4], ['C_alch', 'Interrogatório e alquimia', 0.0, 2.2, 0, -5, 3.0, 0.4],
      ['D', 'Cripta e poço', 0.0, -2.8, 0.0, 2.0, 3.0, 0.45],
    ];
    out.shots = [];
    for (const [tag, floorName, dx, dz, tx, tz, dist, pitch] of shots) {
      const r = await ev(page, `
        const app = window.vtt, st = app.store, fl = __d1.ents().find(e => e.kind === 'prop' && /^Piso \\(/.test(e.name || '') && e.name.includes(${JSON.stringify(floorName)}));
        if (!fl) return { error: 'sem piso ${floorName}' };
        const x = fl.position[0] + ${dx}, z = fl.position[2] + ${dz}, ax = fl.position[0] + ${tx}, az = fl.position[2] + ${tz};
        let tok = Object.values(st.scene.entities).find(e => e.kind === 'token' && e.name === 'Câmera D1');
        const facing = Math.atan2(ax - x, az - z);
        if (!tok) { const mk = await st.createEntities([{ kind: 'token', name: 'Câmera D1', position: [x, 0.02, z], facing, collider: { radius: 0.25, height: 1.7 }, ownerIds: [], vision: { enabled: false, range: 10, mode: 'normal' } }]); tok = { id: mk.ids[0] }; await __d1.sleep(1200); }
        else await st.updateEntity(tok.id, { position: [x, 0.02, z], facing });
        await __d1.sleep(700);
        await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'vision.globalLight': false });
        app.cameras.setMode('follow', { view: app.scenes.view(tok.id) });
        app.cameras.followDist = ${dist}; app.cameras.followPitch = ${pitch};
        await __d1.sleep(2500);
        return { x: +x.toFixed(1), z: +z.toFixed(1) };`, 60000);
      out.shots.push({ tag, ...r });
      await page.screenshot({ path: `${outDir}/d1_zone_${tag}.png` });
    }
  }
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  out.pass = Object.values(out.checks).every(v => v === true) && !out.errors.length;
  return out;
};
