// Ajudantes dos testes do pacote R (V5 — morte e gore): arena com paredes, tokens (boneco/imagem) com ficha e PV,
// cadeira, carro, rampa e mesa; câmera; leitura de animação; medição de quadro.
import { mainEval } from '../lib.mjs';

export const sleep = ms => new Promise(r => setTimeout(r, ms));
export async function ev(page, code, timeout = 60000) {
  const r = await mainEval(page, code, timeout);
  if (!r.ok) throw new Error(r.e);
  return r.r;
}

/**
 * Arena: sala 14 × 10 m (paredes em x = ±7, z = ±5), objetos opcionais e tokens.
 * tokens: [{ name, kind: 'doll'|'image', at, facing?, hp?, hostile?, owner?, size? }]
 * extras: { chair: [x,y,z], chair2, car: [x,y,z], ramp: { at, angle }, table: [x,y,z] }
 */
export async function arena(page, { tokens = [], chair = null, chair2 = null, car = null, ramp = null, table = null, walls = true } = {}) {
  return ev(page, `
    const app = window.vtt, st = app.store, C = app.characters;
    // V8 2.1c: com "Ação Livre" ligada o golpe rola d20 contra a CA e pode errar (sem sangue/dano) — os testes de combate desligam para acertar sempre
    try { await app.socket.request('room.settings', { changes: { freeAction: false } }); } catch { }
    const { createEntity } = await import('/js/shared/entities.js');
    const { createActorData } = await import('/js/ui/sheet.js');
    const specs = ${JSON.stringify(tokens)};
    let imgUrl = null;
    if (specs.some(s => s.kind === 'image')) {
      const cv = document.createElement('canvas'); cv.width = 256; cv.height = 512;
      const g = cv.getContext('2d'); g.fillStyle = '#3b6fb0';
      g.beginPath(); g.arc(128, 70, 42, 0, Math.PI * 2); g.fill();
      g.fillRect(84, 115, 88, 170); g.fillStyle = '#e0b48a'; g.fillRect(56, 120, 26, 150); g.fillRect(174, 120, 26, 150);
      g.fillStyle = '#2d3b55'; g.fillRect(88, 285, 34, 210); g.fillRect(134, 285, 34, 210);
      const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
      imgUrl = (await app.uploadFile(new File([blob], 'silhueta-r.png', { type: 'image/png' }))).url;
    }
    const sys = st.system(st.state.settings.defaultSystem);
    const type = Object.keys(sys.actorTypes || {})[0];
    const R = C.DEFAULT_RECIPE;
    const list = [];
    for (const s of specs) {
      let actorId = null;
      if (s.hp) {
        const base = createActorData(sys, type);
        const res = sys.damageResource || 'pv';
        base.data[res] = { ...(base.data[res] || {}), value: s.hp, max: s.hp };
        const a = await app.socket.request('actor.create', { actor: { name: s.name, systemId: sys.id, type: base.type, data: base.data, visibility: 'all', ownerIds: s.owner ? [s.owner] : [] } });
        actorId = a.id;
      }
      const base = { name: s.name, position: s.at, facing: s.facing ?? 0, ownerIds: s.owner ? [s.owner] : [], actorId, disposition: s.hostile ? 'hostile' : 'neutral' };
      if (s.kind === 'image') list.push(createEntity('token', { ...base, media: { type: 'image', url: imgUrl }, size: s.size || [0.85, 1.7] }));
      else list.push(createEntity('token', { ...base, media: C.media(R), size: s.size || C.tokenSize(R), collider: { radius: 0.25, height: 1.7 } }));
    }
    const extra = [];
    if (${walls}) {
      extra.push(createEntity('wall', { name: 'Parede E', a: [-7, -5], b: [-7, 5], height: 3, thickness: 0.2 }));
      extra.push(createEntity('wall', { name: 'Parede D', a: [7, -5], b: [7, 5], height: 3, thickness: 0.2 }));
      extra.push(createEntity('wall', { name: 'Parede N', a: [-7, -5], b: [7, -5], height: 3, thickness: 0.2 }));
      extra.push(createEntity('wall', { name: 'Parede S', a: [-7, 5], b: [7, 5], height: 3, thickness: 0.2 }));
    }
    ${chair ? `extra.push(createEntity('prop', { name: 'Cadeira R', primitive: 'pack:chair-wood', position: ${JSON.stringify(chair)}, rotation: [0, 0, 0] }));` : ''}
    ${chair2 ? `extra.push(createEntity('prop', { name: 'Cadeira R2', primitive: 'pack:chair-wood', position: ${JSON.stringify(chair2)}, rotation: [0, 0, 0] }));` : ''}
    ${car ? `extra.push(createEntity('prop', { name: 'Carro R', primitive: 'veh:sedan', position: ${JSON.stringify(car)}, rotation: [0, 0, 0] }));` : ''}
    ${table ? `extra.push(createEntity('prop', { name: 'Mesa R', primitive: 'table', position: ${JSON.stringify(table)}, rotation: [0, 0, 0], scale: [1.4, 1, 1] }));` : ''}
    ${ramp ? `extra.push(createEntity('prop', { name: 'Rampa R', primitive: 'box', position: ${JSON.stringify(ramp.at)}, rotation: [0, 0, ${ramp.angle ?? 0.5}], scale: [${ramp.len ?? 4}, 0.12, 2.4], collider: 'none' }));` : ''}
    await st.createEntities([...list, ...extra]);
    await new Promise(r => setTimeout(r, 2500));
    const by = n => Object.values(st.scene.entities).find(e => e.name === n)?.id || null;
    const ids = {};
    for (const s of specs) ids[s.name] = by(s.name);
    return { ids, sceneId: st.viewSceneId, chair: by('Cadeira R'), chair2: by('Cadeira R2'), car: by('Carro R'), ramp: by('Rampa R'), table: by('Mesa R') };
  `, 180000);
}

