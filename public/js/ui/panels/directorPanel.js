// Diretor de câmera (modo streamer): shots salvos, trilhos cinematográficos, direção automática
// e link da visualização sem interface para capturar no OBS.
import { yawBehind } from '../../engine/cameras.js';
import { h, clear, prompt, confirm } from '../dom.js';
import { uid, deepClone } from '../../core/util.js';

export function renderDirectorPanel(app, el) {
  const st = app.store;
  function draw() {
    clear(el);
    const d = st.state.director || { shots: {}, rails: {}, auto: {} };
    const link = `${location.origin}/?room=${st.state.id}&stream=${d.streamKey || ''}`;
    // câmeras dos tokens: cinemático só para o mestre ou para todos
    const tokens = app.scenes.tokens().filter(v => v.root.visible);
    el.append(
      h('div.form-section', '🎥 Câmera nos tokens'),
      h('div.hint', 'Movimento cinematográfico até as costas do token (3ª pessoa). 👥 faz o mesmo para TODOS os jogadores, que ficam presos até você liberar (ou apertarem Esc).'),
      h('div.cam-token-list', tokens.length ? tokens.map(v => h('div.shot-row',
        h('span.shot-name', v.e.name || 'Token'),
        h('button.mini', { title: 'Só a minha câmera', onclick: () => app.cinematicOTS(v.e.id, false) }, '🎥'),
        h('button.mini', { title: 'Câmera de todos', onclick: () => app.cinematicOTS(v.e.id, true) }, '👥'),
      )) : h('div.empty', 'Nenhum token na cena.')),
      h('div.panel-toolbar',
        h('button', { onclick: () => app.socket.request('director.play', { everyone: true, cmd: { type: 'look', position: app.cameras.target.toArray(), lock: true } }) }, '📡 Todos olharem para onde estou olhando'),
        h('button', { onclick: () => app.socket.request('director.play', { everyone: true, cmd: { type: 'release' } }) }, '🔓 Liberar câmeras'),
      ),
      h('div.form-section', '📺 Visualização para OBS'),
      h('div.hint', 'Abra este link como "Fonte de navegador" no OBS (1920×1080). Mostra só a cena, sem interface, com a visão do grupo. A voz fica muda; acrescente &voice=1 para incluí-la.'),
      h('div.copy-row', h('input', { type: 'text', readOnly: true, value: link }), h('button.mini', { onclick: () => { navigator.clipboard?.writeText(link); app.toast('Link copiado.', 'ok'); } }, '📋')),
      h('div.form-section', '🤖 Direção automática'),
      ...[['turns', 'Focar o token do turno atual'], ['crits', 'Close dramático em críticos/falhas'], ['dialogue', 'Focar quem fala no chat (como personagem)']].map(([k, label]) =>
        h('label.check-row', h('input', { type: 'checkbox', checked: d.auto?.[k] !== false, onchange: e => app.socket.request('director.update', { changes: { ['auto.' + k]: e.target.checked } }) }), label)),
      h('div.form-section', '🎥 Shots'),
      h('div.panel-toolbar', h('button.primary', {
        onclick: async () => {
          const name = await prompt('Nome do shot', `Shot ${Object.keys(d.shots || {}).length + 1}`);
          if (!name) return;
          const s = { id: uid('shot'), name, ...app.cameras.snapshot() };
          await app.socket.request('director.update', { changes: { ['shots.' + s.id]: s } });
        },
      }, '📸 Salvar câmera atual')),
    );
    const shots = Object.values(d.shots || {});
    for (const s of shots) {
      el.append(h('div.shot-row',
        h('span.shot-name', s.name),
        h('button.mini', { title: 'Ir (só você)', onclick: () => app.cameras.flyTo(s.position, s.target, 1.2) }, '👁'),
        h('button.mini', { title: 'Cortar no stream', onclick: () => app.socket.request('director.play', { cmd: { type: 'shot', shot: s, duration: 1.5 } }) }, '📺'),
        h('button.mini', { title: 'Levar todos os jogadores', onclick: () => app.socket.request('director.play', { everyone: true, cmd: { type: 'shot', shot: s, duration: 1.5 } }) }, '👥'),
        h('button.mini', { title: 'Excluir', onclick: () => app.socket.request('director.update', { changes: { ['shots.' + s.id]: null } }) }, '✕'),
      ));
    }
    if (!shots.length) el.append(h('div.empty', 'Posicione a câmera e salve shots para montar trilhos.'));

    el.append(h('div.form-section', '🛤️ Trilhos cinematográficos'));
    el.append(h('div.panel-toolbar', h('button', {
      disabled: shots.length < 2,
      onclick: async () => {
        const name = await prompt('Nome do trilho', 'Trilho ' + (Object.keys(d.rails || {}).length + 1));
        if (!name) return;
        const r = { id: uid('rail'), name, steps: shots.map(s => ({ shotId: s.id, duration: 3, ease: 'inOut' })) };
        await app.socket.request('director.update', { changes: { ['rails.' + r.id]: r } });
      },
    }, '➕ Trilho com todos os shots')));
    for (const r of Object.values(d.rails || {})) {
      const steps = h('div.rail-steps');
      r.steps.forEach((stp, i) => {
        const shot = d.shots?.[stp.shotId];
        steps.append(h('div.rail-step',
          h('span', `${i + 1}. ${shot?.name || '(shot removido)'}`),
          h('input', { type: 'number', min: 0.2, step: 0.5, value: stp.duration, title: 'Duração (s)', onchange: e => { const nr = deepClone(r); nr.steps[i].duration = Number(e.target.value) || 3; app.socket.request('director.update', { changes: { ['rails.' + r.id]: nr } }); } }),
          h('select', { onchange: e => { const nr = deepClone(r); nr.steps[i].ease = e.target.value; app.socket.request('director.update', { changes: { ['rails.' + r.id]: nr } }); } }, ['inOut', 'linear', 'in', 'out'].map(x => h('option', { value: x, selected: stp.ease === x }, x))),
        ));
      });
      el.append(h('div.rail',
        h('div.rail-head', h('b', r.name),
          h('button.mini', { title: 'Pré-visualizar', onclick: () => app.director.playRail(r) }, '👁'),
          h('button.mini', { title: 'Tocar no stream', onclick: () => app.socket.request('director.play', { cmd: { type: 'rail', rail: app.director.resolveRail(r) } }) }, '📺'),
          h('button.mini', { title: 'Tocar para todos', onclick: () => app.socket.request('director.play', { everyone: true, cmd: { type: 'rail', rail: app.director.resolveRail(r) } }) }, '👥'),
          h('button.mini', { onclick: async () => { if (await confirm('Excluir trilho?', r.name)) app.socket.request('director.update', { changes: { ['rails.' + r.id]: null } }); } }, '✕')),
        steps));
    }
  }
  draw();
  st.on('director', draw);
}

