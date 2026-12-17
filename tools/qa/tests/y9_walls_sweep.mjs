// V9 (1.1a) — VARREDURA DE PAREDES: em órbita, tática, rua (livre), dentro dos cômodos e 3ª pessoa, toda parede que aparece na tela
// (quadro de identificação, ver y9_walls_lib.mjs) tem de estar desenhada. Reprova se alguma parede visível sumiu por corte de distância/andar
// (cityLod), por malha escondida, por boundingSphere errada, por câmera dentro da parede ou por face de trás.
// Não reprova: bolha do raio-X em volta do MEU token (recorte parcial), corte de andar escolhido no seletor (levels), telhado oculto pelo mestre.
// PROTO=1 serve o protótipo da correção. Env: MAPS=village,city,… PRESET=alta|ultra|media SIZE=medium SEED=1 QUICK=1 (menos poses) SHOTS=1 (fotos dos piores casos)
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { ev, openMap, serveProto } from './y9_walls_lib.mjs';
const MAPS = (process.env.MAPS || 'village,city,hospital,dungeon,japan-feudal,cyberpunk').split(',');
const PRESET = process.env.PRESET || 'alta', SIZE = process.env.SIZE || 'medium', SEED = Number(process.env.SEED || 1), QUICK = process.env.QUICK === '1';
const OK_WHY = /^(xray|levels)$/; // comportamento proposital: não reprova

