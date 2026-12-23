// V8 W2 G6 — objetos na mão do personagem pintado (copo, garrafa, livro, bolsa, bandeja, ferramentas, vassoura,
// prancheta, bastão, caneta, celular, tocha). Pintados no MESMO quadro do boneco (canvas do worker): sem shader, sem
// draw call extra por token. Puro (sem three, sem DOM): roda no worker de pintura e no teste de ancoragem (node).
//  - HAND_PROPS[id]: { hold (pose do braço segurando, em HOLD_POSE), two (as duas mãos), len (alcance para a ponta) }
//  - heldPose(pose, id, anim): sobrescreve o(s) braço(s) que seguram o item nas animações parado/andando (HELD_LOCO);
//    nas demais (serviço, sentado) vale a pose da própria animação. Chamado por painter.js e dollMedia.handLocal.
//  - paintHandProp(ctx, id, px): desenha o item com a origem na empunhadura e o topo do item apontando para −y local
//    (mesma convenção de gear.drawProp: o chamador já fez translate/rotate para a mão).
//  - heldFor(anim, e): item segurado pelo token agora (e.handItem explícito > mapa do gesto de serviço; NÃO é e.held, que é o item carregado). '' = nada.
// Precedência (feita no chamador): arma na mão ou lanterna na mão vencem o item; o item nunca entra na mão de arma.

export const HOLD_POSE = {
  carry: { pitch: 0.55, roll: 0.05, elbow: 1.25, twist: -0.1, wrist: 0, hand: 'grip', curl: 0.7, thumb: 0.6, spread: 0 },
  cup: { pitch: 0.72, roll: 0.06, elbow: 1.45, twist: -0.15, wrist: 0.1, hand: 'cup', curl: 0.5, thumb: 0.6, spread: 0 },
  tool: { pitch: 0.85, roll: 0.08, elbow: 0.95, twist: -0.2, wrist: 0, hand: 'grip', curl: 0.85, thumb: 0.8, spread: 0 },
  flat: { pitch: 0.95, roll: 0.1, elbow: 1.35, twist: -0.3, wrist: -0.15, hand: 'relax', curl: 0.4, thumb: 0.5, spread: 0.2 },
  pole: { pitch: 1.0, roll: 0.05, elbow: 0.25, twist: -0.2, wrist: 0, hand: 'grip', curl: 0.85, thumb: 0.8, spread: 0 },
};

export const HAND_PROPS = {
  mug: { hold: 'cup', len: 0.04 },
  bottle: { hold: 'carry', len: 0.05 },
  book: { hold: 'flat', len: 0.03 },
  bag: { hold: 'carry', len: 0.03 },
  tray: { hold: 'flat', two: true, len: 0.1 },
  wrench: { hold: 'tool', len: 0.06 },
  hammer: { hold: 'tool', len: 0.05 },
  broom: { hold: 'flat', two: true, len: 0.2 },
  clipboard: { hold: 'flat', len: 0.03 },
  staff: { hold: 'pole', len: 0.25 },
  pen: { hold: 'tool', len: 0.02 },
  phone: { hold: 'flat', len: 0.02 },
  torch: { hold: 'pole', len: 0.1 },
};
export const HAND_PROP_IDS = Object.keys(HAND_PROPS);

// Animações em que o item segue a pose de empunhadura (o resto usa a pose própria da animação)
export const HELD_LOCO = new Set(['idle', 'walk', 'run', 'sneak', 'talk', 'hold', 'drunk_idle']);

// Gesto de serviço -> item (o token não precisa de campo extra; e.handItem explícito tem prioridade)
export const SVC_HELD = { svc_serve: 'tray', svc_sweep: 'broom', svc_repair: 'wrench', clin_write: 'clipboard' };

/** Sobrescreve os braços que seguram o item (só em HELD_LOCO e sem item próprio da animação). Muda e devolve o pose. */
export function heldPose(pose, id, anim) {
  const hp = id && HAND_PROPS[id];
  if (!hp || !pose || !HELD_LOCO.has(anim)) return pose;
  const h = HOLD_POSE[hp.hold];
  pose.armR = { ...(pose.armR || {}), ...h };
  // rig.js: roll e twist entram multiplicados por s (+1 esquerdo, −1 direito): o mesmo valor nos dois braços é simétrico
  if (hp.two) pose.armL = { ...(pose.armL || {}), ...h };
  return pose;
}

/**
 * Item que o token segura agora. e.handItem (string = id de HAND_PROPS) é o campo deste sistema. NÃO usar e.held:
 * e.held já é o objeto carregado do sistema de itens (actions/carry.js, poses.js), que desenha uma caixa na mão.
 */
export function heldFor(anim, e) {
  const explicit = e && typeof e.handItem === 'string' ? e.handItem : '';
  if (explicit && HAND_PROPS[explicit]) return explicit;
  return SVC_HELD[anim] || '';
}

