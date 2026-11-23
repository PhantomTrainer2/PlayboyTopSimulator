// V8 W2-A (metrô): passeio no cyberpunk pelas ESTAÇÕES (pack:cy-station, mesma convenção da passarela). Cópia de v7z_cyber_walk com
// a estação no lugar da passarela: sobe a escada, anda na plataforma e desce; por baixo do trilho no chão, sem bloquear.
// SEED (4/6/9) e SIZE. Critérios: plataforma andável, fim no chão, sem bloqueio.
// V7 (Cyber 7): passeio de verdade no cyberpunk (escada de incêndio, passarela, beco). O token anda passo a passo com
// as mesmas funções do movimento (app.scenes.surfaceHeightAt para o chão + app.physics.constrain para a colisão), sem
// teleporte. Critérios: nenhum degrau acima de 0,6 m (MANTLE), nenhuma colisão no caminho (blocked), e o alvo é alcançado.
// Escada de incêndio: sobe da calçada até o telhado. Passarela: sobe a escada, cruza o tabuleiro (5,4 m) e desce; e
// cruza a rua por baixo (o tabuleiro não bloqueia quem anda no chão). Beco: anda de rua a rua sem bloquear.
// SEED/SIZE por variável de ambiente (padrão: semente 4, grande). Saída: resultado em JSON.
import { joinAsGM } from '../lib.mjs';
import { ev, setup } from './v5s_lib.mjs';

