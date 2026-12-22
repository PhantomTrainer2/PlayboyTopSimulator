// V9 (2.2b) — "Fontes, mesas, muretas baixas e carros devem ser pulados em cima com Espaço": de frente para cada um, (S) só Espaço,
// parada, e (W) andando + Espaço → em pé EM CIMA (pés a ≤ 0,3 m do topo), continua lá 1,2 s depois, sem escalar. Chafarizes: a borda é o
// alvo; o centro (coluna) continua sólido e quem está na bacia consegue sair pulando. Controle: parede alta não é subida.
// Uso (em tools/qa): node run.mjs http://localhost:3460 tests/y9_f2b_ontop.mjs out/y9f2b   (ONLY=mesa,carro filtra)
import { joinAsGM } from '../lib.mjs';
import { setupHouse } from './v5d_lib.mjs';
import { ev, sleep, useDnd, watch, takeWatch, placeFollow } from './y9_f2b_lib.mjs';

export default async ({ page, outDir, base, msgs }) => {
  const out = { checks: [] };
  const ck = (n, ok, d) => out.checks.push({ n, ok: !!ok, d });
  await joinAsGM(page, base);
  await useDnd(page);
  const S = await setupHouse(page, { floors: 1, doll: true, tokenAt: [0, 0, 14] });
  const id = S.tokId;
  await watch(page, id);
  await ev(page, `const app = window.vtt; const real = app.rules.check.bind(app.rules); app.rules.check = async (i, k, o) => (k === 'climb' ? { ok: true, skipped: true } : real(i, k, o)); return 1;`);

  const objs = await ev(page, `
    const app = window.vtt, st = app.store, { createEntity } = await import('/js/shared/entities.js');
    const only = ${JSON.stringify(process.env.ONLY || '')}.split(',').filter(Boolean);
    const prop = (label, primitive, extra = {}) => ({ label, e: createEntity('prop', { name: label, primitive, ...extra }) });
    const wall = (label, height, thickness = 0.35) => ({ label, wall: true, e: createEntity('wall', { name: label, a: [-2, 0], b: [2, 0], height, thickness, bottom: 0 }) });
    const G = await import('/js/engine/generators.js');
    let city = []; try { city = G.generateMap('city', { size: 'small', seed: 3 }).entities; } catch { }
    const pick = (label, re) => { const h = city.find(e => e.kind === 'prop' && re.test(e.primitive || '')); if (!h) return { label, missing: re.source }; const e = JSON.parse(JSON.stringify(h)); delete e.groupId; delete e.level; delete e.locked; return { label, e }; };
    let list = [
      prop('mesa', 'pack:table-wood'), pick('mesa-cidade', /table/i),
      wall('mureta-1.1', 1.1), wall('mureta-0.8', 0.8, 0.25),
      pick('carro', /^veh:(car|sedan|hatch|taxi)/i),
      prop('chafariz-shopping', 'pack:mall-fountain'), prop('chafariz-pedra', 'pack:garden-fountain'), prop('chafariz-estatua', 'pack:lib-fountain', { params: { r: 1.3 } }),
      wall('parede-alta', 2.4),
    ].filter(o => !only.length || only.includes(o.label));
    let X = -30;
    for (const o of list) {
      if (o.missing) continue;
      if (o.wall) { o.e.a = [X - 2, 24]; o.e.b = [X + 2, 24]; } else { o.e.position = [X, 0, 24]; o.e.rotation = [0, 0, 0]; }
      o.X = X; X += 8;
    }
    const real = list.filter(o => !o.missing);
    const cr = await st.createEntities(real.map(o => o.e));
    (cr?.ids || []).forEach((nid, i) => { real[i].id = nid; });
    const t0 = Date.now();
    while (Date.now() - t0 < 45000) { if (real.every(o => { const v = app.scenes.view(o.id); return v && (o.wall || v.content); })) break; await new Promise(r => setTimeout(r, 300)); }
    await new Promise(r => setTimeout(r, 2000));
    app.scenes.rebuildSegments?.();
    return list.map(o => {
      if (o.missing) return { label: o.label, missing: o.missing };
      const segs = app.scenes.segments.filter(s => s.id === o.id || (s.vehicle && Math.hypot((s.a[0] + s.b[0]) / 2 - o.X, (s.a[1] + s.b[1]) / 2 - 24) < 4));
      if (!segs.length) return { label: o.label, noSegs: true };
      return { label: o.label, id: o.id, X: o.X, primitive: o.e.primitive || null, wall: !!o.wall,
        minZ: +(Math.min(...segs.flatMap(s => [s.a[1], s.b[1]])) - (o.wall ? o.e.thickness / 2 : 0)).toFixed(3),
        tops: [...new Set(segs.map(s => +(s.top ?? 0).toFixed(2)))].slice(0, 8), nseg: segs.length };
    });`, 180000);
  out.objs = objs;

  const summary = w => ({ climbed: w.some(s => s.c), maxY: +Math.max(0, ...w.map(s => s.y)).toFixed(2) });
  const reset = async () => { await ev(page, `const app = window.vtt, B = window.__B; if (B.climbs.has(${JSON.stringify(id)})) app.actions.letGo(${JSON.stringify(id)}); return 1;`); await sleep(900); };
  const jumpOn = async (o, mode) => {
    await placeFollow(page, id, [o.X, 0, +(o.minZ - (mode === 'S' ? 0.4 : 0.9)).toFixed(3)], Math.PI / 2);
    await sleep(300); await takeWatch(page);
    if (mode === 'S') { await page.keyboard.press('Space'); await sleep(1400); }
    else { await page.keyboard.down('KeyW'); await sleep(150); await page.keyboard.press('Space'); await sleep(250); await page.keyboard.up('KeyW'); await sleep(1300); }
    const w1 = await takeWatch(page);
    await sleep(1200);
    const w2 = await takeWatch(page);
    const a = w1[w1.length - 1] || {}, b = w2[w2.length - 1] || {};
    return { ...summary([...w1, ...w2]), at: [a.x, a.y, a.z], later: [b.x, b.y, b.z] };
  };

  for (const o of objs) {
    if (o.missing || o.noSegs) { ck(`${o.label}: objeto disponível`, false, o); continue; }
    if (o.label === 'parede-alta') {
      const r = await jumpOn(o, 'W'); await reset();
      ck('parede alta (2,4 m): não sobe nem escala', !r.climbed && r.later[1] < 0.2 && r.later[2] < o.minZ, r);
      continue;
    }
    const fountain = /chafariz/.test(o.label);
    const rim = fountain ? Math.min(...o.tops.filter(t => t > 0.2)) : null;
    for (const mode of ['S', 'W']) {
      const r = await jumpOn(o, mode);
      const tops = fountain ? [rim] : o.tops;
      const on = p => p[1] > 0.25 && tops.some(t => Math.abs(p[1] - t) <= 0.3) && p[2] > o.minZ - 0.15;
      ck(`${o.label} ${mode === 'S' ? 'Espaço parado' : 'andando + Espaço'}: em cima, sem escalar`, !r.climbed && on(r.at) && on(r.later), { ...r, tops: o.tops, minZ: o.minZ });
      if (o.label === 'carro' || fountain) await page.screenshot({ path: `${outDir}/f2b-ontop-${o.label}-${mode}.png` });
      await reset();
    }
    if (fountain) {
      // centro sólido: da borda, andar para o centro por 2 s não entra na coluna
      await placeFollow(page, id, [o.X, rim, +(o.minZ + 0.08).toFixed(3)], Math.PI / 2); await sleep(400); await takeWatch(page);
      await page.keyboard.down('KeyW'); await sleep(2000); await page.keyboard.up('KeyW'); await sleep(600);
      const w = await takeWatch(page), last = w[w.length - 1] || {};
      const dist = +Math.hypot(last.x - o.X, last.z - 24).toFixed(3);
      ck(`${o.label}: o centro continua sólido`, !summary(w).climbed && dist > 0.45, { dist, last: [last.x, last.y, last.z] });
      // sair: de dentro, virado para fora, andando + Espaço → do lado de fora (ou em cima da borda)
      await placeFollow(page, id, [o.X, last.y ?? rim, +(24 - 1.0).toFixed(3)], -Math.PI / 2); await sleep(400); await takeWatch(page);
      await page.keyboard.down('KeyW'); await sleep(150); await page.keyboard.press('Space'); await sleep(1600); await page.keyboard.up('KeyW'); await sleep(600);
      const w3 = await takeWatch(page), l3 = w3[w3.length - 1] || {};
      const d3 = +Math.hypot(l3.x - o.X, l3.z - 24).toFixed(3);
      ck(`${o.label}: dá para sair da bacia pulando`, d3 > 1.3, { d3, last: [l3.x, l3.y, l3.z] });
      await reset();
    }
  }
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  out.pass = out.checks.every(c => c.ok) && !out.errors.length;
  out.summary = out.checks.map(c => `${c.ok ? 'PASS' : 'FAIL'} ${c.n}`);
  return out;
};
