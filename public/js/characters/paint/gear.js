// Acessórios (chapéus, óculos, máscaras, colares, brincos, capa, mochila, cinto, relógio), armas
// (na mão, bainha, coldre, costas) e objetos de animação (copo, garrafa, comida, item, magia).
import { app, add3, sc3 } from '../rig.js';
import { clamp, lerp, mix, shade, rgba, deepen, smoothPath, roundedPoly, cylShade, rimLight, outline, norm, tubePath } from './util.js';
import { loftEdges, loftPath, boxOf } from './hair.js';
import { headPath } from './head.js';
import { drawCyberFace, drawCyberTorso } from './cyber.js'; // V7 (U-gente)
import { levelEdges, torsoSurf, torsoOutline, lerp3, hull, armSamples as armSamplesFn, tubeFrom as tubeFromFn } from './body.js';
import { ANIMS } from '../anims.js';
import { paintCloth, metalSheen } from './clothes.js';
import { WEAPON_INFO } from '../catalog.js';
import { HAND_PROPS, paintHandProp } from './handProps.js'; // V8 W2 G6: objetos na mão (copo, bandeja, ferramenta...)
import { drawFairyWings, monsterLook, monsterHoodSide } from './race.js';
import { SERVICE_HATS, drawServiceHat, drawNeckerchief } from './service.js'; // V7 (W1d): gorros de serviço e lenço
import { CLUB_HATS, drawClubHat } from './club.js'; // V7 (W2i, 38): faixa de LED de balada
import { WAR_HATS, WAR_BACKS, WAR_GUNS, WAR_NECKS, WAR_MELEE, drawWarHat, drawWarBack, drawWarGun, drawWarNeck, drawWarMelee } from './war.js'; // V8 P-WAR: + peito e armas corpo a corpo das facções
// V7 (45): capacete, mochila de energia e armas de guerra
import { HEALTH_HATS, drawHealthHat, drawStethoscope, drawArmSling, drawArmCast } from './health.js'; // V7 (W2j, 30): touca cirúrgica, curativo, estetoscópio; W4 (item 30): tipoia, gesso

const DEG = Math.PI / 180;

// ---------------------------------------------------------------- utilidades de cabeça
/** Anel horizontal na cabeça (pseudo-perspectiva leve para abas de chapéu). */
function ring(S, HC, y, rx, rz, { cx = 0, cz = 0, n = 32, lift = null } = {}) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const yy = y + (lift ? lift(a) : 0);
    const p3 = HC.P3(cx + Math.sin(a) * rx, yy, cz + Math.cos(a) * rz);
    const p = S.pr(p3);
    p.y += p.d * 0.22; // vista levemente de cima
    p.a = a;
    pts.push(p);
  }
  return pts;
}
function dome(S, HC, yCut, inf) {
  // calota acima de yCut: contorno inflado + arco frontal visível do anel
  const o = HC.outline(inf, 1, yCut);
  const at = HC.at(yCut);
  const rp = ring(S, HC, yCut, at[1] + inf, (at[2] + at[3]) / 2 + inf, { n: 36 });
  const front = rp.filter(p => p.d >= HC.P3 && true);
  void front;
  const cd = S.pr(HC.c).d;
  const vis = rp.filter(p => p.d >= cd - 0.002).sort((a, b) => a.x - b.x);
  return c => {
    c.beginPath();
    const L = o.L, R = o.R;
    const start = vis.length ? vis[0] : L[L.length - 1];
    c.moveTo(start.x, start.y);
    for (let i = L.length - 1; i >= 0; i--) c.lineTo(L[i].x, L[i].y);
    const lt = L[0], rt = R[0];
    c.bezierCurveTo(lt.x, lt.y - Math.abs(rt.x - lt.x) * 0.32, rt.x, rt.y - Math.abs(rt.x - lt.x) * 0.32, rt.x, rt.y);
    for (const p of R) c.lineTo(p.x, p.y);
    if (vis.length) smoothPath(c, vis.slice().reverse(), false, 0.5, false);
    c.closePath();
  };
}
function polyFill(S, pts, color, m = 'cotton', o = {}) {
  const b = boxOf(pts);
  paintCloth(S, c => { c.beginPath(); roundedPoly(c, pts, true); }, color, m, b, o);
}
function hullFill(S, pts, color, m, o) { polyFill(S, hull(pts), color, m, o); }

