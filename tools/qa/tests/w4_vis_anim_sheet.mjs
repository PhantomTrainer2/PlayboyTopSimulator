// W4 validação visual das animações do boneco pintado (itens 14 e 44 do V4). Só leitura do jogo.
// Para cada clipe de ANIMS: folha de contato (até 8 quadros, 2 direções (¾ e perfil), masc e fem, + linhas com arma
// na mão nos clipes de ataque) em <outDir>/sheet/<clipe>.png e métricas (variação entre quadros, membro na borda do
// quadro, alongamento de osso, escorregar do pé, timing do braço da arma). Resultado: <outDir>/metrics.json.
//   node run.mjs http://localhost:3881 tests/w4_vis_anim_sheet.mjs out/w4_vis_anim > out/w4_vis_anim.json
// ONLY=a,b limita os clipes; SKIPSHEET=1 só mede.
import { writeFileSync, mkdirSync } from 'node:fs';
import { mainEval } from '../lib.mjs';

// ---- roda dentro da página (serializado por toString); sem acesso ao Node
async function pageInit() {
  const C = await import('/js/characters/catalog.js');
  const I = await import('/js/characters/index.js');
  const A = await import('/js/characters/anims.js');
  globalThis.__va = { C, I, A };
  const names = Object.keys(A.ANIMS);
  // alguns clipes condicionados (mancar, curvado) — criados sob demanda
  for (const n of ['walk~L___', 'walk~M_A_', 'run~L___', 'walk~___S']) { A.resolveAnim(n); }
  const all = Object.keys(A.ANIMS);
  return { names: all, base: names.length, meta: Object.fromEntries(all.map(n => { const d = A.ANIMS[n]; return [n, { frames: d.frames, fps: d.fps, loop: !!d.loop, contact: d.contact ?? null, speed: d.speed ?? null, ik: !!d.ik, hold: !!d.hold, seat: d.seat || null, lying: !!d.lying, prop: d.prop || null, hit: d.hit || null }]; })) };
}

