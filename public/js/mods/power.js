// Energia (pacote G) no cliente: app.power, quadro de disjuntores (janela), cilindros de energia, gerador
// e o visual dos aparelhos sem energia (brilho emissivo apagado). O servidor (server/mods/power.js) decide
// o estado: luz/emissor → `off`, prop → `powered`.
//   - o mestre escolhe QUAL cômodo acende: disjuntor por cômodo (ON/OFF) e 🔒 bloqueio por disjuntor
//   - o quadro só funciona com os 2 cilindros (itens kind:'fuse' no inventory do quadro)
//   - sons em 3D (mais perto = mais alto, com oclusão das paredes): disjuntor, encaixe do cilindro, partida e
//     desligamento do gerador, falha sem cilindro e o ronco do gerador em loop enquanto o quadro funciona.
import * as THREE from 'three';
import { h, clear, openWindow, closeWindow, isWindowOpen, prompt } from '../ui/dom.js';
import { playG, loopUrl, warmSounds } from '../build/sounds.js';

const dark = new Map(); // material original → versão sem brilho (compartilhada)
function darkOf(m) {
  let d = dark.get(m);
  if (!d) {
    d = m.clone();
    if (d.emissive) d.emissive = new THREE.Color(0, 0, 0);
    if ('emissiveIntensity' in d) d.emissiveIntensity = 0;
    if (d.emissiveMap) d.emissiveMap = null;
    d.userData = { ...m.userData, shared: true, unpowered: true };
    dark.set(m, d);
  }
  return d;
}
const glows = m => m && !m.isShaderMaterial && m.emissive && (m.emissiveIntensity ?? 1) > 0 && (m.emissive.r + m.emissive.g + m.emissive.b) > 0.02;

/** Liga/desliga o brilho do conteúdo de um objeto. */
function applyPowerVisual(view, on) {
  const c = view.content;
  if (!c) return;
  c.traverse(o => {
    if (!o.isMesh || Array.isArray(o.material)) return;
    if (!on) {
      if (o.userData._pwOrig) return;
      if (!glows(o.material)) return;
      o.userData._pwOrig = o.material;
      o.material = darkOf(o.material);
    } else if (o.userData._pwOrig) {
      o.material = o.userData._pwOrig;
      delete o.userData._pwOrig;
    }
  });
}

const fuseCount = b => (b?.inventory?.items || []).reduce((s, it) => s + (it?.kind === 'fuse' ? (Number(it.qty) || 1) : 0), 0);
const fusesNeeded = b => Math.max(0, Number(b?.interact?.fuses) || 0);
const runningOf = b => b?.interact?.state === 'on' && fuseCount(b) >= fusesNeeded(b);