/** Lógica do diretor (executa em todos os clientes, principalmente no streamer). */
export class Director {
  constructor(app) {
    this.app = app;
    app.store.on('director.play', m => this.exec(m.cmd));
  }
  get auto() { return this.app.store.state?.director?.auto || {}; }
  get isStream() { return this.app.store.user?.stream; }

  resolveRail(r) {
    const shots = this.app.store.state.director.shots || {};
    return { name: r.name, steps: r.steps.map(s => ({ ...shots[s.shotId], duration: s.duration, ease: s.ease })).filter(s => s.position) };
  }
  playRail(r) { const rr = r.steps[0]?.position ? r : this.resolveRail(r); this.app.cameras.playRail(rr.steps); }

  exec(cmd) {
    if (!cmd) return;
    const cam = this.app.cameras;
    if (cmd.type === 'shot') cam.flyTo(cmd.shot.position, cmd.shot.target, cmd.duration || 1.5);
    else if (cmd.type === 'rail') cam.playRail(cmd.rail.steps);
    else if (cmd.type === 'focus') this.dramatic(cmd.position, cmd.style);
    else if (cmd.type === 'ots') this.overShoulder(cmd.tokenId, cmd);
    else if (cmd.type === 'look') this.lookAt(cmd.position, cmd);
    else if (cmd.type === 'release') this.release();
    if (cmd.lock && !this.app.store.isGM) this.lock(cmd.by);
  }