async function pageClip(args) {
  const { name, sheet, pickWeapon } = args;
  const { C, I, A } = globalThis.__va;
  const def = A.ANIMS[name];
  const n = def.frames;
  const H = 256, W = Math.round(H * 0.72);
  const clone = o => JSON.parse(JSON.stringify(o));
  const mk = base => { const r = clone(C.DEFAULT_RECIPE); r.base = base; return r; };
  const masc = mk('masc'), fem = clone(C.randomRecipe(4242, { base: 'fem', era: 'moderno' }));
  const armedRec = type => { const r = mk('masc'); r.weapons = [{ type, mount: 'hand', color: '#aab2bd' }]; return r; };
  const KIND = { dagger: 'blade', sword: 'blade', greatsword: 'blade', mace: 'blade', hammer: 'blade', axe: 'blade', spear: 'pole', pistol: 'gun', rifle: 'gun2', bow: 'bow', wand: 'blade', staff: 'pole' };
  // quadros da folha: até 8 espaçados, trocando o mais próximo pelo quadro de contato
  const pick = [];
  if (n <= 8) for (let i = 0; i < n; i++) pick.push(i);
  else for (let k = 0; k < 8; k++) pick.push(def.loop ? Math.floor(k * n / 8) : Math.round(k * (n - 1) / 7));
  let contactF = null;
  if (def.contact != null) {
    contactF = Math.round(def.contact * (n - 1));
    if (!pick.includes(contactF)) { let bi = 0; for (let i = 1; i < pick.length; i++) if (Math.abs(pick[i] - contactF) < Math.abs(pick[bi] - contactF)) bi = i; if (bi !== 0 && bi !== pick.length - 1) pick[bi] = contactF; else pick.splice(bi === 0 ? 1 : pick.length - 1, 0, contactF); pick.sort((a, b) => a - b); }
  }
  const wtype = pickWeapon;
  const rows = [['masc d1', masc, 1, null], ['masc d2', masc, 2, null], ['fem d1', fem, 1, null], ['fem d2', fem, 2, null]];
  if (wtype) { const ar = armedRec(wtype); rows.push(['arma ' + wtype + ' d1', ar, 1, KIND[wtype]], ['arma ' + wtype + ' d2', ar, 2, KIND[wtype]]); }
  const border = { masc: 0, fem: 0, sides: {} };
  let cv = null, g = null;
  if (sheet) {
    cv = document.createElement('canvas'); cv.width = pick.length * W; cv.height = rows.length * (H + 16);
    g = cv.getContext('2d'); g.fillStyle = '#7d8590'; g.fillRect(0, 0, cv.width, cv.height); g.font = '11px sans-serif';
  }
  const scratch = document.createElement('canvas'); const sx0 = scratch.getContext('2d', { willReadFrequently: true });
  const rd = c => { if (scratch.width !== c.width || scratch.height !== c.height) { scratch.width = c.width; scratch.height = c.height; } sx0.clearRect(0, 0, c.width, c.height); sx0.drawImage(c, 0, 0); return sx0; };
  const edge = (c0, tag) => {
    const x = rd(c0); const w = c0.width, h = c0.height; let hit = '';
    const chk = (sx, sy, sw, sh, s) => { const d = x.getImageData(sx, sy, sw, sh).data; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) { hit += s; return; } };
    chk(0, 0, w, 2, 'T'); chk(0, h - 2, w, 2, 'B'); chk(0, 0, 2, h, 'L'); chk(w - 2, 0, 2, h, 'R');
    return hit;
  };
  const edgeHits = [];
  for (let ri = 0; ri < rows.length; ri++) {
    const [label, rec, dir, armed] = rows[ri];
    const y0 = ri * (H + 16);
    if (g) { g.fillStyle = '#fff'; g.fillText(label, 3, y0 + 11); }
    for (let k = 0; k < pick.length; k++) {
      const f = pick[k];
      const c = I.renderFrame(rec, { dir, anim: name, frame: f, height: H });
      if (g) { g.drawImage(c, k * W, y0 + 16); g.fillStyle = f === contactF ? '#ff5a4a' : '#fff'; g.fillText('q' + f + (f === contactF ? ' *impacto' : ''), k * W + (k === 0 ? 70 : 3), y0 + 11); }
      if (ri < 4) { const e = edge(c); if (e) edgeHits.push(label + ' q' + f + ':' + e); }
    }
  }
  // ---- métricas por quadro (todos os quadros, masc ¾, altura 128)
  const MH = 128, MW = Math.round(MH * 0.72);
  const frames = [];
  for (let f = 0; f < n; f++) {
    const c = I.renderFrame(masc, { dir: 1, anim: name, frame: f, height: MH });
    frames.push(new Uint8ClampedArray(rd(c).getImageData(0, 0, MW, MH).data));
  }
  const hash = d => { let h = 2166136261; for (let i = 0; i < d.length; i += 4) { h ^= d[i + 3] > 40 ? (d[i] | (d[i + 1] << 8) | (d[i + 2] << 16)) : 0; h = Math.imul(h, 16777619); } return h >>> 0; };
  const diff = (a, b) => { let s = 0, cnt = 0; for (let i = 0; i < a.length; i += 4) { const oa = a[i + 3] > 40, ob = b[i + 3] > 40; if (oa !== ob) s += 255; else if (oa) s += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 60 ? 255 : 0; if (oa || ob) cnt++; } return s / Math.max(1, cnt) / 255; };
  const hs = frames.map(hash);
  const uniq = new Set(hs).size;
  const steps = []; for (let f = 1; f < n; f++) steps.push(diff(frames[f - 1], frames[f]));
  const wrap = def.loop && n > 1 ? diff(frames[n - 1], frames[0]) : null;
  const sorted = steps.slice().sort((a, b) => a - b), med = sorted.length ? sorted[sorted.length >> 1] : 0;
  const maxStep = steps.length ? Math.max(...steps) : 0, maxAt = steps.indexOf(maxStep) + 1;
  const total = n > 1 ? diff(frames[0], frames[n - 1]) : 0;
  // ---- juntas (esqueleto)
  const rec = masc, Hm = rec.body?.height || 1.76;
  const dur = n / def.fps;
  const NS = Math.max(24, Math.min(64, n * 2));
  const arm = wtype && KIND[wtype] ? KIND[wtype] : (/shoot|gk_aim/.test(name) ? 'gun' : null);
  const J = [];
  for (let i = 0; i < NS; i++) { const t = def.loop ? i / NS : i / (NS - 1); J.push(I.sampleJoints(name, t, { recipe: rec, armed: arm })); }
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const dts = dur / (def.loop ? NS : NS - 1);
  const pathOf = key => { let p = 0, pk = 0, pki = 0; const sp = []; for (let i = 1; i < J.length; i++) { const d = dist(J[i][key].hand, J[i - 1][key].hand); p += d; sp.push(d / dts); if (d / dts > pk) { pk = d / dts; pki = i; } } return { path: +p.toFixed(3), peak: +pk.toFixed(2), peakT: +(pki / (def.loop ? NS : NS - 1)).toFixed(2), mean: +(p / (dur || 1)).toFixed(2), sp }; };
  const aR = pathOf('armR'), aL = pathOf('armL');
  const handZ = J.map(j => +j.armR.hand[2].toFixed(2));
  const wristZ0 = J[0].armR.hand[2], zMin = Math.min(...J.map(j => j.armR.hand[2])), zMax = Math.max(...J.map(j => j.armR.hand[2]));
  const ciIdx = def.contact != null ? Math.round(def.contact * (NS - 1)) : null;
  const handY = J.map(j => j.armR.hand[1]);
  const handYr = [Math.min(...handY), Math.max(...handY)].map(v => +v.toFixed(2));
  // alongamento de osso (relação máx/mín do comprimento do segmento)
  const stretch = {};
  const seg = (key, a, b) => { const v = J.map(j => dist(j[key][a], j[key][b])); stretch[key + ':' + a + '-' + b] = +(Math.max(...v) / Math.max(1e-6, Math.min(...v))).toFixed(3); };
  for (const k of ['armL', 'armR']) { seg(k, 'shoulder', 'elbow'); seg(k, 'elbow', 'wrist'); }
  for (const k of ['legL', 'legR']) { seg(k, 'hip', 'knee'); seg(k, 'knee', 'ankle'); }
  const worstStretch = Math.max(...Object.values(stretch));
  // escorregar do pé (só andar/correr: speed definido): pé de apoio deve andar para trás à velocidade do chão
  let slide = null;
  if (def.speed) {
    const res = {};
    for (const k of ['legL', 'legR']) {
      const ys = J.map(j => j[k].ankle[1]), mn = Math.min(...ys);
      const vs = [];
      for (let i = 1; i < J.length; i++) if (ys[i] <= mn + 0.012 && ys[i - 1] <= mn + 0.012) vs.push(Math.abs(J[i][k].ankle[2] - J[i - 1][k].ankle[2]) / dts * Hm);
      res[k] = vs.length ? +(vs.reduce((a, b) => a + b, 0) / vs.length).toFixed(2) : null;
      res[k + 'n'] = vs.length;
    }
    // proporção: apoio ao longo do ciclo
    slide = { want: def.speed, ...res };
  }
  // pés: deslocamento horizontal dos pés quando o clipe NÃO anda (parado/ataque): pé deslizando
  let footDrift = null;
  if (!def.speed) {
    const fd = {};
    for (const k of ['legL', 'legR']) { let m = 0; for (let i = 1; i < J.length; i++) m = Math.max(m, Math.hypot(J[i][k].ankle[0] - J[0][k].ankle[0], J[i][k].ankle[2] - J[0][k].ankle[2])); fd[k] = +(m * Hm).toFixed(2); }
    footDrift = fd;
  }
  const png = cv ? cv.toDataURL('image/png').split(',')[1] : null;
  return {
    png, picks: pick, contactF, edge: edgeHits.slice(0, 6), edgeN: edgeHits.length,
    uniq, n, wrap: wrap == null ? null : +wrap.toFixed(3), med: +med.toFixed(3), maxStep: +maxStep.toFixed(3), maxAt, total: +total.toFixed(3),
    armR: { path: aR.path, peak: aR.peak, peakT: aR.peakT, mean: aR.mean }, armL: { path: aL.path, peak: aL.peak, peakT: aL.peakT },
    peakRatio: aR.mean ? +(aR.peak / aR.mean).toFixed(2) : null,
    zRange: [+zMin.toFixed(2), +zMax.toFixed(2)], z0: +wristZ0.toFixed(2), zContact: ciIdx != null ? +J[ciIdx].armR.hand[2].toFixed(2) : null, yRange: handYr,
    worstStretch, stretch, slide, footDrift, dur: +dur.toFixed(2),
  };
}

