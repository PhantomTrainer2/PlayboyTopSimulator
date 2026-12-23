// V8 W2 D5 — garçom e barista que levam a bandeja até a mesa (movimento só visual, no CLIENTE).
// Um complemento de tokenView (registerTokenAddon): o NPC de serviço (npc.role waiter ou barista) que está perto de
// uma mesa de restaurante/café anda de ida e volta entre o balcão (a posição dele) e a borda da mesa.
//  - Só o desenho muda: o addon soma um deslocamento em view.root DEPOIS de tokenView.tick copiar displayPos para o
//    root. displayPos/targetPos e e.position não são alterados (o servidor continua autoritativo; sem campo novo).
//  - Relógio da sala: tempo do servidor (serverNow) + fase fixa por id. Todos os clientes veem o mesmo ritmo, sem rede.
//  - Ativo só com a câmera a menos de 40 m do NPC. Longe: um teste de distância por quadro e nada mais.
//  - Giro: o root gira para a direção do trajeto (ida: para a mesa; volta: para o balcão). Sprite em billboard 'y' é
//    compensado (continua virado para a câmera); modelo 3D gira junto. Balanço lateral e inclinação na passada.
//  - V9 (3.1): contorna móveis e paredes (A* em shared/npcRoute.js, uma rota por decisão). Velocidade constante e passada
//    pelos metros andados. Objeto posto no caminho: anda até ele e espera; só troca de rota parado no balcão. Pose: parado (mesa/balcão) a própria animação de serviço do NPC (svc_serve, com a bandeja da mão:
//    HAND_PROPS.tray); W4 (garçom, item 34): ANDANDO (ida e volta) o boneco toca A.svc_walk_tray (serviceAnims.js:
//    pernas do ciclo de passada do walk + braços/bandeja de svc_serve). A troca é só local e só nas transições de fase:
//    o addon marca view._walk.walking e um gancho em app.social.animFor (dollMedia/puppetMedia) devolve o clipe.
//  - Não mexe em NPCs sentados, carregados, arrastados, caídos, em veículo ou em cena social.
import { registerTokenAddon } from '../engine/entities/tokenView.js';
import { SVC_HELD } from '../characters/paint/handProps.js';
import { findRoute, freeLen, reachOf, stepAlong, along, gridOf, trip } from '../shared/npcRoute.js';

// W4 (garçom, item 34): a bandeja também aparece na mão durante a passada (tabela gesto de serviço -> item)
SVC_HELD.svc_walk_tray = 'tray';
let hooked = false;
/** W4 (garçom, item 34): gancho encadeado em app.social.animFor, instalado na 1ª vez que um garçom anda (depois de
 *  todos os mods encadearem o deles no setTimeout 0: o nosso fica por fora e só age enquanto view._walk.walking). */
function hookSocial(app) {
  const soc = app.social;
  if (hooked || !soc) return;
  hooked = true;
  const prev = soc.animFor;
  soc.animFor = (v, e) => (v?._walk?.walking ? (v._walkOut || (v._walkOut = { anim: 'svc_walk_tray', t: null })) : (prev ? prev(v, e) : null));
}

const WALK_ROLES = new Set(['waiter', 'barista']);
const TABLES = new Set(['pack:restaurant-table', 'pack:table-long', 'pack:round-table', 'pack:dining-table', 'pack:low-table']);
const NEAR2 = 40 * 40;        // só anda com a câmera a menos de 40 m
const TABLE_RANGE = 12;       // mesa procurada a até 12 m do balcão
const SPEED = 1.1;            // m/s (constante: V9 3.1, a passada acompanha)
const SERVE = 6;              // s parado na mesa com a bandeja
const REST = 4;               // s parado no balcão antes de sair de novo
const CYCLE = 1.35;           // m por ciclo de passada (A.walk: 16 quadros a 16 q/s = 1,35 m/s)
const CLIP = 16 / 13;         // s do clipe svc_walk_tray (16 quadros a 13 q/s)
const RETRY = 15;             // s até procurar mesa de novo quando nenhuma teve caminho
const REDO = 20;              // s até conferir de novo as mesas preferidas, quando serve uma de reserva
const TRIES = 6;              // mesas tentadas por garçom (uma por quadro, para todos)
const CHECK = 0.25;           // s entre conferências do caminho (cadeira, caixa ou carro movido)
const CATCH = SPEED * 1.3;    // m/s no máximo, para alcançar o relógio da sala depois de um bloqueio (nunca salta)

