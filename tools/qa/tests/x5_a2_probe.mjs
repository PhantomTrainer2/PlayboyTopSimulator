// V8 A2 — sondagem do mapeamento Vigor/Força no sistema padrão do QA (Ordem Paranormal): mod / resistência / fator de carga por valor do atributo.
import { joinAsGM } from '../lib.mjs';
import { ev } from './x5_a2_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  const r = await ev(page, `
    const app = window.vtt, st = app.store, s = app.socket, C = app.characters; const SK = await import('/js/actions/skills.js');
    const { createEntity } = await import('/js/shared/entities.js'); const { createActorData } = await import('/js/ui/sheet.js');
    const sys = st.system('ordem-paranormal'); const base = createActorData(sys, Object.keys(sys.actorTypes)[0]);
    const keys = Object.keys(base.data.atributos || {});
    const out = { keys, default: JSON.stringify(base.data.atributos), rows: [] };
    for (const v of [0, 1, 2, 3, 5]) {
      const d = JSON.parse(JSON.stringify(base.data)); for (const k of ['VIG', 'FOR']) if (d.atributos && k in d.atributos) d.atributos[k] = v;
      const a = await s.request('actor.create', { actor: { name: 'OP' + v, systemId: 'ordem-paranormal', type: base.type, data: d, visibility: 'all' } });
      const r = await st.createEntities([createEntity('token', { name: 'OP' + v, position: [v * 2, 0, 0], actorId: a.id })]);
      await new Promise(r => setTimeout(r, 400));
      const id = r.ids[0];
      const sc = app.rules.skill(id, 'constitution'), sf = app.rules.skill(id, 'strength');
      out.rows.push({ v, conMod: sc?.mod, conDice: sc?.dice, forMod: sf?.mod, endurance: +SK.enduranceOf(app, id).toFixed(2), carry: +SK.carryFactor(app, id).toFixed(2) });
    }
    return out;`);
  return { r, pass: true };
};
