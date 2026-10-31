// Tipos de item (pacote I) no cliente: rótulo do botão "Usar", detalhes na janela, campos do editor do
// mestre e ações extras. O efeito real roda no servidor (api.itemHooks em server/mods/items.js).
import { h } from '../ui/dom.js';
import { chargeNow, durabilityHint, tagsOf } from '../inventory/model.js';
import { EFFECT_TYPES } from './catalog.js';
import { playItemSound } from './sounds.js';

const pct = v => Math.round(Math.max(0, Math.min(1, v || 0)) * 100);
const meter = (label, v, color, text) => h('div.inv-stat', h('span', label), h('div.inv-meter', h('i', { style: { width: pct(v) + '%', background: color || (v < 0.2 ? 'var(--danger)' : v < 0.5 ? 'var(--warn)' : 'var(--ok)') } })), h('span', text ?? pct(v) + '%'));
const stat = (label, text) => h('div.inv-stat', h('span', label), h('span', text));
const MOUNTS = [['hand_r', '✋ Mão direita'], ['hand_l', '🤚 Mão esquerda'], ['head', '⛑️ Chapéu / cabeça'], ['chest', '🦺 Peito (pequena)'], ['weapon', '🔫 Na arma']];
export const COLORS = ['#fff2d6', '#ffffff', '#cfe3ff', '#ffd27a', '#ff5a4f', '#64ff8a', '#5aa9ff', '#c77dff'];