function classify(n) {
  if (/^(hx_|hn_|hs_)/.test(n)) return 'terror';
  if (/^(atk_|attack|shoot|cast|punch|slap|grab|throw|hurt|dodge|dead|death|stagger|gk_|gkv_|surrender|flip_table|growl)/.test(n)) return 'combate';
  if (/^(idle|walk|run|sneak|crouch|drunk|jump|fall|land|get_up|climb|hang|swim|ride|skate|carry|mount|dismount|enter_car|exit_car|drive|fish_|svc_walk|lie|sleep|sit$)/.test(n)) return 'locomocao';
  if (/^(sit|talk|wave|cheer|rage|svc_|clin_|sch_|club_|act_|pee|poo|vomit|shower|bath|plunge|eat|drink|cook|sneeze|cough|yawn|retch|wipe|hold|fish|mount)/.test(n)) return 'social_servico';
  return 'outros';
}
function weaponFor(n) {
  if (/^(atk_dagger)$/.test(n)) return 'dagger';
  if (/^(atk_sword|attack|atk_jab|atk_kick)/.test(n) && !/jab|kick/.test(n)) return 'sword';
  if (/^atk_heavy/.test(n)) return 'greatsword';
  if (/^atk_blunt_smash/.test(n)) return 'hammer';
  if (/^atk_blunt/.test(n)) return 'mace';
  if (/^atk_spear/.test(n)) return 'spear';
  if (/^(shoot_rifle|gk_buttstroke)/.test(n)) return 'rifle';
  if (/^(shoot|gk_aim_down)/.test(n)) return 'pistol';
  if (/^cast/.test(n)) return 'wand';
  if (/^(gk_|act_sword|hx_lunge|hx_smash)/.test(n)) return 'sword';
  return null;
}