const INK = '#1b1a1f';
function box(ctx, x0, y0, x1, y1, fill, px) {
  ctx.fillStyle = fill; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  ctx.strokeStyle = INK; ctx.lineWidth = px * 0.9; ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
}
function ell(ctx, x, y, rx, ry, fill, px) {
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = px * 0.9; ctx.stroke();
}

/** Desenha o item (origem = empunhadura; topo do item em −y). ctx já está transladado/rotacionado para a mão. */
export function paintHandProp(ctx, id, px) {
  switch (id) {
    case 'mug':
      box(ctx, -0.012, -0.026, 0.012, 0.012, '#f4f1ea', px);
      ctx.strokeStyle = '#f4f1ea'; ctx.lineWidth = 0.004; ctx.beginPath(); ctx.arc(0.013, -0.006, 0.007, -Math.PI / 2, Math.PI / 2); ctx.stroke();
      ell(ctx, 0, -0.026, 0.012, 0.003, '#5a2a14', px);
      break;
    case 'bottle':
      box(ctx, -0.01, -0.004, 0.01, 0.03, '#2f6b3a', px);
      box(ctx, -0.004, -0.02, 0.004, -0.004, '#2f6b3a', px);
      box(ctx, -0.0045, -0.026, 0.0045, -0.02, '#c9a227', px);
      box(ctx, -0.011, 0.0, 0.011, 0.016, '#e8e2d6', px);
      break;
    case 'book':
      box(ctx, -0.02, -0.026, 0.02, 0.026, '#7a2e2e', px);
      box(ctx, 0.016, -0.024, 0.02, 0.024, '#f3ecd8', px);
      break;
    case 'bag':
      ctx.strokeStyle = '#4a3020'; ctx.lineWidth = 0.003; ctx.beginPath(); ctx.arc(0, -0.012, 0.01, Math.PI, 0); ctx.stroke();
      box(ctx, -0.02, -0.012, 0.02, 0.02, '#6b4a2e', px);
      box(ctx, -0.02, -0.012, 0.02, -0.002, '#5a3c24', px);
      break;
    case 'tray':
      ell(ctx, 0, 0, 0.1, 0.02, '#6f767e', px);
      ell(ctx, 0, -0.004, 0.092, 0.016, '#b4bbc3', px);
      ell(ctx, -0.045, -0.009, 0.03, 0.007, '#f7f7f5', px); // prato com comida
      ell(ctx, -0.045, -0.014, 0.017, 0.008, '#c87a3a', px);
      box(ctx, 0.018, -0.05, 0.036, -0.006, '#cfe8f5', px);  // copos
      box(ctx, 0.019, -0.034, 0.035, -0.007, '#d9902f', px);
      box(ctx, 0.047, -0.042, 0.063, -0.004, '#f4f1ea', px);
      break;
    case 'wrench':
      box(ctx, -0.003, -0.03, 0.003, 0.03, '#8a8f97', px);
      box(ctx, -0.007, -0.042, 0.007, -0.03, '#8a8f97', px);
      break;
    case 'hammer':
      box(ctx, -0.0025, -0.008, 0.0025, 0.04, '#8b5a2b', px);
      box(ctx, -0.012, -0.018, 0.012, -0.008, '#6d7178', px);
      break;
    case 'broom':
      box(ctx, -0.0035, -0.04, 0.0035, 0.2, '#9a7046', px);
      box(ctx, -0.026, 0.2, 0.026, 0.27, '#d8b04e', px);
      break;
    case 'clipboard':
      box(ctx, -0.02, -0.026, 0.02, 0.026, '#8b6a3f', px);
      box(ctx, -0.016, -0.02, 0.016, 0.02, '#fbfbf6', px);
      box(ctx, -0.008, -0.03, 0.008, -0.024, '#9aa1a8', px);
      break;
    case 'staff':
      box(ctx, -0.0045, -0.22, 0.0045, 0.03, '#6b4a2a', px);
      ell(ctx, 0, -0.236, 0.012, 0.012, '#9fd3ff', px);
      break;
    case 'pen':
      box(ctx, -0.0035, -0.02, 0.0035, 0.02, '#1e3c8a', px);
      box(ctx, -0.002, 0.02, 0.002, 0.024, '#c9ced6', px);
      break;
    case 'phone':
      box(ctx, -0.011, -0.02, 0.011, 0.02, '#15161a', px);
      box(ctx, -0.008, -0.016, 0.008, 0.016, '#6ec6ff', px);
      break;
    case 'torch':
      box(ctx, -0.004, -0.02, 0.004, 0.03, '#6b4a2a', px);
      ell(ctx, 0, -0.032, 0.009, 0.014, '#ffb347', px);
      ell(ctx, 0, -0.03, 0.004, 0.007, '#fff1b5', px);
      break;
    default: break;
  }
}
