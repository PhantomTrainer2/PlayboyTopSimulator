// V5-D — escalada numa casa gerada de 2 andares (itens 50, 51, 24, 15):
//  A) 50: ao agarrar a parede o token fica TRAVADO enquanto o dado do teste de Escalar rola (W apertado e não sobe);
//     depois do resultado (sucesso) sobe.
//  B) 24: sobe pela fachada do térreo, passa para a parede do 1º andar (empilhada) e para embaixo do beiral do
//     telhado — não entra na casa nem atravessa o telhado.
//  C) 51: sem fôlego lá no alto → cai deitado e toma dano de queda (servidor: PV da ficha, pose 'lie', chat).
//  D) 50: falhou no teste → cai como sem fôlego (baixo: sem dano).
//  E) 24: por dentro da casa: a cabeça para embaixo do piso do 1º andar (não sobe atravessando o teto).
// Prints: climb-back.png (3ª pessoa, de costas), climb-side.png (de lado), climb-roof.png, fall-lie.png, climb-inside.png
import { joinAsGM } from '../lib.mjs';
import { ev, setupHouse, follow, look, sleep } from './v5d_lib.mjs';

export default async ({ page, outDir, base, msgs }) => {
  const out = {};
  await joinAsGM(page, base);
  const S = await setupHouse(page, { floors: 2 });
  out.setup = { n: S.n, eave: S.eave, walls: S.walls.length };
  // espera dados, ganchos e regras
  const spot = await ev(page, `
    const app = window.vtt, st = app.store;
    const walls = ${JSON.stringify(S.walls)};
    const r = 0.25;
    const res = { outside: null, inside: null };
    for (const w of walls.filter(w => w.bottom < 0.05)) {
      const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1], len = Math.hypot(dx, dz);
      if (len < 2) continue;
      const ux = dx / len, uz = dz / len;
      let nx = -uz, nz = ux;
      const mx = (w.a[0] + w.b[0]) / 2, mz = (w.a[1] + w.b[1]) / 2;
      if (mx * nx + mz * nz < 0) { nx = -nx; nz = -nz; } // normal para fora da casa
      const upper = walls.find(u => Math.abs(u.bottom - (w.bottom + w.height)) < 0.3 && Math.hypot((u.a[0] + u.b[0]) / 2 - mx, (u.a[1] + u.b[1]) / 2 - mz) < 0.5);
      for (let t = 0.8; t < len - 0.8; t += 0.25) {
        const cx = w.a[0] + ux * t, cz = w.a[1] + uz * t;
        for (const side of ['outside', 'inside']) {
          if (res[side]) continue;
          if (side === 'outside' && !upper) continue;
          const s = side === 'outside' ? 1 : -1;
          const p = [cx + nx * s * (w.th / 2 + r + 0.05), 0, cz + nz * s * (w.th / 2 + r + 0.05)];
          p[1] = app.scenes.surfaceHeightAt(p[0], p[2], 1.0);
          if (p[1] > 0.2) continue;
          const f = app.actions.findClimbable(p, { dir: [-nx * s, -nz * s], reach: 0.7, minFacing: 0.6 });
          if (!f || f.id !== w.id) continue;
          if (side === 'outside') {
            const ops = app.scenes.openingsFor?.(st.entity(upper.id)) || [];
            const tu = (cx - upper.a[0]) * (upper.b[0] - upper.a[0]) / Math.hypot(upper.b[0] - upper.a[0], upper.b[1] - upper.a[1]) + (cz - upper.a[1]) * (upper.b[1] - upper.a[1]) / Math.hypot(upper.b[0] - upper.a[0], upper.b[1] - upper.a[1]);
            if (ops.some(o => tu > o.t0 - 0.6 && tu < o.t1 + 0.6)) continue;
          } else {
            // por dentro: nada em volta (móvel encostado) até 0,7 m
            const near = Object.values(st.scene.entities).some(e => e.kind === 'prop' && !/floor|roof/.test(e.primitive || '') && Math.hypot(e.position[0] - p[0], e.position[2] - p[2]) < 0.9 && e.position[1] < 2.5);
            if (near) continue;
          }
          res[side] = { wall: w.id, upper: upper?.id || null, p, n: [nx * s, nz * s], face: f };
        }
      }
    }
    return res;
  `);
  out.spot = { outside: !!spot.outside, inside: !!spot.inside };
  if (!spot.outside) return { ...out, pass: false, error: 'sem ponto de escalada do lado de fora' };
  const T = S.tokId;
  // força o resultado do teste (o dado rola de verdade; só o "passou/falhou" é decidido pelo roteiro)
  await ev(page, `
    const app = window.vtt;
    const real = app.rules.check;
    window.__force = true; window.__checks = [];
    app.rules.check = async (...a) => { const t0 = performance.now(); const r = await real(...a); window.__checks.push({ ms: Math.round(performance.now() - t0), skipped: !!r?.skipped }); if (r && !r.skipped && window.__force !== null) r.ok = window.__force; return r; };
    app.socket.request('room.settings', { changes: { falls: { on: true, minFt: 10, perFt: 10, die: 6, maxDice: 20, prone: true, any: false } } });
    return true;`);
  const place = async sp => ev(page, `
    const app = window.vtt, sp = ${JSON.stringify(sp)};
    await app.store.updateEntity(${JSON.stringify(T)}, { position: sp.p, facing: Math.atan2(-sp.n[1], -sp.n[0]), pose: null, furniture: null });
    const v = app.scenes.view(${JSON.stringify(T)}); v.displayPos.set(...sp.p); v.targetPos.set(...sp.p);
    await new Promise(r => setTimeout(r, 600)); return v.displayPos.toArray();`);
  await place(spot.outside);
  await follow(page, T);
  const state = `(() => { const v = window.vtt.scenes.view(${JSON.stringify(T)}); const C = window.__B.climbs.get(${JSON.stringify(T)}); return { y: +v.displayPos.y.toFixed(3), x: +v.displayPos.x.toFixed(3), z: +v.displayPos.z.toFixed(3), climbing: !!C, pending: !!C?.pending, face: C?.face?.id || null, cy: C ? +C.y.toFixed(3) : null, st: C ? +C.stamina.toFixed(3) : null, jump: window.__B.jumps.has(${JSON.stringify(T)}), pose: v.e.pose || null, anim: v.custom?.controller?.curAnim || null }; })()`;
  await ev(page, `window.__B = (await import('/js/actions/util.js')).B; return true;`);
  // ---------------- A) trava enquanto o dado rola, depois sobe
  await page.keyboard.down('KeyW');
  const s0 = await ev(page, `const app = window.vtt; const v = app.scenes.view(${JSON.stringify(T)}); app.actions.climbStart(${JSON.stringify(T)}, ${JSON.stringify(spot.outside.face)}); return ${state};`);
  await sleep(700);
  const s1 = await ev(page, `return ${state};`);
  let s2 = s1, waited = 0;
  while (s2.pending && waited < 9000) { await sleep(250); waited += 250; s2 = await ev(page, `return ${state};`); }
  await sleep(1500);
  const s3 = await ev(page, `return ${state};`);
  out.A = { s0, s1, s2, s3, checks: await ev(page, 'return window.__checks;') };
  out.A.ok = s0.pending && s1.pending && Math.abs(s1.cy - s0.cy) < 0.02 && !s2.pending && s3.cy > s2.cy + 0.3;
  await page.screenshot({ path: `${outDir}/climb-back.png` });
  // ---------------- B) parede de cima + beiral do telhado
  let sb = s3, last = -1, still = 0;
  for (let i = 0; i < 80 && still < 6; i++) { await sleep(300); sb = await ev(page, `return ${state};`); if (Math.abs(sb.cy - last) < 0.005) still++; else still = 0; last = sb.cy; }
  const h = 1.7;
  const geo = await ev(page, `
    const app = window.vtt, v = app.scenes.view(${JSON.stringify(T)}), sp = ${JSON.stringify(spot.outside)};
    const w = app.store.entity(sp.wall);
    const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1], len = Math.hypot(dx, dz);
    const d = (v.displayPos.x - w.a[0]) * sp.n[0] + (v.displayPos.z - w.a[1]) * sp.n[1];
    return { distOut: +d.toFixed(3), size: v.e.size, scripts: window.__B.scripts.has(${JSON.stringify(T)}) };`);
  out.B = { final: sb, geo, eave: S.eave };
  out.B.ok = sb.climbing && sb.face === spot.outside.upper && sb.cy + h <= S.eave + 0.06 && geo.distOut > 0.2 && !geo.scripts;
  await page.screenshot({ path: `${outDir}/climb-roof.png` });
  await page.keyboard.up('KeyW'); // (W na câmera orbital anda com a câmera)
  const yawOut = Math.atan2(spot.outside.n[0], spot.outside.n[1]) * 180 / Math.PI;
  await look(page, [sb.x, sb.y, sb.z], { yaw: yawOut + 55, dist: 5, height: 0.4, wait: 1800 });
  await page.screenshot({ path: `${outDir}/climb-side.png` });
  await look(page, [sb.x, sb.y - 1, sb.z], { yaw: yawOut, dist: 7, height: 1.5, wait: 1500 });
  await page.screenshot({ path: `${outDir}/climb-wall.png` });
  await follow(page, T);
  // ---------------- C) sem fôlego no alto → cai deitado com dano
  const hp0 = await ev(page, `const a = window.vtt.store.actor(${JSON.stringify(S.actorId)}); return a?.data?.pv?.value ?? null;`);
  await ev(page, `window.__B.climbs.get(${JSON.stringify(T)}).stamina = 0.001; return true;`);
  let sc = null; waited = 0;
  do { await sleep(250); waited += 250; sc = await ev(page, `return ${state};`); } while (sc.pose !== 'lie' && waited < 8000);
  await sleep(800);
  const hp1 = await ev(page, `const a = window.vtt.store.actor(${JSON.stringify(S.actorId)}); return a?.data?.pv?.value ?? null;`);
  const chat = await ev(page, `return (window.vtt.store.state.chat || []).slice(-4).map(m => m.text || m.flavor || '').filter(Boolean);`);
  out.C = { sc, hp0, hp1, chat };
  out.C.ok = sc.pose === 'lie' && !sc.climbing && hp1 != null && hp0 != null && hp1 < hp0 && chat.some(t => /caiu de/.test(t)) && sc.y < 0.3;
  await look(page, [sc.x, sc.y, sc.z], { yaw: yawOut + 40, dist: 3.5, height: 1.6, wait: 1800 });
  await page.screenshot({ path: `${outDir}/fall-lie.png` });
  // ---------------- D) falhou no teste → cai (baixo: sem dano)
  await ev(page, `await window.vtt.store.updateEntity(${JSON.stringify(T)}, { pose: null }); window.__force = false; return true;`);
  await place(spot.outside);
  await follow(page, T);
  await sleep(1600); // passa o "anti-repetição" do teste (1,5 s)
  await page.keyboard.down('KeyW');
  const d0 = await ev(page, `window.vtt.actions.climbStart(${JSON.stringify(T)}, ${JSON.stringify(spot.outside.face)}); return ${state};`);
  await sleep(600);
  const d1 = await ev(page, `return ${state};`);
  let d2 = d1; waited = 0;
  while (d2.climbing && waited < 9000) { await sleep(200); waited += 200; d2 = await ev(page, `return ${state};`); }
  await page.keyboard.up('KeyW');
  await sleep(1200);
  const d3 = await ev(page, `return ${state};`);
  const hp2 = await ev(page, `const a = window.vtt.store.actor(${JSON.stringify(S.actorId)}); return a?.data?.pv?.value ?? null;`);
  out.D = { d0, d1, d2, d3, hp1, hp2 };
  out.D.ok = d0.pending && d1.pending && Math.abs(d1.cy - d0.cy) < 0.02 && !d2.climbing && d3.y < 0.3 && hp2 === hp1;
  // ---------------- E) por dentro: não atravessa o piso do 1º andar
  if (spot.inside) {
    await ev(page, `window.__force = true; const B = window.__B; window.__log = []; const set = B.climbs.set.bind(B.climbs), del = B.climbs.delete.bind(B.climbs);
      B.climbs.set = (k, v) => { window.__log.push('set ' + String(new Error().stack).split(String.fromCharCode(10)).slice(2, 5).join(' | ')); return set(k, v); };
      B.climbs.delete = k => { if (B.climbs.has(k)) window.__log.push('del ' + String(new Error().stack).split(String.fromCharCode(10)).slice(2, 6).join(' | ')); return del(k); };
      return true;`);
    await place(spot.inside);
    await follow(page, T);
    await sleep(1600);
    await page.keyboard.down('KeyW');
    await ev(page, `window.vtt.actions.climbStart(${JSON.stringify(T)}, ${JSON.stringify(spot.inside.face)}); return true;`);
    let se = await ev(page, `return ${state};`), maxY = 0; last = -1; still = 0;
    for (let i = 0; i < 50 && se.pending; i++) { await sleep(250); se = await ev(page, `return ${state};`); } // espera o dado
    for (let i = 0; i < 70 && still < 6; i++) { await sleep(300); se = await ev(page, `return ${state};`); maxY = Math.max(maxY, se.y); if (se.cy != null && Math.abs(se.cy - last) < 0.005) still++; else still = 0; last = se.cy ?? last; }
    await page.screenshot({ path: `${outDir}/climb-inside.png` });
    await page.keyboard.up('KeyW');
    out.E = { log: await ev(page, 'return window.__log;'), se, maxY, checks: await ev(page, 'return window.__checks;'), toasts: await ev(page, `return [...document.querySelectorAll('.toast')].map(t => t.textContent).slice(-5);`) };
    out.E.ok = maxY + h <= 2.85 && maxY > 0.5 && se.climbing && !se.pending;
  } else out.E = { skipped: true, ok: true };
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  out.pass = !!(out.A.ok && out.B.ok && out.C.ok && out.D.ok && out.E.ok && !out.errors.length);
  return out;
};