function hashId(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }

/** V9 (3.1): mesas do MESMO andar, a até TABLE_RANGE do balcão; a fixa do garçom (pelo id) primeiro, depois as outras. */
function tablesNear(app, view, p) {
  const out = [];
  for (const e of Object.values(app.store?.scene?.entities || {})) {
    if (e?.kind !== 'prop' || !TABLES.has(e.primitive) || !e.position || Math.abs(e.position[1] - p.y) > 0.6) continue;
    const d = Math.hypot(e.position[0] - p.x, e.position[2] - p.z);
    if (d <= TABLE_RANGE && d > 1.5) out.push({ x: e.position[0], z: e.position[2], d });
  }
  out.sort((a, b) => a.d - b.d);
  const far = out.filter(t => t.d >= 3), pool = far.length ? far : out, k = pool.length ? hashId(String(view.e?.id || '')) % pool.length : 0;
  return [...pool.slice(k), ...pool.slice(0, k)].slice(0, TRIES);
}

/** V9 (3.1): caminho em volta dos móveis até a borda da mesa (A* em shared/npcRoute.js), ou null. */
function planTo(app, view, p, tbl) {
  const c = view.e.collider || {}, o = { y: p.y, r: Math.min(0.3, c.radius ?? 0.25), h: c.height ?? 1.7, goalR: 1 }, L = Math.hypot(p.x - tbl.x, p.z - tbl.z) || 1;
  const R = findRoute(gridOf(app.physics), [p.x, p.z], [tbl.x + (p.x - tbl.x) / L, tbl.z + (p.z - tbl.z) / L], o);
  if (!R || R.len < 1 || R.len > 30) return null;
  const go = trip(R.len, SPEED), period = go.T * 2 + SERVE + REST;
  // nasceu encostado no balcão: os metros até sair do contorno não contam como bloqueio. Medido pela VOLTA: na ida quem
  // só está perto do balcão não encosta nele, mas na volta encostava e nunca mais chegava ao começo (V9 3.1)
  const back = freeLen(gridOf(app.physics), [...R.pts].reverse(), o), skip = back < Infinity ? R.len - back + 0.02 : 0;
  return { R, o, go, period, skip, sx: R.pts.at(-1)[0] - p.x, sz: R.pts.at(-1)[1] - p.z, phase: hashId(String(view.e?.id || '')) % 1000 / 1000 * period };
}

// V9 (3.1): o boneco escolhe o lado do corpo por `facing` (characters/dollMedia.js): andando, vale o rumo da rota (só neste cliente;
// se o servidor virar o token no meio, fica o do servidor)
function face(view, f) { const w = view._walk, e = view.e; if (w.f1 === null || e.facing !== w.f1) w.f0 = e.facing || 0; e.facing = w.f1 = f; }
function resetTurn(view) {
  view.root.rotation.set(0, 0, 0);
  const w = view._walk; if (!w) return;
  w.turned = false;
  if (w.f1 !== null) { if (view.e.facing === w.f1) view.e.facing = w.f0; w.f1 = null; }
}
function stop(view) { const w = view._walk; if (!w) return; w.walking = false; w.amp = 0; if (w.s) { w.s = 0; w.chk = 0; } if (w.turned) resetTurn(view); }

let planAt = -1; // instante do quadro que já calculou uma rota (uma por quadro)

