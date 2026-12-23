// Movimento: pular (Espaço) com gravidade de verdade em 3ª pessoa — altura pela ficha (Atletismo/Acrobacia,
// pedidos 7/25) — e pulinho no tabuleiro; agachar (Ctrl/C); quedas; movimentos roteirizados (pular janela, subir
// no topo, tropeçar); bloqueios (morto, carregado, tombo) e "levantar ao andar" (sentado/deitado/escondido).
// Pedido 24 (lógica): ao pousar, o estado de pulo/queda é limpo e a animação volta a parado/andar/correr.
// Pedido 41: dentro/perto de veículos e montarias o pulo e o agachar não mexem na pose do assento.
import { B, RESTING, r3, synth, tokenH, updateToken, inVehicle, rawUpdate, playerOwners, flushMove } from './util.js';
import { startHop, landSquash } from './poses.js';
import { jumpHeight } from './skills.js';
import { distPointSegment } from '../shared/geometry.js';
import { footsteps } from './footsteps.js';

export const GRAVITY = 15;
const CROUCH_SPEED = 0.45;  // fração da velocidade normal

const crouchBody = e => ({ ...e, collider: { ...(e.collider || {}), height: Math.max(0.5, (e.collider?.height ?? 1.7) * 0.55) } });

// ---------------------------------------------------------------- posição local + gravação
/** Coloca o token (posição exibida + arrasto em tempo real para os outros). */
// V9 (F3P-6a): `foot` = andando/rolando no chão (o servidor pode adotar a posição). Pulo e queda não: gravaria no ar
export function place(app, v, x, y, z, facing = null, foot = false) {
  v.dragging = true;
  v.displayPos.set(x, y, z);
  v.targetPos.copy(v.displayPos);
  if (facing != null) v.e.facing = facing;
  v.lastMoveTime = app.engine.elapsed;
  app.interaction.sendDrag(v.e.id, [x, y, z], v.e.facing, false, false, foot);
}

/** Grava a posição no servidor depois que o movimento para (mesmo temporizador do núcleo em 3ª pessoa). */
export function scheduleCommit(app, v, ms = 250) {
  const it = app.interaction;
  const follow = app.cameras.mode === 'follow' && app.cameras.followTarget === v;
  const run = () => {
    v.dragging = false;
    const p = v.displayPos.toArray().map(r3);
    app.store.moveToken(v.e.id, p, v.e.facing).catch(() => { });
  };
  if (follow) { clearTimeout(it._followCommit); it._followCommit = setTimeout(run, ms); }
  else { clearTimeout(v._actCommit); v._actCommit = setTimeout(run, ms); }
}

/** Grava já (com mudanças extras opcionais, numa mensagem só). */
export function commitNow(app, v, extra = null) {
  clearTimeout(app.interaction._followCommit); clearTimeout(v._actCommit);
  const p = v.displayPos.toArray().map(r3);
  const done = () => { v.dragging = false; };
  if (extra) updateToken(app, v.e.id, { position: p, facing: r3(v.e.facing || 0), ...extra }).then(done, done);
  else app.store.moveToken(v.e.id, p, v.e.facing).then(done, done);
}

/** Passo de movimento em 3ª pessoa (cópia do núcleo, com colisor/velocidade ajustáveis). */
function stepMove(app, v, dir, speed, dt, body = v.e) {
  const from = [v.displayPos.x, v.targetPos.y, v.displayPos.z];
  const to = [from[0] + dir.x * speed * dt, from[1], from[2] + dir.z * speed * dt];
  const y = app.scenes.surfaceHeightAt(to[0], to[2], from[1] + 0.6, v.e.id);
  // V9 (2.2d): agachado também cai da borda (mesma regra do andar)
  if (from[1] - y > Math.max(WALK_DROP, 1.5 * speed * dt) && !B.jumps.has(v.e.id) && !app.scenes.isDead?.(v.e)) { startFall(app, v, { vx: dir.x * speed, vz: dir.z * speed }); return; }
  const { pos } = app.physics.constrain(body, from, [to[0], y, to[2]]);
  place(app, v, pos[0], y, pos[2], Math.atan2(dir.z, dir.x), true);
  scheduleCommit(app, v);
}

// ---------------------------------------------------------------- pulo e queda
function canJump(app, e) {
  if (!e || app.scenes.isDead(e) || (!app.store.isGM && app.scenes.isDown(e)) || B.carriers.has(e.id) || inVehicle(e) || (e.drunk || 0) >= 0.95) return false; // V8 (2.1d): caído também não pula
  if (RESTING.has(e.pose || '') || B.scripts.has(e.id) || (B.trips.get(e.id) || 0) > performance.now()) return false;
  return true;
}

/** Velocidade inicial do pulo para a altura da ficha (com agachado, carga e embriaguez). */
export function jumpVelocity(app, e) {
  let h = jumpHeight(app, e.id).height;
  if (e.pose === 'crouch') h *= 0.75;
  if (e.carry?.id) h *= 0.55;
  if (e.held) h *= 0.95;
  if (e.drunk > 0.3) h *= 1 - (e.drunk - 0.3) * 0.5;
  return Math.sqrt(2 * GRAVITY * Math.max(0.25, h));
}

