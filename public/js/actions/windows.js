// Pular janela (pedido 48): janela ABERTA ou QUEBRADA. Em 3ª pessoa, Espaço perto e de frente para a janela salta
// por ela; no tabuleiro, botão direito na janela → "🪟 Pular a janela" (vai até ela e pula). O salto passa por
// cima do peitoril, respeita o que há do outro lado (parede/objeto: encurta; sem chão: cai) e, com o pacote de
// regras ligado para "Pular", rola Acrobacia — falhou: passa, mas tropeça e cai do outro lado.
import { B, r3, flatDist, sleep, synth, inVehicle, tokenH } from './util.js';
import { place, runScript, startFall, commitNow } from './movement.js';
import { playLayerAt } from './footsteps.js';
import { showBubble } from './poses.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Janela pela qual dá para passar: aberta/quebrada, vão ≥ 0,55 m de altura e peitoril até 1,5 m acima dos pés. */
export function passable(e) { return e?.kind === 'window' && (e.open || e.state === 'broken') && (e.height ?? 1.2) >= 0.55; }

/** Geometria da janela em relação ao ponto: { e, mx, mz (centro), ux, uz, nx, nz (normal para o lado do ponto), len, t, dist, sill, top }. */
export function windowGeom(e, p) {
  const [ax, az] = e.a, [bx, bz] = e.b;
  const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
  if (len < 0.3) return null;
  const ux = dx / len, uz = dz / len;
  const t = (p[0] - ax) * ux + (p[2] - az) * uz;
  const side = Math.sign((p[0] - ax) * -uz + (p[2] - az) * ux) || 1;
  const nx = -uz * side, nz = ux * side;
  const tc = clamp(t, 0.25, len - 0.25);
  const cx = ax + ux * tc, cz = az + uz * tc;
  const dist = Math.abs((p[0] - cx) * nx + (p[2] - cz) * nz);
  const b0 = e.bottom || 0, sill = b0 + (e.sill ?? 0.9);
  return { e, cx, cz, ux, uz, nx, nz, len, t, tc, dist, sill, top: sill + (e.height ?? 1.2) };
}

/** Janela pulável mais perto (de frente para `dir`, se dado). */
export function windowNear(app, p, { dir = null, reach = 1.1, minFacing = 0.3, any = false } = {}) {
  let best = null;
  for (const v of app.scenes.viewsOf('window')) {
    const e = v.e;
    if (!any && !passable(e)) continue;
    if (Math.min(flatDist([e.a[0], 0, e.a[1]], p), flatDist([e.b[0], 0, e.b[1]], p)) > reach + Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1])) continue;
    const g = windowGeom(e, p);
    if (!g || g.dist > reach || g.t < 0.1 || g.t > g.len - 0.1) continue;
    if (g.sill - p[1] > 1.55 || g.top < p[1] + 0.5) continue;
    if (dir && dir[0] * -g.nx + dir[1] * -g.nz < minFacing) continue;
    if (!best || g.dist < best.dist) best = g;
  }
  return best;
}

/** O salto pela janela (movimento roteirizado local; os outros veem pelo arrasto). */
export function vaultThrough(app, v, g, { fail = false } = {}) {
  const e = v.e, id = e.id;
  if (B.scripts.has(id) || B.jumps.has(id) || inVehicle(e)) return false;
  const r = Math.min(e.collider?.radius ?? 0.25, 0.42);
  const sx = v.displayPos.x, sy = v.displayPos.y, sz = v.displayPos.z;
  // ponto do outro lado: 0,7 m depois do vão (encurta se bater em parede/objeto)
  const inX = -g.nx, inZ = -g.nz;
  const wx = g.cx, wz = g.cz;
  let far = 0.55 + r;
  let ex = wx + inX * far, ez = wz + inZ * far;
  try {
    const mid = [wx + inX * 0.12, g.sill + 0.05, wz + inZ * 0.12];
    const res = app.physics.constrain({ ...e, collider: { ...(e.collider || {}), height: 0.5 } }, mid, [ex, mid[1], ez]);
    ex = res.pos[0]; ez = res.pos[2];
  } catch { /* sem física */ }
  const ey = app.scenes.surfaceHeightAt(ex, ez, g.sill + 0.6, id);
  const apex = Math.max(g.sill + 0.08, sy + 0.25, ey + 0.2);
  const f = Math.atan2(inZ, inX);
  // tempo: aproxima até o peitoril e cruza
  const d0 = Math.max(0, Math.hypot(wx - sx, wz - sz) - 0.05);
  const T = clamp(0.45 + d0 * 0.25 + (apex - sy) * 0.25, 0.55, 1.1);
  const total = Math.hypot(ex - sx, ez - sz) || 1;
  const kc = clamp(d0 / total, 0.2, 0.8); // fração do caminho onde cruza a janela
  const deep = ey < g.sill - 1.6;           // do outro lado é bem mais baixo: cai
  synth(app, 'throw', [sx, sy, sz], 0.35);
  playLayerAt(app, [wx, g.sill, wz], 'scuff', 1.2);
  if (v.act) v.act.vault = T + 0.2;
  runScript(app, id, {
    update(view, t) {
      const k = Math.min(1, t / T), m = k * k * (3 - 2 * k);
      const x = sx + (ex - sx) * m, z = sz + (ez - sz) * m;
      const base = sy + (ey - sy) * m;
      const bump = Math.max(0, 1 - ((m - kc) / Math.max(0.25, Math.min(kc, 1 - kc) + 0.1)) ** 2);
      const yBase = sy + (ey - sy) * kc;
      let y = base + (apex - yBase) * bump;
      if (deep && m > kc) y = Math.max(y, apex - (m - kc) * 0.6); // não "desliza" até o chão: cai depois
      place(app, view, x, y, z, f);
      if (view.act) view.act.vault = 0.15;
      return k >= 1;
    },
    end(view) {
      if (deep || view.displayPos.y > ey + 0.25) { startFall(app, view, { vx: inX * 1.2, vz: inZ * 1.2 }); return; }
      synth(app, 'land', [ex, ey, ez], 0.5);
      if (fail) {
        // tropeçou no peitoril: cai de cara no chão por um instante
        app.playFx({ type: 'act.trip', id, dur: 1.8 });
        B.trips.set(id, performance.now() + 1800);
        showBubble(view, '🤕', 1.6);
      }
    },
    noCommit: false,
  });
  return true;
}

