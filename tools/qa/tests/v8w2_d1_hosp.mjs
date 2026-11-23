// V8 W2 D1 — hospital, escola ou igreja (TYPE=hospital|school|church): close-ups de pacientes deitados (leito, maca, mesa de cirurgia), ambulância, e contagem de
// draw calls da cena (linha de base para o limite de +3%). Env: TYPE, SIZE (small|medium|large), SEED (padrão 4).
// pass = geração sem erro de página, pacientes deitados com mobília válida (furniture.id existe) e fotos tiradas.
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
import { routeSwap } from './v6d_lib.mjs';
// BASE=1: serve a versão do HEAD dos arquivos do pacote D1 (linha de base para o limite de draw calls)
const D1_FILES = ['build/hospital.js', 'build/school.js', 'build/church.js', 'characters/clinicAnims.js', 'places/assetsHospital.js'];

export default async ({ page, base, outDir, msgs }) => {
  if (process.env.BASE === '1') await routeSwap(page, {}, D1_FILES);
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const SIZE = process.env.SIZE || 'medium';
  const TYPE = process.env.TYPE || 'hospital';
  const SEED = Number(process.env.SEED || 4);
  const gen = await mainEval(page, `
    const f = window.__f, st = window.vtt.store;
    await f.clear();
    await f.gen(${JSON.stringify(TYPE)}, { size: ${JSON.stringify(SIZE)}, seed: ${SEED}, style: ${JSON.stringify(process.env.STYLE || 'modern')} });
    await f.hideRoofs(true);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
    await f.ready(60000); await f.frames(60);
    const ents = Object.values(st.scene.entities);
    const ids = new Set(ents.map(e => e.id));
    const people = ents.filter(e => e.kind === 'token' && e.npc);
    const lying = people.filter(e => e.pose === 'lie');
    const orphan = lying.filter(e => !e.furniture?.id || !ids.has(e.furniture.id)).length;
    const byRole = {};
    for (const p of people) byRole[p.npc.role] = (byRole[p.npc.role] || 0) + 1;
    const { validateMap } = await import('/js/build/validate.js');
    const verr = validateMap(ents).errors || [];
    const ivs = ents.filter(e => e.primitive === 'pack:iv-stand').length;
    const stretchers = ents.filter(e => e.primitive === 'pack:stretcher').length;
    const pool = lying.length ? lying : people.filter(e => e.clinic?.anim || e.pose === 'sit').concat(people).slice(0, 12);
    // pacientes deitados: um por tipo de leito (maca, leito, mesa de cirurgia) para foto de perto
    const picks = [];
    const seenKind = new Set();
    for (const p of (lying.length ? lying : pool)) { const k = (p.furniture?.mode || p.pose || '') + ':' + (p.furniture?.h || 0) + ':' + (p.clinic?.anim || ''); if (!seenKind.has(k) && picks.length < 4) { seenKind.add(k); picks.push({ id: p.id, x: p.position[0], y: p.position[1], z: p.position[2], L: p.level || 0, h: p.furniture?.h ?? 0 }); } }
    return { n: people.length, lying: lying.length, orphan, byRole, ivs, stretchers, verrors: verr.length, verr: verr.slice(0, 3).map(e => e.msg || e), picks };
  `, 300000);
  if (!gen.r) return { pass: false, type: TYPE, size: SIZE, genError: String(gen.e || gen.ok), errs: msgs.filter(m => /pageerror/.test(m)).slice(0, 5) };
  const info = gen.r;
  const shots = [];
  for (const [k, p] of info.picks.entries()) {
    await mainEval(page, `window.__f.cam(${p.x + 1.7}, ${p.y + 1.35}, ${p.z + 1.7}, ${p.x}, ${p.y + 0.6}, ${p.z}); await window.__f.frames(40);`);
    const name = `v8w2_d1_${TYPE}_${SIZE}_p${k}.png`;
    await page.screenshot({ path: outDir + '/' + name });
    shots.push(name);
  }
  await mainEval(page, 'window.__f.cam(0, 70, 70, 0, 0, 0); await window.__f.frames(60);');
  const d = await mainEval(page, 'await window.__f.frames(10); return await window.__f.drawn();', 120000);
  // CAM=x,y,z,tx,ty,tz: foto extra (corredor, sala, altar) com o mesmo nível de andar que a pessoa escolhida
  if (process.env.CAM) { if (process.env.KEEPROOF !== '1') await mainEval(page, 'window.vtt.store.deleteEntities(Object.values(window.vtt.store.scene.entities).filter(e => e.primitive === \x27roof\x27).map(e => e.id));'); await mainEval(page, 'window.__f.cam(' + process.env.CAM + '); await window.__f.frames(40);'); await page.screenshot({ path: outDir + '/' + (process.env.CAMNAME || 'v8w2_d1_cam') + '.png' }); shots.push(process.env.CAMNAME || 'v8w2_d1_cam'); }
  const errs = msgs.filter(m => /pageerror/.test(m)).slice(0, 5);
  const pass = gen.ok && info.orphan === 0 && info.verrors === 0 && shots.length > 0 && errs.length === 0;
  return { pass, type: TYPE, size: SIZE, seed: SEED, info: { ...info, picks: undefined }, picks: info.picks, shots, drawn: d.r, errs };
};
