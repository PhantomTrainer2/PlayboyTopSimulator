// W5 hospital — validação dos mapas gerados (build/validate.js: sobreposição, porta bloqueada, alcance das salas) em vários
// tamanhos e sementes, moderno e medieval; confere também que nenhuma mobília de chão fica sob o círculo do heliponto.
// pass = 0 erros de validação, 0 peças de chão sob o heliponto e nenhum erro de página.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const out = {};
  const CASES = [['small', 1, 'modern'], ['small', 2, 'modern'], ['medium', 1, 'modern'], ['medium', 2, 'modern'], ['medium', 3, 'modern'], ['large', 1, 'modern'], ['large', 2, 'modern'], ['medium', 1, 'medieval'], ['small', 1, 'medieval']];
  for (const [size, seed, style] of CASES) {
    const r = await mainEval(page, `
      const { validateMap } = await import('/js/build/validate.js');
      const { map } = await window.__t.make('hospital', { size: '${size}', seed: ${seed}, style: '${style}' });
      const v = validateMap(map.entities);
      const E = map.entities, pr = e => (e.primitive || '').replace(/^pack:/, '');
      const nf = ('${style}' === 'modern' ? { small: 4, medium: 5, large: 6 } : { small: 2, medium: 3, large: 4 })['${size}']; // V8 (P17): moderno em L/H = 4/5/6 andares; medieval retangular = 2/3/4
      const heli = E.find(e => e.primitive === 'pack:hosp-helipad');
      const HANG = new Set(['ceiling-lamp', 'ceiling-panel', 'chandelier', 'light-switch', 'ac-split', 'store-sign', 'surgical-lamp', 'hosp-spot-cone', 'xray-viewer', 'hosp-tv', 'breaker-panel', 'bld-fakeint', 'bld-rooftop']); // V8 (P17): bld-fakeint/bld-rooftop = entidades-contêiner na origem, não mobília
      const under = heli ? E.filter(e => e.kind === 'prop' && e.primitive?.startsWith('pack:') && (e.level || 0) === nf - 1 && !HANG.has(pr(e)) && Math.hypot(e.position[0] - heli.position[0], e.position[2] - heli.position[2]) < 3.6).map(e => pr(e)) : [];
      const cnt = {}; for (const e of E) if (e.kind === 'prop' && e.primitive?.startsWith('pack:')) cnt[pr(e)] = (cnt[pr(e)] || 0) + 1;
      return { n: E.length, nErr: v.errors.length, errors: v.errors.slice(0, 6), nWarn: v.warnings.length, warn: v.warnings.slice(0, 4), under, ntok: E.filter(e => e.kind === 'token').length,
        novos: ['hosp-instr-cart', 'hosp-anesthesia', 'hosp-scrub-sink', 'hosp-supply-cabinet', 'hosp-ct'].map(k => k + ':' + (cnt[k] || 0)).join(' ') };`, 300000);
    out[size + '-' + seed + '-' + style] = r.r || { err: String(r.e || '').slice(0, 300) };
  }
  out.errs = msgs.filter(m => /pageerror/.test(m)).slice(0, 5);
  out.pass = Object.entries(out).every(([k, v]) => k === 'errs' || k === 'pass' || (v && v.nErr === 0 && !(v.under || []).length)) && !out.errs.length;
  return out;
};
