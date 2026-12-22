// V9 (2.1e) — PROTÓTIPO (só QA, não é código do jogo): colisão contínua "colide e desliza" para o token no plano XZ.
// Cada segmento que bloqueia é o retângulo da parede (a–b × espessura) inflado pelo raio do corpo (faces, pontas retas e cantos
// arredondados; objeto sem espessura = cápsula). O centro do token anda em linha reta até o 1º contato (tempo de impacto exato), para 1 mm antes,
// tira da sobra a componente contra a normal do contato (desliza) e repete (até 5 vezes). Nunca atravessa: não há "empurrão".
// Já dentro de uma cápsula (estado antigo, teleporte): só o avanço PARA DENTRO é barrado (sair continua livre).
// Dentro do contorno fechado de um objeto (≥ 3 segmentos com o mesmo id e sem espessura): o objeto é ignorado (sair de dentro).
// Mesma assinatura e retorno do sweepCapsule de shared/geometry.js: { x, z, blocked }.
const EPS = 1e-3;

function insideOwnPolygon(x, z, list) {
  // só contorno FECHADO (cada ponta encosta na ponta de outro segmento do mesmo objeto): a escada (3 lados, aberta) não conta
  const near = (p, q) => Math.abs(p[0] - q[0]) < 1e-3 && Math.abs(p[1] - q[1]) < 1e-3;
  for (const s of list) for (const P of [s.a, s.b]) if (!list.some(o => o !== s && (near(P, o.a) || near(P, o.b)))) return false;
  // convexo (retângulo orientado de propView/rectSegments): mesmo lado de todas as arestas
  let sign = 0;
  for (const s of list) {
    const c = (s.b[0] - s.a[0]) * (z - s.a[1]) - (s.b[1] - s.a[1]) * (x - s.a[0]);
    if (Math.abs(c) < 1e-9) return false;
    const sg = c > 0 ? 1 : -1;
    if (sign && sg !== sign) return false;
    sign = sg;
  }
  return true;
}

/**
 * Tempo (0..1) do 1º contato do centro p + t·d com a PAREDE (retângulo a–b de meia-espessura hw) inflada pelo raio r do corpo:
 * as duas faces compridas, as duas pontas retas e os quatro cantos arredondados (soma de Minkowski exata; hw = 0 = cápsula).
 * → { t, nx, nz } (normal do contato no mundo) ou null.
 */