/** Pula: em 3ª pessoa com física; no tabuleiro, pulinho do(s) token(s). */
export function jump(app, tokenId = null) {
  const cams = app.cameras;
  if (cams.mode === 'free' && !tokenId) return false; // câmera livre usa Espaço para subir
  const follow = cams.mode === 'follow' ? cams.followTarget : null;
  const v = tokenId ? app.scenes.view(tokenId) : follow;
  if (v?.e.ride) return true; // V9 (3.2g): dentro do trem do metrô não se pula
  if (v && v === follow && !inVehicle(v.e) && app.interaction.canControl(v.e) && B.hooks.waterExit?.(v)) return true; // V9 (2.2f): na água, de frente para a margem, o Espaço sai pulando
  if (v && (inVehicle(v.e) || v.e.pose === 'swim')) return false; // o Espaço é do veículo (freio de mão / pulo da montaria) ou do nado
  if (v && v === follow && app.interaction.canControl(v.e)) {
    const e = v.e;
    if (RESTING.has(e.pose || '')) { standUp(app, e.id); return true; }
    if (B.climbs.has(e.id)) return !!B.hooks.climbJump?.(v);
    if (!canJump(app, e) || B.jumps.has(e.id)) return false;
    const gate = app.interaction.moveGate?.(e);
    if (gate && !gate.ok) { app.toast('⏳ ' + gate.reason, 'info'); return false; }
    // V9 (2.2a): perto de uma janela aberta/quebrada → pula por ela (escalar só pela tecla Escalar)
    if (B.hooks.tryVault?.(v)) return true;
    const dir = cams.followMoveInput();
    const run = app.keys.isDown('move.run') || e.gait === 'run';
    const crouch = e.pose === 'crouch';
    const base = e.gait === 'sneak' && !app.keys.isDown('move.run') ? 1.6 : 2.9;
    const hs = dir ? base * (run ? 1.8 : 1) * (crouch ? 0.6 : 1) : 0;
    clearTimeout(app.interaction._followCommit);
    let vy = jumpVelocity(app, e);
    // V9 (2.2b): parado ou andando, de frente para um objeto baixo (mesa, mureta, carro, borda de chafariz) → pula EM CIMA dele (correndo, o pulo passa por cima como antes)
    const hop = run ? null : hopTarget(app, v, e);
    if (hop) vy = Math.max(vy, Math.sqrt(2 * GRAVITY * (hop.top - v.displayPos.y + 0.35)));
    B.jumps.set(e.id, { vy, vx: dir && !hop ? dir.x * hs : 0, vz: dir && !hop ? dir.z * hs : 0, y: v.displayPos.y, t: 0, top: v.displayPos.y, y0: v.displayPos.y, hop });
    v.dragging = true;
    synth(app, 'throw', v.displayPos.toArray(), 0.3);
    // sem token.anim 'jump' (ela ficava presa no boneco): a animação de pulo/queda sai da velocidade vertical
    return true;
  }
  // tabuleiro: pulinho dos tokens escolhidos (sincronizado)
  const ids = tokenId ? [tokenId] : app.interaction.selectedEntities().filter(e => e.kind === 'token' && app.interaction.canControl(e)).map(e => e.id);
  let any = false;
  for (const id of ids) {
    const e = app.store.entity(id);
    if (!canJump(app, e)) continue;
    app.playFx({ type: 'act.hop', id, h: r3(jumpHeight(app, id).height) });
    any = true;
  }
  return any;
}

/** Começa uma queda livre (soltou da parede, perdeu o fôlego, passou pelo muro).
 *  hurt = queda "de verdade" ('stamina' sem fôlego / 'check' falhou no teste de Escalar): ao pousar pode dar dano de queda (V5, 51). */
export function startFall(app, v, { vx = 0, vz = 0, vy = 0, hurt = false } = {}) {
  const e = v.e;
  B.jumps.set(e.id, { vy, vx, vz, y: v.displayPos.y, t: 0, top: v.displayPos.y, fall: true, hurt: hurt || false });
  v.dragging = true;
}

/** Limpa animações de pulo/queda que ficaram "presas" (token.anim de uma vez com 'hold'). */
export function clearAirAnim(v) {
  if (!v) return;
  if (v.oneShot && ['jump', 'fall', 'land'].includes(v.animState)) { v.oneShot = false; v.animState = 'idle'; v.animTime = 0; }
  if (v.act) { v.act.vy = 0; v.act.airT = 0; }
}

const MANTLE = 0.6; // V6 (10): altura máxima de uma borda acima dos pés que o pulo ainda "agarra" e sobe (as mãos alcançam; parede de casa não)
const WALK_DROP = 0.9; // V9 (2.2d): andou para fora de uma borda mais alta que isto (e que 1,5 passo) = queda de verdade, não "teleporte"
const LOW_WALL = 1.5; // V9 (2.2b): parede (visível) até 1,5 m de altura = mureta, o pulo passa por cima
const VEH_MANTLE = 1.0; // V8 (2.3d): capô/porta-malas/teto de carro: até 1,0 m acima dos pés (no ar; o pulo dá a altura que falta)
/** Topo da borda baixa que barrou o pulo perto de `to` (null = nada alcançável: parede alta, nada perto). */
function ledgeTop(app, body, to, feetY) {
  const r = app.physics.radiusOf(body) + 0.12;
  let best = null, veh = null;
  for (const s of app.scenes.segments) {
    if (!s.move || s.top === undefined || s.top <= feetY + 0.05 || s.bottom >= feetY + 0.5) continue;
    if (distPointSegment(to[0], to[2], s.a[0], s.a[1], s.b[0], s.b[1]).d > r) continue;
    // V8 (2.3d): carro/caminhão (colisor escalonado): sobe no MAIS BAIXO alcançável; um bloco mais alto ao lado (cabine) não cancela o capô
    if (s.vehicle) { if (s.top <= feetY + VEH_MANTLE) veh = veh === null ? s.top : Math.min(veh, s.top); continue; }
    if (s.top > feetY + MANTLE) return null; // há algo alto demais ali (parede): não sobe
    const ent = s.id ? app.store.entity(s.id) : null, k = ent?.kind;
    if ((k === 'wall' && (ent.render === false || s.top - s.bottom > LOW_WALL)) || k === 'door' || k === 'window') return null; // V9 (2.2b): mureta visível = pulável; barreira invisível/parede alta/porta/janela: não (janela tem o "pular pela janela")
    best = Math.max(best ?? -Infinity, s.top);
  }
  if (veh !== null) best = best === null ? veh : Math.max(best, veh);
  return best;
}

