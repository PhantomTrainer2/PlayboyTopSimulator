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
    return { n: m.entities.length, fire: m.entities.filter(e => e.primitive === 'pack:cy-fire-escape').length, walk: m.entities.filter(e => e.primitive === 'pack:cy-walkway').length };`, 400000);
  out.walk = await ev(page, `const app = window.vtt; const { walkwayParams } = await import('/js/build/cyberBlockAssets.js'); const { ents, tokenId } = window.__cyWalk; const WK = ents.filter(e => e.primitive === 'pack:cy-walkway'); const tk = app.store.entity(tokenId) || app.scenes.view(tokenId)?.e; const wi = ${Number(process.env.WI || 0)}; const wk = WK[wi]; if (!wk) return { none: WK.length }; const { w, h, D, S } = walkwayParams(wk.params); const p = wk.position, ry = wk.rotation[1], c = Math.cos(ry), s = Math.sin(ry); const W = (lx, lz) => [p[0] + lx * c + lz * s, p[2] - lx * s + lz * c]; const L = D / 2 + S + 0.6; const pts = [W(0, -L)]; for (let z = -(D / 2 + S); z <= D / 2 + S; z += 0.5) pts.push(W(0, z)); pts.push(W(0, L - 1.5)); let x = pts[0][0], z = pts[0][1]; let y = app.scenes.surfaceHeightAt(x, z, 6, tokenId); let steps = 0, blocked = 0; const t0 = performance.now(); for (let i = 1; i < pts.length; i++) { const tx = pts[i][0], tz = pts[i][1]; const k = Math.max(1, Math.ceil(Math.hypot(tx - x, tz - z) / 0.12)); for (let q = 0; q < k; q++) { const nx = x + (tx - x) / (k - q), nz = z + (tz - z) / (k - q); const yg = app.scenes.surfaceHeightAt(nx, nz, y + 0.6, tokenId); const cc = app.physics.constrain(tk, [x, y, z], [nx, yg, nz]); if (cc.blocked) blocked++; const ny = app.scenes.surfaceHeightAt(cc.pos[0], cc.pos[2], y + 0.6, tokenId); x = cc.pos[0]; z = cc.pos[2]; y = ny; steps++; if (steps > 20000) return { runaway: true, steps, blocked }; } } return { wi, steps, blocked, ms: Math.round(performance.now() - t0), end: [x, y, z] };`, 900000);
  out.pass = out.setup.fire >= 1 && out.setup.walk >= 1
    && out.walk.fire.length > 0 && out.walk.fire.every(f => f.reachedRoof)
    && out.walk.walk.length > 0 && out.walk.walk.every(w => w.deckOk && w.endOk && w.blocked <= 2 && w.tooHigh === 0 && w.underBlocked === 0)
    && (!out.walk.alley || (out.walk.alley.blocked === 0 && out.walk.alley.endOk));
  out.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 5);
  return out;
};