  /** Movimento cinematográfico: sobe em arco e desce até as costas do token; termina em 3ª pessoa. */
  overShoulder(tokenId, { duration = 2.4 } = {}) {
    const v = this.app.scenes.view(tokenId);
    if (!v) return;
    const cam = this.app.cameras;
    const head = v.displayPos.clone(); head.y += (v.e.size?.[1] ?? 1.6) * 0.92;
    const yaw = yawBehind(v.e.facing || 0); // costas do token
    const back = [Math.sin(yaw), Math.cos(yaw)];
    const side = [Math.cos(yaw) * 0.5, -Math.sin(yaw) * 0.5];
    const end = [head.x + back[0] * 3.1 + side[0], head.y + 0.55, head.z + back[1] * 3.1 + side[1]];
    const look = [head.x - back[0] * 2 + side[0], head.y, head.z - back[1] * 2 + side[1]];
    const from = cam.camera.position;
    const mid = [(from.x + end[0]) / 2, Math.max(from.y, end[1]) + 6, (from.z + end[2]) / 2];
    cam.playRail([
      { position: mid, target: [head.x, head.y, head.z], duration: duration * 0.45, ease: 'in' },
      { position: end, target: look, duration: duration * 0.55, ease: 'out' },
    ]);
    const off = cam.on('rail', playing => {
      if (playing) return;
      off();
      cam.followYaw = yaw;
      cam.followPitch = 0.18;
      cam.followDist = 3.1;
      // só olha pelas costas: quem quiser controlar o próprio token usa "Câmera em 3ª pessoa"
      cam.setMode('follow', { view: v, spectate: true });
      cam.followYaw = yaw;
      this.app._refreshCamButtons?.();
    });
  }

  /** Leva a câmera para um ponto com arco suave. */
  lookAt(position, { duration = 2 } = {}) {
    const cam = this.app.cameras;
    const p = position;
    const from = cam.camera.position;
    const dir = [from.x - p[0], from.z - p[2]];
    const len = Math.hypot(dir[0], dir[1]) || 1;
    const end = [p[0] + dir[0] / len * 9, p[1] + 7, p[2] + dir[1] / len * 9];
    const mid = [(from.x + end[0]) / 2, Math.max(from.y, end[1]) + 5, (from.z + end[2]) / 2];
    cam.playRail([{ position: mid, target: p, duration: duration * 0.4, ease: 'in' }, { position: end, target: p, duration: duration * 0.6, ease: 'out' }]);
  }

  lock() {
    const cam = this.app.cameras;
    cam.locked = true;
    this.app.interaction.suspended = true;
    document.body.classList.add('cam-locked');
    this.app.toast('🎬 O mestre está conduzindo a câmera. Pressione Esc para sair.', 'info', 5000);
  }

  release() {
    const cam = this.app.cameras;
    if (!cam.locked) return;
    cam.locked = false;
    this.app.interaction.suspended = false;
    document.body.classList.remove('cam-locked');
  }

  /** Close dramático num ponto (críticos, diálogos). */
  dramatic(pos, style = 'close') {
    const cam = this.app.cameras;
    const p = Array.isArray(pos) ? pos : pos.toArray();
    const target = [p[0], p[1] + 1.2, p[2]];
    const angle = Math.random() * Math.PI * 2;
    const dist = style === 'close' ? 3.2 : 7;
    const from = [p[0] + Math.cos(angle) * dist, p[1] + (style === 'close' ? 1.8 : 4.5), p[2] + Math.sin(angle) * dist];
    const orbit = [p[0] + Math.cos(angle + 0.6) * dist, from[1], p[2] + Math.sin(angle + 0.6) * dist];
    cam.playRail([{ position: from, target, duration: 1.2, ease: 'out' }, { position: orbit, target, duration: 3.5, ease: 'linear' }]);
  }

  tokenPos(tokenId) {
    const v = tokenId && this.app.scenes.view(tokenId);
    return v ? v.displayPos.toArray() : null;
  }

  onTurn(cb) {
    if (!this.isStream || this.auto.turns === false) return;
    const p = this.tokenPos(cb.tokenId);
    if (p) this.app.cameras.focusOn(p, 9);
  }

  onChat(m) {
    if (!this.isStream) return;
    const tokenId = m.speaker?.tokenId;
    if (m.roll && (m.roll.isCrit || m.roll.isFumble) && this.auto.crits !== false) {
      const p = this.tokenPos(tokenId);
      if (p) this.dramatic(p, 'close');
    } else if ((m.type === 'text' || m.type === 'emote') && m.speaker?.actorId && this.auto.dialogue !== false) {
      const p = this.tokenPos(tokenId);
      if (p) this.dramatic(p, 'medium');
    }
  }
}