const _lowOut = []; // lista própria do gancho do topo de mureta (surfaceHeightAt pode ser chamado no meio de outra consulta à colisão)
const HOP_REACH = 0.8; // V9 (2.2b): m à frente do corpo em que um objeto baixo ainda é o alvo do pulo
/** V9 (2.2b): objeto baixo logo à frente → ponto de pouso em cima dele { x, z, top }; null = pulo comum (nada, alto demais, porta/janela). */
function hopTarget(app, v, e) {
  const p = v.displayPos, fx = Math.cos(e.facing || 0), fz = Math.sin(e.facing || 0), r = app.physics.radiusOf(e);
  const maxRise = Math.min(LOW_WALL, jumpHeight(app, e.id).height + 0.4), span = r + HOP_REACH + 2;
  const hits = [];
  for (const s of app.physics.near(p.x, p.z, span)) {
    if (!s.move || s.top === undefined || s.top <= p.y + 0.25 || s.bottom >= p.y + 1.7) continue;
    const sx = s.b[0] - s.a[0], sz = s.b[1] - s.a[1], den = fx * sz - fz * sx;
    if (Math.abs(den) < 1e-9) continue;
    const wx = s.a[0] - p.x, wz = s.a[1] - p.z, d = (wx * sz - wz * sx) / den, u = (wx * fz - wz * fx) / den;
    if (d > 0 && d <= span && u >= -0.02 && u <= 1.02) hits.push({ d, s });
  }
  hits.sort((a, b) => a.d - b.d);
  const first = hits[0];
  if (!first || first.d - (first.s.thickness || 0) / 2 > r + HOP_REACH) return null;
  const s = first.s, ent = s.id ? app.store.entity(s.id) : null, k = ent?.kind;
  if (k === 'door' || k === 'window' || (k === 'wall' && (ent.render === false || s.top - s.bottom > LOW_WALL)) || s.top - p.y > maxRise) return null;
  // com espessura (mureta, borda) pousa no meio dela; contorno de caixa (mesa, carro) um corpo para dentro da face, sem passar do meio
  let d = first.d;
  if (!s.thickness) { const far = hits.find(h => h.s.id === s.id && h.d > first.d + 0.05); d += Math.min(far ? (far.d - first.d) / 2 : r, r + 0.1); }
  if (hits.some(h => h.d <= d && h.s.top - p.y > maxRise)) return null;
  const x = p.x + fx * d, z = p.z + fz * d;
  const g = app.scenes.surfaceHeightAt(x, z, s.top + 0.25, e.id);
  return Math.abs(g - s.top) <= 0.3 ? { x, z, top: Math.max(g, s.top) } : null;
}