const SWEEP = (QUICK, seed) => `
  const Y = window.__y, app = window.vtt, st = app.store, T = Y.T, out = { fam: {}, worst: [], poses: 0, real: { n: 0, miss: 0, ex: [] } };
  let s = ${seed} * 7919 + 13; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const add = (fam, pose, r) => {
    const F = (out.fam[fam] ||= { poses: 0, seen: {}, miss: {}, missPx: {}, by: {} }); F.poses++; out.poses++;
    for (const [k, t] of Object.entries(r.tot)) F.seen[k] = (F.seen[k] || 0) + t.seen;
    for (const w of r.rows) {
      const k = w.kind; F.miss[k] = (F.miss[k] || 0) + 1; F.missPx[k] = (F.missPx[k] || 0) + w.lost;
      const key = (k === 'wall' ? 'wall-' + (w.outer === true ? 'externa' : w.outer === false ? 'interna' : 'solta') : k) + ' | ' + w.why;
      const B = (F.by[key] ||= { n: 0, px: 0, names: {} }); B.n++; B.px += w.lost; const nm = w.name || '?'; B.names[nm] = (B.names[nm] || 0) + 1;
      if (k === 'wall') out.worst.push({ fam, pose, name: w.name, outer: w.outer, why: w.why, px: w.px, lost: w.lost });
    }
  };
  const B = globalThis.__m.scene.bounds || { minX: -40, minZ: -40, size: 80 }, cx = B.minX + B.size / 2, cz = B.minZ + B.size / 2;
  const groups = [...Y.G.values()].sort((a, b) => (b.f.maxX - b.f.minX) * (b.f.maxZ - b.f.minZ) - (a.f.maxX - a.f.minX) * (a.f.maxZ - a.f.minZ));
  const pick = []; const N = ${QUICK ? 2 : 4}; for (let i = 0; i < Math.min(N, groups.length); i++) pick.push(groups[Math.floor(i * (groups.length - 1) / Math.max(1, Math.min(N, groups.length) - 1))] || groups[0]);
  const uniq = [...new Set(pick)];
  const AZ = ${QUICK ? 4 : 8};
  let k = 0; const step = async (fam, pose, fr = 3) => { await Y.settle(fr); add(fam, pose, Y.measure()); if (k++ % 12 === 0) { const c = await Y.checkReal(); out.real.n += c.n; out.real.miss += c.missN; if (c.missN && out.real.ex.length < 6) out.real.ex.push({ fam, pose, ...c }); } };
  const targets = uniq.length ? uniq.map(g => ({ x: (g.f.minX + g.f.maxX) / 2, z: (g.f.minZ + g.f.maxZ) / 2, y: (g.f.bottom ?? 0) + 1.5, rad: Math.hypot(g.f.maxX - g.f.minX, g.f.maxZ - g.f.minZ) / 2, g })) : [{ x: cx, z: cz, y: 1, rad: 6 }];
  // 1) órbita em volta de construções (perto, no limite do corte, longe)
  for (const t of targets) for (const d of ${QUICK ? '[10, 30]' : '[6, 18, 32, 60]'}) for (const el of ${QUICK ? '[0.35]' : '[0.3, 0.8]'}) for (let a = 0; a < AZ; a++) { const az = a / AZ * Math.PI * 2 + 0.2; Y.orbit(t.x, t.y, t.z, t.rad + d, el, az); await step('órbita', [+(t.rad + d).toFixed(1), el, +az.toFixed(2), t.g?.name || '']); }
  // 2) tática: mapa visto de cima
  for (const r of ${QUICK ? '[90]' : '[50, 90, 160]'}) for (const el of [0.6, 0.95]) for (let a = 0; a < ${QUICK ? 3 : 6}; a++) { const az = a / ${QUICK ? 3 : 6} * Math.PI * 2; Y.orbit(cx, 0, cz, r, el, az); await step('tática', [r, el, +az.toFixed(2)]); }
  // 3) rua: câmera livre a 1,7 m do chão, girando
  const out0 = (x, z) => ![...Y.G.values()].some(g => x > g.f.minX - 1 && x < g.f.maxX + 1 && z > g.f.minZ - 1 && z < g.f.maxZ + 1);
  const pts = []; for (let i = 0; i < 400 && pts.length < ${QUICK ? 4 : 12}; i++) { const x = cx + (rnd() - 0.5) * B.size * 0.75, z = cz + (rnd() - 0.5) * B.size * 0.75; if (groups.length && !out0(x, z)) continue; if (!groups.length) { const w = Object.values(st.scene.entities).filter(e => e.kind === 'prop' && e.primitive === 'floor' && e.position); if (w.length) { const f = w[Math.floor(rnd() * w.length)]; pts.push([f.position[0], f.position[2]]); continue; } } pts.push([x, z]); }
  for (const [x, z] of pts) { const y = Y.groundY(x, z) + 1.7; const gy = groups.length ? y : 1.7; for (let a = 0; a < AZ; a++) { Y.free(x, gy, z, a / AZ * Math.PI * 2); await step('rua', [+x.toFixed(1), +gy.toFixed(1), +z.toFixed(1), a]); } }
  // 4) dentro: pontos a 1,2 m das portas internas (cômodos e corredores), girando; 5) 3ª pessoa nos mesmos pontos
  const inPts = [];
  for (const t of targets) { if (!t.g) continue; const ds = Object.values(st.scene.entities).filter(e => e.kind === 'door' && e.groupId === t.g.id); const lv = new Map(); for (const d of ds) { const mx = (d.a[0] + d.b[0]) / 2, mz = (d.a[1] + d.b[1]) / 2, l = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]) || 1, nx = -(d.b[1] - d.a[1]) / l, nz = (d.b[0] - d.a[0]) / l; for (const q of [1, -1]) { const x = mx + nx * 1.2 * q, z = mz + nz * 1.2 * q, f = t.g.f; if (x < f.minX + 0.9 || x > f.maxX - 0.9 || z < f.minZ + 0.9 || z > f.maxZ - 0.9) continue; const L = Math.round((d.bottom || 0) * 2); if (!lv.has(L)) lv.set(L, []); lv.get(L).push([x, (d.bottom || 0), z]); } } for (const list of lv.values()) for (let i = 0; i < Math.min(${QUICK ? 1 : 3}, list.length); i++) inPts.push(list[Math.floor((i + 0.5) * list.length / Math.min(${QUICK ? 1 : 3}, list.length))]); }
  if (!inPts.length) for (const [x, z] of pts.slice(0, 8)) inPts.push([x, 0, z]);
  const IP = inPts.slice(0, ${QUICK ? 4 : 20});
  for (const [x, y, z] of IP) for (let a = 0; a < AZ; a++) { Y.free(x, y + 1.6, z, a / AZ * Math.PI * 2 + 0.1); await step('dentro', [+x.toFixed(1), +(y + 1.6).toFixed(1), +z.toFixed(1), a]); }
  const E = await import('/js/shared/entities.js');
  await st.createEntities([E.createEntity('token', { name: 'QA y9', position: [IP[0][0], IP[0][1] + 0.02, IP[0][2]], gravity: false })]); await window.__t.sleep(1200);
  const tk = Object.values(st.scene.entities).find(e => e.name === 'QA y9'), tv = tk && app.scenes.view(tk.id);
  out.token = !!tv;
  if (tv) {
    app.cameras.setMode('follow', { view: tv });
    for (const [x, y, z] of IP) {
      await st.moveToken(tk.id, [x, y + 0.02, z], 0).catch(() => 0); tv.displayPos.set(x, y + 0.02, z); tv.targetPos?.set?.(x, y + 0.02, z);
      for (let a = 0; a < AZ + 4; a++) { app.cameras.followYaw = a / (AZ + 4) * Math.PI * 2; app.cameras.followPitch = 0.22; app.cameras.followDist = 3.2; app.cameras.update(1); await window.__t.sleep(40); app.cameras.update(1); await step('3ª pessoa', [+x.toFixed(1), +y.toFixed(1), +z.toFixed(1), a, app.engine.camera.position.toArray().map(q => +q.toFixed(2))], 3); }
    }
    app.cameras.setMode('orbit');
    // 6) mestre de fora (órbita) com um token de foco DENTRO do prédio (o andar de referência do corte passa a ser o do token)
    const tg = targets.find(t => t.g); const ip = tg && IP.find(p => p[0] > tg.g.f.minX && p[0] < tg.g.f.maxX && p[2] > tg.g.f.minZ && p[2] < tg.g.f.maxZ);
    if (ip) {
      await st.moveToken(tk.id, [ip[0], ip[1] + 0.02, ip[2]], 0).catch(() => 0); tv.displayPos.set(ip[0], ip[1] + 0.02, ip[2]); tv.targetPos?.set?.(ip[0], ip[1] + 0.02, ip[2]);
      app.cameras.followTarget = tv; // a seleção/posse do token conta como foco
      for (let a = 0; a < AZ; a++) { const az = a / AZ * Math.PI * 2 + 0.2; Y.orbit(tg.x, tg.y, tg.z, tg.rad + 12, 0.3, az); await step('órbita + token dentro', [+(tg.rad + 12).toFixed(1), 0.3, +az.toFixed(2), tg.g.name]); }
      app.cameras.followTarget = null;
    }
    await st.deleteEntities([tk.id]).catch(() => 0);
  }
  out.worst.sort((a, b) => b.lost - a.lost); out.worstN = out.worst.length;
  const seenW = new Set(); out.worst = out.worst.filter(w => { const q = w.fam + w.why + w.name; if (seenW.has(q)) return false; seenW.add(q); return true; }).slice(0, 30);
  for (const F of Object.values(out.fam)) for (const b of Object.values(F.by)) b.names = Object.fromEntries(Object.entries(b.names).sort((p, q) => q[1] - p[1]).slice(0, 5));
  return out;`;