function toi(px, pz, dx, dz, s, r) {
  const ax = s.a[0], az = s.a[1], sx = s.b[0] - ax, sz = s.b[1] - az, L = Math.hypot(sx, sz);
  if (L < 1e-6) return null;
  const ux = sx / L, uz = sz / L, mx = -uz, mz = ux, hw = (s.thickness || 0) / 2;
  // coordenadas locais: u ao longo da parede (0..L), h na normal (-hw..hw)
  const pu = (px - ax) * ux + (pz - az) * uz, ph = (px - ax) * mx + (pz - az) * mz;
  const du = dx * ux + dz * uz, dh = dx * mx + dz * mz;
  const toWorld = (nu, nh) => ({ nx: ux * nu + mx * nh, nz: uz * nu + mz * nh });
  // já dentro da área proibida (estado antigo/teleporte): barra só o avanço para dentro
  const qx = Math.abs(pu - L / 2) - L / 2, qy = Math.abs(ph) - hw;
  const ox = Math.max(qx, 0), oy = Math.max(qy, 0), dist = Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0);
  if (dist < r - 1e-7) {
    let nu, nh;
    if (qx > 0 && qy > 0) { const l = Math.hypot(qx, qy); nu = Math.sign(pu - L / 2) * qx / l; nh = Math.sign(ph || 1) * qy / l; }
    else if (qx > qy) { nu = Math.sign(pu - L / 2) || 1; nh = 0; } else { nu = 0; nh = Math.sign(ph) || 1; }
    return du * nu + dh * nh < 0 ? { t: 0, ...toWorld(nu, nh) } : null;
  }
  let best = Infinity, bu = 0, bh = 0;
  // t ≥ 0 forçado: encostado EXATAMENTE na face (ph = R com erro de arredondamento) conta como contato em t = 0, não como "ainda longe"
  const face = (t, nu, nh, ok) => { if (t >= 0 && t <= 1 && t < best && ok) { best = t; bu = nu; bh = nh; } };
  const R = hw + r;
  if (dh < 0 && ph >= R - 1e-9) { const t = Math.max(0, (R - ph) / dh); const u = pu + du * t; face(t, 0, 1, u >= 0 && u <= L); }
  if (dh > 0 && ph <= -R + 1e-9) { const t = Math.max(0, (-R - ph) / dh); const u = pu + du * t; face(t, 0, -1, u >= 0 && u <= L); }
  if (hw > 0) {
    if (du > 0 && pu <= -r + 1e-9) { const t = Math.max(0, (-r - pu) / du); const h = ph + dh * t; face(t, -1, 0, h >= -hw && h <= hw); }
    if (du < 0 && pu >= L + r - 1e-9) { const t = Math.max(0, (L + r - pu) / du); const h = ph + dh * t; face(t, 1, 0, h >= -hw && h <= hw); }
  }
  const A = du * du + dh * dh;
  if (A > 1e-12) for (const cu of [0, L]) for (const ch of hw > 0 ? [-hw, hw] : [0]) {
    const oxx = pu - cu, ohh = ph - ch, B = oxx * du + ohh * dh;
    if (B >= 0) continue;
    const C = oxx * oxx + ohh * ohh - r * r, disc = B * B - A * C;
    if (disc < 0) continue;
    const t = (-B - Math.sqrt(disc)) / A;
    if (t >= 0 && t <= 1 && t < best) { const hu = oxx + du * t, hh = ohh + dh * t, l = Math.hypot(hu, hh) || 1; best = t; bu = hu / l; bh = hh / l; }
  }
  return best <= 1 ? { t: best, ...toWorld(bu, bh) } : null;
}

export function sweepCapsule(fromX, fromZ, toX, toZ, radius, segments, yMin = -Infinity, yMax = Infinity) {
  // segmentos que valem: bloqueiam o movimento, na faixa de altura do corpo, e não são o objeto em que o token já está dentro
  const live = [];
  const byId = new Map();
  for (const s of segments) {
    if (!s.move) continue;
    if (s.top !== undefined && (s.top <= yMin + 0.05 || s.bottom >= yMax)) continue;
    live.push(s);
    if (!s.thickness && s.id) { let l = byId.get(s.id); if (!l) byId.set(s.id, l = []); l.push(s); }
  }
  let skip = null;
  for (const [id, l] of byId) if (l.length >= 3 && insideOwnPolygon(fromX, fromZ, l)) (skip ||= new Set()).add(id);
  let x = fromX, z = fromZ, rx = toX - fromX, rz = toZ - fromZ, blocked = false;
  for (let it = 0; it < 5; it++) {
    const len = Math.hypot(rx, rz);
    if (len < 1e-5) break;
    let hit = null;
    for (const s of live) {
      if (skip && !s.thickness && skip.has(s.id)) continue;
      const h = toi(x, z, rx, rz, s, radius);
      if (h && (!hit || h.t < hit.t)) hit = h;
    }
    if (!hit) { x += rx; z += rz; break; }
    blocked = true;
    const t = Math.max(0, hit.t - EPS / len);
    x += rx * t; z += rz * t;
    rx *= 1 - t; rz *= 1 - t;
    const vn = rx * hit.nx + rz * hit.nz;
    if (vn < 0) { rx -= hit.nx * vn; rz -= hit.nz * vn; } // desliza: tira só a parte que entra
  }
  return { x, z, blocked };
}