function stepJump(app, v, J, dt) {
  const e = v.e;
  dt = Math.min(dt, 0.05);
  J.t += dt;
  // controle no ar (suave)
  const dir = J.dir;
  const frozen = J.freezeT > 0; // V8 (2.1f): flip — suspenso no ar enquanto o teste de Acrobacia rola (mín. ~0,35 s)
  if (dir && !J.fall && !frozen && !J.hop) {
    const sp = Math.max(Math.hypot(J.vx, J.vz), 2.4);
    J.vx += (dir.x * sp - J.vx) * Math.min(1, dt * 3);
    J.vz += (dir.z * sp - J.vz) * Math.min(1, dt * 3);
    e.facing = Math.atan2(dir.z, dir.x);
  }
  if (frozen) { J.freezeT -= dt; J.vy = 0; if (J.freezeT <= 0 && J.thawVy) { J.vy = J.thawVy; J.thawVy = 0; } } else J.vy -= GRAVITY * dt; // V8 (2.1f): flip bem-sucedido ganha um impulso ao descongelar
  const body = e.pose === 'crouch' ? crouchBody(e) : e;
  if (J.hop && !frozen) { // V9 (2.2b): pulo com alvo: sobe primeiro; acima do topo, avança o necessário para chegar ao ponto quando descer até ele
    const rise = J.y - J.hop.top;
    if (rise < 0.03) J.vx = J.vz = 0;
    else {
      const t = Math.max(dt, (J.vy + Math.sqrt(Math.max(0, J.vy * J.vy + 2 * GRAVITY * rise))) / GRAVITY);
      J.vx = (J.hop.x - v.displayPos.x) / t; J.vz = (J.hop.z - v.displayPos.z) / t;
    }
  }
  const from = [v.displayPos.x, J.y, v.displayPos.z];
  const to = frozen ? from.slice() : [from[0] + J.vx * dt, J.y, from[2] + J.vz * dt];
  const { pos, blocked } = app.physics.constrain(body, from, to);
  // V6 (10): no ar, bateu numa borda baixa (cerca, carro, caixote)? as mãos alcançam até MANTLE acima dos pés → sobe nela
  if (blocked && !J.fall && !J.mantled) {
    const top = ledgeTop(app, body, to, J.y);
    if (top != null) { J.y = top + 0.03; J.vy = Math.max(J.vy, 1.2); J.mantled = true; }
  }
  let y = J.y + J.vy * dt;
  const ground = app.scenes.surfaceHeightAt(pos[0], pos[2], Math.max(J.y, y) + 0.08, e.id);
  let landed = false;
  if (y <= ground) { if (J.vy <= 0) landed = true; y = ground; }
  J.y = y;
  J.top = Math.max(J.top, y);
  place(app, v, pos[0], y, pos[2]);
  if (landed || J.t > 6) {
    B.jumps.delete(e.id);
    landSquash(v);
    clearAirAnim(v);
    const at = [pos[0], y, pos[2]];
    // o passo de pouso passa pelo núcleo (rastros na neve) e o pacote toca o som de pouso
    footsteps.forceLand = true;
    try { app.scenes.playStep(at, v); } finally { footsteps.forceLand = false; }
    synth(app, 'land', at, Math.min(1, 0.35 + Math.abs(J.vy) * 0.06));
    const drop = J.fall ? J.top - y : Math.max(0, (J.y0 ?? J.top) - y); // V9 (2.2d): pulo = da decolagem ao pouso (o próprio pulo não machuca)
    scheduleCommit(app, v, 60);
    // dano de queda (V5, 51): o gancho grava posição + "deitado" + dano no servidor numa mensagem só e avisa no chat
    let reported = false;
    try {
      // V8 (2.1f): flip que falhou — o pouso grava "de mau jeito" (2 de dano fixo pelo servidor); senão o dano de queda comum
      // V9 (2.2e): ladeira ≥ 20° (flip que falhou ou queda ≥ 2 m): rola morro abaixo (roll.js cuida do dano); senão o pouso de sempre
      if (B.hooks.rollCheck?.(v, { at, drop, flipFail: !!J.flipFail, fall: !!J.fall, hurt: J.hurt || false })) reported = true;
      else reported = J.flipFail ? !!B.hooks.flipLanded?.(v, { at, drop }) : !!B.hooks.landed?.(v, { drop, fall: !!J.fall, hurt: J.hurt || false, at });
    } catch (err) { console.warn('[ações] queda', err); }
    if (drop > 3.2 && app.interaction.canControl(e)) {
      app.cameras.shake?.(Math.min(0.35, drop * 0.04), 0.35);
      if (!reported) app.postChat?.({ type: 'system', text: `💥 **${e.name || 'Alguém'}** caiu de ${drop.toFixed(1).replace('.', ',')} m.` })?.catch?.(() => { });
    }
  }
}

