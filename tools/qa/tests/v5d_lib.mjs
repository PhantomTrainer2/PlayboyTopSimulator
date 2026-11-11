// Ajudantes dos testes do pacote D (V5): casa gerada, ficha + token boneco, câmera e espera.
import { mainEval } from '../lib.mjs';

/** Roda código na página e devolve r (lança erro se falhar). */
export async function ev(page, code, timeout = 60000) {
  const r = await mainEval(page, code, timeout);
  if (!r.ok) throw new Error(r.e);
  return r.r;
}

/** Casa de N andares na origem + ficha do sistema padrão + token boneco pintado. Devolve ids e paredes. */
export async function setupHouse(page, { floors = 2, seed = 3, tokenAt = [0, 0, 8], name = 'Escaladora', doll = true } = {}) {
  return ev(page, `
    const app = window.vtt, st = app.store;
    const { generateHouse } = await import('/js/engine/generators.js');
    const { createEntity } = await import('/js/shared/entities.js');
    const { createActorData } = await import('/js/ui/sheet.js');
    const house = generateHouse({ floors: ${floors}, origin: [0, 0], seed: ${seed}, style: 'medieval', material: 'stone' });
    for (let i = 0; i < house.entities.length; i += 300) await st.createEntities(house.entities.slice(i, i + 300));
    const sys = st.system(st.state.settings.defaultSystem);
    const type = Object.keys(sys.actorTypes || {})[0];
    const base = createActorData(sys, type);
    const a = await app.socket.request('actor.create', { actor: { name: ${JSON.stringify(name)}, systemId: sys.id, type: base.type, data: base.data, visibility: 'all' } });
    const C = app.characters;
    const recipe = C.DEFAULT_RECIPE;
    const extra = ${doll} ? { media: C.media(recipe), size: C.tokenSize(recipe), collider: { radius: 0.25, height: 1.7 } } : {};
    const tok = createEntity('token', { name: ${JSON.stringify(name)}, position: ${JSON.stringify(tokenAt)}, actorId: a.id, ...extra });
    const r = await st.createEntities([tok]);
    // V7 (fechamento): espera os PISOS da casa assentarem (a malha entra depois do pré-aquecimento, ~6 s numa casa de
    // 2 andares). Com 2,5 s fixos o token subia a escada e caía pelo patamar ainda sem piso.
    const t0 = Date.now();
    while (Date.now() - t0 < 25000) {
      const fl = [...app.scenes.views.values()].filter(v => v.e?.kind === 'prop' && v.e?.primitive === 'floor');
      if (fl.length && fl.every(v => v.content)) break;
      await new Promise(r => setTimeout(r, 300));
    }
    await new Promise(r => setTimeout(r, 500));
    const tokId = Object.values(st.scene.entities).find(e => e.kind === 'token' && e.name === ${JSON.stringify(name)}).id;
    const walls = Object.values(st.scene.entities).filter(e => e.kind === 'wall' && e.groupId === house.groupId).map(w => ({ id: w.id, a: w.a, b: w.b, bottom: w.bottom || 0, height: w.height ?? 3, th: w.thickness ?? 0.2 }));
    const roof = Object.values(st.scene.entities).find(e => e.roof);
    return { tokId, actorId: a.id, groupId: house.groupId, footprint: house.footprint, walls, eave: roof ? roof.position[1] : null, n: house.entities.length };
  `, 120000);
}

/** Câmera em 3ª pessoa seguindo o token. */
export async function follow(page, tokId) {
  return ev(page, `const app = window.vtt; const v = app.scenes.view(${JSON.stringify(tokId)}); app.cameras.setMode('follow', { view: v }); await new Promise(r => setTimeout(r, 400)); return app.cameras.mode;`);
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

export const sleep = ms => new Promise(r => setTimeout(r, ms));
