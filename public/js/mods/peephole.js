// V8 (2.4g) — Olho mágico: espiar pela porta fechada (madeira, velha, metal) em 1ª pessoa, com lente de olho de peixe.
// Menu da porta: "👁️ Olhar pelo olho mágico" (jogador: token dono a ≤ 1,8 m da porta, no andar dela; mestre: de qualquer lado).
// A câmera fica no furo, olhando para o lado OPOSTO ao de quem espia; o mouse "olha" ±35° (±22° na vertical). ESC ou botão direito
// sai e devolve câmera, modo, fov e plano próximo. Só desta aba: nada vai ao servidor. O visual vem de um passe próprio
// (PostFX.setPeephole — o GradeShader não muda; o programa é pré-compilado no ócio: ativar não compila nada).
// Névoa de guerra: enquanto espia vale uma fonte de visão extra logo depois da porta (alcance curto), então a névoa só mostra o
// que está do lado de fora, junto à porta — e a memória de "explorado" guarda só isso. Movimento do token fica travado.
import { doorTypeOf } from '../build/doorTypes.js';
import { PEEP_TYPES } from '../engine/entities/doorView.js';

const REACH = 1.8;       // m (token ↔ porta)
const FOV = 100;         // graus
const NEAR = 0.03;
const FOG_RANGE = 14;    // m, alcance da fonte de visão do olho mágico
const FOG_OFFSET = 0.12; // m, depois da face da porta