// ---------------------------------------------------------------- V8 (2.3d): plataforma móvel (carro/caminhão)
// Token MEU em cima de um veículo (capô, teto, caçamba) anda junto: a cada quadro aplicamos ao token o movimento rígido do veículo
// (posição + giro, só LEITURA de view.root do veículo; manager.js não é tocado). Nunca teleporta para fora: o token fica onde estava
// em relação ao veículo (as caixas de colisão têm o topo abaixo da malha, então os pés nunca entram nelas — manager._follow não expulsa).
const PLAT = new Map(); // tokenId → { vid, x, y, z (R do veículo no quadro anterior), yaw, scanAt }
const _plat = { id: null, R: null };
const PLAT_SCAN_MS = 180;
/** O token (x, z, pés em feetY) está sobre o topo de uma caixa de colisão do veículo `only` (ou de qualquer um)? → { id, R } | null (objeto reutilizado) */
function platformUnder(app, x, z, feetY, only = null) {
  const mgr = app.vehicles?.manager;
  if (!mgr?.ids?.size) return null;
  const test = id => {
    const rt = mgr.rt.get(id), view = app.scenes.view(id);
    if (!rt?.segBoxes || !view || view.e.collider === 'none') return false;
    const R = view.root;
    const dx = x - R.position.x, dz = z - R.position.z;
    if (dx * dx + dz * dz > 150) return false;
    const c = Math.cos(R.rotation.y), s = Math.sin(R.rotation.y);
    const lx = dx * c - dz * s, lz = dx * s + dz * c;
    for (const b of rt.segBoxes) {
      if (b[6] === 'closed' && rt.trunkA > 0.5) continue;
      const rel = feetY - (R.position.y + b[5]);
      if (rel < -0.12 || rel > 0.32) continue; // pés apoiados no topo (a malha fica ~7 cm acima do topo da caixa)
      if (Math.abs(lx - b[0]) <= b[2] && Math.abs(lz - b[1]) <= b[3]) { _plat.id = id; _plat.R = R; return true; }
    }
    return false;
  };
  if (only) return test(only) ? _plat : null;
  for (const id of mgr.ids) if (test(id)) return _plat;
  return null;
}
function tickPlatforms(app, dt) {
  const mgr = app.vehicles?.manager;
  if (!mgr?.ids?.size) { if (PLAT.size) PLAT.clear(); return; }
  const now = performance.now();
  for (const v of app.scenes.tokens()) {
    const e = v.e, id = e.id;
    let P = PLAT.get(id);
    const p = v.displayPos;
    if (!P) {
      // procura em ~5 Hz (só tokens parados/andando sobre algo): pés no topo de uma caixa de veículo. Só os MEUS: o dono carrega o token;
      // o mestre carrega os que não têm dono jogador (senão dois clientes aplicariam o mesmo deslocamento)
      if ((v._platScan || 0) > now) continue;
      v._platScan = now + PLAT_SCAN_MS;
      if (inVehicle(e) || B.jumps.has(id) || B.climbs.has(id) || B.carriers.has(id) || !(app.store.isGM ? !playerOwners(app, e).length : app.store.ownsEntity(e))) continue;
      const h = platformUnder(app, p.x, p.z, p.y);
      if (!h) continue;
      PLAT.set(id, P = { vid: h.id, x: h.R.position.x, y: h.R.position.y, z: h.R.position.z, yaw: h.R.rotation.y });
      continue;
    }
    const view = app.scenes.view(P.vid);
    if (!view || inVehicle(e) || B.jumps.has(id) || B.climbs.has(id) || B.carriers.has(id)) { PLAT.delete(id); continue; } // pulou, escalou, entrou no veículo ou o veículo sumiu: solta
    const R = view.root;
    const dyaw = R.rotation.y - P.yaw;
    const mx = R.position.x - P.x, mz = R.position.z - P.z, my = R.position.y - P.y;
    let nx = p.x, nz = p.z;
    const moved = Math.abs(mx) + Math.abs(mz) + Math.abs(my) + Math.abs(dyaw) >= 1e-5;
    if (moved) {
      // movimento rígido do veículo aplicado à posição ATUAL do token (que pode ter andado neste quadro): gira em torno do veículo e soma o deslocamento
      const c0 = Math.cos(P.yaw), s0 = Math.sin(P.yaw), c1 = Math.cos(R.rotation.y), s1 = Math.sin(R.rotation.y);
      const dx = p.x - P.x, dz = p.z - P.z;
      const lx = dx * c0 - dz * s0, lz = dx * s0 + dz * c0;           // coordenadas locais (mesma convenção de manager._updateSegs)
      nx = R.position.x + lx * c1 + lz * s1; nz = R.position.z - lx * s1 + lz * c1;
    }
    // ainda está em cima? (checa DEPOIS de levar junto: o veículo pode ter andado vários metros num quadro; andou para fora ou o veículo foi embora → solta)
    if (!platformUnder(app, nx, nz, p.y + my, P.vid)) { PLAT.delete(id); continue; }
    if (!moved) continue;
    place(app, v, nx, p.y + my, nz, (e.facing || 0) - dyaw);
    scheduleCommit(app, v, 250);
    if (v.act) v.act.teleport = Math.max(v.act.teleport || 0, 1); // o passo do boneco não conta a velocidade do veículo
    P.x = R.position.x; P.y = R.position.y; P.z = R.position.z; P.yaw = R.rotation.y;
  }
}

// ---------------------------------------------------------------- movimentos roteirizados
/** script: { update(view, t, dt) → true quando acabar, end?(view), extra?: mudanças gravadas junto, cancel?() } */
export function runScript(app, tokenId, script) {
  const v = app.scenes.view(tokenId);
  if (!v) return false;
  B.scripts.get(tokenId)?.cancel?.('replaced');
  script.t = 0;
  B.scripts.set(tokenId, script);
  clearTimeout(app.interaction._followCommit);
  return true;
}
function tickScripts(app, dt) {
  for (const [id, s] of B.scripts) {
    const v = app.scenes.view(id);
    if (!v || !app.store.entity(id)) { B.scripts.delete(id); try { s.cancel?.('gone'); } catch { } continue; }
    s.t += Math.min(dt, 0.05);
    let done = true;
    try { done = s.update(v, s.t, dt); } catch (err) { console.warn('[ações] movimento', err); }
    if (!done) continue;
    B.scripts.delete(id);
    try { s.end?.(v); } catch (err) { console.warn('[ações] movimento', err); }
    if (B.jumps.has(id)) continue;
    // o apoio sumiu durante o movimento (objeto apagado): cai em vez de ficar no ar
    const p = v.displayPos, g = app.scenes.surfaceHeightAt(p.x, p.z, p.y + 0.3, id);
    if (p.y - g > 0.35) { if (s.extra) rawUpdate(app, id, s.extra); startFall(app, v); continue; }
    if (!s.noCommit) commitNow(app, v, s.extra || null);
  }
}

// ---------------------------------------------------------------- agachar / poses simples
export async function setPose(app, tokenId, pose) {
  const e = app.store.entity(tokenId);
  if (!e || inVehicle(e)) return;
  if (RESTING.has(pose || '')) await flushMove(app, tokenId); // V9 (2.1h): a gravação atrasada da posição levantaria quem acabou de sentar/deitar
  const changes = { pose: pose || null };
  if (!pose || !['sit', 'lie', 'sleep', 'hidden'].includes(pose)) changes.furniture = null;
  if (e.concealed && pose !== 'hidden') changes.concealed = null;
  if (pose === 'sleep') changes.expression = 'sleep';
  else if (e.expression === 'sleep') changes.expression = null;
  if (pose && pose !== e.pose && pose !== 'crouch') changes.anim = { name: pose === 'sit_floor' ? 'sit_floor' : pose, t: Date.now() };
  await updateToken(app, tokenId, changes).catch(err => app.toast(err.message, 'error'));
}

