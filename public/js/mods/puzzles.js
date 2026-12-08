// V5 (62) — pacote T2: ENIGMAS (cliente). Gerador e objetos em build/dungeonPuzzles.js + build/puzzleAssets.js
// (importados aqui: registra o tipo de mapa "🧩 Masmorra de enigmas"); regras no servidor (server/mods/puzzles.js).
//   - jogadores: E / clique / duplo clique na peça → 'toggle' no servidor (que confere a distância e decide);
//     rótulo do E por peça; painel de fios pede qual fio cortar; placa lê a inscrição; efeito/som quando resolve.
//   - mestre: menu da peça ou da nota 🧩 → janela "🧩 Enigma" (status, título, pista, solução por tipo, o que o
//     enigma abre/acende/revela — inclusive "ligar os objetos selecionados" —, travar depois de resolvido,
//     armadilha ao errar), 🔄 Resetar, ✅ Resolver agora; menu do chão → "🧩 Enigma aqui…" (enigma avulso).
//   - app.puzzles = { open(id), list(), create(kind, point, o), reset(id), solve(id) }.
import '../build/dungeonShell.js'; // V8 (D1): masmorra antiga com teto + utilidades de teto/anti-burla
import '../build/dungeonModular.js'; // V8 (D1, 5.1c): masmorra modular (abóbadas, 4 zonas) — carrega dungeonAssets/dungeonProps
import '../build/dungeonPuzzles.js';
import { buildPuzzleAt } from '../build/dungeonPuzzles.js';
import { PUZZLE_KINDS, SYMBOLS, DIRS, DIR_NAMES, WIRES, EFFECT_ACTIONS, symName, dirToward, defaultHint } from '../build/puzzleDefs.js';
import { createEntity } from '../shared/entities.js';
import { h, clear, modal, openWindow, isWindowOpen, closeWindow } from '../ui/dom.js';

const isPiece = e => e?.kind === 'prop' && e.interact?.type === 'puzzle';
const isCtrl = e => e?.kind === 'note' && e.puzzle && typeof e.puzzle === 'object';
const WIN = 'puzzle-editor';

