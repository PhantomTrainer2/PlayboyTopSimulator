// W4 (hospital, item 30): tipoia e gesso pintados nos pacientes. Gera o hospital médio (sementes 1 e 2), conta pacientes com
// tipoia (acc.neck = arm_sling) e gesso (acc.wrist = arm_cast/leg_cast; nunca os dois) e tira fotos de perto de um de cada.
// pass = pelo menos 1 paciente com tipoia e 1 com gesso (somando as sementes), nenhum com os dois, sem erro de página.
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';

const SEEDS = [1, 2];

export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const rows = {};
  let shots = { sling: false, cast: false };
  for (const seed of SEEDS) {
    // contagem direta nos dados gerados
    const g = await mainEval(page, `
      const E = await import('/js/build/establishments.js');
      const r = E.generateEstablishment('hospital', { seed: ${seed}, style: 'modern', size: 'medium' });
      const pats = r.entities.filter(e => e.npc?.role === 'patient');
      const kind = e => { const a = e.media?.recipe?.acc || {}; return { sling: a.neck?.id === 'arm_sling', cast: ['arm_cast', 'leg_cast'].includes(a.wrist?.id) }; };
      const ks = pats.map(kind);
      return { patients: pats.length, sling: ks.filter(k => k.sling).length, cast: ks.filter(k => k.cast).length, both: ks.filter(k => k.sling && k.cast).length,
        arm: pats.filter(e => e.media?.recipe?.acc?.wrist?.id === 'arm_cast').length, leg: pats.filter(e => e.media?.recipe?.acc?.wrist?.id === 'leg_cast').length,
        lie: pats.filter(e => e.pose === 'lie').length };
    `, 240000);
    rows[seed] = g.ok ? g.r : { e: g.e };
  }
  // fotos de perto: gera o hospital da semente 1 na cena e procura um paciente (não deitado) de cada tipo
  for (const seed of SEEDS) {
    if (shots.sling && shots.cast) break;
    await mainEval(page, `
      const f = window.__f, st = window.vtt.store;
      await f.clear();
      await f.gen('hospital', { size: 'medium', seed: ${seed}, style: 'modern' });
      await f.hideRoofs(true);
      await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
      await f.ready(60000); await f.frames(60);
      return true;`, 300000);
    const found = await mainEval(page, `
      const st = window.vtt.store;
      const pats = Object.values(st.scene.entities).filter(e => e.npc?.role === 'patient' && e.pose !== 'lie');
      const pick = fn => { const e = pats.find(fn); return e ? { id: e.id, name: e.name, p: e.position, facing: e.facing, pose: e.pose || null, level: e.level } : null; };
      return {
        sling: pick(e => e.media?.recipe?.acc?.neck?.id === 'arm_sling'),
        arm: pick(e => e.media?.recipe?.acc?.wrist?.id === 'arm_cast'),
        leg: pick(e => e.media?.recipe?.acc?.wrist?.id === 'leg_cast'),
        n: pats.length };
    `, 60000);
    rows['scene' + seed] = found.r;
    const cam = async (name, t, dist = 1.7, h = 0.9) => {
      if (!t) return false;
      const dx = Math.cos(t.facing), dz = Math.sin(t.facing);
      await mainEval(page, `const f = window.__f; f.cam(${t.p[0] + dx * dist}, ${t.p[1] + h}, ${t.p[2] + dz * dist}, ${t.p[0]}, ${t.p[1] + 0.75}, ${t.p[2]}); await f.frames(60);`, 60000);
      await page.screenshot({ path: `${outDir}/w4_${name}_s${seed}.png` });
      return true;
    };
    const R = found.r || {};
    if (!shots.sling && R.sling) shots.sling = await cam('tipoia', R.sling);
    if (!shots.cast) {
      if (R.arm) shots.cast = await cam('gesso_braco', R.arm);
      if (R.leg) shots.cast = await cam('gesso_perna', R.leg, 1.9, 0.7) || shots.cast;
    }
    // gesso na perna: se nenhum paciente de pé/sentado sorteou, troca o gesso do paciente do braço para a perna (só para a foto)
    if (!shots.leg && !R.leg && R.arm) {
      await mainEval(page, `const st = window.vtt.store; await st.updateEntity(${JSON.stringify(R.arm.id)}, { 'media.recipe.acc.wrist': { id: 'leg_cast', color: '#f1efe9' } }); await window.__f.frames(30);`, 60000);
      shots.leg = await cam('gesso_perna', R.arm, 1.9, 0.5);
    }
  }
  const tot = k => SEEDS.reduce((a, s) => a + (rows[s]?.[k] || 0), 0);
  const pass = tot('sling') > 0 && tot('cast') > 0 && tot('both') === 0 && SEEDS.every(s => !rows[s]?.e);
  const errs = msgs.filter(m => /pageerror/.test(m)).slice(0, 5);
  return { pass: pass && errs.length === 0, rows, shots, errs };
};