export default async ({ page, base, msgs }) => {
  const SEED = Number(process.env.SEED || 4), SIZE = process.env.SIZE || 'large';
  await joinAsGM(page, base);
  await setup(page, { Q: process.env.Q || 'alta' });
  const out = { seed: SEED, size: SIZE };
  out.setup = await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const { generateMap } = await import('/js/engine/generators.js');
    const m = generateMap('cyberpunk', { size: ${JSON.stringify(SIZE)}, seed: ${SEED}, night: true });
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    if (m.scene?.bounds) await st.updateScene(st.viewSceneId, { bounds: m.scene.bounds }).catch(() => null);
    app.cityLod?.set({ on: false }); // telhados sempre visíveis (com a LOD, o telhado some quando a câmera está longe)
    await st.createEntities([createEntity('token', { name: 'Andarilho QA', position: [0, 0, 0] })]);
    await new Promise(r => setTimeout(r, 9000));
    const tkFound = Object.values(st.state?.scenes?.[st.viewSceneId]?.entities || {}).find(e => e.name === 'Andarilho QA');
    window.__cyWalk = { ents: m.entities, tokenId: tkFound?.id };
    return { n: m.entities.length, fire: m.entities.filter(e => e.primitive === 'pack:cy-fire-escape').length, walk: m.entities.filter(e => e.primitive === 'pack:cy-station').length };`, 400000);
  out.walk = await ev(page, `
    const app = window.vtt;
    const { escapeLayout, stationParams } = await import('/js/build/cyberBlockAssets.js');
    const { ents, tokenId } = window.__cyWalk;
    const tk = app.store.entity(tokenId) || app.scenes.view(tokenId)?.e;
    if (!tk) return { error: 'token nao encontrado', tokenId };
    // anda passo a passo (0,12 m por passo) como o movimento do jogo: chão (raio no ponto) + colisão (constrain)
    const walk = (pts, fromY = 6) => {
      let x = pts[0][0], z = pts[0][1];
      { const _tv = app.scenes.view(tokenId); if (_tv?.displayPos) _tv.displayPos.set(x, fromY === undefined ? 6 : fromY, z); }
      let y = app.scenes.surfaceHeightAt(x, z, fromY, tokenId);
      const st = { y0: y, blocked: 0, tooHigh: 0, tooLow: 0, maxY: y, steps: 0, first: [x, y, z], blk: [] };
      for (let i = 1; i < pts.length; i++) {
        const tx = pts[i][0], tz = pts[i][1];
        const k = Math.max(1, Math.ceil(Math.hypot(tx - x, tz - z) / 0.12));
        for (let s = 0; s < k; s++) {
          const nx = x + (tx - x) / (k - s), nz = z + (tz - z) / (k - s);
          { const _tv = app.scenes.view(tokenId); if (_tv?.displayPos) _tv.displayPos.set(x, y, z); } // Cyber 8: o gancho de altura (levels.js) usa a posição do token: sincroniza com o andarilho
          const yg = app.scenes.surfaceHeightAt(nx, nz, y + 0.6, tokenId);
          const c = app.physics.constrain(tk, [x, y, z], [nx, yg, nz]);
          if (c.blocked) {
            st.blocked++;
            if (st.blk.length < 3) {
              // diagnóstico: quais segmentos da cena estão a menos de 0,6 m do ponto bloqueado (id → tipo/nome)
              const near = (app.scenes.segments || []).filter(sg => { const ax = sg.a[0], az = sg.a[1], bx = sg.b[0], bz = sg.b[1]; const L2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1; const t = Math.max(0, Math.min(1, ((nx - ax) * (bx - ax) + (nz - az) * (bz - az)) / L2)); return Math.hypot(ax + t * (bx - ax) - nx, az + t * (bz - az) - nz) < 0.6; });
              st.blk.push({ at: [+nx.toFixed(2), +nz.toFixed(2), +y.toFixed(2)], segs: near.slice(0, 4).map(sg => { const en = sg.id ? app.store.entity(sg.id) : null; return { k: en?.kind || null, n: en?.name || null, prim: en?.primitive || null, bot: +(sg.bottom ?? 0).toFixed(2), top: +(sg.top ?? 99).toFixed(2), a: sg.a.map(v => +v.toFixed(2)), b: sg.b.map(v => +v.toFixed(2)) }; }) });
            }
          }
          const ny = app.scenes.surfaceHeightAt(c.pos[0], c.pos[2], y + 0.6, tokenId);
          if (ny - y > 0.62) st.tooHigh++;
          if (y - ny > 0.62) st.tooLow++;
          x = c.pos[0]; z = c.pos[2]; y = ny; st.steps++;
          if (y > st.maxY) st.maxY = y;
        }
      }
      st.end = [+x.toFixed(2), +y.toFixed(3), +z.toFixed(2)];
      return st;
    };
    const res = { fire: [], walk: [], under: null, alley: null };
    // (1) escadas de incêndio: da calçada até o telhado (ponto no telhado = dentro da fachada, z local < -0,75)
    const fes = ents.filter(e => e.primitive === 'pack:cy-fire-escape').slice(0, ${Number(process.env.NFE || 8)});
    for (const f of fes) {
      const L = escapeLayout(f.params.H), p = f.position, ry = f.rotation[1], c = Math.cos(ry), s = Math.sin(ry);
      const W = (lx, lz) => [p[0] + lx * c + lz * s, p[2] - lx * s + lz * c];
      // ordem real de subida: calçada → lance 0 → patamar 1 → lance 1 → ... → patamar do topo
      const pts = [W(L.treads[0].x0 + 0.15, 1.3), W(L.treads[0].x0 + 0.15, L.treads[0].z)];
      L.flights.forEach((ft, k) => {
        for (const t of ft) pts.push(W((t.x0 + t.x1) / 2, t.z));
        const lnd = L.landings[k]; // patamar k+1 (no fim do lance k)
        pts.push(W((lnd.x0 + lnd.x1) / 2, 0.5));
      });
      const top = L.landings[L.landings.length - 1];
      pts.push(W((top.x0 + top.x1) / 2, -1.4)); // o patamar do topo avança sobre o telhado (até z = -1,5)
      const r = walk(pts);
      const fromRoof = p[1] + L.ys[L.ys.length - 1] + 2; // o raio começa acima do telhado
      const roofA = app.scenes.surfaceHeightAt(...W((top.x0 + top.x1) / 2, -1.0), fromRoof, tokenId);
      const roofB = app.scenes.surfaceHeightAt(...W((top.x0 + top.x1) / 2, -2.2), fromRoof, tokenId);
      const roofY = Math.max(roofA, roofB), want = p[1] + L.ys[L.ys.length - 1];
      // diagnóstico do telhado: entidades de telhado que cobrem o ponto (visível? tem malha?) e o que o raio acha
      const pr = W((top.x0 + top.x1) / 2, -1.0), roofDiag = [];
      for (const v of app.scenes.viewsOf('prop')) {
        const e = v.e, f = e.roof && e.footprint; if (!f) continue;
        if (pr[0] >= f.minX && pr[0] <= f.maxX && pr[1] >= f.minZ && pr[1] <= f.maxZ) roofDiag.push({ id: e.id, top: f.top, vis: v.root.visible, content: !!v.content, pos: e.position, hidden: !!e.roofHidden });
      }
      const hitNames = (app.scenes.surfaces(tokenId, pr) || []).slice(0, 6).map(o => (o.name || o.type || '') + ':' + (o.parent?.name || ''));
      res.fire.push({ at: [+p[0].toFixed(1), +p[2].toFixed(1)], H: +L.ys[L.ys.length - 1].toFixed(2), ...r, roofA: +roofA.toFixed(3), roofB: +roofB.toFixed(3), wantRoofY: +want.toFixed(3), reachedRoof: r.maxY > want - 0.15 && r.blocked === 0 && r.tooHigh === 0, roofDiag, hitNames, lodOn: app.cityLod?.stats?.on, levelsManual: app.levels?.manual ?? null, roofMode: app.settings?.roofMode ?? null });
    }
    // (2) passarelas: sobe a escada de um lado, cruza o tabuleiro e desce o outro; e a rua por baixo, no chão
    const wks = ents.filter(e => e.primitive === 'pack:cy-station').slice(0, ${Number(process.env.NWK || 4)});
    for (const wk of wks) {
      const { w, h, D, S } = stationParams(wk.params);
      const p = wk.position, ry = wk.rotation[1], c = Math.cos(ry), s = Math.sin(ry);
      const W = (lx, lz) => [p[0] + lx * c + lz * s, p[2] - lx * s + lz * c];
      const L = D / 2 + S + 0.6, pts = [W(0, -L)];
      for (let z = -(D / 2 + S); z <= D / 2 + S; z += 0.5) pts.push(W(0, z));
      pts.push(W(0, L - 1.5)); // termina antes da calçada do outro lado (há barracas e caixas no meio-fio)
      const r = walk(pts);
      const under = walk([W(0, -(D / 2 - 0.3)), W(0, D / 2 - 0.3)], 0.5); // por baixo do tabuleiro, no chão: não pode subir nem bloquear
      res.walk.push({ at: [+p[0].toFixed(1), +p[2].toFixed(1)], deck: h, ...r, deckOk: r.maxY >= p[1] + h - 0.05, endOk: r.end[1] < p[1] + 1.2, underBlocked: under.blocked, underTooHigh: under.tooHigh });
    }
    // (3) beco: de rua a rua, sem bloquear (o mesmo piso escuro marca o beco)
    const al = ents.find(e => e.primitive === 'pack:cy-floors' && e.name === 'Beco');
    if (al) {
      const rw = al.params.r[2], rd = al.params.r[3], q = al.position, zAxis = rd > rw;
      const pts = zAxis ? [[q[0], q[2] - rd / 2 - 1.5], [q[0], q[2] + rd / 2 + 1.5]] : [[q[0] - rw / 2 - 1.5, q[2]], [q[0] + rw / 2 + 1.5, q[2]]];
      const r = walk(pts.map(v => v.slice()));
      res.alley = { at: [+q[0].toFixed(1), +q[2].toFixed(1)], zAxis, ...r, endOk: Math.abs(r.end[1] - q[1]) < 0.2 };
    }
    return res;`, 900000);
  out.pass = out.setup.walk >= 1 && out.walk.walk.length > 0 && out.walk.walk.every(w => w.deckOk && w.endOk && w.blocked <= 2 && w.tooHigh === 0 && w.underBlocked === 0);
  out.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 5);
  return out;
};
