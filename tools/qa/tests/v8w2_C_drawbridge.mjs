// V8 W2-C (1): ponte levadiça no navegador (servidor autoritativo + dois clientes).
//  1) GM gera a cidade medieval (fosso ligado, semente SEED) numa cena nova e cria as entidades em lotes;
//  2) confere a ponte: primitiva 'medieval:drawbridge', abaixada, e o menu do mestre oferece "Levantar";
//  3) atravessa (physics.constrain, o mesmo passo da cápsula do token) de fora para dentro do fosso:
//     abaixada = passa; levantada = bloqueia (contorno no segments da cena);
//  4) mestre alterna (levanta/abaixa) pelo mesmo caminho do menu (st.interact 'toggle');
//  5) segunda cliente (jogadora) vê o mesmo estado (entidade + contorno + animação) e não consegue alternar;
//  6) sem erro de página. Env: SIZE (medium), SEED (3). pass = tudo conferido.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));

export default async ({ page, browser, base, outDir, msgs }) => {
  const SIZE = process.env.SIZE || 'medium', SEED = Number(process.env.SEED || 3);
  const out = { size: SIZE, seed: SEED, checks: {}, steps: {} };
  const ok = (k, v, info) => { out.checks[k] = v ? true : (info ?? false); };
  const roomId = await joinAsGM(page, base);
  const ev = async (pg, code, t = 300000) => { const r = await mainEval(pg, code, t); if (!r.ok) throw new Error(r.e); return r.r; };

  // ---------------------------------------------------------------- 1) cidade com fosso e pontes levadiças
  out.build = await ev(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    const { createScene } = await import('/js/shared/entities.js');
    const { createInBatches } = await import('/js/ui/generatorDialog.js');
    const m = generateMap('medieval-city', { size: '${SIZE}', seed: ${SEED}, relief: 'hills', moat: 'on', cave: false });
    const r = await app.socket.request('scene.create', { scene: createScene({ ...m.scene, name: 'Cidade QA (ponte)' }) });
    const sid = r.id;
    const ids = await createInBatches(app, m.entities, sid);
    st.viewScene(sid);
    await app.socket.request('scene.activate', { id: sid });
    await new Promise(res => setTimeout(res, 1500));
    const ents = st.state.scenes[sid].entities;
    const bridges = Object.values(ents).filter(e => e.kind === 'prop' && e.interact?.type === 'drawbridge');
    const b = bridges[0];
    // o conteúdo 3D da ponte é montado em segundo plano (ProgressiveWarm): espera até existir (até 30 s)
    for (let i = 0; i < 60 && !app.scenes.view(b.id)?.content; i++) await new Promise(res => setTimeout(res, 500));
    const v = app.scenes.view(b.id);
    const inward = [Math.cos(b.rotation[1]), 0, -Math.sin(b.rotation[1])]; // eixo +x local da ponte aponta para o castelo
    const menu = (app.contextMenuProviders || []).flatMap(fn => { try { return fn({ entity: b }) || []; } catch (err) { return [{ label: 'ERR ' + err.message }]; } });
    const segsOf = id => app.scenes.segments.filter(s => s.id === id && s.move);
    return { sid, n: Object.keys(ents).length, bridges: bridges.length, bid: b.id, pos: b.position, rotY: b.rotation[1], state: b.interact.state,
      primitive: b.primitive, inward, viewOk: !!v?.content, bridgeOpenFlag: v?.content?.userData?.bridgeOpen,
      pivotRotZ: v?.content?.children?.[0]?.rotation?.z ?? null,
      segsOpen: segsOf(b.id).length, menu: menu.map(i => ({ label: i.label, group: i.group })),
      moatBridgesFixed: Object.values(ents).filter(e => e.primitive === 'water:bridge' && /fosso/i.test(e.name || '')).length };
  `, 900000);
  out.checks.bridgesBuilt = out.build.bridges >= 4 && out.build.primitive === 'medieval:drawbridge' && out.build.moatBridgesFixed === 0;
  out.checks.startsLowered = out.build.state === 'open' && out.build.bridgeOpenFlag === true && out.build.viewOk;
  out.checks.gmMenu = out.build.menu.some(i => /Levantar a ponte/.test(i.label) && i.group === 'Ambiente');

  // ---------------------------------------------------------------- 2) passagem (mesmo passo da cápsula)
  // de fora (−gap/2−3 m) para dentro (+gap/2+3 m) do centro da ponte, a altura do chão
  const crossing = async (label) => ev(page, `
    const app = window.vtt, ph = app.physics;
    const b = app.store.state.scenes['${out.build.sid}'].entities['${out.build.bid}'];
    const [px, , pz] = b.position, [ix, , iz] = ${JSON.stringify(out.build.inward)};
    const fake = { id: 'probe-${label}', kind: 'token', position: [0, 0, 0], collider: { radius: 0.25, height: 1.7 } };
    const from = [px - ix * 6.5, 0, pz - iz * 6.5], to = [px + ix * 6.5, 0, pz + iz * 6.5];
    // andando em passos de 0,3 m (como o token real), o primeiro bloqueio ou a chegada ao lado de dentro
    let cur = from, blockedAt = null;
    for (let i = 1; i <= 80; i++) {
      const t = i / 80, want = [from[0] + (to[0] - from[0]) * t, 0, from[2] + (to[2] - from[2]) * t];
      const r = ph.constrain(fake, cur, want, false);
      if (r.blocked) { blockedAt = i; break; }
      cur = r.pos;
    }
    const reached = Math.hypot(cur[0] - to[0], cur[2] - to[2]) < 0.6;
    return { reached, blockedAt, segs: app.scenes.segments.filter(s => s.id === '${out.build.bid}' && s.move).length };
  `);
  out.steps.crossLowered = await crossing('low');
  out.checks.walkLowered = out.steps.crossLowered.reached && out.steps.crossLowered.blockedAt === null;

  // ---------------------------------------------------------------- 3) mestre levanta (menu → servidor)
  out.steps.raise = await ev(page, `
    const app = window.vtt, st = app.store, bid = '${out.build.bid}', sid = '${out.build.sid}';
    const item = (app.contextMenuProviders || []).flatMap(fn => fn({ entity: st.state.scenes[sid].entities[bid] }) || []).find(i => /Levantar a ponte/.test(i.label));
    if (!item) return { err: 'sem item de menu' };
    await item.action();
    await new Promise(r => setTimeout(r, 1500));
    const e = st.state.scenes[sid].entities[bid], v = app.scenes.view(bid);
    return { state: e.interact.state, flag: v?.content?.userData?.bridgeOpen, pivotRotZ: +(v?.content?.children?.[0]?.rotation?.z ?? -9).toFixed(3),
      segs: app.scenes.segments.filter(s => s.id === bid && s.move).length };
  `);
  out.checks.gmRaises = out.steps.raise.state === 'closed' && out.steps.raise.flag === false && out.steps.raise.segs >= 3;
  out.steps.crossRaised = await crossing('high');
  out.checks.blockedRaised = out.steps.crossRaised.blockedAt !== null && !out.steps.crossRaised.reached;

  // ---------------------------------------------------------------- 4) jogadora: mesmo estado e não alterna
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  const pp = P.page;
  await sleep(2000);
  const pEval = code => ev(pp, `const app = window.vtt, st = app.store; return (async () => { ${code} })();`);
  out.steps.player = await pEval(`
    await new Promise(r => setTimeout(r, 1200));
    const sid = '${out.build.sid}', bid = '${out.build.bid}';
    const e = st.state.scenes[sid]?.entities[bid];
    const seen = { state: e?.interact?.state, segs: app.scenes.segments.filter(s => s.id === bid && s.move).length };
    let denied = null;
    try { await st.interact(bid, 'toggle'); } catch (err) { denied = err.message || String(err); }
    return { ...seen, denied };
  `).catch(err => ({ err: String(err) }));
  out.checks.playerSeesRaised = out.steps.player.state === 'closed' && out.steps.player.segs >= 3;
  out.checks.playerCannotToggle = !!out.steps.player.denied && /mestre/i.test(out.steps.player.denied);

  // ---------------------------------------------------------------- 5) mestre abaixa; jogadora vê
  out.steps.lower = await ev(page, `
    const app = window.vtt, st = app.store, bid = '${out.build.bid}', sid = '${out.build.sid}';
    await st.interact(bid, 'toggle');
    await new Promise(r => setTimeout(r, 1500));
    const e = st.state.scenes[sid].entities[bid], v = app.scenes.view(bid);
    return { state: e.interact.state, flag: v?.content?.userData?.bridgeOpen, pivotRotZ: +(v?.content?.children?.[0]?.rotation?.z ?? -9).toFixed(3),
      segs: app.scenes.segments.filter(s => s.id === bid && s.move).length };
  `);
  out.checks.gmLowers = out.steps.lower.state === 'open' && out.steps.lower.flag === true && out.steps.lower.segs === 2;
  out.steps.crossLowered2 = await crossing('low2');
  out.checks.walkLoweredAgain = out.steps.crossLowered2.reached && out.steps.crossLowered2.blockedAt === null;
  out.steps.playerSeesLowered = await pEval(`
    await new Promise(r => setTimeout(r, 1000));
    const sid = '${out.build.sid}', bid = '${out.build.bid}';
    return { state: st.state.scenes[sid]?.entities[bid]?.interact?.state, segs: app.scenes.segments.filter(s => s.id === bid && s.move).length };
  `).catch(err => ({ err: String(err) }));
  out.checks.playerSeesLowered = out.steps.playerSeesLowered.state === 'open' && out.steps.playerSeesLowered.segs === 2;

  // ---------------------------------------------------------------- 6) erros de página
  const errs = (msgs || []).filter(m => /error|exception/i.test(String(m?.text ?? m))).length;
  out.checks.noErrors = errs === 0;
  out.pass = Object.values(out.checks).every(v => v === true);
  return out;
};
