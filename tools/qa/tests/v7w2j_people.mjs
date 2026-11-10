// V7 pacote W2j (item 30, bloco 2: pessoas) — hospital com gente em todos os cômodos. Para cada tamanho (small/medium/large):
// gera o mapa (semente fixa) e confere: NPCs por papel (médico, enfermeira, cirurgião, anestesista, paciente, recepção,
// segurança, faxina, raio-X, laboratório, legista), deitados e sentados com mobília válida (furniture.id existe), clip
// fixo (clinic.anim), uniforme de saúde (media) só no moderno, 0 erros de validação. Depois tira fotos por cômodo com gente.
// Saída: out/.../v7w2j_<tam>_<vista>.png e JSON. pass = papéis e contagens certos, sem órfão, sem erro de página.
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';

const SIZES = (process.env.SIZES || 'small,medium,large').split(',');
const SEED = Number(process.env.SEED || 4);
const ROLES = ['doctor', 'nurse', 'surgeon', 'anesthetist', 'patient', 'receptionist', 'security', 'janitor', 'xray', 'lab', 'morgue', 'visitor'];
const MIN = { small: 25, medium: 50, large: 70 };

export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const rows = {};
  for (const size of SIZES) {
    const g = await mainEval(page, `
      const E = await import('/js/build/establishments.js');
      const { validateMap } = await import('/js/build/validate.js');
      const r = E.generateEstablishment('hospital', { seed: ${SEED}, style: 'modern', size: ${JSON.stringify(size)} });
      const ents = r.entities;
      const ids = new Set(ents.map(e => e.id).filter(Boolean));
      const people = ents.filter(e => e.kind === 'token' && e.npc);
      const byRole = {}, anims = {};
      let lying = 0, sitting = 0, orphan = 0, media = 0;
      for (const p of people) {
        byRole[p.npc.role] = (byRole[p.npc.role] || 0) + 1;
        if (p.clinic?.anim) anims[p.clinic.anim] = (anims[p.clinic.anim] || 0) + 1;
        if (p.pose === 'lie') lying++;
        if (p.pose === 'sit') sitting++;
        if (p.furniture?.id && !ids.has(p.furniture.id)) orphan++;
        if (p.media) media++;
      }
      const v = validateMap(ents);
      const rooms = r.building.rooms || [];
      const pts = rooms.filter(q => ents.some(e => e.kind === 'token' && e.npc && e.level === q.L && e.position[0] >= q.x0 - 0.1 && e.position[0] <= q.x1 + 0.1 && e.position[2] >= q.z0 - 0.1 && e.position[2] <= q.z1 + 0.1))
        .map(q => ({ t: q.type, L: q.L, x0: q.x0, x1: q.x1, z0: q.z0, z1: q.z1 }));
      return { n: people.length, byRole, anims, lying, sitting, orphan, media, errors: v.errors.length, errs: v.errors.slice(0, 4).map(e => e.msg || e), pts: pts.slice(0, 30) };
    `, 240000);
    const info = g.r;
    rows[size] = info;
    if (!g.ok) { rows[size].e = g.e; continue; }
    // fotos: uma por tipo de cômodo com gente (medium e large; small só o principal)
    if (size === 'small') continue;
    await mainEval(page, `
      const f = window.__f, st = window.vtt.store;
      await f.clear();
      await f.gen('hospital', { size: ${JSON.stringify(size)}, seed: ${SEED}, style: 'modern' });
      await f.hideRoofs(true);
      await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
      await f.ready(60000); await f.frames(60);
      return true;`, 300000);
    const seen = new Set();
    for (const p of info.pts || []) {
      const key = p.t + '_' + p.L;
      if (seen.has(key) || seen.size >= 10) continue;
      seen.add(key);
      const h = 3 * (p.L || 0) + 1.6;
      const cz = (p.z0 + p.z1) / 2, cx = (p.x0 + p.x1) / 2;
      const front = cz > 0;
      const camZ = front ? p.z0 + 0.8 : p.z1 - 0.8, tZ = front ? p.z1 - 1.2 : p.z0 + 1.2;
      await mainEval(page, `const f = window.__f; f.cam(${[cx, h, camZ, cx, h - 0.5, tZ].join(',')}); await f.frames(40);`, 60000);
      await page.screenshot({ path: `${outDir}/v7w2j_${size}_${p.L}_${p.t}.png` });
      // mesmo cômodo, do lado oposto (olha para a parede dos leitos e das mesas)
      await mainEval(page, `const f = window.__f; f.cam(${[cx, h, tZ, cx, h - 0.5, camZ].join(",")}); await f.frames(40);`, 60000);
      await page.screenshot({ path: `${outDir}/v7w2j_${size}_${p.L}_${p.t}_b.png` });
    }
  }
  const ok = SIZES.every(size => {
    const r = rows[size];
    if (!r || r.e) return false;
    const roles = ROLES.filter(k => r.byRole[k] > 0).length;
    return r.n >= MIN[size] && roles >= 10 && r.orphan === 0 && r.errors === 0 && r.lying > 0 && r.sitting > 0 && (size === 'small' || r.media > 0);
  });
  return { pass: ok, rows, errs: msgs.filter(m => /pageerror/.test(m)).slice(0, 5) };
};
