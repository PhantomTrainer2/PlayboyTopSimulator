// Abas de D&D do criador de personagens (V5, pedidos 63–65):
//   🧝 Raça        todas as raças/sub-raças com traços; muda o boneco (pele, orelhas, chifres, cauda, focinho, padrão,
//                  altura) e, ao aplicar, a ficha D&D (atributos pela regra da mesa, deslocamento, visão no escuro,
//                  idiomas, traços, armas naturais)
//   🛡️ Equipamento armaduras, escudo, elmos, armas simples/marciais, munição, pacotes e equipamento de aventura do
//                  Livro do Jogador (CA/dano/propriedades/peso/preço) — aparece no boneco e vai para a ficha
//   👹 Monstros    (mestre) bestiário com billboards, inimigos aleatórios por ND/ambiente e exércitos em lote
import { h, clear } from '../ui/dom.js';
import { RACES, resolveRace, speedText, asiText, ATTRS, raceById } from './races.js';
import { EQUIPMENT, CATS, equipById, equipByCat, weaponLine, armorLine, computeAC, attackAttr } from './equipment.js';
import { MONSTERS, monsterById, ENVIRONMENTS, ndText, xpOf } from './monsters.js';
import { applyBuild, raceBonus, defaultChoices, equipCost, equipWeight, monsterData } from './build.js';
import { applyRaceLook } from './look.js';
import { FEATURES, PALETTES, WEAPON_INFO, normalize } from '../characters/catalog.js';
import { formatValue, currencyFor } from '../items/values.js';

const CSS = `
.dnd-race-grid { display: flex; flex-wrap: wrap; gap: 4px; max-height: 190px; overflow-y: auto; padding: 2px; border: 1px solid var(--border); border-radius: 8px; }
.dnd-box { border: 1px solid var(--border); border-radius: 10px; padding: 8px; margin: 8px 0; background: rgba(255,255,255,.03); }
.dnd-box b { font-weight: 600; }
.dnd-traits { margin: 4px 0 0 0; padding-left: 16px; font-size: 12px; }
.dnd-traits li { margin: 2px 0; }
.dnd-kv { display: grid; grid-template-columns: auto 1fr; gap: 2px 10px; font-size: 12px; }
.dnd-kv span:nth-child(odd) { opacity: .65; }
.dnd-sum-wrap { position: sticky; top: -8px; z-index: 2; padding-top: 2px; }
.dnd-sum { background: var(--panel, #22202a); border: 1px solid var(--accent); border-radius: 10px; padding: 6px 8px; margin-bottom: 8px; font-size: 12px; box-shadow: 0 4px 10px rgba(0,0,0,.35); }
.dnd-sum .ac { font-size: 20px; font-weight: 700; margin-right: 8px; }
.dnd-item { display: inline-flex; flex-direction: column; align-items: flex-start; padding: 4px 8px; text-align: left; line-height: 1.15; }
.dnd-item small { opacity: .7; font-size: 10.5px; }
.dnd-mon-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(108px, 1fr)); gap: 6px; height: 270px; min-height: 270px; flex: none; overflow-y: auto; padding: 2px; }
.dnd-mon { border: 1px solid var(--border); border-radius: 8px; padding: 4px; cursor: grab; text-align: center; font-size: 11px; background: rgba(0,0,0,.18); }
.dnd-mon.active { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent); }
.dnd-mon canvas { height: 64px; max-width: 100%; display: block; margin: 0 auto 2px; }
.dnd-mon-prev { display: flex; gap: 10px; align-items: flex-start; }
.dnd-mon-prev canvas { height: 180px; background: radial-gradient(ellipse at 50% 70%, #4a4458 0%, #1e1b26 75%); border-radius: 10px; flex: none; }
.dnd-row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; margin: 4px 0; }
.dnd-row input[type=number] { width: 64px; }
.dnd-row input[type=text] { flex: 1; min-width: 140px; width: auto; }
.dnd-row select { width: auto; flex: none; max-width: 230px; }
.dnd-box, .dnd-race-grid { flex: none; }
`;
const clone = o => JSON.parse(JSON.stringify(o ?? null));
const mod = v => Math.floor(((Number(v) || 10) - 10) / 2);
const sgn = v => (v >= 0 ? '+' : '') + v;
const LAB = Object.fromEntries(ATTRS);

/**
 * ctx: { app, S, R(), setRecipe(r), changed(), rerender(), field, chips, colors, actorId, token, opts }
 * Devolve { tabs: { race, equip, monsters }, buildFor(), tokenFields(), applySheet(actorId) }.
 */