/** Câmera orbital olhando para um ponto (yaw em graus, 0 = +Z). */
/**
 * V8 (2.1c): golpe de JOGADOR com "Ação Livre" desligada é bloqueado (sem dano) e, ligada, rola d20 × CA e pode errar. Testes cujo
 * atacante é o jogador ligam a regra e fixam o d20 de ataque em 19 (acerta CA ≤ 19+bônus, sem crítico) nas páginas dadas; o dano segue normal.
 */
export async function hitAlways(...pages) {
  for (const [i, pg] of pages.entries()) await ev(pg, `
    const app = window.vtt;
    if (${i === 0}) await app.socket.request('room.settings', { changes: { freeAction: true } });
    if (!app.__rf0) { app.__rf0 = app.rollFormula; app.rollFormula = function (f, o) { return f === '1d20' && o?.silent ? Promise.resolve({ total: 19 }) : app.__rf0.call(this, f, o); }; }
    return 1;`);
}
export async function look(page, target, { yaw = 0, dist = 6, height = 1.4, wait = 1500, ty = 0.8 } = {}) {
  return ev(page, `
    const app = window.vtt, T = ${JSON.stringify(target)};
    app.cameras.setMode('orbit');
    const a = ${yaw} * Math.PI / 180;
    app.cameras.flight = null; app.cameras.rail = null;
    app.engine.camera.position.set(T[0] + Math.sin(a) * ${dist}, T[1] + ${height}, T[2] + Math.cos(a) * ${dist});
    app.cameras.controls.target.set(T[0], T[1] + ${ty}, T[2]);
    app.cameras.controls.update();
    await new Promise(r => setTimeout(r, ${wait}));
    return true;`);
}

/** Animação atual (boneco/PNG: quadro pintado; outros: animState). */
export async function anims(page, ids) {
  return ev(page, `const app = window.vtt; const out = {};
    for (const [k, id] of Object.entries(${JSON.stringify(ids)})) { const v = id && app.scenes.view(id); out[k] = v ? (v.custom?.controller?.curAnim || v.animState) : null; }
    return out;`);
}

/** Pede ao servidor pelo console da página (devolve { ok, r } ou { ok:false, e }). */
export function req(page, t, m) {
  return ev(page, `try { return { ok: true, r: await window.vtt.socket.request(${JSON.stringify(t)}, { sceneId: window.vtt.store.viewSceneId, ...${JSON.stringify(m)} }) }; } catch (e) { return { ok: false, e: e.message }; }`);
}

/** Decalques da camada de sangue (contagem por tipo, e os que passam de um x/z). */
export async function decals(page) {
  return ev(page, `const L = Object.values(window.vtt.store.scene.entities).find(e => e.kind === 'decals'); const list = (L?.list || []).filter(Array.isArray);
    const byType = {}; for (const d of list) byType[d[5]] = (byType[d[5]] || 0) + 1;
    return { n: list.length, ring: L?.n || 0, byType, list: list.map(d => [d[0], d[1], d[2], d[3], d[5], d[8]]) };`);
}