/** Espaço em 3ª pessoa perto de uma janela aberta/quebrada. */
function tryVault(app, v) {
  const e = v.e;
  if (e.carry?.id || B.carriers.has(e.id) || B.climbs.has(e.id)) return false;
  const f = e.facing || 0;
  const g = windowNear(app, v.displayPos.toArray(), { dir: [Math.cos(f), Math.sin(f)], reach: 1.0, minFacing: 0.35 });
  if (!g) return false;
  const go = fail => vaultThrough(app, v, g, { fail });
  rulesCheck(app, e.id).then(ok => go(!ok));
  return true;
}

/** Teste de Acrobacia (pacote K, ação "Pular"): só rola se o mestre ligou o teste dessa ação. */
async function rulesCheck(app, tokenId) {
  try {
    if (!app.rules?.wants?.('jump')) return true;
    const r = await app.rules.check(tokenId, 'acrobatics', { action: 'jump', dc: 10, label: 'Pular a janela' });
    return !r || r.skipped || r.ok !== false;
  } catch { return true; }
}

/** Tabuleiro: vai até a janela (do lado em que está) e pula. Fechada: abre antes. */
export async function jumpWindow(app, tokenId, windowId) {
  const e = app.store.entity(tokenId), w = app.store.entity(windowId);
  if (!e || !w) return;
  if (app.scenes.isDead(e) || inVehicle(e)) return;
  if (w.state !== 'broken' && !w.open) {
    try { await app.store.interact(windowId, 'open'); } catch (err) { return app.toast(err.message, 'error'); }
    await sleep(500);
  }
  const g0 = windowGeom(app.store.entity(windowId), e.position);
  if (!g0) return;
  if (g0.sill - e.position[1] > 1.55) return app.toast('🪟 A janela é alta demais — escale até ela.', 'info');
  // fica de frente para a janela, a 0,6 m dela
  const r = Math.min(e.collider?.radius ?? 0.25, 0.42);
  const ax = g0.cx + g0.nx * (0.35 + r), az = g0.cz + g0.nz * (0.35 + r);
  const ay = app.scenes.surfaceHeightAt(ax, az, e.position[1] + 0.6, tokenId);
  if (flatDist(e.position, [ax, 0, az]) > 0.25) {
    B.suppressStand.add(tokenId);
    try { await app.store.moveToken(tokenId, [r3(ax), r3(ay), r3(az)], Math.atan2(-g0.nz, -g0.nx)); } catch (err) { return app.toast(err.message, 'error'); }
    await sleep(Math.min(1500, 300 + flatDist(e.position, [ax, 0, az]) * 130));
    setTimeout(() => B.suppressStand.delete(tokenId), 600);
  }
  const v = app.scenes.view(tokenId);
  if (!v) return;
  const g = windowGeom(app.store.entity(windowId), v.displayPos.toArray());
  if (!g || !passable(g.e)) return app.toast('🪟 A janela está fechada.', 'info');
  const ok = await rulesCheck(app, tokenId);
  vaultThrough(app, v, g, { fail: !ok });
}

export function windowMenu(app, win, actor) {
  if (!actor || app.scenes.isDead(actor) || inVehicle(actor)) return [];
  if (flatDist(actor.position, [(win.a[0] + win.b[0]) / 2, 0, (win.a[1] + win.b[1]) / 2]) > 12) return [];
  const g = windowGeom(win, actor.position);
  if (!g || g.sill - actor.position[1] > 1.55 || g.top < actor.position[1] + 0.5) return [];
  const open = passable(win);
  return [{ header: `🪟 ${win.name || 'Janela'} — ${actor.name || 'token'}` },
    { icon: '🪟', label: open ? 'Pular a janela' : 'Abrir e pular a janela', action: () => jumpWindow(app, actor.id, win.id) }];
}

export function installWindows(app) {
  B.hooks.tryVault = v => tryVault(app, v);
  void tokenH; void commitNow;
}
