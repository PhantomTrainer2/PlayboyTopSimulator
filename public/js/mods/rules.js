// Pacote K — Regras: testes automáticos de perícia ao tentar ações (pedido 6) e "mesa para o alto" (pedido 5).
// Expõe app.rules (contrato V4 §3.2):
//   skill(tokenId, key) → { mod, value, label, kind, formula, … } | null
//   check(tokenId, key, { dc, label, action }) → Promise<{ ok, total, natural, dc, skipped, … }>
//   wants(action) → bool
// e também passiveDc(tokenId, key), config(), intercept(spec), flip(opts), unflip(), ACTIONS, KEYS.
import { createRules } from '../rules/check.js';
import { installHooks, intercept } from '../rules/hooks.js';
import { installFlip } from '../rules/flip.js';
import { installPanel } from '../rules/panel.js';

export function install(app) {
  const rules = createRules(app);
  app.rules = rules;
  rules.intercept = intercept;
  installHooks(app);
  const flip = installFlip(app);
  rules.flip = flip.flip;
  rules.unflip = flip.unflip;
  rules.flipInfo = flip.info;
  installPanel(app, flip);
}
