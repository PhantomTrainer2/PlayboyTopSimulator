// V9 (A, 1.5d) — sem energia no estabelecimento o ar-condicionado desliga (estado 'off' → som, vento e visual param), religar a energia NÃO o
// religa, ligar sem energia é recusado no servidor (pt-BR) e o interruptor de luz do cômodo NÃO o desliga.
// Gera uma casa moderna de 2 andares com o gerador real (com circuitos e quadro), liga os ar-condicionados e corta a energia por
// disjuntor, quadro geral e (cena antiga) sem `circuit` → pelo groupId do quadro. Aquecedor e portátil solto (sem groupId/circuito) não mudam.
// Uso: reinicie o servidor de teste depois de mexer em server/mods/*.js; cd tools/qa && node run.mjs http://localhost:3400 tests/y9_ac_power.mjs out/y9ac
import { joinGMsys, T2, ev } from './x5_d2_lib.mjs';

export default async ({ page, base, msgs, outDir }) => {
  const out = {};
  await joinGMsys(page, base, 'dnd5e');
  await ev(page, T2);
  out.gen = await ev(page, `
    const G = await import('/js/engine/generators.js');
    const st = window.vtt.store;
    let res = null, acs = [];
    for (let seed = 1; seed <= 60 && acs.length < 3; seed++) {
      res = G.generateHouse({ style: 'modern', material: 'plaster', width: 16, depth: 12, floors: 2, seed, detail: 'full', origin: [0, 0], power: true });
      acs = res.entities.filter(e => e.kind === 'prop' && e.interact?.type === 'climate');
    }
    const ents = structuredClone(res.entities);
    for (let i = 0; i < ents.length; i += 80) await st.createEntities(ents.slice(i, i + 80));
    // aquecedor a óleo e portátil soltos (sem groupId nem circuito), ligados
    await st.createEntities([
      { kind: 'prop', primitive: 'pack:heater-oil', position: [30, 0, 0], name: 'Aquecedor', interact: { type: 'climate', device: 'heater', state: 'on', set: 24, remote: false } },
      { kind: 'prop', primitive: 'pack:ac-portable', position: [32, 0, 0], name: 'Portátil', interact: { type: 'climate', device: 'ac', state: 'on', mode: 'cool', set: 22, remote: false } },
    ]);
    await new Promise(r => setTimeout(r, 1500));
    const all = Object.values(st.scene.entities);
    const A = all.filter(e => e.kind === 'prop' && e.interact?.type === 'climate' && e.groupId === res.groupId);
    const br = all.find(e => e.interact?.type === 'breaker' && e.groupId === res.groupId);
    return { groupId: res.groupId, nEnts: ents.length, acs: A.map(e => ({ id: e.id, circuit: e.circuit, powered: e.powered, state: e.interact.state, group: e.groupId === res.groupId })), breaker: br && { id: br.id, nCircuits: Object.keys(br.interact.circuits).length, state: br.interact.state } };`, 180000);
  const g = out.gen;
  out.geradoComCircuito = g.acs.length >= 3 && g.acs.every(a => a.circuit && a.powered === true && a.group);
  // código antigo: o ar-condicionado gerado não recebe `circuit` → o teste já falha aqui (sem energia não há como cortá-lo por disjuntor)
  if (!out.geradoComCircuito) { out.checks = { gerado: false }; out.pass = false; return out; }

  const steps = await ev(page, `
    const app = window.vtt, st = app.store, sid = st.viewSceneId;
    const { isOn } = await import('/js/temperature/devices.js');
    const E = id => st.scene.entities[id];
    const gid = ${JSON.stringify(g.groupId)}, brId = ${JSON.stringify(g.breaker?.id)};
    const acs = Object.values(st.scene.entities).filter(e => e.kind === 'prop' && e.interact?.type === 'climate' && e.groupId === gid);
    const heater = Object.values(st.scene.entities).find(e => e.primitive === 'pack:heater-oil');
    const port = Object.values(st.scene.entities).find(e => e.primitive === 'pack:ac-portable');
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const req = (t, p) => app.socket.request(t, { sceneId: sid, ...p });
    const snap = () => ({ acs: acs.map(a => ({ id: a.id.slice(-5), c: (E(a.id).circuit || '').split(':').slice(1).join(':') || null, on: E(a.id).interact.state, pw: E(a.id).powered, vis: isOn(E(a.id)) })), heater: E(heater.id).interact.state, port: E(port.id).interact.state });
    const R = {};
    // liga todos (mestre)
    for (const a of acs) await req('temp.device', { id: a.id, on: true });
    await wait(500); R.ligados = snap();
    // 1) interruptor de luz do cômodo do 1º aparelho: NÃO desliga o ar
    const a0 = E(acs[0].id), sw = Object.values(st.scene.entities).find(e => e.interact?.type === 'switch' && e.interact.circuit === a0.circuit);
    R.temInterruptor = !!sw;
    if (sw) { await st.interact(sw.id, 'off'); await wait(500); }
    R.aposInterruptor = { a0: E(a0.id).interact.state, a0pw: E(a0.id).powered, luzes: Object.values(st.scene.entities).filter(e => e.kind === 'light' && e.circuit === a0.circuit).map(l => !!l.off) };
    if (sw) { await st.interact(sw.id, 'on'); await wait(300); }
    // 2) disjuntor do cômodo do 1º aparelho: desliga SÓ os dele (state 'off' + powered false); os outros cômodos seguem
    await req('power.set', { entityId: brId, circuit: a0.circuit, on: false }); await wait(600);
    R.disjuntorOff = snap();
    // ligar sem energia é recusado (temp.device e E / interact)
    try { await req('temp.device', { id: a0.id, on: true }); R.ligarSemEnergia = 'ACEITOU'; } catch (e) { R.ligarSemEnergia = e.message; }
    try { await st.interact(a0.id, 'on'); R.ligarSemEnergiaE = 'ACEITOU'; } catch (e) { R.ligarSemEnergiaE = e.message; }
    // religa o disjuntor: energia volta mas o aparelho continua DESLIGADO
    await req('power.set', { entityId: brId, circuit: a0.circuit, on: true }); await wait(600);
    R.disjuntorOn = snap();
    await req('temp.device', { id: a0.id, on: true }); await wait(300);
    R.religadoPeloUsuario = E(a0.id).interact.state;
    // 3) quadro geral (interact 'off' no quadro): TODOS desligam, aquecedor e portátil não
    for (const a of acs) if (E(a.id).interact.state !== 'on') await req('temp.device', { id: a.id, on: true });
    await wait(300);
    await st.interact(brId, 'off'); await wait(700);
    R.geralOff = snap();
    try { await req('temp.device', { id: acs[1].id, on: true }); R.ligarSemEnergiaGeral = 'ACEITOU'; } catch (e) { R.ligarSemEnergiaGeral = e.message; }
    await st.interact(brId, 'on'); await wait(700);
    R.geralOn = snap();
    // 4) cena antiga: um aparelho sem circuito (mas do mesmo groupId) segue o quadro geral
    const legacy = acs[acs.length - 1];
    await st.updateEntities([{ id: legacy.id, changes: { circuit: null, powered: null } }]); await wait(500);
    R.legadoAntes = { circuit: E(legacy.id).circuit ?? null, powered: E(legacy.id).powered ?? null };
    await req('temp.device', { id: legacy.id, on: true }); await wait(300);
    await st.interact(brId, 'off'); await wait(700);
    R.legadoGeralOff = { state: E(legacy.id).interact.state, powered: E(legacy.id).powered };
    try { await req('temp.device', { id: legacy.id, on: true }); R.legadoLigarSemEnergia = 'ACEITOU'; } catch (e) { R.legadoLigarSemEnergia = e.message; }
    await st.interact(brId, 'on'); await wait(700);
    R.legadoGeralOn = { state: E(legacy.id).interact.state, powered: E(legacy.id).powered };
    return R;`, 180000);
  out.steps = steps;
  const S = steps;
  const on = a => a.on === 'on', off = a => a.on === 'off';
  const a0id = g.acs[0].id.slice(-5), a0c = g.acs[0].circuit.split(':').slice(1).join(':');
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  out.checks = {
    gerado: out.geradoComCircuito,
    ligouTodos: S.ligados.acs.every(on) && S.ligados.acs.every(a => a.vis) && S.ligados.heater === 'on' && S.ligados.port === 'on',
    interruptorNaoDesliga: S.temInterruptor && S.aposInterruptor.a0 === 'on' && S.aposInterruptor.a0pw !== false && S.aposInterruptor.luzes.length > 0 && S.aposInterruptor.luzes.every(Boolean),
    disjuntorSoOCodigo: S.disjuntorOff.acs.filter(a => a.c === a0c).every(a => off(a) && a.pw === false && !a.vis) && S.disjuntorOff.acs.filter(a => a.c !== a0c).every(on),
    recusaPtBR: /Sem energia/.test(S.ligarSemEnergia) && /Sem energia/.test(S.ligarSemEnergiaE),
    religaFicaDesligado: S.disjuntorOn.acs.filter(a => a.c === a0c).every(a => off(a) && a.pw === true),
    usuarioReliga: S.religadoPeloUsuario === 'on',
    geralDesligaTodos: S.geralOff.acs.every(a => off(a) && a.pw === false && !a.vis) && /Sem energia/.test(S.ligarSemEnergiaGeral),
    geralOnFicaOff: S.geralOn.acs.every(a => off(a) && a.pw === true),
    aquecedorEPortatilIntactos: S.geralOff.heater === 'on' && S.geralOff.port === 'on',
    legado: S.legadoAntes.circuit === null && S.legadoGeralOff.state === 'off' && S.legadoGeralOff.powered === false && /Sem energia/.test(S.legadoLigarSemEnergia) && S.legadoGeralOn.state === 'off' && S.legadoGeralOn.powered === true,
  };
  out.pass = Object.values(out.checks).every(Boolean) && out.errors.length === 0;
  return out;
};
