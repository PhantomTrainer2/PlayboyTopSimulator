// V8 (A2c) — o anel sob os tokens fica discreto; ao passar o mouse sobre um token ele acende um pouco (e fica nítido
// quando selecionado). Liga o evento 'hover' da interação ao tokenView, sem raycast extra.
import { setHoveredToken } from '../engine/entities/tokenView.js';

export function install(app) {
  const it = app.interaction;
  if (!it?.on) return;
  it.on('hover', e => setHoveredToken(e && e.kind === 'token' ? e.id : null));
}