export function installKinds(app, { openCooking }) {
  const st = app.store;
  const inv = app.inventory;
  const toastErr = err => app.toast(err?.message || String(err), 'error');
  const now = () => app.socket.serverNow();
  const gearSet = (tokenId, slot, changes) => app.socket.request('gear.set', { sceneId: st.viewSceneId, tokenId, slot, changes }).catch(toastErr);
  const posOf = id => { const e = st.entity(id); return e ? [e.position[0], e.position[1] + 1.4, e.position[2]] : undefined; };

  /** Comer/beber/poção: teste (pacote K) para bebida alcoólica, servidor aplica, animação e som locais. */
  function consumeUse(kindOf) {
    return async ctx => {
      const it = ctx.item;
      const args = {};
      const tok = ctx.token;
      if (it.kind === 'drink' && (it.data?.alcohol || 0) > 0 && tok && app.rules?.check && app.rules.wants?.('drink') !== false) {
        try {
          const r = await app.rules.check(tok.id, 'constitution', { dc: 10 + Math.round((tok.drunk || 0) * 10), label: `Segurar a bebida (${it.name})`, action: 'drink' });
          if (r && !r.skipped) args.resisted = !!r.ok;
        } catch { }
      }
      const r = await ctx.server(args);
      const kind = kindOf(it);
      if (tok) {
        playItemSound(app, kind === 'drink' ? (it.kind === 'potion' ? 'bubble' : 'gulp') : 'crunch', { position: posOf(tok.id), volume: 0.8 });
        if (st.ownsEntity(tok)) st.updateEntity(tok.id, { anim: { name: r?.anim || (kind === 'drink' ? 'drink' : 'eat'), t: Date.now() } }).catch(() => { });
        app.playFx({ type: 'act.consume', id: tok.id, kind, final: true, temp: { icon: it.icon || (kind === 'drink' ? '🥤' : '🍞'), entity: it.data?.prop || null } });
      }
      if (r?.texts?.length) app.toast(`${it.icon || ''} ${it.name}: ${r.texts.join(' · ')}`, 'ok', 4500);
      return r;
    };
  }
  const isDrinkLike = it => (it.kind === 'drink' || it.kind === 'potion' ? 'drink' : 'food');
  const cookAction = ctx => (ctx.token && ctx.own ? [{ label: '🍳 Cozinhar…', title: 'Abrir a panela (precisa estar perto de uma fogueira/fogão)', run: () => openCooking({ tokenId: ctx.token.id, preselect: ctx.item.id }) }] : []);
  const healFields = [
    { key: 'heal', label: 'Cura (PV)', placeholder: 'ex.: 2d4+2', hint: 'número ou dados' },
    { key: 'quality', label: 'Qualidade (receitas)', type: 'range', min: 1, max: 5, step: 1, default: 3, fmt: v => '★'.repeat(v) },
    { key: 'tags', label: 'Categorias', placeholder: 'carne, ave, fruta, vegetal, erva, nojento…' },
  ];
  const effectFields = [
    { key: 'effect.type', label: 'Efeito', type: 'select', options: [['', '— nenhum —'], ...EFFECT_TYPES] },
    { key: 'effect.amount', label: 'Quantidade', placeholder: '2d4+2 (cura/dano/tick)' },
    { key: 'effect.duration', label: 'Duração (s)', type: 'number', min: 1, max: 86400 },
    { key: 'effect.every', label: 'A cada (s)', type: 'number', min: 1, max: 600, hint: 'veneno/regeneração' },
    { key: 'effect.label', label: 'Nome do efeito', placeholder: 'Envenenado, Força de touro…' },
    { key: 'effect.icon', label: 'Ícone', placeholder: '☠️' },
    { key: 'effect.color', label: 'Cor das partículas', type: 'color', default: '#7cf2a0' },
    { key: 'effect.condition', label: 'Condição do sistema', placeholder: 'envenenado, fraco, abencoado…', hint: 'id da condição da ficha (opcional)' },
  ];

  // ---------------------------------------------------------------- comida, frutas, ingredientes, bebidas, poções
  inv.registerKind('food', { use: consumeUse(isDrinkLike), useLabel: () => '🍽️ Comer', actions: cookAction, fields: [...healFields, ...effectFields] });
  inv.registerKind('fruit', {
    use: consumeUse(isDrinkLike), useLabel: () => '🍎 Comer', fields: [...healFields],
    actions: ctx => [...cookAction(ctx)],
  });
  inv.registerKind('ingredient', {
    use: consumeUse(isDrinkLike),
    useLabel: it => { const t = tagsOf(it); return it.data?.edible === false || t.includes('nao_comestivel') || t.includes('nojento') ? null : (it.data?.edible ? '🍽️ Comer' : '😬 Comer cru'); },
    actions: cookAction,
    details: ctx => { const t = tagsOf(ctx.item); return t.length ? stat('Categorias', t.join(', ')) : null; },
    fields: [...healFields, { key: 'edible', label: 'Comestível cru', type: 'checkbox' }],
  });
  inv.registerKind('drink', {
    use: consumeUse(isDrinkLike), useLabel: () => '🥤 Beber',
    details: ctx => { const a = ctx.item.data?.alcohol; return a ? stat('Teor alcoólico', `${Math.round(a * 100)}% · ${ctx.item.data?.volume || '?'} ml`) : null; },
    fields: [
      { key: 'alcohol', label: 'Teor alcoólico', type: 'range', min: 0, max: 0.95, step: 0.01, default: 0, fmt: v => Math.round(v * 100) + '%', hint: 'cerveja 5% · vinho 12% · destilado 40%' },
      { key: 'volume', label: 'Volume (ml)', type: 'number', min: 5, max: 3000, hint: 'dose 50 · taça 150 · lata 350' },
      ...healFields.slice(0, 1), ...effectFields,
    ],
  });
  inv.registerKind('potion', {
    use: consumeUse(isDrinkLike), useLabel: () => '🧪 Beber',
    details: ctx => {
      const e = ctx.item.data?.effect;
      if (!e) return null;
      const t = (EFFECT_TYPES.find(x => x[0] === e.type) || [0, e.type])[1];
      return stat('Efeito', `${t}${e.amount ? ' ' + e.amount : ''}${e.duration ? ` · ${e.duration} s` : ''}`);
    },
    fields: effectFields,
  });

  // ---------------------------------------------------------------- lanterna e óculos
  function deviceDetails(slot) {
    return ctx => {
      const it = ctx.item;
      const tok = ctx.token;
      const g = tok?.gear?.[slot];
      const eq = g?.itemId === it.id && st.entity(ctx.ref)?.id === tok?.id;
      const box = h('div');
      const b = eq ? chargeNow(g, now()) : (it.data?.battery ?? 0);
      box.append(meter('🔋 Bateria', b));
      if (slot === 'flashlight') {
        const d = eq ? g.durability : (it.data?.durability ?? 10);
        box.append(stat('Durabilidade', `${d}/10 — ${durabilityHint(d)}`));
      }
      if (eq) {
        box.append(stat('Estado', g.on ? '💡 Ligada' : 'Desligada'));
        if (slot === 'flashlight' && ctx.own) {
          box.append(h('div.inv-stat', h('span', 'Posição'), h('select', { onchange: ev => gearSet(tok.id, slot, { mount: ev.target.value }) }, MOUNTS.map(([v, l]) => h('option', { value: v, selected: v === g.mount }, l)))));
          box.append(h('div.inv-stat', h('span', 'Cor da luz'), h('span', { style: { display: 'flex', gap: '4px', flexWrap: 'wrap' } },
            COLORS.map(c => h('button.mini', { title: c, style: { background: c, width: '22px', height: '22px', padding: '0', border: c === g.color ? '2px solid var(--accent)' : '' }, onclick: () => gearSet(tok.id, slot, { color: c }) })),
            h('input', { type: 'color', value: g.color || '#fff2d6', style: { width: '30px', height: '24px', padding: 0 }, onchange: ev => gearSet(tok.id, slot, { color: ev.target.value }) }))));
        }
        if (st.isGM) {
          const row = (label, input) => h('div.inv-stat', h('span', label), input);
          if (slot === 'flashlight') {
            const out = h('span.hint', `${g.range} m`);
            box.append(row('Alcance (mestre)', h('span', { style: { display: 'flex', gap: '6px', flex: 1 } }, h('input', { type: 'range', min: 2, max: 60, step: 1, value: g.range, style: { flex: 1 }, oninput: ev => { out.textContent = ev.target.value + ' m'; }, onchange: ev => gearSet(tok.id, slot, { range: Number(ev.target.value) }) }), out)));
            const out2 = h('span.hint', `${g.durability} — ${durabilityHint(g.durability)}`);
            box.append(row('Durabilidade (mestre)', h('span', { style: { display: 'flex', gap: '6px', flex: 1 } }, h('input', { type: 'range', min: 1, max: 10, step: 1, value: g.durability, style: { flex: 1 }, oninput: ev => { out2.textContent = `${ev.target.value} — ${durabilityHint(ev.target.value)}`; }, onchange: ev => gearSet(tok.id, slot, { durability: Number(ev.target.value) }) }), out2)));
          }
          box.append(row('Duração da bateria', h('span', h('input', { type: 'number', min: 0.5, max: 1440, step: 0.5, value: g.life, style: { width: '70px' }, onchange: ev => gearSet(tok.id, slot, { life: Number(ev.target.value) }) }), ' min')));
          box.append(row('Carga (mestre)', h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: chargeNow(g, now()), style: { flex: 1 }, onchange: ev => gearSet(tok.id, slot, { battery: Number(ev.target.value) }) })));
        }
      }
      return box;
    };
  }
  function batteryActions(slot) {
    return ctx => {
      const out = [];
      const tok = ctx.token;
      if (!tok || !ctx.access) return out;
      const data = inv.get(ctx.ref);
      const bat = data?.items.find(x => x.kind === 'battery' && (x.data?.charge ?? 1) > 0.02);
      const eq = tok.gear?.[slot]?.itemId === ctx.item.id;
      if (eq) out.push({ label: '🎒 Guardar', title: 'Desequipar', run: () => inv.use(ctx.ref, ctx.item.id, { by: tok.id, args: { action: 'unequip' } }) });
      if (slot === 'flashlight' && !eq) out.push({ label: '🔦 Equipar na cabeça', run: () => inv.use(ctx.ref, ctx.item.id, { by: tok.id, args: { action: 'equip', mount: 'head' } }) });
      if (bat) out.push({ label: `🔋 Trocar pilha (${pct(bat.data?.charge ?? 1)}%)`, run: () => inv.use(ctx.ref, bat.id, { by: tok.id, args: eq ? { slot } : { itemId: ctx.item.id } }) });
      return out;
    };
  }
  inv.registerKind('flashlight', {
    use: async ctx => { const r = await ctx.server(); return r; },
    useLabel: (it, ctx) => { const g = ctx.token?.gear?.flashlight; return g?.itemId === it.id ? (g.on ? '🔦 Desligar' : '🔦 Ligar') : '🔦 Equipar'; },
    details: deviceDetails('flashlight'), actions: batteryActions('flashlight'),
    fields: [
      { key: 'durability', label: 'Durabilidade', type: 'range', min: 1, max: 10, step: 1, default: 10, fmt: v => `${v} — ${durabilityHint(v)}` },
      { key: 'battery', label: 'Bateria', type: 'range', min: 0, max: 1, step: 0.05, default: 1, fmt: v => pct(v) + '%' },
      { key: 'color', label: 'Cor da luz', type: 'color', default: '#fff2d6' },
      { key: 'range', label: 'Alcance (m)', type: 'number', min: 2, max: 60 },
      { key: 'angle', label: 'Abertura (rad)', type: 'number', min: 0.15, max: 1.2, step: 0.05 },
      { key: 'life', label: 'Duração da bateria (min)', type: 'number', min: 0.5, max: 1440, step: 0.5 },
      { key: 'mount', label: 'Posição padrão', type: 'select', options: MOUNTS },
    ],
  });
  inv.registerKind('nvg', {
    use: async ctx => ctx.server(),
    useLabel: (it, ctx) => { const g = ctx.token?.gear?.nvg; return g?.itemId === it.id ? (g.on ? '🥽 Desligar' : '🥽 Ligar') : '🥽 Colocar'; },
    details: deviceDetails('nvg'), actions: batteryActions('nvg'),
    fields: [
      { key: 'battery', label: 'Bateria', type: 'range', min: 0, max: 1, step: 0.05, default: 1, fmt: v => pct(v) + '%' },
      { key: 'life', label: 'Duração da bateria (min)', type: 'number', min: 0.5, max: 1440, step: 0.5 },
    ],
  });
  inv.registerKind('battery', {
    use: async ctx => {
      const tok = ctx.token;
      const slot = tok?.gear?.flashlight ? 'flashlight' : tok?.gear?.nvg ? 'nvg' : null;
      if (slot) return ctx.server({ slot });
      const dev = inv.get(ctx.ref)?.items.find(x => x.kind === 'flashlight' || x.kind === 'nvg');
      if (!dev) throw new Error('Nenhuma lanterna ou óculos para colocar a pilha');
      return ctx.server({ itemId: dev.id });
    },
    useLabel: (it, ctx) => (ctx.token?.gear?.flashlight ? '🔋 Pôr na lanterna' : ctx.token?.gear?.nvg ? '🔋 Pôr nos óculos' : '🔋 Usar'),
    details: ctx => meter('Carga', ctx.item.data?.charge ?? 1),
    fields: [{ key: 'charge', label: 'Carga', type: 'range', min: 0, max: 1, step: 0.05, default: 1, fmt: v => pct(v) + '%' }],
  });

  // ---------------------------------------------------------------- chaves, munição, sementes
  inv.registerKind('key', {
    details: ctx => {
      const d = ctx.item.data || {};
      const id = d.vehicleId || d.doorId || d.containerId;
      const e = id && st.entity(id);
      if (d.master) return stat('Abre', '🗝️ tudo (chave-mestra)');
      return id ? stat('Abre', e ? `${e.name || e.kind}` : '(fora desta cena)') : null;
    },
    fields: [
      { key: 'vehicleId', label: 'Veículo (id)', placeholder: 'id do carro (pacote C)' },
      { key: 'doorId', label: 'Porta (id)', placeholder: 'id da porta' },
      { key: 'containerId', label: 'Contêiner (id)', placeholder: 'baú/armário trancado' },
      { key: 'master', label: 'Chave-mestra', type: 'checkbox' },
    ],
  });
  inv.registerKind('ammo', {
    details: ctx => stat('Calibre', `${ctx.item.data?.caliber || '?'} · ${ctx.item.data?.rounds ?? '?'} balas por caixa`),
    fields: [{ key: 'caliber', label: 'Calibre', placeholder: '9mm, .45, 12ga, flecha…' }, { key: 'rounds', label: 'Balas por caixa', type: 'number', min: 1, max: 1000 }],
  });
  inv.registerKind('magazine', {
    details: ctx => { const d = ctx.item.data || {}; return meter(`Pente ${d.caliber || ''}`, (d.rounds ?? 0) / (d.capacity || 1), null, `${d.rounds ?? 0}/${d.capacity ?? '?'}`); },
    actions: ctx => (ctx.access && ctx.token ? [{ label: '🔄 Carregar com munição', run: () => inv.use(ctx.ref, ctx.item.id, { by: ctx.token.id, args: { action: 'fill' } }).then(r => r?.loaded && app.toast(`🗃️ +${r.loaded} balas no pente.`, 'ok')) }] : []),
    fields: [{ key: 'caliber', label: 'Calibre' }, { key: 'rounds', label: 'Balas', type: 'number', min: 0, max: 500 }, { key: 'capacity', label: 'Capacidade', type: 'number', min: 1, max: 500 }],
  });
  inv.registerKind('seed', {
    useLabel: () => (app.nature?.plant ? '🌱 Plantar' : null),
    use: async ctx => {
      if (!app.nature?.plant) throw new Error('Plantar depende do pacote de natureza.');
      const tok = ctx.token;
      if (!tok) throw new Error('Escolha um personagem');
      const f = tok.facing || 0;
      const position = [tok.position[0] + Math.cos(f) * 0.8, tok.position[1], tok.position[2] + Math.sin(f) * 0.8];
      await app.nature.plant({ position, plant: ctx.item.data?.plant, by: tok.id, item: ctx.item });
      await inv.remove(ctx.ref, ctx.item.id, 1);
      st.updateEntity(tok.id, { anim: { name: 'crouch', t: Date.now() } }).catch(() => { });
      return { ok: true };
    },
    details: ctx => (ctx.item.data?.plant ? stat('Planta', ctx.item.data.plant) : null),
    fields: [{ key: 'plant', label: 'Planta (id)', placeholder: 'apple, orange, flowers…' }],
  });
  inv.registerKind('weapon', {
    useLabel: () => (app.arms?.equip ? '🗡️ Empunhar' : null),
    use: async ctx => { if (!app.arms?.equip) throw new Error('Armas: use o arsenal.'); return app.arms.equip(ctx.token?.id, ctx.item.data?.weaponId); },
    fields: [{ key: 'weaponId', label: 'Arma (id do arsenal)' }],
  });
  inv.registerKind('grenade', { fields: [{ key: 'type', label: 'Tipo', type: 'select', options: [['frag', 'Fragmentação'], ['fire', 'Incendiária'], ['smoke', 'Fumaça'], ['flash', 'Atordoante']] }] });
  inv.registerKind('jerrycan', { details: ctx => meter('⛽ Combustível', (ctx.item.data?.fuel ?? 0) / (ctx.item.data?.capacity || 20), '#f5a524', `${Math.round(ctx.item.data?.fuel ?? 0)}/${ctx.item.data?.capacity ?? 20} L`) });
}
