// V9 (2.2a) — a tecla F (Interagir) é "Escalar" de frente para as paredes de casa? Mapa gerado (MAP, padrão 'village').
//  Para cada ponto escalável de parede (a cada 1,5 m, dos dois lados, boneco a 0,45 m da face olhando para ela), lê os avisos na tela:
//  o do thirdPerson.js (".tp-hint": porta/janela/objeto/token a até 2,1 m) e o próprio de escalar (".climb-hint").
//  Regra pedida pelo dono: de frente para a parede, o F escala, A NÃO SER que haja outra ação de F (porta, janela, móvel, armário…)
//  num alvo MAIS PERTO que a parede, à frente do boneco; escada e veículo vêm antes; porta a ≤ 0,6 m na lateral fica com a porta.
//  Classificação (feita aqui, com a geometria própria do teste — não chama a decisão do jogo):
//    - porta  : ≤ 0,6 m na lateral de uma PORTA (o F fica com "Abrir a porta")
//    - perto  : outro alvo de F à frente (cos ≥ 0,3), a até 2,1 m, com rótulo, centro MAIS PERTO que a face da parede
//    - parede : o resto (a parede é o alvo mais perto) — TEM que mostrar "Escalar" (e o aviso do thirdPerson sumir)
//  Aceite: MIN_CLIMB_PCT=95 → "parede" ≥ 95% com Escalar; nunca os dois avisos ao mesmo tempo (bothShown = 0);
//          "perto" mostra o aviso da outra ação e NÃO mostra Escalar (nearerKept = nearer, quando houver amostra);
//          F de verdade em amostras: parede → escala; porta/perto → NÃO escala (fPress).
import { joinAsGM } from '../lib.mjs';
import { ev, sleep, useDnd, mkChar, maybeOld, T } from './y9_f2b_lib.mjs';