// ---------------------------------------------------------------- chapéus
export function drawHat(S, HC, phase) {
  const it = S.r.acc.hat;
  if (!it || it.id === 'none') return;
  const id = it.id, col = it.color;
  const H = HC.H;
  const cd = S.pr(HC.c).d;
  const at = y => HC.at(y);
  const metal = id.startsWith('helmet') || id.startsWith('war_helmet') || WAR_HATS.has(id) || id === 'crown' || id === 'tiara';
  const m = metal ? 'metal' : id === 'straw' ? 'canvas' : id === 'hood' || id === 'hijab' || id === 'turban' ? 'wool' : 'wool';
  if (phase === 'back') {
    // kabuto: shikoro (aba de placas que protege a nuca e os lados) — atrás da cabeça
    if (id === 'kabuto') {
      const rows = [];
      for (let i = 0; i <= 5; i++) { const t = i / 5; const y = lerp(0.14, -0.4, t); const a = at(Math.max(-0.3, y)); rows.push({ x: 0, y, z: -0.12 - t * 0.25, hw: lerp(a[1] + 0.3, 1.55, t), zf: lerp(0.5, 0.2, t), zb: lerp(a[3] + 0.32, 1.5, t) }); }
      const o = loftEdges(S, HC, rows);
      const build = loftPath(o, 0.15);
      paintCloth(S, build, shade(col, -0.05), 'lacquer', boxOf([...o.L, ...o.R]), { seed: 5, after: c => {
        const lace = S.r.clothes.armor?.color2 || '#8e1d22';
        for (let i = 1; i < 5; i++) { const t = i / 5; const yy = lerp(o.L[0].y, o.L[o.L.length - 1].y, t); c.strokeStyle = rgba('#000', 0.5); c.lineWidth = S.px * 1.3; c.beginPath(); c.moveTo(o.L[i].x, yy); c.lineTo(o.R[i].x, yy); c.stroke(); c.strokeStyle = lace; c.lineWidth = Math.max(S.px, 0.002); for (let j = 1; j < 8; j++) { const x = lerp(o.L[i].x, o.R[i].x, j / 8); c.beginPath(); c.moveTo(x, yy - 0.012); c.lineTo(x, yy - 0.002); c.stroke(); } }
      } });
    }
    // partes atrás da cabeça (capuz/hijab caindo nos ombros)
    if (id === 'hood' || id === 'hood_beak' || id === 'hijab') {
      const rows = [];
      for (let i = 0; i <= 7; i++) { const t = i / 7; const y = lerp(0.62, -1.15, t); const a = y > -0.45 ? at(Math.max(-0.5, y)) : [0, 1.25, 0.8, 0.9]; rows.push({ x: 0, y, z: y > -0.45 ? -0.05 : -0.15, hw: (y > -0.45 ? a[1] : lerp(1.1, 1.9, clamp((-0.45 - y) / 0.7, 0, 1))) + 0.42, zf: (y > -0.45 ? a[2] : 1) + 0.35, zb: (y > -0.45 ? a[3] : 1) + 0.45 }); }
      const o = loftEdges(S, HC, rows);
      const build = loftPath(o, 0.3);
      paintCloth(S, build, shade(col, -0.12), m, boxOf([...o.L, ...o.R]), { seed: 4 });
    }
    return;
  }
  // V7 (W1d): gorro de cozinheiro e de padeiro (service.js)
  const brimBehind = pts => pts.filter(p => p.d < cd);
  void brimBehind;
  const drawBrim = (pts, inner = null) => {
    const b = boxOf(pts);
    paintCloth(S, c => { c.beginPath(); smoothPath(c, pts, true, 0.5, true); if (inner) { c.moveTo(inner[0].x, inner[0].y); smoothPath(c, inner, true, 0.5, false); } }, shade(col, -0.05), m, b, { seed: 8 });
  };
  const crown = (rows, color = col) => { const o = loftEdges(S, HC, rows); const build = loftPath(o, 0.05); paintCloth(S, build, color, m, boxOf([...o.L, ...o.R]), { seed: 6 }); return o; };
  const band = (y0, y1, inf, color) => { const a0 = at(y0), a1 = at(y1); const r0 = ring(S, HC, y0, a0[1] + inf, (a0[2] + a0[3]) / 2 + inf), r1 = ring(S, HC, y1, a1[1] + inf, (a1[2] + a1[3]) / 2 + inf); const vis0 = r0.filter(p => p.d >= cd).sort((a, b) => a.x - b.x), vis1 = r1.filter(p => p.d >= cd).sort((a, b) => a.x - b.x); if (vis0.length < 2) return; const pts = [...vis0, ...vis1.reverse()]; const ctx = S.ctx; ctx.beginPath(); smoothPath(ctx, vis0, false, 0.5, true); smoothPath(ctx, vis1, false, 0.5, false); ctx.closePath(); ctx.fillStyle = color; ctx.fill(); ctx.strokeStyle = rgba(deepen(color, 0.6), 0.7); ctx.lineWidth = S.px; ctx.stroke(); void pts; };
  // V7 (W1d): gorro de cozinheiro e de padeiro (service.js); precisa dos auxiliares acima
  if (SERVICE_HATS.has(id)) { drawServiceHat(S, HC, id, col, { crown, band, dome, boxOf, paintCloth }); return; }
  if (HEALTH_HATS.has(id)) { drawHealthHat(S, HC, id, col, { crown, band, dome, boxOf, paintCloth }); return; } // V7 (W2j, 30)
  if (CLUB_HATS.has(id)) { drawClubHat(S, HC, id, col, { band }); return; } // V7 (W2i, 38): faixa de LED de balada
  if (WAR_HATS.has(id)) { drawWarHat(S, HC, id, col, { crown, band }); return; } // V7 (45): capacete de guerra
  switch (id) {
    case 'cap': case 'cap_back': case 'police_cap': {
      const dir = id === 'cap_back' ? -1 : 1;
      const brim = [];
      for (let i = 0; i <= 12; i++) { const a = (-80 + i * 160 / 12) * DEG; const a1 = at(0.22); const rr = 1 + Math.cos(a) * 0.9; brim.push(S.pr(HC.P3(Math.sin(a) * (a1[1] + 0.15) * (1 + 0.1 * Math.cos(a)), 0.2 - Math.cos(a) * 0.05, dir * (Math.cos(a) * (a1[2] + 0.15) * rr)))); }
      const brimP = brim.map(p => ({ x: p.x, y: p.y + p.d * 0.22 }));
      const brimD = S.pr(HC.P3(0, 0.2, dir * 1.6)).d;
      if (brimD < cd) drawBrim(brimP);
      // V7 Rostos 11b (fv 2): quepe segue o crânio (larguras fixas davam uma aba de bico em perfil)
      if (id === 'police_cap' && HC.f?.fv === 2) { const pa = y => HC.at(y); crown([{ y: 0.22, hw: pa(0.22)[1] + 0.1, zf: pa(0.22)[2] + 0.1, zb: pa(0.22)[3] + 0.1 }, { y: 0.42, hw: pa(0.42)[1] + 0.12, zf: pa(0.42)[2] + 0.12, zb: pa(0.42)[3] + 0.12 }, { y: 0.56, hw: pa(0.56)[1] * 0.8 + 0.1, zf: pa(0.56)[2] * 0.8 + 0.1, zb: pa(0.56)[3] * 0.8 + 0.1 }]); band(0.22, 0.3, 0.12, '#14161c'); }
      else if (id === 'police_cap') { crown([{ y: 0.22, hw: 1.08, zf: 1.05, zb: 1.05 }, { y: 0.42, hw: 1.18, zf: 1.15, zb: 1.15 }, { y: 0.56, hw: 1.22, zf: 1.2, zb: 1.2 }]); band(0.22, 0.3, 0.12, '#14161c'); }
      else { const d = dome(S, HC, 0.2, 0.22); paintCloth(S, d, col, 'cotton', boxOf(HC.outline(0.22, 1, 0.2).L.concat(HC.outline(0.22, 1, 0.2).R)), { seed: 2 }); }
      if (brimD >= cd) drawBrim(brimP);
      if (id === 'police_cap' && HC.cos > 0.2) { const p = HC.surf(0, 0.38, 0.35); const ctx = S.ctx; ctx.fillStyle = '#d9b04a'; ctx.beginPath(); ctx.arc(p.x, p.y, H * 0.03, 0, Math.PI * 2); ctx.fill(); }
      if (id === 'cap' && HC.cos > 0.3) { const p = HC.surf(0, 0.36, 0.3); S.ctx.fillStyle = rgba('#f1efe9', 0.8); S.ctx.beginPath(); S.ctx.arc(p.x, p.y, H * 0.025, 0, Math.PI * 2); S.ctx.fill(); }
      break;
    }
    case 'beanie': {
      const o = HC.outline(0.3, 1, 0.12);
      const d = dome(S, HC, 0.12, 0.3);
      paintCloth(S, d, col, 'knit', boxOf([...o.L, ...o.R]), { seed: 3 });
      band(0.12, 0.24, 0.34, shade(col, -0.12));
      break;
    }
    case 'panama': {
      // V7 (C2b): chapéu panamá — aba larga e macia, copa baixa com fita escura
      const a0 = at(0.24);
      const outer = ring(S, HC, 0.24, a0[1] + 0.5, (a0[2] + a0[3]) / 2 + 0.5, { lift: a => Math.pow(Math.abs(Math.sin(a)), 2) * 0.05, n: 40 });
      drawBrim(outer);
      // V7 Rostos 11b (fv 2): copa acompanha o crânio e fecha no topo (antes era um cilindro reto que parecia caixa)
      const pc = HC.f?.fv === 2 ? [{ y: 0.24, hw: a0[1] + 0.1, zf: a0[2] + 0.1, zb: a0[3] + 0.1 }, { y: 0.38, hw: a0[1] + 0.08, zf: a0[2] + 0.08, zb: a0[3] + 0.08 }, { y: 0.46, hw: a0[1] + 0.04, zf: a0[2] + 0.04, zb: a0[3] + 0.04 }, { y: 0.5, hw: a0[1] * 0.5, zf: a0[2] * 0.5, zb: a0[3] * 0.5 }] : [{ y: 0.24, hw: a0[1] + 0.1, zf: a0[2] + 0.1, zb: a0[3] + 0.1 }, { y: 0.4, hw: a0[1] + 0.08, zf: a0[2] + 0.08, zb: a0[3] + 0.08 }, { y: 0.48, hw: a0[1] + 0.05, zf: a0[2] + 0.05, zb: a0[3] + 0.05 }];
      crown(pc, col);
      band(0.24, 0.31, 0.11, '#2a1a10');
      break;
    }
    case 'touca': {
      // V7 (C2b): touca de lã — cobre a cabeça até a testa, com faixa ribana na base
      const o = HC.outline(0.34, 1, 0.1);
      paintCloth(S, dome(S, HC, 0.1, 0.34), col, 'knit', boxOf([...o.L, ...o.R]), { seed: 3 });
      band(0.1, 0.2, 0.36, shade(col, -0.2));
      break;
    }
    case 'bandana': case 'headband': {
      if (id === 'bandana') { const d = dome(S, HC, 0.2, 0.1); const o = HC.outline(0.1, 1, 0.2); paintCloth(S, d, col, 'cotton', boxOf([...o.L, ...o.R]), { seed: 3 }); }
      else band(0.24, 0.33, 0.08, col);
      if (HC.cos < 0.6) { const k = S.pr(HC.P3(0, 0.22, -1.1)); const ctx = S.ctx; ctx.fillStyle = col; for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(k.x + s * 0.008, k.y + 0.012, 0.006, 0.016, s * 0.4, 0, Math.PI * 2); ctx.fill(); } }
      break;
    }
    case 'fedora': case 'cowboy': case 'straw': case 'bucket': case 'tophat': case 'wizard': case 'witch': {
      const y0 = id === 'tophat' ? 0.3 : id === 'bucket' ? 0.2 : 0.26;
      const a0 = at(y0);
      const w = { fedora: 0.6, cowboy: 0.95, straw: 1.1, bucket: 0.45, tophat: 0.38, wizard: 0.75, witch: 1.0 }[id];
      const lift = id === 'cowboy' ? a => Math.pow(Math.abs(Math.sin(a)), 2) * 0.16 : id === 'bucket' ? () => -0.1 : null;
      const outer = ring(S, HC, y0, a0[1] + w, (a0[2] + a0[3]) / 2 + w, { lift, n: 40 });
      const inner = ring(S, HC, y0, a0[1] + 0.12, (a0[2] + a0[3]) / 2 + 0.12, { n: 40 });
      const hide = HC.cos < -2;
      void hide;
      // aba atrás, copa, aba da frente
      const backHalf = outer.filter(p => p.d < cd);
      drawBrim(outer);
      let rows;
      if (id === 'tophat') rows = [{ y: y0, hw: a0[1] + 0.12, zf: a0[2] + 0.12, zb: a0[3] + 0.12 }, { y: 0.8, hw: a0[1] + 0.1, zf: a0[2] + 0.1, zb: a0[3] + 0.1 }, { y: 1.2, hw: a0[1] + 0.16, zf: a0[2] + 0.16, zb: a0[3] + 0.16 }];
      else if (id === 'wizard' || id === 'witch') { rows = []; const tip = id === 'witch' ? 1.75 : 1.6; for (let i = 0; i <= 8; i++) { const t = i / 8; rows.push({ x: t * t * t * (id === 'witch' ? 0.9 : 0.5), y: lerp(y0, tip, t), z: -t * t * 0.4, hw: lerp(a0[1] + 0.12, 0.04, Math.pow(t, 0.8)), zf: lerp(a0[2] + 0.12, 0.04, Math.pow(t, 0.8)), zb: lerp(a0[3] + 0.12, 0.04, Math.pow(t, 0.8)) }); } }
      else if (id === 'bucket') rows = [{ y: y0, hw: a0[1] + 0.2, zf: a0[2] + 0.2, zb: a0[3] + 0.2 }, { y: 0.5, hw: a0[1] + 0.05, zf: a0[2] + 0.05, zb: a0[3] + 0.05 }, { y: 0.62, hw: 0.6, zf: 0.6, zb: 0.6 }];
      else rows = [{ y: y0, hw: a0[1] + 0.12, zf: a0[2] + 0.12, zb: a0[3] + 0.12 }, { y: id === 'straw' ? 0.52 : 0.6, hw: a0[1] + 0.06, zf: a0[2] + 0.06, zb: a0[3] + 0.06 }, { y: id === 'straw' ? 0.62 : id === 'cowboy' ? 0.82 : 0.74, hw: a0[1] - 0.12, zf: a0[2] - 0.15, zb: a0[3] - 0.1 }];
      crown(rows);
      if (id === 'fedora' || id === 'tophat' || id === 'cowboy') band(y0 + 0.01, y0 + 0.09, 0.13, id === 'cowboy' ? '#3a2418' : '#14161c');
      if (id === 'wizard' && S.detail > 0) { const p = S.pr(HC.P3(0.2, 0.8, 0.7)); const ctx = S.ctx; ctx.fillStyle = '#e7d36a'; for (const [dx, dy] of [[0, 0], [0.02, -0.03], [-0.015, -0.05]]) { ctx.beginPath(); ctx.arc(p.x + dx, p.y + dy, 0.004, 0, Math.PI * 2); ctx.fill(); } }
      void backHalf; void inner;
      break;
    }
    case 'beret': {
      const p = S.pr(HC.P3(0.25, 0.44, -0.05));
      const ctx = S.ctx;
      const rx = HC.W * 0.6, ry = H * 0.17;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(-0.25 * (HC.cos >= 0 ? 1 : -1));
      paintCloth(S, c => { c.beginPath(); c.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); }, col, 'wool', { x0: -rx, x1: rx, y0: -ry, y1: ry }, { seed: 2 });
      ctx.fillStyle = col; ctx.fillRect(-0.002, -ry - 0.006, 0.004, 0.008);
      ctx.restore();
      break;
    }
    case 'hood': case 'hood_beak': case 'hijab': {
      // frente do capuz: contorno inflado com abertura do rosto (par-ímpar)
      const inf = id === 'hijab' ? 0.18 : id === 'hood_beak' ? 0.3 : 0.42;
      const o = HC.outline(inf, 1, -0.55);
      const ctx = S.ctx;
      const open = [];
      if (HC.cos > 0.05) for (let i = 0; i <= 20; i++) { const t = -Math.PI + i / 20 * Math.PI * 2; open.push(HC.surf(Math.sin(t) * (id === 'hijab' ? 0.86 : 0.8), 0.0 + Math.cos(t) * (id === 'hijab' ? 0.44 : 0.4) - (Math.cos(t) < 0 ? 0.08 : 0), 0.08)); }
      const build = c => {
        c.beginPath();
        c.moveTo(o.L[0].x, o.L[0].y); smoothPath(c, o.L, false, 0.5, false);
        const lb = o.L[o.L.length - 1], rb = o.R[o.R.length - 1];
        c.quadraticCurveTo((lb.x + rb.x) / 2, lb.y + 0.03, rb.x, rb.y);
        smoothPath(c, o.R.slice().reverse(), false, 0.5, false);
        c.bezierCurveTo(o.R[0].x, o.R[0].y - 0.04, o.L[0].x, o.L[0].y - 0.04, o.L[0].x, o.L[0].y);
        c.closePath();
        if (open.length) { c.moveTo(open[0].x, open[0].y); smoothPath(c, open, true, 0.5, false); }
      };
      const b = boxOf([...o.L, ...o.R]);
      build(ctx); ctx.fillStyle = col; ctx.fill('evenodd');
      ctx.save(); ctx.clip('evenodd');
      cylShade(ctx, S, { x: (b.x0 + b.x1) / 2, y: b.y0 }, { x: (b.x0 + b.x1) / 2, y: b.y1 }, (b.x1 - b.x0) / 2, { k: 1.1 });
      build(ctx); rimLight(ctx, S, b.x0, b.x1, S.rimW);
      ctx.restore();
      build(ctx); outline(ctx, S, col);
      // sombra do capuz no rosto
      if (open.length && id !== 'hijab') { ctx.save(); ctx.beginPath(); smoothPath(ctx, open, true, 0.5, true); ctx.clip(); ctx.strokeStyle = rgba('#000', 0.45); ctx.lineWidth = H * 0.12; ctx.beginPath(); smoothPath(ctx, open, true, 0.5, true); ctx.stroke(); ctx.restore(); }
      // V7 (46): capuz de assassino — "bico de águia" descendo sobre a testa e sombra forte embaixo dele
      if (id === 'hood_beak' && HC.cos > -0.2) {
        const tip = HC.surf(0, 0.06, 0.34), l = HC.surf(-0.62, 0.34, 0.2), r = HC.surf(0.62, 0.34, 0.2), t = HC.surf(0, 0.5, 0.3);
        if (HC.cos > 0.05) { ctx.save(); ctx.beginPath(); smoothPath(ctx, open, true, 0.5, true); ctx.clip(); ctx.fillStyle = rgba('#000', 0.38); ctx.beginPath(); ctx.moveTo(l.x, l.y); ctx.quadraticCurveTo(tip.x, tip.y + H * 0.2, r.x, r.y); ctx.lineTo(r.x, r.y - H * 0.3); ctx.lineTo(l.x, l.y - H * 0.3); ctx.closePath(); ctx.fill(); ctx.restore(); }
        const beak = c => { c.beginPath(); c.moveTo(l.x, l.y); c.quadraticCurveTo(lerp(l.x, tip.x, 0.6), lerp(l.y, tip.y, 0.75), tip.x, tip.y); c.quadraticCurveTo(lerp(r.x, tip.x, 0.6), lerp(r.y, tip.y, 0.75), r.x, r.y); c.quadraticCurveTo(t.x, t.y - H * 0.05, l.x, l.y); c.closePath(); };
        const bb = boxOf([tip, l, r, t]);
        paintCloth(S, beak, col, m, bb, { seed: 9 });
      }
      if (id === 'hood') monsterHoodSide(S, HC, o); // V9 (F3C-7): de lado o capuz do monstro mostra o escuro com o olho
      break;
    }
    case 'turban': {
      const o = HC.outline(0.5, 1, 0.02);
      const d = dome(S, HC, 0.02, 0.5);
      paintCloth(S, d, col, 'silk', boxOf([...o.L, ...o.R]), { seed: 4, after: c => { c.strokeStyle = rgba(deepen(col, 0.5), 0.5); c.lineWidth = S.px * 1.4; const b = boxOf([...o.L, ...o.R]); for (let k = 1; k < 5; k++) { const y = lerp(b.y0, b.y1, k / 5); c.beginPath(); c.moveTo(b.x0, y + 0.01); c.quadraticCurveTo((b.x0 + b.x1) / 2, y - 0.012 * (k % 2 ? 1 : -1), b.x1, y - 0.01); c.stroke(); } } });
      if (HC.cos > 0.3) { const p = HC.surf(0, 0.35, 0.55); S.ctx.fillStyle = '#c0384a'; S.ctx.beginPath(); S.ctx.arc(p.x, p.y, H * 0.035, 0, Math.PI * 2); S.ctx.fill(); }
      break;
    }
    case 'helmet_knight': case 'helmet_open': case 'helmet_viking': case 'helmet_tactical': {
      const full = id === 'helmet_knight';
      // V7 Rostos 11b (fv 2): elmos abertos descem até a nuca (antes havia fresta entre a borda e o pescoço)
      const yCut = full ? -0.52 : id === 'helmet_tactical' ? 0.06 : (HC.f?.fv === 2 ? -0.12 : 0.0);
      const inf = id === 'helmet_tactical' ? 0.32 : 0.26;
      const o = HC.outline(inf, 1, yCut);
      // V7 Rostos 11b (fv 2): elmo de cavaleiro em anéis que seguem o crânio (antes headPath virava cúpula solta à frente em perfil)
      const build = full ? (HC.f?.fv === 2 ? loftPath(loftEdges(S, HC, [-0.56, -0.42, -0.22, 0, 0.2, 0.38, 0.5, 0.6].map(y => { const a = HC.at(Math.max(y, -0.5)), k = y > 0.5 ? 0.78 : 1; return { y, hw: (a[1] + inf) * k, zf: (a[2] + inf) * k, zb: (a[3] + inf) * k }; })), 0.05) : headPath(HC, inf)) : dome(S, HC, yCut, inf);
      const b = boxOf([...o.L, ...o.R]);
      paintCloth(S, build, col, id === 'helmet_tactical' ? 'canvas' : 'metal', b, { seed: 4, after: c => {
        if (full && HC.cos > 0.05) {
          // viseira (fenda dos olhos) e respiros
          const L = HC.surf(-0.8, 0.02, inf), R = HC.surf(0.8, 0.02, inf), M = HC.surf(0, 0.0, inf + 0.05);
          c.strokeStyle = '#08080a'; c.lineWidth = H * 0.06; c.lineCap = 'round';
          c.beginPath(); c.moveTo(L.x, L.y); c.quadraticCurveTo(M.x, M.y + 0.003, R.x, R.y); c.stroke();
          c.fillStyle = '#08080a';
          for (let k = -2; k <= 2; k++) for (const yy of [-0.24, -0.32]) { const p = HC.surf(k * 0.12, yy, inf + 0.04); if (p.vis > 0.2) { c.beginPath(); c.arc(p.x, p.y, H * 0.012, 0, Math.PI * 2); c.fill(); } }
          const t = HC.surf(0, 0.5, inf), bt = HC.surf(0, -0.4, inf + 0.05); c.strokeStyle = rgba(shade(col, 0.4), 0.6); c.lineWidth = S.px * 1.4; c.beginPath(); c.moveTo(t.x, t.y); c.lineTo(M.x, M.y); c.moveTo(M.x, M.y + H * 0.04); c.lineTo(bt.x, bt.y); c.stroke();
        }
      } });
      if (id === 'helmet_open' && HC.cos > 0.1) { const a = HC.surf(0, 0.12, inf), b2 = HC.surf(0, -0.14, 0.32); const ctx = S.ctx; ctx.strokeStyle = col; ctx.lineWidth = H * 0.06; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b2.x, b2.y); ctx.stroke(); }
      band(yCut + 0.02, yCut + 0.08, inf + 0.03, shade(col, -0.2));
      if (id === 'helmet_viking') for (const s of [-1, 1]) {
        const pts = [[s * 0.95, 0.25, 0], [s * 1.35, 0.42, 0.1], [s * 1.55, 0.75, 0.15], [s * 1.45, 1.05, 0.1]].map(([x, y, z]) => S.pr(HC.P3(x, y, z)));
        const tp = pts.map((p, i) => ({ x: p.x, y: p.y, l: H * 0.075 * (1 - i / 3.6), r: H * 0.075 * (1 - i / 3.6) }));
        const ctx = S.ctx; tubePath(ctx, tp); ctx.fillStyle = '#e8dcc0'; ctx.fill(); ctx.save(); ctx.clip(); for (let i = 0; i < tp.length - 1; i++) cylShade(ctx, S, tp[i], tp[i + 1], tp[i].l, { gloss: 0.4 }); ctx.restore(); tubePath(ctx, tp); outline(ctx, S, '#e8dcc0');
      }
      break;
    }
    case 'kabuto': {
      // tigela (hachi) laqueada com nervuras, aba virada nas têmporas (fukigaeshi), chifres dourados (kuwagata)
      const inf = 0.24, yCut = 0.1;
      const o = HC.outline(inf, 1, yCut);
      const d = dome(S, HC, yCut, inf);
      paintCloth(S, d, col, 'lacquer', boxOf([...o.L, ...o.R]), { seed: 4, after: c => {
        c.strokeStyle = rgba('#000', 0.35); c.lineWidth = S.px * 1.1;
        for (let k = -4; k <= 4; k++) { const pts = []; for (let i = 0; i <= 6; i++) { const y = lerp(0.52, yCut + 0.02, i / 6), a = at(y); pts.push(HC.surf(k * 0.21 * a[1], y, inf)); } if (pts.every(p => p.vis < 0)) continue; c.beginPath(); smoothPath(c, pts, false, 0.5, true); c.stroke(); }
      } });
      band(yCut - 0.02, yCut + 0.05, inf + 0.03, shade(col, -0.25));
      for (const s of [-1, 1]) {
        const base = HC.surf(s * 0.92, yCut, inf + 0.05);
        if (base.vis < -0.3) continue;
        const pts = [HC.P(s * 0.85, yCut + 0.02, 0.55), HC.P(s * 1.35, yCut + 0.12, 0.35), HC.P(s * 1.42, yCut - 0.12, 0.25), HC.P(s * 0.95, yCut - 0.1, 0.45)];
        polyFill(S, pts, shade(col, 0.05), 'lacquer', { seed: 7 });
      }
      if (HC.cos > -0.3) {
        const gold = '#d9b04a';
        for (const s of [-1, 1]) {
          // V7 face5 (fv 2): a base do chifre assenta na frente real do crânio (antes z fixo 1,02 ficava no ar)
          const zf = y => HC.f?.fv === 2 ? Math.max(0.2, HC.at(y)[2]) + 0.04 : null;
          const z1 = zf(0.3) ?? 1.02, z2 = zf(0.55) ?? 1.08, z3 = zf(0.48) ?? 1.0;
          const pts = [HC.P(s * 0.08, 0.3, z1), HC.P(s * 0.4, 0.55, z2), HC.P(s * 0.62, 0.95, 1.0), HC.P(s * 0.7, 1.15, 0.92), HC.P(s * 0.55, 0.9, 0.98), HC.P(s * 0.28, 0.48, z3)];
          const ctx = S.ctx; ctx.beginPath(); roundedPoly(ctx, pts, true); ctx.fillStyle = gold; ctx.fill();
          ctx.save(); ctx.clip(); metalSheen(S, boxOf(pts), gold); ctx.restore(); outline(ctx, S, gold, 0.8);
        }
        const m = HC.P(0, 0.3, 1.06); const ctx = S.ctx; ctx.fillStyle = '#d9b04a'; ctx.beginPath(); ctx.arc(m.x, m.y, H * 0.05, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case 'jingasa': {
      // chapéu cônico raso (palha laqueada)
      const y0 = 0.3, a0 = at(y0);
      const rim = ring(S, HC, y0 - 0.02, a0[1] + 0.95, (a0[2] + a0[3]) / 2 + 0.95, { n: 36, lift: a => -0.04 });
      const apex = S.pr(HC.P3(0, 0.62, 0));
      const pts = hull([...rim, apex]);
      polyFill(S, pts, col, 'canvas', { seed: 9, after: c => { c.strokeStyle = rgba(deepen(col, 0.5), 0.45); c.lineWidth = S.px; for (let i = 0; i < rim.length; i += 3) { const r = rim[i]; c.beginPath(); c.moveTo(apex.x, apex.y); c.lineTo(r.x, r.y); c.stroke(); } } });
      break;
    }
    case 'hachimaki': {
      band(0.24, 0.33, 0.06, col);
      if (HC.cos > -0.2) { const p = HC.surf(0, 0.285, 0.08); const ctx = S.ctx; if (p.vis > 0.3) { ctx.fillStyle = '#c0352d'; ctx.beginPath(); ctx.arc(p.x, p.y, H * 0.025, 0, Math.PI * 2); ctx.fill(); } }
      if (HC.cos < 0.6) { const k = S.pr(HC.P3(0, 0.28, -1.08)); const ctx = S.ctx; ctx.strokeStyle = col; ctx.lineWidth = H * 0.035; ctx.lineCap = 'round'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(k.x, k.y); ctx.quadraticCurveTo(k.x + s * 0.015, k.y + 0.03, k.x + s * 0.01 + (S.hairSwing || 0) * 0.02, k.y + 0.07); ctx.stroke(); } }
      break;
    }
    case 'crown': case 'tiara': {
      const y0 = id === 'crown' ? 0.3 : 0.28;
      const a0 = at(y0);
      const rr = ring(S, HC, y0, a0[1] + 0.12, (a0[2] + a0[3]) / 2 + 0.12, { n: 30 });
      const front = rr.filter(p => p.d >= cd - 0.004).sort((a, b) => a.x - b.x);
      if (front.length < 2) break;
      const hgt = id === 'crown' ? H * 0.16 : H * 0.07;
      const ctx = S.ctx;
      ctx.beginPath();
      ctx.moveTo(front[0].x, front[0].y);
      for (let i = 0; i < front.length; i++) { const p = front[i]; ctx.lineTo(p.x, p.y - (id === 'crown' ? (i % 3 === 1 ? hgt : hgt * 0.45) : (i === Math.floor(front.length / 2) ? hgt * 1.8 : hgt))); }
      for (let i = front.length - 1; i >= 0; i--) ctx.lineTo(front[i].x, front[i].y + H * 0.025);
      ctx.closePath();
      ctx.fillStyle = col; ctx.fill();
      ctx.save(); ctx.clip(); metalSheen(S, boxOf(front.map(p => ({ x: p.x, y: p.y - hgt }))).x0 !== undefined ? { ...boxOf(front), y0: boxOf(front).y0 - hgt } : boxOf(front), col); ctx.restore();
      outline(ctx, S, col, 0.8);
      ctx.fillStyle = '#c0384a';
      for (let i = 1; i < front.length; i += 3) { const p = front[i]; ctx.beginPath(); ctx.arc(p.x, p.y - H * 0.01, H * 0.018, 0, Math.PI * 2); ctx.fill(); }
      break;
    }
    default: break;
  }
}

