// V8 W2 D5 — garçom e barista que levam a bandeja até a mesa (movimento só visual, no CLIENTE).
// Um complemento de tokenView (registerTokenAddon): o NPC de serviço (npc.role waiter ou barista) que está perto de
// uma mesa de restaurante/café anda de ida e volta entre o balcão (a posição dele) e a borda da mesa.
//  - Só o desenho muda: o addon soma um deslocamento em view.root DEPOIS de tokenView.tick copiar displayPos para o
//    root. displayPos/targetPos e e.position não são alterados (o servidor continua autoritativo; sem campo novo).
//  - Relógio da sala: tempo de parede (Date.now) + fase fixa por id. Todos os clientes veem o mesmo ritmo, sem rede.
//  - Ativo só com a câmera a menos de 40 m do NPC. Longe: um teste de distância por quadro e nada mais.
//  - Giro: o root gira para a direção do trajeto (ida: para a mesa; volta: para o balcão). Sprite em billboard 'y' é
//    compensado (continua virado para a câmera); modelo 3D gira junto. Balanço lateral e inclinação na passada.
//  - Sem colisão. Pose: parado (mesa/balcão) a própria animação de serviço do NPC (svc_serve, com a bandeja da mão:
//    HAND_PROPS.tray); W4 (garçom, item 34): ANDANDO (ida e volta) o boneco toca A.svc_walk_tray (serviceAnims.js:
//    pernas do ciclo de passada do walk + braços/bandeja de svc_serve). A troca é só local e só nas transições de fase:
//    o addon marca view._walk.walking e um gancho em app.social.animFor (dollMedia/puppetMedia) devolve o clipe.
//  - Não mexe em NPCs sentados, carregados, arrastados, caídos, em veículo ou em cena social.
import { registerTokenAddon } from '../engine/entities/tokenView.js';
import { SVC_HELD } from '../characters/paint/handProps.js';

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
const SPEED = 1.1;            // m/s
const SERVE = 6;              // s parado na mesa com a bandeja
const REST = 4;               // s parado no balcão antes de sair de novo
const EDGE = 1.0;             // a parada fica a 1 m do centro da mesa (borda)

function hashId(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }
const easeIO = u => (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, u)))) / 2;

/** Mesas de jantar a até TABLE_RANGE do balcão (feito uma vez por NPC e por posição de balcão). */
function tablesNear(app, hx, hz) {
  const ents = app.store?.scene?.entities || {};
  const out = [];
  for (const e of Object.values(ents)) {
    if (!e || e.kind !== 'prop' || !TABLES.has(e.primitive) || !e.position) continue;
    const d = Math.hypot(e.position[0] - hx, e.position[2] - hz);
    if (d <= TABLE_RANGE && d > 1.5) out.push({ x: e.position[0], z: e.position[2], d });
  }
  out.sort((a, b) => a.d - b.d);
  return out;
}

/** Rota do NPC: balcão (home) → borda da mesa → de volta. Tempos em segundos; período = ida + serve + volta + descanso. */
function buildRoute(app, view) {
  const hx = view.targetPos.x, hz = view.targetPos.z;
  // W4: com o salão cheio a mesa mais próxima ficava a ~1,5 m (a passada quase não aparecia). Cada garçom fica com uma mesa fixa
  // (pelo id) entre as que estão a >= 3 m do balcão; sem nenhuma assim, entre todas. Garçons diferentes servem mesas diferentes.
  const near = tablesNear(app, hx, hz), far = near.filter(t => t.d >= 3), pool = far.length ? far : near;
  const tbl = pool.length ? pool[hashId(String(view.e?.id || '')) % pool.length] : null;
  if (!tbl) return null;
  const vx = hx - tbl.x, vz = hz - tbl.z, L = Math.hypot(vx, vz) || 1;
  const sx = tbl.x + vx / L * EDGE - hx, sz = tbl.z + vz / L * EDGE - hz; // destino relativo ao balcão
  const dist = Math.hypot(sx, sz);
  const leg = dist / SPEED;
  const period = leg * 2 + SERVE + REST;
  const phase = (hashId(String(view.e?.id || '')) % 1000) / 1000 * period;
  return { sx, sz, leg, period, phase, key: `${hx.toFixed(2)},${hz.toFixed(2)}` };
}

