// V8 (D3b sobrados): aceite no navegador — fotos dentro dos 2 andares e da casa de maior g, porta, escada, colisão,
// programas de shader antes/depois de chegar perto de casa acesa, rebuildSegments parado.
// Env: SIZE (medium) SEED (3) LAYOUT ('') PARADO_S (10) LODFIX (1 = simula o corte por andar do cityLod com níveis absolutos nas 2 casas das fotos: contorna o bug de platô, só no navegador)
import { joinGMsys, T2, D2, ev, genMap } from './x5_d2_lib.mjs';
import { PD } from './x5_diag_progs_lib.mjs';
import { settleWarm } from './warm_lib.mjs';

export default async ({ page, outDir, base, msgs }) => {
  const SIZE = process.env.SIZE || 'medium', SEED = Number(process.env.SEED || 3), LAYOUT = process.env.LAYOUT || '', PARADO = Number(process.env.PARADO_S || 10), LODFIX = process.env.LODFIX === '1';
  const out = { size: SIZE, seed: SEED, checks: {}, shots: [] };
  const errCount = () => msgs.filter(m => /pageerror|\[error\]/i.test(m)).length;
  await joinGMsys(page, base, 'dnd5e');
  await ev(page, T2); await ev(page, D2); await ev(page, PD);
  await ev(page, `await __t2.quality('high'); return 1;`);
  const e0 = errCount();
  await genMap(page, 'medieval-city', { size: SIZE, seed: SEED, relief: 'hills', ...(LAYOUT ? { layout: LAYOUT } : {}) });
  const progs = {};
  const keys = {};
  const P = async k => { const r = await ev(page, `const R = window.vtt.engine.renderer; return { n: R.info.programs.length, keys: R.info.programs.map(p => (p.name || '') + '|' + String(p.cacheKey).length + '|' + String(p.cacheKey).slice(0, 600)) };`); progs[k] = r.n; keys[k] = r.keys; return r.n; };
  const shot = async (name, cam) => { await ev(page, `__t2.cam(${cam.join(',')}); await __t2.frames(50); return 1;`); await page.screenshot({ path: `${outDir}/${name}.png` }); out.shots.push(name); };

  // ---- sobrados e geometria (lado do navegador)
  const H = await ev(page, `
    const E = __d2.ents();
    const lit = new Set(E.filter(e => e.kind === 'light' && /^casa-/.test(e.groupId || '')).map(e => e.groupId));
    const rows = E.filter(e => e.primitive === 'pack:city-rowhouse' && e.params && e.params.open).map(e => ({ id: e.id, gid: e.groupId, x: e.position[0], y: e.position[1], z: e.position[2], th: e.rotation[1], W: +e.params.w, D: +e.params.d, g: +e.params.g, seed: e.params.seed | 0, jet: +e.params.jet, lit: lit.has(e.groupId) }));
    const closed = E.filter(e => e.primitive === 'pack:city-rowhouse' && !(e.params && e.params.open)).length;
    return { rows, closed, tokensInHouses: E.filter(e => e.kind === 'token' && /^casa-/.test(e.groupId || '')).length };`);
  out.rows = H.rows.length; out.closed = H.closed; out.inHouses = H.tokensInHouses;
  if (!H.rows.length) throw new Error('sem sobrados');
  const maxG = H.rows.reduce((a, b) => (b.g > a.g ? b : a));
  const litH = H.rows.filter(h => h.lit).sort((a, b) => a.g - b.g)[0] || H.rows[0];
  out.maxG = { g: maxG.g, gid: maxG.gid, lit: maxG.lit }; out.litHouse = { g: litH.g, gid: litH.gid };
  out.lodfix = LODFIX;
  if (LODFIX) {   // cityLod compara o andar ABSOLUTO da câmera (floor((y+0.6)/3)) com o level LOCAL das peças: em platô esconde o interior todo
    out.lodfixShift = await ev(page, `
      const st = window.vtt.store, E = __d2.ents(), res = [];
      for (const h of ${JSON.stringify([litH, maxG])}) {
        const base = Math.floor((h.y + h.g + 2.2) / 3), ups = [];
        for (const e of E) if (e.groupId === h.gid && typeof e.level === 'number') ups.push({ id: e.id, changes: { level: e.level + base } });
        await st.updateEntities(ups); res.push({ gid: h.gid, base, n: ups.length });
      }
      await new Promise(r => setTimeout(r, 1500)); return res;`);
  }
  const loc = (h, lx, lz) => { const c = Math.cos(h.th), s = Math.sin(h.th); return [h.x + lx * c + lz * s, h.z - lx * s + lz * c]; };
  const camIn = (h, lp, lt) => { const a = loc(h, lp[0], lp[2]), b = loc(h, lt[0], lt[2]); return [a[0], h.y + h.g + lp[1], a[1], b[0], h.y + h.g + lt[1], b[1]]; };
  const sgOf = h => (h.seed % 2 ? 1 : -1);

  // ---- programas: vista geral → rua perto da casa acesa → dentro → andar de cima
  const ri = SIZE === 'large' ? 150 : 110;
  await ev(page, `__t2.cam(0, ${ri * 1.2}, ${ri * 1.1}, 0, 0, 0); await __t2.frames(60); return 1;`);
  out.settle = await settleWarm(page, 120000);
  await P('geral');
  const tGeral = await ev(page, 'return performance.now();');
  const dxl = -sgOf(litH) * litH.W * 0.22;
  await shot('rowint_far_facade', camIn(litH, [dxl + 20, 12 - litH.g, litH.D / 2 + 48], [0, 3.5, 0]));
  await shot('rowint_far_facade_close', camIn(litH, [dxl + 8, 5 - litH.g, litH.D / 2 + 32], [0, 3.5, 0]));
  await shot('rowint_ext_lit', camIn(litH, [dxl + 3, 2.2 - litH.g + 0, litH.D / 2 + 9], [0, 3.5, 0]));
  await P('rua_casa_acesa');
  await shot('rowint_in_ground_lit', camIn(litH, [dxl, 1.6, litH.D / 2 - 0.9], [-sgOf(litH) * 1.0, 1.0, -litH.D / 2 + 1]));
  await P('dentro_terreo');
  await shot('rowint_in_ground_lit_b', camIn(litH, [sgOf(litH) * (litH.W / 2 - 1.0), 1.7, -litH.D / 2 + 1.0], [-sgOf(litH) * 1.5, 1.0, litH.D / 2 - 1]));
  await shot('rowint_in_upper_lit', camIn(litH, [sgOf(litH) * (litH.W / 2 - 1.0), 3 + 1.7, -litH.D / 2 + 1.0], [-sgOf(litH) * 1.5, 3 + 1.0, litH.D / 2 - 0.5]));
  await P('dentro_andar1');
  await shot('rowint_in_upper_lit_b', camIn(litH, [dxl, 3 + 1.6, litH.D / 2 - 0.4], [-sgOf(litH) * 1.0, 3 + 1.0, -litH.D / 2 + 1]));
  // casa de maior g
  const dxm = -sgOf(maxG) * maxG.W * 0.22;
  await shot('rowint_ext_maxg', camIn(maxG, [dxm + 3, 2.2, maxG.D / 2 + 9], [0, 3.5, 0]));
  await shot('rowint_in_ground_maxg', camIn(maxG, [dxm, 1.6, maxG.D / 2 - 0.9], [-sgOf(maxG) * 1.0, 1.0, -maxG.D / 2 + 1]));
  await shot('rowint_in_upper_maxg', camIn(maxG, [sgOf(maxG) * (maxG.W / 2 - 1.0), 3 + 1.7, -maxG.D / 2 + 1.0], [-sgOf(maxG) * 1.5, 3 + 1.0, maxG.D / 2 - 0.5]));
  await P('fim_fotos');
  out.programs = progs;
  { const a = new Set(keys.geral), b = keys.fim_fotos.filter(k => !a.has(k)); out.programsNovos = b.map(k => k.slice(0, 700)); }
  // critério: só programas compilados NO QUADRO (via RENDER) depois da marca 'geral' (compilar na geração/aquecimento é aceito)
  out.render = await ev(page, `return window.__pdLog.filter(x => x.via === 'RENDER' && x.t > ${tGeral}).map(x => ({ id: x.id, name: x.name, obj: x.obj, mat: x.mat, objMat: x.objMat, shadowPass: x.shadowPass, warmedBy: x.warmedBy, anc: x.ancestors, diff: x.closestDiff, stack: (x.stack || []).slice(0, 6) }));`);
  out.renderN = out.render.length;
  out.preCompile = await ev(page, `return window.__pdLog.filter(x => x.via === 'PRECOMPILE' && x.t > ${tGeral}).length;`);
  out.checks.zeroRenderPerto = out.renderN === 0;
  out.programsDelta = progs.fim_fotos - progs.geral;   // informativo (aquecimento de fundo pode somar; o critério é zeroRenderPerto)

  // ---- controle: um prédio de vários andares do castelo (torreão/trono) num platô alto — o interior some com a câmera dentro?
  out.keepLod = await ev(page, `
    const app = window.vtt, E = __d2.ents(), th = E.find(e => e.primitive === 'pack:royal-throne');
    if (!th) return null;
    const ids = E.filter(e => e.groupId === th.groupId).map(e => e.id);
    __t2.cam(th.position[0], th.position[1] + 1.7, th.position[2] + 3, th.position[0], th.position[1] + 1, th.position[2] - 3); await __t2.frames(30); await __t2.sleep(1800);
    let hid = 0; for (const id of ids) { const v = app.scenes.view(id); if (v && v._lodHidden) hid++; }
    return { y: th.position[1], parts: ids.length, hidden: hid, lod: app.cityLod.stats };`);
  if (LODFIX) { out.pass = false; out.note = 'LODFIX: níveis alterados (só fotos); porta/escada/colisão rodam sem LODFIX'; out.programs = progs; return out; }

  // ---- porta, escada e colisão (token andando com physics.constrain, passo 0,12 m)
  const walk = await ev(page, `
    const app = window.vtt, st = app.store, sid = st.viewSceneId, h = ${JSON.stringify(litH)};
    const { createEntity } = await import('/js/shared/entities.js');
    const surf = (x, z, y = 60) => app.scenes.surfaceHeightAt(x, z, y, null);
    const c = Math.cos(h.th), s = Math.sin(h.th), loc = (lx, lz) => [h.x + lx * c + lz * s, h.z - lx * s + lz * c];
    const sg = h.seed % 2 ? 1 : -1, dx = -sg * h.W * 0.22, sx = sg * (h.W / 2 - 0.8), zb = h.D / 2 - 1.25, zt = zb - 4.2, Yb = h.y + h.g;
    const start = loc(dx, h.D / 2 + 1.6);
    await st.createEntities([createEntity('token', { name: 'Visitante da casa', position: [start[0], surf(start[0], start[1], h.y + 3) + 0.05, start[1]], facing: 0, collider: { radius: 0.25, height: 1.7 } })], sid);
    await new Promise(r => setTimeout(r, 1500));
    const tokId = Object.values(st.state.scenes[sid].entities).find(e => e.name === 'Visitante da casa').id, tk = st.entity(tokId);
    const door = Object.values(st.state.scenes[sid].entities).find(e => e.kind === 'door' && e.groupId === h.gid);
    const out = { door: { id: door && door.id, state0: door && door.state } };
    const S = { x: start[0], y: surf(start[0], start[1], h.y + 3), z: start[1] };
    const go = (pts, label) => {   // pts locais [lx, lz]; devolve bloqueios e y final
      let { x, y, z } = S, blocked = 0, maxY = y, at = [];
      for (const [lx, lz] of pts) {
        const [tx, tz] = loc(lx, lz), cnt = Math.max(1, Math.ceil(Math.hypot(tx - x, tz - z) / 0.12));
        for (let q = 0; q < cnt; q++) {
          const nx = x + (tx - x) / (cnt - q), nz = z + (tz - z) / (cnt - q);
          const tv = app.scenes.view(tokId); if (tv && tv.displayPos) tv.displayPos.set(x, y, z);
          const yg = surf(nx, nz, y + 0.6), r = app.physics.constrain(tk, [x, y, z], [nx, yg, nz]);
          if (r.blocked) { blocked++; if (at.length < 3) at.push([+nx.toFixed(2), +y.toFixed(2), +nz.toFixed(2)]); }
          x = r.pos[0]; z = r.pos[2]; y = surf(x, z, y + 0.6); if (y > maxY) maxY = y;
        }
      }
      S.x = x; S.y = y; S.z = z;
      return { label, blocked, y: +y.toFixed(2), maxY: +maxY.toFixed(2), at, local: (() => { const dxw = x - h.x, dzw = z - h.z; return [+(dxw * c - dzw * s).toFixed(2), +(dxw * s + dzw * c).toFixed(2)]; })() };
    };
    const reset = (lx, lz, yy) => { const p = loc(lx, lz); S.x = p[0]; S.z = p[1]; S.y = yy; };
    const setDoor = async state => { await st.updateEntity(door.id, { state }); await new Promise(r => setTimeout(r, 1800)); };
    // 1) porta fechada: não passa
    if (door) await setDoor('closed');
    out.closedWalk = go([[dx, h.D / 2 - 1.0]], 'porta fechada (entrada)');
    // 2) porta aberta: passa
    reset(dx, h.D / 2 + 1.6, surf(...loc(dx, h.D / 2 + 1.6), h.y + 3));
    if (door) await setDoor('open');
    out.openWalk = go([[dx, h.D / 2 - 1.0]], 'porta aberta (entrada)');
    // 3) escada: do hall até o pé, sobe, patamar do 1º andar
    out.toStair = go([[dx, zb + 0.45], [sx, zb + 0.45]], 'hall -> pé da escada (patamar)');
    out.stairUp = go([[sx, zt - 0.2], [sx, zt - 0.9]], 'sobe a escada');
    out.upperExpectY = +(Yb + 3).toFixed(2);
    out.upperRoom = go([[0, zt - 1.0], [0, -1.0]], 'quarto do 1º andar');
    // 4) guarda-corpo: do quarto em direção ao vão da escada (x entre hx e parede) deve bloquear
    reset(0, (zt + zb) / 2, S.y);
    out.rail = go([[sx, (zt + zb) / 2]], 'guarda-corpo do vão (andar de cima)');
    // 5) parede do 1º andar: sai para a meeira
    reset(0, -1.8, Yb + 3);
    out.wallUp = go([[sg * (h.W / 2 + 1.0), -1.8]], 'meeira do 1º andar');
    // 6) volta ao térreo pela escada (desce)
    reset(sx, zt - 0.9, Yb + 3);
    out.down = go([[sx, zt - 0.1], [sx, zb + 0.6]], 'desce a escada');
    // 7) parede do térreo
    reset(0, -1.8, Yb);
    out.wallGround = go([[sg * (h.W / 2 + 1.0), -1.8]], 'meeira do térreo');
    reset(0, 0, Yb);
    out.backWall = go([[0, -h.D / 2 - 1.0]], 'fundos do térreo');
    out.groundY = +Yb.toFixed(2);
    return out;`, 300000);
  out.walk = walk;
  const W = walk;
  out.checks.portaFechadaBloqueia = W.closedWalk.blocked > 0;
  out.checks.portaAbertaPassa = W.openWalk.blocked === 0 && W.openWalk.local[1] < H.rows.find(r => r.gid === litH.gid).D / 2 - 0.5;
  out.checks.sobeEscada = Math.abs(W.stairUp.y - W.upperExpectY) < 0.35;
  out.checks.quartoAndar1 = W.upperRoom.y > W.upperExpectY - 0.35 && W.upperRoom.y < W.upperExpectY + 0.35;
  out.checks.guardaCorpoBloqueia = W.rail.blocked > 0;
  out.checks.meeiraAndar1Bloqueia = W.wallUp.blocked > 0;
  out.checks.desce = Math.abs(W.down.y - W.groundY) < 0.35;
  out.checks.meeiraTerreoBloqueia = W.wallGround.blocked > 0 && W.backWall.blocked > 0;

  // ---- rebuildSegments parado (cidade atual) e custo de caminhar perto
  const rb = await ev(page, `
    const sm = window.vtt.scenes; let n = 0; const o = sm.rebuildSegments; sm.rebuildSegments = function (...a) { n++; return o.apply(this, a); };
    await new Promise(r => setTimeout(r, ${PARADO * 1000}));
    sm.rebuildSegments = o; return n;`, 60000);
  out.rebuildSegmentsParado = { seconds: PARADO, n: rb };
  out.checks.rebuildParadoZero = rb === 0;
  out.checks.semErros = errCount() === e0;
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
