// V9 (W3, rótulos 'Pegar') — medição: o rótulo da tecla E (interactLabelProviders, primeiro que responder) e a ação
// da E (defaultActionFor, primeira que responder) apontam para a MESMA coisa? Cria no chão (como o servidor cria):
// chave caída (key:drop, doorlocks.js), fruta caída (fruit:drop, nature.js), livro caído (books.js, controle) e um
// objeto segurável comum (controle). Para cada um mede: rótulo, ação (trecho do código) e o pacote que venceu.
// Divergência = rótulo 'Pegar…' com ação de outro pacote (ex.: ler/abrir). node tools/qa/run.mjs <base> tools/qa/tests/w3_rotulos.mjs tools/qa/out/w3_rot
import { mainEval, joinAsGM } from '../lib.mjs';

export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const r = await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const cam = app.engine.camera;
    const T = await import('three');
    const dir = cam.getWorldDirection(new T.Vector3());
    const cx = cam.position.x + dir.x * 6, cz = cam.position.z + dir.z * 6;
    const base0 = { kind: 'prop', surface: 'wood', collider: 'none', castShadow: false, receiveShadow: true, noCompanions: true };
    const mk = (name, primitive, items, extra = {}, dx = 0) => createEntity('prop', { ...base0, name, primitive, params: {}, position: [cx + dx, 0, cz], inventory: { dropped: true, items }, ...extra });
    const ents = [
      mk('Chave (teste)', 'key:drop', [{ id: 'k1', name: 'Chave de latão', qty: 1, kind: 'key', data: {} }], {}, 0),
      mk('Fruta (teste)', 'fruit:drop', [{ id: 'f1', name: 'Maçã', qty: 1, kind: 'food', data: {} }], {}, 1.2),
      mk('Livro (teste)', 'book:drop', [{ id: 'b1', name: 'Livro de teste', qty: 1, kind: 'book', data: { book: true } }], {}, -1.2),
      createEntity('prop', { ...base0, name: 'Caixa (teste)', primitive: 'box', params: {}, position: [cx, 0, cz + 1.4] }),
      // comida segurável no chão (food.js: para não-GM a ação padrão pode ser COMER, não pegar)
      createEntity('prop', { ...base0, name: 'Hambúrguer (teste)', primitive: 'food-burger', params: {}, position: [cx - 1.3, 0, cz - 0.5] }),
    ];
    // token atuante ao lado (o rótulo do stow.js só aparece com um token que age perto do objeto)
    // dono = o próprio mestre: o GM só age (inv.actingToken) com tokens que possui (ownsEntityStrict)
    const tokT = createEntity('token', { name: 'Token atuante (teste)', position: [cx - 0.9, 0, cz + 0.4], ownerIds: [st.user.id] });
    await st.createEntities([...ents, tokT]);
    await new Promise(res => setTimeout(res, 2500));
    const rows = [];
    for (const want of ents) {
      const e = Object.values(st.scene.entities).find(x => x.name === want.name);
      if (!e) { rows.push({ name: want.name, missing: true }); continue; }
      let label = null, labelFrom = -1;
      app.interactLabelProviders.forEach((fn, i) => { if (label == null) { try { const l = fn(e); if (l) { label = l; labelFrom = i; } } catch { } } });
      const act = app.interaction.defaultActionFor?.(e, null) || null;
      rows.push({ name: want.name, primitive: e.primitive, dropped: !!e.inventory?.dropped, label, labelFrom, hasAction: !!act, actionSrc: act ? String(act).replace(/\\s+/g, ' ').slice(0, 120) : null });
    }
    return { rows, n: ents.length, withToken: !!Object.values(st.scene.entities).find(x => x.name === 'Token atuante (teste)') };`, 120000);
  const rows = r.ok ? r.r.rows : [];
  const withToken = r.ok ? r.r.withToken : false;
  const nEsperado = r.ok ? r.r.n : 0;
  const verb = /^Pegar/;
  const pick = rows.filter(x => x.label && verb.test(x.label));
  // consistente: rótulo 'Pegar' e a ação é a de pegar (pickUp / pickDropped / pegar) — nada de ler/abrir/usar
  const consistent = pick.every(x => x.hasAction && /pick|pegar|take/i.test(x.actionSrc || ''));
  return { ok: r.ok, withToken, rows, pickLabels: pick.length, consistent, pass: r.ok && withToken && rows.length === nEsperado && rows.every(x => !x.missing) && consistent, e: r.e };
};