export function crouch(app, tokenId = null) {
  const ids = tokenId ? [tokenId] : controlled(app);
  let any = false;
  for (const id of ids) {
    const e = app.store.entity(id);
    if (!e || app.scenes.isDead(e) || (!app.store.isGM && app.scenes.isDown(e)) || B.carriers.has(id) || inVehicle(e) || e.ride || e.pose === 'swim') continue; // V8 (2.1d): caído não agacha; // no veículo o C/Ctrl não mexe no assento; nadando é do pacote D
    if ((e.drunk || 0) >= 0.95 && !app.store.isGM) continue; // caído de bêbado
    if (B.climbs.has(id)) { B.hooks.letGo?.(id); any = true; continue; }          // escalando: solta
    if (B.scripts.has(id) || B.jumps.has(id)) continue;
    any = true;
    if (RESTING.has(e.pose || '')) { standUp(app, id); continue; }
    setPose(app, id, e.pose === 'crouch' ? '' : 'crouch');
  }
  return any;
}

let _gateT = 0;
/** Aviso de bloqueio de movimento sem repetir a cada quadro. */
function gateToast(app, text) {
  const now = performance.now();
  if (now - _gateT < 3000) return;
  _gateT = now;
  app.toast(text, 'info', 2500);
}

/** Tokens controlados agora: o da 3ª pessoa ou os selecionados que posso mover. */
export function controlled(app) {
  const it = app.interaction;
  if (app.cameras.mode === 'follow') { const f = app.cameras.followTarget?.e; return f && it.canControl(f) ? [f.id] : []; }
  return it.selectedEntities().filter(e => e.kind === 'token' && it.canControl(e)).map(e => e.id);
}

/** Levantar (sentado, deitado, escondido): volta para o ponto de saída do móvel. */
export async function standUp(app, tokenId, { keepPos = false } = {}) { // V8 (1.6e): keepPos = arrastado (não teleporta para o ponto de saída)
  if (B.busy.has('stand:' + tokenId)) return;
  const e = app.store.entity(tokenId);
  if (!e || inVehicle(e)) return;
  B.busy.add('stand:' + tokenId);
  try {
    const changes = { pose: null, furniture: null };
    if (e.concealed) changes.concealed = null;
    if (e.expression === 'sleep') changes.expression = null;
    const st = e.furniture?.stand;
    if (Array.isArray(st) && !keepPos) {
      changes.position = st.map(r3);
      // quem controla já sai do móvel na hora (andar continua a partir do ponto de saída)
      const v = app.scenes.view(tokenId);
      if (v && app.interaction.canControl(e)) { v.displayPos.set(...changes.position); v.targetPos.copy(v.displayPos); clearAirAnim(v); }
    }
    await updateToken(app, tokenId, changes);
    if (e.concealed) synth(app, 'rustle', st || e.position, 0.6);
  } catch (err) { app.toast(err.message, 'error'); }
  finally { setTimeout(() => B.busy.delete('stand:' + tokenId), 400); }
}

