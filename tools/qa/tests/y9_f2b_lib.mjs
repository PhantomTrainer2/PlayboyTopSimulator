// V9 (Fase 2, bloco 2.2) — ajudantes comuns dos testes y9_f2b_* (escalada, pulo, queda, rolamento, água).
// OLD=1: serve do último commit (git HEAD) os arquivos do CLIENTE que o plano 2.2 altera — o teste tem que FALHAR assim.
// (o servidor não troca por rota: para "antes" do servidor, rode com o servidor do commit anterior.)
import { routeSwap } from './v6d_lib.mjs';
import { ev, sleep, useDnd, mkChar, follow } from './x5_a2_lib.mjs';
export { ev, sleep, useDnd, mkChar, follow };

export const F2B_CLIENT_FILES = [
  'actions/climb.js', 'actions/movement.js', 'engine/keys.js', 'water/swim.js', 'actions/poses.js', 'mods/moveFlip.js', 'shared/falls.js', 'mods/actions.js',
];

/** Chame ANTES de joinAsGM: com OLD=1 a página recebe os arquivos do último commit. */
export async function maybeOld(page) {
  if (process.env.OLD !== '1') return [];
  return routeSwap(page, {}, F2B_CLIENT_FILES);
}

/** Expõe B (actions/util.js) em window.__B e liga um amostrador de 30 ms do token (y, escalando, no ar, queda, roteiro, pose). */
export async function watch(page, id) {
  return ev(page, `
    window.__B = (await import('/js/actions/util.js')).B;
    const app = window.vtt, B = window.__B, id = ${JSON.stringify(id)};
    clearInterval(window.__wT); window.__W = [];
    window.__wT = setInterval(() => {
      const v = app.scenes.view(id); if (!v) return;
      const J = B.jumps.get(id);
      window.__W.push({ t: Math.round(performance.now()), x: +v.displayPos.x.toFixed(3), y: +v.displayPos.y.toFixed(3), z: +v.displayPos.z.toFixed(3),
        c: B.climbs.has(id) ? 1 : 0, j: J ? (J.fall ? 2 : 1) : 0, s: B.scripts.has(id) ? 1 : 0, p: v.e.pose || '', sw: v._wst?.fSwim ? 1 : 0 });
      if (window.__W.length > 4000) window.__W.splice(0, 1000);
    }, 30);
    return true;`);
}
/** Lê e limpa as amostras. */
export const takeWatch = page => ev(page, `const w = window.__W || []; window.__W = []; return w;`);

/** Põe o token em p olhando para o ângulo f (rad; direção [cos f, sin f]) e liga a 3ª pessoa atrás dele. */
export async function placeFollow(page, id, p, f) {
  return ev(page, `
    const app = window.vtt, id = ${JSON.stringify(id)}, B = (await import('/js/actions/util.js')).B;
    if (B.climbs.has(id)) B.climbs.delete(id);
    B.jumps.delete(id); B.scripts.delete(id);
    app.cameras.setMode('orbit');
    await app.store.updateEntity(id, { position: ${JSON.stringify(p)}, facing: ${f}, pose: null, furniture: null, climbing: null });
    const v = app.scenes.view(id); v.displayPos.set(...${JSON.stringify(p)}); v.targetPos.copy(v.displayPos); v.e.facing = ${f};
    await new Promise(r => setTimeout(r, 500));
    app.cameras.setMode('follow', { view: v });
    await new Promise(r => setTimeout(r, 500));
    return v.displayPos.toArray().map(n => +n.toFixed(3));`);
}

/** PV atual da ficha (dnd5e: data.pv.value). */
export const hpOf = (page, actorId) => ev(page, `const a = window.vtt.store.actor(${JSON.stringify(actorId)}); const pv = a?.data?.pv; return typeof pv === 'object' ? (pv.value ?? null) : (pv ?? null);`);

/** Mensagens do chat desde o índice i0. */
export const chatSince = (page, i0) => ev(page, `return (window.vtt.store.state.chat || []).slice(${i0}).map(m => m.text || m.content || '').filter(Boolean);`);
export const chatLen = page => ev(page, `return (window.vtt.store.state.chat || []).length;`);

export const T = ok => (ok ? 'PASS' : 'FAIL');
