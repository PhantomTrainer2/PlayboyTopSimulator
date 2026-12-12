// V8 (P11) — terror psicológico no navegador: porta entreaberta (ajar: colisão = folha girada; abrir zera; "Fechar de vez"), espelho refletivo com sonda
// (cubemap) sem programas RENDER, porão enterrado/alagado a 0,9 m (token vadeia, não nada) e prédio visto de fora (anel de terra).
// Um navegador por vez (trava do run.mjs). Env: SIZE=medium SEED=1 Q=alta|ultra
// Uso (a partir de tools/qa): node run.mjs http://localhost:<porta> tests/x8_p11_psycho_nav.mjs out/x6_p11
import { writeFileSync } from 'node:fs';
import { setup, ev, cam, whiteFrac, errs } from './x5_jc_lib.mjs';
import { PD } from './x5_diag_progs_lib.mjs';
import { settleWarm } from './warm_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 1), Q = process.env.Q || 'alta';
  const out = { SIZE, SEED, Q, shots: {}, checks: {} };
  const ck = (n, ok, d) => { out.checks[n] = { ok: !!ok, d }; };
  await setup(page, base, Q);
  await ev(page, PD, 60000);                       // o hook entra ANTES da geração: o recompile do envMap da sonda (~400 ms depois de criar) também é medido
  await ev(page, `window.__pd.mark('gen'); return 1;`);
  // diagnóstico: cada captura de sondas (quando, forçada, quantos materiais refletivos ficaram com envMap, erro)
  await ev(page, `
    const sm = window.vtt.scenes, orig = sm.captureProbes.bind(sm); window.__cp = [];
    const cnt = () => { let n = 0, w = 0; sm.engine.scene.traverse(o => { if (!o.isMesh) return; for (const m of [].concat(o.material || [])) if (m?.userData?.reflective) { n++; if (m.envMap) w++; } }); return [n, w]; };
    sm.captureProbes = (force) => { const t = Math.round(performance.now()), probes = sm.viewsOf('probe').length; try { const r = orig(force); window.__cp.push({ t, force: !!force, probes, after: cnt() }); return r; } catch (err) { window.__cp.push({ t, force: !!force, probes, err: String(err).slice(0, 200) }); throw err; } };
    return 1;`);
  await ev(page, `
    const t = window.__t, st = t.app.store, app = t.app;
    const { createScene } = await import('/js/shared/entities.js');
    const mk = (await t.make('horror', ${JSON.stringify({ size: SIZE, seed: SEED, layout: 'psycho' })})).map;
    const sc = await app.socket.request('scene.create', { scene: createScene({ ...mk.scene, name: 'P11 psycho' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'environment.timeSpeed': 0, 'vision.fogOfWar': false });
    const g = await t.gen('horror', ${JSON.stringify({ size: SIZE, seed: SEED, layout: 'psycho' })});
    window.__t.map = g.map; window.__t.sid = sc.id;
    return g.n;`, 900000);
  const P = await ev(page, `return window.__t.map.psycho;`);
  const UY = 3, SY = 0.02;
  const rect = (L, name) => (L === 1 ? P.upper : P.base).find(r => r.name === name);
  const cxz = r => [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2];
  const cut = L => ev(page, `const lm = window.vtt.levels; lm.manual = ${L}; lm._t = 1; return 1;`);
  const warm = () => ev(page, `for (let i = 0; i < 240 && /Preparando gráficos/.test(document.body.innerText); i++) await new Promise(r => setTimeout(r, 500)); return 1;`, 200000);
  const shot = async (name, p, t, level, settle = 2200) => {
    await cut(level); await cam(page, p, t, settle); await warm();
    const buf = await page.screenshot({ timeout: 150000 });
    writeFileSync(`${outDir}/p11_${SIZE}_s${SEED}_${Q}_${name}.png`, buf);
    out.shots[name] = await whiteFrac(page, buf, [0, 0, 1, 1], 235);
  };
  const guard = async (name, fn) => { try { await fn(); } catch (e) { ck('passo ' + name, false, String(e.message).slice(0, 500)); } };

  // tokens de teste (criados ANTES do aquecimento: a 1ª ficha/token compila programas que não são do P11)
  const ward = P.upper.find(r => r.type === 'ward'), CI = P.base.find(r => r.type === 'cistern');
  await ev(page, `
    const st = window.vtt.store, { createEntity } = await import('/js/shared/entities.js');
    const w = ${JSON.stringify(ward)}, c = ${JSON.stringify(CI)};
    await st.createEntities([
      createEntity('token', { name: 'Vítima', position: [(w.x0 + w.x1) / 2, ${UY} + 0.02, (w.z0 + w.z1) / 2], level: 1, size: [1, 1.6, 1], vision: { enabled: false, range: 10, mode: 'normal' } }),
      createEntity('token', { name: 'Nadador', position: [c.x0 + 0.9, 0.02, c.z0 + 0.9], level: 0, size: [1, 1.6, 1], vision: { enabled: false, range: 10, mode: 'normal' } }),
    ]);
    await window.__t.sleep(1500); return 1;`);
  await cut(null);
  await cam(page, [0, 40, 0.1], [0, 0, 0], 2500);
  out.settle = await settleWarm(page, 120000);
  await warm();
  out.pdGen = await ev(page, `const r = window.__pd.report('gen', { full: true }); return { byVia: r.byVia, refl: r.fresh.filter(f => f.users.some(u => /reflective/.test(u))).map(f => ({ name: f.name, via: f.via, dt: f.dt, users: f.users, stack: (f.stack || []).slice(0, 6) })) };`);

  // ---------------------------------------------------------------- porta entreaberta
  await guard('porta', async () => {
    await ev(page, `window.__pd.mark('porta'); return 1;`);
    const r = await ev(page, `
      const app = window.vtt, st = app.store, THREE = await import('three');
      const doors = Object.values(st.scene.entities).filter(e => e.kind === 'door' && e.state === 'closed' && e.ajar > 0);
      if (!doors.length) return { err: 'sem porta entreaberta' };
      const ward = ${JSON.stringify(ward)};
      const near = d => Math.hypot((d.a[0] + d.b[0]) / 2 - (ward.x0 + ward.x1) / 2, (d.a[1] + d.b[1]) / 2 - (ward.z0 + ward.z1) / 2);
      doors.sort((p, q) => ((p.level ?? 0) === 1 ? 0 : 1e6) + near(p) - (((q.level ?? 0) === 1 ? 0 : 1e6) + near(q)));   // andar da enfermaria primeiro, perto da enfermaria
      const out = { n: doors.length, ids: doors.map(d => d.id), geo: doors.map(d => ({ id: d.id, a: d.a, b: d.b, lv: d.level ?? 0, ajar: d.ajar, bottom: d.bottom || 0 })) };
      const tok = Object.values(st.scene.entities).find(e => e.kind === 'token' && e.name === 'Vítima');
      const one = d => {
        const v = app.scenes.view(d.id); v.root.updateMatrixWorld(true);
        const segs = v.segments(), s = segs[0];
        const len = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]);
        const lf = v.parts.leaves[0];
        const tip = lf.obj.localToWorld(new THREE.Vector3(len, 0, 0));
        const tipErr = Math.hypot(tip.x - s.b[0], tip.z - s.b[1]);
        const dirX = (s.b[0] - s.a[0]), dirZ = (s.b[1] - s.a[1]), dl = Math.hypot(dirX, dirZ), ux = dirX / dl, uz = dirZ / dl;
        const mid = [s.a[0] + ux * dl * 0.5, s.a[1] + uz * dl * 0.5], px = -uz, pz = ux;
        const y = (d.bottom || 0) + 0.02;
        const hit = app.physics.constrain(tok, [mid[0] - px * 0.5, y, mid[1] - pz * 0.5], [mid[0] + px * 0.5, y, mid[1] + pz * 0.5]);
        // ponto médio da fresta (entre a ponta da folha e o batente b): longe do segmento de colisão
        const gap = [(s.b[0] + d.b[0]) / 2, (s.b[1] + d.b[1]) / 2];
        const gx = gap[0] - s.a[0], gz = gap[1] - s.a[1], tt = Math.max(0, Math.min(1, (gx * ux + gz * uz) / dl));
        const gapDist = Math.hypot(gx - ux * dl * tt, gz - uz * dl * tt);
        return { id: d.id, ajar: d.ajar, doorType: d.doorType, angleView: +v.angle.toFixed(3), tipErr: +tipErr.toFixed(4), segFlags: { move: s.move, vision: s.vision, light: s.light, sound: s.sound }, segLen: +dl.toFixed(3), blocked: hit.blocked, straightDiff: +Math.hypot(s.b[0] - d.b[0], s.b[1] - d.b[1]).toFixed(3), gapDist: +gapDist.toFixed(3), rotY: +lf.obj.rotation.y.toFixed(3) };
      };
      out.a = one(doors[0]);
      return out;`);
    out.door = r;
    ck('há portas entreabertas na cena (state closed + ajar)', !r.err && r.n >= 1, r);
    ck('colisão da porta entreaberta: a ponta do segmento fica a < 5 cm da ponta real da folha (posição de mundo)', r.a && r.a.tipErr < 0.05, r.a);
    ck('o segmento de colisão NÃO é a linha a-b (a folha está girada; fresta > 0,15 m)', r.a && r.a.straightDiff > 0.15 && r.a.gapDist > 0.1, r.a);
    ck('physics.constrain atravessando a folha entreaberta: bloqueado', r.a && r.a.blocked === true, r.a);
    // fotos da porta entreaberta (escuro, como no jogo) dos DOIS lados, antes de mexer nela
    {
      const g = r.geo[0], dx = g.b[0] - g.a[0], dz = g.b[1] - g.a[1], dl = Math.hypot(dx, dz), nx = -dz / dl, nz = dx / dl, mx = (g.a[0] + g.b[0]) / 2, mz = (g.a[1] + g.b[1]) / 2, by = g.bottom;
      await shot('porta_ladoA', [mx + nx * 2.1, by + 1.55, mz + nz * 2.1], [mx, by + 1.2, mz], g.lv, 2200);
      await shot('porta_ladoB', [mx - nx * 2.1, by + 1.55, mz - nz * 2.1], [mx, by + 1.2, mz], g.lv, 2200);
    }
    ck('o segmento mantém move/vision/light/sound (a fresta deixa passar luz e visão só por não haver parede ali)', r.a && r.a.segFlags.move && r.a.segFlags.vision && r.a.segFlags.light && r.a.segFlags.sound, r.a && r.a.segFlags);

    // menu: "Fechar de vez" aparece (e Abrir também); abrir por inteiro zera ajar e deixa o token passar
    const id = r.ids[0];
    r.menu = await ev(page, `
      const app = window.vtt, st = app.store, e = st.entity('${id}');
      app._contextMenu({ entity: e, x: 200, y: 200 });
      await new Promise(r => setTimeout(r, 300));
      const txt = [...document.querySelectorAll('.ctx-menu .ctx-item')].map(b => b.textContent);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); document.querySelector('.ctx-menu')?.remove();
      return txt;`);
    ck('menu da porta entreaberta oferece "Abrir" e "Fechar de vez"', r.menu.some(t => /Abrir/.test(t)) && r.menu.some(t => /Fechar de vez/.test(t)), r.menu);
    const o = await ev(page, `
      const app = window.vtt, st = app.store, id = '${id}', e0 = st.entity(id);
      const THREE = await import('three');
      await st.interact(id, 'toggle');
      await new Promise(r => setTimeout(r, 2600));
      const e = st.entity(id), v = app.scenes.view(id);
      const tok = Object.values(st.scene.entities).find(x => x.kind === 'token' && x.name === 'Vítima');
      const dx = e.b[0] - e.a[0], dz = e.b[1] - e.a[1], dl = Math.hypot(dx, dz), ux = dx / dl, uz = dz / dl, mid = [e.a[0] + dx / 2, e.a[1] + dz / 2];
      const y = (e.bottom || 0) + 0.02;
      const hit = app.physics.constrain(tok, [mid[0] + uz * 0.5, y, mid[1] - ux * 0.5], [mid[0] - uz * 0.5, y, mid[1] + ux * 0.5]);
      return { state: e.state, ajar: e.ajar, segs: v.segments().length, angle: +v.angle.toFixed(3), blocked: hit.blocked };`);
    out.opened = o;
    ck('depois de interact(toggle): state open, ajar 0 e o token passa (sem segmento)', o.state === 'open' && !o.ajar && o.segs === 0 && o.blocked === false && o.angle > 0.9, o);
    // "Fechar de vez" numa segunda porta entreaberta
    if (r.ids[1]) {
      const c = await ev(page, `
        const app = window.vtt, st = app.store, id = '${r.ids[1]}';
        await st.interact(id, 'close');
        await new Promise(r => setTimeout(r, 2600));
        const e = st.entity(id), v = app.scenes.view(id), s = v.segments()[0];
        return { state: e.state, ajar: e.ajar, angle: +v.angle.toFixed(3), straight: Math.hypot(s.b[0] - e.b[0], s.b[1] - e.b[1]) < 0.001 };`);
      out.closedFully = c;
      ck('"Fechar de vez" (close): continua closed, ajar 0, folha fecha por inteiro e a colisão volta a ser a linha a-b', c.state === 'closed' && !c.ajar && c.angle < 0.05 && c.straight, c);
    }
    out.pdPorta = await ev(page, `const r = window.__pd.report('porta', { full: true }); return { byVia: r.byVia, before: r.before, after: r.after, fresh: r.fresh.map(f => ({ name: f.name, via: f.via, users: f.users, closestDiff: f.closestDiff, stack: (f.stack || []).slice(0, 10) })) };`);
    ck('0 programas RENDER ao interagir com a porta entreaberta', !(out.pdPorta.byVia.RENDER > 0), out.pdPorta);
    // mestre tranca/destrói uma entreaberta: ajar zera (inclusive pelos módulos destruction/trancas, via interactHooks) — fora da janela do PD (cadeado = sprite)
    if (r.ids[2]) {
      const l = await ev(page, `
        const app = window.vtt, st = app.store, id = '${r.ids[2]}', stt = () => ({ state: st.entity(id).state, ajar: st.entity(id).ajar });
        const w = async () => new Promise(r => setTimeout(r, 700)), o = {};
        await st.interact(id, 'lock'); await w(); o.locked = stt();
        await st.interact(id, 'unlock'); await w(); o.unlocked = stt();
        return o;`);
      ck('lock zera ajar (porta trancada) e unlock volta a closed sem ajar', l.locked.state === 'locked' && !l.locked.ajar && l.unlocked.state === 'closed' && !l.unlocked.ajar, l);
    }
    const lastId = r.ids[r.ids.length - 1];
    if (r.ids.length >= 4) {
      const l = await ev(page, `
        const app = window.vtt, st = app.store, id = '${lastId}', stt = () => ({ state: st.entity(id).state, ajar: st.entity(id).ajar });
        const w = async () => new Promise(r => setTimeout(r, 700)), o = { start: stt() };
        await st.interact(id, 'destroy'); await w(); o.destroyed = stt();
        await st.interact(id, 'repair'); await w(); o.repaired = stt();
        return o;`);
      ck('destroy e repair (hooks dos módulos) zeram ajar: a porta reparada volta fechada e SEM entreabrir', l.start.ajar > 0 && l.destroyed.state === 'destroyed' && !l.destroyed.ajar && l.repaired.state === 'closed' && !l.repaired.ajar, l);
    }
  });

  // ---------------------------------------------------------------- sala de espelhos
  await guard('espelhos', async () => {
    const m = await ev(page, `const ents = Object.values(window.vtt.store.scene.entities); return { mir: ents.filter(e => e.primitive === 'pack:psy-mirror').map(e => ({ id: e.id, pos: e.position, rot: e.rotation, refl: e.params?.refl })), probes: ents.filter(e => e.kind === 'probe').map(e => ({ id: e.id, pos: e.position, radius: e.radius })) };`);
    out.mirrors = { n: m.mir.length, probes: m.probes };
    ck('1 sonda na cena e todos os espelhos com refl', m.probes.length === 1 && m.mir.length >= 1 && m.mir.every(x => x.refl), m);
    await ev(page, `window.__pd.mark('espelho'); return 1;`);
    const MR = P.upper.find(r => r.type === 'mirror'), mc = cxz(MR);
    const m0 = m.mir.find(x => x.pos[0] > MR.x0 && x.pos[0] < MR.x1 && x.pos[2] > MR.z0 && x.pos[2] < MR.z1) || m.mir[0];
    const r0 = m0.rot[1], nx = Math.sin(r0), nz = Math.cos(r0);
    await shot('espelhos', [m0.pos[0] + nx * 2.6, UY + 1.55, m0.pos[2] + nz * 2.6], [m0.pos[0], UY + 1.15, m0.pos[2]], 1, 2600);
    await shot('espelhos_perto', [m0.pos[0] + nx * 1.4 + Math.cos(r0) * 0.5, UY + 1.6, m0.pos[2] + nz * 1.4 - Math.sin(r0) * 0.5], [m0.pos[0], UY + 1.2, m0.pos[2]], 1, 2200);
    // o motor atribuiu o cubemap da sonda aos espelhos?
    out.env = await ev(page, `
      const app = window.vtt; let n = 0, withEnv = 0, ssr = 0;
      const pv = app.scenes.viewsOf('probe')[0];
      app.engine.scene.traverse(o => { if (!o.isMesh) return; for (const m of [].concat(o.material || [])) if (m?.userData?.reflective) { n++; if (m.envMap && m.envMap === pv?.texture) withEnv++; } });
      const THREE2 = await import('three'); const diag = [];
      app.engine.scene.traverse(o => { if (!o.isMesh) return; for (const m of [].concat(o.material || [])) if (m?.userData?.reflective && diag.length < 4) { const p = o.getWorldPosition(new THREE2.Vector3()); const env = app.scenes.envFor([p.x, p.y, p.z]); diag.push({ envMap: m.envMap ? m.envMap.uuid.slice(0, 6) : null, probeTex: pv?.texture?.uuid.slice(0, 6) || null, envForOk: !!env, pos: [+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1)], vis: o.visible, matName: m.name || m.type, dirty: pv?.dirty, hasMap: !!m.map }); } });
      return { reflective: n, withEnv, hasProbe: !!pv, probePos: pv?.e?.position, probeRadius: pv?.e?.radius, diag, reflDirty: app.scenes._reflectDirty };`);
    out.captures = await ev(page, `return window.__cp;`);
    ck('espelhos refletivos recebem o envMap da sonda (cubemap capturado)', out.env.reflective >= 1 && out.env.withEnv === out.env.reflective, { env: out.env, captures: out.captures });
    out.pdEspelho = await ev(page, `const r = window.__pd.report('espelho', { full: true }); return { byVia: r.byVia, before: r.before, after: r.after, fresh: (r.fresh || []).slice(0, 6).map(f => ({ name: f.name, via: f.via, users: f.users, closestDiff: f.closestDiff, stack: (f.stack || []).slice(0, 8) })) };`);
    ck('0 programas RENDER ao entrar na sala de espelhos', !(out.pdEspelho.byVia.RENDER > 0), out.pdEspelho);
    // (depois do relatório do PD: a captura do cubemap é render de cubo e contaria como RENDER)
    // recaptura forçada: nada de "feedback loop" do WebGL (o espelho usa o próprio cubemap que está sendo escrito)
    const e0 = msgs.length;
    await ev(page, `window.vtt.scenes.captureProbes(true); await new Promise(r => setTimeout(r, 1200)); return 1;`);
    const gl = msgs.slice(e0).filter(s => /feedback|INVALID_OPERATION|GL_/i.test(s));
    out.glAfterRecapture = gl.slice(0, 4);
    ck('recaptura da sonda sem erro/aviso de WebGL (feedback loop)', gl.length === 0, gl.slice(0, 4));
  });

  // ---------------------------------------------------------------- porão alagado
  await guard('porao', async () => {
    await ev(page, `window.__pd.mark('porao'); return 1;`);
    const tw = await ev(page, `
      const app = window.vtt, st = app.store, W = app.water.world;
      const tok = Object.values(st.scene.entities).find(e => e.kind === 'token' && e.name === 'Nadador');
      const w = Object.values(st.scene.entities).find(e => e.kind === 'water');
      const res = [];
      for (const [dx, dz] of [[0, 0], [0.8, 0.4], [1.4, 0.3]]) { const x = tok.position[0] + dx, z = tok.position[2] + dz; const q = W.tokenWater(tok, x, z, 0.6); res.push(q ? { swim: q.swim, depth: +q.depth.toFixed(3), level: +q.level.toFixed(3), floorY: +q.floorY.toFixed(3) } : null); }
      return { waterY: w.position[1], depthProp: w.depth, size: tok.size, res };`);
    out.tokenWater = tw;
    // (um dos 3 pontos pode cair sobre um móvel/caixote: aceita 2 de 3 na profundidade do piso; swim tem que ser falso em todos)
    ck('água a 0,9 m, depth 0; token de 1,6 m no porão: vadeia (swim falso) com profundidade ~0,88', Math.abs(tw.waterY - 0.9) < 1e-6 && tw.res.every(q => q && q.swim === false) && tw.res.filter(q => Math.abs(q.depth - 0.88) < 0.06).length >= 2, tw);
    const CI2 = CI, cc = cxz(CI2);
    await shot('porao_cisterna', [CI2.x0 + 0.6, SY + 1.6, CI2.z0 + 0.6], [cc[0], SY + 0.9, cc[1]], 0, 2600);
    const BL = rect(0, 'BL'), SB = rect(0, 'SB'), [blx, blz] = cxz(BL), [sbx, sbz] = cxz(SB);
    await shot('porao_escada', [blx, SY + 1.6, blz], [sbx, SY + 1.2, sbz], 0, 2200);
    const cps = await ev(page, `return Object.values(window.vtt.store.scene.entities).filter(e => e.kind === 'token' && e.corpse && (e.level ?? 0) === 0).map(e => e.position);`);
    const nCorpses = await ev(page, `return window.__t.map.entities.filter(e => e.kind === 'token' && e.corpse && e.level === 0).length;`); // nem toda semente tem o corpo (a sala do necrotério pode ser a da porta marcada)
    out.corpses = { gerados: nCorpses, naCena: cps };
    ck('o corpo do porão (quando o mapa tem) fica em lugar seco (acima da água, visível)', cps.length === nCorpses && cps.every(p => p[1] > 0.9), out.corpses);
    if (cps[0]) await shot('porao_corpo', [cps[0][0] + 2.2, SY + 1.9, cps[0][2] + 2.2], [cps[0][0], cps[0][1] + 0.2, cps[0][2]], 0, 2400);
    const BV = rect(0, 'CBv'), [bvx] = cxz(BV);
    await shot('porao_corredor', [bvx, SY + 1.6, BV.z0 + 1], [bvx, SY + 1.0, BV.z1 - 1], 0, 2200);
    out.pdPorao = await ev(page, `const r = window.__pd.report('porao', { full: true }); return { byVia: r.byVia, before: r.before, after: r.after, fresh: (r.fresh || []).slice(0, 6).map(f => ({ name: f.name, via: f.via, users: f.users, closestDiff: f.closestDiff })) };`);
    ck('0 programas RENDER ao descer ao porão', !(out.pdPorao.byVia.RENDER > 0), out.pdPorao);
  });

  // ---------------------------------------------------------------- exterior (anel de terra, grade) e planta
  await guard('exterior', async () => {
    const W = P.W, D = P.D;
    const ents = await ev(page, `return Object.values(window.vtt.store.scene.entities).filter(e => e.name === 'Terreno do pátio').map(e => ({ y: e.position[1], t: e.params.thickness, w: e.params.w, d: e.params.d }));`);
    out.ring = ents;
    ck('4 lajes "Terreno do pátio" na cena, topo em 3,0', ents.length === 4 && ents.every(e => Math.abs(e.y - 3) < 1e-6), ents);
  });

  // ---------------------------------------------------------------- fotos CLARAS (só para olhar: dia, sem névoa, ambiente alto) — depois das janelas do PD (a névoa troca o programa)
  await guard('fotos claras', async () => {
    const W = P.W, D = P.D;
    await ev(page, `await window.vtt.store.updateScene(window.vtt.store.viewSceneId, { 'environment.ambient': 5, 'environment.timeOfDay': 13, 'environment.fog.enabled': false }); await new Promise(r => setTimeout(r, 1500)); return 1;`);
    await shot('claro_exterior_oblique', [W / 2 + 24, 10, D / 2 + 24], [0, 2.5, 0], 1, 3000);
    await shot('claro_exterior_chao', [W / 2 + 17, 1.7, 0.5], [0, 3.6, 0], 1, 2600);
    await shot('claro_exterior_canto', [W / 2 + 14, 4.2, D / 2 + 14], [W / 2 + 2, 2.4, D / 2 + 2], 1, 2600);
    await shot('claro_porao_corte', [W / 2 + 16, 0.9, D / 2 + 5], [0, 1.2, 0], 0, 2600);
    const MR = P.upper.find(r => r.type === 'mirror');
    const m = await ev(page, `return Object.values(window.vtt.store.scene.entities).filter(e => e.primitive === 'pack:psy-mirror').map(e => ({ pos: e.position, rot: e.rotation }));`);
    const m0 = m.find(x => x.pos[0] > MR.x0 && x.pos[0] < MR.x1 && x.pos[2] > MR.z0 && x.pos[2] < MR.z1) || m[0], r0 = m0.rot[1], nx = Math.sin(r0), nz = Math.cos(r0);
    await shot('claro_espelhos', [m0.pos[0] + nx * 2.6, UY + 1.55, m0.pos[2] + nz * 2.6], [m0.pos[0], UY + 1.15, m0.pos[2]], 1, 2600);
    await shot('claro_espelhos_amplo', [MR.x0 + 0.5, UY + 1.6, MR.z0 + 0.5], [(MR.x0 + MR.x1) / 2, UY + 1.2, (MR.z0 + MR.z1) / 2], 1, 2600);
    const dd = await ev(page, `return Object.values(window.vtt.store.scene.entities).filter(e => e.kind === 'door' && e.state === 'closed' && e.ajar > 0).map(e => ({ a: e.a, b: e.b, lv: e.level ?? 0, bottom: e.bottom || 0 }))[0] || null;`);
    if (dd) {
      const dx = dd.b[0] - dd.a[0], dz = dd.b[1] - dd.a[1], dl = Math.hypot(dx, dz), nx2 = -dz / dl, nz2 = dx / dl, mx = (dd.a[0] + dd.b[0]) / 2, mz = (dd.a[1] + dd.b[1]) / 2;
      await shot('claro_porta_entreaberta', [mx + nx2 * 1.9, dd.bottom + 1.5, mz + nz2 * 1.9], [mx, dd.bottom + 1.1, mz], dd.lv, 2400);
    }
    await shot('claro_porao_cisterna', [CI.x0 + 0.6, SY + 1.6, CI.z0 + 0.6], [(CI.x0 + CI.x1) / 2, SY + 0.9, (CI.z0 + CI.z1) / 2], 0, 2600);
    const BL = rect(0, 'BL'), SB = rect(0, 'SB');
    await shot('claro_porao_escada', [cxz(BL)[0], SY + 1.6, cxz(BL)[1]], [cxz(SB)[0], SY + 1.2, cxz(SB)[1]], 0, 2400);
  });

  out.errors = errs(msgs);
  ck('0 erros de console', out.errors.length === 0, out.errors);
  out.pass = Object.values(out.checks).every(c => c.ok);
  return out;
};
