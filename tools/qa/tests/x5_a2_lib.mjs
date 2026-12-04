// V8 A2 — ajudantes comuns dos testes (stamina, flip, animais, conversa, carregar, carros).
import { mainEval } from '../lib.mjs';

export const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Roda código na página (window.vtt) e devolve r; lança erro com a mensagem da página. */
export async function ev(page, code, timeout = 90000) {
  const r = await mainEval(page, code, timeout);
  if (!r.ok) throw new Error(r.e);
  return r.r;
}

/** Sistema dnd5e como padrão da mesa (fichas com Força/Constituição). */
export async function useDnd(page) {
  return ev(page, `const app = window.vtt; await app.socket.request('room.settings', { changes: { defaultSystem: 'dnd5e' } }); await new Promise(r => setTimeout(r, 300)); return true;`);
}

/**
 * Cria ficha dnd5e + token boneco. opts: { name, pos, owner (userId), con, str, hp }.
 * con/str = valor do atributo (10 = +0). Devolve { id, actorId }.
 */
export async function mkChar(page, { name = 'Heroi', pos = [0, 0, 0], owner = null, con = 10, str = 10, hp = 30, extra = '{}' } = {}) {
  return ev(page, `
    const app = window.vtt, st = app.store, C = app.characters, s = app.socket;
    const { createEntity } = await import('/js/shared/entities.js'); const { createActorData } = await import('/js/ui/sheet.js');
    const sys = st.system('dnd5e'); const base = createActorData(sys, 'personagem');
    const d = JSON.parse(JSON.stringify(base.data));
    d.pv = { value: ${hp}, max: ${hp} };
    const setAttr = (k, v) => { for (const root of ['atributos', 'abilities', 'attrs']) if (d[root] && k in d[root]) { const o = d[root][k]; if (o && typeof o === 'object') { for (const f of ['value', 'valor', 'score']) if (f in o) o[f] = v; } else d[root][k] = v; } };
    setAttr('con', ${con}); setAttr('for', ${str}); setAttr('str', ${str});
    const a = await s.request('actor.create', { actor: { name: ${JSON.stringify(name)}, systemId: 'dnd5e', type: base.type, data: d, ownerIds: ${owner ? `[${JSON.stringify(owner)}]` : '[]'}, visibility: 'all' } });
    const R = C.DEFAULT_RECIPE;
    const tok = createEntity('token', { name: ${JSON.stringify(name)}, position: ${JSON.stringify(pos)}, actorId: a.id, media: C.media(R), size: C.tokenSize(R), collider: { radius: 0.25, height: 1.7 }, ${owner ? `ownerIds: [${JSON.stringify(owner)}],` : ''} ...${extra} });
    const r = await st.createEntities([tok]);
    await new Promise(r => setTimeout(r, 900));
    return { id: r.ids[0], actorId: a.id, dataKeys: Object.keys(d) };`);
}

/** Câmera em 3ª pessoa seguindo o token (com a aba do dono). */
export async function follow(page, id) {
  return ev(page, `const app = window.vtt; const v = app.scenes.view(${JSON.stringify(id)}); app.cameras.setMode('follow', { view: v }); await new Promise(r => setTimeout(r, 500)); return app.cameras.mode;`);
}

/** Câmera orbital olhando para um ponto de uma direção (yaw em graus, 0 = +Z), distância e altura. */
export async function look(page, target, { yaw = 0, dist = 4, height = 1.6, wait = 1500 } = {}) {
  return ev(page, `
    const app = window.vtt, T = ${JSON.stringify(target)};
    app.cameras.setMode('orbit');
    const a = ${yaw} * Math.PI / 180;
    app.cameras.flight = null;
    app.engine.camera.position.set(T[0] + Math.sin(a) * ${dist}, T[1] + ${height}, T[2] + Math.cos(a) * ${dist});
    app.cameras.controls.target.set(T[0], T[1] + 0.9, T[2]);
    app.cameras.controls.update();
    await new Promise(r => setTimeout(r, ${wait}));
    return true;`);
}

export const T = ok => (ok ? 'PASS' : 'FAIL');
