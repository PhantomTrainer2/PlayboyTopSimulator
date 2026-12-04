// V8 (D1, 5.1b) — CONSTRUTOR DE PUZZLES (cliente, só mestre). Regras no servidor: server/mods/puzzleBuilder.js; paleta e
// definições em build/puzzleBuilderDefs.js.
//   🧩 Ferramenta "Construtor de puzzles" (barra de ferramentas) e menu do chão → "Construtor de puzzles…": janela com
//   - paleta (sala abobadada, porta trancada, chave, placa de pressão, alavanca, alçapão, zona-gatilho, tocha, baú, parede
//     secreta, inscrição, condição E/OU): escolha e clique no mapa para colocar;
//   - ligação visual causa → efeito (setas 3D entre os objetos enquanto a janela está aberta; escolha causa, efeito, ação e quando);
//   - ▶ Testar uma causa (com desfazer) e ↺ Resetar tudo ao início;
//   - modelos reutilizáveis: salve a seleção do mapa e coloque de novo em qualquer cena/sessão (ids trocados por completo).
//   app.puzzleBuilder = { open, place(type, point, o), link, test, reset, saveTemplate, placeTemplate }.
import * as THREE from 'three';
import { h, clear, openWindow, isWindowOpen, closeWindow } from '../ui/dom.js';
import { PB_PALETTE, PB_ACTIONS, PB_WHEN, targetKind, defaultAction, defaultWhen, pbRole } from '../build/puzzleBuilderDefs.js';

const WIN = 'puzzle-builder';
const isBuilt = e => !!e?.pb && typeof e.pb === 'object';