export function install(app) {
  const st = app.store;
  const ctrlOf = e => (isCtrl(e) ? e : isPiece(e) ? st.entity(e.interact.puzzle) : null);
  const piecesOf = (c, role = null) => (c?.puzzle?.pieces || []).map(id => st.entity(id)).filter(p => isPiece(p) && (!role || p.interact.role === role)).sort((a, b) => (a.interact.idx ?? 99) - (b.interact.idx ?? 99));
  const myToken = () => { const v = app.cameras?.followTarget; return v && app.interaction.canControl(v.e) ? v.e.id : null; };
  const act = (e, value = {}) => app.interaction.interactWith(e, 'toggle', { ...value, ...(myToken() ? { tokenId: myToken() } : {}) });

  // ---------------------------------------------------------------- rótulos do E e ação padrão
  const label = e => {
    if (!isPiece(e)) return null;
    const it = e.interact;
    switch (it.role) {
      case 'lever': return `Puxar a alavanca (${symName(it.sym)})`;
      case 'plate': return `Pisar na placa (${symName(it.sym)})`;
      case 'statue': return 'Girar a estátua';
      case 'rune': return `Girar a pedra (${symName(it.val)})`;
      case 'weight': return it.state === 'scale' ? `Tirar o peso de ${it.kg} kg da balança` : `Pôr o peso de ${it.kg} kg na balança`;
      case 'scale': return 'Ver a balança';
      case 'mirror': return 'Girar o espelho';
      case 'panel': return it.state === 'disarmed' ? 'Mecanismo desarmado' : 'Cortar um fio do painel…';
      case 'plaque': return 'Ler a inscrição';
      default: return null;
    }
  };
  app.interactLabelProviders?.unshift(label);
  app.defaultActions.push(e => {
    if (!isPiece(e) || st.isSpectator) return null;
    const role = e.interact.role;
    if (role === 'plaque') return () => readPlaque(e);
    if (role === 'panel') return () => wireMenu(e);
    if (role === 'source' || role === 'receiver') return null;
    return () => act(e);
  });

  function readPlaque(e) {
    const txt = e.interact?.text || 'As letras estão gastas demais para ler.';
    modal({ title: '📜 Inscrição', content: h('div', { style: { fontFamily: 'Georgia, serif', fontSize: '16px', lineHeight: '1.5', padding: '8px 4px', whiteSpace: 'pre-wrap' } }, `“${txt}”`), buttons: [{ label: 'Fechar', primary: true, value: true }] });
  }
  function wireMenu(e) {
    const n = Math.max(2, e.interact.wires | 0 || 3), cut = e.interact.cut || [];
    if (e.interact.state === 'disarmed') { app.toast('🧯 O mecanismo já está desarmado.', 'info'); return; }
    const bts = [];
    for (let i = 0; i < n; i++) bts.push({ label: `✂️ ${WIRES[i][1]}${cut.includes(i) ? ' (cortado)' : ''}`, value: i });
    modal({ title: '💣 Qual fio cortar?', content: h('div.hint', 'Cortar o fio errado dispara a armadilha. Leia a inscrição antes.'), buttons: [{ label: 'Cancelar', value: null }, ...bts.filter(b => !cut.includes(b.value))] }).then(v => { if (v !== null && v !== undefined) act(e, { wire: v }); });
  }

  // respostas do servidor ao MEU pedido (clique do jogador vem direto do núcleo, sem passar pela ação padrão)
  st.on('interact', m => {
    if (!m || m.by !== st.user?.id) return;
    const e = st.entity(m.entityId, m.sceneId);
    if (!isPiece(e)) return;
    if (m.result === 'read') readPlaque(e);
    else if (m.result === 'choose') wireMenu(e);
    else if (m.result === 'solved') app.toast('🧩 Este enigma já foi resolvido — o mecanismo travou.', 'info');
    else if (m.result === 'inert') app.toast('🧩 O mecanismo está inerte: resolva antes o enigma anterior.', 'info', 4500);
    else if (m.result === 'already') app.toast(e.interact.role === 'plate' ? 'A placa já está afundada.' : 'Já está assim.', 'info');
    else if (m.result === 'scale') app.toast(`⚖️ No prato da esquerda: ${e.interact.load || 0} kg. O contrapeso tem um número gravado: ${e.interact.target ?? '?'}.`, 'info', 5000);
  });
  // efeito e som de resolvido / errou / resetado (para todos, na cena aberta)
  app.socket.on('puzzle.fx', m => {
    if (m.sceneId !== st.viewSceneId || !Array.isArray(m.pos)) return;
    const pos = [m.pos[0], (m.pos[1] || 0) + 1, m.pos[2]];
    if (m.kind === 'solved') { app.audio?.playOneShot?.('magic', { position: pos }); app._playFxLocal?.({ type: 'vfx', vfx: 'magic', position: pos, scale: 1.4 }); app.toast(`🧩 ${m.title || 'Enigma'} resolvido!`, 'ok'); }
    else if (m.kind === 'fail') { app.audio?.playOneShot?.('trap', { position: pos }); app._playFxLocal?.({ type: 'vfx', vfx: 'explosion', position: pos, scale: 0.4 }); }
    else if (m.kind === 'reset') app.audio?.playOneShot?.('lever', { position: pos });
    if (isWindowOpen(WIN)) editor?.draw();
  });

  // ---------------------------------------------------------------- menus
  app.contextMenuProviders.push(({ entity: e, point }) => {
    if (!e && point && st.isGM) return [{ icon: '🧩', label: 'Enigma aqui…', action: () => createDialog(point.toArray()) }];
    if (!isPiece(e) && !isCtrl(e)) return null;
    const out = [];
    if (isPiece(e) && !st.isSpectator) {
      const role = e.interact.role;
      if (role === 'panel' && e.interact.state !== 'disarmed') {
        const n = Math.max(2, e.interact.wires | 0 || 3);
        for (let i = 0; i < n; i++) if (!(e.interact.cut || []).includes(i)) out.push({ icon: '✂️', label: `Cortar o fio ${WIRES[i][1]}`, action: () => act(e, { wire: i }) });
      } else if (role === 'plaque') out.push({ icon: '📜', label: 'Ler a inscrição', action: () => readPlaque(e) });
      else if (label(e) && role !== 'source' && role !== 'receiver') out.push({ icon: '🧩', label: label(e), action: () => act(e) });
    }
    const c = ctrlOf(e);
    if (st.isGM && c) {
      out.push({ header: `🧩 ${c.puzzle.title || PUZZLE_KINDS[c.puzzle.kind]?.label}${c.puzzle.solved ? ' · ✅ resolvido' : ''}` });
      out.push({ icon: '🧩', label: 'Enigma… (solução, pista, efeitos)', action: () => openEditor(c.id) });
      out.push({ icon: '🔄', label: 'Resetar o enigma', action: () => req('puzzle.reset', c.id) });
      if (!c.puzzle.solved) out.push({ icon: '✅', label: 'Resolver agora', action: () => req('puzzle.solve', c.id) });
    }
    return out;
  });
  const req = (t, id, extra = {}) => app.socket.request(t, { sceneId: st.viewSceneId, id, ...extra }).catch(err => app.toast(err.message, 'error'));

  // ---------------------------------------------------------------- enigma avulso (mestre)
  async function createDialog(point) {
    const kinds = Object.entries(PUZZLE_KINDS).filter(([k, d]) => k !== 'keys' && !d.virtual);
    const sel = h('select', [...kinds.map(([k, d]) => h('option', { value: k }, `${d.icon} ${d.label}`)), h('option', { value: 'gate' }, `${PUZZLE_KINDS.gate.icon} ${PUZZLE_KINDS.gate.label}`)]);
    const ok = await modal({ title: '🧩 Enigma aqui', content: h('div', sel, h('div.hint', { style: { marginTop: '6px' } }, 'Cria as peças, a placa com a pista e o controlador (nota do mestre). Depois abra o menu de uma peça → "Enigma…" e ligue as portas/luzes/baús que ele deve abrir (selecione-os e use "➕ Ligar os selecionados").')), buttons: [{ label: 'Cancelar', value: null }, { label: 'Criar', primary: true, value: true }] });
    if (!ok) return;
    if (sel.value === 'gate') return createGate(point);
    try { const r = await create(sel.value, point); app.toast(`🧩 ${PUZZLE_KINDS[sel.value].label}: ${r.ids.length} objetos.`, 'ok'); if (r.ctrl) openEditor(r.ctrl.id); } catch (err) { app.toast(err.message, 'error'); }
  }
  /** Condição composta: nota do mestre (sem peças) que resolve quando os enigmas ligados estiverem resolvidos (E/OU). */
  async function createGate(point) {
    if (!st.isGM) throw new Error('Só o mestre cria enigmas');
    const e = createEntity('note', { name: '🔀 Condição composta', title: '🔀 Condição composta', icon: '🔀', hidden: true, position: [point[0], (point[1] || 0) + 0.05, point[2]], text: 'Condição composta (E / OU). Abra o menu → "Enigma…" para escolher os enigmas ligados e o que abrir.', puzzle: { kind: 'gate', title: 'Condição composta', hint: '', mode: 'and', requires: [], solved: false, progress: 0, attempts: 0, effects: [], undo: [], onFail: 'reset', locked: true, pieces: [] } });
    try { const r = await st.createEntities([e]); app.toast('🔀 Condição composta criada.', 'ok'); if (r?.ids?.[0]) openEditor(r.ids[0]); } catch (err) { app.toast(err.message, 'error'); }
  }
  async function create(kind, point, o = {}) {
    if (!st.isGM) throw new Error('Só o mestre cria enigmas');
    const cam = app.engine?.camera?.position;
    const rot = o.rotation ?? (cam ? Math.round(Math.atan2(cam.x - point[0], cam.z - point[2]) * 180 / Math.PI) - 90 : 0);
    const r = buildPuzzleAt(kind, { origin: [point[0], point[2]], rotation: rot, seed: o.seed ?? Math.floor(Math.random() * 1e6), baseY: point[1] || 0 });
    const ids = [];
    for (let i = 0; i < r.entities.length; i += 80) { const res = await st.createEntities(r.entities.slice(i, i + 80)); ids.push(...(res?.ids || [])); }
    return { ids, ctrl: r.ctrl };
  }

  // ---------------------------------------------------------------- janela do mestre
  let editor = null;
  function openEditor(id) {
    const body = h('div.puzzle-ed', { style: { display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '13px' } });
    editor = { id, body, draft: null, draw };
    function draw() {
      const c = st.entity(id);
      clear(body);
      if (!isCtrl(c)) { body.append(h('div.hint', 'Enigma não encontrado nesta cena.')); return; }
      const P = c.puzzle, K = PUZZLE_KINDS[P.kind] || {};
      const d = editor.draft ||= { title: P.title || '', hint: P.hint || '', solution: [...(P.solution || [])], mode: P.mode || 'sequence', target: P.target, onFail: P.onFail || 'reset', failDamage: P.failDamage || '', locked: P.locked !== false, effects: (P.effects || []).map(f => ({ ...f })), start: P.start ? [...P.start] : null, requires: [...(P.requires || [])], timerSec: P.timerSec | 0, fragments: [...(P.fragments || [])] };
      if (P.kind === 'gate') d.mode = P.mode === 'or' ? 'or' : 'and';
      const row = (lbl, ...el) => h('div', { style: { display: 'grid', gridTemplateColumns: '120px 1fr', gap: '6px', alignItems: 'center' } }, h('span', lbl), h('div', { style: { display: 'flex', gap: '4px', flexWrap: 'wrap', alignItems: 'center' } }, ...el));
      const select = (opts, v, on) => { const s = h('select', opts.map(([val, l]) => h('option', { value: String(val), selected: String(val) === String(v) }, l))); s.onchange = () => on(s.value); return s; };
      const status = P.solved ? `✅ Resolvido${P.solvedBy ? ` por ${P.solvedBy}` : ''}` : `⏳ Não resolvido${(P.kind === 'levers' && P.mode !== 'pattern') || P.kind === 'plates' ? ` · progresso ${P.progress | 0}/${(P.solution || []).length}` : ''}`;
      body.append(h('div', { style: { fontWeight: 'bold' } }, `${K.icon || '🧩'} ${K.label || P.kind}`), h('div.hint', `${status} · tentativas erradas: ${P.attempts | 0}`));
      const ti = h('input', { type: 'text', value: d.title }); ti.oninput = () => { d.title = ti.value; };
      body.append(row('Título', ti));
      // ---- solução por tipo
      const pcs = piecesOf(c);
      const main = role => pcs.filter(p => p.interact.role === role);
      if (P.kind === 'levers' || P.kind === 'plates') {
        const role = P.kind === 'levers' ? 'lever' : 'plate';
        const list = main(role);
        const names = list.map((p, i) => [i, `${symName(p.interact.sym)} (${role === 'lever' ? 'alavanca' : 'placa'} ${i + 1})`]);
        if (P.kind === 'levers') body.append(row('Modo', select([['sequence', 'Sequência (ordem)'], ['pattern', 'Combinação (quais ficam para cima)']], d.mode, v => { d.mode = v; d.solution = v === 'pattern' ? list.map((_, i) => (i < 2 ? 1 : 0)) : list.slice(0, 3).map((_, i) => i); draw(); })));
        if (P.kind === 'levers' && d.mode === 'pattern') {
          body.append(row('Para cima', ...list.map((p, i) => { const cb = h('input', { type: 'checkbox', checked: !!d.solution[i] }); cb.onchange = () => { d.solution[i] = cb.checked ? 1 : 0; }; return h('label', cb, ' ', symName(p.interact.sym)); })));
        } else {
          const seq = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '3px' } });
          d.solution.forEach((v, k) => seq.append(h('div', { style: { display: 'flex', gap: '4px', alignItems: 'center' } }, h('span', `${k + 1}º`), select(names, v, val => { d.solution[k] = +val; }), h('button.mini', { title: 'Tirar este passo', onclick: () => { d.solution.splice(k, 1); draw(); } }, '✕'))));
          seq.append(h('button.mini', { onclick: () => { d.solution.push(0); draw(); } }, '➕ Passo'));
          body.append(row('Ordem certa', seq));
          body.append(row('Ao errar', select([['reset', 'Só volta ao começo'], ['trap', 'Volta e a armadilha fere']], d.onFail, v => { d.onFail = v; draw(); }), ...(d.onFail === 'trap' ? [(() => { const i = h('input', { type: 'text', value: d.failDamage, style: { width: '70px' }, title: 'Dano (ex.: 1d6, 2d4+1)' }); i.oninput = () => { d.failDamage = i.value; }; return i; })()] : [])));
        }
      } else if (P.kind === 'statues') {
        const list = main('statue');
        body.append(row('Apontar para', ...list.map((p, i) => h('span', `${i + 1}: `, select(DIRS.map((x, k) => [k, `${x} (${DIR_NAMES[k]})`]), d.solution[i] ?? 0, v => { d.solution[i] = +v; })))));
        const center = (() => { const ps = list.map(p => p.position); const cx = ps.reduce((a, q) => a + q[0], 0) / (ps.length || 1), cz = ps.reduce((a, q) => a + q[2], 0) / (ps.length || 1); return [cx, cz]; })();
        body.append(row('', h('button.mini', { onclick: () => { d.solution = list.map(p => dirToward([p.position[0], p.position[2]], center)); d.target = 'o centro'; draw(); } }, '🎯 Todas para o centro'), h('span.hint', `agora: ${list.map(p => DIRS[p.interact.dir | 0]).join(', ')}`)));
      } else if (P.kind === 'runes') {
        const list = main('rune');
        body.append(row('Símbolos certos', ...list.map((p, i) => select(SYMBOLS.map((s, k) => [k, s[1]]), d.solution[i] ?? 0, v => { d.solution[i] = +v; }))));
        body.append(h('div.hint', `Agora mostram: ${list.map(p => symName(p.interact.val)).join(', ')}`));
      } else if (P.kind === 'scale') {
        const ws = main('weight');
        const ti2 = h('input', { type: 'number', min: 1, max: 500, value: d.target ?? 1, style: { width: '70px' } }); ti2.oninput = () => { d.target = +ti2.value; };
        body.append(row('Peso-alvo (kg)', ti2, h('span.hint', `pesos: ${ws.map(w => w.interact.kg + ' kg').join(', ')} · na balança agora: ${pcs.find(p => p.interact.role === 'scale')?.interact.load || 0} kg`)));
      } else if (P.kind === 'mirrors') {
        const ms = main('mirror');
        const rcv = pcs.find(p => p.interact.role === 'receiver');
        body.append(h('div.hint', `${ms.length} espelhos · o feixe ${rcv?.interact.state === 'lit' ? 'ACERTA' : 'não acerta'} o cristal agora. A solução é a geometria: para mudar, embaralhe o início ou gire os espelhos (${app.keys?.label('interact') || 'F'}) e use "posição atual vira o início".`));
        body.append(row('', h('button.mini', { onclick: () => { d.start = ms.map(() => Math.round(Math.random())); app.toast('Novo início sorteado — salve e resete para aplicar.', 'info'); } }, '🔀 Embaralhar o início'), h('button.mini', { onclick: () => { d.start = ms.map(m => m.interact.dir | 0); app.toast('Início = posição atual (salve).', 'info'); } }, '📌 Posição atual vira o início')));
      } else if (P.kind === 'traps') {
        const panel = pcs.find(p => p.interact.role === 'panel');
        const n = Math.max(2, panel?.interact.wires | 0 || P.wires | 0 || 3);
        body.append(row('Fio certo', select(WIRES.slice(0, n).map((w, k) => [k, w[1]]), d.solution[0] ?? 0, v => { d.solution = [+v]; })));
        const dm = h('input', { type: 'text', value: d.failDamage, style: { width: '80px' } }); dm.oninput = () => { d.failDamage = dm.value; };
        body.append(row('Dano do fio errado', dm, h('span.hint', `cortados: ${(panel?.interact.cut || []).map(i => WIRES[i]?.[1]).join(', ') || 'nenhum'}`)));
      } else if (P.kind === 'gate') {
        body.append(row('Condição', select([['and', 'E (todos resolvidos)'], ['or', 'OU (qualquer um)']], d.mode, v => { d.mode = v; draw(); })));
        body.append(h('div.hint', 'Escolha abaixo os enigmas que contam. Em "Ao resolver", ligue o que a condição abre (portas, luzes, baús).'));
      } else if (P.kind === 'keys') {
        const doors = (P.doors || []).map(i => st.entity(i)).filter(Boolean);
        body.append(h('div.hint', `Portas: ${doors.map(x => `${x.name} (${x.state === 'locked' ? '🔒' : x.state === 'open' ? 'aberta' : 'destrancada'})`).join(' · ')}. Resetar tranca de novo e devolve as chaves aos lugares (tira de quem pegou).`));
      }
      // ---- pista (inscrição)
      const hi = h('textarea', { rows: 3, style: { width: '100%' } }); hi.value = d.hint; hi.oninput = () => { d.hint = hi.value; };
      body.append(row('Pista (inscrição)', hi), row('', h('button.mini', { onclick: () => { d.hint = defaultHint({ ...P, ...d }, piecesOf(c).filter(p => ['lever', 'plate'].includes(p.interact.role))); draw(); } }, '↺ Pista automática da solução')));
      // ---- V8 (D1): pré-requisitos (cadeia entre salas), temporizador e pistas em fragmentos
      const others = Object.values(st.scene?.entities || {}).filter(x => isCtrl(x) && x.id !== id);
      const reqBox = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '2px' } });
      if (!others.length) reqBox.append(h('span.hint', 'Nenhum outro enigma na cena.'));
      for (const o2 of others) { const cb = h('input', { type: 'checkbox', checked: d.requires.includes(o2.id) }); cb.onchange = () => { d.requires = cb.checked ? [...new Set([...d.requires, o2.id])] : d.requires.filter(x => x !== o2.id); }; reqBox.append(h('label', cb, ` ${PUZZLE_KINDS[o2.puzzle.kind]?.icon || '🧩'} ${o2.puzzle.title || o2.name || o2.id}${o2.puzzle.solved ? ' ✅' : ''}`)); }
      body.append(row(P.kind === 'gate' ? 'Enigmas ligados' : 'Só funciona depois de', reqBox));
      if (P.kind !== 'gate') {
        const tm = h('input', { type: 'number', min: 0, max: 3600, value: d.timerSec, style: { width: '70px' }, title: '0 = sem limite; mínimo 5 s' }); tm.oninput = () => { d.timerSec = +tm.value || 0; };
        body.append(row('Tempo limite (s)', tm, h('span.hint', P.timerEnd ? '⏱️ correndo agora' : '0 = sem limite; começa no primeiro toque e, ao estourar, o enigma volta ao início (e a armadilha fere, se houver)')));
      }
      if (d.fragments.length) {
        const fr = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '3px' } });
        d.fragments.forEach((t, k) => { const ta = h('input', { type: 'text', value: t, style: { width: '100%' } }); ta.oninput = () => { d.fragments[k] = ta.value; }; fr.append(ta); });
        body.append(row('Fragmentos da pista', fr));
      }
      // ---- efeitos
      const eff = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '3px' } });
      d.effects.forEach((f, k) => {
        const t = st.entity(f.targetId);
        eff.append(h('div', { style: { display: 'flex', gap: '4px', alignItems: 'center' } }, h('span', { style: { flex: '1', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, title: f.targetId }, t ? `${t.name || t.kind}` : '(sumiu)'), select(EFFECT_ACTIONS, f.action, v => { f.action = v; }), h('button.mini', { onclick: () => { d.effects.splice(k, 1); draw(); } }, '✕')));
      });
      eff.append(h('button.mini', {
        title: 'Selecione portas, luzes, baús, paredes ou zonas de armadilha no mapa e clique aqui',
        onclick: () => {
          const sel = app.interaction.selectedEntities().filter(x => !isPiece(x) && !isCtrl(x));
          if (!sel.length) return app.toast('Selecione no mapa o que o enigma deve abrir/acender/revelar.', 'info');
          for (const x of sel) if (!d.effects.some(f => f.targetId === x.id)) d.effects.push({ targetId: x.id, action: x.kind === 'door' ? 'open' : x.kind === 'light' || x.kind === 'emitter' ? 'on' : x.kind === 'zone' ? 'disarm' : x.hidden ? 'reveal' : 'open' });
          draw();
        },
      }, '➕ Ligar os selecionados'));
      body.append(row('Ao resolver', eff));
      const lk = h('input', { type: 'checkbox', checked: d.locked }); lk.onchange = () => { d.locked = lk.checked; };
      body.append(row('', h('label', lk, ' Travar as peças depois de resolvido')));
      // ---- ações
      body.append(h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '4px' } },
        h('button.primary', { onclick: save }, '💾 Salvar'),
        h('button', { onclick: () => req('puzzle.reset', id).then(() => setTimeout(draw, 250)) }, '🔄 Resetar'),
        h('button', { onclick: () => req('puzzle.solve', id).then(() => setTimeout(draw, 250)) }, '✅ Resolver agora'),
        h('button', { onclick: () => app.interaction.select(pcs.map(p => p.id)) }, '🎯 Selecionar peças'),
        h('button', { onclick: () => { const p = (pcs[0] || c).position; app.cameras.focusOn?.(p); } }, '📍 Ir até')));
    }
    async function save() {
      const c = st.entity(id);
      if (!isCtrl(c)) return;
      const d = editor.draft, P = c.puzzle;
      // pista automática acompanha a solução nova (se o mestre não escreveu a dele)
      const roleP = piecesOf(c).filter(p => ['lever', 'plate'].includes(p.interact.role));
      if (d.hint.trim() === defaultHint(P, roleP).trim() || !d.hint.trim()) d.hint = defaultHint({ ...P, solution: d.solution, mode: d.mode, target: d.target ?? P.target }, roleP);
      const ch = { title: d.title, hint: d.hint, onFail: d.onFail, locked: d.locked, effects: d.effects, requires: d.requires, timerSec: P.kind === 'gate' ? 0 : d.timerSec };
      if (P.kind === 'gate') ch.mode = d.mode;
      if (d.fragments.length) ch.fragments = d.fragments;
      if (d.failDamage) ch.failDamage = d.failDamage;
      if (['levers', 'plates', 'statues', 'runes', 'traps'].includes(P.kind)) ch.solution = d.solution;
      if (P.kind === 'levers') ch.mode = d.mode;
      if (P.kind === 'scale') ch.target = d.target;
      if (P.kind === 'statues' && typeof d.target === 'string') ch.target = d.target;
      if (d.start && (P.kind === 'mirrors' || P.kind === 'statues' || P.kind === 'runes')) ch.start = d.start;
      try { await app.socket.request('puzzle.edit', { sceneId: st.viewSceneId, id, changes: ch }); app.toast('🧩 Enigma salvo.', 'ok'); editor.draft = null; setTimeout(draw, 200); } catch (err) { app.toast(err.message, 'error'); }
    }
    if (isWindowOpen(WIN)) closeWindow(WIN);
    openWindow(WIN, { title: '🧩 Enigma', content: body, width: 470, onClose: () => { if (editor?.id === id) editor = null; } });
    draw();
  }
  // atualiza a janela quando o controlador ou uma peça muda (sem perder o rascunho)
  st.on('entity.updated', (sid, e) => {
    if (!editor || !isWindowOpen(WIN) || !e) return;
    if (e.id === editor.id || (isPiece(e) && e.interact.puzzle === editor.id)) { clearTimeout(editor._t); editor._t = setTimeout(() => editor?.draw(), 150); }
  });

  app.puzzles = {
    open: id => openEditor(id),
    list: () => Object.values(st.scene?.entities || {}).filter(isCtrl),
    create: (kind, point, o) => create(kind, point, o),
    reset: id => req('puzzle.reset', id),
    solve: id => req('puzzle.solve', id),
    edit: (id, changes) => app.socket.request('puzzle.edit', { sceneId: st.viewSceneId, id, changes }),
  };
}
