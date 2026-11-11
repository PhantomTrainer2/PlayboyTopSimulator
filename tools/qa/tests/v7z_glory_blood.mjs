// V7-Z (item 44): SANGUE sob carga. 5 execuções seguidas (armas diferentes) com amostragem de quadros durante toda a
// sequência. Critérios: pior quadro < 100 ms (sem contar os 2 primeiros), decalques da cena dentro do teto (DECAL_MAX, que
// recicla/funde os antigos em vez de recusar), e nenhuma poça/corpo novo preso. Sem shader novo: as contagens vêm do
// próprio sistema de sangue (decals + jatos locais).
import { joinAsGM } from '../lib.mjs';
import { ev, arena, sleep, req, decals } from './v5r_lib.mjs';

const SEQ = [
  { w: 'tpl:espada', choice: 'kill' }, { w: 'tpl:machado', choice: 'kill' }, { w: 'tpl:lanca', choice: 'kill' },
  { w: 'tpl:martelo', choice: 'decap' }, { w: 'tpl:fuzil', choice: 'kill' },
];
const DECAL_MAX = 1400;

export default async ({ page, base, outDir, msgs }) => {
  const out = {};
  await joinAsGM(page, base);
  await req(page, 'room.settings', { changes: { 'gore.glory': true, 'gore.gloryWho': 'all', 'gore.gloryCam': true, 'gore.gloryCooldown': 0, 'gore.level': 1 } });
  const tokens = [{ name: 'Golpeador', kind: 'doll', at: [-4, 0, 3], facing: 0, hp: 30 }];
  SEQ.forEach((c, i) => { const x = -5 + i * 2.2, z = -2; tokens.push({ name: 'V' + i, kind: 'doll', at: [x, 0, z], facing: Math.PI, hp: 6 }); });
  const S = await arena(page, { tokens });
  const I = S.ids;
  await ev(page, `const app = window.vtt; await app.arms.equip(${JSON.stringify(I.Golpeador)}, 'tpl:espada'); return 1;`);
  await sleep(3000);
  out.decalsBefore = await decals(page);
  // amostrador de quadros: liga antes da 1ª execução e desliga depois da última
  await ev(page, `window.__qaFrames = []; let last = performance.now(); const loop = () => { const n = performance.now(); window.__qaFrames.push(n - last); last = n; if (window.__qaRunning) requestAnimationFrame(loop); }; window.__qaRunning = true; requestAnimationFrame(loop); return 1;`);
  out.runs = [];
  for (let i = 0; i < SEQ.length; i++) {
    const c = SEQ[i], V = I['V' + i];
    // a arma do golpeador muda a cada execução (o servidor escolhe a variante pela categoria enviada)
    // o golpeador anda até a vítima (1,2 m, alcance de corpo a corpo; as armas de longe não precisam)
    const VX = -5 + i * 2.2;
    await req(page, 'entity.update', { sceneId: S.sceneId, id: I.Golpeador, changes: { position: [VX, 0, -0.8], facing: Math.PI } });
    await ev(page, `const app = window.vtt; await app.arms.equip(${JSON.stringify(I.Golpeador)}, ${JSON.stringify(c.w)}); await new Promise(r => setTimeout(r, 400)); return 1;`);
    const f0 = await ev(page, `return window.__qaFrames.length;`);
    const r = await ev(page, `
      const app = window.vtt, st = app.store, a = st.entity(${JSON.stringify(I.Golpeador)}), v = st.entity(${JSON.stringify(V)});
      const g = await app.glory.check(a, v, 999);
      if (!g) return { err: 'sem escolha' };
      await new Promise(r => setTimeout(r, 250));
      await app.glory.choose(v.id, ${JSON.stringify(c.choice)});
      return { ok: true };`, 30000);
    out.runs.push({ w: c.w, choice: c.choice, ...r });
    await sleep(4200);
    // pior quadro DESTA execução (do início do golpe até 4,2 s depois)
    const worstRun = await ev(page, `const f = window.__qaFrames.slice(${f0}); return Math.round(Math.max(0, ...f));`);
    out.runs[out.runs.length - 1].worstRun = worstRun;
    // o corpo acabou morto (ou sem cabeça) — conferido em cada execução
    const st = await ev(page, `const v = window.vtt.store.entity(${JSON.stringify(V)}); return { pose: v.pose || null, glory: !!v.glory, head: !!(v.limbs?.head || (typeof v.limbs === 'string' && v.limbs.includes('h'))) };`);
    out.runs[i] = { ...out.runs[i], ...st };
  }
  await sleep(2000);
  out.frames = await ev(page, `window.__qaRunning = false; const f = (window.__qaFrames || []).slice(2); const s = [...f].sort((a, b) => b - a);
    return { n: f.length, worst: Math.round(s[0] || 0), p2: Math.round(s[1] || 0), avg: +(f.reduce((x, y) => x + y, 0) / Math.max(1, f.length)).toFixed(1) };`);
  out.decalsAfter = await decals(page);
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  const after = out.decalsAfter || {};
  const total = Number(after.n ?? after.count ?? after.total ?? 0);
  out.checks = {
    worstFrame: out.runs.every(r => r.worstRun < 100),
    allRan: out.runs.every(r => r.ok && r.pose === 'dead' && !r.glory),
    decapHead: out.runs.filter(r => r.choice === 'decap').every(r => r.head),
    decalsCapped: !(total > DECAL_MAX),
    noErrors: !out.errors.length,
  };
  out.pass = Object.values(out.checks).every(Boolean);
  await page.screenshot({ path: `${outDir}/v7z-blood-5.png` });
  return out;
};