export default async ({ page, base, outDir, msgs }) => {
  const res = { preset: PRESET, maps: {} }; mkdirSync(path.resolve(outDir), { recursive: true });
  // PROTO=1: serve o protótipo da correção (tests/y9_proto_*.js) no lugar do arquivo do jogo — A/B sem tocar em public/
  await serveProto(page);
  let join = true;
  for (const type of MAPS) {
    try {
      const open = await openMap(page, base, type, { size: SIZE, seed: SEED, preset: PRESET, join, extra: /hospital|mall/.test(type) ? { style: 'modern' } : {} }); join = false;
      const r = await ev(page, SWEEP(QUICK, SEED), 1500000);
      // resumo por parede: quantas paredes visíveis sumiram (sem contar o que é proposital) e por quê
      const sum = { seen: 0, missing: 0, intended: 0, why: {} };
      for (const [fam, F] of Object.entries(r.fam)) { sum.seen += F.seen.wall || 0; for (const [k, b] of Object.entries(F.by)) if (k.startsWith('wall-')) { const why = k.split(' | ')[1]; if (OK_WHY.test(why) || (why === 'câmera-dentro-da-parede' && fam !== '3ª pessoa')) sum.intended += b.n; else { sum.missing += b.n; sum.why[k] = (sum.why[k] || 0) + b.n; } } }
      res.maps[type] = { open, sum, real: r.real, poses: r.poses, fam: r.fam, worst: r.worst };
      if (process.env.SHOTS === '1') {
        let i = 0;
        for (const w of r.worst.filter(q => !OK_WHY.test(q.why)).slice(0, 6)) {
          const p = w.pose; if (w.fam !== 'rua' && w.fam !== 'dentro') continue;
          await ev(page, `const Y = window.__y; Y.free(${p[0]}, ${p[1]}, ${p[2]}, ${p[3]} / ${QUICK ? 4 : 8} * Math.PI * 2 + ${w.fam === 'dentro' ? 0.1 : 0}); await Y.settle(8); return 1;`);
          await page.screenshot({ path: path.join(outDir, `y9_${type}_${PRESET}_${i++}.png`) });
        }
      }
    } catch (e) { res.maps[type] = { error: String(e.stack || e).slice(0, 900) }; join = !(await page.evaluate(() => !!document.querySelector('.scene-canvas')).catch(() => false)); }
    writeFileSync(path.join(outDir, `y9_sweep_${PRESET}${process.env.PROTO ? '_proto' : ''}.json`), JSON.stringify(res, null, 1));
  }
  res.summary = Object.fromEntries(Object.entries(res.maps).map(([k, m]) => [k, m.error ? { error: m.error } : { ...m.sum, real: `${m.real.miss}/${m.real.n}`, stuckWarm: m.open.stuckWarm }]));
  res.pass = Object.values(res.maps).every(m => !m.error && m.sum.seen > 0 && m.sum.missing === 0 && m.real.miss === 0) && !msgs.some(m => /pageerror/.test(m));
  return { pass: res.pass, preset: PRESET, summary: res.summary };
};
