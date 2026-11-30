// W4 A2 — ajuste automático de twist/cotovelo das chaves dos golpes (combatAnims.js): minimiza erro do IK da lâmina, giro da pronação entre
// quadros e borda do quadro, perto dos valores originais. Lê as listas de chaves capturando keysIK de combatAnims().
//   node tools/qa/tests/w4_a2_opt.mjs <clipe...> [--write]     (--write grava twist/elbow nas linhas de chave de combatAnims.js)
import { readFileSync, writeFileSync } from 'node:fs';
import { R, ft, keysIK, evalAnim } from './w4_diag_anim_kit.mjs';
const base = new URL('../../../public/js/characters/', import.meta.url);
const { combatAnims } = await import(new URL('combatAnims.js', base).href);
const STANCE = { feet: { L: ft(0.07, 0.08), R: ft(-0.07, -0.1, -0.2) } };
const store = {}; let cur = null;
const AA = {};
combatAnims(AA, { keysIK: (t, list) => { store[cur] = list; return keysIK(t, list); }, ft, STANCE, both: a => ({ armL: a, armR: a }), P: o => o });
const args = process.argv.slice(2), WRITE = args.includes('--write'), names = args.filter(a => !a.startsWith('--'));
const HITS = { atk_dagger: [4, 8] };
const HT = { gk_grab_stab: [0.175, 0.375, 0.575, 0.75], gk_throat: [0.4], gk_impale: [0.14], gk_spin_slash: [0.55], gk_overhead_big: [0.44], gk_uppercut: [0.3, 0.45], gk_lift: [0, 0.4], gk_stab_down: [0.4] };
for (const [n, ts] of Object.entries(HT)) HITS[n] = ts.map(t => Math.round(t * (AA[n].frames - 1)));
// pós-processamento fora da lista de chaves (gk_spin_slash: a lâmina gira junto com a volta)
const POST = { gk_spin_slash: (t, pose) => { const spin = Math.min(1, t / 0.5), yaw = spin * Math.PI * 2 * (1 - (1 - spin) * (1 - spin)), sy = t < 0.5 ? yaw : 0; pose.root = { ...pose.root, yaw: (pose.root?.yaw || 0) + sy }; pose.armR = { ...pose.armR, bladeAz: (pose.armR.bladeAz || 0) + sy }; return pose; } };
for (const n of Object.keys(AA)) AA[n].name = n;
const listOf = n => { cur = n; AA[n].pose(0.5, {}); return store[n]; };
const clone = o => JSON.parse(JSON.stringify(o));
const hasBlade = k => k[1].armR && k[1].armR.bladeAz != null;
let SYNC = null;
function cost(def, list, hits, orig) {
  if (SYNC) SYNC();
  const d = { frames: def.frames, pose: t => (POST[def.name] ? POST[def.name](t, keysIK(t, list)) : keysIK(t, list)) };
  const rows = evalAnim(d);
  let c = 0;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i], hit = hits.includes(i);
    if (r.err != null) c += hit ? 6 * Math.max(0, r.err - 1.5) : 0.4 * Math.max(0, r.err - 6) + (r.err > 14 ? 50 : 0);
    if (r.edge > 0.45) c += 400 * (r.edge - 0.45);
    if (i && r.pron != null && rows[i - 1].pron != null) { const dp = Math.abs(r.pron - rows[i - 1].pron); c += 40 * Math.max(0, dp - 0.7) + (dp > 1.15 ? 100 : 0); }
    if (r.pron != null && Math.abs(r.pron) > 1.55) c += 2; // saturada: o IK perde graus de liberdade
  }
  list.forEach((k, i) => { if (!orig[i] || !hasBlade(k)) return; c += 0.04 * (Math.abs(k[1].armR.bladeEl - orig[i].bel) + Math.abs(k[1].armR.bladeAz - orig[i].baz)) * 180 / Math.PI;
    c += 1.2 * (Math.abs((k[1].armR.roll ?? 0.1) - (orig[i].roll ?? 0.1)) + Math.abs((k[1].armR.pitch ?? 0.05) - (orig[i].pitch ?? 0.05))) + 0.5 * Math.abs((k[1].armR.twist ?? 0.3) - (orig[i].twist ?? 0.3)) + 3 * Math.abs((k[1].armR.elbow ?? 0.24) - (orig[i].elbow ?? 0.24)); });
  return c;
}
const ARM = +(args.find(a => a.startsWith('--arm='))?.slice(6) || 0.4); // alcance da busca de pitch/roll
const ENDS = new Set(['gk_lift']); // clipes cujas chaves das pontas não são a guarda
const out = {};
for (const n of names) {
  const def = AA[n], raw = listOf(n), list = clone(raw), grp = raw.map((k, i) => raw.findIndex(k2 => k2[1] === k[1])), hits = HITS[n] || [Math.round(def.contact * (def.frames - 1))];
  const orig = list.map(k => k[1].armR ? { roll: k[1].armR.roll, pitch: k[1].armR.pitch, twist: k[1].armR.twist, elbow: k[1].armR.elbow, bel: k[1].armR.bladeEl, baz: k[1].armR.bladeAz } : null);
  const ct0 = list.map(k => hits.some(h => Math.abs(k[0] - h / (def.frames - 1)) < 0.5 / (def.frames - 1)));
  const ct = ct0.map((v, i) => grp.some((g, j) => g === grp[i] && ct0[j]));
  const sync = i => { for (let j = 0; j < list.length; j++) if (j !== i && grp[j] === grp[i]) Object.assign(list[j][1].armR, { roll: list[i][1].armR.roll, pitch: list[i][1].armR.pitch, twist: list[i][1].armR.twist, elbow: list[i][1].armR.elbow, bladeAz: list[i][1].armR.bladeAz, bladeEl: list[i][1].armR.bladeEl }); };
  let best = cost(def, list, hits, orig);
  const start = best;
  for (let pass = 0; pass < 4; pass++) {
    let improved = false;
    for (let i = ENDS.has(n) ? 0 : 1; i < (ENDS.has(n) ? list.length : list.length - 1); i++) {
      if (!hasBlade(list[i])) continue;
      if (grp[i] !== i) continue; // chaves repetidas (mesmo objeto) seguem a primeira
      SYNC = () => { for (let j = 0; j < list.length; j++) if (j !== i && grp[j] === grp[i]) Object.assign(list[j][1].armR, { roll: list[i][1].armR.roll, pitch: list[i][1].armR.pitch, twist: list[i][1].armR.twist, elbow: list[i][1].armR.elbow, bladeAz: list[i][1].armR.bladeAz, bladeEl: list[i][1].armR.bladeEl }); };
      const ar = list[i][1].armR, e0 = orig[i].elbow ?? 0.24;
      let bt = ar.twist ?? 0.3, be = ar.elbow ?? e0;
      for (let tw = -1.4; tw <= 1.4001; tw += 0.05) for (let de = ct[i] ? 0 : -0.35; de <= (ct[i] ? 0 : 0.35) + 1e-9; de += 0.05) {
        const el = Math.max(0, e0 + de);
        const save = [ar.twist, ar.elbow]; ar.twist = +tw.toFixed(3); ar.elbow = +el.toFixed(3);
        const c = cost(def, list, hits, orig);
        if (c < best - 1e-9) { best = c; bt = ar.twist; be = ar.elbow; improved = true; }
        ar.twist = save[0]; ar.elbow = save[1];
      }
      ar.twist = bt; ar.elbow = be;
      if (!args.includes('--noblade')) for (const [key, o0] of [['bladeEl', orig[i].bel], ['bladeAz', orig[i].baz]]) {
        let bv = ar[key]; const R0 = ct[i] ? (n.startsWith('gk_') ? 10 : 0) : 35;
        for (let dg = -R0; dg <= R0; dg += 5) { const sv = ar[key]; ar[key] = o0 + dg * Math.PI / 180; const c = cost(def, list, hits, orig); if (c < best - 1e-9) { best = c; bv = ar[key]; improved = true; } ar[key] = sv; }
        ar[key] = bv;
      }
      if (!args.includes('--noarm')) for (const [key, o0, def0] of [['roll', orig[i].roll, 0.1], ['pitch', orig[i].pitch, 0.05]]) {
        const base0 = o0 ?? def0; let bv = ar[key] ?? base0;
        for (let d = -ARM; d <= ARM + 1e-4; d += 0.05) { const sv = ar[key]; ar[key] = +(base0 + d).toFixed(3); const c = cost(def, list, hits, orig); if (c < best - 1e-9) { best = c; bv = ar[key]; improved = true; } ar[key] = sv; }
        ar[key] = bv;
      }
      SYNC();
    }
    if (!improved) break;
  }
  SYNC && SYNC(); SYNC = null;
  const rows = evalAnim({ frames: def.frames, pose: t => (POST[n] ? POST[n](t, keysIK(t, list)) : keysIK(t, list)) });
  let dp = 0; for (let i = 1; i < rows.length; i++) if (rows[i].pron != null) dp = Math.max(dp, Math.abs(rows[i].pron - rows[i - 1].pron));
  if (args.includes('--rows')) for (const r of rows) console.log('  q' + r.f, 'el', r.el, 'az', r.az, 'err', r.err, 'pron', r.pron, 'w', r.w, 'edge', r.edge);
  console.log(n, 'custo', start.toFixed(1), '→', best.toFixed(1), '| |Δpron| máx', dp.toFixed(2), '| err máx', Math.max(...rows.map(r => r.err ?? 0)), '| contato err', hits.map(h => rows[h].err).join('/'), '| borda', Math.max(...rows.map(r => r.edge)));
  out[n] = list.map((k, i) => ({ i, t: k[0], roll: k[1].armR?.roll, pitch: k[1].armR?.pitch, twist: k[1].armR?.twist, elbow: k[1].armR?.elbow, blade: hasBlade(k), changed: orig[i] && (orig[i].roll !== k[1].armR?.roll || orig[i].pitch !== k[1].armR?.pitch || orig[i].twist !== k[1].armR?.twist || orig[i].elbow !== k[1].armR?.elbow || orig[i].bel !== k[1].armR?.bladeEl || orig[i].baz !== k[1].armR?.bladeAz), bel: k[1].armR?.bladeEl, baz: k[1].armR?.bladeAz }));
  for (const o of out[n]) if (o.changed) console.log('   chave', o.i, 't=' + o.t.toFixed(3), 'pitch', o.pitch, 'roll', o.roll, 'twist', o.twist, 'elbow', o.elbow, 'blade az', Math.round(o.baz * 180 / Math.PI), 'el', Math.round(o.bel * 180 / Math.PI));
}
if (WRITE) {
  const file = new URL('combatAnims.js', base);
  let src = readFileSync(file, 'utf8'); const crlf = src.includes('\r\n'); src = src.replace(/\r\n/g, '\n');
  const lines = src.split('\n');
  const setNum = (obj, key, v) => (new RegExp('\\b' + key + ': -?[0-9.]+').test(obj) ? obj.replace(new RegExp('\\b' + key + ': -?[0-9.]+'), key + ': ' + v) : obj.replace(/\{ /, '{ ' + key + ': ' + v + ', '));
  for (const [n, ks] of Object.entries(out)) {
    let li = lines.findIndex(l => l.startsWith('  A.' + n + ' = {'));
    if (li < 0) { console.log('!! clipe não achado no fonte:', n); continue; }
    const idx = [];
    for (let j = li + 1; j < lines.length && !/^  (A\.|const |\/\/)/.test(lines[j]); j++) if ((/^\s+\[[^\]]/.test(lines[j]) && !/^\s+\]/.test(lines[j])) || /L\(t, \[\[0,/.test(lines[j])) idx.push(j);
    if (/L\(t, \[\[0,/.test(lines[li])) idx.unshift(li);
    if (idx.length !== ks.length) { console.log('!! ' + n + ': ' + idx.length + ' linhas de chave para ' + ks.length + ' chaves — não gravado (editar à mão)'); continue; }
    let ki = 0;
    for (const j of idx) {
      const k = ks[ki++];
      if (!k.changed) continue;
      let line = lines[j];
      const m = /(armR: |\.\.\.HA\()\{/.exec(line); if (!m) { console.log('!! sem armR na linha', n, k.i); continue; }
      const st = m.index + m[0].length - 1; let depth = 0, en = st;
      for (; en < line.length; en++) { if (line[en] === '{') depth++; else if (line[en] === '}' && --depth === 0) break; }
      let obj = line.slice(st, en + 1);
      obj = setNum(obj, 'pitch', k.pitch.toFixed(2)); obj = setNum(obj, 'roll', k.roll.toFixed(2)); obj = setNum(obj, 'elbow', k.elbow.toFixed(2)); obj = setNum(obj, 'twist', k.twist.toFixed(2));
      if (k.baz != null) obj = obj.replace(/(B|bl)\(-?[0-9.]+, -?[0-9.]+\)/, (m0, fn) => fn + '(' + Math.round(k.baz * 180 / Math.PI) + ', ' + Math.round(k.bel * 180 / Math.PI) + ')');
      lines[j] = line.slice(0, st) + obj + line.slice(en + 1);
    }
  }
  writeFileSync(file, lines.join(crlf ? '\r\n' : '\n'));
  console.log('gravado em combatAnims.js');
}