export function install(app) {
  const now = () => (app.socket?.serverNow ? app.socket.serverNow() : Date.now()), at = {};
  // V9 (3.1): mesa empurrada (F3P, pacote A): refaz a rota de quem servia ali
  app.scenes.on('entity.changed', (e, ch) => { if (ch?.position && e?.kind === 'prop' && TABLES.has(e.primitive)) for (const v of app.scenes.tokens()) if (v._walk) v._walk.stale = true; }); // só troca de rota no balcão: nunca salta
  registerTokenAddon({
    tick(view, dt, t, camera) {
      const e = view.e;
      if (!e?.npc || !WALK_ROLES.has(e.npc.role)) return;
      const p = view.targetPos, c = camera.position, dx = p.x - c.x, dy = p.y - c.y, dz = p.z - c.z;
      if (dx * dx + dy * dy + dz * dz > NEAR2) return stop(view);
      // sentado, carregado, caído, arrastado, em veículo, morto ou REAGINDO (mods/npcReact.js manda no corpo) não anda
      if (e.react || e.ride || view.dragging || view.fall || e.pose === 'sit' || e.pose === 'sit_floor' || e.pose === 'lie' || e.pose === 'sleep' || e.furniture || e.carry || e.vehicleId || e.mountId || e.climbing || e.social || app.scenes.isDead?.(e)) return stop(view);
      const w = view._walk || (view._walk = { key: '', r: null, cand: null, nth: 0, since: 0, walking: false, turned: false, stale: false, back: false, s: 0, m: 0, lo: 0, hi: 0, chk: 0, again: RETRY, amp: 0, h: 0, f0: 0, f1: null }), key = `${p.x.toFixed(2)},${p.y.toFixed(1)},${p.z.toFixed(2)}`;
      if (w.key !== key) { w.key = key; w.r = null; w.nth = 0; w.cand = tablesNear(app, view, p); }
      if (!w.r) {
        if (!w.cand.length && (w.stale || (w.again -= dt) <= 0)) { w.again = RETRY; w.stale = false; w.nth = 0; w.cand = tablesNear(app, view, p); } // sem saída: tenta de novo mais tarde
        if (w.cand.length && planAt !== t) { planAt = t; w.nth++; w.since = t; w.r = planTo(app, view, p, w.cand.shift()); }
        stop(view); if (!w.r) return; w.stale = false; w.chk = 0;
      }
      const r = w.r, len = r.R.len, T = r.go.T, u = ((now() / 1000 + r.phase) % r.period + r.period) % r.period, rest = u >= T * 2 + SERVE;
      if ((w.chk -= dt) <= 0) { w.chk = CHECK; reachOf(gridOf(app.physics), r.R, w.s, r.o, r.skip, w); }
      if (rest && w.s < 0.01 && w.amp < 0.1) {
        // V9 (3.1): quem abriu a mesa enquanto os objetos ainda carregavam pode ter caído numa mesa de reserva: confere de novo, e todas as telas acabam na mesma
        if (w.stale || w.hi < len - 0.1 || (w.nth > 1 && t - w.since > REDO)) { w.r = null; w.nth = 0; w.cand = tablesNear(app, view, p); }
        return stop(view);
      } // no balcão: caminho fechado ou mesa movida → procura outro
      const want = u < T ? r.go.at(u) : u < T + SERVE ? len : rest ? 0 : len - r.go.at(u - T - SERVE), d = stepAlong(w, want, dt, CATCH), walk = Math.abs(d) > 0.15 * dt;
      if (d) w.back = d < 0; const back = w.back;
      along(r.R, w.s, at);
      if (walk && !hooked) hookSocial(app);
      w.walking = walk; (view._walkOut || (view._walkOut = { anim: 'svc_walk_tray', t: null })).t = w.m / CYCLE * CLIP; // V9 (3.1): a passada segue os metros andados
      const rp = view.root.position, sw = Math.sin(w.m / CYCLE * Math.PI * 2) * w.amp, dir = Math.PI / 2 - at.heading + (back ? Math.PI : 0);
      w.amp += ((walk ? Math.max(0, Math.cos(dir - w.h)) : 0) - w.amp) * Math.min(1, dt * 8); // balanço some enquanto vira ou para
      if (!w.turned) w.h = dir; else w.h += Math.atan2(Math.sin(dir - w.h), Math.cos(dir - w.h)) * Math.min(1, dt * 10); // vira nas quinas sem estalo
      rp.x += at.x - p.x + Math.cos(w.h) * sw * 0.04; rp.z += at.z - p.z - Math.sin(w.h) * sw * 0.04; rp.y += Math.abs(sw) * 0.035;
      const billboardY = view.mesh && (e.billboard || 'y') === 'y';
      if (billboardY || view.model) {
        view.root.rotation.y = w.h; view.root.rotation.z = sw * 0.05; w.turned = true;
        if (billboardY) face(view, Math.PI / 2 - w.h);
        if (billboardY) view.mesh.rotation.y = Math.atan2(c.x - rp.x, c.z - rp.z) - w.h; // mira a câmera a partir da posição desenhada
      }
    },
    dispose(view) { if (view._walk?.turned) resetTurn(view); view._walk = null; },
  });
}
