// V9 (2.2a, 2.2b) — escalada só com botão explícito; objetos baixos com Espaço.
//  A) andar (W) contra um muro escalável (3 m) por 1,5 s: NUNCA agarra (hoje: agarra em ~0,45 s).
//  B) Espaço de frente para a parede (0,45 m): pula, NUNCA agarra.
//  C) correr para a parede e pular (W + Espaço, no ar contra a parede): NUNCA agarra.
//  D) botão explícito: de frente para a parede aparece um aviso com "Escalar" e a tecla da ação 'act.climb' agarra.
//  F) prioridade do F: alavanca MAIS PERTO que a parede, à frente → aviso e ação da alavanca (não escala); alavanca mais LONGE → Escalar.
//  E) objetos baixos tirados dos mapas gerados (chafariz, mesa, carro, mureta de trincheira, poço, banco…): W + Espaço
//     NUNCA dispara a escalada; os que têm topo até 1,7 m terminam EM CIMA (pés a ≤ 0,3 m do topo).
// OLD=1 serve o cliente do último commit (tem que falhar). Prints: f2b-climb-*.png
import { joinAsGM } from '../lib.mjs';
import { setupHouse } from './v5d_lib.mjs';
import { ev, sleep, useDnd, maybeOld, watch, takeWatch, placeFollow, T } from './y9_f2b_lib.mjs';