export default async ({ page, base, msgs }) => {
  const MAP = process.env.MAP || 'village';
  const out = { old: await maybeOld(page), map: MAP };
  await joinAsGM(page, base);
  await useDnd(page);
  out.gen = await ev(page, `
    const app = window.vtt, st = app.store, G = await import('/js/engine/generators.js');
    const m = G.generateMap(${JSON.stringify(MAP)}, { size: 'small', seed: 7 });
    for (let i = 0; i < m.entities.length; i += 150) await st.createEntities(m.entities.slice(i, i + 150));
    const t0 = Date.now();
    while (Date.now() - t0 < 90000) { const ps = app.scenes.viewsOf('prop'); const done = ps.filter(v => v.content).length; if (ps.length && done / ps.length > 0.97) break; await new Promise(r => setTimeout(r, 700)); }
    await new Promise(r => setTimeout(r, 3000));
    app.scenes.rebuildSegments?.();
    return { n: m.entities.length };`, 300000);
  const C = await mkChar(page, { name: 'Escaladora', pos: [0, 0, 0], hp: 30 });
  out.r = await ev(page, `
    const app = window.vtt, id = ${JSON.stringify(C.id)}, B = (await import('/js/actions/util.js')).B;
    const THREE = await import('three');
    window.__B = B;
    // o teste de Escalar (dado) passa sempre: sem a trava de 2,5 s depois de uma falha (FAIL_CD) mexendo no aviso
    const real = app.rules.check.bind(app.rules); app.rules.check = async (i, k, o) => (k === 'climb' ? { ok: true, skipped: true } : real(i, k, o));
    const v = app.scenes.view(id);
    app.cameras.setMode('follow', { view: v });
    await new Promise(r => setTimeout(r, 600));
    const tp = document.querySelector('.tp-hint:not(.climb-hint):not(.swim-hint)');
    const tpApi = app.thirdPerson;
    const tmp = new THREE.Vector3(), p3 = new THREE.Vector3();
    // geometria própria: há outro alvo de F à frente, mais perto que a parede (distância px,pz → face)?
    const nearerOf = (P, faceDist) => {
      const fx = Math.cos(P.f), fz = Math.sin(P.f);
      for (const w of app.scenes.views.values()) {
        const e = w.e; if (!e || e.id === id || !w.root.visible || !['door', 'window', 'prop', 'token'].includes(e.kind)) continue;
        if (/^(veh|mount):/.test(e.primitive || '') || e.primitive === 'stairs') continue;
        if (e.kind === 'token') tmp.copy(w.displayPos).setY(w.displayPos.y + 1);
        else if (e.a && e.b) tmp.set((e.a[0] + e.b[0]) / 2, (e.bottom || 0) + 1, (e.a[1] + e.b[1]) / 2);
        else w.root.getWorldPosition(tmp);
        if (Math.abs(tmp.y - 1 - P.gy) > 1.6) continue;
        const dx = tmp.x - P.px, dz = tmp.z - P.pz, d = Math.hypot(dx, dz);
        if (d > 2.1 || d >= faceDist) continue;
        const dot = d > 0.01 ? (dx * fx + dz * fz) / d : 1;
        if (dot < 0.3) continue;
        if (!tpApi?.labelFor?.(e)) continue;
        if (app.reach?.blocked(v.e, e)) continue;
        return { id: e.id, kind: e.kind, label: tpApi.labelFor(e), d: +d.toFixed(2), dentro: d < 0.25 }; // dentro: o teste pôs o boneco dentro do objeto
      }
      return null;
    };
    const pts = [];
    for (const w of app.scenes.viewsOf('wall')) {
      const e = w.e; if (!(app.actions.climbValue(e) > 0) || !e.a || !e.b) continue;
      const dx = e.b[0] - e.a[0], dz = e.b[1] - e.a[1], len = Math.hypot(dx, dz); if (len < 1) continue;
      const ux = dx / len, uz = dz / len, th = e.thickness ?? 0.2;
      for (let t = 0.6; t < len - 0.5; t += 1.5) for (const sd of [1, -1]) {
        const nx = -uz * sd, nz = ux * sd;
        const px = e.a[0] + ux * t + nx * (th / 2 + 0.45), pz = e.a[1] + uz * t + nz * (th / 2 + 0.45);
        const gy = app.scenes.surfaceHeightAt(px, pz, (e.bottom || 0) + 0.6);
        if (Math.abs(gy - (e.bottom || 0)) > 0.6) continue;
        const f = Math.atan2(-nz, -nx);
        const face = app.actions.findClimbable([px, gy, pz], { dir: [Math.cos(f), Math.sin(f)], reach: 0.95, minFacing: 0.55 });
        // perto (≤ 0,6 m na lateral) de uma PORTA: o F fica com "Abrir a porta" (margem do climbTarget) — conta à parte
        const nd = (app.scenes.openingsFor?.(e) || []).some(o => o.kind === 'door' && t > o.t0 - 0.6 && t < o.t1 + 0.6);
        if (face) pts.push({ px, gy, pz, f, nd, fd: face.dist });
      }
    }
    // embaralha de forma estável e limita (a CPU está limitada)
    const pick = pts.filter((_, i) => i % Math.max(1, Math.floor(pts.length / 220)) === 0).slice(0, 220);
    const place = async P => { B.jumps.delete(id); B.scripts.delete(id); for (let i = 0; i < 17; i++) { v.dragging = true; v.displayPos.set(P.px, P.gy, P.pz); v.targetPos.copy(v.displayPos); v.e.facing = P.f; await new Promise(r => setTimeout(r, 30)); } };
    let taken = 0, climbShown = 0, bothShown = 0, nearDoor = 0, doorKept = 0, wall = 0, wallClimb = 0, wallTpHidden = 0, nearer = 0, nearerKept = 0; const why = {}, nearerWhy = {};
    const cls = [], miss = [], nmiss = []; let placementLost = 0, inside = 0;
    for (const P of pick) {
      await place(P);
      // algo (outro módulo) às vezes gira/move o boneco do teste depois de posto: pontos em que a colocação não segurou não contam (placementLost)
      const angd = Math.abs(Math.atan2(Math.sin(v.e.facing - P.f), Math.cos(v.e.facing - P.f)));
      if (angd > 0.15 || Math.hypot(v.displayPos.x - P.px, v.displayPos.z - P.pz) > 0.05) { placementLost++; cls.push('x'); continue; }
      const on = tp && tp.style.display === '';
      if (on) { taken++; const k = (tp.textContent || '').replace(/^[^—]*—\\s*/, '').slice(0, 30); why[k] = (why[k] || 0) + 1; }
      const ch = document.querySelector('.climb-hint'), cs = !!(ch && ch.style.display === '');
      if (cs) climbShown++;
      if (cs && on) bothShown++;
      const nr = nearerOf(P, P.fd);
      if (!P.nd && nr?.dentro) { inside++; cls.push('x'); continue; } // "à frente" não tem sentido: não conta em lado nenhum
      if (P.nd) { nearDoor++; if (!cs && on && /porta/i.test(tp.textContent || '')) doorKept++; cls.push('d'); }
      else if (nr) { nearer++; nearerWhy[nr.label] = (nearerWhy[nr.label] || 0) + 1; if (!cs && on) nearerKept++; else { const m = { cs, tp: on ? tp.textContent : null, nr, fd: +P.fd.toFixed(3), dec: app.actions.climbDecision?.(id), at: [+P.px.toFixed(2), +P.pz.toFixed(2), +P.f.toFixed(2)] }; await new Promise(r => setTimeout(r, 800)); const c2 = document.querySelector('.climb-hint'); m.depois = { tp: tp && tp.style.display === '' ? tp.textContent : null, climb: !!(c2 && c2.style.display === ''), label: tpApi.labelFor(app.store.entity(nr.id)), alvo: app.actions.climbTarget?.(id)?.id || null }; nmiss.push(m); } cls.push('n'); }
      else { wall++; if (cs) wallClimb++; else if (miss.length < 14) { const g = app.actions.findClimbable([P.px, P.gy, P.pz], { dir: [Math.cos(P.f), Math.sin(P.f)], reach: 0.6, minFacing: 0.85, doorMargin: 0.6 }); miss.push({ tp: on ? tp.textContent : null, game: { dec: app.actions.climbDecision?.(id), tgt: app.actions.climbTarget?.(id), pos: v.displayPos.toArray().map(n => +n.toFixed(2)), f: +(v.e.facing || 0).toFixed(2), want: +P.f.toFixed(2), jump: B.jumps.has(id), script: B.scripts.has(id), cm: app.cameras.mode, dh: [...document.querySelectorAll('.stairs-hint,.veh-hint')].map(x => x.className + ':' + x.style.display) }, face: g ? { kind: g.kind, id: g.id, name: app.store.entity(g.id)?.name || null, dist: +g.dist.toFixed(2), t: +g.t.toFixed(2) } : null, fd: +P.fd.toFixed(2), at: [+P.px.toFixed(2), +P.pz.toFixed(2)] }); } if (!on) wallTpHidden++; cls.push('w'); }
    }
    v.dragging = false;
    return { climbablePts: pts.length, tested: pick.length, fTaken: taken, fTakenPct: +(100 * taken / Math.max(1, pick.length)).toFixed(1), why, climbShown, bothShown,
      nearDoor, doorKept, wall, wallClimb, wallClimbPct: +(100 * wallClimb / Math.max(1, wall)).toFixed(1), wallTpHidden, nearer, nearerKept, nearerWhy, miss, nmiss, placementLost, inside,
      picks: pick.map((P, i) => ({ ...P, c: cls[i] })) };`, 400000);
  // F de verdade: 5 pontos de parede, 3 perto de porta, 3 com outro alvo mais perto. O aviso lido e a tecla têm que concordar:
  // escalou ⇔ o aviso era "Escalar". (Até 3 tentativas por ponto: o facing do boneco do teste às vezes é sobrescrito por outro módulo.)
  const picks = out.r.picks; delete out.r.picks;
  out.fPress = { wall: [], door: [], nearer: [] };
  const sample = (c, n) => picks.filter(P => P.c === c).filter((_, i, a) => i % Math.max(1, Math.floor(a.length / n)) === 0).slice(0, n);
  for (const [c, key] of [['w', 'wall'], ['d', 'door'], ['n', 'nearer']]) {
    for (const P of sample(c, c === 'w' ? 6 : 3)) {
      let hint = null;
      for (let tries = 0; tries < 3; tries++) {
        await ev(page, `
          const app = window.vtt, id = ${JSON.stringify(C.id)}, B = window.__B, v = app.scenes.view(id), P = ${JSON.stringify(P)};
          if (B.climbs.has(id)) app.actions.letGo(id);
          B.jumps.delete(id); B.scripts.delete(id);
          for (let i = 0; i < 30; i++) { v.dragging = true; v.displayPos.set(P.px, P.gy, P.pz); v.targetPos.copy(v.displayPos); v.e.facing = P.f; await new Promise(r => setTimeout(r, 30)); } return 1;`);
        hint = await ev(page, `const c = document.querySelector('.climb-hint'), t = document.querySelector('.tp-hint:not(.climb-hint):not(.swim-hint)'); return { climb: c && c.style.display === '' ? c.textContent : null, tp: t && t.style.display === '' ? t.textContent : null, both: !!(c && c.style.display === '' && t && t.style.display === ''), fac: +window.vtt.scenes.view(${JSON.stringify(C.id)}).e.facing.toFixed(2) };`);
        if (hint.climb || hint.tp || c !== 'w') break;
      }
      // o fôlego cai a cada escalada de teste: espera recuperar (senão o F recusa com "sem fôlego")
      for (let i = 0; i < 20; i++) { const st = await ev(page, `return window.vtt.actions.stamina(${JSON.stringify(C.id)});`); if (st >= 0.6) break; await sleep(500); }
      // amostrador de 30 ms: parede baixa termina a subida em menos de 700 ms — o que vale é ter AGARRADO
      await ev(page, `window.__seen = false; clearInterval(window.__sT); window.__sT = setInterval(() => { if (window.__B.climbs.has(${JSON.stringify(C.id)})) window.__seen = true; }, 30); return 1;`);
      const pre = await ev(page, `const app = window.vtt, id = ${JSON.stringify(C.id)}; window.__toasts = []; if (!window.__toastW) { window.__toastW = true; const t0 = app.toast.bind(app); app.toast = (m, ...a) => { (window.__toasts ||= []).push(String(m).slice(0, 80)); return t0(m, ...a); }; } const v = app.scenes.view(id); return { dec: app.actions.climbDecision?.(id), st: app.actions.stamina(id), pos: v.displayPos.toArray().map(n => +n.toFixed(2)), f: +v.e.facing.toFixed(2), focus: document.activeElement?.tagName || null, pose: v.e.pose || null, down: !!app.scenes.isDown?.(v.e) };`);
      await page.keyboard.press('KeyF'); await sleep(700);
      const post = await ev(page, `return { toasts: window.__toasts || [] };`);
      const r = await ev(page, `const B = window.__B, id = ${JSON.stringify(C.id)}; clearInterval(window.__sT); const was = window.__seen || B.climbs.has(id); if (B.climbs.has(id)) window.vtt.actions.letGo(id); return was;`);
      const ad = q => Math.abs(Math.atan2(Math.sin(q - P.f), Math.cos(q - P.f)));
      out.fPress[key].push({ hint, climbed: r, pre, post, held: ad(pre.f) < 0.15 && ad(hint.fac) < 0.15 });
      await sleep(900);
    }
  }
  out.checks = { informativo: true };
  // pontos em que a parede é o alvo mais perto (e longe de porta): "Escalar" visível e o aviso do thirdPerson escondido
  if (process.env.MIN_CLIMB_PCT) out.checks.escalar_visivel = out.r.wallClimbPct >= Number(process.env.MIN_CLIMB_PCT);
  out.checks.um_aviso_so = out.r.bothShown === 0;
  out.checks.outra_acao_vence = out.r.nearerKept === out.r.nearer;      // (sem amostra: vale 0 = 0; o teste sintético está em y9_f2b_climb F)
  out.checks.f_escala_na_parede = out.fPress.wall.filter(x => x.climbed === true).length >= 4;
  // a tecla faz o que a decisão do jogo diz NO MOMENTO de apertar (pre.dec); o aviso na tela pode estar até ~0,3 s atrasado quando o quadro é lento (staleHint, informativo)
  const allF = Object.values(out.fPress).flat();
  out.staleHint = allF.filter(x => !!x.hint.climb !== !!x.pre?.dec).length;
  out.placementLostF = allF.filter(x => !x.held).length;
  out.checks.f_igual_ao_aviso = allF.filter(x => x.held).every(x => x.climbed === !!x.hint.climb);   // estrito nos pontos em que o boneco ficou como posto
  out.checks.f_igual_a_decisao = allF.every(x => x.climbed === !!x.pre?.dec);
  out.checks.f_nao_escala_porta_ou_perto = [...out.fPress.door, ...out.fPress.nearer].every(x => x.climbed === false);
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  out.verdict = Object.fromEntries(Object.entries(out.checks).map(([k, v]) => [k, T(v)]));
  out.pass = Object.values(out.checks).every(Boolean) && !out.errors.length;
  return out;
};
