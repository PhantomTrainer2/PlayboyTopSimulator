// V9 (2.1a) — token JÁ fora da borda (cena antiga / colocado pelo mestre / montaria): nunca preso nem teleportado; só volta ou desliza.
// No cliente (laço real de andar em 3ª pessoa + TokenPhysics.edge) e no servidor (token.move da jogadora). Mestre livre; montaria livre.
// Uso (em tools/qa): node run.mjs http://localhost:3400 tests/y9_f2a_edge.mjs out/y9_f2a_edge
import { joinAsGM, mainEval } from '../lib.mjs';
import { joinPlayer } from './y9_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const ev = async (pg, code, t = 120000) => { const r = await mainEval(pg, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const out = { checks: [] };
  const ck = (n, ok, d) => out.checks.push({ n, ok: !!ok, d });
  const roomId = await joinAsGM(page, base);
  const P = await joinPlayer(browser, base, roomId, 'Jogadora EDGE', msgs);
  const gm = (c, t) => ev(page, 'const app = window.vtt, st = app.store; const wait = ms => new Promise(r => setTimeout(r, ms));\n' + c, t);
  await gm(`
    const { createEntity } = await import('/js/shared/entities.js');
    const C = app.characters, R = C.DEFAULT_RECIPE;
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0, 'environment.timeOfDay': 13, bounds: { minX: -15, minZ: -15, size: 30 } });
    const ids = Object.keys(st.scene?.entities || {}); for (let i = 0; i < ids.length; i += 400) await st.deleteEntities(ids.slice(i, i + 400)); await wait(600);
    const pid = Object.values(st.state.users).find(u => u.role === 'player')?.id;
    const doll = (name, pos, extra = {}) => createEntity('token', { name, position: pos, facing: 0, media: C.media(R), size: C.tokenSize(R), collider: { radius: 0.25, height: 1.7 }, ownerIds: pid ? [pid] : [], ...extra });
    await st.createEntities([doll('Fora', [40, 0, 0]), doll('Dentro', [10, 0, 5]), doll('Montado', [40, 0, 10], { mountId: 'cavalo-x' })]);
    await wait(2000);
    window.__e = {
      by: n => Object.values(st.scene.entities).find(e => e.name === n),
      pos: id => { const v = app.scenes.view(id); return [v.displayPos.x, v.displayPos.y, v.displayPos.z].map(n => +n.toFixed(3)); },
      walk(id, dx, dz, secs, dt) {
        const v = app.scenes.view(id), Cm = app.cameras, B = Cm.bindings;
        Cm.setMode('follow', { view: v });
        const D = v.displayPos.clone().set(dx, 0, dz).normalize();
        Cm.followMoveInput = () => D.clone();
        const orig = B?.isDown; if (B) B.isDown = k => (k === 'move.run' ? true : orig.call(B, k));
        try { for (let t = 0; t < secs - 1e-9; t += dt) app.interaction._tick(dt); } finally { delete Cm.followMoveInput; if (B) delete B.isDown; }
        return this.pos(id);
      },
    };
    return 1;`);
  // ---- cliente: andar de quem já está fora
  out.C = await gm(`
    const E = window.__e, T = E.by('Fora'), v = app.scenes.view(T.id);
    const r = { inicio: E.pos(T.id) };
    app.interaction.select([T.id]);
    r.afastar = E.walk(T.id, 1, 0, 2, 1 / 30);            // +x: se afasta da borda → não anda (nem é teleportado)
    r.depoisAfastar = E.pos(T.id);
    r.deslizar = E.walk(T.id, 0, 1, 1, 1 / 30);           // +z ao longo da borda
    r.voltar = E.walk(T.id, -1, 0, 2, 1 / 30);            // -x: volta para dentro
    app.cameras.setMode('orbit');
    // o mesmo para um token que entra numa área menor: borda do cliente direto
    const e = { ...T }, edge = app.physics.edge(T, [40, 0, 0], [50, 0, 3]);
    r.edgeDireto = edge;
    r.edgeMontaria = app.physics.edge({ ...T, mountId: 'x' }, [40, 0, 0], [50, 0, 3]);
    return r;`);
  const dx = (a, b) => Math.abs(a[0] - b[0]), dz = (a, b) => Math.abs(a[2] - b[2]);
  ck('C1 fora da borda: correr para fora não anda e não teleporta (x continua ≈ 40, longe de 14,75)', out.C.afastar[0] > 39.5 && out.C.afastar[0] < 40.3, out.C);
  ck('C2 fora da borda: correr ao longo da borda (z) anda', dz(out.C.afastar, out.C.deslizar) > 3, out.C);
  ck('C3 fora da borda: correr de volta para dentro anda (x diminui ≥ 8 m em 2 s)', out.C.deslizar[0] - out.C.voltar[0] > 8, out.C);
  ck('C4 TokenPhysics.edge: fora + afastar → só o eixo livre passa; montaria é livre', out.C.edgeDireto[0] === 40 && out.C.edgeDireto[2] === 3 && out.C.edgeMontaria[0] === 50, out.C);
  // ---- servidor: jogadora manda token.move (afastar, deslizar, voltar) e o mestre é livre
  const idF = await gm(`return window.__e.by('Fora').id;`), idD = await gm(`return window.__e.by('Dentro').id;`), idM = await gm(`return window.__e.by('Montado').id;`);
  const send = async (id, pos) => { await ev(P.page, `const st = window.vtt.store; try { await st.moveToken(${JSON.stringify(id)}, ${JSON.stringify(pos)}, 0); } catch (e) { return String(e.message); } return 'ok';`); await new Promise(r => setTimeout(r, 900)); return gm(`return st.entity(${JSON.stringify(id)})?.position;`); };
  // o andar do bloco C grava a posição ao parar (atrasado): espera, recoloca o token em x = 40 e confere antes de testar o servidor
  await gm(`await wait(2500); await st.moveToken(${JSON.stringify(idF)}, [40, 0, 0], 0); await wait(1500); return 1;`);
  out.S = { pre: await gm(`return st.entity(${JSON.stringify(idF)})?.position;`) };
  ck('S0 preparo: o servidor tem o token em x = 40', out.S.pre && out.S.pre[0] === 40, out.S);
  out.S.afastar = await send(idF, [60, 0, 0]);
  out.S.deslizar = await send(idF, [40, 0, 8]);
  out.S.voltar = await send(idF, [30, 0, 8]);
  out.S.dentroParaFora = await send(idD, [99, 0, 5]);
  out.S.montaria = await send(idM, [70, 0, 10]);
  await gm(`await st.moveToken(${JSON.stringify(idF)}, [88, 0, 0], 0); await wait(900); return 1;`);
  out.S.mestre = await gm(`return st.entity(${JSON.stringify(idF)})?.position;`);
  ck('S1 servidor: jogadora fora da borda se afastar mais → fica (x = 40), não vai para 14,75 nem para 60', out.S.afastar && out.S.afastar[0] === 40, out.S);
  ck('S2 servidor: deslizar ao longo da borda vale (z = 8)', out.S.deslizar && out.S.deslizar[0] === 40 && out.S.deslizar[2] === 8, out.S);
  ck('S3 servidor: voltar para dentro vale (x = 30)', out.S.voltar && out.S.voltar[0] === 30, out.S);
  ck('S4 servidor: de dentro para fora é limitado a 14,75', out.S.dentroParaFora && out.S.dentroParaFora[0] <= 14.76 && out.S.dentroParaFora[0] > 14, out.S);
  ck('S5 servidor: token em montaria não passa pela borda', out.S.montaria && out.S.montaria[0] >= 69, out.S);
  ck('S6 servidor: o mestre é livre (x = 88)', out.S.mestre && out.S.mestre[0] === 88, out.S);
  out.falhas = out.checks.filter(c => !c.ok).length;
  return out;
};
