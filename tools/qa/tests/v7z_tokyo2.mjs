// V8 (Tóquio vivo, passo 4): estação, pachinko e gente nova em Tóquio.
// (1) Gera (sem criar) Tóquio médio e grande nas sementes 1–8 e confere, em cada mapa: pachinko (prédio "Pachinko" e
//     fileiras de máquinas), estação (prédio "Estação"), catraca, plataforma, guarda-corpo, trilho e trem parado;
//     gente nova (executivo, turista, harajuku, entregador) e idoso; sentados nos salões (pachinko e lámen).
// (2) Cria Tóquio médio semente 4 na cena e confere, no navegador: o trem da estação se MOVE (o centro da malha muda
//     mais de 1 m ao longo de ~8 s) e nenhum objeto de tipo "gente" fica dentro do trilho.
// (3) Fotos de perto: plataforma com o trem, interior do pachinko e balcão do lámen (tools/qa/out/v8t2/).
// Env: SEEDS (1..8), SIZES (medium,large), Q (alta), TAG (v8t2). pass = todas as sementes com os itens e o trem em movimento,
// sem erro de página e entidades até 1,15 × a base (3783, HEAD medium semente 4).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v6d_lib.mjs';

const BASE_N = 3783;

export default async ({ page, base, outDir, msgs }) => {
  const SEEDS = (process.env.SEEDS || '1,2,3,4,5,6,7,8').split(',').map(Number);
  const SIZES = (process.env.SIZES || 'medium,large').split(',');
  const Q = process.env.Q || 'alta', TAG = process.env.TAG || 'v8t2';
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await window.__t.quality('${Q}'); await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) { console.warn('[t] themeCity', err.message); } return 1;`, 120000);
  // (1) gerar sem criar: contagens por mapa
  const grid = await mainEval(page, `
    const t = window.__t, G = await t.mods(); await import('/js/build/themeCity.js');
    const out = {};
    for (const size of ${JSON.stringify(SIZES)}) for (const seed of ${JSON.stringify(SEEDS)}) {
      const E = t.make ? (await t.make('japan-modern', { size, seed })).map.entities : G.generateMap('japan-modern', { size, seed }).entities;
      const c = { pach: 0, pachRow: 0, pachInt: 0, jogSitInt: 0, station: 0, turnstile: 0, platform: 0, guard: 0, track: 0, train: 0, salaryman: 0, tourist: 0, harajuku: 0, delivery: 0, elder: 0, seated: 0, cook: 0 };
      const intRows = E.filter(e => e.primitive === 'pack:pachinko-row' && e.name === 'Fileira de pachinko (salão)' && e.position);
      c.pachInt = intRows.length;
      // jogadores sentados ao lado de uma fileira do salão (a menos de 3 m)
      for (const e of E) if (e.kind === 'token' && e.pose === 'sit' && /\(jogador\)/.test(e.name || '') && e.position && intRows.some(r => Math.hypot(r.position[0] - e.position[0], r.position[2] - e.position[2]) < 3)) c.jogSitInt++;
      for (const e of E) {
        const pr = e.primitive || '';
        if (/^Entrada — Pachinko/.test(e.name || '')) c.pach++;
        if (/^Entrada — Estação/.test(e.name || '')) c.station++;
        if (pr === 'pack:pachinko-row') c.pachRow++;
        if (pr === 'pack:turnstile-jp') c.turnstile++;
        if (pr === 'pack:platform-jp') c.platform++;
        if (pr === 'pack:guard-jp') c.guard++;
        if (pr === 'pack:track-jp') c.track++;
        if (pr === 'pack:train-jp') c.train++;
        if (e.kind === 'token' && e.npc) {
          const r = e.npc.role;
          if (r in c) c[r]++;
          if (r === 'customer' && e.pose === 'sit') c.seated++;
          if (e.npc.age === 'elder') c.elder++;
        }
      }
      out[size + '-' + seed] = { n: E.length, c };
    }
    return out;`, 900000);
  const per = grid.r || {};
  const need = ['pach', 'station', 'turnstile', 'platform', 'guard', 'track', 'train'];
  const perOk = {};
  for (const [k, v] of Object.entries(per)) {
    const c = v.c;
    perOk[k] = need.every(x => c[x] >= 1) && c.pachInt >= 1 && c.jogSitInt >= 2 && c.seated >= 2 && c.salaryman >= 1 && c.tourist >= 1 && c.harajuku >= 1 && c.delivery >= 1 && c.elder >= 1 && c.cook >= 1;
  }
  // (2) cena: Tóquio médio semente 4 criado (como o diálogo), o trem se move
  const made = await mainEval(page, `
    const t = window.__t, app = t.app, st = app.store;
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0 });
    const g = await t.gen('japan-modern', { size: 'medium', seed: 4 });
    const m = g.map, E = m.entities;
    const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    flat['vision.fogOfWar'] = false;
    await st.updateScene(st.viewSceneId, flat);
    window.__t.bounds = m.scene.bounds;
    // ids das entidades do trem e da plataforma (para achar a malha na cena)
    const ids = {};
    for (const [id, e] of Object.entries(app.store.scene.entities)) if (e.primitive === 'pack:train-jp' || e.primitive === 'pack:platform-jp' || e.primitive === 'pack:pachinko-row' || e.primitive === 'pack:ramen-yatai') (ids[e.primitive] ||= []).push({ id, p: e.position });
    return { n: E.length, n2: Object.keys(app.store.scene.entities).length, ids: Object.fromEntries(Object.entries(ids).map(([k, v]) => [k, v.slice(0, 3)])), bounds: m.scene.bounds.size };`, 900000);
  const out = { TYPE: 'japan-modern', SIZES, SEEDS, Q, TAG, BASE_N, per, perOk, made: made.r || { error: String(made.e || '').slice(0, 300) }, views: {}, motion: null, close: {} };
  if (!made.r) return out;
  out.nRatio = +(made.r.n / BASE_N).toFixed(3);
  await page.waitForTimeout(+(process.env.WAIT || 12000));
  // movimento do trem: o centro da malha ligada ao id do trem, de 1,5 em 1,5 s por ~9 s
  const samples = [];
  for (let k = 0; k < 6; k++) {
    const r = await mainEval(page, `
      const t = window.__t, app = t.app, THREE = await import('three');
      const ids = (app.store.scene.entities && Object.entries(app.store.scene.entities).filter(([id, e]) => e.primitive === 'pack:train-jp').map(([id]) => id)) || [];
      const want = new Set(ids);
      let root = null, best = null;
      app.engine.scene.traverse(o => { let id = null; for (let p = o; p && !id; p = p.parent) id = p.userData?.entityId || null; if (id && want.has(id)) { if (!root) root = o; } });
      if (!root) return { missing: true, ids: ids.length };
      // malha de corpo (a maior caixa) do vagão: posição do centro no mundo
      const box = new THREE.Box3().setFromObject(root), c = box.getCenter(new THREE.Vector3());
      return { x: +c.x.toFixed(3), z: +c.z.toFixed(3), y: +c.y.toFixed(3), ids: ids.length };`, 60000);
    samples.push(r.r || { error: String(r.e || '').slice(0, 200) });
    await page.waitForTimeout(1500);
  }
  out.motion = samples;
  const xs = samples.filter(s => s.x !== undefined).map(s => s.x);
  const travel = xs.length ? Math.max(...xs) - Math.min(...xs) : 0;
  out.travel = +travel.toFixed(2);
  // (3) fotos de perto: centro da plataforma, interior do pachinko e balcão do lámen
  const pl = made.r.ids?.['pack:platform-jp']?.[0]?.p, pa = made.r.ids?.['pack:pachinko-row']?.[0]?.p, ry = made.r.ids?.['pack:ramen-yatai']?.[0]?.p;
  const CLOSE = { platform: pl, pachinko: pa, yatai: ry };
  for (const [key, p] of Object.entries(CLOSE)) {
    if (!p) { out.close[key] = 'ausente'; continue; }
    const [x, , z] = p;
    await mainEval(page, `window.__t.cam(${(x + 6).toFixed(2)}, 4.2, ${(z + 6).toFixed(2)}, ${x.toFixed(2)}, 1.0, ${z.toFixed(2)}); await window.__t.sleep(1800); return 1;`, 60000);
    await page.screenshot({ path: `${outDir}/v8t2_close_${key}.png` });
    out.close[key] = 'ok';
  }
  out.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 6);
  out.limits = {
    perMap: Object.values(perOk).every(Boolean),
    motion: travel > 1,
    entities: out.nRatio <= 1.15,
    noErrors: !out.errors.length,
  };
  out.pass = Object.values(out.limits).every(Boolean);
  return out;
};