// ---------------------------------------------------------------- óculos
export function drawGlasses(S, HC) {
  const it = S.r.acc.glasses;
  if (!it || it.id === 'none' || HC.cos < -0.1) return;
  const id = it.id, col = it.color;
  const ctx = S.ctx;
  const ex = 0.4 + (S.r.face.eyeSpacing - 0.5) * 0.12;
  const H = HC.H, W = HC.W;
  const lens = { round: [0.25, 0.25, 1], rect: [0.3, 0.19, 0.25], cateye: [0.29, 0.2, 0.35], aviator: [0.3, 0.24, 0.6], sunglasses: [0.32, 0.2, 0.3], monocle: [0.24, 0.24, 1], goggles: [0.32, 0.27, 0.9], visor: [0, 0, 0] }[id];
  const dark = id === 'sunglasses' || id === 'aviator' || id === 'visor';
  const centers = [];
  for (const s of [-1, 1]) {
    if (id === 'monocle' && s > 0) continue;
    const p = HC.surf(s * ex, 0.0, 0.22);
    const fx = HC.fx(s * ex, 0);
    centers.push({ s, p, fx });
  }
  if (id === 'cyber_visor') {
    // visor envolvente de luz (faixa que brilha de orelha a orelha)
    const pts = [-1.02, -0.7, -0.35, 0, 0.35, 0.7, 1.02].map(x => HC.surf(x, 0.03, 0.26));
    const vis = pts.filter(p => p.vis > -0.1);
    if (vis.length < 2) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#14161c'; ctx.lineWidth = H * 0.17; ctx.beginPath(); smoothPath(ctx, vis, false, 0.5, true); ctx.stroke();
    ctx.shadowColor = col; ctx.shadowBlur = Math.max(2, S.pxInv * 0.01);
    ctx.strokeStyle = rgba(col, 0.95); ctx.lineWidth = H * 0.09; ctx.beginPath(); smoothPath(ctx, vis, false, 0.5, true); ctx.stroke();
    ctx.shadowBlur = 0; ctx.strokeStyle = rgba('#ffffff', 0.6); ctx.lineWidth = H * 0.02; ctx.beginPath(); smoothPath(ctx, vis.map(p => ({ x: p.x, y: p.y - H * 0.02 })), false, 0.5, true); ctx.stroke();
    ctx.restore();
    return;
  }
  if (id === 'hud_monocle') {
    const ex2 = 0.4 + (S.r.face.eyeSpacing - 0.5) * 0.12;
    const p = HC.surf(-ex2, 0.0, 0.24), ear = S.pr(HC.P3(-1.0, 0.0, -0.1));
    if (p.vis > 0.05) {
      const fx = Math.max(0.3, Math.abs(HC.fx(-ex2, 0)));
      ctx.save();
      ctx.fillStyle = rgba(col, 0.32); ctx.strokeStyle = '#2e3038'; ctx.lineWidth = H * 0.025;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, W / 2 * 0.28 * fx, H * 0.11, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.shadowColor = col; ctx.shadowBlur = Math.max(2, S.pxInv * 0.008);
      ctx.strokeStyle = col; ctx.lineWidth = H * 0.01;
      ctx.beginPath(); ctx.moveTo(p.x - W * 0.05 * fx, p.y); ctx.lineTo(p.x + W * 0.05 * fx, p.y); ctx.moveTo(p.x, p.y - H * 0.05); ctx.lineTo(p.x, p.y + H * 0.05); ctx.stroke();
      ctx.restore();
    }
    ctx.strokeStyle = '#2e3038'; ctx.lineWidth = Math.max(S.px * 1.4, H * 0.03);
    if (p.vis > 0.05 || HC.sin < 0) { ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(ear.x, ear.y); ctx.stroke(); }
    return;
  }
  if (id === 'visor') {
    const L = HC.surf(-0.95, 0.02, 0.25), R = HC.surf(0.95, 0.02, 0.25), M = HC.surf(0, 0.02, 0.3);
    ctx.strokeStyle = rgba(col, 0.92); ctx.lineWidth = H * 0.13; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(L.x, L.y); ctx.quadraticCurveTo(M.x, M.y, R.x, R.y); ctx.stroke();
    ctx.strokeStyle = rgba('#ffffff', 0.35); ctx.lineWidth = H * 0.02; ctx.beginPath(); ctx.moveTo(L.x, L.y - H * 0.03); ctx.quadraticCurveTo(M.x, M.y - H * 0.03, R.x, R.y - H * 0.03); ctx.stroke();
    return;
  }
  for (const { s, p, fx } of centers) {
    if (p.vis < 0.05 || Math.abs(fx) < 0.1) continue;
    const rx = W / 2 * lens[0] * Math.abs(fx), ry = H * lens[1] * 0.5;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate((HC.rollAng || 0) * (HC.axs < 0 ? 0 : 1)); // V8 P-BODY: lado e rolagem estáveis no perfil (HC.axs/rollAng do P-FACE)
    ctx.beginPath();
    if (lens[2] >= 0.9) ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    else { const r = Math.min(rx, ry) * lens[2] * 2; roundRectPath(ctx, -rx, -ry * (id === 'cateye' ? 0.8 : 1), rx * 2, ry * 2, r); }
    ctx.fillStyle = dark ? rgba('#0c0c10', 0.88) : rgba('#cfe6ff', 0.14);
    ctx.fill();
    ctx.strokeStyle = col; ctx.lineWidth = Math.max(S.px * 1.1, H * (id === 'goggles' ? 0.03 : 0.014)); ctx.stroke();
    ctx.strokeStyle = rgba('#ffffff', dark ? 0.35 : 0.5); ctx.lineWidth = Math.max(S.px * 0.7, H * 0.008);
    ctx.beginPath(); ctx.moveTo(-rx * 0.5, -ry * 0.1); ctx.lineTo(-rx * 0.1, -ry * 0.6); ctx.stroke();
    ctx.restore();
    void s;
  }
  // ponte e hastes
  ctx.strokeStyle = col; ctx.lineWidth = Math.max(S.px, H * 0.012);
  if (centers.length === 2 && id !== 'goggles') { const a = HC.surf(-ex + 0.22, 0.03, 0.24), b = HC.surf(ex - 0.22, 0.03, 0.24); if (a.vis > 0 || b.vis > 0) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo((a.x + b.x) / 2, a.y - H * 0.02, b.x, b.y); ctx.stroke(); } }
  for (const s of [-1, 1]) {
    if (Math.abs(HC.sin) < 0.25) continue;
    if (Math.sign(HC.sin) !== s) continue;
    const a = HC.surf(s * (ex + 0.28), 0.03, 0.18), b = S.pr(HC.P3(s * 0.98, 0.0, -0.15));
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  if (id === 'goggles') { const L = HC.outline(0.06, 0.06, -0.02); ctx.strokeStyle = shade(col, -0.2); ctx.lineWidth = H * 0.05; if (L.L.length) { ctx.beginPath(); ctx.moveTo(L.L[0].x, L.L[0].y); ctx.lineTo(centers[0]?.p.x ?? L.L[0].x, centers[0]?.p.y ?? L.L[0].y); ctx.moveTo(L.R[0].x, L.R[0].y); ctx.lineTo(centers[centers.length - 1]?.p.x ?? L.R[0].x, centers[centers.length - 1]?.p.y ?? L.R[0].y); ctx.stroke(); } }
  if (id === 'monocle' && centers[0]) { const p = centers[0].p; ctx.strokeStyle = rgba(col, 0.8); ctx.lineWidth = S.px; ctx.beginPath(); ctx.moveTo(p.x, p.y + H * 0.12); ctx.quadraticCurveTo(p.x - 0.01, p.y + H * 0.5, p.x + 0.01, p.y + H * 0.8); ctx.stroke(); }
}
function roundRectPath(ctx, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

// ---------------------------------------------------------------- máscaras
export function drawMask(S, HC) {
  const it = S.r.acc.mask;
  if (!it || it.id === 'none' || HC.cos < -0.35) return;
  const id = it.id, col = it.color;
  const ctx = S.ctx;
  const H = HC.H;
  const surfRow = (y, z, xs) => xs.map(x => HC.surf(x, y, z));
  if (id === 'eyepatch_r' || id === 'eyepatch_l') {
    const s = id === 'eyepatch_r' ? -1 : 1;
    const ex = 0.4 + (S.r.face.eyeSpacing - 0.5) * 0.12;
    const p = HC.surf(s * ex, 0.0, 0.08);
    // tira
    const a = HC.surf(-s * 0.9, 0.22, 0.04), b = HC.surf(s * 0.98, -0.08, 0.04);
    ctx.strokeStyle = col; ctx.lineWidth = Math.max(S.px, H * 0.016);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(p.x, p.y - H * 0.05, b.x, b.y); ctx.stroke();
    if (p.vis > 0.05) { const fx = Math.abs(HC.fx(s * ex, 0)); ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(p.x, p.y, HC.W / 2 * 0.27 * fx, H * 0.075, 0, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = rgba('#ffffff', 0.15); ctx.lineWidth = S.px; ctx.stroke(); }
    return;
  }
  if (id === 'domino') {
    const top = surfRow(0.1, 0.06, [-0.95, -0.5, 0, 0.5, 0.95]), bot = surfRow(-0.1, 0.06, [0.9, 0.5, 0, -0.5, -0.9]);
    const ex = 0.4;
    const holes = [-1, 1].map(s => HC.surf(s * ex, 0.0, 0.07));
    ctx.beginPath(); smoothPath(ctx, [...top, ...bot], true, 0.4, true);
    for (const h of holes) { if (h.vis < 0.1) continue; ctx.moveTo(h.x + HC.W * 0.08, h.y); ctx.ellipse(h.x, h.y, HC.W * 0.08 * Math.abs(HC.fx(0.4, 0)), H * 0.035, 0, 0, Math.PI * 2); }
    ctx.fillStyle = col; ctx.fill('evenodd'); outline(ctx, S, col);
    return;
  }
  if (id === 'oni' || id === 'kitsune' || id === 'led_mask' || id === 'menpo' || id === 'respirator') { themedMask(S, HC, id, col); return; }
  let pts;
  if (id === 'bandana' || id === 'medical' || id === 'ninja' || id === 'gas') {
    const top = id === 'ninja' ? -0.04 : -0.1;
    pts = [...surfRow(top, 0.12, [-1.0, -0.6, -0.2, 0.2, 0.6, 1.0]), HC.surf(0.92, -0.32, 0.08), HC.surf(0.55, -0.5, 0.08)];
    if (id === 'bandana') pts.push(S.pr(add3(HC.P3(0, -0.85, 0.75), [0, 0, 0])));
    else pts.push(HC.surf(0, -0.56, 0.1));
    pts.push(HC.surf(-0.55, -0.5, 0.08), HC.surf(-0.92, -0.32, 0.08));
  } else if (id === 'skull' || id === 'hockey') {
    pts = [...surfRow(0.36, 0.06, [-0.85, -0.4, 0, 0.4, 0.85]), HC.surf(0.95, 0.0, 0.05), HC.surf(0.7, -0.38, 0.06), HC.surf(0, -0.56, 0.08), HC.surf(-0.7, -0.38, 0.06), HC.surf(-0.95, 0.0, 0.05)];
  } else if (id === 'plague') {
    pts = [...surfRow(0.3, 0.06, [-0.9, -0.4, 0, 0.4, 0.9]), HC.surf(0.95, -0.2, 0.05), HC.surf(0.5, -0.52, 0.06), HC.surf(-0.5, -0.52, 0.06), HC.surf(-0.95, -0.2, 0.05)];
  }
  if (!pts) return;
  const m = id === 'skull' || id === 'hockey' ? 'leather_hard' : id === 'gas' || id === 'plague' ? 'leather' : 'cotton';
  if (id !== 'bandana') { ctx.save(); headPath(HC, 0.06)(ctx); ctx.clip(); }
  hullFill(S, pts, col, m, { seed: 3 });
  if (id !== 'bandana') ctx.restore();
  if (id === 'ninja') { const back = HC.outline(0.06, 1, -0.5); if (HC.cos < 0.9) hullFill(S, [...back.L, ...back.R].filter(p => p.y < HC.surf(0, 0.0).y - 0.01 || HC.cos < 0), col, 'cotton'); }
  const eyes = [-1, 1].map(s => HC.surf(s * 0.4, 0.0, 0.1));
  if (id === 'skull' || id === 'hockey' || id === 'plague' || id === 'gas') {
    for (const e of eyes) { if (e.vis < 0.1) continue; ctx.fillStyle = id === 'gas' || id === 'plague' ? rgba('#2a3a40', 0.95) : '#0a0808'; ctx.beginPath(); ctx.ellipse(e.x, e.y, HC.W * (id === 'skull' ? 0.12 : 0.09) * Math.abs(HC.fx(0.4, 0)), H * (id === 'skull' ? 0.08 : 0.06), 0, 0, Math.PI * 2); ctx.fill(); if (id === 'gas' || id === 'plague') { ctx.strokeStyle = '#6d737c'; ctx.lineWidth = S.px * 1.5; ctx.stroke(); ctx.fillStyle = rgba('#ffffff', 0.4); ctx.beginPath(); ctx.arc(e.x - 0.002, e.y - 0.003, H * 0.012, 0, Math.PI * 2); ctx.fill(); } }
  }
  if (id === 'skull' && HC.cos > 0.2) { const n = HC.surf(0, -0.16, 0.12); ctx.fillStyle = '#0a0808'; ctx.beginPath(); ctx.moveTo(n.x, n.y - H * 0.04); ctx.lineTo(n.x + H * 0.025, n.y + H * 0.02); ctx.lineTo(n.x - H * 0.025, n.y + H * 0.02); ctx.closePath(); ctx.fill(); ctx.strokeStyle = '#0a0808'; ctx.lineWidth = S.px; const mL = HC.surf(-0.35, -0.36, 0.1), mR = HC.surf(0.35, -0.36, 0.1); ctx.beginPath(); ctx.moveTo(mL.x, mL.y); ctx.lineTo(mR.x, mR.y); ctx.stroke(); for (let k = -3; k <= 3; k++) { const p = HC.surf(k * 0.1, -0.36, 0.1); ctx.beginPath(); ctx.moveTo(p.x, p.y - H * 0.03); ctx.lineTo(p.x, p.y + H * 0.03); ctx.stroke(); } }
  if (id === 'hockey' && HC.cos > 0.2) { ctx.fillStyle = '#14161c'; for (let i = 0; i < 9; i++) { const p = HC.surf(-0.4 + (i % 3) * 0.4, -0.22 - Math.floor(i / 3) * 0.1, 0.1); ctx.beginPath(); ctx.arc(p.x, p.y, H * 0.012, 0, Math.PI * 2); ctx.fill(); } ctx.strokeStyle = '#c0384a'; ctx.lineWidth = S.px * 1.4; for (const s of [-1, 1]) { const a = HC.surf(s * 0.2, 0.25, 0.1), b = HC.surf(s * 0.55, 0.15, 0.1); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); } }
  if (id === 'medical' && HC.cos > 0.1) { ctx.strokeStyle = rgba(deepen(col, 0.4), 0.6); ctx.lineWidth = S.px; for (const y of [-0.22, -0.3, -0.38]) { const a = HC.surf(-0.7, y, 0.12), b = HC.surf(0.7, y, 0.12); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); } }
  if (id === 'gas') { const f = HC.surf(0, -0.36, 0.55); const r = H * 0.1; ctx.fillStyle = '#3a3d44'; ctx.beginPath(); ctx.arc(f.x, f.y, r, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#6d737c'; ctx.lineWidth = S.px * 1.2; ctx.stroke(); ctx.beginPath(); ctx.arc(f.x, f.y, r * 0.55, 0, Math.PI * 2); ctx.stroke(); }
  if (id === 'plague') {
    const base = [HC.P3(-0.3, -0.12, 1.0), HC.P3(0.3, -0.12, 1.0), HC.P3(0, 0.0, 1.05), HC.P3(0, -0.36, 1.0)];
    const tip = HC.P3(0, -0.55, 3.6);
    hullFill(S, [...base.map(p => S.pr(p)), S.pr(tip)], col, 'leather', { seed: 7 });
  }
}

/** Máscaras temáticas: oni, kitsune, menpō (samurai), respirador e máscara de LED (cyberpunk). */
function themedMask(S, HC, id, col) {
  const ctx = S.ctx;
  const H = HC.H, W = HC.W;
  const row = (y, z, xs) => xs.map(x => HC.surf(x, y, z));
  const clipHead = fn => { ctx.save(); headPath(HC, 0.08)(ctx); ctx.clip(); fn(); ctx.restore(); };
  if (id === 'oni' || id === 'led_mask' || id === 'kitsune') {
    const full = [...row(0.4, 0.06, [-0.85, -0.4, 0, 0.4, 0.85]), HC.surf(0.98, 0.05, 0.05), HC.surf(0.8, -0.32, 0.07), HC.surf(0.35, -0.5, 0.09), HC.surf(0, -0.56, 0.1), HC.surf(-0.35, -0.5, 0.09), HC.surf(-0.8, -0.32, 0.07), HC.surf(-0.98, 0.05, 0.05)];
    const m = id === 'led_mask' ? 'leather_shiny' : 'lacquer';
    if (id === 'kitsune') {
      // focinho para a frente
      const snout = [HC.P3(-0.3, -0.05, 1.05), HC.P3(0.3, -0.05, 1.05), HC.P3(0, -0.2, 1.75), HC.P3(-0.15, -0.3, 1.3), HC.P3(0.15, -0.3, 1.3)].map(p => S.pr(p));
      hullFill(S, [...full.filter(p => p.vis > -0.3), ...snout], col, 'lacquer', { seed: 6 });
      for (const s of [-1, 1]) { const ear = [HC.P3(s * 0.25, 0.35, 0.9), HC.P3(s * 0.65, 0.35, 0.8), HC.P3(s * 0.5, 0.72, 0.85)].map(p => S.pr(p)); polyFill(S, ear, col, 'lacquer', { seed: 7 }); ctx.fillStyle = '#c0352d'; const c = { x: (ear[0].x + ear[1].x + ear[2].x) / 3, y: (ear[0].y + ear[1].y + ear[2].y) / 3 }; ctx.beginPath(); ctx.arc(c.x, c.y, H * 0.03, 0, Math.PI * 2); ctx.fill(); }
      ctx.strokeStyle = '#c0352d'; ctx.lineWidth = Math.max(S.px * 1.4, H * 0.018); ctx.lineCap = 'round';
      for (const s of [-1, 1]) { const a = HC.surf(s * 0.2, 0.08, 0.12), b = HC.surf(s * 0.65, 0.15, 0.1); if (a.vis > 0.05) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo((a.x + b.x) / 2, a.y - H * 0.04, b.x, b.y); ctx.stroke(); } }
      const tip = S.pr(HC.P3(0, -0.2, 1.75)); ctx.fillStyle = '#14161c'; ctx.beginPath(); ctx.arc(tip.x, tip.y, H * 0.025, 0, Math.PI * 2); ctx.fill();
      for (const s of [-1, 1]) { const e = HC.surf(s * 0.4, 0.02, 0.12); if (e.vis > 0.1) { ctx.fillStyle = '#14161c'; ctx.beginPath(); ctx.ellipse(e.x, e.y, W * 0.07 * Math.abs(HC.fx(0.4, 0)), H * 0.022, s * -0.3, 0, Math.PI * 2); ctx.fill(); } }
      return;
    }
    clipHead(() => hullFill(S, full, col, m, { seed: 6 }));
    if (id === 'oni') {
      // chifres, sobrancelhas furiosas, olhos dourados, presas
      for (const s of [-1, 1]) { const pts = [HC.P3(s * 0.32, 0.36, 0.85), HC.P3(s * 0.55, 0.36, 0.75), HC.P3(s * 0.62, 0.78, 0.5)].map(p => S.pr(p)); polyFill(S, pts, '#e8dcc0', 'lacquer', { seed: 8 }); }
      ctx.strokeStyle = '#14161c'; ctx.lineWidth = H * 0.045; ctx.lineCap = 'round';
      for (const s of [-1, 1]) { const a = HC.surf(s * 0.12, 0.08, 0.14), b = HC.surf(s * 0.7, 0.2, 0.1); if (a.vis > 0.05 || b.vis > 0.05) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); } }
      for (const s of [-1, 1]) { const e = HC.surf(s * 0.4, -0.01, 0.12); if (e.vis > 0.1) { ctx.fillStyle = '#e0a32e'; ctx.beginPath(); ctx.ellipse(e.x, e.y, W * 0.08 * Math.abs(HC.fx(0.4, 0)), H * 0.035, 0, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#14161c'; ctx.beginPath(); ctx.arc(e.x, e.y, H * 0.016, 0, Math.PI * 2); ctx.fill(); } }
      const mL = HC.surf(-0.45, -0.34, 0.12), mR = HC.surf(0.45, -0.34, 0.12), mB = HC.surf(0, -0.46, 0.13);
      if (mL.vis > 0 || mR.vis > 0) {
        ctx.fillStyle = '#2a0808'; ctx.beginPath(); ctx.moveTo(mL.x, mL.y); ctx.quadraticCurveTo(mB.x, mL.y - H * 0.04, mR.x, mR.y); ctx.quadraticCurveTo(mB.x, mB.y + H * 0.02, mL.x, mL.y); ctx.fill();
        ctx.fillStyle = '#f1efe9';
        for (const s of [-1, 1]) { const f = HC.surf(s * 0.3, -0.34, 0.13); ctx.beginPath(); ctx.moveTo(f.x - W * 0.035, f.y - H * 0.01); ctx.lineTo(f.x + W * 0.035, f.y - H * 0.01); ctx.lineTo(f.x, f.y + H * 0.07); ctx.closePath(); ctx.fill(); }
      }
      const n = HC.surf(0, -0.17, 0.2); if (n.vis > 0.1) { ctx.fillStyle = shade(col, -0.35); for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(n.x + s * W * 0.06, n.y, W * 0.04, H * 0.02, 0, 0, Math.PI * 2); ctx.fill(); } }
    } else {
      // LED: olhos e sorriso de pontos luminosos
      const glow = S.r.acc?.implant?.id && S.r.acc.implant.id !== 'none' ? S.r.acc.implant.color : '#3fe0ff';
      ctx.save(); ctx.shadowColor = glow; ctx.shadowBlur = Math.max(2, S.pxInv * 0.008); ctx.fillStyle = glow;
      for (const s of [-1, 1]) { const e = HC.surf(s * 0.38, 0.02, 0.12); if (e.vis > 0.1) { const fx = Math.abs(HC.fx(0.38, 0)); ctx.fillRect(e.x - W * 0.08 * fx, e.y - H * 0.02, W * 0.16 * fx, H * 0.035); } }
      for (let k = -4; k <= 4; k++) { const p = HC.surf(k * 0.09, -0.33 + Math.abs(k) * 0.012 * (k ? 1 : 0) * -1 + (k * k) * 0.004, 0.13); if (p.vis > 0.1) { ctx.beginPath(); ctx.arc(p.x, p.y, H * 0.012, 0, Math.PI * 2); ctx.fill(); } }
      ctx.restore();
    }
    return;
  }
  if (id === 'menpo' || id === 'respirator') {
    const low = [...row(-0.08, 0.1, [-0.95, -0.55, -0.2, 0.2, 0.55, 0.95]), HC.surf(0.92, -0.35, 0.08), HC.surf(0.55, -0.55, 0.1), HC.surf(0, -0.62, 0.12), HC.surf(-0.55, -0.55, 0.1), HC.surf(-0.92, -0.35, 0.08)];
    clipHead(() => hullFill(S, low, col, id === 'menpo' ? 'lacquer' : 'leather', { seed: 4 }));
    if (id === 'menpo') {
      // nariz, bigode de pelos, boca aberta e protetor de garganta (yodare-kake)
      const nb = HC.surf(0, -0.08, 0.3), nt = HC.surf(0, -0.2, 0.45);
      if (nt.vis > 0.05) { ctx.fillStyle = shade(col, 0.1); ctx.beginPath(); ctx.moveTo(nb.x - W * 0.05, nb.y); ctx.lineTo(nb.x + W * 0.05, nb.y); ctx.lineTo(nt.x + W * 0.06, nt.y); ctx.lineTo(nt.x - W * 0.06, nt.y); ctx.closePath(); ctx.fill(); }
      const mL = HC.surf(-0.3, -0.33, 0.14), mR = HC.surf(0.3, -0.33, 0.14);
      if (mL.vis > 0 || mR.vis > 0) { ctx.strokeStyle = '#0a0606'; ctx.lineWidth = H * 0.03; ctx.beginPath(); ctx.moveTo(mL.x, mL.y); ctx.lineTo(mR.x, mR.y); ctx.stroke(); }
      ctx.strokeStyle = rgba('#e8e2d6', 0.8); ctx.lineWidth = S.px * 1.2;
      for (let k = -5; k <= 5; k++) { if (!k) continue; const a = HC.surf(k * 0.06, -0.27, 0.15); if (a.vis < 0.05) continue; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(a.x + k * W * 0.01, a.y + H * 0.05); ctx.stroke(); }
      const plates = [];
      for (let i = 0; i < 3; i++) { const y = -0.6 - i * 0.12; plates.push(row(y, 0.02 + i * 0.1, [-0.7, 0, 0.7])); }
      for (const p of plates) { if (p.every(q => q.vis < 0)) continue; ctx.strokeStyle = shade(col, -0.2); ctx.lineWidth = H * 0.1; ctx.lineCap = 'butt'; ctx.beginPath(); ctx.moveTo(p[0].x, p[0].y); ctx.quadraticCurveTo(p[1].x, p[1].y + H * 0.02, p[2].x, p[2].y); ctx.stroke(); ctx.strokeStyle = S.r.clothes.armor?.color2 || '#8e1d22'; ctx.lineWidth = S.px * 1.4; ctx.stroke(); }
    } else {
      // filtros redondos dos lados + LEDs
      for (const s of [-1, 1]) {
        const f = HC.surf(s * 0.45, -0.38, 0.32);
        if (f.vis < 0.05) continue;
        const r = H * 0.09 * (0.6 + 0.4 * f.vis);
        const g = ctx.createRadialGradient(f.x - r * 0.3, f.y - r * 0.3, 0, f.x, f.y, r);
        g.addColorStop(0, '#6d737c'); g.addColorStop(1, '#1a1a1e');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(f.x, f.y, r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = S.px; for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.moveTo(f.x - r * 0.7, f.y + k * r * 0.3); ctx.lineTo(f.x + r * 0.7, f.y + k * r * 0.3); ctx.stroke(); }
      }
      const led = HC.surf(0.25, -0.2, 0.2);
      if (led.vis > 0.1) { ctx.save(); const gc = S.r.acc?.implant?.color || '#ff3b30'; ctx.shadowColor = gc; ctx.shadowBlur = Math.max(2, S.pxInv * 0.006); ctx.fillStyle = gc; ctx.beginPath(); ctx.arc(led.x, led.y, H * 0.012, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
    }
  }
}

// ---------------------------------------------------------------- pescoço, orelhas, pulso, cinto
export function drawNeckAcc(S) {
  const it = S.r.acc.neck;
  if (!it || it.id === 'none') return;
  const id = it.id, col = it.color;
  const ctx = S.ctx;
  const fv = Math.cos(S.theta - S.J.yawAt[2]);
  const D = S.D;
  if (WAR_NECKS.has(id)) { drawWarNeck(S, id, col); return; } // V8 P-WAR: brasão/pergaminhos, parafusos, runas
  if (id === 'choker' || id === 'scarf') {
    const a = S.pr(S.J.neckBase), b = S.pr(S.J.neckTop);
    const m = { x: lerp(a.x, b.x, id === 'scarf' ? 0.25 : 0.45), y: lerp(a.y, b.y, id === 'scarf' ? 0.25 : 0.45) };
    const w = D.neckW / 2 + (id === 'scarf' ? 0.016 : 0.002);
    const h = id === 'scarf' ? 0.03 : 0.007;
    paintCloth(S, c => { c.beginPath(); c.ellipse(m.x, m.y, w, h, 0, 0, Math.PI * 2); }, col, id === 'scarf' ? 'knit' : 'leather', { x0: m.x - w, x1: m.x + w, y0: m.y - h, y1: m.y + h }, { seed: 2 });
    if (id === 'scarf' && fv > -0.2) { const e1 = torsoSurf(S, 4, -0.25, 1, 0.02); const pts = [{ x: m.x - w * 0.3, y: m.y }, { x: m.x + w * 0.1, y: m.y + 0.01 }, { x: e1.x + 0.012, y: e1.y }, { x: e1.x - 0.012, y: e1.y }]; polyFill(S, pts, shade(col, -0.05), 'knit', { seed: 3 }); }
    return;
  }
  if (id === 'neckerchief') { if (fv >= 0.15) drawNeckerchief(S, col, torsoSurf); return; } // V7 (W1d)
  if (id === 'stethoscope') { if (fv >= 0.15) drawStethoscope(S, col, torsoSurf); return; } // V7 (W2j, 30)
  if (id === 'arm_sling') { if (fv >= 0.15) drawArmSling(S, col, torsoSurf); return; } // W4 (hospital, item 30): tipoia
  if (id === 'bowtie' || id === 'tie') {
    if (fv < 0.15) return;
    const p = torsoSurf(S, 1, 0, 1, 0.01, 0.004);
    if (id === 'bowtie') { ctx.fillStyle = col; for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + s * 0.022 * fv, p.y - 0.01); ctx.lineTo(p.x + s * 0.022 * fv, p.y + 0.01); ctx.closePath(); ctx.fill(); } ctx.beginPath(); ctx.arc(p.x, p.y, 0.005, 0, Math.PI * 2); ctx.fill(); return; }
    const bot = torsoSurf(S, 6, 0, 1, 0.012);
    ctx.beginPath(); ctx.moveTo(p.x - 0.006, p.y); ctx.lineTo(p.x + 0.006, p.y); ctx.lineTo(bot.x + 0.011, bot.y - 0.01); ctx.lineTo(bot.x, bot.y + 0.004); ctx.lineTo(bot.x - 0.011, bot.y - 0.01); ctx.closePath(); ctx.fillStyle = col; ctx.fill(); outline(ctx, S, col);
    return;
  }
  if (fv < -0.1) return;
  // correntes e pingentes
  const drop = { pendant: 3.2, chain: 2.6, amulet: 3.4, pearls: 2.2, dogtags: 3.1, cross: 3.3 }[id] || 3;
  const pts = [];
  for (let i = 0; i <= 10; i++) { const u = -0.42 + 0.84 * i / 10; const lev = lerp(1, drop, 1 - Math.pow(2 * Math.abs(u) / 0.84, 2)); const li = Math.floor(lev), t = lev - li; const a = torsoSurf(S, li, u, 1, 0.012), b = torsoSurf(S, Math.min(9, li + 1), u, 1, 0.012); pts.push({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), vis: lerp(a.vis, b.vis, t) }); }
  const vis = pts.filter(p => p.vis > -0.05);
  if (vis.length < 2) return;
  if (id === 'pearls') { ctx.fillStyle = col; for (const p of vis) { ctx.beginPath(); ctx.arc(p.x, p.y, 0.0035, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = rgba('#ffffff', 0.7); ctx.beginPath(); ctx.arc(p.x - 0.001, p.y - 0.001, 0.0012, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = col; } return; }
  ctx.strokeStyle = col; ctx.lineWidth = Math.max(S.px * 1.1, id === 'chain' ? 0.004 : 0.0022);
  ctx.beginPath(); smoothPath(ctx, vis, false, 0.5, true); ctx.stroke();
  if (S.detail > 0) { ctx.strokeStyle = rgba('#ffffff', 0.4); ctx.lineWidth = S.px * 0.6; ctx.setLineDash?.([0.003, 0.004]); ctx.beginPath(); smoothPath(ctx, vis, false, 0.5, true); ctx.stroke(); ctx.setLineDash?.([]); }
  const bottom = pts[5];
  if (bottom.vis < 0.1) return;
  const s = (id === 'amulet' ? 0.026 : 0.017) * (0.6 + 0.4 * bottom.vis);
  ctx.save(); ctx.translate(bottom.x, bottom.y + s * 0.8);
  if (id === 'cross') { ctx.fillStyle = col; ctx.fillRect(-s * 0.18, -s, s * 0.36, s * 1.9); ctx.fillRect(-s * 0.6, -s * 0.55, s * 1.2, s * 0.34); }
  else if (id === 'dogtags') { ctx.fillStyle = col; for (const o of [-0.25, 0.25]) { ctx.save(); ctx.rotate(o * 0.4); roundRectPathFill(ctx, -s * 0.45 + o * s, -s * 0.6, s * 0.9, s * 1.3, s * 0.3, col); ctx.restore(); } }
  else {
    const g = ctx.createRadialGradient(-s * 0.3, -s * 0.3, 0, 0, 0, s);
    g.addColorStop(0, shade(col, 0.55)); g.addColorStop(0.5, col); g.addColorStop(1, shade(col, -0.45));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(0, 0, s * 0.75, s, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = rgba(deepen(col, 0.6), 0.9); ctx.lineWidth = S.px; ctx.stroke();
    if (id === 'amulet') { ctx.fillStyle = '#c0384a'; ctx.beginPath(); ctx.arc(0, 0, s * 0.35, 0, Math.PI * 2); ctx.fill(); }
    else if (S.detail > 0) { ctx.strokeStyle = rgba(deepen(col, 0.5), 0.7); ctx.beginPath(); ctx.ellipse(0, 0, s * 0.4, s * 0.55, 0, 0, Math.PI * 2); ctx.stroke(); }
  }
  ctx.restore();
}
function roundRectPathFill(ctx, x, y, w, h, r, col) { ctx.beginPath(); roundRectPath(ctx, x, y, w, h, r); ctx.fillStyle = col; ctx.fill(); }

export function drawEarrings(S, HC) {
  const it = S.r.acc.ears;
  if (!it || it.id === 'none') return;
  const ctx = S.ctx;
  const H = HC.H;
  if (it.id === 'headphones') {
    // arco por cima da cabeça + conchas nas orelhas
    const band = [];
    for (let i = 0; i <= 12; i++) { const a = -Math.PI / 2 + Math.PI * i / 12; band.push(S.pr(HC.P3(Math.sin(a) * 1.08, -0.02 + Math.cos(a) * 0.56, -0.05))); }
    ctx.strokeStyle = it.color; ctx.lineWidth = H * 0.06; ctx.lineCap = 'round'; ctx.beginPath(); smoothPath(ctx, band, false, 0.5, true); ctx.stroke();
    for (const s of [-1, 1]) {
      const facing = app(HC.Rh, [s, 0, 0]); const f = facing[0] * S.pr.sin + facing[2] * S.pr.cos;
      if (f < -0.4) continue;
      const p = S.pr(HC.P3(s * 1.08, -0.06, -0.08));
      const r = H * 0.16;
      const g = ctx.createRadialGradient(p.x - r * 0.3, p.y - r * 0.3, 0, p.x, p.y, r);
      g.addColorStop(0, shade(it.color, 0.35)); g.addColorStop(1, shade(it.color, -0.3));
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(p.x, p.y, r * Math.max(0.45, Math.abs(f)), r, 0, 0, Math.PI * 2); ctx.fill();
      ctx.save(); const gc = S.r.acc?.implant?.color && S.r.acc.implant.id !== 'none' ? S.r.acc.implant.color : '#3fe0ff'; ctx.shadowColor = gc; ctx.shadowBlur = Math.max(2, S.pxInv * 0.006); ctx.strokeStyle = gc; ctx.lineWidth = H * 0.018; ctx.beginPath(); ctx.ellipse(p.x, p.y, r * 0.6 * Math.max(0.45, Math.abs(f)), r * 0.6, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    }
    return;
  }
  for (const s of [-1, 1]) {
    const n = [s * 0.92, 0, 0.38];
    const facing = app(HC.Rh, n);
    const f = facing[0] * S.pr.sin + facing[2] * S.pr.cos;
    if (f < -0.25) continue;
    const p = S.pr(HC.P3(s * 1.0, -0.2, -0.1));
    ctx.fillStyle = it.color; ctx.strokeStyle = it.color; ctx.lineWidth = Math.max(S.px, H * 0.012);
    if (it.id === 'studs') { ctx.beginPath(); ctx.arc(p.x, p.y, H * 0.016, 0, Math.PI * 2); ctx.fill(); }
    else if (it.id === 'hoops') { ctx.beginPath(); ctx.ellipse(p.x, p.y + H * 0.06, H * 0.045 * Math.max(0.3, Math.abs(S.pr.sin)), H * 0.06, 0, 0, Math.PI * 2); ctx.stroke(); }
    else if (it.id === 'dangles') { ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y + H * 0.08); ctx.stroke(); ctx.beginPath(); ctx.arc(p.x, p.y + H * 0.1, H * 0.025, 0, Math.PI * 2); ctx.fill(); }
    else if (it.id === 'piercings') for (let k = 0; k < 4; k++) { const q = S.pr(HC.P3(s * 1.0, -0.2 + k * 0.09, -0.1 - k * 0.04)); ctx.beginPath(); ctx.arc(q.x, q.y, H * 0.012, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = rgba('#ffffff', 0.5); ctx.beginPath(); ctx.arc(p.x - H * 0.005, p.y - H * 0.005, H * 0.006, 0, Math.PI * 2); ctx.fill();
  }
}

export function drawWrist(S, A) {
  const it = S.r.acc.wrist;
  if (!it || it.id === 'none' || A.side < 0) return;
  const ctx = S.ctx;
  if (it.id === 'cane') { drawCane(S, A, it.color); return; } // V7 (46): bengala (Dr. House)
  if (it.id === 'arm_cast') { drawArmCast(S, A, it.color); return; } // W4 (hospital, item 30): gesso no antebraço
  if (it.id === 'leg_cast') return; // W4 (hospital, item 30): gesso na perna é pintado em painter.js/drawLeg (health.js/drawLegCast)
  const p = S.pr(lerp3(A.E, A.W, 0.88)), q = S.pr(A.W);
  const d = norm(q.x - p.x, q.y - p.y);
  const w = S.D.wristW * 0.58;
  ctx.lineCap = 'butt';
  if (it.id === 'watch') {
    ctx.strokeStyle = '#2a1d16'; ctx.lineWidth = 0.009;
    ctx.beginPath(); ctx.moveTo(p.x - d.y * w, p.y + d.x * w); ctx.lineTo(p.x + d.y * w, p.y - d.x * w); ctx.stroke();
    ctx.fillStyle = it.color; ctx.beginPath(); ctx.arc(p.x, p.y, 0.0065, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#e8eef4'; ctx.beginPath(); ctx.arc(p.x, p.y, 0.004, 0, Math.PI * 2); ctx.fill();
  } else { ctx.strokeStyle = it.color; ctx.lineWidth = 0.003; for (const k of [0, 0.006, 0.012]) { ctx.beginPath(); ctx.moveTo(p.x - d.y * w + d.x * k, p.y + d.x * w + d.y * k); ctx.lineTo(p.x + d.y * w + d.x * k, p.y - d.x * w + d.y * k); ctx.stroke(); } }
}

/** V7 (46): bengala na mão esquerda — haste reta até o chão (nunca "lança": fica sempre na vertical) e cabo curvo. */
function drawCane(S, A, color) {
  const ctx = S.ctx;
  const g = lerp3(A.W, A.T, 0.5);
  const len = 0.5;
  const tipY = Math.max(0.004, g[1] - len);
  const tip = [g[0] + 0.01, tipY, g[2] + 0.035];
  const a = S.pr(g), b = S.pr(tip);
  const w = Math.max(S.px * 1.6, 0.0075);
  const col = color && color !== '#1e1f24' ? color : '#3a2418';
  ctx.lineCap = 'round';
  ctx.strokeStyle = rgba(deepen(col, 0.8, '#1a0e22'), 0.85); ctx.lineWidth = w * 2 + S.px * 1.4;
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  ctx.strokeStyle = col; ctx.lineWidth = w * 2; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  ctx.strokeStyle = rgba('#ffffff', 0.22); ctx.lineWidth = w * 0.6; ctx.beginPath(); ctx.moveTo(a.x - w * 0.4, a.y); ctx.lineTo(b.x - w * 0.4, b.y); ctx.stroke();
  // cabo em gancho (sobre a mão, curvando para a frente)
  const h0 = S.pr([g[0], g[1] + 0.025, g[2]]), h1 = S.pr([g[0], g[1] + 0.05, g[2] + 0.04]), h2 = S.pr([g[0], g[1] + 0.02, g[2] + 0.075]);
  ctx.strokeStyle = rgba(deepen(col, 0.8, '#1a0e22'), 0.85); ctx.lineWidth = w * 2 + S.px * 1.4;
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(h0.x, h0.y); ctx.quadraticCurveTo(h1.x, h1.y, h2.x, h2.y); ctx.stroke();
  ctx.strokeStyle = col; ctx.lineWidth = w * 2;
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(h0.x, h0.y); ctx.quadraticCurveTo(h1.x, h1.y, h2.x, h2.y); ctx.stroke();
  ctx.fillStyle = '#2a2a2e'; ctx.beginPath(); ctx.arc(b.x, b.y, w * 1.1, 0, Math.PI * 2); ctx.fill();
}

export function drawBelt(S) {
  monsterTorso(S); // V9 (F3C-7): tanga, faixas, costelas (só monstro do bestiário)
  const it = S.r.acc.belt;
  if (!it || it.id === 'none') return;
  const col = it.color;
  const ctx = S.ctx;
  const inf = 0.016;
  const L = levelEdges(S, 6, inf), R = L;
  const e = levelEdges(S, 7, inf);
  const y0 = lerp(L.y, e.y, 0.15), y1 = lerp(L.y, e.y, it.id === 'sash' ? 0.9 : 0.6);
  const build = c => { c.beginPath(); c.moveTo(L.l, y0); c.quadraticCurveTo((L.l + L.r) / 2, y0 + 0.008, L.r, y0); c.lineTo(e.r, y1); c.quadraticCurveTo((e.l + e.r) / 2, y1 + 0.008, e.l, y1); c.closePath(); };
  paintCloth(S, build, col, it.id === 'sash' ? 'silk' : 'leather', { x0: Math.min(L.l, e.l), x1: Math.max(L.r, e.r), y0, y1 }, { seed: 5 });
  const fv = L.vis;
  if (fv > 0.2 && it.id !== 'sash') { ctx.strokeStyle = it.id === 'utility' ? '#8e959e' : '#d9b04a'; ctx.lineWidth = S.px * 1.6; ctx.strokeRect(L.cx - 0.01, y0 + 0.001, 0.02, y1 - y0 - 0.002); }
  if (it.id === 'utility' || it.id === 'pouches') for (const u of [-0.85, 0.85, 0.45]) { const p = torsoSurf(S, 7, u, fv >= 0 ? 1 : -1, inf + 0.005); if (Math.abs(p.vis) < 0.05 && u !== 0.85) continue; ctx.fillStyle = shade(col, it.id === 'pouches' ? 0.15 : -0.1); ctx.fillRect(p.x - 0.012, y0, 0.024, 0.03); ctx.strokeStyle = rgba(deepen(col, 0.6), 0.8); ctx.lineWidth = S.px; ctx.strokeRect(p.x - 0.012, y0, 0.024, 0.03); }
  if (it.id === 'sash' && fv > 0.1) { const p = torsoSurf(S, 7, 0.65, 1, inf); ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(p.x, y1); ctx.lineTo(p.x + 0.012, y1 + 0.07); ctx.lineTo(p.x - 0.006, y1 + 0.065); ctx.closePath(); ctx.fill(); }
  void R;
}

// ---------------------------------------------------------------- costas: capa, mochila, aljava, asas
export function backItemDepth(S) { return Math.cos(S.theta - S.J.yawAt[3]); }
export function drawBackItem(S, phase) {
  const it = S.r.acc.back;
  if (!it || it.id === 'none') return;
  const id = it.id, col = it.color;
  const fv = backItemDepth(S);
  const behind = fv > -0.1;
  if (WAR_BACKS.has(id)) { drawWarBack(S, phase, id, col, behind); return; } // V7 (45): mochila de energia
  // straps na frente (mochila) — fase 'front'
  if (phase === 'front') {
    if (id === 'backpack' && fv > 0.1) {
      const ctx = S.ctx; ctx.strokeStyle = shade(col, -0.1); ctx.lineWidth = 0.014; ctx.lineCap = 'butt';
      for (const u of [-0.55, 0.55]) { const a = torsoSurf(S, 1, u * 0.9, 1, 0.012), b = torsoSurf(S, 5, u * 1.05, 1, 0.012); ctx.beginPath(); ctx.moveTo(a.x, a.y - 0.006); ctx.lineTo(b.x, b.y); ctx.stroke(); }
    }
    if ((id === 'cape' || id === 'cloak_hood') && fv > 0.1) { const ctx = S.ctx; for (const u of [-0.45, 0.45]) { const p = torsoSurf(S, 1, u, 1, 0.012); ctx.fillStyle = '#d9b04a'; ctx.beginPath(); ctx.arc(p.x, p.y + 0.004, 0.006, 0, Math.PI * 2); ctx.fill(); } }
    if (id === 'quiver' && fv > 0.1) { const ctx = S.ctx; ctx.strokeStyle = shade(col, -0.2); ctx.lineWidth = 0.01; const a = torsoSurf(S, 1, 0.6, 1, 0.012), b = torsoSurf(S, 7, -0.7, 1, 0.012); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
    return;
  }
  if ((phase === 'behind') !== behind) return;
  const D = S.D;
  const J = S.J;
  if (id === 'cape' || id === 'cloak_hood') {
    const top = J.levels[1];
    const rows = [];
    const len = 0.62;
    const cl = S.pose.cloth || 0;
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      const y = lerp(top.c[1] + 0.01, top.c[1] - len, t);
      const trail = -(0.02 + cl * 0.12 * t * t);
      const c = [top.c[0], y, top.c[2] - D.levels[3].zb - 0.012 + trail];
      const hw = lerp(D.SW * 0.95, D.SW * 1.25 + cl * 0.03, t);
      const e = sectionEdgesLocal(S, c, hw, 0.02 + t * 0.03, 0.03 + t * 0.02);
      rows.push(e);
    }
    const L = rows.map(r => ({ x: r.l, y: r.y })), R = rows.map(r => ({ x: r.r, y: r.y }));
    const build = c => { c.beginPath(); c.moveTo(L[0].x, L[0].y); smoothPath(c, L, false, 0.5, false); const lb = L[L.length - 1], rb = R[R.length - 1]; c.quadraticCurveTo((lb.x + rb.x) / 2, lb.y + 0.012, rb.x, rb.y); smoothPath(c, R.slice().reverse(), false, 0.5, false); c.quadraticCurveTo((L[0].x + R[0].x) / 2, L[0].y - 0.01, L[0].x, L[0].y); c.closePath(); };
    const b = boxOf([...L, ...R]);
    paintCloth(S, build, behind ? shade(col, -0.15) : col, 'wool', b, { seed: 12, after: c => { c.strokeStyle = rgba(S.L.shadow, 0.3); c.lineWidth = S.px * 1.5; for (const t of [0.3, 0.5, 0.7]) { c.beginPath(); c.moveTo(lerp(L[1].x, R[1].x, t), L[1].y); c.quadraticCurveTo(lerp(L[3].x, R[3].x, t) + 0.006, L[3].y, lerp(L[6].x, R[6].x, t), L[6].y); c.stroke(); } } });
    if (id === 'cloak_hood') { const a = S.pr(J.neckBase); const w = D.neckW * 1.2; polyFill(S, [{ x: a.x - w, y: a.y - 0.01 }, { x: a.x, y: a.y - 0.04 }, { x: a.x + w, y: a.y - 0.01 }, { x: a.x + w * 0.8, y: a.y + 0.04 }, { x: a.x - w * 0.8, y: a.y + 0.04 }], shade(col, -0.05), 'wool'); }
    return;
  }
  if (id === 'backpack') {
    const L3 = J.levels[3], R = L3.R;
    const c0 = add3(L3.c, app(R, [0, -0.04, -(L3.zb + 0.055)]));
    const corners = [];
    for (const x of [-0.085, 0.085]) for (const y of [-0.13, 0.13]) for (const z of [-0.05, 0.05]) corners.push(S.pr(add3(c0, app(R, [x, y, z]))));
    hullFill(S, corners, col, 'canvas', { seed: 4, after: c => { const ce = S.pr(add3(c0, app(R, [0, -0.03, -0.05]))); c.strokeStyle = rgba(deepen(col, 0.6), 0.6); c.lineWidth = S.px * 1.2; c.strokeRect(ce.x - 0.04, ce.y - 0.01, 0.08, 0.06); } });
    return;
  }
  if (id === 'sashimono') {
    // haste presa às costas subindo acima da cabeça, com bandeira vertical
    const L3 = J.levels[3], R = L3.R;
    const base = add3(L3.c, app(R, [0, -0.05, -(L3.zb + 0.02)]));
    const top = add3(base, app(R, [0, 0.5, -0.02]));
    const B2 = S.pr(base), T2 = S.pr(top);
    const ctx = S.ctx;
    ctx.strokeStyle = '#2a1d16'; ctx.lineWidth = 0.007; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(B2.x, B2.y); ctx.lineTo(T2.x, T2.y); ctx.stroke();
    const side = S.pr.dir(app(R, [1, 0, 0]));
    const fw = 0.075 * Math.max(0.25, Math.abs(side.x) + Math.abs(S.pr.sin) * 0.2);
    const sway = (S.pose.cloth || 0) * 0.02;
    const f0 = S.pr(add3(top, app(R, [0, -0.02, 0]))), f1 = S.pr(add3(top, app(R, [0, -0.24, 0])));
    const flag = [{ x: f0.x, y: f0.y }, { x: f0.x + fw, y: f0.y + 0.004 }, { x: f1.x + fw + sway, y: f1.y }, { x: f1.x + sway * 0.5, y: f1.y }];
    paintCloth(S, c => { c.beginPath(); c.moveTo(flag[0].x, flag[0].y); for (const q of flag.slice(1)) c.lineTo(q.x, q.y); c.closePath(); }, col, 'silk', boxOf(flag), { seed: 13, after: c => { const m = { x: (flag[0].x + flag[2].x) / 2, y: lerp(flag[0].y, flag[2].y, 0.3) }; c.strokeStyle = '#14161c'; c.lineWidth = S.px * 1.6; c.beginPath(); c.arc(m.x, m.y, fw * 0.28, 0, Math.PI * 2); c.stroke(); } });
    return;
  }
  if (id === 'quiver') {
    const L3 = J.levels[3];
    const a = add3(L3.c, app(L3.R, [0.07, -0.14, -(L3.zb + 0.03)])), b = add3(L3.c, app(L3.R, [-0.08, 0.14, -(L3.zb + 0.03)]));
    const A2 = S.pr(a), B2 = S.pr(b);
    const tp = [{ x: A2.x, y: A2.y, l: 0.02, r: 0.02 }, { x: B2.x, y: B2.y, l: 0.026, r: 0.026 }];
    const ctx = S.ctx;
    tubePath(ctx, tp); ctx.fillStyle = col; ctx.fill(); ctx.save(); ctx.clip(); cylShade(ctx, S, tp[0], tp[1], 0.026, { gloss: 0.3 }); ctx.restore(); tubePath(ctx, tp); outline(ctx, S, col);
    const d = norm(B2.x - A2.x, B2.y - A2.y);
    for (let k = -1; k <= 1; k++) { const x = B2.x + d.x * 0.03 - d.y * k * 0.012, y = B2.y + d.y * 0.03 + d.x * k * 0.012; ctx.fillStyle = k ? '#e8e2d6' : '#c0352d'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + d.x * 0.03 - d.y * 0.006, y + d.y * 0.03 + d.x * 0.006); ctx.lineTo(x + d.x * 0.03 + d.y * 0.006, y + d.y * 0.03 - d.x * 0.006); ctx.closePath(); ctx.fill(); }
    return;
  }
  if (id === 'wings_fairy') { drawFairyWings(S, col); return; }
  if (id === 'wings' || id === 'wings_demon') drawWings(S, id, col); // V9 (F3C-7)
}
function sectionEdgesLocal(S, c, hw, zf, zb) {
  const th = S.theta - (S.J.yawAt[2] || 0);
  const co = Math.cos(th), si = Math.sin(th);
  const cx = c[0] * S.pr.cos - c[2] * S.pr.sin;
  const back = Math.sqrt((hw * co) ** 2 + (zb * si) ** 2), front = Math.sqrt((hw * co) ** 2 + (zf * si) ** 2);
  return si >= 0 ? { l: cx - front, r: cx + back, y: -c[1] } : { l: cx - back, r: cx + front, y: -c[1] };
}

// ---------------------------------------------------------------- armas
/** Desenha a forma 2D da arma ao longo do segmento grip→tip (tela). */
export function weaponShape(S, type, g, t, color, { sheathed = false, hilt: hiltOv } = {}) {
  const ctx = S.ctx;
  const info = WEAPON_INFO[type] || { kind: 'blade' };
  const d = norm(t.x - g.x, t.y - g.y);
  const n = { x: -d.y, y: d.x };
  const L = Math.hypot(t.x - g.x, t.y - g.y);
  const P = (a, b) => ({ x: g.x + d.x * a + n.x * b, y: g.y + d.y * a + n.y * b });
  const metal = color || '#c9ced6';
  const wood = '#5a3a20', dark = '#1e1f24', leather = '#3a2418';
  const fill = (pts, col, m = 'metal') => { if (pts.length < 3) return; polyFill(S, pts, col, m, { k: 1 }); };
  const flatFill = (pts, col) => { ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); for (const p of pts) ctx.lineTo(p.x, p.y); ctx.closePath(); ctx.fillStyle = col; ctx.fill(); ctx.strokeStyle = rgba(deepen(col, 0.7), 0.85); ctx.lineWidth = S.px * 0.9; ctx.stroke(); };
  const w = 0.0075 * (info.kind === 'blade' && (type === 'greatsword') ? 1.4 : 1);
  if (L < 0.004) { ctx.fillStyle = dark; ctx.beginPath(); ctx.arc(g.x, g.y, 0.012, 0, Math.PI * 2); ctx.fill(); return; }
  if (WAR_MELEE.has(type)) { drawWarMelee(S, type, { P, flatFill, L, w, col: metal, hilt: hiltOv }); return; } // V8 P-WAR: espada-serra, martelo energético, cutelo, lâmina arcana
  switch (info.kind) {
    case 'blade': {
      const jp = type === 'katana' || type === 'wakizashi' || type === 'tanto' || type === 'mono_katana';
      const hilt = hiltOv ?? Math.min(L * (jp ? 0.28 : 0.24), 0.08); // W5 (A1b): cabo mais longo quando a mão de apoio segura o pomo
      flatFill([P(-0.012, -w * 0.55), P(hilt, -w * 0.55), P(hilt, w * 0.55), P(-0.012, w * 0.55)], jp ? '#1c1c22' : leather);
      if (jp && S.detail > 0) { ctx.strokeStyle = rgba('#e8e2d6', 0.55); ctx.lineWidth = S.px; for (let k = 1; k < 6; k++) { const a = P(-0.012 + (hilt + 0.012) * k / 6, -w * 0.55), b = P(-0.012 + (hilt + 0.012) * (k + 0.5) / 6, w * 0.55); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); } }
      const guard = jp ? 1.5 : 2.6;
      if (jp) { const c = P(hilt + 0.001, 0); ctx.fillStyle = '#3a3018'; ctx.beginPath(); ctx.ellipse(c.x, c.y, w * guard * 0.55, w * guard, Math.atan2(d.y, d.x), 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#b08d3c'; ctx.lineWidth = S.px; ctx.stroke(); }
      else flatFill([P(hilt - 0.004, -w * guard), P(hilt + 0.006, -w * guard), P(hilt + 0.006, w * guard), P(hilt - 0.004, w * guard)], '#b08d3c');
      if (sheathed) { flatFill([P(hilt + 0.006, -w * 1.25), P(L, -w - (jp ? 0.008 : 0)), P(L + 0.006, -(jp ? 0.01 : 0)), P(L, w - (jp ? 0.008 : 0)), P(hilt + 0.006, w * 1.25)], jp ? (type === 'mono_katana' ? '#14161c' : '#2a1414') : leather); break; }
      const curve = jp ? 0.012 * (L / 0.55) : type === 'scimitar' ? 0.034 * (L / 0.5) : 0;
      if (type === 'sickle') {
        const c0 = P(hilt + 0.004, 0), c1 = P(hilt + L * 0.25, -L * 0.42), c2 = P(L * 0.95, -L * 0.18);
        ctx.strokeStyle = metal; ctx.lineWidth = w * 1.6; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(c0.x, c0.y); ctx.quadraticCurveTo(c1.x, c1.y, c2.x, c2.y); ctx.stroke();
        ctx.strokeStyle = rgba('#ffffff', 0.55); ctx.lineWidth = S.px; ctx.stroke();
        break;
      }
      if (type === 'rapier') {
        const c = P(hilt + 0.004, 0); ctx.fillStyle = '#b08d3c'; ctx.beginPath(); ctx.ellipse(c.x, c.y, w * 2.2, w * 2.2, 0, 0, Math.PI * 2); ctx.fill(); outline(ctx, S, '#b08d3c', 0.8);
        fill([P(hilt + 0.006, -w * 0.45), P(L * 0.97, -w * 0.2), P(L, 0), P(L * 0.97, w * 0.2), P(hilt + 0.006, w * 0.45)], metal, 'metal');
        break;
      }
      if (type === 'mono_katana') {
        ctx.save(); ctx.shadowColor = color || '#7fd0ff'; ctx.shadowBlur = Math.max(3, S.pxInv * 0.012);
        fill([P(hilt + 0.006, -w * 0.85), P(L * 0.6, -w * 0.8 - curve), P(L, -curve * 1.5), P(L * 0.6, w * 0.8 - curve), P(hilt + 0.006, w * 0.85)], color || '#7fd0ff', 'metal');
        ctx.restore();
        ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = S.px * 1.2; ctx.beginPath(); const a = P(hilt + 0.01, 0), b = P(L * 0.95, -curve * 1.2); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        break;
      }
      const bw = type === 'scimitar' ? 1.25 : 1;
      fill([P(hilt + 0.006, -w), P(L * 0.6, -w * 0.95 * bw - curve), P(L, -curve * 1.5), P(L * 0.6, w * 0.95 * bw - curve), P(hilt + 0.006, w)], metal, 'metal');
      ctx.strokeStyle = rgba('#ffffff', 0.55); ctx.lineWidth = S.px; ctx.beginPath(); const a = P(hilt + 0.01, -w * 0.2), b = P(L * 0.92, -curve); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      break;
    }
    case 'axe': case 'blunt': {
      const shaft = type === 'bat' || type === 'kanabo' || type === 'club' || type === 'greatclub' ? null : wood;
      if (shaft) flatFill([P(-0.01, -w * 0.6), P(L, -w * 0.6), P(L, w * 0.6), P(-0.01, w * 0.6)], shaft);
      const hs = type === 'handaxe' || type === 'lighthammer' ? 0.7 : 1;
      if (type === 'axe' || type === 'handaxe') fill([P(L * 0.78, w * 0.4), P(L * 0.7, w * 4.2 * hs), P(L * 0.98, w * 4.6 * hs), P(L * 0.98, w * 0.4)], metal);
      else if (type === 'greataxe') { for (const sd of [-1, 1]) fill([P(L * 0.7, sd * w * 0.4), P(L * 0.6, sd * w * 7.5), P(L * 0.99, sd * w * 8), P(L * 0.93, sd * w * 0.4)], metal); }
      else if (type === 'warpick') { fill([P(L * 0.86, w * 0.4), P(L * 0.9, w * 5.2), P(L * 0.96, w * 0.4)], metal); fill([P(L * 0.86, -w * 0.4), P(L * 0.86, -w * 1.8), P(L * 0.98, -w * 1.8), P(L * 0.98, -w * 0.4)], metal); }
      else if (type === 'hammer' || type === 'lighthammer') fill([P(L * 0.82, -w * 3.2 * hs), P(L, -w * 3.2 * hs), P(L, w * 3.2 * hs), P(L * 0.82, w * 3.2 * hs)], metal);
      else if (type === 'maul') fill([P(L * 0.72, -w * 5.5), P(L, -w * 5.5), P(L, w * 5.5), P(L * 0.72, w * 5.5)], shade(metal, -0.1));
      else if (type === 'club' || type === 'greatclub') {
        fill([P(-0.01, -w * 0.7), P(L * 0.35, -w * 1.0), P(L, -w * (type === 'greatclub' ? 2.6 : 1.9)), P(L + 0.008, 0), P(L, w * (type === 'greatclub' ? 2.6 : 1.9)), P(L * 0.35, w * 1.0), P(-0.01, w * 0.7)], '#6a4a2a', 'wood');
        ctx.fillStyle = '#4a3020'; for (const t of [0.55, 0.72, 0.86]) { const q = P(L * t, (t * 7 % 2 - 1) * w); ctx.beginPath(); ctx.arc(q.x, q.y, w * 0.45, 0, Math.PI * 2); ctx.fill(); }
      } else if (type === 'flail' || type === 'morningstar') {
        let c = P(L * 0.9, 0);
        if (type === 'flail') { const a = P(L * 0.62, 0); c = P(L * 0.95, w * 3.5); ctx.strokeStyle = '#6d737c'; ctx.lineWidth = w * 0.5; ctx.setLineDash([w * 0.6, w * 0.4]); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(c.x, c.y); ctx.stroke(); ctx.setLineDash([]); }
        ctx.fillStyle = metal; for (let k = 0; k < 8; k++) { const an = k / 8 * Math.PI * 2; ctx.beginPath(); ctx.moveTo(c.x + Math.cos(an) * w * 2, c.y + Math.sin(an) * w * 2); ctx.lineTo(c.x + Math.cos(an + 0.2) * w * 3.6, c.y + Math.sin(an + 0.2) * w * 3.6); ctx.lineTo(c.x + Math.cos(an + 0.4) * w * 2, c.y + Math.sin(an + 0.4) * w * 2); ctx.fill(); }
        ctx.beginPath(); ctx.arc(c.x, c.y, w * 2.4, 0, Math.PI * 2); ctx.fill(); outline(ctx, S, metal);
      }
      else if (type === 'mace') { const c = P(L * 0.9, 0); ctx.beginPath(); ctx.arc(c.x, c.y, w * 2.6, 0, Math.PI * 2); ctx.fillStyle = metal; ctx.fill(); ctx.save(); ctx.clip(); metalSheen(S, { x0: c.x - w * 3, x1: c.x + w * 3, y0: c.y - w * 3, y1: c.y + w * 3 }, metal); ctx.restore(); outline(ctx, S, metal); }
      else if (type === 'bat') fill([P(-0.01, -w * 0.7), P(L * 0.4, -w * 0.9), P(L, -w * 1.7), P(L + 0.006, 0), P(L, w * 1.7), P(L * 0.4, w * 0.9), P(-0.01, w * 0.7)], '#c8a06a', 'linen');
      else if (type === 'kanabo') {
        fill([P(-0.01, -w * 0.8), P(L * 0.25, -w * 1.1), P(L, -w * 2.4), P(L + 0.01, 0), P(L, w * 2.4), P(L * 0.25, w * 1.1), P(-0.01, w * 0.8)], '#2a2018', 'wood');
        ctx.fillStyle = '#a7adb6';
        for (let i = 0; i < 9; i++) { const t = 0.35 + (i % 5) * 0.14, sd = i % 2 ? 1 : -1; const q = P(L * t, sd * w * lerp(1.2, 2.3, (t - 0.3) / 0.7)); ctx.beginPath(); ctx.arc(q.x, q.y, w * 0.45, 0, Math.PI * 2); ctx.fill(); }
      }
      break;
    }
    case 'pole': {
      flatFill([P(-L * 0.35, -w * 0.55), P(L, -w * 0.55), P(L, w * 0.55), P(-L * 0.35, w * 0.55)], type === 'staff' ? '#4a3020' : type === 'lance' ? '#8e1d22' : wood);
      if (type === 'spear' || type === 'javelin' || type === 'pike') { const k = type === 'javelin' ? 0.7 : type === 'pike' ? 0.8 : 1; fill([P(L * 0.95, -w * 1.8 * k), P(L * (1 + 0.12 * k), 0), P(L * 0.95, w * 1.8 * k), P(L * 0.9, 0)], metal); }
      else if (type === 'naginata' || type === 'glaive') { flatFill([P(L * 0.97, -w * 1.2), P(L, -w * 1.2), P(L, w * 1.2), P(L * 0.97, w * 1.2)], '#b08d3c'); fill([P(L, -w * 0.9), P(L * 1.12, -w * 1.6), P(L * 1.26, w * 0.6), P(L * 1.18, w * 1.4), P(L, w * 0.9)], metal); }
      else if (type === 'quarterstaff') { for (const t of [-0.33, 0.97]) flatFill([P(L * t, -w * 0.7), P(L * (t + 0.04), -w * 0.7), P(L * (t + 0.04), w * 0.7), P(L * t, w * 0.7)], '#6d737c'); }
      else if (type === 'trident') { flatFill([P(L * 0.92, -w * 2.6), P(L * 0.95, -w * 2.6), P(L * 0.95, w * 2.6), P(L * 0.92, w * 2.6)], metal); for (const o of [-2.4, 0, 2.4]) fill([P(L * 0.94, o * w - w * 0.4), P(L * 1.14, o * w), P(L * 0.94, o * w + w * 0.4)], metal); }
      else if (type === 'halberd') { fill([P(L * 0.84, w * 0.5), P(L * 0.76, w * 6.5), P(L * 1.0, w * 7), P(L * 0.98, w * 0.5)], metal); fill([P(L * 0.9, -w * 0.5), P(L * 0.93, -w * 2.6), P(L * 0.96, -w * 0.5)], metal); fill([P(L * 0.98, -w * 0.8), P(L * 1.14, 0), P(L * 0.98, w * 0.8)], metal); }
      else if (type === 'lance') { fill([P(L * 0.1, -w * 2.6), P(L * 0.16, -w * 2.6), P(L * 1.15, -w * 0.2), P(L * 1.15, w * 0.2), P(L * 0.16, w * 2.6), P(L * 0.1, w * 2.6)], '#c9ced6'); }
      else { const c = P(L * 1.02, 0); const gr = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, w * 3.5); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.35, color && color !== '#c9ced6' ? color : '#7fd0ff'); gr.addColorStop(1, rgba(color && color !== '#c9ced6' ? color : '#7fd0ff', 0.6)); ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(c.x, c.y, w * 2.6, 0, Math.PI * 2); ctx.fill(); }
      break;
    }
    case 'wand':
      if (type === 'dart') { flatFill([P(0, -w * 0.3), P(L * 0.75, -w * 0.3), P(L * 0.75, w * 0.3), P(0, w * 0.3)], wood); fill([P(L * 0.72, -w * 0.6), P(L, 0), P(L * 0.72, w * 0.6)], metal); flatFill([P(-0.01, -w * 1.2), P(0.02, 0), P(-0.01, w * 1.2)], '#c0352d'); break; }
      if (type === 'blowgun') { flatFill([P(-0.02, -w * 0.55), P(L, -w * 0.45), P(L, w * 0.45), P(-0.02, w * 0.55)], '#8a7a3a'); for (const t of [0.3, 0.6]) flatFill([P(L * t, -w * 0.62), P(L * t + 0.008, -w * 0.62), P(L * t + 0.008, w * 0.62), P(L * t, w * 0.62)], '#5a4a2a'); break; }
      flatFill([P(0, -w * 0.4), P(L, -w * 0.25), P(L, w * 0.25), P(0, w * 0.4)], '#2a1a12'); break;
    case 'whip': {
      flatFill([P(-0.01, -w * 0.6), P(0.07, -w * 0.6), P(0.07, w * 0.6), P(-0.01, w * 0.6)], leather);
      if (type === 'net') { const c = P(0.1, w * 3); ctx.strokeStyle = rgba('#c8b890', 0.9); ctx.lineWidth = S.px * 1.2; for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.moveTo(c.x - 0.05, c.y + k * 0.012); ctx.lineTo(c.x + 0.05, c.y + k * 0.012); ctx.stroke(); ctx.beginPath(); ctx.moveTo(c.x + k * 0.02, c.y - 0.03); ctx.lineTo(c.x + k * 0.02, c.y + 0.03); ctx.stroke(); } break; }
      ctx.strokeStyle = type === 'sling' ? '#8a6a4a' : '#3a2418'; ctx.lineWidth = w * (type === 'sling' ? 0.35 : 0.55); ctx.lineCap = 'round';
      const a = P(0.07, 0), b = P(L * 0.55, w * 7), c = P(L, -w * 2);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(b.x, b.y, c.x, c.y); ctx.stroke();
      if (type === 'sling') { ctx.fillStyle = '#6a4a2a'; ctx.beginPath(); ctx.ellipse(b.x, b.y - w * 2, w * 1.6, w * 1.1, 0, 0, Math.PI * 2); ctx.fill(); }
      break;
    }
    case 'bow': {
      ctx.strokeStyle = type === 'yumi' ? '#1a1416' : '#6b4425'; ctx.lineWidth = w * 1.1; ctx.lineCap = 'round';
      const asym = type === 'yumi' ? 0.36 : 0.5;
      const a = P(-L * asym, 0), b = P(L * (1 - asym), 0), m = P(0, w * 6);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(m.x, m.y, b.x, b.y); ctx.stroke();
      ctx.strokeStyle = 'rgba(230,230,230,0.9)'; ctx.lineWidth = S.px; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      break;
    }
    case 'gun': {
      if (WAR_GUNS.has(type)) { drawWarGun(S, type, { P, flatFill, L, w, col: metal }); break; } // V7 (45): fuzil de plasma e lança-granadas
      const long = L > 0.2;
      const bodyCol = dark;
      if (type === 'crossbow' || type === 'handcrossbow' || type === 'heavycrossbow') { flatFill([P(-0.02, -w), P(L, -w * 0.7), P(L, w * 0.7), P(-0.02, w)], wood); ctx.strokeStyle = '#7a7f86'; ctx.lineWidth = w; ctx.beginPath(); const a = P(L * 0.85, -w * 6), b = P(L * 0.85, w * 6); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(P(L * 0.95, 0).x, P(L * 0.95, 0).y, b.x, b.y); ctx.stroke(); break; }
      if (long) {
        flatFill([P(-L * 0.25, -w * 1.4), P(L * 0.1, -w * 1.1), P(L * 0.1, w * 2.6), P(-L * 0.25, w * 2.2)], type === 'shotgun' ? '#6a4325' : '#2b2e33');
        flatFill([P(0, -w * 1.3), P(L * 0.55, -w * 1.2), P(L * 0.55, w * 1.1), P(0, w * 1.2)], bodyCol);
        flatFill([P(L * 0.55, -w * 0.6), P(L, -w * 0.5), P(L, w * 0.3), P(L * 0.55, w * 0.4)], '#3a3d44');
        flatFill([P(L * 0.2, w * 1.1), P(L * 0.28, w * 1.1), P(L * 0.24, w * 3.2), P(L * 0.17, w * 3.2)], '#1a1a1c');
      } else {
        flatFill([P(-0.01, -w * 1.2), P(L, -w * 1.2), P(L, w * 0.5), P(-0.01, w * 0.5)], type === 'revolver' ? '#8a8f97' : bodyCol);
        flatFill([P(-0.008, w * 0.4), P(L * 0.25, w * 0.4), P(L * 0.12, w * 3.2), P(-0.02, w * 3)], type === 'revolver' ? '#5a3a22' : '#1a1a1c');
      }
      break;
    }
    case 'shield': {
      if (info.shape) {
        const u = d, v = n, c = P(L * 0.5, 0);
        shieldPath(ctx, info.shape, c, u, v, L);
        ctx.fillStyle = '#6e4a2a'; ctx.fill(); ctx.strokeStyle = metal; ctx.lineWidth = 0.008; ctx.stroke();
        ctx.fillStyle = metal; ctx.beginPath(); ctx.arc(c.x, c.y, 0.018, 0, Math.PI * 2); ctx.fill();
        break;
      }
      const c = P(0, 0);
      ctx.beginPath(); ctx.ellipse(c.x, c.y, 0.07, 0.085, Math.atan2(d.y, d.x), 0, Math.PI * 2);
      ctx.fillStyle = '#6e4a2a'; ctx.fill(); ctx.strokeStyle = metal; ctx.lineWidth = 0.008; ctx.stroke();
      ctx.fillStyle = metal; ctx.beginPath(); ctx.arc(c.x, c.y, 0.015, 0, Math.PI * 2); ctx.fill();
      break;
    }
    default: break;
  }
}

/** Arma presa ao corpo (bainha/coldre/costas). Retorna a profundidade p/ ordenação. */
export function mountedWeapons(S) {
  const out = [];
  if (S.noRecipeWeapons) return out;
  // W4 (44): a arma que handHeld desenha na mão (armedDraw sem arma de mão = weapons[0]) não aparece também no cinto/costas
  const heldDrawn = !S.prop && S.armedDraw && !(S.r.weapons || []).some(x => x.mount === 'hand') ? (S.r.weapons || [])[0] : null;
  for (const w of S.r.weapons || []) {
    if (w.mount === 'hand' || w.mount === 'offhand') continue;
    if (w === heldDrawn) continue;
    const info = WEAPON_INFO[w.type];
    if (!info) continue;
    const J = S.J;
    let g3, dir;
    if (w.mount === 'back') {
      const L3 = J.levels[3];
      const c = add3(L3.c, app(L3.R, [0, 0, -(L3.zb + 0.03)]));
      dir = app(L3.R, info.kind === 'gun' ? [0.62, 0.78, 0] : [-0.55, 0.83, 0]);
      g3 = add3(c, sc3(dir, -info.len * 0.4));
      if (info.kind === 'blade' || info.kind === 'axe' || info.kind === 'blunt') { dir = sc3(dir, -1); g3 = add3(c, sc3(dir, -info.len * 0.6)); }
    } else if (w.mount === 'holster' || info.kind === 'gun') {
      const L8 = J.levels[8];
      g3 = add3(L8.c, app(L8.R, [-(L8.hw + 0.02), -0.0, 0.01]));
      dir = app(J.legR.Rl, [0, -1, 0.15]);
    } else {
      const L7 = J.levels[7];
      g3 = add3(L7.c, app(L7.R, [L7.hw + 0.012, 0.01, 0.03]));
      dir = app(J.Rp, [0.12, -0.85, -0.5]);
      dir = sc3(dir, 1 / Math.hypot(...dir));
      // empunhadura para cima
      g3 = add3(g3, sc3(dir, -Math.min(0.09, info.len * 0.25)));
    }
    const tip = add3(g3, sc3(dir, info.len));
    const G = S.pr(g3), T = S.pr(tip);
    out.push({ w, g: G, t: T, depth: (G.d + T.d) / 2, sheathed: w.mount !== 'back' || info.kind !== 'blade' });
  }
  return out;
}

/** Contorno do escudo no plano (u = eixo comprido, v = largura), centro c, tamanho L (unidades do corpo). */
function shieldPath(ctx, shape, c, u, v, L, proj = null) {
  const pts = [];
  const at = (a, b) => (proj ? proj(a, b) : { x: c.x + u.x * a + v.x * b, y: c.y + u.y * a + v.y * b });
  if (shape === 'round') for (let i = 0; i < 20; i++) { const t = i / 20 * Math.PI * 2; pts.push(at(Math.cos(t) * L * 0.55, Math.sin(t) * L * 0.55)); }
  else if (shape === 'tower') for (const [a, b] of [[-0.5, -0.36], [0.5, -0.36], [0.56, 0], [0.5, 0.36], [-0.5, 0.36], [-0.56, 0]]) pts.push(at(a * L, b * L));
  else for (const [a, b] of [[-0.48, -0.42], [-0.5, 0], [-0.48, 0.42], [0.05, 0.42], [0.3, 0.3], [0.55, 0], [0.3, -0.3], [0.05, -0.42]]) pts.push(at(a * L, b * L));
  ctx.beginPath(); roundedPoly(ctx, pts, true);
  return pts;
}
/** Escudo no antebraço esquerdo, como disco 3D (escorço correto em qualquer lado). */
function drawShield3D(S, A, w) {
  const info = WEAPON_INFO[w.type];
  const L = (info.len || 0.32) * 1.15;
  const ax = [A.W[0] - A.E[0], A.W[1] - A.E[1], A.W[2] - A.E[2]];
  const al = Math.hypot(...ax) || 1;
  const u = sc3(ax, 1 / al);
  const nrm = app(A.Rf, [A.side * 0.75, 0, 0.66]); // virado para fora e para a frente (lê de frente e de lado)
  const nl = Math.hypot(...nrm) || 1;
  const nn = sc3(nrm, 1 / nl);
  const v = [nn[1] * u[2] - nn[2] * u[1], nn[2] * u[0] - nn[0] * u[2], nn[0] * u[1] - nn[1] * u[0]];
  const c3 = add3(lerp3(A.E, A.W, 0.55), sc3(nn, S.D.foreW * 0.8));
  const proj = (a, b) => S.pr(add3(c3, add3(sc3(u, a), sc3(v, b))));
  const ctx = S.ctx;
  const front = S.pr.dir(nn).d > 0;
  // V8 P-PIPE (P-WAR): escudo-torre da Vanguarda leva a cor da Ordem (cor da armadura; faixa = filete da Ordem); os demais seguem de madeira
  const ord = S.r.clothes.armor?.id === 'vg_plate' && w.type === 'shield_tower' ? S.r.clothes.armor.color : null;
  const col = ord ? (front ? ord : shade(ord, -0.35)) : front ? '#6e4a2a' : '#4a3020';
  const pts = shieldPath(ctx, info.shape || 'heater', null, null, null, L, proj);
  const b = boxOf(pts);
  paintCloth(S, c => { c.beginPath(); roundedPoly(c, pts, true); }, col, 'wood', b, { seed: 77, after: c => {
    if (!front) { c.strokeStyle = rgba('#2a1a10', 0.7); c.lineWidth = 0.01; const a = proj(-L * 0.15, -L * 0.2), z = proj(-L * 0.15, L * 0.2); c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(z.x, z.y); c.stroke(); return; }
    // faixa heráldica e bossa de metal
    const metal = w.color || '#c9ced6';
    c.fillStyle = rgba(ord ? (S.r.clothes.shoulders?.color2 || '#c9a24a') : (w.color2 || '#8e1d22'), 0.85);
    const band = [proj(-L * 0.6, -L * 0.08), proj(L * 0.6, -L * 0.08), proj(L * 0.6, L * 0.08), proj(-L * 0.6, L * 0.08)];
    c.beginPath(); c.moveTo(band[0].x, band[0].y); for (const q of band) c.lineTo(q.x, q.y); c.closePath(); c.fill();
    const bo = proj(0, 0); c.fillStyle = metal; c.beginPath(); c.arc(bo.x, bo.y, L * 0.09, 0, Math.PI * 2); c.fill(); outline(c, S, metal, 0.8);
  } });
  ctx.strokeStyle = w.color || '#a7adb6'; ctx.lineWidth = 0.009; ctx.beginPath(); roundedPoly(ctx, pts, true); ctx.stroke();
}
/** Mão esquerda: escudo (no antebraço) ou segunda arma (mount 'offhand'). */
function offHand(S, A) {
  if (S.prop || S.noRecipeWeapons) return;
  const w = (S.r.weapons || []).find(x => x.mount === 'offhand');
  if (!w) return;
  const info = WEAPON_INFO[w.type];
  if (!info) return;
  if (info.kind === 'shield') { drawShield3D(S, A, w); return; }
  const grip = lerp3(A.W, A.T, 0.45);
  let dir = A.blade ? A.blade.slice() : app(A.Rw, info.kind === 'gun' ? [0, -0.15, 1] : info.kind === 'pole' ? [0, -1, 0.15] : [0, -0.35, 1]); // W4 (44): eixo do IK da lâmina
  if (info.kind === 'pole' && !A.blade) dir = sc3(dir, -1);
  dir = sc3(dir, 1 / (Math.hypot(...dir) || 1));
  dir = poleRest(S, A, info, grip) || dir; // V9 (F3C-7)
  if (info.kind === 'pole') { extend(S, add3(grip, sc3(dir, info.len * 1.14 - 0.12))); extend(S, add3(grip, sc3(dir, -Math.max(0, info.len * 0.35 - 0.12)))); }
  weaponShape(S, w.type, S.pr(grip), S.pr(add3(grip, sc3(dir, info.len))), w.color);
}

/** Arma ou objeto na mão (lado direito). */
export function handHeld(S, A) {
  const claw = monsterLook(S.r)?.claws; // V9 (F3C-7)
  if (claw) claws(S, A, claw);
  if (A.side > 0) { offHand(S, A); return; }
  const prop = S.prop;
  const grip = lerp3(A.W, A.T, 0.45);
  if (prop) { drawProp(S, A, prop, grip); return; }
  if (S.noRecipeWeapons) return;
  const w = (S.r.weapons || []).find(x => x.mount === 'hand') || (S.armedDraw ? (S.r.weapons || [])[0] : null);
  if (!w) return;
  const info = WEAPON_INFO[w.type];
  if (!info) return;
  let dir = A.blade ? A.blade.slice() : app(A.Rw, info.kind === 'gun' ? [0, -0.15, 1] : info.kind === 'pole' ? [0, -1, 0.15] : [0, -0.35, 1]); // W4 (44): eixo do IK da lâmina
  if (info.kind === 'pole' && !A.blade) dir = sc3(dir, -1);
  const n = Math.hypot(...dir) || 1;
  dir = sc3(dir, 1 / n);
  dir = poleRest(S, A, info, grip) || dir; // V9 (F3C-7): haste em repouso passa na frente, sem atravessar o tronco
  if (info.kind === 'pole') { extend(S, add3(grip, sc3(dir, info.len * 1.14 - 0.12))); extend(S, add3(grip, sc3(dir, -Math.max(0, info.len * 0.35 - 0.12)))); }
  else if (monsterLook(S.r)) extend(S, add3(grip, sc3(dir, Math.max(0, info.len - 0.12)))); // ponta do machado/clava com contorno
  const tip = add3(grip, sc3(dir, info.len));
  // W5 (A1b): com a mão de apoio no cabo (rig.js armL.gripTo → A.gripBack), o cabo se estende para trás da mão direita até cobrir a esquerda
  // (a ponta não muda; hastes 'pole' já têm 0,35·L de haste atrás da mão)
  if (A.gripBack && (info.kind === 'blade' || info.kind === 'axe' || info.kind === 'blunt')) {
    const ext = A.gripBack + 0.03;
    weaponShape(S, w.type, S.pr(add3(grip, sc3(dir, -ext))), S.pr(tip), w.color, { hilt: ext + 0.04 });
    return;
  }
  weaponShape(S, w.type, S.pr(grip), S.pr(tip), w.color);
}

function drawProp(S, A, prop, grip) {
  const ctx = S.ctx;
  if (prop === 'skateboard') return;
  if (prop === 'rod') {
    // vara de pesca: sai da mão para a frente e para cima; linha caindo da ponta
    let dir = app(A.Rw, [0, -0.25, 1]);
    dir = sc3(dir, 1 / (Math.hypot(...dir) || 1));
    const butt = S.pr(add3(grip, sc3(dir, -0.12))), tip3 = add3(grip, sc3(dir, 0.85)), tip = S.pr(tip3);
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#2a1d16'; ctx.lineWidth = 0.007; ctx.beginPath(); ctx.moveTo(butt.x, butt.y); ctx.lineTo(S.pr(add3(grip, sc3(dir, 0.12))).x, S.pr(add3(grip, sc3(dir, 0.12))).y); ctx.stroke();
    ctx.strokeStyle = '#6b4a2a'; ctx.lineWidth = 0.004; ctx.beginPath(); ctx.moveTo(butt.x, butt.y); ctx.lineTo(tip.x, tip.y); ctx.stroke();
    const reel = S.pr(add3(grip, sc3(dir, 0.05)));
    ctx.fillStyle = '#8a8f97'; ctx.beginPath(); ctx.arc(reel.x, reel.y + 0.008, 0.009, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(235,235,235,0.7)'; ctx.lineWidth = S.px * 0.8; ctx.beginPath(); ctx.moveTo(tip.x, tip.y); ctx.quadraticCurveTo(tip.x + 0.02, tip.y + 0.2, tip.x + 0.01, Math.max(tip.y + 0.3, -0.01)); ctx.stroke();
    return;
  }
  if (prop === 'tray') { // V9 (3.1): bandeja nivelada, apoiada nas DUAS mãos (antes: 15 cm, torta, só na direita: ninguém via)
    const c = S.pr([0, grip[1] + 0.012, grip[2] + 0.03]);
    ctx.save(); ctx.translate(c.x, c.y); paintHandProp(ctx, prop, S.px); ctx.restore(); return;
  }
  const p = S.pr(grip);
  const up = S.pr.dir(app(A.Rw, [0, 0, 1]));
  const ang = Math.atan2(up.y, up.x) + Math.PI / 2;
  ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(ang);
  if (HAND_PROPS[prop]) { paintHandProp(ctx, prop, S.px); ctx.restore(); return; } // V8 W2 G6: objetos novos (handProps.js)
  if (prop === 'cup') { polyFill(S, [{ x: -0.016, y: -0.03 }, { x: 0.016, y: -0.03 }, { x: 0.013, y: 0.012 }, { x: -0.013, y: 0.012 }], '#e8e2d6', 'silk'); ctx.fillStyle = '#5a2a14'; ctx.beginPath(); ctx.ellipse(0, -0.03, 0.016, 0.004, 0, 0, Math.PI * 2); ctx.fill(); }
  else if (prop === 'food') { ctx.fillStyle = '#c87a3a'; ctx.beginPath(); ctx.ellipse(0, -0.012, 0.024, 0.016, 0.3, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = rgba('#fff2c0', 0.5); ctx.beginPath(); ctx.ellipse(-0.006, -0.018, 0.01, 0.005, 0.3, 0, Math.PI * 2); ctx.fill(); }
  else if (prop === 'grenade') {
    const g = ctx.createRadialGradient(-0.004, -0.006, 0, 0, 0, 0.016);
    g.addColorStop(0, '#7b8a4a'); g.addColorStop(0.7, '#3c4a2a'); g.addColorStop(1, '#1e2414');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, -0.004, 0.012, 0.015, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = S.px; ctx.beginPath(); ctx.moveTo(-0.012, -0.004); ctx.lineTo(0.012, -0.004); ctx.stroke();
    ctx.fillStyle = '#8a8f97'; ctx.fillRect(-0.004, -0.024, 0.008, 0.007); ctx.strokeStyle = '#c9ced6'; ctx.beginPath(); ctx.arc(0.007, -0.024, 0.004, 0, Math.PI * 2); ctx.stroke();
  }
  else { polyFill(S, [{ x: -0.014, y: -0.022 }, { x: 0.014, y: -0.022 }, { x: 0.014, y: 0.012 }, { x: -0.014, y: 0.012 }], '#7a5233', 'leather'); }
  ctx.restore();
}

// ---------------------------------------------------------------- V9 (F3C-7): corpo dos monstros do bestiário (por cima do tronco)
/** Tanga rasgada com 4 abas presas à cintura (frente, costas, dois lados) — cobre o "calção" de quem não veste nada embaixo. */
function loincloth(S, color) {
  const J = S.J, L = J.levels[8];
  const at = (x, y, z) => S.pr(add3(L.c, app(L.R, [x, y, z])));
  const hw = L.hw + 0.012, zf = L.zf + 0.018, zb = L.zb + 0.018, drop = 0.15;
  const flaps = [
    { n: [0, 0, 1], top: [[-hw * 0.72, zf], [hw * 0.72, zf]] }, { n: [0, 0, -1], top: [[hw * 0.72, -zb], [-hw * 0.72, -zb]] },
    { n: [1, 0, 0], top: [[hw, zf * 0.6], [hw, -zb * 0.6]] }, { n: [-1, 0, 0], top: [[-hw, -zb * 0.6], [-hw, zf * 0.6]] },
  ];
  const ctx = S.ctx;
  const facing = f => { const v = app(L.R, f.n); return v[0] * S.pr.sin + v[2] * S.pr.cos; };
  for (const f of flaps.filter(f => facing(f) > 0.25).sort((a, b) => facing(a) - facing(b))) {
    const [[x0, z0], [x1, z1]] = f.top, out = 1.12;
    const pts = [at(x0, 0.03, z0), at(x1, 0.03, z1), at(x1 * out, -drop * 0.72, z1 * out), at((x0 + x1) / 2 + (x1 - x0) * 0.2, -drop * 0.55, (z0 + z1) / 2 * out), at((x0 + x1) / 2 * out, -drop, (z0 + z1) / 2 * out), at(x0 + (x1 - x0) * 0.22, -drop * 0.6, (z0 + z1) / 2 * out), at(x0 * out, -drop * 0.82, z0 * out)];
    const col = facing(f) > 0.5 ? color : shade(color, -0.18);
    ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); for (const p of pts) ctx.lineTo(p.x, p.y); ctx.closePath();
    ctx.fillStyle = col; ctx.fill(); outline(ctx, S, col, 1.2);
  }
  // cós
  const a = levelEdges(S, 7, 0.02), b = levelEdges(S, 8, 0.02);
  const y0 = lerp(a.y, b.y, 0.45), y1 = lerp(a.y, b.y, 1.05);
  ctx.beginPath(); ctx.moveTo(a.l, y0); ctx.quadraticCurveTo((a.l + a.r) / 2, y0 + 0.012, a.r, y0); ctx.lineTo(b.r, y1); ctx.quadraticCurveTo((b.l + b.r) / 2, y1 + 0.012, b.l, y1); ctx.closePath();
  const belt = shade(color, -0.3);
  ctx.fillStyle = belt; ctx.fill(); outline(ctx, S, belt, 1);
  if (S.r.name === 'Kobold' && b.vis > 0.3) { ctx.fillStyle = '#d8d0b4'; ctx.beginPath(); ctx.ellipse(b.cx, (y0 + y1) / 2 + 0.006, 0.016, 0.018, 0, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#1a1210'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(b.cx + s * 0.006, (y0 + y1) / 2 + 0.003, 0.0038, 0, Math.PI * 2); ctx.fill(); } }
}
/** Costelas, esterno/coluna e rasgos de pele (carniçal); tearsOnly = só os rasgos (zumbi, por cima da roupa). */
function ribs(S, tearsOnly = false) {
  const ctx = S.ctx;
  const line = (pts, color, w) => { ctx.strokeStyle = color; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y); ctx.stroke(); };
  for (const side of tearsOnly ? [] : [1, -1]) {
    for (const [i, dy] of [[2, -0.012], [3, -0.002], [4, 0], [5, 0.004]]) for (const s of [-1, 1]) {
      const pts = [0.14, 0.4, 0.66, 0.9].map((u, k) => torsoSurf(S, i, s * u, side, 0.006, dy - k * 0.008));
      if (pts[1].vis < 0.2) continue;
      line(pts.map(p => ({ x: p.x, y: p.y + 0.009 })), 'rgba(40,26,18,0.7)', 0.009);
      line(pts, 'rgba(216,210,184,0.8)', 0.0046);
    }
    const mid = [1, 2, 3, 4, 5, 6, 7].map(i => torsoSurf(S, i, 0, side, 0.008));
    if (mid[2].vis < 0.3) continue;
    if (side > 0) line(mid.slice(0, 5), 'rgba(40,26,18,0.6)', 0.008);
    else for (const p of mid) { ctx.fillStyle = '#d8d2b8'; ctx.strokeStyle = 'rgba(40,26,18,0.8)'; ctx.lineWidth = S.px * 1.3; ctx.beginPath(); ctx.ellipse(p.x, p.y, 0.011, 0.008, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  }
  for (const [i, u, side, sz] of [[5, -0.55, 1, 0.04], [2, 0.62, 1, 0.026], [4, 0.3, -1, 0.042]]) {
    const p = torsoSurf(S, i, u, side, 0.008);
    if (p.vis < 0.25) continue;
    const w = sz * Math.min(1, p.vis + 0.2);
    const pts = [[-0.75, -1.05], [-0.15, -0.4], [0.2, -0.5], [0.4, 0.15], [0.8, 1.05], [0.05, 0.45], [-0.25, 0.6], [-0.4, -0.15]].map(([x, y]) => ({ x: p.x + x * w, y: p.y + y * sz }));
    ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); for (const q of pts) ctx.lineTo(q.x, q.y); ctx.closePath();
    ctx.fillStyle = '#4a1a1c'; ctx.fill(); ctx.strokeStyle = 'rgba(150,104,92,0.9)'; ctx.lineWidth = S.px * 2; ctx.stroke();
    for (const k of [-0.3, 0.3]) line([{ x: p.x - w * 0.55, y: p.y + sz * (k - 0.1) }, { x: p.x + w * 0.45, y: p.y + sz * (k + 0.2) }], 'rgba(200,188,152,0.85)', 0.0036);
  }
}
/** Faixas de múmia cobrindo todo o tronco e a bacia (braços, pernas e cabeça pelo padrão de pele). */
function wrappedTorso(S) {
  const ctx = S.ctx, n = S.J.levels.length - 1;
  const o = torsoOutline(S, 1, n, 0.006);
  const pts = [...o.L, ...o.R.slice().reverse()];
  ctx.save();
  ctx.beginPath(); roundedPoly(ctx, pts, true);
  ctx.fillStyle = '#c9bb95'; ctx.fill();
  ctx.clip();
  const b = boxOf(pts);
  const tilt = 0.045 * Math.cos(S.theta - S.J.yawAt[3]);
  for (const [color, width, off] of [['#4a3a24', 0.008, 0], ['rgba(248,240,214,0.85)', 0.007, 0.011]].slice(0, S.detail < 1 ? 1 : 2)) {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath();
    for (let k = 0, y = b.y0 - 0.05; y < b.y1 + 0.05; y += 0.043, k++) {
      const t = k % 2 ? tilt : -tilt * 0.6;
      ctx.moveTo(b.x0 - 0.02, y - t + off); ctx.quadraticCurveTo((b.x0 + b.x1) / 2, y + 0.012 + off, b.x1 + 0.02, y + t + off);
    }
    ctx.stroke();
  }
  if (S.detail > 0) cylShade(ctx, S, { x: (b.x0 + b.x1) / 2, y: b.y0 }, { x: (b.x0 + b.x1) / 2, y: b.y1 }, (b.x1 - b.x0) / 2, { k: 1 });
  ctx.restore();
  ctx.beginPath(); roundedPoly(ctx, pts, true); outline(ctx, S, '#8a7a5a', 1);
  // ponta de faixa solta no quadril
  const L = S.J.levels[8], a = S.pr(add3(L.c, app(L.R, [-L.hw - 0.008, 0, 0.02])));
  const sway = 0.02 * Math.sin((S.animT || 0) * Math.PI * 2);
  ctx.beginPath(); ctx.moveTo(a.x - 0.012, a.y - 0.008); ctx.quadraticCurveTo(a.x - 0.05 + sway, a.y + 0.09, a.x - 0.03 + sway * 1.6, a.y + 0.19); ctx.lineTo(a.x - 0.008 + sway * 1.6, a.y + 0.17); ctx.quadraticCurveTo(a.x - 0.022 + sway, a.y + 0.08, a.x + 0.012, a.y + 0.004); ctx.closePath();
  ctx.fillStyle = '#d3c6a0'; ctx.fill(); outline(ctx, S, '#8a7a5a', 1);
}
function monsterTorso(S) {
  const M = monsterLook(S.r);
  if (!M) return;
  if (M.wraps) wrappedTorso(S);
  if (M.ribs) ribs(S);
  if (M.tears) ribs(S, true);
  if (M.loin) loincloth(S, M.loin);
}
/** Três garras saindo da mão. */
function claws(S, A, color) {
  const ctx = S.ctx;
  const d = norm3(A.W, A.T), side = app(A.Rw, [1, 0, 0]), fwd = app(A.Rw, [0, 0, 1]);
  const base = lerp3(A.W, A.T, 0.82);
  for (const k of [-1, 0, 1]) {
    const b = add3(base, sc3(side, k * 0.017));
    const tip = add3(add3(b, sc3(d, 0.04)), add3(sc3(fwd, 0.018), sc3(side, k * 0.006)));
    const p = S.pr(add3(b, sc3(side, -0.008))), q = S.pr(add3(b, sc3(side, 0.008))), t = S.pr(tip), m = S.pr(add3(add3(b, sc3(d, 0.035)), sc3(fwd, 0.003)));
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.quadraticCurveTo(m.x, m.y, t.x, t.y); ctx.lineTo(q.x, q.y); ctx.closePath();
    ctx.fillStyle = color; ctx.fill(); outline(ctx, S, color, 1.1);
  }
}
const norm3 = (a, b) => { const v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; return sc3(v, 1 / (Math.hypot(...v) || 1)); };

/**
 * V9 (F3C-7): haste na mão FORA de golpe — empunhada em diagonal para cima e para a frente (na vista de lado passa na frente do
 * corpo, nunca atravessa o tronco). O ângulo se ajusta para a ponta não passar do topo do quadro. null = regra de antes (golpe).
 */
function poleRest(S, A, info, grip) {
  if (info.kind !== 'pole' || A.blade || /attack|atk_|gk_|gkv_|hs_|war_|shoot|cast|throw|dea[dt]|fall|lie|sleep|land|get_up|flip/.test(S.animName)) return null;
  const up = Math.max(0, Math.min(0.9, (1.17 - grip[1]) / (info.len * 1.14)));
  const R = S.J.levels[3].R;
  return add3(sc3(app(R, [0, 0, 1]), Math.sqrt(1 - up * up)), [0, up, 0]);
}

/**
 * V9 (F3C-7): asas com ossos, dedos, membrana recortada e dobras (diabo) ou três fileiras de penas. Batem nas animações em ciclo
 * (o dobro ao andar/correr/voar); o movimento só fecha a asa em x, então não passa da largura de antes.
 */
function drawWings(S, id, col) {
  const J = S.J, ctx = S.ctx, L2 = J.levels[2];
  const moving = /walk|run|fly/.test(S.animName);
  const f = ANIMS[S.animName]?.loop ? 0.35 * Math.sin((S.animT || 0) * Math.PI * 2 * (moving ? 2 : 1)) : 0;
  const feathered = id === 'wings';
  for (const s of [-1, 1]) {
    const root = add3(L2.c, app(L2.R, [s * 0.04, -0.02, -(L2.zb + 0.02)]));
    const P3 = ([x, y, z]) => { const a = Math.abs(x); return add3(root, app(L2.R, [s * a * (1 - Math.abs(f) * 0.25), y + f * a * 0.3, z - f * a * 0.25])); };
    const P = v => S.pr(P3(v));
    const elbow = [0.17, 0.17, -0.08], wrist = [0.27, 0.27, -0.1];
    const poly = pts => { ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y); ctx.closePath(); };
    const bone = (list, w0, w1, color) => {
      const pts = list.map(P), tp = pts.map((p, i) => { const w = lerp(w0, w1, i / (pts.length - 1)); return { x: p.x, y: p.y, l: w, r: w }; });
      tubePath(ctx, tp); ctx.fillStyle = color; ctx.fill(); outline(ctx, S, color, 0.9);
    };
    if (feathered) {
      const feather = (from, to, w, color) => {
        const a = P(from), b = P(to), d = norm(b.x - a.x, b.y - a.y), nx = -d.y * w, ny = d.x * w;
        const m = { x: lerp(a.x, b.x, 0.62), y: lerp(a.y, b.y, 0.62) };
        ctx.beginPath(); ctx.moveTo(a.x + nx * 0.5, a.y + ny * 0.5); ctx.quadraticCurveTo(m.x + nx * 1.5, m.y + ny * 1.5, b.x, b.y); ctx.quadraticCurveTo(m.x - nx * 1.5, m.y - ny * 1.5, a.x - nx * 0.5, a.y - ny * 0.5); ctx.closePath();
        ctx.fillStyle = color; ctx.fill(); outline(ctx, S, color, 1);
        ctx.strokeStyle = rgba(deepen(color, 0.5), 0.55); ctx.lineWidth = S.px; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(lerp(a.x, b.x, 0.86), lerp(a.y, b.y, 0.86)); ctx.stroke();
      };
      // rêmiges (da mão), secundárias (do antebraço) e coberteiras por cima
      for (const [from, to] of [[[0.3, 0.26, -0.1], [0.4, -0.06, -0.1]], [[0.33, 0.28, -0.1], [0.43, 0.04, -0.11]], [[0.35, 0.29, -0.1], [0.43, 0.17, -0.11]], [[0.27, 0.25, -0.1], [0.34, -0.15, -0.09]]]) feather(from, to, 0.024, shade(col, -0.22));
      for (let k = 0; k < 4; k++) { const t = k / 3; feather([lerp(0.07, 0.25, t), lerp(0.03, 0.23, t), -0.08], [lerp(0.09, 0.3, t), lerp(-0.27, -0.13, t), -0.08], 0.028, shade(col, k % 2 ? -0.08 : 0.02)); }
      for (let k = 0; k < 5; k++) { const t = k / 4; feather([lerp(0.04, 0.3, t), lerp(0.04, 0.28, t), -0.09], [lerp(0.07, 0.37, t), lerp(-0.12, 0.1, t), -0.1], 0.026, shade(col, 0.12)); }
      bone([[0.02, 0.01, -0.02], elbow, wrist, [0.38, 0.29, -0.1]], 0.026, 0.008, shade(col, 0.2));
    } else {
      const tips = [[0.41, 0.33, -0.1], [0.43, 0.09, -0.11], [0.35, -0.17, -0.1], [0.18, -0.27, -0.07]];
      const edge = [wrist, ...tips, [0.05, -0.13, -0.02]];
      // membrana: borda recortada (cada vão puxado para o punho)
      ctx.beginPath();
      const p0 = P([0.02, 0.01, -0.02]); ctx.moveTo(p0.x, p0.y);
      for (const v of [elbow, wrist, tips[0]]) { const p = P(v); ctx.lineTo(p.x, p.y); }
      const pull = (a, b) => P([lerp(lerp(a[0], b[0], 0.5), wrist[0], 0.3), lerp(lerp(a[1], b[1], 0.5), wrist[1], 0.3), lerp(a[2], b[2], 0.5)]);
      for (let i = 1; i < edge.length - 1; i++) { const c = pull(edge[i], edge[i + 1]), p = P(edge[i + 1]); ctx.quadraticCurveTo(c.x, c.y, p.x, p.y); }
      ctx.closePath();
      const mem = shade(col, -0.05);
      ctx.fillStyle = mem; ctx.fill();
      ctx.save(); ctx.clip();
      const w = P(wrist);
      for (let i = 0; i < tips.length - 1; i++) { // dobras: meia-fatia escura e meia clara em cada vão
        const a = P(tips[i]), b = P(tips[i + 1]), m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        poly([w, a, m]); ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fill();
        poly([w, m, b]); ctx.fillStyle = 'rgba(255,220,200,0.09)'; ctx.fill();
      }
      poly([w, P(tips[3]), P([0.05, -0.13, -0.02]), P(elbow)]); ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fill();
      ctx.restore();
      outline(ctx, S, mem, 1.2);
      const bc = shade(col, 0.13);
      for (const t of tips.slice(1)) bone([wrist, [lerp(wrist[0], t[0], 0.55), lerp(wrist[1], t[1], 0.5) + 0.012, t[2]], t], 0.006, 0.0015, bc);
      bone([[0.02, 0.01, -0.02], elbow, wrist, tips[0]], 0.015, 0.004, bc);
      const c0 = P(wrist), c1 = P([0.28, 0.3, -0.088]); // garra do polegar
      ctx.strokeStyle = '#b9ab8c'; ctx.lineWidth = 0.007; ctx.beginPath(); ctx.moveTo(c0.x, c0.y); ctx.lineTo(c1.x, c1.y); ctx.stroke();
    }
    extend(S, P3([0.31, feathered ? 0.21 : 0.23, -0.1])); // recuado: o acabamento soma 0,2 m de folga
    extend(S, P3([0.2, -0.13, -0.09]));
  }
}

/** Ponto 3D que passa da caixa das juntas: o acabamento (contorno e luz, painter.finish) precisa alcançá-lo. */
function extend(S, p3) { if (S.r.feat?.legs !== 'horse') (S.xbb || (S.xbb = [])).push(p3); }

// ---------------------------------------------------------------- lanterna (gear.flashlight)
/** Lanterna na mão (aponta para onde a mão aponta), na cabeça (faixa) ou presa no peito. */
export function drawFlashlight(S, A, where) {
  const ctx = S.ctx;
  const on = S.flash[2] === '1';
  const lc = S.flash.length >= 9 ? '#' + S.flash.slice(3, 9) : '#fffbe6';
  let base, dir;
  if (where === 'hand' && A) {
    base = lerp3(A.W, A.T, 0.4);
    // V5 (33): o tubo segue a mão (eixo do antebraço → dedos) com a ponta para a frente e um pouco para baixo,
    // como o facho da luz (items/gear.js) — antes saía perpendicular à mão e ficava de pé, "para cima"
    dir = app(A.Rw, [0, -1, -0.09]);
  } else if (where === 'head' && S.HC) {
    const HC = S.HC;
    base = HC.P3(0.32, 0.28, 0.98);
    dir = app(HC.Rh, [0, -0.05, 1]);
    // faixa elástica
    const a = HC.surf(-0.95, 0.24, 0.02), m = HC.surf(0, 0.3, 0.06), b = HC.surf(0.95, 0.24, 0.02);
    ctx.strokeStyle = '#1e1f24'; ctx.lineWidth = Math.max(S.px * 1.4, HC.H * 0.04); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(m.x, m.y, b.x, b.y); ctx.stroke();
  } else if (where === 'chest') {
    const L3 = S.J.levels[3];
    base = add3(L3.c, app(L3.R, [0.04, 0.01, L3.zf + 0.012]));
    dir = app(L3.R, [0, 0, 1]);
  } else return;
  dir = sc3(dir, 1 / (Math.hypot(...dir) || 1));
  const len = where === 'hand' ? 0.11 : 0.05, rad = where === 'hand' ? 0.011 : 0.009;
  const back = add3(base, sc3(dir, -len * 0.45)), front = add3(base, sc3(dir, len * 0.55));
  const B = S.pr(back), F = S.pr(front);
  const tp = [{ x: B.x, y: B.y, l: rad * 0.85, r: rad * 0.85 }, { x: F.x, y: F.y, l: rad * 1.15, r: rad * 1.15 }];
  tubePath(ctx, tp); ctx.fillStyle = '#26282e'; ctx.fill();
  ctx.save(); ctx.clip(); cylShade(ctx, S, tp[0], tp[1], rad, { gloss: 0.8 }); ctx.restore();
  tubePath(ctx, tp); outline(ctx, S, '#26282e', 0.8);
  // lente (só aparece se aponta para a câmera ou de lado)
  const facing = S.pr.dir(dir).d;
  const lensR = rad * 1.05 * Math.max(0.3, Math.abs(facing));
  const d2 = norm(F.x - B.x, F.y - B.y);
  if (facing > -0.2) {
    ctx.save(); ctx.translate(F.x, F.y); ctx.rotate(Math.atan2(d2.y, d2.x));
    ctx.fillStyle = on ? lc : '#9aa4ae';
    ctx.beginPath(); ctx.ellipse(0, 0, lensR * 0.55, rad * 1.1, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  if (on) {
    const r = rad * (facing > 0.3 ? 5 : 3);
    const g = ctx.createRadialGradient(F.x, F.y, 0, F.x, F.y, r);
    g.addColorStop(0, 'rgba(255,252,230,0.95)'); g.addColorStop(0.3, 'rgba(255,240,190,0.5)'); g.addColorStop(1, 'rgba(255,230,160,0)');
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(F.x, F.y, r, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
}

// ---------------------------------------------------------------- objetos no chão sob os pés (skate)
export function drawUnderProp(S) {
  if (S.prop !== 'skateboard') return;
  const ctx = S.ctx, J = S.J, D = S.D;
  // prancha alinhada aos pés (ou à frente do corpo se um pé saiu dela)
  const a3 = [J.legL.ball[0], 0.018, J.legL.ball[2] + D.footL * 0.4], b3 = [J.legL.ball[0], 0.018, J.legL.ball[2] - D.footL * 2.4];
  const fw = [0, 0, 1];
  void fw;
  const pts = [];
  const across = [0.06, 0, 0];
  for (const [p, s] of [[a3, 1], [b3, -1]]) for (const q of [-1, 1]) pts.push(S.pr(add3(p, [across[0] * q, 0, s * 0.02])));
  const top = hull(pts);
  ctx.beginPath(); roundedPoly(ctx, top, true); ctx.fillStyle = '#2a2a30'; ctx.fill();
  ctx.strokeStyle = '#c0384a'; ctx.lineWidth = 0.004; ctx.stroke();
  for (const p of [a3, b3]) for (const q of [-1, 1]) { const w = S.pr(add3(p, [q * 0.045, -0.012, -Math.sign(p[2] - (a3[2] + b3[2]) / 2) * 0.03])); ctx.fillStyle = '#e8e2d6'; ctx.beginPath(); ctx.arc(w.x, w.y, 0.008, 0, Math.PI * 2); ctx.fill(); }
}

// ---------------------------------------------------------------- implantes cibernéticos (acc.implant / acc.cyberarm)
const glowOn = (S, ctx, col, k = 1) => { ctx.shadowColor = col; ctx.shadowBlur = Math.max(2, S.pxInv * 0.006 * k); };
const glowOff = ctx => { ctx.shadowBlur = 0; ctx.shadowColor = 'rgba(0,0,0,0)'; };
/** Braço mecânico: lado(s) do personagem. */
export function cyberArmSide(S, A) {
  const id = S.r.acc?.cyberarm?.id;
  if (!id || id === 'none') return false;
  return id === 'both' || (id === 'left' && A.side > 0) || (id === 'right' && A.side < 0);
}
export function implantGlow(S) { const c = S.r.acc?.implant?.color; return c && /^#[0-9a-f]{6}$/i.test(c) ? c : '#3fe0ff'; }
export function drawImplants(S, phase, A) {
  const ctx = S.ctx;
  const imp = S.r.acc?.implant?.id || 'none';
  if (phase === 'arm' && A && cyberArmSide(S, A)) {
    const col = S.r.acc.cyberarm.color || '#8a8f97';
    const glow = implantGlow(S);
    const smp = armSamplesFn(S, A);
    for (const [f0, f1] of [[0, 0.52], [0.53, 1]]) {
      const pts = tubeFromFn(S, smp, f0, f1, 0.001);
      tubePath(ctx, pts); ctx.fillStyle = col; ctx.fill();
      ctx.save(); ctx.clip();
      const a0 = pts[0], a1 = pts[pts.length - 1];
      cylShade(ctx, S, a0, a1, (a0.l + a0.r) / 2, { gloss: 1.2, k: 1.3 });
      const b = { x0: Math.min(a0.x, a1.x) - 0.05, x1: Math.max(a0.x, a1.x) + 0.05, y0: Math.min(a0.y, a1.y) - 0.05, y1: Math.max(a0.y, a1.y) + 0.05 };
      metalSheen(S, b, col);
      // placas e linha de energia
      ctx.strokeStyle = rgba('#000000', 0.45); ctx.lineWidth = S.px * 1.2;
      for (let i = 1; i < pts.length - 1; i += 2) { const p = pts[i]; ctx.beginPath(); ctx.moveTo(p.x - p.l, p.y); ctx.lineTo(p.x + p.r, p.y + 0.004); ctx.stroke(); }
      glowOn(S, ctx, glow); ctx.strokeStyle = glow; ctx.lineWidth = Math.max(S.px * 1.2, 0.0025);
      ctx.beginPath(); ctx.moveTo(a0.x, a0.y); ctx.lineTo(a1.x, a1.y); ctx.stroke(); glowOff(ctx);
      ctx.restore();
      tubePath(ctx, pts); outline(ctx, S, col, 1);
    }
    // junta do cotovelo
    const e = S.pr(A.E);
    ctx.fillStyle = shade(col, -0.35); ctx.beginPath(); ctx.arc(e.x, e.y, S.D.foreW * 0.42, 0, Math.PI * 2); ctx.fill();
    glowOn(S, ctx, glow); ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(e.x, e.y, S.D.foreW * 0.14, 0, Math.PI * 2); ctx.fill(); glowOff(ctx);
    return;
  }
  if (phase === 'face' && S.HC) drawCyberFace(S, S.HC); // V7 (U-gente): olho-câmera, androide, antena, circuitos
  if (phase === 'face' && S.HC && imp !== 'none') {
    const HC = S.HC, glow = implantGlow(S);
    if (imp === 'face_lines' && HC.cos > -0.1) {
      const lines = [[[0.45, 0.24], [0.62, 0.12], [0.62, -0.05], [0.5, -0.16]], [[0.7, 0.05], [0.8, -0.12], [0.72, -0.28]], [[0.3, 0.3], [0.5, 0.36]]];
      glowOn(S, ctx, glow, 1.2); ctx.strokeStyle = glow; ctx.lineWidth = Math.max(S.px * 1.1, HC.H * 0.012); ctx.lineCap = 'round';
      for (const ln of lines) { const P = ln.map(([x, y]) => HC.surf(-x, y, 0.03)); if (P.every(p => p.vis < 0.1)) continue; ctx.beginPath(); ctx.moveTo(P[0].x, P[0].y); for (const p of P.slice(1)) ctx.lineTo(p.x, p.y); ctx.stroke(); ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(P[P.length - 1].x, P[P.length - 1].y, HC.H * 0.014, 0, Math.PI * 2); ctx.fill(); }
      glowOff(ctx);
    } else if (imp === 'cyber_eye' && HC.cos > 0) {
      const ex = 0.4 + (S.r.face.eyeSpacing - 0.5) * 0.12;
      const p = HC.surf(-ex, 0.0, 0.05);
      if (p.vis > 0.1) {
        const fx = Math.max(0.3, Math.abs(HC.fx(-ex, 0)));
        ctx.strokeStyle = '#8a8f97'; ctx.lineWidth = HC.H * 0.03;
        ctx.beginPath(); ctx.ellipse(p.x, p.y, HC.W * 0.13 * fx, HC.H * 0.07, 0, 0, Math.PI * 2); ctx.stroke();
        glowOn(S, ctx, glow, 1.5); ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(p.x, p.y, HC.H * 0.022, 0, Math.PI * 2); ctx.fill(); glowOff(ctx);
        ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(p.x, p.y, HC.H * 0.008, 0, Math.PI * 2); ctx.fill();
      }
    } else if (imp === 'jaw_plate' && HC.cos > -0.3) {
      const pts = [[-0.98, -0.05], [-0.95, -0.25], [-0.72, -0.4], [-0.4, -0.47], [-0.35, -0.3], [-0.6, -0.18], [-0.8, -0.02]].map(([x, y]) => HC.surf(x, y, 0.035));
      if (pts.some(p => p.vis > 0.05)) {
        const col = S.r.acc.implant.color2 || '#8a8f97';
        ctx.beginPath(); roundedPoly(ctx, pts, true); ctx.fillStyle = '#7a7f86'; ctx.fill();
        ctx.save(); ctx.clip(); metalSheen(S, boxOf(pts), '#9aa0aa'); ctx.restore();
        ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = S.px; ctx.stroke();
        ctx.fillStyle = 'rgba(30,30,34,0.9)'; for (const q of [pts[1], pts[3]]) { ctx.beginPath(); ctx.arc(q.x, q.y, HC.H * 0.012, 0, Math.PI * 2); ctx.fill(); }
        glowOn(S, ctx, glow); ctx.strokeStyle = glow; ctx.lineWidth = Math.max(S.px, HC.H * 0.01); ctx.beginPath(); ctx.moveTo(pts[1].x, pts[1].y); ctx.lineTo(pts[4].x, pts[4].y); ctx.stroke(); glowOff(ctx);
        void col;
      }
    } else if (imp === 'neck_port' && Math.abs(HC.sin) > 0.3) {
      const s = HC.sin > 0 ? 1 : -1;
      for (const y of [-0.3, -0.42]) { const p = S.pr(HC.P3(s * 0.85, y, -0.35)); glowOn(S, ctx, glow); ctx.fillStyle = '#14161c'; ctx.beginPath(); ctx.arc(p.x, p.y, HC.H * 0.055, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = glow; ctx.lineWidth = HC.H * 0.016; ctx.stroke(); glowOff(ctx); ctx.fillStyle = '#f4fbff'; ctx.beginPath(); ctx.arc(p.x, p.y, HC.H * 0.016, 0, Math.PI * 2); ctx.fill(); }
    }
  }
  if (phase === 'torso') drawCyberTorso(S); // V7 (U-gente): tatuagem neon
  if (phase === 'torso' && imp === 'spine') {
    const back = torsoSurf(S, 4, 0, -1);
    if (back.vis > 0.1) {
      const glow = implantGlow(S);
      for (let i = 1; i <= 8; i++) { const p = torsoSurf(S, i, 0, -1, 0.004); ctx.fillStyle = '#6d737c'; ctx.fillRect(p.x - 0.009, p.y - 0.006, 0.018, 0.012); glowOn(S, ctx, glow); ctx.fillStyle = glow; ctx.fillRect(p.x - 0.003, p.y - 0.002, 0.006, 0.004); glowOff(ctx); }
    }
  }
}

/** Brilho mágico nas mãos (conjurar). */
export function castGlow(S, A, k = 1) {
  const ctx = S.ctx;
  const p = S.pr(lerp3(A.W, A.T, 0.7));
  const r = 0.04 * k;
  const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(190,150,255,0.95)'); g.addColorStop(0.6, 'rgba(140,90,255,0.6)'); g.addColorStop(1, 'rgba(140,90,255,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
}
export { mix, clamp };
