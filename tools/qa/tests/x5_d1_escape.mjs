// V8 (D1, 5.1a) — anti-burla: em TODAS as masmorras (antiga, de enigmas, modular e catacumbas numa cidade) o token não sai
// escalando nem pulando. Por mapa: paredes com climb:false (lidas do store), tetos presentes, nenhum teto vira segmento
// de colisão horizontal (as portas continuam livres), parede NÃO escalável, escalada forçada (climb liberado de propósito)
// para no teto, pulo normal fica abaixo do teto e dentro dos limites.
// MAPS=dungeon,puzzle-dungeon,dungeon-modular,catacombs   SEED=7
import { joinGMsys, T2, D1, ev, genMap } from './x5_d1_lib.mjs';

const MAPS = (process.env.MAPS || 'dungeon,puzzle-dungeon,dungeon-modular,catacombs').split(',');

export default async ({ page, outDir, base, msgs }) => {
  const out = { maps: {} };
  await joinGMsys(page, base, 'dnd5e');
  await ev(page, T2);
  await ev(page, D1);
  for (const type of MAPS) {
    const R = out.maps[type] = { checks: {} };
    const ok = (k, v, info) => { R.checks[k] = v ? true : (info ?? false); };
    await ev(page, `await __t2.clear(); return 1;`, 120000);
    try {
      if (type === 'catacombs') {
        // cidade medieval com catacumbas (o gerador da cidade chama generateMap('dungeon'))
        R.gen = await genMap(page, 'horror-village', { size: 'small', seed: Number(process.env.SEED || 7) });
      } else R.gen = await genMap(page, type, { size: 'small', seed: Number(process.env.SEED || 7) });
    } catch (e) { R.gen = { error: String(e.message || e).slice(0, 300) }; ok('gerou', false, R.gen); continue; }
    ok('gerou', true);
    const info = await ev(page, `
      const d = __d1, st = window.vtt.store;
      const walls = d.ents().filter(e => e.kind === 'wall' && (${JSON.stringify(type)} !== 'catacombs' || /Parede da masmorra/.test(e.name || '')));
      const ceil = d.ents().filter(e => d.isCeil(e));
      const segIds = new Set(window.vtt.scenes.segments.map(s => s.id));
      return { walls: walls.length, noClimb: walls.filter(w => w.climb === false).length, ceilings: ceil.length, ceilInSegments: ceil.filter(c => segIds.has(c.id)).length, floors: d.floors().length, climbDefault: st.scene.climbDefault ?? null };`);
    R.info = info;
    ok('paredes climb:false (store)', info.walls > 0 && (type === 'catacombs' ? info.noClimb > 0 : info.noClimb === info.walls), info);
    ok('tetos presentes', info.ceilings > 0 && info.floors > 0, info);
    ok('teto não vira colisão horizontal (portas livres)', info.ceilInSegments === 0, info);
    await ev(page, `for (let i = 0; i < 200; i++) { const n = __d1.ents().filter(e => __d1.isCeil(e)).length; if (n && __d1.ceilViews().length >= n) break; await __d1.sleep(200); } await __d1.sleep(500); return 1;`, 90000);
    // pontos nas paredes
    const spots = await ev(page, `return __d1.wallSpots(6, 0.62, ${JSON.stringify(type === 'catacombs' ? 'Parede da masmorra' : null)});`);
    ok('achou pontos junto das paredes', spots.length >= 3, spots.length);
    // teto sobre cada ponto + parede não escalável
    const probe = await ev(page, `
      const app = window.vtt, d = __d1, res = [];
      for (const sp of ${JSON.stringify(spots)}) {
        const f = app.actions.findClimbable([sp.x, 0.02, sp.z], { dir: [-sp.n[0], -sp.n[1]], reach: 0.9, minFacing: 0.6 });
        const c = d.ceilAt(sp.x, sp.z, 1.2);
        res.push({ wall: sp.wall, ceil: Number.isFinite(c) ? +c.toFixed(2) : null, climbable: !!f && f.id === sp.wall });
      }
      return res;`);
    R.probe = probe;
    ok('nenhuma parede é escalável (findClimbable)', probe.every(p => !p.climbable), probe);
    ok('há teto sobre cada ponto (raio para cima)', probe.every(p => p.ceil !== null && p.ceil > 2.2 && p.ceil < 8), probe);
    // escalada forçada: libera climb numa parede e escala; o teto/abóbada tem que parar a subida
    if (spots[0]) {
      const sp = spots[0];
      const r = await ev(page, `
        const app = window.vtt, st = app.store, d = __d1;
        const B = (await import('/js/actions/util.js')).B, CL = await import('/js/actions/climb.js');
        const mk = await st.createEntities([{ kind: 'token', name: 'Escalador', position: [${sp.x}, 0.02, ${sp.z}], facing: Math.atan2(-${sp.n[0]}, -${sp.n[1]}), collider: { radius: 0.25, height: 1.7 }, ownerIds: [], vision: { enabled: false, range: 10, mode: 'normal' } }]);
        const id = mk.ids[0];
        await d.sleep(1200);
        await st.updateEntity(${JSON.stringify(sp.wall)}, { climb: 1 });
        await d.sleep(400);
        const face = app.actions.findClimbable([${sp.x}, 0.02, ${sp.z}], { dir: [${-sp.n[0]}, ${-sp.n[1]}], reach: 0.9, minFacing: 0.4 });
        if (!face) return { skipped: 'sem face mesmo com climb 1' };
        app.rules.check = async () => ({ ok: true, skipped: true });
        CL.startClimb(app, app.scenes.view(id), face, { source: 'auto' });
        let maxY = 0;
        for (let i = 0; i < 60; i++) {
          const C = B.climbs.get(id);
          if (C) C.stamina = 1;
          await d.sleep(150);
          const v = app.scenes.view(id); maxY = Math.max(maxY, v.displayPos.y);
        }
        const v = app.scenes.view(id);
        const ceil = d.ceilAt(${sp.x}, ${sp.z}, 1.2);
        await st.updateEntity(${JSON.stringify(sp.wall)}, { climb: false });
        return { maxY: +maxY.toFixed(2), ceil: Number.isFinite(ceil) ? +ceil.toFixed(2) : null, climbing: !!B.climbs.get(id) };`, 90000);
      R.forced = r;
      ok('escalada forçada para abaixo do teto', r.skipped ? true : (r.maxY + 1.7 <= (r.ceil ?? 99) + 0.1), r);
    }
    // pulo: não passa do teto
    const j = await ev(page, `
      const app = window.vtt, st = app.store, d = __d1;
      const sp = ${JSON.stringify(spots[0] || null)};
      if (!sp) return { skipped: true };
      const tok = Object.values(st.scene.entities).find(e => e.kind === 'token' && e.name === 'Escalador');
      if (!tok) return { skipped: 'sem token' };
      await st.updateEntity(tok.id, { position: [sp.x, 0.02, sp.z], climbing: null });
      await d.sleep(500);
      const v = app.scenes.view(tok.id);
      let maxY = 0;
      const jr = []; for (let k = 0; k < 4; k++) { jr.push(app.actions.jump(tok.id)); for (let i = 0; i < 40; i++) { await d.sleep(50); maxY = Math.max(maxY, v.displayPos.y); } await d.sleep(300); }
      const p = v.displayPos, inside = d.inside(p.x, p.z, -0.4);
      return { maxY: +maxY.toFixed(2), ceil: +d.ceilAt(sp.x, sp.z, 1.2).toFixed(2), inside, jr, own: app.interaction.canControl(tok) };`, 60000);
    R.jump = j;
    ok('pulo fica abaixo do teto e dentro do mapa', j.skipped ? true : (j.maxY + 1.7 < j.ceil && j.inside), j);
    await page.screenshot({ path: `${outDir}/d1_escape_${type}.png` });
  }
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  out.pass = Object.values(out.maps).every(m => Object.values(m.checks).every(v => v === true)) && !out.errors.length;
  return out;
};