/** Deslocamento (x, z, y) deste quadro para o relógio da sala. */
// heading: direção do trajeto (radianos, mesma convenção de atan2(x, z) do tokenView); ida = para a mesa, volta = para o balcão
/** Desfaz o giro e a inclinação do conjunto (o root não é zerado pelo tokenView). */
function resetTurn(view) {
  view.root.rotation.set(0, 0, 0);
  if (view._walk) view._walk.turned = false;
}

function offsetAt(r, now) {
  const t = ((now / 1000 + r.phase) % r.period + r.period) % r.period;
  const hTable = Math.atan2(r.sx, r.sz), hBack = hTable + Math.PI;
  // passada: balanço lateral (sen) e subida leve a cada passo (dois passos por ciclo de 2 pés)
  // walk: true nas duas pernas do trajeto (W4: boneco toca svc_walk_tray); false parado na mesa (svc_serve)
  if (t < r.leg) { const p = easeIO(t / r.leg), st = Math.sin(t * 9); return { x: r.sx * p, z: r.sz * p, y: Math.abs(st) * 0.035, sway: st * 0.04, roll: st * 0.05, heading: hTable, walk: true }; }
  if (t < r.leg + SERVE) return { x: r.sx, z: r.sz, y: 0, sway: 0, roll: 0, heading: hTable, walk: false };
  if (t < r.leg * 2 + SERVE) { const p = 1 - easeIO((t - r.leg - SERVE) / r.leg), st = Math.sin(t * 9); return { x: r.sx * p, z: r.sz * p, y: Math.abs(st) * 0.035, sway: st * 0.04, roll: st * 0.05, heading: hBack, walk: true }; }
  return null; // descanso no balcão (sem deslocamento, sem giro)
}

export function install(app) {
  registerTokenAddon({
    tick(view, dt, t, camera) {
      const e = view.e;
      if (!e?.npc || !WALK_ROLES.has(e.npc.role)) return;
      // longe da câmera: nada além deste teste
      const p = view.targetPos, c = camera.position;
      const dx = p.x - c.x, dy = p.y - c.y, dz = p.z - c.z;
      if (dx * dx + dy * dy + dz * dz > NEAR2) { if (view._walk) { view._walk.walking = false; if (view._walk.turned) resetTurn(view); } return; }
      // NPC sentado, carregado, caído, arrastado ou em veículo não anda (V9 2.3a: nem morto)
      if (view.dragging || view.fall || e.pose === 'sit' || e.pose === 'sit_floor' || e.pose === 'lie' || e.pose === 'sleep' || e.furniture || e.carry || e.vehicleId || e.mountId || e.climbing || e.social || app.scenes.isDead?.(e)) { if (view._walk) view._walk.walking = false; return; }
      // rota calculada uma vez por posição do balcão (se o servidor mover o NPC, recalcula)
      const w = view._walk || (view._walk = { key: '', r: null, walking: false });
      const key = `${p.x.toFixed(2)},${p.z.toFixed(2)}`;
      if (w.key !== key) { w.key = key; w.r = buildRoute(app, view); }
      if (!w.r) { w.walking = false; return; }
      const o = offsetAt(w.r, Date.now());
      if (!o) { w.walking = false; if (w.turned) resetTurn(view); return; }
      // W4 (garçom, item 34): marca ANDANDO (muda só nas transições de fase); o gancho em app.social.animFor lê isto
      if (o.walk && !hooked) hookSocial(app);
      w.walking = o.walk;
      const rp = view.root.position;
      rp.x += o.x + Math.cos(o.heading) * o.sway;
      rp.z += o.z - Math.sin(o.heading) * o.sway;
      rp.y += o.y;
      // giro do conjunto para a direção do trajeto (root). Sprite em billboard 'y': compensa o giro no mesh para
      // continuar virado para a câmera; o modelo 3D gira junto (body segue e.facing e o root).
      const billboardY = view.mesh && (view.e.billboard || 'y') === 'y';
      if (billboardY || view.model) {
        view.root.rotation.y = o.heading;
        view.root.rotation.z = o.roll;
        w.turned = true;
        // W4 (garçom, item 34): o billboard do tokenView mira a câmera a partir de displayPos (o balcão); com o NPC a metros
        // dele e a câmera perto, o sprite ficava de perfil (linha fina). Mira a partir da posição desenhada (rp) e desconta o giro.
        if (billboardY) view.mesh.rotation.y = Math.atan2(c.x - rp.x, c.z - rp.z) - o.heading;
      }
    },
    dispose(view) { view._walk = null; },
  });
}
