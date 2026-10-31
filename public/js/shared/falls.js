// Dano de queda (V5, 51) — regras usadas pelo cliente (prévia/janela do mestre) e pelo servidor (quem rola e aplica).
// Configuração da mesa em settings.falls (só o mestre muda, via room.settings):
//   on: liga/desliga · minFt: altura mínima (pés) · perFt: a cada quantos pés soma um dado · die: lados do dado
//   maxDice: teto de dados · prone: cai deitado · any: também vale para quedas comuns (soltar da parede, pular de alto),
//   não só para "sem fôlego" e "falhou no teste de Escalar".
export const FALL_DEFAULTS = { on: true, minFt: 10, perFt: 10, die: 6, maxDice: 20, prone: true, any: false };
export const M_TO_FT = 3.28084;

const num = (v, d, a, b) => { const n = Number(v); return Number.isFinite(n) ? Math.max(a, Math.min(b, n)) : d; };

/** Configuração efetiva (valores fora da faixa voltam ao padrão / são limitados). */
export function fallConfig(settings) {
  const f = settings?.falls || {};
  return {
    on: f.on !== false,
    minFt: num(f.minFt, FALL_DEFAULTS.minFt, 1, 500),
    perFt: num(f.perFt, FALL_DEFAULTS.perFt, 1, 500),
    die: [4, 6, 8, 10, 12, 20].includes(Number(f.die)) ? Number(f.die) : FALL_DEFAULTS.die,
    maxDice: Math.round(num(f.maxDice, FALL_DEFAULTS.maxDice, 1, 100)),
    prone: f.prone !== false,
    any: f.any === true,
  };
}

/** Quantos dados uma queda de `heightM` metros causa (0 = abaixo da altura mínima ou desligado). */
export function fallDice(cfg, heightM) {
  const ft = (Number(heightM) || 0) * M_TO_FT;
  if (!cfg.on || ft + 1e-6 < cfg.minFt) return 0;
  return Math.max(1, Math.min(cfg.maxDice, Math.floor(ft / cfg.perFt + 1e-6)));
}

/** Texto curto da regra (janela do mestre / chat). */
export function fallRuleText(cfg) {
  if (!cfg.on) return 'Dano de queda desligado.';
  return `A partir de ${cfg.minFt} pés (${(cfg.minFt / M_TO_FT).toFixed(1).replace('.', ',')} m): 1d${cfg.die} a cada ${cfg.perFt} pés, até ${cfg.maxDice}d${cfg.die}.`;
}
