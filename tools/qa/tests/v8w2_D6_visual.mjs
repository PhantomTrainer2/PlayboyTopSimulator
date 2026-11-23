// V8 W2 D6 — fotos de conferência (olhar): KIND = gym | family | librarian | sushi | club | facade.
// Gera o mapa (ou a cidade, para a boate), acha o alvo pelo que ele é (entidade, papel, pose) e tira a foto de perto.
// Env: KIND, SEED (4), SIZE (medium). Saída: out/D6/v8w2_D6_<KIND>_<SEED>.png. pass = foto tirada e sem erro de página.
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';

const SPEC = {
  gym: { type: 'mall', opts: {}, find: `ents.find(e => e.primitive === 'pack:gym-cluster')`, off: [3.0, 2.0, 3.0], look: 1.0 },
  family: { type: 'mall', opts: {}, find: `ents.find(e => e.kind === 'token' && e.npc && e.npc.age === 'child')`, off: [2.2, 1.5, -3.2], look: 1.0 },
  librarian: { type: 'library', opts: {}, find: `ents.find(e => e.kind === 'token' && e.npc && e.npc.role === 'librarian')`, off: [-2.0, 1.5, -2.6], look: 1.0 },
  sushi: { type: 'restaurant', opts: { culture: 'japanese' }, find: `ents.find(e => e.kind === 'token' && e.pose === 'sit_floor')`, off: [1.8, 1.3, 2.2], look: 0.6 },
  club: { type: 'city', opts: {}, find: `ents.find(e => e.primitive === 'pack:neon-anim' && /Letreiro da boate/.test(e.name || ''))`, off: [-5.0, 2.5, 13.0], look: 2.0 },
  facade: { type: 'library', opts: {}, find: `ents.find(e => e.primitive === 'pack:facade-awning')`, off: [0, 2.2, 9.0], look: 2.2 },
};

export default async ({ page, base, outDir, msgs }) => {
  const KIND = process.env.KIND || 'gym', SEED = Number(process.env.SEED || 4), SIZE = process.env.SIZE || 'medium';
  const sp = SPEC[KIND];
  if (!sp) return { pass: false, e: 'KIND desconhecido' };
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const g = await mainEval(page, `
    const f = window.__f, st = window.vtt.store;
    await f.clear();
    const opts = { size: ${JSON.stringify(SIZE)}, seed: ${SEED}, style: 'modern', ...${JSON.stringify(sp.opts)} };
    await f.gen(${JSON.stringify(sp.type)}, opts);
    await f.hideRoofs(true);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
    await f.ready(60000); await f.frames(60);
    const ents = Object.values(st.scene.entities);
    const t = ${sp.find};
    if (!t) return { found: false, n: ents.length };
    const p = t.position;
    const rot = t.rotation?.[1] ?? t.facing ?? 0;
    // a câmera fica na frente do alvo (direção do olhar), não dentro de parede
    const cx = p[0] + ${sp.off[0]} * 1, cz = p[2] + ${sp.off[2]} * 1;
    f.cam(cx, p[1] + ${sp.off[1]}, cz, p[0], p[1] + ${sp.look}, p[2]);
    await f.frames(40);
    return { found: true, n: ents.length, target: { name: t.name || null, prim: t.primitive || null, pos: p.map(v => +v.toFixed(2)) } };
  `, 600000);
  if (!g.ok) return { pass: false, kind: KIND, genError: String(g.e).slice(0, 400), errs: msgs.filter(m => /pageerror/.test(m)).slice(0, 5) };
  if (!g.r.found) return { pass: false, kind: KIND, found: false, n: g.r.n };
  const name = `v8w2_D6_${KIND}_${SEED}.png`;
  await page.screenshot({ path: outDir + '/' + name });
  const errs = msgs.filter(m => /pageerror/.test(m)).slice(0, 5);
  return { pass: errs.length === 0, kind: KIND, seed: SEED, n: g.r.n, target: g.r.target, shot: outDir + '/' + name, errs };
};
