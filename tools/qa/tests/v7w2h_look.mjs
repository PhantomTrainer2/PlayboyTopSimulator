// V7 pacote W2h — shopping grande (60×45, 4 andares, semente 4): contagem do que foi colocado e fotos OLHADAS
// (átrio olhando para cima, praça de alimentação nos dois andares, cinema, saguão com mapa, academia, andares de cima).
// Saídas em out/v7w2h/ (PNG). pass = todas as fotos gravadas e sem erro de página.
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
import { shot } from './v5l_lib.mjs';

const SEED = Number(process.env.SEED || 4), TYPE = process.env.TYPE || 'mall', SIZE = process.env.SIZE || 'large';
// [nome, câmera (x,y,z), alvo (x,y,z)] — o shopping grande é centrado na origem; andar L: y = 3·L
const SHOTS = [
  ['atrio_cima', [0, 1.6, 4], [0, 9.5, -2]],
  ['atrio_cima_b', [-7, 1.6, 2], [0, 11.5, 2]],
  ['praca_terreo', [0, 1.6, -4], [-6, 1.2, -14]],
  ['praca_andar1', [0, 4.6, -4], [-6, 4.2, -14]],
  ['cinema', [17.5, 10.6, -9], [29, 10.2, -9]],
  ['saguao', [0, 1.6, 10], [0, 1.2, 22]],
  ['academia', [-19, 4.6, -18], [-28, 4.4, -18]],
  ['andar2_atrio', [-6, 7.6, 8], [0, 7.2, -10]],
  ['andar3_atrio', [-6, 10.6, 8], [0, 10.2, -10]],
];

export default async ({ page, base, msgs, outDir }) => {
  const dir = path.join(outDir, 'v7w2h');
  mkdirSync(dir, { recursive: true });
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const g = await mainEval(page, `
    const f = window.__f, st = window.vtt.store;
    await f.clear();
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
    await f.gen(${JSON.stringify(TYPE)}, { size: ${JSON.stringify(SIZE)}, seed: ${SEED}, style: 'modern', culture: 'italian' });
    const ok = await f.ready(60000);
    await new Promise(r => setTimeout(r, 3500));
    const ents = Object.values(st.scene.entities);
    const prim = p => ents.filter(e => e.primitive === p || e.primitive === 'pack:' + p).length;
    const npcs = ents.filter(e => e.kind === 'token' && e.npc);
    const byRole = {};
    for (const e of npcs) byRole[e.npc.role] = (byRole[e.npc.role] || 0) + 1;
    const rooms = ents.filter(e => /Banheiro/i.test(e.name || '')).length;
    return { ready: ok, n: ents.length, cinemaSalas: prim('cinema-screen'), kiosks: prim('kiosk'), lockers: prim('locker'), escalators: ents.filter(e => /Escada rolante/.test(e.name || '')).length, npcs: npcs.length, byRole, banheiros: rooms, sinaisMapa: ents.filter(e => /MAPA E INFORMA/.test(e?.params?.text || '')).length };`, 300000);
  if (!g.ok) return { pass: false, err: g.e };
  const shots = [];
  for (const [name, c, t] of SHOTS) {
    await mainEval(page, `const f = window.__f; f.cam(${c.join(',')}, ${t.join(',')}); await f.frames(30); await new Promise(r => setTimeout(r, 2000));`, 120000);
    const lum = await shot(page, path.join(dir, `v7w2h_${name}.png`), { frames: 3 });
    shots.push({ name, lum });
  }
  const bad = msgs.filter(m => /pageerror/i.test(m));
  return { pass: g.r.ready && shots.length === SHOTS.length && !bad.length, feat: g.r, shots, bad: bad.slice(0, 5) };
};