export default async ({ page, base, outDir }) => {
  mkdirSync(outDir + '/sheet', { recursive: true });
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const init = await mainEval(page, 'return (' + pageInit.toString() + ')()', 120000);
  if (!init.ok) throw new Error(init.e);
  const { names, meta } = init.r;
  const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
  const sel = only ? names.filter(n => only.includes(n)) : names;
  const out = {}, errs = [];
  const groups = {};
  for (const n of names) (groups[classify(n)] ||= []).push(n);
  for (const nm of sel) {
    const args = { name: nm, sheet: process.env.SKIPSHEET !== '1', pickWeapon: weaponFor(nm) };
    const r = await mainEval(page, 'return (' + pageClip.toString() + ')(' + JSON.stringify(args) + ')', 240000);
    if (!r.ok) { errs.push(nm + ': ' + r.e.split('\n')[0]); continue; }
    const { png, ...m } = r.r;
    if (png) writeFileSync(outDir + '/sheet/' + nm.replace(/[^\w~-]/g, '_') + '.png', Buffer.from(png, 'base64'));
    out[nm] = { group: classify(nm), meta: meta[nm], weapon: args.pickWeapon, ...m };
  }
  writeFileSync(outDir + '/metrics.json', JSON.stringify({ groups, out, errs }, null, 1));
  return { pass: errs.length === 0, total: names.length, measured: Object.keys(out).length, groups: Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, v.length])), errs, base: init.r.base };
};