export function install(app) {
  const st = app.store;
  if (!app.interaction?.registerTool) return;
  let sel = 'room';                 // tipo da paleta
  let opts = {};                    // opções por tipo
  let tplToPlace = null;            // modelo a colocar no próximo clique
  let data = { items: [], templates: [], undo: 0 };
  let body = null, lines = null;
  const req = (t, extra = {}) => app.socket.request(t, { sceneId: st.viewSceneId, ...extra });
  const fail = err => app.toast(err?.message || String(err), 'error');
  const ground = ndc => app.scenes.groundPoint(ndc)?.point?.clone() || null;
  const snapPt = p => { const s = app.interaction.snapPoint ? app.interaction.snapPoint(p, 'vertex') : p; return s || p; };
  const entOf = id => st.entity(id);

  // ---------------------------------------------------------------- ações
  async function refresh() {
    if (!st.isGM) return;
    try { data = await req('pb.list'); } catch (err) { data = { items: [], templates: [], undo: 0 }; }
    draw(); drawLines();
  }
  async function place(type, point, o = {}) {
    const ent = (r, last) => r;
    void ent;
    const rot = o.rot ?? (opts.rot || 0);
    const r = await req('pb.place', { type, x: point[0], z: point[2], y: point[1] || 0, rot, ...(opts[type] || {}), ...o });
    app.interaction.select?.(r.ids);
    app.toast(`🧩 ${PB_PALETTE.find(p => p.id === type)?.label || type} criado.`, 'ok');
    await refresh();
    return r;
  }
  async function placeTemplate(id, point, rot = 0) {
    const r = await req('pb.template.place', { id, x: point[0], z: point[2], y: point[1] || 0, rot });
    app.interaction.select?.(r.ids);
    app.toast(`📥 Modelo colocado (${r.ids.length} objetos).`, 'ok');
    await refresh();
    return r;
  }
  const link = (causeId, targetId, action, when) => req('pb.link', { causeId, targetId, action, when }).then(r => { refresh(); return r; });
  const unlink = (causeId, targetId, action) => req('pb.unlink', { causeId, targetId, action }).then(r => { refresh(); return r; });
  const test = causeId => req('pb.test', { causeId }).then(r => { app.toast(r.changed?.length ? `▶ Efeitos: ${r.changed.map(c => c.name).join(', ')}` : '▶ Nada mudou (sem vínculos?)', 'info', 4000); refresh(); return r; });
  const reset = () => req('pb.reset').then(r => { app.toast(`↺ Tudo de volta ao início (${r.restored} mudanças desfeitas).`, 'ok'); refresh(); return r; });
  const saveTemplate = async () => {
    const ids = app.interaction.selectedEntities().map(e => e.id);
    const name = body?.querySelector('input.pb-tpl-name')?.value?.trim() || '';
    return req('pb.template.save', { ids, name }).then(r => { app.toast(`💾 Modelo salvo (${r.count} objetos).`, 'ok'); refresh(); return r; });
  };

  // ---------------------------------------------------------------- setas causa → efeito (3D)
  function drawLines() {
    clearLines();
    if (!isWindowOpen(WIN) || !app.engine?.scene) return;
    const g = new THREE.Group(); g.name = 'pb-links'; g.userData.noPick = true;
    const pos = e => (Array.isArray(e?.position) ? new THREE.Vector3(e.position[0], (e.position[1] || 0) + 1.2, e.position[2]) : Array.isArray(e?.a) ? new THREE.Vector3((e.a[0] + e.b[0]) / 2, 1.4, (e.a[1] + e.b[1]) / 2) : null);
    const pts = [], cols = [];
    const col = new THREE.Color();
    for (const it of data.items) {
      if (!it.links?.length) continue;
      const c = entOf(it.id), a = pos(c);
      if (!a) continue;
      for (const l of it.links) {
        const t = entOf(l.targetId), b = pos(t);
        if (!b) continue;
        col.set(it.type === 'plate' ? '#ffc94a' : it.type === 'lever' ? '#6ad0ff' : it.type === 'trigger' ? '#ff7ad9' : '#8aff8a');
        const mid = a.clone().lerp(b, 0.5); mid.y += 0.6 + a.distanceTo(b) * 0.08;
        const curve = new THREE.QuadraticBezierCurve3(a, mid, b).getPoints(14);
        for (let i = 0; i < curve.length - 1; i++) { pts.push(curve[i].x, curve[i].y, curve[i].z, curve[i + 1].x, curve[i + 1].y, curve[i + 1].z); cols.push(col.r, col.g, col.b, col.r, col.g, col.b); }
        const dir = b.clone().sub(curve[curve.length - 2]).normalize();
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.38, 8), new THREE.MeshBasicMaterial({ color: col.clone(), depthTest: false, transparent: true, toneMapped: false }));
        cone.position.copy(b).addScaledVector(dir, -0.2); cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); cone.renderOrder = 999; cone.raycast = () => {};
        g.add(cone);
      }
    }
    if (pts.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
      const ln = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, toneMapped: false }));
      ln.renderOrder = 998; ln.raycast = () => {}; g.add(ln);
    }
    app.engine.scene.add(g); lines = g;
  }
  function clearLines() {
    if (!lines) return;
    lines.removeFromParent();
    lines.traverse(o => { o.geometry?.dispose?.(); o.material?.dispose?.(); });
    lines = null;
  }

  // ---------------------------------------------------------------- janela
  const OPT_FORMS = {
    room: [['w', 'Tamanho', [[8, '8 × 8 m'], [10, '10 × 12 m']]], ['doorSide', 'Porta em', [['S', 'sul'], ['N', 'norte'], ['E', 'leste'], ['W', 'oeste']]], ['doorState', 'Porta', [['locked', 'trancada (com chave no caixote)'], ['closed', 'fechada, sem chave']]]],
    door: [['state', 'Estado', [['locked', 'trancada'], ['closed', 'fechada'], ['open', 'aberta']]], ['gate', 'Tipo', [[false, 'madeira'], [true, 'grade de ferro']]], ['axis', 'Eixo', [['x', 'parede L–O'], ['z', 'parede N–S']]]],
    key: [['inCrate', 'Onde', [[false, 'no chão'], [true, 'dentro de um caixote']]]],
    trapdoor: [['damage', 'Dano da queda', [['1d6', '1d6'], ['3d6', '3d6'], ['6d6', '6d6']]]],
    trigger: [['w', 'Largura', [[2, '2 m'], [3, '3 m'], [6, '6 m']]], ['d', 'Profundidade', [[2, '2 m'], [3, '3 m'], [6, '6 m']]], ['once', 'Dispara', [[true, 'uma vez'], [false, 'sempre que entram']]]],
    light: [['off', 'Começa', [[true, 'apagada'], [false, 'acesa']]]],
    chest: [['locked', 'Baú', [[false, 'destrancado'], [true, 'trancado']]], ['hidden', 'Visível', [[false, 'sim'], [true, 'oculto (revelar por vínculo)']]]],
    wall: [['axis', 'Eixo', [['x', 'parede L–O'], ['z', 'parede N–S']]], ['len', 'Largura', [[1.6, '1,6 m'], [3, '3 m']]]],
    note: [['hidden', 'Visível', [[false, 'sim'], [true, 'oculta (revelar por vínculo)']]]],
    gate: [['mode', 'Condição', [['and', 'E — todos'], ['or', 'OU — qualquer um']]]],
  };
  const sv = v => String(v);
  const parseV = (v) => (v === 'true' ? true : v === 'false' ? false : v !== '' && !Number.isNaN(Number(v)) && /^-?[\d.]+$/.test(v) ? Number(v) : v);

  function draw() {
    if (!body) return;
    clear(body);
    const sect = (t, ...c) => h('div', { style: { border: '1px solid #3a3a44', borderRadius: '6px', padding: '6px', display: 'flex', flexDirection: 'column', gap: '4px' } }, h('div', { style: { fontWeight: 'bold' } }, t), ...c);
    const sel2 = (list, v, on, st2 = {}) => { const s = h('select', { style: st2 }, list.map(([val, l]) => h('option', { value: sv(val), selected: sv(val) === sv(v) }, l))); s.onchange = () => on(parseV(s.value)); return s; };
    // ---- paleta
    const pal = h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '4px' } });
    for (const p of PB_PALETTE) pal.append(h('button.mini' + (sel === p.id && !tplToPlace ? '.primary' : ''), { title: p.desc, onclick: () => { sel = p.id; tplToPlace = null; opts[sel] ||= {}; app.interaction.setTool('puzzle-builder'); draw(); } }, `${p.icon} ${p.label}`));
    const forms = (OPT_FORMS[sel] || []).map(([k, lbl, list]) => h('label', { style: { display: 'flex', gap: '4px', alignItems: 'center' } }, lbl, sel2(list, (opts[sel] ||= {})[k] ?? list[0][0], v => { opts[sel][k] = v; })));
    if (sel === 'note') { const ta = h('textarea', { rows: 2, placeholder: 'Texto da inscrição…', style: { width: '100%' } }); ta.value = (opts.note ||= {}).text || ''; ta.oninput = () => { opts.note.text = ta.value; }; forms.push(ta); }
    const target = app.cameras?.controls?.target;
    body.append(sect('1. Paleta — escolha e clique no mapa', pal, ...forms,
      h('div', { style: { display: 'flex', gap: '4px', flexWrap: 'wrap', alignItems: 'center' } },
        h('button.mini', { onclick: () => target && place(tplToPlace ? 'room' : sel, [target.x, target.y || 0, target.z]).catch(fail) }, '📍 Colocar no centro da tela'),
        h('span.hint', st.isGM ? `Ferramenta ativa: ${app.interaction.tool === 'puzzle-builder' ? 'sim — clique no chão' : 'não (clique num botão acima)'}` : ''))));
    // ---- elementos e vínculos
    const items = data.items;
    const causes = items.filter(i => i.role === 'cause'), effects = items.filter(i => i.role === 'effect' || i.type === 'chest');
    const list = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '3px', maxHeight: '190px', overflow: 'auto' } });
    const kinds = PB_PALETTE.reduce((m, p) => (m[p.id] = p.icon, m), {});
    for (const it of items.filter(i => !['room'].includes(i.type) && i.role !== 'decor' || ['key', 'chest', 'gate'].includes(i.type))) {
      const row = h('div', { style: { display: 'flex', gap: '4px', alignItems: 'center', flexWrap: 'wrap' } },
        h('span', { style: { minWidth: '150px' } }, `${kinds[it.type] || '▫️'} ${it.name}`), h('span.hint', it.state ? `[${it.state}]` : ''),
        h('button.mini', { title: 'Selecionar e ir até o objeto', onclick: () => { app.interaction.select([it.id]); const e = entOf(it.id); if (e?.position) app.cameras.focusOn?.(e.position); } }, '🎯'),
        ...(it.role === 'cause' ? [h('button.mini', { title: 'Simular esta causa (com desfazer)', onclick: () => test(it.id).catch(fail) }, '▶')] : []));
      for (const l of it.links || []) { const t = entOf(l.targetId); row.append(h('span', { style: { background: '#2a3a2a', borderRadius: '8px', padding: '0 6px', fontSize: '11px' } }, `→ ${t?.name || '?'} (${l.action}${l.when ? ' · ' + l.when : ''}) `, h('a', { href: '#', onclick: ev => { ev.preventDefault(); unlink(it.id, l.targetId, l.action).catch(fail); } }, '✕'))); }
      list.append(row);
    }
    if (!list.childNodes.length) list.append(h('span.hint', 'Nenhum elemento ainda. Crie uma sala (🏛️) e coloque porta, chave, placas…'));
    // formulário de ligação
    const lk = { cause: causes[0]?.id || '', target: '', action: '', when: '' };
    const mapSel = () => st.isGM ? app.interaction.selectedEntities().map(e => e.id) : [];
    const targetOpts = () => [...effects.map(i => [i.id, `${kinds[i.type] || ''} ${i.name}`]), ...mapSel().filter(i => !effects.some(e => e.id === i)).map(i => [i, `🖱️ selecionado: ${entOf(i)?.name || entOf(i)?.kind}`])];
    const lkRow = h('div', { style: { display: 'flex', gap: '4px', flexWrap: 'wrap', alignItems: 'center' } });
    const drawLk = () => {
      clear(lkRow);
      const tOpts = targetOpts();
      if (!lk.cause || !causes.some(c => c.id === lk.cause)) lk.cause = causes[0]?.id || '';
      if (!lk.target || !tOpts.some(o => o[0] === lk.target)) lk.target = tOpts[0]?.[0] || '';
      const te = entOf(lk.target), ce = entOf(lk.cause);
      const acts = PB_ACTIONS[targetKind(te)] || PB_ACTIONS.any;
      if (!acts.some(a => a[0] === lk.action)) lk.action = defaultAction(te);
      const whenIsLink = ce && ce.kind === 'prop';
      if (!lk.when) lk.when = defaultWhen(ce);
      lkRow.append(sel2(causes.map(c => [c.id, `${kinds[c.type] || ''} ${c.name}`]), lk.cause, v => { lk.cause = v; lk.when = ''; drawLk(); }),
        h('span', '→'), sel2(tOpts.length ? tOpts : [['', '(sem efeitos)']], lk.target, v => { lk.target = v; drawLk(); }),
        sel2(acts, lk.action, v => { lk.action = v; }), ...(whenIsLink ? [sel2(PB_WHEN, lk.when, v => { lk.when = v; })] : []),
        h('button.mini.primary', { onclick: () => lk.cause && lk.target ? link(lk.cause, lk.target, lk.action, lk.when).then(() => app.toast('🔗 Ligado.', 'ok')).catch(fail) : app.toast('Escolha causa e efeito.', 'info') }, '🔗 Ligar'));
    };
    drawLk();
    body.append(sect('2. Elementos e vínculos (causa → efeito)', list, h('div.hint', 'Setas coloridas no mapa: amarelo = placa, azul = alavanca, rosa = gatilho. Para ligar a algo fora da lista, selecione no mapa e escolha "🖱️ selecionado".'), lkRow));
    // ---- teste
    body.append(sect('3. Testar', h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
      h('button', { onclick: () => reset().catch(fail) }, `↺ Resetar tudo ao início${data.undo ? ` (${data.undo} alterações de teste)` : ''}`),
      h('button', { onclick: () => refresh() }, '⟳ Atualizar lista')),
    h('div.hint', 'Placas e gatilhos disparam de verdade quando um token anda sobre eles (arraste um token). ▶ simula a causa; "Resetar" desfaz os testes e volta placas, portas, luzes e alçapões ao início.')));
    // ---- modelos
    const tplList = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '3px' } });
    for (const t of data.templates) tplList.append(h('div', { style: { display: 'flex', gap: '4px', alignItems: 'center' } },
      h('span', { style: { flex: 1 } }, `📦 ${t.name} · ${t.count} obj. · ${t.size?.[0] ?? '?'}×${t.size?.[1] ?? '?'} m`),
      h('button.mini' + (tplToPlace === t.id ? '.primary' : ''), { title: 'Coloca no próximo clique no mapa', onclick: () => { tplToPlace = t.id; app.interaction.setTool('puzzle-builder'); draw(); } }, '📥 Colocar'),
      h('button.mini', { onclick: () => { if (confirm(`Apagar o modelo "${t.name}"?`)) req('pb.template.delete', { id: t.id }).then(refresh).catch(fail); } }, '🗑')));
    if (!data.templates.length) tplList.append(h('span.hint', 'Nenhum modelo salvo nesta mesa.'));
    body.append(sect('4. Modelos reutilizáveis', h('div', { style: { display: 'flex', gap: '4px' } }, h('input.pb-tpl-name', { type: 'text', placeholder: 'Nome do modelo…', style: { flex: 1 } }), h('button.mini.primary', { onclick: () => saveTemplate().catch(fail) }, '💾 Salvar a seleção')), tplList,
      h('div.hint', 'Selecione no mapa tudo o que forma o puzzle (sala, porta, chave, placas, vínculos…) e salve. Ao colocar de novo, todos os ids e vínculos são trocados — o modelo funciona sozinho, em qualquer cena.')));
  }

  function open() {
    if (!st.isGM) return;
    if (isWindowOpen(WIN)) closeWindow(WIN);
    body = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '13px' } });
    openWindow(WIN, { title: '🧩 Construtor de puzzles', content: body, width: 560, onClose: () => { clearLines(); body = null; if (app.interaction.tool === 'puzzle-builder') app.interaction.setTool('select'); } });
    refresh();
  }

  // ---------------------------------------------------------------- ferramenta (clique no chão coloca o escolhido)
  app.interaction.registerTool({
    id: 'puzzle-builder', icon: '🧩', label: 'Construtor de puzzles', gm: true, cursor: 'copy',
    onActivate: () => { if (!isWindowOpen(WIN)) open(); },
    onPointerDown(ev, ndc) {
      if (ev.button !== 0) return;
      const p = ground(ndc);
      if (!p) return;
      const s = snapPt(p), pt = [s.x, s.y, s.z];
      (tplToPlace ? placeTemplate(tplToPlace, pt, opts.rot || 0) : place(sel, pt)).catch(fail);
    },
  });
  app.contextMenuProviders.push(({ entity: e, point }) => {
    if (!st.isGM) return null;
    if (!e && point) return [{ icon: '🧩', label: 'Construtor de puzzles…', action: () => open() }];
    if (isBuilt(e) && pbRole(e) === 'cause') return [{ header: '🧩 Construtor' }, { icon: '▶', label: 'Testar esta causa', action: () => test(e.id).catch(fail) }, { icon: '🔗', label: 'Ligar… (abrir o Construtor)', action: () => open() }];
    return null;
  });
  // mantém lista/setas em dia quando algo muda
  let t = null;
  const soon = () => { if (!isWindowOpen(WIN)) return; clearTimeout(t); t = setTimeout(refresh, 250); };
  st.on('entity.updated', (sid, e) => { if (e && isBuilt(e)) soon(); });
  st.on('entity.created', soon);
  st.on('entity.deleted', soon);
  app.puzzleBuilder = { open, place, link, unlink, test, reset, saveTemplate, placeTemplate, refresh, list: () => data };
}
