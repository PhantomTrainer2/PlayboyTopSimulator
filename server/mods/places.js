// V5 (pacote P) — servidor dos estabelecimentos:
//   - preço dos produtos-paródia (pacote G: items/values.js) e o conteúdo dos móveis (build/loot.js) — iguais ao cliente;
//   - fonte termal (88): quem está sentado dentro de uma 'pack:onsen-pool' descansa bem mais rápido (cansaço do
//     pacote N cai 18/h de jogo em vez de 2/h) — gancho `tick` da barra de cansaço, sem mexer na lógica do N;
//     o calor da água é uma fonte do pacote O (entity.heat, posto pelo gerador).
//   - show de luzes (103): estado em scene.club, gravado pelo scene.update (que já exige o mestre); aqui só se
//     confere o formato (nada de objeto enorme ou valores estranhos vindos de um mestre com o console aberto).
import { setPriceRef } from '../../public/js/items/values.js';
import { registerProductPrices, extendLoot } from '../../public/js/places/products.js';
import { LOOT_TABLES } from '../../public/js/build/loot.js';
import { registerNeed, needDef } from '../../public/js/needs/registry.js';
import { MODES, clubCfg } from '../../public/js/places/showCfg.js';

const ONSEN_RELIEF = 18; // pontos de cansaço por hora de jogo, de molho
const MODE_IDS = new Set(MODES.map(m => m[0]));
const isColor = c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);

/** Limpa scene.club (formato fixo). */
export function sanitizeClub(v) {
  if (v == null) return null;
  if (typeof v !== 'object' || Array.isArray(v)) throw new Error('Show de luzes inválido');
  const c = clubCfg({ club: v });
  const num = (x, a, b, d) => { const n = Number(x); return Number.isFinite(n) ? Math.max(a, Math.min(b, n)) : d; };
  return {
    on: !!c.on, mode: MODE_IDS.has(c.mode) ? c.mode : 'balada', speed: num(c.speed, 0.1, 4, 1), bpm: Math.round(num(c.bpm, 40, 220, 128)),
    sync: c.sync !== false, strobe: c.strobe !== false, lasers: c.lasers !== false, heads: c.heads !== false, ball: c.ball !== false,
    colors: c.colors.filter(isColor).slice(0, 4).concat(['#ff2fb0', '#00e5ff', '#b6ff00', '#9b5cff']).slice(0, 4), intensity: num(c.intensity, 0, 2, 1), house: num(c.house, 0, 1, 0.12),
  };
}

export function register(api) {
  registerProductPrices(setPriceRef);
  extendLoot(LOOT_TABLES);

  // ---------------------------------------------------------------- fonte termal: descanso turbinado
  const base = needDef('fatigue');
  if (base) {
    const prevTick = base.tick;
    registerNeed({
      ...base,
      tick(a) {
        const tok = a.tok, fid = tok?.furniture?.id;
        if (fid && tok.pose === 'sit' && a.scene?.entities?.[fid]?.primitive === 'pack:onsen-pool') {
          const speed = Number(a.cfg?.speed) || 1;
          return a.value - ONSEN_RELIEF * speed * a.hours;
        }
        return typeof prevTick === 'function' ? prevTick(a) : undefined;
      },
    });
  }

  // ---------------------------------------------------------------- show: formato do scene.club
  const prev = api.handlers['scene.update'];
  if (prev) {
    api.handlers['scene.update'] = (client, room, msg) => {
      const ch = msg?.changes;
      if (ch && typeof ch === 'object') {
        for (const k of Object.keys(ch)) {
          if (k === 'club') ch.club = sanitizeClub(ch.club);
          else if (k.startsWith('club.')) delete ch[k]; // só o objeto inteiro (já conferido)
        }
      }
      return prev(client, room, msg);
    };
  }
}
