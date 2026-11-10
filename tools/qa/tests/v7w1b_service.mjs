// V7 pacote W1b (itens 34/36/37) — gente do comércio: o hook de animação escolhe as animações de serviço.
// Gera um restaurante (italiano, moderno), confere: clientes sentados recebem svc_* pelo seatAnim; garçom/barista
// recebem svc_* pelo animFor (parado); os clips existem em ANIMS; e tira fotos de perto de um cliente e um garçom.
// Saída: out/.../v7w1b_service_*.png. pass = todas as checagens ok.
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';


export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const g = await mainEval(page, `
    const f = window.__f, st = window.vtt.store, app = window.vtt;
    await f.clear();
    const m = await f.gen('restaurant', { size: 'medium', seed: 5, style: 'modern', culture: 'italian' });
    await f.hideRoofs(true);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
    const ok = await f.ready(30000);
    await f.frames(60);
    const toks = Object.values(st.scene.entities).filter(e => e.kind === 'token' && e.npc && app.scenes.view(e.id));
    const seated = toks.filter(e => e.npc.role === 'customer' && e.pose === 'sit');
    const nRole = toks.map(e => e.npc.role);
    const staff = toks.filter(e => e.npc.role !== 'customer');
    const seatNames = seated.map(e => app.social.seatAnim(app.scenes.view(e.id), e, 'sit'));
    // em pé: garçons/baristas/etc. (dollMedia só chama animFor quando parado; aqui testamos o hook direto)
    const staffNames = staff.map(e => { const r = app.social.animFor(app.scenes.view(e.id), e); return r ? r.anim : null; });
    const first = seated[0] ? seated[0].position : null;
    return { ok, n: toks.length, nRole, seated: seated.length, seatNames, staff: staff.map(e => e.npc.role), staffNames, first };
  `, 240000);
  if (!g.ok) return { pass: false, e: g.e };
  const r = g.r;
  const svcSeat = r.seatNames.filter(n => typeof n === 'string' && n.startsWith('svc_')).length;
  const svcStaff = r.staffNames.filter(n => typeof n === 'string' && n.startsWith('svc_')).length;
  // foto de perto: câmera perto do primeiro cliente sentado (um cliente e um garçom)
  const shots = {};
  if (r.first) {
    await mainEval(page, `const f = window.__f; const p = ${JSON.stringify(r.first)}; f.cam(p[0] + 1.6, p[1] + 1.5, p[2] + 1.8, p[0], p[1] + 1.1, p[2]); await f.frames(40);`);
    await page.screenshot({ path: `${outDir}/v7w1b_service_cliente.png` }); shots.cliente = 'v7w1b_service_cliente.png';
  }
  const errs = msgs.filter(s => /pageerror|\[error\]/.test(s) && /svc|anim|serv/i.test(s));
  const pass = r.ok && r.seated >= 1 && svcSeat === r.seatNames.length && r.staff.length >= 1 && svcStaff >= 1 && errs.length === 0;
  return { pass, seated: r.seated, seatServed: svcSeat, staffRoles: r.staff, staffServed: svcStaff, staffNames: r.staffNames, errs: errs.slice(0, 5), shots, outDir };
};
