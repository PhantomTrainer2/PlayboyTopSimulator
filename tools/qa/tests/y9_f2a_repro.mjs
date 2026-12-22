// V9 (bloco 2.1) — reprodução no navegador dos defeitos de colisão/anti-queda/linha de visão no código ATUAL (o teste tem que FALHAR
// antes da correção e PASSAR depois). Um mestre + uma jogadora; cenas montadas à mão (paredes, cadeira, mesa, terreno com morro) e a
// taverna gerada (varredura dos pontos de levantar de cadeiras e camas). Andar em 3ª pessoa é o laço real (app.interaction._tick)
// com passo de tempo fixo (1/30 s e 0,1 s = teto do motor), sem teclado.
//   G (2.1g) ataque através de parede: alvo do golpe (meleeTarget) e portão de linha de visão (combatRules.losGate, novo).
//   A (2.1a) borda do mapa: andar correndo para fora da área da cena; jogadora manda token.move para fora (servidor aceita?).
//   H (2.1h) sentar/levantar: cadeira de frente para parede e para mesa; varredura da taverna gerada.
//   F (2.1f) encostar: clique direito na parede (ponto do chão ATRÁS da parede), junta de duas paredes (prompt), folga do corpo.
//   B (2.1b/c/d) terreno: subir morro íngreme a 0,1 s, terreno levantado debaixo do token, "Carregar" braseiro morro acima.
// Uso (em tools/qa): node run.mjs http://localhost:3400 tests/y9_f2a_repro.mjs out/y9_f2a
// PROTO=1: instala antes do bloco B o protótipo do mods/groundGuard.js (tests/y9_f2a_proto_groundGuard.js) — prova do conserto 2.1b/c/d.
import { joinAsGM, mainEval } from '../lib.mjs';
import { joinPlayer } from './y9_lib.mjs';
import { serve } from './y9_walls_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const ev = async (pg, code, t = 120000) => { const r = await mainEval(pg, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const out = { checks: [] };
  const ck = (n, ok, d) => out.checks.push({ n, ok: !!ok, d });
  const proto = process.env.PROTO === '1';
  if (proto) await serve(page, { 'mods/groundGuard.js': 'y9_f2a_proto_groundGuard.js' });
  out.proto = proto;
  const roomId = await joinAsGM(page, base);
  const P = await joinPlayer(browser, base, roomId, 'Jogadora F2A', msgs);
  const gm = (c, t) => ev(page, 'const app = window.vtt, st = app.store, F = window.__f2a; const wait = ms => new Promise(r => setTimeout(r, ms));\n' + c, t);

  // ---------------------------------------------------------------- ajudantes na página
  await ev(page, `
    const app = window.vtt, st = app.store, C = app.characters;
    const { createEntity } = await import('/js/shared/entities.js');
    const Gm = await import('/js/shared/geometry.js');
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const R = C.DEFAULT_RECIPE;
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0, 'environment.timeOfDay': 13 });
    const F = window.__f2a = {
      createEntity, Gm,
      doll: (name, pos, facing = 0, extra = {}) => createEntity('token', { name, position: pos, facing, media: C.media(R), size: C.tokenSize(R), collider: { radius: 0.25, height: 1.7 }, ...extra }),
      async add(list, ms = 1800) { const r = await st.createEntities(list); await wait(ms); return r?.ids || []; },
      async clear() { app.interaction.select?.([]); app.cameras.setMode('orbit'); const ids = Object.keys(st.scene?.entities || {}); for (let i = 0; i < ids.length; i += 400) await st.deleteEntities(ids.slice(i, i + 400)); await wait(700); },
      by: n => Object.values(st.scene.entities).find(e => e.name === n),
      pos: id => { const v = app.scenes.view(id); return v ? [v.displayPos.x, v.displayPos.y, v.displayPos.z].map(n => +n.toFixed(3)) : null; },
      /** anda em 3ª pessoa pelo laço real: direção fixa (mundo), passo dt fixo, correndo ou não; devolve a trilha [x,y,z] */
      walk(id, dx, dz, secs, dt, run = false) {
        const v = app.scenes.view(id), Cm = app.cameras, B = Cm.bindings;
        Cm.setMode('follow', { view: v });
        const D = v.displayPos.clone().set(dx, 0, dz).normalize();
        Cm.followMoveInput = () => D.clone();
        const own = B && Object.prototype.hasOwnProperty.call(B, 'isDown'), orig = B?.isDown;
        if (B) B.isDown = k => (k === 'move.run' ? run : orig.call(B, k));
        const tr = [];
        try { for (let t = 0; t < secs - 1e-9; t += dt) { app.interaction._tick(dt); const p = v.displayPos; tr.push([p.x, p.y, p.z]); } }
        finally { delete Cm.followMoveInput; if (B) { if (own) B.isDown = orig; else delete B.isDown; } }
        return tr;
      },
      /** segmentos que bloqueiam o corpo (raio r, faixa y..y+1,7) sobrepostos ao ponto */
      overlap(x, z, y, r = 0.25, skip = null) {
        const out = [];
        for (const s of [...app.physics.near(x, z, 1.2)]) {
          if (!s.move || (skip && skip.has(s.id))) continue;
          if (s.top !== undefined && (s.top <= y + 0.05 || s.bottom >= y + 1.7)) continue;
          const d = Gm.distPointSegment(x, z, s.a[0], s.a[1], s.b[0], s.b[1]).d;
          if (d < (s.thickness || 0) / 2 + r - 0.02) { const e = st.entity(s.id); out.push({ id: s.id, kind: e?.kind, name: e?.name || e?.primitive || null, d: +d.toFixed(3), th: s.thickness || 0 }); }
        }
        return out;
      },
      /** centro dentro do contorno fechado (retângulo) de um objeto */
      insideProp(x, z, y, skip = null) {
        const g = new Map();
        for (const s of [...app.physics.near(x, z, 3)]) { if (!s.move || s.thickness || !s.id || (skip && skip.has(s.id))) continue; if (s.top !== undefined && (s.top <= y + 0.05 || s.bottom >= y + 1.7)) continue; let l = g.get(s.id); if (!l) g.set(s.id, l = []); l.push(s); }
        const hits = [];
        for (const [id, l] of g) {
          if (l.length < 3) continue;
          const same = (p, q) => Math.abs(p[0] - q[0]) < 1e-3 && Math.abs(p[1] - q[1]) < 1e-3; // só contorno FECHADO (a escada é um U aberto: não cerca nada)
          if (!l.every(s => [s.a, s.b].every(P => l.some(o => o !== s && (same(P, o.a) || same(P, o.b)))))) continue;
          let sg = 0, ok = true;
          for (const s of l) { const c = (s.b[0] - s.a[0]) * (z - s.a[1]) - (s.b[1] - s.a[1]) * (x - s.a[0]); const k = c > 0 ? 1 : -1; if (sg && k !== sg) { ok = false; break; } sg = k; }
          if (ok) hits.push(st.entity(id)?.name || st.entity(id)?.primitive || id);
        }
        return hits;
      },
    };
    return 1;`);

  // ================================================================ G (2.1g) ataque através de parede
  out.G = await gm(`
    await F.clear();
    await F.add([F.createEntity('wall', { name: 'Parede G', a: [-4, 0], b: [4, 0], height: 3, thickness: 0.2 }), F.doll('Atacante', [0, 0, -0.55], Math.PI / 2), F.doll('Alvo', [0, 0, 0.55], -Math.PI / 2), F.doll('Alvo livre', [6, 0, 0.55], -Math.PI / 2), F.doll('Atacante livre', [6, 0, -0.55], Math.PI / 2)]);
    const AM = await import('/js/engine/actionMode.js'), CR = await import('/js/engine/combatRules.js');
    const A = F.by('Atacante'), T = F.by('Alvo'), A2 = F.by('Atacante livre'), T2 = F.by('Alvo livre');
    const av = app.scenes.view(A.id), av2 = app.scenes.view(A2.id);
    const dir = av.displayPos.clone().set(0, 0, 1);
    const mt = AM.meleeTarget(app, av, dir, 1.8, 100), mt2 = AM.meleeTarget(app, av2, dir.clone(), 1.8, 100);
    const o = av.displayPos.clone(); o.y += 1.2;
    const ray = AM.castRay(app, o, dir.clone(), 3, A.id);
    return {
      meleeTargetComParede: mt ? { kind: mt.kind, id: mt.id === T.id ? 'Alvo' : mt.id } : null,
      meleeTargetSemParede: mt2 ? { kind: mt2.kind, id: mt2.id === T2.id ? 'Alvo livre' : mt2.id } : null,
      rangeGateComParede: app.rangeGate(A.id, T.id, 1.9),
      castRayComParede: ray.kind,
      losGateExiste: typeof CR.losGate === 'function',
      losGateComParede: CR.losGate ? CR.losGate(app, A.id, T.id) : 'função ausente',
      losGateSemParede: CR.losGate ? CR.losGate(app, A2.id, T2.id) : 'função ausente',
    };`);
  ck('G1 corpo a corpo: com parede no meio o golpe NÃO escolhe o token do outro lado (meleeTarget)', out.G.meleeTargetComParede?.kind !== 'token', out.G);
  ck('G2 portão de linha de visão (combatRules.losGate) recusa com parede e libera sem parede', out.G.losGateExiste && out.G.losGateComParede && !out.G.losGateSemParede, out.G);
  ck('G0 controle: sem parede o golpe acha o alvo', out.G.meleeTargetSemParede?.kind === 'token', out.G);

  // ================================================================ A (2.1a) borda do mapa
  out.A = await gm(`
    await F.clear();
    const pid = Object.values(st.state.users).find(u => u.role === 'player')?.id;
    await st.updateScene(st.viewSceneId, { bounds: { minX: -15, minZ: -15, size: 30 } });
    await F.add([F.doll('Andarilho', [12, 0, 0], 0, { ownerIds: pid ? [pid] : [] })]);
    const T = F.by('Andarilho');
    const tr = F.walk(T.id, 1, 0, 3, 1 / 30, true);
    const maxX = Math.max(...tr.map(p => p[0]));
    await wait(700);
    app.cameras.setMode('orbit');
    await st.moveToken(T.id, [12, 0, 0], 0); await wait(900);
    return { id: T.id, pid, bounds: st.scene.bounds, andarMaxX: +maxX.toFixed(2), final: F.pos(T.id) };`);
  const tokA = out.A.id;
  out.A.jogadora = await ev(P.page, `const st = window.vtt.store; try { await st.moveToken(${JSON.stringify(tokA)}, [40, 0, 0], 0); return 'enviado'; } catch (e) { return 'recusado: ' + e.message; }`);
  out.A.servidor = await gm(`await wait(1200); return st.entity(${JSON.stringify(tokA)})?.position;`);
  ck('A1 andando correndo, o token não passa da borda (x ≤ 15 − 0,25)', out.A.andarMaxX <= 14.76, out.A);
  ck('A2 servidor não aceita token de jogador fora da borda (token.move para x = 40)', Array.isArray(out.A.servidor) && out.A.servidor[0] <= 14.76, out.A);
  await gm(`await st.updateScene(st.viewSceneId, { bounds: { minX: -50, minZ: -50, size: 100 } }); return 1;`);

  // ================================================================ H (2.1h) sentar / levantar
  const sitCase = (label, extra) => gm(`
    await F.clear();
    await F.add([F.createEntity('prop', { name: 'Cadeira H', primitive: 'pack:chair-wood', position: [0, 0, 0], rotation: [0, 0, 0] }), ${extra}, F.doll('Sentador', [0.95, 0, -0.1], Math.PI)], 2500);
    const T = F.by('Sentador'), ch = F.by('Cadeira H');
    // espera o contorno de colisão dos objetos (vem da malha carregada): sem isso a mesa ainda não colide e o caso fica aleatório
    const props = Object.values(st.scene.entities).filter(e => e.kind === 'prop' && e.id !== ch.id); // a cadeira pode não ter contorno
    let contorno = false;
    for (let i = 0; i < 60 && !contorno; i++) { contorno = props.every(e => [...app.physics.near(e.position[0], e.position[2], 3)].some(s => s.id === e.id)); if (!contorno) await wait(250); }
    app.interaction.select([T.id]);
    await app.actions.sit(T.id, ch.id); await wait(1200);
    const seated = st.entity(T.id);
    const stand = seated.furniture?.stand || null, sat = !!seated.furniture; // (o objeto do store muda no lugar: lê agora)
    await app.actions.standUp(T.id); await wait(1200);
    const p = st.entity(T.id).position;
    const skip = new Set([ch.id]);
    const over = F.overlap(p[0], p[2], p[1], 0.25, skip), inside = F.insideProp(p[0], p[2], p[1], skip);
    const { structureBetween } = await import('/js/shared/reach.js');
    const cross = structureBetween(Object.values(st.scene.entities), [0, 1, 0.04], [p[0], p[1] + 1, p[2]], skip);
    // consegue sair andando? (4 direções, 1 s cada, a partir do ponto em que levantou)
    const moved = [];
    for (const [dx, dz] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) { const v = app.scenes.view(T.id); v.displayPos.set(...p); v.targetPos.set(...p); const tr = F.walk(T.id, dx, dz, 1, 1 / 30); const q = tr[tr.length - 1]; moved.push(+Math.hypot(q[0] - p[0], q[2] - p[2]).toFixed(2)); }
    app.cameras.setMode('orbit');
    return { caso: ${JSON.stringify(label)}, contornoPronto: contorno, sentou: sat, stand, levantouEm: p, sobrepoe: over, dentroDeObjeto: inside, paredeEntreAssentoELevantar: cross, andouAoSair: moved };`);
  out.H1 = await sitCase('parede 0,55 m à frente', `F.createEntity('wall', { name: 'Parede H', a: [-3, 0.55], b: [3, 0.55], height: 3, thickness: 0.2 })`);
  ck('H1 cadeira de frente para parede: levantar não atravessa nem fica dentro da parede', out.H1.sentou && !out.H1.paredeEntreAssentoELevantar && !out.H1.sobrepoe.length, out.H1);
  out.H2 = await sitCase('mesa à frente', `F.createEntity('prop', { name: 'Mesa H', primitive: 'pack:table-long', position: [0, 0, 0.95], rotation: [0, 0, 0] })`);
  ck('H2 cadeira de frente para mesa: levantar não fica dentro da mesa', out.H2.contornoPronto && out.H2.sentou && !out.H2.sobrepoe.length && !out.H2.dentroDeObjeto.length, out.H2);

  // ---- varredura: taverna gerada (pontos de levantar de cadeiras/bancos e camas, mesma conta de actions/furniture.js)
  out.H3 = await gm(`
    await F.clear();
    const G = await import('/js/engine/generators.js');
    for (const f of ['build/themes.js', 'build/tavern.js', 'build/medieval.js']) await import('/js/' + f).catch(() => 0);
    const m = G.generateMap('tavern', { size: 'medium', seed: 1 });
    const ents = structuredClone(m.entities).filter(e => e.kind !== 'token');
    for (let i = 0; i < ents.length; i += 80) await st.createEntities(ents.slice(i, i + 80));
    for (let i = 0; i < 160; i++) { const left = [...app.scenes.views.values()].filter(v => v.e?.kind === 'prop' && !v.content).length; if (!left && app.scenes.views.size >= ents.length * 0.9) break; await wait(250); }
    await wait(1500);
    const { furnitureSpec, localBox } = await import('/js/actions/furniture.js');
    const { structureBetween } = await import('/js/shared/reach.js');
    const all = Object.values(st.scene.entities);
    const rows = [], naoSentou = [], naParede = []; let sentados = 0;
    const isBadAll = r => !!(r.atravessa || r.sobrepoe.length || r.dentro.length || r.desnivel > 0.45); // desnível: levanta no chão de outro andar
    // pela AÇÃO real (app.actions.sit → useBed nas camas): um boneco em cima do lugar (approach não anda; o alcance confere), senta,
    // lê furniture.stand (o ponto que o standUp vai usar) e apaga o boneco. Bancos "dos dois lados": um boneco de cada lado.
    const cand = [];
    for (const v of app.scenes.viewsOf('prop')) {
      const spec = furnitureSpec(app, v.e);
      if (!spec || (spec.type !== 'seat' && spec.type !== 'bed') || !v.content || spec.any) continue;
      const base = v.root.position.y;
      const W = (x, z) => v.root.localToWorld(v.root.position.clone().set(x, 0, z));
      const dirW = (x, z) => { const d = v.root.position.clone().set(x, 0, z).applyQuaternion(v.root.quaternion); d.y = 0; return d.normalize(); };
      if (spec.type === 'seat') for (const [sx, sz] of spec.seats) for (const k of (spec.both ? [1, -1] : [1])) { const seat = W(sx, sz); cand.push({ v, spec, base, seat, at: seat.clone().addScaledVector(dirW(0, k), 0.3) }); }
      else for (const sv of spec.slots) { const c = spec.alongX ? W(0.2, sv) : W(sv, 0.2); cand.push({ v, spec, base, seat: c, at: c.clone() }); }
    }
    let i = 0;
    for (const { v, spec, base, seat, at } of cand) {
      const nm = 'H3 ' + (i++);
      await F.add([F.doll(nm, [at.x, base, at.z], 0)], 350);
      const T = F.by(nm); if (!T) { naoSentou.push({ prim: v.e.primitive, motivo: 'boneco não criado' }); continue; }
      await app.actions.sit(T.id, v.e.id, [at.x, base, at.z]).catch(() => 0); await wait(250);
      const fe = st.entity(T.id)?.furniture, stand = fe?.stand;
      if (!stand) naoSentou.push({ tipo: spec.type, prim: v.e.primitive || v.e.name, at: [at.x, base, at.z].map(n => +n.toFixed(2)) });
      else {
        const skip = new Set([v.e.id, T.id]), skipBody = new Set([T.id]); // o corpo também não pode ficar em cima/dentro do PRÓPRIO móvel
        const over = F.overlap(stand[0], stand[2], base, 0.25, skipBody), inside = F.insideProp(stand[0], stand[2], base, skipBody);
        if (spec.type === 'seat') { const sp = st.entity(T.id).position, w = F.overlap(sp[0], sp[2], base, 0.25, skip).filter(o => o.kind === 'wall'); sentados++; if (w.length) naParede.push({ prim: v.e.primitive || v.e.name, at: sp.map(n => +(+n).toFixed(2)) }); } // corpo SENTADO contra a parede
        const cross = structureBetween(all, [seat.x, base + 1, seat.z], [stand[0], base + 1, stand[2]], skip);
        rows.push({ tipo: spec.type, prim: v.e.primitive || v.e.name, dois: !!spec.both, assento: [seat.x, base, seat.z].map(n => +n.toFixed(2)), at: stand.map(n => +(+n).toFixed(2)), atravessa: cross?.kind || null, sobrepoe: [...new Set(over.map(o => o.kind === 'wall' ? 'parede' : o.kind === 'door' ? 'porta' : (o.name || o.kind)))], dentro: inside, desnivel: +Math.abs(stand[1] - base).toFixed(2) });
      }
      await st.deleteEntities([T.id]); await wait(120);
    }
    const bad = rows.filter(isBadAll);
    return { sentados, naParede: naParede.length, exNaParede: naParede.slice(0, 6), assentos: rows.length, tentativas: cand.length, naoSentou: naoSentou.length, exNaoSentou: naoSentou.slice(0, 4), porTipo: rows.reduce((m, r) => (m[r.prim] = (m[r.prim] || 0) + 1, m), {}), problemas: bad.length, problemasPorTipo: bad.reduce((m, r) => (m[r.prim] = (m[r.prim] || 0) + 1, m), {}), atravessaParede: bad.filter(r => r.atravessa).length, sobrepoeParede: bad.filter(r => r.sobrepoe.includes('parede')).length, desnivel: bad.filter(r => r.desnivel > 0.45).length, exemplos: bad.slice(0, 8) };`, 600000);
  ck('H3b taverna gerada: ninguém sentado fica com o corpo dentro da parede', out.H3.sentados > 0 && out.H3.naParede === 0, { sentados: out.H3.sentados, naParede: out.H3.naParede, ex: out.H3.exNaParede });
  ck('H3 taverna gerada (ação real de sentar/deitar): todos sentam e nenhum ponto de levantar atravessa parede, fica dentro de parede/objeto ou cai noutro andar (desnível > 0,45 m)', out.H3.assentos > 0 && out.H3.problemas === 0 && out.H3.naoSentou === 0, { assentos: out.H3.assentos, tentativas: out.H3.tentativas, naoSentou: out.H3.naoSentou, problemas: out.H3.problemas, atravessa: out.H3.atravessaParede, parede: out.H3.sobrepoeParede });

  // ================================================================ F (2.1f) encostar na parede
  out.F = await gm(`
    await F.clear();
    await F.add([
      F.createEntity('wall', { name: 'Parede F', a: [-4, 0], b: [4, 0], height: 3, thickness: 0.2 }),
      F.createEntity('wall', { name: 'Parede J1', a: [16, 3], b: [20, 3], height: 3, thickness: 0.2 }),
      F.createEntity('wall', { name: 'Parede J2', a: [20, 3], b: [24, 3], height: 3, thickness: 0.2 }),
      F.doll('Encostado', [0, 0, -1], -Math.PI / 2), F.doll('Na junta', [20.1, 0, 2.6], -Math.PI / 2),
    ]);
    const T = F.by('Encostado'), W = F.by('Parede F');
    const cam = app.engine.camera, Cm = app.cameras;
    app.interaction.select([T.id]);
    // clique direito na parede com a câmera atrás do token: o "point" do menu é o do chão (groundPoint), que fica ATRÁS da parede
    const clickAt = (hy) => {
      Cm.setMode('orbit');
      cam.position.set(0, 2.2, -4); Cm.controls.target.set(0, 1.2, 0); cam.lookAt(0, 1.2, 0); cam.updateMatrixWorld(true);
      const ndc = cam.position.clone().set(0, hy, -0.1).project(cam);
      const g = app.scenes.groundPoint(ndc);
      const items = []; for (const p of app.contextMenuProviders) { try { const r = p({ entity: W, x: 0, y: 0, point: g?.point || null }); if (Array.isArray(r)) items.push(...r); } catch { } }
      return { point: g?.point ? g.point.toArray().map(n => +n.toFixed(2)) : null, items };
    };
    const hi = clickAt(1.6), lo = clickAt(0.3);
    const leanItemsHi = hi.items.filter(i => /encostar/i.test(i.header || '')).length, leanLo = lo.items.find(i => /pé na parede/i.test(i.label || ''));
    let depoisDoCliqueBaixo = null;
    if (leanLo) { await leanLo.action(); await wait(1200); depoisDoCliqueBaixo = st.entity(T.id).position; }
    // folga do corpo: encostar pelo menu do próprio token (perto da parede, do lado certo)
    await st.moveToken(T.id, [0, 0, -1], -Math.PI / 2); await wait(900);
    const gaps = {};
    for (const style of ['wall', 'wall_foot']) {
      await app.social.stop?.([T.id]); await wait(400);
      await st.moveToken(T.id, [0, 0, -1], -Math.PI / 2); await wait(700);
      await app.social.lean(T.id, style); await wait(1000);
      const p = st.entity(T.id).position; gaps[style] = { centro: p.map(n => +n.toFixed(3)), centroAteFace: +(-p[2] - 0.1).toFixed(3) };
    }
    const J = F.by('Na junta');
    const junta = app.social.findWall([20.1, 0, 2.6]);
    return { menuCliqueAlto: { point: hi.point, temEncostar: leanItemsHi > 0 }, menuCliqueBaixo: { point: lo.point, temEncostar: !!leanLo }, depoisDoCliqueBaixo, raio: 0.25, folga: gaps, tamanho: T.size, juntaAchou: junta ? { id: junta.id === F.by('Parede J1').id ? 'J1' : 'J2', dist: +junta.dist.toFixed(2) } : null };`);
  ck('F1 clique direito na parede (parte baixa): encostar NÃO passa o token para o outro lado', !out.F.depoisDoCliqueBaixo || out.F.depoisDoCliqueBaixo[2] < -0.1, out.F);
  ck('F2 clique direito na parede (parte alta): o menu de encostar aparece (token a 1 m da parede)', out.F.menuCliqueAlto.temEncostar, out.F);
  ck('F3 junta de duas paredes: a parede é achada (prompt de encostar aparece)', !!out.F.juntaAchou, out.F);
  ck('F4 folga: centro do token a ≥ raio + 2 cm da face da parede nos dois estilos', Object.values(out.F.folga).every(g => g.centroAteFace >= 0.27), out.F.folga);

  // ================================================================ B (2.1b/c/d) terreno
  if (proto) await gm(`(await import('/js/mods/groundGuard.js')).install(app); return 1;`);
  // cada parte num pedido próprio (um erro numa não derruba as outras)
  const bStep = async (name, code) => { try { return await gm(`const tv = F.tv, H = F.H, under = F.under;\n` + code, 300000); } catch (e) { return { erro: String(e.message || e).slice(0, 400) }; } };
  out.B = { perfil: await gm(`
    await F.clear();
    const G = await import('/js/engine/generators.js');
    const ops = [{ op: 'fill', layer: 'grass' }];
    for (let i = 0; i < 60; i++) ops.push({ op: 'stroke', layer: 'grass', mode: 'raise', points: [[6, 0]], radius: 3, strength: 1 });
    const t = G.terrainEntity(40, ops, { enabled: false }); t.maxHeight = 6;
    await F.add([F.createEntity('terrain', t)], 3500);
    let tv = null; for (let i = 0; i < 60 && !(tv = app.scenes.viewsOf('terrain')[0])?.heights; i++) await wait(250);
    F.tv = tv; F.H = (x, z) => tv.surfaceHeightAt(x, z);
    F.under = tr => { let worst = 0, at = null; for (const p of tr) { const h = F.H(p[0], p[2]); if (h == null) continue; const d = p[1] - h; if (d < worst) { worst = d; at = p.map(n => +n.toFixed(2)); } } return { pior: +worst.toFixed(2), em: at }; };
    const prof = []; for (let x = 0; x <= 9; x += 1) prof.push(+F.H(x, 0).toFixed(2));
    return prof;`, 120000) };
  // B1: subir o morro andando e correndo, a 1/30 s e a 0,1 s (teto do passo do motor)
  Object.assign(out.B, await bStep('B1', `
    await F.add([F.doll('Alpinista', [0, H(0, 0.2), 0.2], 0)]);
    const A = F.by('Alpinista'), res = {};
    for (const [nome, dt, run] of [['andar_1/30', 1 / 30, false], ['correr_1/30', 1 / 30, true], ['correr_0.1', 0.1, true]]) {
      const v = app.scenes.view(A.id); const p0 = [0, H(0, 0.2), 0.2]; v.displayPos.set(...p0); v.targetPos.set(...p0);
      const tr = F.walk(A.id, 1, 0, 2.2, dt, run);
      const q = tr[tr.length - 1];
      res[nome] = { ...under(tr), final: q.map(n => +n.toFixed(2)), terrenoNoFinal: +H(q[0], q[2]).toFixed(2) };
    }
    await wait(1500); const q = st.entity(A.id)?.position; res.correr_01_gravado = q ? { pos: q.map(n => +n.toFixed(2)), terreno: +H(q[0], q[2]).toFixed(2) } : null;
    app.cameras.setMode('orbit');
    return res;`));
  // B2: o mestre levanta o terreno debaixo de um token parado (pincel) — o token fica dentro do morro? andar tira de lá?
  out.B.soterrado = await bStep('B2', `
    await F.add([F.doll('Soterrado', [-8, H(-8, 5), 5], 0)]);
    const S = F.by('Soterrado');
    for (let i = 0; i < 30; i++) tv.applyBrush({ x: -8, z: 5, radius: 3, strength: 1, mode: 'raise' });
    await wait(1500);
    const sv = app.scenes.view(S.id);
    const parado = { y: +sv.displayPos.y.toFixed(2), terreno: +H(-8, 5).toFixed(2) };
    const tr2 = F.walk(S.id, 0, 1, 1, 1 / 30);
    app.cameras.setMode('orbit');
    const q2 = tr2[tr2.length - 1];
    await wait(1500); const q2g = st.entity(S.id)?.position;
    return { parado, depoisDeAndar1s: { ...under(tr2), final: q2.map(n => +n.toFixed(2)), terreno: +H(q2[0], q2[2]).toFixed(2) }, gravado1500ms: q2g ? { pos: q2g.map(n => +n.toFixed(2)), terreno: +H(q2g[0], q2g[2]).toFixed(2) } : null };`);
  // B3 (2.1d): "Carregar objeto" num braseiro morro acima (o token anda até ele: carry.js walkTo)
  out.B.carregarBraseiro = await bStep('B3', `
    await F.add([F.doll('Ladrão', [0.5, H(0.5, -0.8), -0.8], 0), F.createEntity('prop', { name: 'Braseiro B', primitive: 'pack:brazier', position: [5.0, H(5.0, -0.8), -0.8] })], 2500);
    const L = F.by('Ladrão'), Bz = F.by('Braseiro B');
    app.interaction.select([L.id]);
    // amostra a posição gravada a cada 25 ms durante a ação: o acerto do mod de água (water/swim.js settle, y < −0,1) pode levantar depois
    let pior = 0, piorEm = null, ms0 = performance.now(), piorT = null;
    const iv = setInterval(() => { const p = st.entity(L.id)?.position; const h = p && H(p[0], p[2]); if (p && h != null && p[1] - h < pior) { pior = p[1] - h; piorEm = p.map(n => +n.toFixed(2)); piorT = Math.round(performance.now() - ms0); } }, 25);
    await app.actions.carry(L.id, Bz.id); await wait(1800);
    clearInterval(iv);
    const lp = st.entity(L.id).position;
    const r = { braseiro: Bz.position.map(n => +n.toFixed(2)), tokenDepois: lp.map(n => +n.toFixed(2)), terrenoNoToken: +H(lp[0], lp[2]).toFixed(2), abaixoNoFim: +(lp[1] - H(lp[0], lp[2])).toFixed(2), piorAbaixo: +pior.toFixed(2), piorEm, piorMs: piorT, carregando: !!st.entity(L.id).carry };
    if (st.entity(L.id).carry) { await app.actions.release(L.id); await wait(800); }
    return r;`);
  // B4 (2.1b): cão de guarda — token parado 1,5 m dentro do morro (y ≥ 0: o acerto do mod de água só pega y < −0,1) por 2,5 s
  out.B.enterradoParado = await bStep('B4', `
    await F.add([F.doll('Enterrado', [6, H(6, 0.8) - 1.5, 0.8], 0)]);
    const E = F.by('Enterrado');
    await wait(2500);
    const ep = st.entity(E.id).position;
    return { y: +ep[1].toFixed(2), terreno: +H(ep[0], ep[2]).toFixed(2), abaixo: +(ep[1] - H(ep[0], ep[2])).toFixed(2) };`);
  // B5 (controle do discriminador): "porão" — laje andável DENTRO do morro (topo 1,0 m; relevo ~5 m em cima). O token em pé nela
  // tem que continuar nela (parado 2,5 s e andando 0,6 s): o piso de segurança só age quando debaixo do pé não há piso nenhum.
  out.B.porao = await bStep('B5', `
    await F.add([F.createEntity('prop', { name: 'Laje do porão', primitive: 'box', position: [6, 0.8, 0], scale: [8, 0.2, 8] })], 1500);
    await F.add([F.doll('Morador do porão', [6, 1.0, -1], 0)], 1500);
    const M = F.by('Morador do porão');
    await wait(2500);
    const parado = st.entity(M.id).position.map(n => +n.toFixed(2));
    const tr = F.walk(M.id, 0, 1, 0.6, 1 / 30);
    app.cameras.setMode('orbit');
    await wait(1200);
    const fim = st.entity(M.id).position;
    let maxDy = 0; for (const p of tr) maxDy = Math.max(maxDy, Math.abs(p[1] - 1.0));
    return { relevoEmCima: +H(6, -1).toFixed(2), parado, fim: fim.map(n => +n.toFixed(2)), maiorDesvioDaLaje: +maxDy.toFixed(2), andou: +Math.hypot(fim[0] - 6, fim[2] + 1).toFixed(2) };`);
  // B6/B7/B8 (revisão cruzada do cão de guarda). PC = token com dono SÓ pela ficha (sem ownerIds), como o mestre põe na mesa.
  out.B.ficha = await bStep('B6', `
    // tira a laje do porão do B5: ela fica embaixo do ponto de enterro e o guarda a trataria como piso
    await st.deleteEntities([F.by('Laje do porão')?.id, F.by('Morador do porão')?.id].filter(Boolean)); await wait(800);
    const { createActorData } = await import('/js/ui/sheet.js');
    const pid = Object.values(st.state.users).find(u => u.role === 'player' && u.online).id;
    const sys = st.system(st.state.settings.defaultSystem), type = Object.keys(sys.actorTypes || {})[0], base = createActorData(sys, type);
    const a = await app.socket.request('actor.create', { actor: { name: 'PC só na ficha', systemId: sys.id, type: base.type, data: base.data, ownerIds: [pid], visibility: 'all' } });
    await F.add([F.doll('NPC viajante', [-7, H(-7, -2), -2], 0), F.doll('PC da ficha', [-7, H(-7, 2), 2], 0, { actorId: a.id })]);
    const ids = [F.by('NPC viajante').id, F.by('PC da ficha').id];
    // conta as correções (token.move) que o MESTRE manda por conta própria
    window.__moves = [];
    const real = app.socket.request.bind(app.socket); window.__realReq = real;
    app.socket.request = (t, p, ...r) => { if (t === 'token.move') window.__moves.push(p.id); return real(t, p, ...r); };
    const chegou = [];
    for (const x of [13.5, -7, 13.5]) {
      window.__moves = [];
      for (const id of ids) await st.moveToken(id, [x, 0, st.entity(id).position[2]], 0);
      await wait(2500);
      chegou.push(ids.map(id => ({ x: +st.entity(id).position[0].toFixed(2), y: +st.entity(id).position[1].toFixed(2), telaX: +app.scenes.view(id).displayPos.x.toFixed(2), alvo: x, extrasMestre: window.__moves.filter(m => m === id).length - 1 })));
    }
    return { npc: chegou.map(c => c[0]), pc: chegou.map(c => c[1]), ids };`);
  const pcId = out.B.ficha?.ids?.[1];
  if (pcId) {
    await ev(P.page, `const app = window.vtt; window.__pm = []; const real = app.socket.request.bind(app.socket); app.socket.request = (t, p, ...r) => { if (t === 'token.move') window.__pm.push(p.id); return real(t, p, ...r); }; return 1;`);
    out.B.dono = await bStep('B7', `
      const id = ${JSON.stringify(pcId)};
      // y bem acima de -0,1: abaixo disso o settle() do nado (de quem moveu) conserta antes do cão de guarda
      window.__moves = [];
      await window.__realReq('token.move', { sceneId: st.viewSceneId, id, position: [6, H(6, 1) - 1.5, 1], facing: 0 });
      await wait(2500);
      const p = st.entity(id).position;
      return { enterradoEmY: +(H(6, 1) - 1.5).toFixed(2), abaixo: +(p[1] - H(p[0], p[2])).toFixed(2), mestreCorrigiu: window.__moves.filter(m => m === id).length };`);
    out.B.dono.jogadorCorrigiu = await ev(P.page, `return window.__pm.filter(m => m === ${JSON.stringify(pcId)}).length;`);
  }
  out.B.desfazer = await bStep('B8', `
    const id = F.by('NPC viajante').id;
    await st.updateEntity(id, { name: 'NPC renomeado' }); await wait(500);
    const n0 = st._hist().undo.length;
    window.__moves = [];
    await window.__realReq('token.move', { sceneId: st.viewSceneId, id, position: [6, H(6, -1) - 1.5, -1], facing: 0 });
    await wait(2000);
    const corrigido = st.entity(id).position.slice(), n1 = st._hist().undo.length;
    await st.undo(); await wait(150);
    const e = st.entity(id);
    app.socket.request = window.__realReq;
    return { correcoes: window.__moves.filter(m => m === id).length, historicoAntes: n0, historicoDepois: n1, nome: e.name, abaixo: +(e.position[1] - H(e.position[0], e.position[2])).toFixed(2), moveu: +Math.hypot(e.position[0] - corrigido[0], e.position[1] - corrigido[1], e.position[2] - corrigido[2]).toFixed(2) };`);
  const chegaram = l => Array.isArray(l) && l.every(r => Math.abs(r.x - r.alvo) <= 0.1 && Math.abs(r.telaX - r.alvo) <= 0.1 && r.extrasMestre === 0);
  ck('B6 o mestre move NPC e PC 20,5 m por cima do morro (3 vezes): os dois chegam ao destino, sem correção do mestre no caminho', chegaram(out.B.ficha?.npc) && chegaram(out.B.ficha?.pc), out.B.ficha);
  ck('B7 PC com dono só pela ficha enterrado: quem corrige é o jogador, nunca o mestre junto', out.B.dono?.abaixo >= -0.05 && out.B.dono?.mestreCorrigiu === 0 && out.B.dono?.jogadorCorrigiu >= 1, out.B.dono);
  ck('B8 correção do guarda não entra no Ctrl+Z (desfaz a ação do mestre, não a correção)', out.B.desfazer?.correcoes >= 1 && out.B.desfazer.historicoDepois === out.B.desfazer.historicoAntes && out.B.desfazer.nome === 'NPC viajante' && out.B.desfazer.abaixo >= -0.05 && out.B.desfazer.moveu <= 0.05, out.B.desfazer);
  ck('B1 subir morro íngreme correndo a 0,1 s: o pé nunca fica mais de 5 cm abaixo do relevo', out.B['correr_0.1']?.pior >= -0.05, out.B['correr_0.1'] || out.B.erro);
  ck('B1c controle: andando a 1/30 s o token acompanha o relevo', out.B['andar_1/30']?.pior >= -0.05, out.B['andar_1/30'] || out.B.erro);
  ck('B2 terreno levantado debaixo do token: ao andar ele volta para cima do relevo', out.B.soterrado?.depoisDeAndar1s?.pior >= -0.05, out.B.soterrado);
  ck('B3 (2.1d) "Carregar" braseiro morro acima: o token nunca vai para baixo do relevo (nem por um instante)', out.B.carregarBraseiro?.piorAbaixo >= -0.05, out.B.carregarBraseiro);
  ck('B4 (2.1b) token parado dentro do morro volta para a superfície/última posição válida sozinho', out.B.enterradoParado?.abaixo >= -0.05, out.B.enterradoParado);
  ck('B5 controle: token em pé numa laje DENTRO do morro (porão) continua na laje', out.B.porao && Math.abs(out.B.porao.parado?.[1] - 1.0) <= 0.05 && Math.abs(out.B.porao.fim?.[1] - 1.0) <= 0.05 && out.B.porao.maiorDesvioDaLaje <= 0.05, out.B.porao);

  out.programs = await gm(`return app.engine.renderer.info.programs.length;`);
  await page.screenshot({ path: `${outDir}/y9-f2a-final.png` }).catch(() => 0);
  await P.ctx.close().catch(() => 0);
  const fails = out.checks.filter(c => !c.ok).map(c => c.n);
  return { pass: !fails.length, fails, ...out };
};