export function createDnd(ctx) {
  const { app, S, R, setRecipe, changed, rerender, field, chips, colors } = ctx;
  const st = app.store;
  if (!document.getElementById('dnd-cc-style')) document.head.appendChild(h('style#dnd-cc-style', CSS));
  const actor = () => (ctx.actorId ? st.actor(ctx.actorId) : null);
  const sysId = () => actor()?.systemId || st.state?.settings?.defaultSystem;
  const isDnd = () => sysId() === 'dnd5e';
  const rule = () => st.state?.settings?.dnd?.asi || 'classico';
  const prev = actor()?.data?._dnd || null;
  const D = {
    race: R().race?.id ? { id: R().race.id, sub: R().race.sub, chosen: null } : prev?.race ? { ...prev.race, chosen: null } : null,
    equip: prev?.equip ? { armor: null, shield: false, helmet: null, weapons: [], items: [], pay: false, shape: 'heater', main: null, ...clone(prev.equip), pay: false } : { armor: null, shield: false, helmet: null, weapons: [], items: [], pay: false, shape: 'heater', main: null },
    touchedRace: false, touchedEquip: false, applySheet: true, eqBase: null, lastSlots: { clothes: [], acc: [] }, filter: '',
  };
  const res = () => (D.race?.id ? resolveRace(D.race.id, D.race.sub, rule()) : null);
  /** Atributos de base (ficha atual sem o bônus de raça já aplicado). */
  const baseAttrs = () => {
    const a = clone(actor()?.data?.atributos) || { for: 10, des: 10, con: 10, int: 10, sab: 10, car: 10 };
    for (const [k, v] of Object.entries(prev?.bonus || {})) a[k] = (Number(a[k]) || 10) - v;
    return a;
  };
  const chosen = () => { const r = res(); if (!r) return {}; return D.race.chosen || defaultChoices(r, baseAttrs()); };
  const finalAttrs = () => { const a = baseAttrs(); const r = res(); if (r) for (const [k, v] of Object.entries(raceBonus(r, chosen()))) a[k] = (Number(a[k]) || 10) + v; return a; };

  // ================================================================ 🧝 Raça
  function pickRace(id, sub, keep = false) {
    const race = raceById(id);
    if (!race) return;
    const subId = sub || race.subs?.[0]?.id || null;
    D.race = { id, sub: subId, chosen: null };
    D.touchedRace = true;
    const r = resolveRace(id, subId, rule());
    setRecipe(normalize(applyRaceLook(R(), r, { keep })));
    changed();
    rerender(); // as outras abas (altura, pele, cabelo) mostram os valores novos
  }
  function renderRace(p) {
    clear(p);
    const r = res();
    if (!isDnd()) p.append(h('div.cc2-note', 'A mesa não usa D&D 5e: a raça muda só a aparência (o sistema padrão é outro).'));
    const search = h('input', { type: 'text', placeholder: '🔎 Procurar raça…', value: D.filter, style: { width: '100%', marginBottom: '6px' }, oninput: e => { D.filter = e.target.value; paintGrid(); } });
    const grid = h('div.dnd-race-grid');
    const paintGrid = () => {
      clear(grid);
      const q = D.filter.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
      for (const race of RACES) {
        const hay = (race.name + ' ' + (race.subs || []).map(s => s.name).join(' ') + ' ' + race.src).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
        if (q && !hay.includes(q)) continue;
        grid.append(h('button.chip' + (D.race?.id === race.id ? '.active' : ''), { title: race.src, onclick: () => pickRace(race.id) }, race.name));
      }
    };
    paintGrid();
    p.append(field(`Raça (${RACES.length} raças, ${RACES.reduce((n, x) => n + Math.max(1, x.subs?.length || 0), 0)} opções com sub-raças)`, search, grid));
    if (!r) { p.append(h('div.cc2-label', 'Escolha uma raça para ver os traços. O boneco muda junto (orelhas, chifres, cauda, pele, altura…).')); return; }
    const race = raceById(r.id);
    if (race.subs?.length) p.append(chips('Sub-raça / ancestralidade', race.subs.map(s => [s.id, s.name]), () => D.race.sub, v => { D.race.sub = v; D.race.chosen = null; const rr = resolveRace(r.id, v, rule()); setRecipe(normalize(applyRaceLook(R(), rr, { keep: true }))); D.touchedRace = true; }, { after: () => rerender() }));
    // traços
    const box = h('div.dnd-box');
    box.append(h('div', h('b', r.fullName), h('span', { style: { opacity: 0.6, fontSize: '11px' } }, ` — ${r.src}`)));
    box.append(h('div.dnd-kv',
      h('span', 'Tamanho'), h('span', r.size),
      h('span', 'Deslocamento'), h('span', speedText(r.speed)),
      h('span', 'Visão'), h('span', r.dark ? `no escuro ${r.dark} m` : 'normal'),
      h('span', 'Atributos'), h('span', `${asiText(r.asi, r.choose)}  (regra: ${{ classico: 'clássica', flexivel: 'flexível', nenhum: '2024 — sem bônus' }[rule()]})`),
      h('span', 'Idiomas'), h('span', r.langs.join(', ')),
      ...(r.ac ? [h('span', 'CA natural'), h('span', r.ac.base ? `${r.ac.base}${r.ac.dex ? ' + Des' : ''}${r.ac.con ? ' + Con' : ''}` : `+${r.ac.bonus}`)] : []),
      ...(r.attacks?.length ? [h('span', 'Armas naturais'), h('span', r.attacks.map(a => `${a[0]} ${a[1]}`).join(', '))] : [])));
    box.append(h('ul.dnd-traits', r.traits.map(([n, t]) => h('li', h('b', n + ': '), t))));
    p.append(box);
    // bônus "à escolha"
    if (r.choose.length) {
      const cur = chosen();
      const row = h('div.dnd-row', h('span', { style: { fontSize: '12px', opacity: 0.75 } }, 'Bônus à escolha:'));
      const vals = [...r.choose].sort((a, b) => b - a);
      vals.forEach((v, i) => {
        const keyNow = Object.entries(cur).filter(([, x]) => x === v).map(([k]) => k)[vals.slice(0, i).filter(x => x === v).length] || '';
        row.append(h('label', `+${v} `, h('select', { onchange: e => {
          const nxt = { ...cur };
          for (const [k, x] of Object.entries(nxt)) if (k === keyNow && x === v) delete nxt[k];
          if (e.target.value) nxt[e.target.value] = v;
          D.race.chosen = nxt; D.touchedRace = true; renderRace(p);
        } }, h('option', { value: '' }, '—'), ATTRS.map(([k, l]) => h('option', { value: k, selected: k === keyNow }, l)))));
      });
      p.append(row);
    }
    const fa = finalAttrs();
    p.append(h('div.cc2-label', `Atributos com a raça: ${ATTRS.map(([k]) => `${k.toUpperCase()} ${fa[k]} (${sgn(mod(fa[k]))})`).join(' · ')}`));
    p.append(h('div.cc2-row',
      h('button', { onclick: () => { const rr = res(); setRecipe(normalize(applyRaceLook(R(), rr, { keep: false }))); changed(); rerender(); } }, '🎲 Variar aparência da raça'),
      h('label.check-row', h('input', { type: 'checkbox', checked: D.applySheet, onchange: e => { D.applySheet = e.target.checked; } }), isDnd() ? ' Aplicar raça e equipamento na ficha D&D ao salvar' : ' (ficha não é D&D)')));
    // traços visuais editáveis
    p.append(h('div.cc2-h', 'Traços visuais (ajuste livre)'));
    const F = () => R().feat;
    const fset = (k, v) => { R().feat[k] = v; };
    p.append(
      chips('Chifres', FEATURES.horns, () => F().horns, v => fset('horns', v)),
      colors('Cor dos chifres', ['#2a1e1a', '#3a2a22', '#5a4a3a', '#e2d6bc', '#d8d0b8', '#1a1414', '#8a8f97'], () => F().hornColor, v => fset('hornColor', v), { none: true }),
      chips('Orelhas', [['normal', 'Normais'], ['small', 'Pequenas'], ['big', 'Grandes'], ['pointed', 'Pontudas'], ['long', 'Longas'], ['goblin', 'Goblin'], ['fin', 'Barbatanas'], ['cow', 'Caídas'], ['elephant', 'Elefante'], ['none', 'Nenhuma']], () => R().face.ears, v => { R().face.ears = v; }),
      chips('Orelhas no alto da cabeça', FEATURES.topEars, () => F().topEars, v => fset('topEars', v)),
      chips('Focinho / bico', FEATURES.snout, () => F().snout, v => fset('snout', v)),
      chips('Presas', FEATURES.tusks, () => F().tusks, v => fset('tusks', v)),
      chips('Cauda', FEATURES.tail, () => F().tail, v => fset('tail', v)),
      colors('Cor da cauda (vazio = pele)', PALETTES.hair.slice(0, 16), () => F().tailColor, v => fset('tailColor', v), { none: true }),
      chips('Pele', FEATURES.pattern, () => F().pattern, v => fset('pattern', v)),
      colors('Cor do padrão (vazio = automática)', ['#2a1a10', '#3a5a2a', '#5a3a22', '#1f4a6a', '#3a3d44', '#5a5650', '#14161c'], () => F().patternColor, v => fset('patternColor', v), { none: true }),
      chips('Pernas', FEATURES.legs, () => F().legs, v => { fset('legs', v); if (v !== 'human') { R().clothes.bottom = { id: 'none' }; R().clothes.shoes = { id: 'barefoot' }; } }),
      colors('Casco nas costas (tortle)', ['#5a4a2a', '#3a5a2a', '#6a5a3a'], () => F().shell, v => fset('shell', v), { none: true }),
      colors('Brilho nos olhos', ['#fff2b0', '#7fd0ff', '#ff9a40', '#39ff14', '#c8b0ff', '#ff3b30'], () => F().glow, v => fset('glow', v), { none: true }),
    );
  }

  // ================================================================ 🛡️ Equipamento
  function applyEquipLook() {
    const r = clone(R());
    if (!D.eqBase) D.eqBase = { clothes: clone(r.clothes), acc: clone(r.acc), weapons: clone(r.weapons) };
    const pc = {}, pa = {};
    const a = equipById(D.equip.armor);
    if (a?.look) for (const [slot, v] of Object.entries(a.look)) pc[slot] = { id: v[0], color: v[1] };
    const hm = equipById(D.equip.helmet);
    if (hm?.look?.hat) pa.hat = { id: hm.look.hat[0], color: hm.look.hat[1] };
    const focusW = [];
    for (const [id] of D.equip.items) {
      const x = equipById(id);
      for (const [k, v] of Object.entries(x?.look || {})) { if (k === 'weapon') focusW.push(v); else if (!pa[k]) pa[k] = { id: v[0], color: v[1] }; }
      if (x?.contents && x.look?.back && !pa.back) pa.back = { id: x.look.back[0], color: x.look.back[1] };
    }
    for (const s of D.lastSlots.clothes) if (!(s in pc)) r.clothes[s] = clone(D.eqBase.clothes[s]) || { id: s === 'shoes' ? 'barefoot' : 'none' };
    for (const s of D.lastSlots.acc) if (!(s in pa)) r.acc[s] = clone(D.eqBase.acc[s]) || { id: 'none' };
    Object.assign(r.clothes, pc); Object.assign(r.acc, pa);
    D.lastSlots = { clothes: Object.keys(pc), acc: Object.keys(pa) };
    // armas no boneco: principal na mão, escudo (ou 2ª arma leve) na outra mão, o resto preso ao corpo
    const ws = D.equip.weapons.map(equipById).filter(w => w?.paint);
    if (!ws.length && !D.equip.shield && !focusW.length) r.weapons = clone(D.eqBase.weapons) || [];
    else {
      const main = ws.find(w => w.id === D.equip.main) || ws[0];
      const out = [];
      if (main) out.push({ type: main.paint, mount: 'hand', color: '#c9ced6' });
      else if (focusW.length) out.push({ type: focusW[0], mount: 'hand', color: '#c9ced6' });
      const twoHanded = main && (main.props || []).includes('duas-maos');
      if (D.equip.shield && !twoHanded) out.push({ type: 'shield_' + (D.equip.shape || 'heater'), mount: 'offhand', color: '#a7adb6' });
      const rest = ws.filter(w => w !== main);
      const off = !D.equip.shield && !twoHanded ? rest.find(w => (w.props || []).includes('leve') && w.range === 'corpo') : null;
      if (off) out.push({ type: off.paint, mount: 'offhand', color: '#c9ced6' });
      for (const w of rest) if (w !== off && out.length < 3) out.push({ type: w.paint, mount: WEAPON_INFO[w.paint]?.mount || 'hip', color: '#c9ced6' });
      if (D.equip.shield && twoHanded && out.length < 3) out.push({ type: 'shield_' + (D.equip.shape || 'heater'), mount: 'back', color: '#a7adb6' });
      r.weapons = out.slice(0, 3);
    }
    setRecipe(normalize(r));
    D.touchedEquip = true;
    changed();
  }
  function summary() {
    const fa = finalAttrs();
    const lvl = Math.max(1, Number(actor()?.data?.nivel) || 1);
    const prof = Math.ceil(lvl / 4) + 1;
    const ac = computeAC(fa, { armorId: D.equip.armor, shield: D.equip.shield, natural: res()?.ac || null });
    const cur = currencyFor(st.state?.settings || {}, sysId());
    const cost = equipCost(D.equip), kg = equipWeight(D.equip);
    const atk = D.equip.weapons.map(equipById).filter(Boolean).map(w => { const k = attackAttr(w, fa); const b = mod(fa[k]) + prof; return `${w.icon} ${w.name}: ${sgn(b)} para acertar, ${w.dmg}${/d/.test(w.dmg) ? ` ${sgn(mod(fa[k]))}` : ''} ${w.dtype}`; });
    return h('div.dnd-sum',
      h('div', h('span.ac', `CA ${ac.ac}`), h('span', ac.parts.join(' + '))),
      atk.length ? h('div', atk.join(' · ')) : h('div', { style: { opacity: 0.7 } }, 'Sem armas escolhidas.'),
      h('div', `Custo: ${formatValue(cost * 100, cur)} · Peso: ${String(kg).replace('.', ',')} kg${ac.warn.length ? ' · ⚠️ ' + ac.warn.join(' ') : ''}`),
      h('label.check-row', h('input', { type: 'checkbox', checked: !!D.equip.pay, onchange: e => { D.equip.pay = e.target.checked; } }), ' Pagar com as moedas da ficha ao salvar'));
  }
  function renderEquip(p) {
    clear(p);
    const sumBox = h('div.dnd-sum-wrap');
    const refresh = () => { clear(sumBox); sumBox.append(summary()); };
    const redo = () => { applyEquipLook(); refresh(); };
    p.append(sumBox);
    if (!isDnd()) p.append(h('div.cc2-note', 'A mesa não usa D&D 5e: o equipamento aparece no boneco, mas a ficha não é alterada.'));
    const itemBtn = (x, active, onclick, sub) => h('button.chip.dnd-item' + (active ? '.active' : ''), { title: x.desc || '', onclick }, h('span', `${x.icon || ''} ${x.name}`), h('small', sub));
    const price = x => formatValue((x.po || 0) * 100, currencyFor(st.state?.settings || {}, sysId()), { short: true });
    // armadura
    const armorRow = h('div.cc2-row');
    const paintArmor = () => { clear(armorRow); armorRow.append(h('button.chip' + (!D.equip.armor ? '.active' : ''), { onclick: () => { D.equip.armor = null; paintArmor(); redo(); } }, 'Nenhuma')); for (const a of equipByCat('armadura')) armorRow.append(itemBtn(a, D.equip.armor === a.id, () => { D.equip.armor = a.id; paintArmor(); redo(); }, `${armorLine(a)} · ${price(a)} · ${String(a.kg).replace('.', ',')} kg`)); };
    paintArmor();
    p.append(field('🛡️ Armadura', armorRow));
    // escudo
    const shRow = h('div.cc2-row');
    const paintShield = () => { clear(shRow); shRow.append(itemBtn(equipById('escudo'), D.equip.shield, () => { D.equip.shield = !D.equip.shield; paintShield(); redo(); }, `+2 CA · ${price(equipById('escudo'))} · 3 kg`)); for (const [v, l] of [['heater', 'Heráldico'], ['round', 'Redondo'], ['tower', 'Torre']]) shRow.append(h('button.chip' + (D.equip.shape === v ? '.active' : ''), { onclick: () => { D.equip.shape = v; paintShield(); if (D.equip.shield) redo(); } }, l)); };
    paintShield();
    p.append(field('Escudo (formato só visual)', shRow));
    // elmo
    const hmRow = h('div.cc2-row');
    const paintHelm = () => { clear(hmRow); hmRow.append(h('button.chip' + (!D.equip.helmet ? '.active' : ''), { onclick: () => { D.equip.helmet = null; paintHelm(); redo(); } }, 'Nenhum')); for (const x of equipByCat('elmo')) hmRow.append(itemBtn(x, D.equip.helmet === x.id, () => { D.equip.helmet = x.id; paintHelm(); redo(); }, `visual · ${price(x)}`)); };
    paintHelm();
    p.append(field('⛑️ Elmo / capacete', hmRow));
    // armas
    const wBox = h('div');
    const paintWeapons = () => {
      clear(wBox);
      for (const cat of ['simples-corpo', 'simples-dist', 'marcial-corpo', 'marcial-dist']) {
        const row = h('div.cc2-row');
        for (const w of equipByCat(cat)) row.append(itemBtn(w, D.equip.weapons.includes(w.id), () => {
          const i = D.equip.weapons.indexOf(w.id);
          if (i >= 0) D.equip.weapons.splice(i, 1); else if (D.equip.weapons.length < 6) D.equip.weapons.push(w.id); else app.toast('No máximo 6 armas.', 'error');
          if (D.equip.main && !D.equip.weapons.includes(D.equip.main)) D.equip.main = null;
          paintWeapons(); redo();
        }, `${weaponLine(w)} · ${price(w)} · ${String(w.kg).replace('.', ',')} kg`));
        wBox.append(field(CATS.find(c => c[0] === cat)[1], row));
      }
      if (D.equip.weapons.length > 1) wBox.append(chips('Na mão (as outras ficam na bainha/costas)', D.equip.weapons.map(id => [id, equipById(id).name]), () => D.equip.main || D.equip.weapons[0], v => { D.equip.main = v; }, { after: redo }));
    };
    paintWeapons();
    p.append(wBox);
    // munição, pacotes, aventura, ferramentas, focos
    for (const cat of ['municao', 'pacote', 'aventura', 'ferramenta', 'foco']) {
      const row = h('div.cc2-row');
      const paint = () => {
        clear(row);
        for (const x of equipByCat(cat)) {
          const it = D.equip.items.find(i => i[0] === x.id);
          row.append(itemBtn(x, !!it, () => {
            if (it) D.equip.items = D.equip.items.filter(i => i[0] !== x.id); else D.equip.items.push([x.id, 1]);
            paint(); redo();
          }, `${price(x)}${x.kg ? ` · ${String(x.kg).replace('.', ',')} kg` : ''}${x.contents ? ` · ${x.contents.length} itens` : ''}`));
        }
      };
      paint();
      p.append(field(CATS.find(c => c[0] === cat)[1], row));
    }
    refresh();
  }

  // ================================================================ 👹 Monstros (mestre)
  const M = { sel: null, env: 'qualquer', q: '', ndMax: 30, count: 10, form: 'grade', disp: 'hostile', roll: false, rnd: { nd: 3, env: 'qualquer', mode: 'grupo', list: null } };
  function renderMonsters(p) {
    clear(p);
    if (!st.isGM) { p.append(h('div.cc2-note', 'Só o mestre cria monstros.')); return; }
    const B = app.bestiary;
    if (!B) { p.append(h('div.cc2-note', 'Bestiário indisponível.')); return; }
    const pos = () => ctx.opts?.position || app.cameras?.target?.toArray?.() || [0, 0, 0];
    const run = async (fn, okMsg) => { try { const ids = await fn(); app.toast(`👹 ${okMsg(ids)}`, 'ok'); } catch (err) { app.toast(err.message, 'error'); } };
    // filtros
    const grid = h('div.dnd-mon-grid');
    const detail = h('div');
    const paintGrid = () => {
      clear(grid);
      const q = M.q.trim().toLowerCase();
      for (const m of MONSTERS) {
        if (M.env !== 'qualquer' && !(m.env || []).includes(M.env)) continue;
        if (m.nd > M.ndMax) continue;
        if (q && !(m.name + ' ' + m.type).toLowerCase().includes(q)) continue;
        const card = h('div.dnd-mon' + (M.sel === m.id ? '.active' : ''), { draggable: true, title: 'Clique para ver; arraste para o mapa', onclick: () => { M.sel = m.id; paintGrid(); paintDetail(); } },
          B.thumb(m.id, 64), h('div', h('b', m.name)), h('div', { style: { opacity: 0.7 } }, `ND ${ndText(m.nd)} · ${m.size}`));
        card.addEventListener('dragstart', ev => { ev.dataTransfer.setData(B.MIME, JSON.stringify({ id: m.id, count: 1 })); ev.dataTransfer.setData('text/plain', m.name); ev.dataTransfer.effectAllowed = 'copy'; B.warm(m.id); });
        grid.append(card);
      }
    };
    const paintDetail = () => {
      clear(detail);
      const m = monsterById(M.sel);
      if (!m) { detail.append(h('div.cc2-label', 'Clique num monstro para ver a ficha; arraste o cartão para o mapa para criar um.')); return; }
      const d = monsterData(m);
      const big = B.thumb(m.id, 180);
      big.draggable = true;
      big.addEventListener('dragstart', ev => { ev.dataTransfer.setData(B.MIME, JSON.stringify({ id: m.id, count: 1 })); });
      detail.append(h('div.dnd-box',
        h('div.dnd-mon-prev', big, h('div', { style: { flex: 1, minWidth: 0 } },
          h('div', h('b', m.name), h('span', { style: { opacity: 0.65, fontSize: '11px' } }, ` — ${m.type}, ${m.size}, ${m.align}`)),
          h('div.dnd-kv',
            h('span', 'ND'), h('span', `${ndText(m.nd)} (${xpOf(m.nd)} XP)`),
            h('span', 'CA'), h('span', `${m.ac}${m.acNote ? ` (${m.acNote})` : ''}`),
            h('span', 'PV'), h('span', `${d.pv.max} (${m.hp})`),
            h('span', 'Deslocamento'), h('span', speedText({ andar: m.speed?.andar ?? 0, ...m.speed })),
            h('span', 'Atributos'), h('span', ATTRS.map(([k]) => `${k.toUpperCase()} ${m.at[k]} (${sgn(mod(m.at[k]))})`).join(' ')),
            h('span', 'Sentidos'), h('span', m.senses || '—'),
            ...(m.resist ? [h('span', 'Defesas'), h('span', m.resist)] : [])),
          h('ul.dnd-traits', [...(m.attacks || []).map(a => h('li', h('b', `${a[0]}: `), `+${a[1]} para acertar, ${a[2]} ${a[3]} — ${a[4] || ''}`)), ...[...(m.traits || []), ...(m.actions || [])].map(([n, t]) => h('li', h('b', n + ': '), t))]))),
        h('div.dnd-row',
          h('button.primary', { onclick: () => run(() => B.spawn(m.id, { position: pos(), count: 1, disposition: M.disp, rollHp: M.roll }), ids => `${m.name} criado (${ids.length}).`) }, '➕ Colocar 1'),
          h('button', { onclick: async () => { const p2 = await B.pickPoint(); if (p2) run(() => B.spawn(m.id, { position: p2, count: 1, disposition: M.disp, rollHp: M.roll }), () => `${m.name} criado.`); } }, '📍 Escolher lugar…')),
        h('div.cc2-h', '⚔️ Exército em lote'),
        h('div.dnd-row',
          h('label', 'Quantos ', h('input', { type: 'number', min: 1, max: 300, value: M.count, oninput: e => { M.count = Math.max(1, Math.min(300, +e.target.value || 1)); } })),
          h('label', 'Formação ', h('select', { onchange: e => { M.form = e.target.value; } }, [['grade', 'Grade'], ['linha', 'Linha'], ['coluna', 'Coluna'], ['cunha', 'Cunha'], ['circulo', 'Círculo'], ['espalhado', 'Espalhados']].map(([v, l]) => h('option', { value: v, selected: M.form === v }, l)))),
          h('label', 'Lado ', h('select', { onchange: e => { M.disp = e.target.value; } }, [['hostile', 'Inimigos'], ['neutral', 'Neutros'], ['friendly', 'Aliados']].map(([v, l]) => h('option', { value: v, selected: M.disp === v }, l)))),
          h('label.check-row', h('input', { type: 'checkbox', checked: M.roll, onchange: e => { M.roll = e.target.checked; } }), ' PV rolados (cada um diferente)')),
        h('div.dnd-row',
          h('button.primary', { onclick: () => run(() => B.spawn(m.id, { position: pos(), count: M.count, formation: M.form, disposition: M.disp, rollHp: M.roll }), ids => `Exército: ${ids.length} × ${m.name}, cada um com a própria ficha.`) }, `⚔️ Criar ${M.count} aqui`),
          h('button', { onclick: async () => { const p2 = await B.pickPoint(); if (p2) run(() => B.spawn(m.id, { position: p2, count: M.count, formation: M.form, disposition: M.disp, rollHp: M.roll }), ids => `Exército: ${ids.length} × ${m.name}.`); } }, '📍 Escolher lugar…'))));
    };
    p.append(h('div.dnd-row',
      h('input', { type: 'text', placeholder: '🔎 Procurar monstro…', value: M.q, oninput: e => { M.q = e.target.value; paintGrid(); } }),
      h('select', { title: 'Ambiente', onchange: e => { M.env = e.target.value; paintGrid(); } }, ENVIRONMENTS.map(([v, l]) => h('option', { value: v, selected: M.env === v }, l))),
      h('select', { title: 'ND máximo', onchange: e => { M.ndMax = +e.target.value; paintGrid(); } }, [[30, 'Qualquer ND'], [0.5, 'ND ≤ 1/2'], [1, 'ND ≤ 1'], [3, 'ND ≤ 3'], [5, 'ND ≤ 5'], [10, 'ND ≤ 10']].map(([v, l]) => h('option', { value: v, selected: M.ndMax === v }, l)))));
    p.append(grid, detail);
    paintGrid(); paintDetail();
    // inimigos aleatórios
    const rbox = h('div.dnd-box');
    const paintRnd = () => {
      clear(rbox);
      rbox.append(h('div.cc2-h', '🎲 Inimigos aleatórios'),
        h('div.dnd-row',
          h('label', 'ND / nível do grupo ', h('input', { type: 'number', min: 0, max: 20, step: 1, value: M.rnd.nd, oninput: e => { M.rnd.nd = Math.max(0, Math.min(20, +e.target.value || 0)); } })),
          h('select', { onchange: e => { M.rnd.env = e.target.value; } }, ENVIRONMENTS.map(([v, l]) => h('option', { value: v, selected: M.rnd.env === v }, l))),
          h('select', { onchange: e => { M.rnd.mode = e.target.value; } }, [['um', 'Um monstro do ND'], ['grupo', 'Grupo (líder + capangas)'], ['horda', 'Horda (muitos fracos)']].map(([v, l]) => h('option', { value: v, selected: M.rnd.mode === v }, l))),
          h('button', { onclick: () => { M.rnd.list = B.encounter({ nd: M.rnd.nd, env: M.rnd.env, mode: M.rnd.mode }); paintRnd(); } }, '🎲 Sortear')));
      if (M.rnd.list) {
        const xp = B.encounterXp(M.rnd.list);
        rbox.append(h('div.dnd-row', ...M.rnd.list.map(g => { const m = monsterById(g.id); const t = B.thumb(g.id, 48); return h('div.dnd-mon', { draggable: true, ondragstart: ev => ev.dataTransfer.setData(B.MIME, JSON.stringify({ id: g.id, count: g.count, formation: 'espalhado' })) }, t, h('div', `${g.count} × ${m.name}`), h('div', { style: { opacity: 0.7 } }, `ND ${ndText(m.nd)}`)); })),
          h('div.cc2-label', `${xp.count} criatura(s) · ${xp.xp} XP (ajustado ${xp.adjusted} XP)`),
          h('div.dnd-row',
            h('button.primary', { onclick: () => run(() => B.spawnGroups(M.rnd.list, { position: pos(), formation: 'espalhado', disposition: M.disp, rollHp: M.roll }), ids => `${ids.length} inimigo(s) colocados.`) }, '➕ Colocar aqui'),
            h('button', { onclick: async () => { const p2 = await B.pickPoint(); if (p2) run(() => B.spawnGroups(M.rnd.list, { position: p2, formation: 'espalhado', disposition: M.disp, rollHp: M.roll }), ids => `${ids.length} inimigo(s) colocados.`); } }, '📍 Escolher lugar…')));
      }
    };
    paintRnd();
    p.append(rbox);
  }

  // ================================================================ salvar
  /** Construção atual (para a ficha). */
  function buildFor() {
    const out = { rule: rule() };
    // raça: só quando mudou (ou a ficha ainda não tem); sem a chave `race` a ficha mantém a raça e os bônus atuais
    if (D.race?.id && (D.touchedRace || !prev?.race)) out.race = { id: D.race.id, sub: D.race.sub, chosen: chosen() };
    // V8 (1.3b): jogador nunca grava equipamento escolhido na criação
    if (D.touchedEquip && st.isGM) out.equip = { armor: D.equip.armor, shield: D.equip.shield, helmet: D.equip.helmet, weapons: [...D.equip.weapons], items: clone(D.equip.items), pay: !!D.equip.pay };
    return out;
  }
  /** Campos extras do token novo (visão no escuro da raça; mestre sem ficha: raça/equipamento para o servidor). */
  function tokenFields({ forGMNoActor = false } = {}) {
    const r = res();
    const f = {};
    if (r) f.vision = { enabled: true, range: 40, mode: 'normal', darkRange: r.dark || 0 };
    if (forGMNoActor && (D.touchedRace || D.touchedEquip) && st.state?.settings?.defaultSystem === 'dnd5e') f.dndBuild = buildFor();
    return f;
  }
  /** Aplica raça/equipamento na ficha D&D do ator (se a mesa/ficha for D&D e algo mudou). Devolve avisos. */
  async function applySheet(aId) {
    const a = aId ? st.actor(aId) : null;
    if (!a || a.systemId !== 'dnd5e' || !D.applySheet) return [];
    const build = buildFor();
    if (!build.race && !build.equip) return [];
    const data = clone(a.data);
    const { notes } = applyBuild(data, a.type, build);
    const keys = ['atributos', 'pv', 'deslocamento', 'ca', 'ataques', 'acoes', 'inventario', 'moedas', 'tracos', 'idiomas', 'raca', 'tamanho', 'tipo', 'sentidos', '_dnd'];
    const changes = {};
    for (const k of keys) if (data[k] !== undefined && JSON.stringify(data[k]) !== JSON.stringify(a.data?.[k])) changes['data.' + k] = data[k];
    if (Object.keys(changes).length) await st.updateActor(aId, changes);
    return notes;
  }

  return {
    tabs: {
      race: { icon: '🧝', label: 'Raça', render: p => renderRace(p) },
      equip: { icon: '🛡️', label: 'Equipamento', render: p => renderEquip(p), onShow: p => renderEquip(p) },
      monsters: { icon: '👹', label: 'Monstros', render: p => renderMonsters(p) },
    },
    buildFor, tokenFields, applySheet, state: D,
    get race() { return res(); },
  };
}