export function install(app) {
  const st = app.store;
  const ents = () => Object.values(st.scene?.entities || {});
  const breakersOf = cid => ents().filter(e => e.interact?.type === 'breaker' && e.interact.circuits?.[cid]);
  const circuitName = cid => { for (const b of breakersOf(cid)) return b.interact.circuits[cid].name; return cid ? 'Circuito avulso' : null; };
  const generatorOf = b => ents().find(e => e.interact?.type === 'generator' && e.generatorFor === b.id) || null;
  const toastErr = err => app.toast(err?.message || String(err), 'error');
  /** Onde o som do gerador sai: o gerador ligado ao quadro ou o próprio quadro. */
  const soundPos = b => { const g = generatorOf(b); const p = (g || b).position; return [p[0], (p[1] || 0) + (g ? 0.6 : 0), p[2]]; };
  const myToken = target => app.inventory?.actingToken?.(target?.id) || app.cameras.followTarget?.e || app.interaction.selectedEntities().find(e => e.kind === 'token' && st.ownsEntity(e)) || st.myTokens?.()[0] || null;

  app.power = {
    /** Tem energia? (luz: !off; prop: powered !== false) */
    isPowered: e => (e?.kind === 'light' || e?.kind === 'emitter' ? !e.off : e?.powered !== false),
    circuitName,
    devicesOf: cid => ents().filter(e => e.circuit === cid && e.interact?.type !== 'switch'),
    toggleSwitch: id => app.interaction.interactWith(st.entity(id), 'toggle'),
    setCircuit: (breakerId, circuit, on) => app.socket.request('power.set', { sceneId: st.viewSceneId, entityId: breakerId, circuit, on }),
    lockCircuit: (breakerId, circuit, locked) => app.socket.request('power.lock', { sceneId: st.viewSceneId, entityId: breakerId, circuit, locked }),
    setAll: (breakerId, on) => app.socket.request('power.all', { sceneId: st.viewSceneId, entityId: breakerId, on }),
    assign: (ids, circuit, extra = {}) => app.socket.request('power.assign', { sceneId: st.viewSceneId, ids, circuit, ...extra }),
    openBreaker: id => openBreaker(id),
    refresh: () => app.socket.request('power.refresh', { sceneId: st.viewSceneId }),
    fuses: b => ({ have: fuseCount(b), need: fusesNeeded(b) }),
    isRunning: b => runningOf(typeof b === 'string' ? st.entity(b) : b),
    insertFuse: (breakerId, tokenId) => app.socket.request('power.fuse', { sceneId: st.viewSceneId, entityId: breakerId, tokenId, action: 'insert' }),
    removeFuse: (breakerId, tokenId) => app.socket.request('power.fuse', { sceneId: st.viewSceneId, entityId: breakerId, tokenId, action: 'remove' }),
    setFusesNeeded: (breakerId, need) => app.socket.request('power.fuses', { sceneId: st.viewSceneId, entityId: breakerId, need }),
  };
  warmSounds(['breaker-flip', 'gen-start', 'gen-stop', 'gen-fail', 'fuse-insert', 'fuse-remove']);

  // pacote de inventário: cilindro como tipo de item ("usar" = encaixar no quadro mais próximo, no servidor)
  app.inventory?.registerKind?.('fuse', { label: 'Cilindro de energia', icon: '🔋', useLabel: () => 'Encaixar no quadro de luz' });

  // ---------- visual: aparelhos sem energia ficam apagados (inclusive após reconstruir o modelo)
  const applied = new Map(); // id → { content, on }
  let t = 0;
  app.frameHooks.push(dt => {
    t += dt;
    if (t < 0.25) return;
    t = 0;
    for (const v of app.scenes.viewsOf('prop')) {
      const e = v.e;
      if (!e || e.powered === undefined) continue;
      const on = e.powered !== false;
      const prev = applied.get(e.id);
      if (prev && prev.content === v.content && prev.on === on) continue;
      if (!v.content) continue;
      applyPowerVisual(v, on);
      applied.set(e.id, { content: v.content, on });
    }
  });
  st.on('view.scene', () => applied.clear());

  // ---------- sons 3D: disjuntor, cilindro, partida/parada do gerador e o ronco em loop
  const runState = new Map(); // id do quadro → funcionando?
  const seedRun = () => { runState.clear(); for (const e of ents()) if (e.interact?.type === 'breaker') runState.set(e.id, runningOf(e)); };
  st.on('load', seedRun); st.on('view.scene', seedRun);
  // quadro criado depois do carregamento: sem isso a 1ª partida do gerador saía muda (sem estado anterior)
  st.on('entity.created', (sid, e) => { if (e?.interact?.type === 'breaker') runState.set(e.id, runningOf(e)); });
  const loopAt = new Map(); // id do quadro → { since } (só começa depois da partida)
  st.on('entity.updated', (sid, e, ch) => {
    if (sid !== st.viewSceneId || e?.interact?.type !== 'breaker' || !ch) return;
    const keys = Object.keys(ch);
    const pos = soundPos(e);
    if (keys.some(k => /^interact\.circuits\./.test(k)) && !keys.includes('interact.state')) playG(app, 'breaker-flip', { position: [e.position[0], (e.position[1] || 0), e.position[2]], volume: 0.6 });
    if (keys.some(k => k.startsWith('inventory'))) {
      const prevHave = runState.get(e.id + ':f');
      const have = fuseCount(e);
      if (prevHave !== undefined && have !== prevHave) playG(app, have > prevHave ? 'fuse-insert' : 'fuse-remove', { position: e.position });
      runState.set(e.id + ':f', have);
    }
    const was = runState.get(e.id), now = runningOf(e);
    if (was !== undefined && was !== now) {
      if (now) { playG(app, 'gen-start', { position: pos, volume: 1, refDistance: 2.5, maxDistance: 45 }); loopAt.set(e.id, { since: performance.now() + 2600 }); }
      else { playG(app, 'gen-stop', { position: pos, volume: 1, refDistance: 2.5, maxDistance: 45 }); loopAt.delete(e.id); }
    }
    if (keys.includes('interact.state')) playG(app, 'breaker-flip', { position: e.position, volume: 0.7 });
    runState.set(e.id, now);
  });
  st.on('interact', m => {
    const e = st.entity(m.entityId, m.sceneId);
    if (!e || m.sceneId !== st.viewSceneId) return;
    if (e.interact?.type === 'breaker' && m.result === 'nofuse') {
      playG(app, 'gen-fail', { position: soundPos(e), volume: 1, refDistance: 2.5, maxDistance: 40 });
      if (m.by === st.user.id) app.toast(`🔋 O gerador engasga e não pega: faltam cilindros (${fuseCount(e)}/${fusesNeeded(e)}).`, 'info', 5000);
    }
    if (m.by === st.user.id && m.result === 'blocked') app.toast('🔒 O disjuntor deste cômodo está desligado no quadro.', 'info');
  });
  // ronco: loop espacial só para os quadros que funcionam e estão a até 40 m da câmera
  const spots = new Set();
  let lt = 0;
  const cam = new THREE.Vector3();
  app.frameHooks.push(dt => {
    lt += dt;
    if (lt < 0.5) return;
    lt = 0;
    const a = app.audio;
    if (!a?.ctx || a.ctx.state !== 'running') return;
    cam.copy(app.engine.camera.position);
    const want = new Set();
    // V5 (T1): uma passada só pela cena (antes: soundPos → generatorOf varria a cena inteira para CADA quadro de
    // disjuntores — ~1 s de CPU a cada 6 s numa cidade grande com 40 construções)
    const all = ents(), gens = new Map();
    for (const g of all) if (g.interact?.type === 'generator' && g.generatorFor) gens.set(g.generatorFor, g);
    for (const e of all) {
      if (e.interact?.type !== 'breaker' || !runningOf(e) || e.interact.silent) continue;
      const since = loopAt.get(e.id)?.since || 0;
      if (performance.now() < since) continue;
      const gg = gens.get(e.id) || null, q = (gg || e).position;
      const p = [q[0], (q[1] || 0) + (gg ? 0.6 : 0), q[2]];
      if (Math.hypot(p[0] - cam.x, p[2] - cam.z) > 40) continue;
      want.add(e.id);
      const id = 'genloop-' + e.id;
      if (!spots.has(id) || !a._spotStates?.has?.(id)) { a.addSpot(id, { url: loopUrl('gen-loop'), sid: 'gerador.motor', position: p, loop: true, playing: true, volume: gg ? 0.7 : 0.35, refDistance: 1.5, maxDistance: 30, rolloff: 1.3 }); spots.add(id); }
    }
    for (const id of [...spots]) if (!want.has(id.slice(8))) { a.removeSpot(id); spots.delete(id); }
  });
  st.on('view.scene', () => { for (const id of spots) app.audio?.removeSpot(id); spots.clear(); loopAt.clear(); });

  // ---------- quadro de disjuntores
  function openBreaker(id) {
    const wid = 'breaker-' + id;
    const body = h('div.chest-win');
    const render = () => {
      const e = st.entity(id);
      if (!e || e.interact?.type !== 'breaker') { closeWindow(wid); return; }
      clear(body);
      const it = e.interact, gm = st.isGM;
      const canUse = gm || !it.locked;
      const main = it.state === 'on';
      const have = fuseCount(e), need = fusesNeeded(e);
      const run = runningOf(e);
      const gen = generatorOf(e);
      body.append(h('div.panel-toolbar',
        h('button' + (main ? '.primary' : ''), { disabled: !canUse, title: gen ? 'Liga/desliga o gerador' : 'Chave geral', onclick: () => app.interaction.interactWith(e, 'toggle') }, main ? (gen ? '⚡ Gerador LIGADO' : '⚡ Geral LIGADO') : (gen ? '⛔ Gerador DESLIGADO' : '⛔ Geral DESLIGADO')),
        gm ? h('button.mini', { title: 'Jogadores não conseguem mexer no quadro', onclick: () => st.updateEntity(id, { 'interact.locked': !it.locked }) }, it.locked ? '🔒 Trancado' : '🔓 Destrancado') : null,
      ));
      if (!canUse) body.append(h('p.hint', '🔒 O quadro está trancado.'));
      // cilindros
      if (need > 0 || have > 0) {
        const tok = myToken(e);
        const slots = Array.from({ length: Math.max(need, have) }, (_, i) => h('span', { style: { fontSize: '22px', opacity: i < have ? 1 : 0.25, filter: i < have ? '' : 'grayscale(1)' }, title: i < have ? 'Cilindro encaixado' : 'Vazio' }, '🔋'));
        body.append(h('div.form-section', `🔋 Cilindros de energia: ${have}/${need}${have < need ? ' — o quadro NÃO funciona sem eles' : ''}`), h('div.panel-toolbar', ...slots,
          canUse && tok ? h('button.mini', { title: `Encaixar um cilindro do inventário de ${tok.name}`, onclick: () => app.power.insertFuse(id, tok.id).catch(toastErr) }, '➕ Encaixar') : null,
          canUse && tok && have ? h('button.mini', { title: `Tirar um cilindro (vai para ${tok.name})`, onclick: () => app.power.removeFuse(id, tok.id).catch(toastErr) }, '➖ Tirar') : null,
        ));
      }
      body.append(h('div.hint', run ? '🟢 Energia: funcionando' : main ? '🟠 Chave ligada, mas sem energia (cilindros)' : '🔴 Sem energia'));
      const list = Object.entries(it.circuits || {});
      if (!list.length) body.append(h('div.empty', 'Nenhum circuito neste quadro.'));
      else body.append(h('div.form-section', '💡 Cômodos (disjuntores)'));
      for (const [cid, c] of list) {
        const devs = app.power.devicesOf(cid);
        const lit = devs.filter(d => app.power.isPowered(d)).length;
        const blocked = !!c.locked;
        body.append(h('div.chest-item',
          h('span.chest-icon', c.on !== false && run ? '💡' : '🌑'),
          h('div.chest-info', h('b', c.name || cid), h('div.hint', `${devs.length} aparelho(s) · ${lit} com energia${blocked ? ' · 🔒 só o mestre muda' : ''}`)),
          h('button.mini' + (c.on !== false ? '.primary' : ''), { disabled: !canUse || (blocked && !gm), title: 'Disjuntor deste cômodo', onclick: () => app.power.setCircuit(id, cid, c.on === false).catch(toastErr) }, c.on !== false ? 'ON' : 'OFF'),
          gm ? h('button.mini' + (blocked ? '.active' : ''), { title: 'Bloquear: os jogadores não mudam este disjuntor (desligado = o cômodo não acende nem pelo interruptor)', onclick: () => app.power.lockCircuit(id, cid, !blocked).catch(toastErr) }, blocked ? '🔒' : '🔓') : null,
          gm ? h('button.mini', { title: 'Renomear', onclick: async () => { const n = await prompt('Nome do circuito', c.name || ''); if (n) app.socket.request('power.rename', { sceneId: st.viewSceneId, entityId: id, circuit: cid, name: n }).catch(toastErr); } }, '✏️') : null,
        ));
      }
      if (gm) {
        const needIn = h('input', { type: 'number', min: 0, max: 6, value: need, style: { width: '52px' }, onchange: ev => app.power.setFusesNeeded(id, +ev.target.value).catch(toastErr) });
        body.append(h('div.form-section', '🛠️ Mestre'), h('div.panel-toolbar',
          h('button.mini', { onclick: () => app.power.setAll(id, true).catch(toastErr) }, '💡 Ligar todos'),
          h('button.mini', { onclick: () => app.power.setAll(id, false).catch(toastErr) }, '🌑 Desligar todos'),
          h('label', { style: { display: 'flex', gap: '4px', alignItems: 'center', fontSize: '12px' } }, 'Cilindros exigidos', needIn),
        ), h('p.hint', 'Escolha quais cômodos acendem (ON/OFF) e tranque os que os jogadores não podem mudar. Sem os cilindros o gerador não pega. Arraste cilindros do inventário para o quadro, use "Encaixar" ou deixe 🔋 espalhados pelo mapa.'));
      }
    };
    if (isWindowOpen(wid)) { render(); return; }
    const off = () => { st.off('entity.updated', onE); };
    const onE = (sid, e) => { if (e?.id === id || e?.circuit) render(); };
    openWindow(wid, { title: `⚡ ${st.entity(id)?.name || 'Quadro de disjuntores'}`, content: body, width: 400, onClose: off });
    st.on('entity.updated', onE);
    render();
  }

  // duplo clique / E: quadro abre a janela; gerador liga/desliga; cilindro no chão é pego
  const isFuseProp = e => e?.kind === 'prop' && e.interact?.type === 'pickup' && e.interact.item === 'fuse';
  async function pickFuse(e) {
    const tok = myToken(e);
    if (!tok) { app.toast('Você precisa de um personagem na cena.', 'info'); return; }
    try { await app.socket.request('power.takeFuse', { sceneId: st.viewSceneId, entityId: e.id, tokenId: tok.id }); app.audio?.playOneShot('pickup', { position: e.position, volume: 0.7 }); app.toast(`🔋 ${tok.name} pegou um cilindro de energia.`, 'ok'); } catch (err) { toastErr(err); }
  }
  app.defaultActions.push(e => {
    if (e?.kind !== 'prop') return null;
    if (e.interact?.type === 'breaker') return () => openBreaker(e.id);
    if (e.interact?.type === 'generator') return () => app.interaction.interactWith(e, 'toggle');
    if (isFuseProp(e)) return () => pickFuse(e);
    return null;
  });
  app.interactLabelProviders?.push(e => {
    if (e?.kind !== 'prop') return null;
    if (e.interact?.type === 'generator') { const b = st.entity(e.generatorFor); return runningOf(b) ? 'Desligar o gerador' : 'Ligar o gerador'; }
    if (isFuseProp(e)) return 'Pegar o cilindro de energia';
    if (e.interact?.type === 'breaker') { const n = fusesNeeded(e), hv = fuseCount(e); return hv < n ? `Quadro de luz (cilindros ${hv}/${n})` : 'Abrir o quadro de luz'; }
    return null;
  });

  // ---------- menu de contexto
  app.contextMenuProviders.push(({ entity: e }) => {
    if (!e) return null;
    const gm = st.isGM, items = [];
    if (e.kind === 'prop' && e.interact?.type === 'breaker') items.push({ icon: '⚡', label: `Abrir quadro de disjuntores (cilindros ${fuseCount(e)}/${fusesNeeded(e)})`, action: () => openBreaker(e.id) });
    if (e.kind === 'prop' && e.interact?.type === 'generator') {
      const b = st.entity(e.generatorFor);
      items.push({ icon: runningOf(b) ? '⛔' : '⚡', label: runningOf(b) ? 'Desligar o gerador' : 'Ligar o gerador', action: () => app.interaction.interactWith(e, 'toggle') });
      if (b) items.push({ icon: '🔌', label: 'Abrir o quadro deste gerador', action: () => openBreaker(b.id) });
    }
    if (isFuseProp(e)) items.push({ icon: '🔋', label: 'Pegar o cilindro de energia', action: () => pickFuse(e) });
    if (e.kind === 'prop' && e.interact?.type === 'switch') {
      const cid = e.interact.circuit;
      items.push({ icon: e.interact.state === 'on' ? '🌑' : '💡', label: `${e.interact.state === 'on' ? 'Apagar' : 'Acender'} ${cid ? circuitName(cid) || 'o cômodo' : 'luz'}`, action: () => app.interaction.interactWith(e, 'toggle') });
      if (gm) {
        const sel = app.interaction.selectedEntities().filter(x => x.id !== e.id && (x.kind === 'light' || x.kind === 'emitter' || x.kind === 'prop'));
        items.push({ icon: '🔌', label: sel.length ? `Ligar ${sel.length} objeto(s) selecionado(s) a este interruptor` : 'Selecione luzes/aparelhos (Shift+clique) e use este item para ligá-los', disabled: !sel.length, action: () => app.power.assign([e.id, ...sel.map(x => x.id)], cid || ('c-' + e.id)).then(() => app.toast('🔌 Circuito atualizado.', 'ok')).catch(toastErr) });
        items.push({ icon: '🔗', label: `Vínculos… (${e.interact.links?.length || 0})`, action: () => app.openLinks(e.id) });
      }
    }
    if (gm && e.circuit && e.interact?.type !== 'switch' && e.interact?.type !== 'breaker') {
      items.push({ icon: '⚡', label: `Circuito: ${circuitName(e.circuit) || e.circuit} — ${app.power.isPowered(e) ? 'com energia' : 'sem energia'}`, action: () => { const b = breakersOf(e.circuit)[0]; if (b) openBreaker(b.id); } });
      items.push({ icon: '✂️', label: 'Tirar do circuito', action: () => app.power.assign([e.id], e.circuit, { clear: true }) });
    }
    return items.length ? items : null;
  });
}