export function install(app) {
  const st = app.store;
  let cur = null;        // { id, pseudo, el }
  let amount = 0;        // 0..1 (entra/sai suave)
  const cams = () => app.cameras;
  const fx = () => app.engine?.postfx;

  const isPeepDoor = e => !!e && e.kind === 'door' && PEEP_TYPES.has(doorTypeOf(e).id) && (e.state === 'closed' || e.state === 'locked') && Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]) >= 0.6;

  function geometry(e, fromXZ) {
    const dx = e.b[0] - e.a[0], dz = e.b[1] - e.a[1], len = Math.hypot(dx, dz) || 1;
    const ux = dx / len, uz = dz / len, nx = -uz, nz = ux;
    const v = app.scenes.view(e.id);
    const px = v?.parts?.peep?.x ?? len / 2, py = v?.parts?.peep?.y ?? 1.55;
    const mx = e.a[0] + ux * px, mz = e.a[1] + uz * px;
    const side = ((fromXZ[0] - mx) * nx + (fromXZ[1] - mz) * nz) >= 0 ? 1 : -1; // lado de quem espia
    const tt = (e.thickness ?? 0.08) / 2 + 0.012;
    const y = (e.bottom || 0) + py;
    return {
      pos: [mx - side * nx * tt, y, mz - side * nz * tt],
      dir: [-side * nx, 0, -side * nz],
      far: [mx - side * nx * (tt + FOG_OFFSET), (e.bottom || 0), mz - side * nz * (tt + FOG_OFFSET)],
    };
  }

  /** Token do jogador mais perto da porta (≤ REACH, mesmo andar). */
  function peeker(e) {
    const mx = (e.a[0] + e.b[0]) / 2, mz = (e.a[1] + e.b[1]) / 2, b = e.bottom || 0;
    let best = null, bd = Infinity;
    for (const t of st.myTokens()) {
      if (app.scenes.isDead?.(t) || app.scenes.isDown?.(t)) continue;
      if (Math.abs((t.position?.[1] ?? 0) - b) > 2.4) continue;
      const d = Math.hypot(t.position[0] - mx, t.position[2] - mz);
      if (d < bd) { bd = d; best = t; }
    }
    return best && bd <= REACH ? best : null;
  }

  function hint() {
    const el = document.createElement('div');
    el.textContent = '👁️ Olho mágico — mova o mouse para olhar · ESC ou botão direito para sair';
    el.style.cssText = 'position:fixed;left:50%;top:64px;transform:translateX(-50%);padding:6px 14px;border-radius:14px;background:rgba(0,0,0,.72);color:#dde;font:13px system-ui,sans-serif;z-index:9000;pointer-events:none;';
    document.body.appendChild(el);
    return el;
  }

  function start(e) {
    if (cur || !isPeepDoor(e)) return false;
    if (st.isSpectator) return false;
    let from;
    if (st.isGM) { const c = app.engine.camera.position; from = [c.x, c.z]; }
    else {
      const t = peeker(e);
      if (!t) { app.toast('Chegue perto da porta (até ~2 m) com o seu personagem para usar o olho mágico.', 'info'); return false; }
      from = [t.position[0], t.position[2]];
    }
    const g = geometry(e, from);
    if (!cams().startPeek({ pos: g.pos, dir: g.dir, fov: FOV, near: NEAR })) return false;
    const pseudo = { e: { id: 'peep:' + e.id, vision: { enabled: true, range: FOG_RANGE, mode: 'normal' } }, displayPos: { x: g.far[0], y: g.far[1], z: g.far[2] } };
    cur = { id: e.id, pseudo, el: hint() };
    app.vision.dirty = true;
    return true;
  }
  function stop() {
    if (!cur) return;
    const c = cur; cur = null;
    c.el.remove();
    if (cams().peeking) cams().stopPeek();
    app.vision.dirty = true;
  }

  // ---- fonte de visão extra (névoa de guerra): só enquanto espia
  const V = app.vision;
  const baseSources = V.sources.bind(V);
  V.sources = () => { const out = baseSources(); if (cur) out.push(cur.pseudo); return out; };

  // ---- trava o movimento do token e as entradas do canvas enquanto espia
  const it = app.interaction;
  const prevGate = it.moveGate;
  it.moveGate = e => {
    if (cur && e?.kind === 'token') return { ok: false, reason: '👁️ Espiando pelo olho mágico — saia (ESC) para mover.' };
    return prevGate ? prevGate(e) : { ok: true };
  };
  const onCanvas = ev => !!ev.target && ev.target === app.engine?.renderer?.domElement;
  window.addEventListener('keydown', ev => {
    if (!cur) return;
    if (ev.key === 'Escape') { stop(); ev.preventDefault(); ev.stopImmediatePropagation(); }
  }, true);
  window.addEventListener('pointerdown', ev => {
    if (!cur || !onCanvas(ev)) return;
    if (ev.button === 2) stop();
    ev.stopImmediatePropagation(); ev.preventDefault();
  }, true);
  window.addEventListener('contextmenu', ev => { if (cur && onCanvas(ev)) { ev.preventDefault(); ev.stopImmediatePropagation(); } }, true);
  window.addEventListener('wheel', ev => { if (cur && onCanvas(ev)) { ev.preventDefault(); ev.stopImmediatePropagation(); } }, { capture: true, passive: false });
  window.addEventListener('pointermove', ev => {
    if (!cur) return;
    const w = window.innerWidth || 1, h = window.innerHeight || 1;
    cams().setPeekLook((ev.clientX / w - 0.5) * 2, (ev.clientY / h - 0.5) * 2);
  }, true);

  // ---- quadro: entrada/saída suave da lente; sai se a porta abriu/sumiu, a câmera foi tomada ou o token morreu
  app.frameHooks.push(dt => {
    if (cur) {
      const e = st.entity(cur.id);
      if (!cams().peeking || !e || !isPeepDoor(e)) { stop(); }
      else if (!st.isGM && !peeker(e)) { stop(); app.toast('Você se afastou da porta.', 'info', 1800); }
    }
    const goal = cur ? 1 : 0;
    if (amount !== goal) {
      amount = goal > amount ? Math.min(goal, amount + dt * 6) : Math.max(goal, amount - dt * 8);
      fx()?.setPeephole(amount);
    }
  });
  st.on('view.scene', stop);

  // ---- menu
  const menu = ({ entity: e }) => {
    if (!isPeepDoor(e) || st.isSpectator) return null;
    return [{ icon: '👁️', label: 'Olhar pelo olho mágico', group: 'Interagir', action: () => start(e) }];
  };
  menu.menuGroup = 'Interagir';
  app.contextMenuProviders.push(menu);

  app.peephole = { start, stop, get active() { return !!cur; }, isPeepDoor, geometry };
}
