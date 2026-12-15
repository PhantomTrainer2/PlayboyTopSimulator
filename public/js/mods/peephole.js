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
const BLOCKED_KEYS = ['move.jump', 'move.crouch', 'move.flip']; // ações de teclado travadas enquanto se espia

export function install(app) {
  const st = app.store;
  let cur = null;        // { id, pseudo, el }
  let amount = 0;        // 0..1 (entra/sai suave)
  const cams = () => app.cameras;
  const fx = () => app.engine?.postfx;

  // Segmento da folha no plano XZ. Porta do motor (kind 'door'): a/b da entidade. Porta-objeto (kind 'prop', primitiva 'door:<tipo>',
  // doorsClient.js): a folha tem largura params.w centrada na posição do prop, eixo local X girado por rotation[1] (mesma convenção de
  // propView.js: W(x,z) = [x·cos + z·sin, −x·sin + z·cos]), espessura 0,06 m (buildDoorParts t:0.06) e furo em y = min(1,55; h·0,72).
  // Objeto reaproveitado (sem alocação por quadro: isPeepDoor/peeker rodam todo quadro enquanto se espia).
  const S = { ax: 0, az: 0, bx: 0, bz: 0, bottom: 0, thick: 0.08, py: null };
  function seg(e) {
    if (e.kind === 'door') { S.ax = e.a[0]; S.az = e.a[1]; S.bx = e.b[0]; S.bz = e.b[1]; S.bottom = e.bottom || 0; S.thick = e.thickness ?? 0.08; S.py = null; return S; }
    const w = Math.max(0.4, +e.params?.w || 0.95) * Math.abs(e.scale?.[0] ?? 1), h = Math.max(0.8, +e.params?.h || 2.15) * Math.abs(e.scale?.[1] ?? 1);
    const ry = e.rotation?.[1] ?? 0, c = Math.cos(ry) * w / 2, s = Math.sin(ry) * w / 2;
    S.ax = e.position[0] - c; S.az = e.position[2] + s; S.bx = e.position[0] + c; S.bz = e.position[2] - s;
    S.bottom = e.position[1] || 0; S.thick = 0.06; S.py = Math.min(1.55, h * 0.72);
    return S;
  }

  const isPeepDoor = e => {
    if (!e) return false;
    if (e.kind === 'door') return PEEP_TYPES.has(doorTypeOf(e).id) && (e.state === 'closed' || e.state === 'locked') && Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]) >= 0.6;
    // porta-objeto de folha cheia (madeira, velha, metal), fechada (trancada conta) e inteira (arrombada: só sobra o batente)
    if (e.kind !== 'prop' || e.interact?.type !== 'door' || !PEEP_TYPES.has(e.interact.doorType) || e.interact.state === 'open' || e.interact.broken || !e.position) return false;
    const s = seg(e);
    return Math.hypot(s.bx - s.ax, s.bz - s.az) >= 0.6;
  };

  function geometry(e, fromXZ) {
    const S0 = seg(e), ax = S0.ax, az = S0.az, bottom = S0.bottom, thick = S0.thick, pyDef = S0.py;
    const dx = S0.bx - ax, dz = S0.bz - az, len = Math.hypot(dx, dz) || 1;
    const ux = dx / len, uz = dz / len, nx = -uz, nz = ux;
    const v = app.scenes.view(e.id);
    const px = v?.parts?.peep?.x ?? len / 2, py = v?.parts?.peep?.y ?? pyDef ?? 1.55;
    const mx = ax + ux * px, mz = az + uz * px;
    const side = ((fromXZ[0] - mx) * nx + (fromXZ[1] - mz) * nz) >= 0 ? 1 : -1; // lado de quem espia
    const tt = thick / 2 + 0.012;
    const y = bottom + py;
    return {
      pos: [mx - side * nx * tt, y, mz - side * nz * tt],
      dir: [-side * nx, 0, -side * nz],
      far: [mx - side * nx * (tt + FOG_OFFSET), bottom, mz - side * nz * (tt + FOG_OFFSET)],
    };
  }

  /** Token do jogador mais perto da porta (≤ REACH, mesmo andar). */
  function peeker(e) {
    const s = seg(e), mx = (s.ax + s.bx) / 2, mz = (s.az + s.bz) / 2, b = s.bottom;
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
    if (ev.key === 'Escape') { stop(); ev.preventDefault(); ev.stopImmediatePropagation(); return; }
    // pular / agachar / girar (flip) ficam travados enquanto se espia: a tecla é engolida antes de chegar em engine/keys.js
    // (captura em window; as teclas ouvem em window sem captura). Ctrl sozinho também é do agachar: engolir o keydown dele basta.
    const a = document.activeElement;
    if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable)) return; // digitando (chat): não é atalho
    if (BLOCKED_KEYS.some(a => app.keys?.matches(ev, a, true))) { ev.preventDefault(); ev.stopImmediatePropagation(); }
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