// ---------------------------------------------------------------- instalação
export function installMovement(app, { tryBreakFree }) {
  const it = app.interaction;
  // V7 (14): quem move o token sabe se ele está no ar (pulo/queda da física = true) ou andando no chão (arrasto ou
  // 3ª pessoa deste cliente = false); de outro cliente = null (a animação estima). Ver characters/airSignals.js.
  // V8 (1.6e): arrastar um token sentado/deitado/escondido o levanta antes de mover (engine/interaction.js _moveDrag)
  it.standForDrag = e => {
    if (!e || inVehicle(e) || B.carriers.has(e.id) || !(RESTING.has(e.pose || '') || e.furniture)) return false;
    standUp(app, e.id, { keepPos: true });
    return true;
  };
  app.tokenAirborne = v => (B.jumps.has(v?.e?.id) ? true : v?.dragging ? false : null);
  // V8 (2.3d): id do veículo em que este token está EM CIMA (plataforma móvel), ou null — para quem precisar ignorá-lo como "pedestre" (ver relatório: vehicles/manager.js)
  app.platformOf = id => PLAT.get(id)?.vid || null;

  // ganchos de 3ª pessoa (o do veículo do pacote C roda antes e assume quem está no veículo)
  it.followHooks.push(ctx => {
    const v = ctx.view, e = v.e, id = e.id;
    if (inVehicle(e)) return;
    const carrier = B.carriers.get(id);
    if (carrier) { ctx.handled = true; if (ctx.dir) tryBreakFree(id, true); return; }
    if (B.scripts.has(id)) { ctx.handled = true; return; }
    if ((B.trips.get(id) || 0) > performance.now()) { ctx.handled = true; return; }
    // caído de bêbado (V5, 81): o jogador não anda ajoelhado/caído — só o mestre move o token
    if ((e.drunk || 0) >= 0.95 && !app.store.isGM) { ctx.handled = true; if (ctx.dir) gateToast(app, '🥴 Caído de bêbado — só o mestre pode mover. Comer ou beber água ajuda a passar.'); return; }
    const J = B.jumps.get(id);
    if (J) {
      ctx.handled = true; J.dir = ctx.dir ? { x: ctx.dir.x, z: ctx.dir.z } : null;
      if (J.walkOff) { clearTimeout(app.interaction._followCommit); J.walkOff = false; } // V9 (2.2d): o temporizador de 250 ms do núcleo não grava posição no meio do ar
      return;
    }
    if (B.climbs.has(id)) { ctx.handled = true; B.hooks.climbInput?.(v, ctx); return; }
    if (B.busy.has('stand:' + id)) { ctx.handled = true; return; } // levantando
    const pose = e.pose || '';
    if (ctx.dir && RESTING.has(pose)) { ctx.handled = true; standUp(app, id); return; }
    if (RESTING.has(pose)) return;
    B.hooks.drunkCtx?.(v, ctx);                // cambalear, controles trocados
    if (pose === 'crouch') {
      ctx.handled = true;
      if (ctx.dir) stepMove(app, v, ctx.dir, 3.2 * CROUCH_SPEED * (ctx.speedMul || 1), ctx.dt, crouchBody(e));
      return;
    }
    B.hooks.gaitCtx?.(v, ctx);                 // andar / passos calmos / correr
    // V9 (2.2d): andou para fora de uma borda alta (laje, telhado, muro): vira queda de verdade (com dano), não "teleporte"
    if (ctx.dir) {
      const prevY = ctx.yFn, fromY = v.targetPos.y;
      ctx.yFn = y => {
        if (prevY) y = prevY(y);
        const step = (ctx.speed || 0) * (ctx.dt || 0);              // passo horizontal deste quadro
        if (fromY - y <= Math.max(WALK_DROP, 1.5 * step) || B.jumps.has(id) || app.scenes.isDead?.(v.e)) return y;   // borda de verdade, não ladeira num quadro lento
        const d = ctx.dir, sp = ctx.speed;
        B.jumps.set(id, { vy: 0, vx: d.x * sp, vz: d.z * sp, y: fromY, t: 0, top: fromY, fall: true, hurt: false, walkOff: true });
        return fromY;                                                // este quadro anda na altura da borda; o próximo já é queda (stepJump)
      };
    }
  });

  // portão de movimento: morto não anda (só o mestre move); carregado também não; tombo de bêbado
  const prevGate = it.moveGate;
  it.moveGate = e => {
    const g = prevGate ? prevGate(e) : null;
    if (g && !g.ok) return g;
    if (e?.kind === 'token') {
      if (!app.store.isGM) {
        if (app.scenes.isDead(e)) return { ok: false, reason: '☠️ Morto — só o mestre pode mover este token.' };
        if (app.scenes.isDown(e)) return { ok: false, reason: '🛌 Caído — peça ajuda para levantar' }; // V8 (2.1d)
        // V6 (24): PV zerado também conta como morto no servidor (isDeadToken) — sem isto o token andava e voltava
        const d = e.actorId ? app.store.actor(e.actorId)?.data : null, hp = d && (d.pv ?? d.hp ?? d.vida);
        const cur = hp && typeof hp === 'object' ? hp.value ?? hp.atual ?? hp.current : null;
        if (typeof cur === 'number' && cur <= 0 && (hp.max ?? hp.maximo ?? 1) > 0) return { ok: false, reason: '☠️ Sem PV — só o mestre pode mover este token.' };
        if ((e.drunk || 0) >= 0.95) return { ok: false, reason: '🥴 Caído de bêbado — só o mestre pode mover.' };
        if (B.hooks.exhausted?.(e)) return { ok: false, reason: '😮‍💨 Sem fôlego — recuperando o ar…' }; // V8 (2.1e): 5 s parado e ofegante
        const c = B.carriers.get(e.id);
        if (c && c.e?.carry?.style !== 'grab') return { ok: false, reason: `Você está sendo carregado(a) por ${c.e.name || 'alguém'}.` };
      }
      if ((B.trips.get(e.id) || 0) > performance.now() && !app.store.isGM) return { ok: false, reason: '🥴 Caído no chão… levantando.' };
    }
    return g || { ok: true };
  };

  // quedas e pulos (de qualquer token meu, em 3ª pessoa ou não) e movimentos roteirizados
  app.frameHooks.push(dt => {
    if (!app.store.state) return;
    for (const [id, J] of B.jumps) {
      const v = app.scenes.view(id);
      if (!v || !app.store.entity(id) || inVehicle(v.e)) { B.jumps.delete(id); continue; }
      stepJump(app, v, J, dt);
    }
    if (B.scripts.size) tickScripts(app, dt);
    tickPlatforms(app, dt); // V8 (2.3d): em cima de um veículo, anda junto
    // pedido 24: animação de pulo/queda presa depois de pousar (token.anim 'jump' com 'hold') → volta ao normal
    for (const v of app.scenes.tokens()) {
      if (!v.oneShot || !['jump', 'fall'].includes(v.animState)) { if (v.act) v.act.airT = 0; continue; }
      const P = v.act;
      const grounded = !B.jumps.has(v.e.id) && !(P && (P.hop || Math.abs(P.vy) > 0.6)) && !v.fall;
      if (!P) continue;
      P.airT = grounded ? (P.airT || 0) + dt : 0;
      if (P.airT > 0.3) clearAirAnim(v);
    }
  });

  // teclas configuráveis (⚙️ Ajustes → Atalhos)
  app.keys.on('move.jump', () => jump(app));
  // V8 (1.4a): FLIP = Ctrl apertado NO AR depois do pulo (ou Ctrl+Espaço). No chão o Ctrl continua agachando (sem conflito).
  // Aqui só nasce o evento — a Fase 2 anima: app.events.on('move.flip', ({ tokenIds }) => …).
  app.keys.airborne = () => controlled(app).some(id => B.jumps.has(id));
  let flipUsed = false;
  app.keys.on('move.flip', ev => {
    if (ev.code === 'Space') jump(app); // Ctrl+Espaço no chão: pula e já gira (o Espaço simples não dispara com Ctrl apertado)
    const ids = controlled(app).filter(id => { const j = B.jumps.get(id); return j && !j.flipped; });
    if (!ids.length) return ev.code === 'Space';
    for (const id of ids) B.jumps.get(id).flipped = true;
    flipUsed = true; pendingMod = null; // este Ctrl foi do flip: soltar não alterna o agachar
    app.events?.emit('move.flip', { tokenIds: ids, source: 'key' });
    return true;
  });
  // agachar: tecla comum alterna ao apertar; Ctrl alterna ao SOLTAR sem combinação (não briga com Ctrl+Z)
  let pendingMod = null;
  const isMod = code => /^(Control|Shift|Alt|Meta)/.test(code || '');
  app.keys.on('move.crouch', ev => {
    if (isMod(ev.code)) { pendingMod = ev.code; return false; }
    return crouch(app);
  });
  app.keys.on('move.crouch', ev => {
    if (flipUsed) { flipUsed = false; pendingMod = null; return false; }
    if (pendingMod && ev.code === pendingMod) { pendingMod = null; crouch(app); }
    return false;
  }, { up: true });
  window.addEventListener('keydown', ev => { if (pendingMod && ev.code !== pendingMod) pendingMod = null; }, true);
  window.addEventListener('pointerdown', () => { pendingMod = null; }, true);

  // V9 (2.2b): o topo de uma mureta visível (parede de 0,6 a 1,5 m) é chão para quem vem de cima (pulando ou já em pé nela); de baixo o raio
  // começa a ≤ 0,6 m dos pés, então ninguém sobe andando
  app.scenes.heightHooks?.push((x, z, fromY, y) => {
    if (fromY <= y + MANTLE) return undefined;
    let top = y;
    for (const s of app.physics.near(x, z, 0.5, _lowOut)) {
      if (!s.move || !s.thickness || s.top === undefined || s.top > fromY || s.top <= top) continue;
      const h = s.top - s.bottom;
      if (h <= MANTLE || h > LOW_WALL || distPointSegment(x, z, s.a[0], s.a[1], s.b[0], s.b[1]).d > s.thickness / 2 + 0.05) continue;
      const ent = app.store.entity(s.id);
      if (ent?.kind === 'wall' && ent.render !== false) top = s.top;
    }
    return top > y ? top : undefined;
  });

  // pulinho sincronizado (tabuleiro) — altura pela ficha
  app.registerFx('act.hop', fx => {
    const v = app.scenes.view(fx.id);
    if (!v) return;
    startHop(v, fx.h);
    synth(app, 'throw', v.displayPos.toArray(), 0.25);
    const dur = v.act?.hop?.dur || 0.55;
    setTimeout(() => {
      if (!app.scenes.view(fx.id)) return;
      footsteps.forceLand = true;
      try { app.scenes.playStep(v.displayPos.toArray(), v); } finally { footsteps.forceLand = false; }
      synth(app, 'land', v.displayPos.toArray(), 0.5);
    }, dur * 1000);
  });

  // mover (arrastar no tabuleiro) um token sentado/deitado/escondido = ele se levanta
  app.scenes.on('entity.changed', (e, changes, msg) => {
    if (e.kind !== 'token' || !changes || msg?.by !== app.store.user.id) return;
    // saiu/entrou no veículo: zera a velocidade vertical (sem "pulo" ao teleportar para o assento/saída)
    if ('vehicleId' in changes || 'mountId' in changes || 'seat' in changes) { const v = app.scenes.view(e.id); if (v?.act) { v.act.vy = 0; v.act.teleport = 3; } return; }
    if (!('position' in changes) || inVehicle(e)) return;
    if (B.suppressStand.has(e.id) || 'pose' in changes || 'furniture' in changes) return;
    if (RESTING.has(e.pose || '') && !B.carriers.has(e.id)) {
      const changes2 = { pose: null, furniture: null };
      if (e.concealed) changes2.concealed = null;
      if (e.expression === 'sleep') changes2.expression = null;
      app.store.updateEntity(e.id, changes2).catch(() => { });
    }
  });
  // veículos de outros (o servidor muda vehicleId sem msg.by meu): mesmo cuidado
  app.scenes.on('entity.changed', (e, changes) => {
    if (e?.kind !== 'token' || !changes || !('vehicleId' in changes || 'mountId' in changes)) return;
    const v = app.scenes.view(e.id);
    if (!v) return;
    // entrou/saiu: vai direto ao assento/ponto de saída (sem "deslizar" do banco ao chão, que parecia uma queda)
    if (!inVehicle(e) && !v.dragging) v.displayPos.copy(v.targetPos);
    if (v.act) { v.act.vy = 0; v.act.teleport = 3; v.act.teleportUntil = performance.now() + 600; v.act.py = v.displayPos.y; v.act.px = v.displayPos.x; v.act.pz = v.displayPos.z; }
    const c = v.custom?.controller; // boneco (pacote A): mesma posição de referência, sem "queda" no quadro seguinte
    if (c && typeof c.speed === 'number') { c.lastPos?.copy?.(v.displayPos); c.vy = 0; c.speed = 0; c.air = null; }
    clearAirAnim(v);
  });
  void tokenH;
}