export default async ({ page, outDir, base, msgs }) => {
  const out = { old: await maybeOld(page) };
  await joinAsGM(page, base);
  await useDnd(page);
  const S = await setupHouse(page, { floors: 1, doll: true, tokenAt: [0, 0, 14] });
  const id = S.tokId;
  await watch(page, id);
  // o teste de Escalar (dado) passa sempre: sem a trava de 2,5 s depois de uma falha (FAIL_CD) nem espera do dado
  await ev(page, `const app = window.vtt; const real = app.rules.check.bind(app.rules); app.rules.check = async (i, k, o) => (k === 'climb' ? { ok: true, skipped: true } : real(i, k, o)); return 1;`);
  // muro escalável sozinho (8 m × 3 m, sem portas/janelas por perto: a tecla Interagir fica livre para "Escalar")
  const spot = await ev(page, `
    const app = window.vtt, st = app.store, { createEntity } = await import('/js/shared/entities.js');
    const w = createEntity('wall', { name: 'Muro de teste', a: [-4, -20], b: [4, -20], height: 3, thickness: 0.3, bottom: 0 });
    const cr = await st.createEntities([w]); if (cr?.ids?.[0]) w.id = cr.ids[0];
    await new Promise(r => setTimeout(r, 1500));
    return { wall: w.id, c: [0, -20], n: [0, 1], th: 0.3, climbValue: app.actions.climbValue(w.id) };`);
  out.spot = spot;
  if (!spot) return { ...out, pass: false, error: 'sem ponto de parede livre' };
  const at = d => [+(spot.c[0] + spot.n[0] * (spot.th / 2 + d)).toFixed(3), 0, +(spot.c[1] + spot.n[1] * (spot.th / 2 + d)).toFixed(3)];
  const into = Math.atan2(-spot.n[1], -spot.n[0]);
  const reset = async () => { await ev(page, `const app = window.vtt, B = window.__B; if (B.climbs.has(${JSON.stringify(id)})) app.actions.letGo(${JSON.stringify(id)}); return 1;`); await sleep(900); };
  const summary = w => ({ climbed: w.some(s => s.c), firstClimbMs: (() => { const i = w.findIndex(s => s.c); return i < 0 ? null : w[i].t - w[0].t; })(), maxY: Math.max(0, ...w.map(s => s.y)), jumped: w.some(s => s.j), n: w.length });

  // ---------------- A) empurrar contra a parede
  await placeFollow(page, id, at(0.3), into); await takeWatch(page);
  await page.keyboard.down('KeyW'); await sleep(1500); await page.keyboard.up('KeyW'); await sleep(200);
  out.A = summary(await takeWatch(page));
  out.A.ok = !out.A.climbed;
  await page.screenshot({ path: `${outDir}/f2b-climb-A.png` });
  await reset();

  // ---------------- B) Espaço de frente para a parede
  await placeFollow(page, id, at(0.45), into); await takeWatch(page);
  await page.keyboard.press('Space'); await sleep(900);
  out.B = summary(await takeWatch(page));
  out.B.ok = !out.B.climbed && out.B.jumped;
  await reset();

  // ---------------- C) correndo para a parede e pulando (no ar contra a parede)
  await sleep(2600);
  await placeFollow(page, id, at(2.2), into); await takeWatch(page);
  await page.keyboard.down('KeyW'); await sleep(250); await page.keyboard.press('Space'); await sleep(1400); await page.keyboard.up('KeyW'); await sleep(300);
  out.C = summary(await takeWatch(page));
  out.C.ok = !out.C.climbed;
  await reset();

  // ---------------- D) botão explícito com aviso na tela
  await placeFollow(page, id, at(0.45), into); await sleep(700); await takeWatch(page);
  out.D = await ev(page, `
    const app = window.vtt; const keys = app.keys?.keysOf?.('act.climb') || [];
    const vis = [...document.querySelectorAll('[class*="hint"]')].filter(el => !el.closest('.chat, .chat-log, .sidebar, .window') && /Escalar/i.test(el.textContent || '') && el.offsetParent !== null && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).display !== 'none').map(el => el.className + ': ' + el.textContent.trim().slice(0, 60));
    return { keys, prompt: vis.slice(0, 4), action: !!app.keys?.actions?.get?.('act.climb') };`);
  if (out.D.keys.length) { await page.keyboard.press(out.D.keys[0].split('+').pop()); await sleep(800); }
  Object.assign(out.D, summary(await takeWatch(page)));
  out.D.ok = out.D.action && out.D.prompt.length > 0 && out.D.climbed;
  await page.screenshot({ path: `${outDir}/f2b-climb-D.png` });
  await reset();

  // ---------------- F) prioridade do F: outra ação de F num alvo MAIS PERTO que a parede, à frente, vale mais que Escalar
  const hintsNow = () => ev(page, `const c = document.querySelector('.climb-hint'), t = document.querySelector('.tp-hint:not(.climb-hint):not(.swim-hint)'); return { climb: c && c.style.display === '' ? c.textContent : null, tp: t && t.style.display === '' ? t.textContent : null };`);
  const mkLever = pos => ev(page, `
    const app = window.vtt, st = app.store;
    const cr = await st.createEntities([{ kind: 'prop', name: 'Alavanca F', primitive: 'lever', position: ${JSON.stringify(pos)}, interact: { type: 'lever', state: 'off' } }]);
    await new Promise(r => setTimeout(r, 1200)); return cr?.ids?.[0] || null;`);
  const rmLever = lid => ev(page, `await window.vtt.store.deleteEntities([${JSON.stringify(lid)}]); await new Promise(r => setTimeout(r, 600)); return 1;`);
  const leverState = lid => ev(page, `return window.vtt.store.entity(${JSON.stringify(lid)})?.interact?.state || null;`);
  out.F = {};
  // F1: alavanca a 0,2 m à frente (parede a 0,45 m) → aviso da alavanca, sem "Escalar"; F puxa a alavanca e NÃO escala
  const lv1 = await mkLever([0, 0, +(spot.c[1] + 0.15 + 0.25).toFixed(3)]);
  await placeFollow(page, id, at(0.45), into); await sleep(900); await takeWatch(page);
  out.F.near = { hint: await hintsNow(), before: await leverState(lv1) };
  await page.keyboard.press('KeyF'); await sleep(900);
  Object.assign(out.F.near, { after: await leverState(lv1) }, summary(await takeWatch(page)));
  out.F.near.ok = !!out.F.near.hint.tp && /alavanca/i.test(out.F.near.hint.tp) && !out.F.near.hint.climb && !out.F.near.climbed && out.F.near.before !== out.F.near.after;
  await reset(); await rmLever(lv1);
  // F2: alavanca a 0,8 m na lateral e 0,35 m à frente (mais LONGE que a parede): Escalar vale, o aviso da alavanca some, F escala
  const lv2 = await mkLever([0.8, 0, +(spot.c[1] + 0.15 + 0.45 - 0.35).toFixed(3)]);
  await placeFollow(page, id, at(0.45), into); await sleep(900); await takeWatch(page);
  out.F.far = { hint: await hintsNow(), before: await leverState(lv2) };
  await page.keyboard.press('KeyF'); await sleep(900);
  Object.assign(out.F.far, { after: await leverState(lv2) }, summary(await takeWatch(page)));
  out.F.far.ok = !!out.F.far.hint.climb && /Escalar/i.test(out.F.far.hint.climb) && !out.F.far.hint.tp && out.F.far.climbed && out.F.far.before === out.F.far.after;
  await reset(); await rmLever(lv2);
  out.F.ok = out.F.near.ok && out.F.far.ok;

  // ---------------- E) objetos baixos de verdade (dos geradores), lado a lado em z = 22
  const objs = await ev(page, `
    const app = window.vtt, st = app.store, G = await import('/js/engine/generators.js');
    const lists = {};
    for (const t of ['city', 'village', 'war']) { try { lists[t] = G.generateMap(t, { size: 'small', seed: 3 }).entities; } catch (e) { lists[t] = []; } }
    const all = Object.entries(lists).flatMap(([t, l]) => l.map(e => ({ t, e })));
    const want = [
      ['chafariz', x => x.e.kind === 'prop' && /fountain/i.test(x.e.primitive || '')],
      ['mesa', x => x.e.kind === 'prop' && /table/i.test(x.e.primitive || '') && /^Mesa( |$)/i.test(x.e.name || '') && !/cir[uú]rg|chair|cadeira/i.test((x.e.primitive || '') + (x.e.name || ''))],
      ['carro', x => x.e.kind === 'prop' && /^veh:(car|sedan|hatch|taxi|coupe|police)/i.test(x.e.primitive || '')],
      ['mureta (parede baixa)', x => x.e.kind === 'wall' && (x.e.height ?? 3) <= 1.4 && (x.e.height ?? 3) >= 0.8 && x.e.render !== false && x.e.blocksMove !== false && !/colis/i.test(x.e.name || '')],
      ['poço', x => x.e.kind === 'prop' && /well/i.test(x.e.primitive || '')],
      ['banco', x => x.e.kind === 'prop' && /bench/i.test(x.e.primitive || '') && !/lab/i.test(x.e.primitive || '')],
      ['caixote', x => x.e.kind === 'prop' && /crate/i.test(x.e.primitive || '')],
      ['barraca de feira', x => x.e.kind === 'prop' && /market-stall/i.test(x.e.primitive || '')],
    ];
    const ents = [], meta = [];
    let X = -21;
    for (const [label, fn] of want) {
      const hit = all.find(fn);
      if (!hit) { meta.push({ label, missing: true }); continue; }
      const e = JSON.parse(JSON.stringify(hit.e));
      delete e.groupId; delete e.level; delete e.locked;
      if (e.kind === 'wall') { const len = Math.min(4, Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1])); e.a = [X - len / 2, 24]; e.b = [X + len / 2, 24]; e.bottom = 0; }
      else { e.position = [X, 0, 24]; e.rotation = [0, 0, 0]; }
      ents.push(e); meta.push({ label, id: e.id, kind: e.kind, primitive: e.primitive || null, name: e.name, height: e.height ?? null, from: hit.t, X });
      X += 7;
    }
    // mureta sintética (igual ao "Muro de trincheira" do mapa de guerra: parede de 1,1 m × 0,35 m)
    const { createEntity } = await import('/js/shared/entities.js');
    const mw = createEntity('wall', { name: 'Mureta sintética', a: [X - 2, 24], b: [X + 2, 24], height: 1.1, thickness: 0.35, bottom: 0 });
    ents.push(mw); meta.push({ label: 'mureta sintética 1,1 m', id: mw.id, kind: 'wall', primitive: null, name: mw.name, height: 1.1, from: 'teste', X }); X += 7;
    const cr = await st.createEntities(ents);
    // o servidor pode trocar o id (formato): usa os ids devolvidos, na mesma ordem
    (cr?.ids || []).forEach((nid, i) => { const m = meta.find(q => q.id === ents[i].id && !q.remapped); if (m) { m.id = nid; m.remapped = true; } ents[i].id = nid; });
    const t0 = Date.now();
    while (Date.now() - t0 < 45000) { if (ents.every(e => { const v = app.scenes.view(e.id); return v && (e.kind === 'wall' || v.content); })) break; await new Promise(r => setTimeout(r, 300)); }
    await new Promise(r => setTimeout(r, 1500));
    app.scenes.rebuildSegments?.();
    for (const m of meta) {
      if (m.missing) continue;
      const segs = app.scenes.segments.filter(s => s.id === m.id || (s.vehicle && Math.hypot(((s.a[0] + s.b[0]) / 2) - m.X, ((s.a[1] + s.b[1]) / 2) - 24) < 4));
      if (!segs.length) { m.noSegs = true; m.hasView = !!app.scenes.view(m.id); m.hasContent = !!app.scenes.view(m.id)?.content; continue; }
      m.minZ = Math.min(...segs.flatMap(s => [s.a[1], s.b[1]])); m.maxZ = Math.max(...segs.flatMap(s => [s.a[1], s.b[1]])) + (m.kind === 'wall' ? 0.2 : 0);
      m.top = +Math.max(...segs.map(s => s.top ?? 0)).toFixed(3);
      m.tops = [...new Set(segs.map(s => +(s.top ?? 0).toFixed(2)))].slice(0, 6);
      m.climbValue = app.actions.climbValue(m.id);
      const p = [m.X, 0, m.minZ - 0.45];
      const f = app.actions.findClimbable(p, { dir: [0, 1], reach: 0.95, minFacing: 0.55 });
      m.spaceWouldClimb = !!f; m.face = f ? { kind: f.kind, top: +f.top.toFixed(2), bottom: +f.bottom.toFixed(2) } : null;
    }
    return meta;`, 180000);
  out.E = [];
  for (const m of objs) {
    if (m.missing || m.noSegs) { out.E.push(m); continue; }
    await placeFollow(page, id, [m.X, 0, +(m.minZ - 1.1).toFixed(3)], Math.PI / 2); await takeWatch(page);
    await page.keyboard.down('KeyW'); await sleep(120); await page.keyboard.press('Space'); await sleep(1300); await page.keyboard.up('KeyW'); await sleep(700);
    const w = await takeWatch(page);
    const s = summary(w), last = w[w.length - 1] || {};
    const r = { ...m, ...s, final: [last.x, last.y, last.z] };
    // em cima de qualquer degrau do objeto (carro: capô/teto) ou passou por cima (mesa pequena, caixote, mureta: W continua apertado)
    r.onTop = last.y != null && last.y > 0.2 && m.tops.some(t => Math.abs(last.y - t) <= 0.3) && last.z > m.minZ;
    r.over = last.z != null && last.z > m.maxZ && !s.climbed && s.maxY > 0.3;
    r.ok = !s.climbed && (m.top > 1.7 || r.onTop || r.over);
    out.E.push(r);
    if (s.climbed) await reset();
    if (r.label === 'chafariz' || r.label === 'mureta (parede baixa)') await page.screenshot({ path: `${outDir}/f2b-climb-E-${r.label.split(' ')[0]}.png` });
  }
  out.Eok = out.E.filter(r => !r.missing && !r.noSegs).every(r => r.ok);
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  out.verdict = { A: T(out.A.ok), B: T(out.B.ok), C: T(out.C.ok), D: T(out.D.ok), F: T(out.F.ok), E: T(out.Eok) };
  out.pass = !!(out.A.ok && out.B.ok && out.C.ok && out.D.ok && out.F.ok && out.Eok && !out.errors.length);
  return out;
};
