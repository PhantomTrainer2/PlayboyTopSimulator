// V8 (C3) — leito ESCAVADO de verdade: baixa o relevo (heightfield do terreno) dentro do contorno de uma água funda
// (lago, rio, pântano) com o mesmo perfil de margem do leito virtual (rampa suave + ruído do fundo), sincronizado pelos
// blocos do terreno (iguais aos do pincel). O terreno passa a SER o fundo: o recorte por shader e a bacia virtual desligam
// para essa água (water/basin.js isCarved) e tokens/objetos/veículos medem o chão pelo relevo real.
//  - app.water.carve(id, { auto?, quiet? }) → { ok, reason?, cells } · só o mestre.
//  - O intervalo de altura do terreno cresce quando o fundo passaria do piso (maxHeight; BASE_H fixa y ≈ 0,01): o relevo
//    existente é reamostrado sem mudar em metros (resampleTerrain/commitResample, igual à ferramenta de plataforma).
//  - A água ganha `carved: { sig, tid }`; mexer na água depois (mover/redimensionar) refaz a escavação sozinho (só o mestre que mexeu).
//  - P13: o terreno guarda o estado de antes de cada escavação (`carveBase.<id>` na entidade do terreno): refazer a escavação
//    (encolher/mover) e APAGAR a água devolvem o relevo, a pintura e a grama de antes fora da nova forma (sem buraco).
import { waterShape, waterKind } from '../engine/water.js';
import { carveMinY, maxHeightFor, resampleTerrain, commitResample, waterWorldBox } from '../engine/terrain.js';
import { carveSig, isCarved, holeOn } from './basin.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));

export function installCarve(app) {
  const st = app.store;
  const running = new Set();

  /** Motivo (texto) de a água não poder ser escavada, ou null. */
  function whyNot(e) {
    if (!e || e.kind !== 'water') return 'Isso não é uma água.';
    if (e.infinite || waterShape(e) === 'ocean') return 'O oceano infinito não é escavado (o leito dele é virtual).';
    if (!(Number(e.depth) > 0.05)) return 'Água rasa (profundidade 0): nada a escavar.';
    if (waterKind(e) === 'pool') return 'Piscinas têm paredes de azulejo (bacia própria): não escavam o terreno.';
    if (e.hole === false) return 'Esta água está com "Ver o fundo real" desligado.';
    return null;
  }

  function terrainFor(e) {
    const box = waterWorldBox(e);
    if (!box) return null;
    const list = app.scenes.viewsOf('terrain').filter(v => v.heights && Number.isFinite(v.minX) && v.root?.visible !== false);
    const eps = 0.01;
    return list.find(v => box[0] >= v.minX - eps && box[1] >= v.minZ - eps && box[2] <= v.minX + v.size + eps && box[3] <= v.minZ + v.size + eps) || null;
  }

  async function carve(id, { auto = false, quiet = false, noHist = false } = {}) {
    const say = (m, k = 'info') => { if (!quiet) app.toast?.(m, k, 5000); };
    const sid0 = st.viewSceneId;
    const upd = (eid, ch) => noHist ? st.socket.request('entity.update', { sceneId: sid0, id: eid, changes: ch }) : st.updateEntity(eid, ch);
    const fail = (reason, kind = 'info') => { say(reason, kind); return { ok: false, reason }; };
    if (!st.isGM) return { ok: false, reason: 'Apenas o mestre escava.' };
    if (running.has(id)) return { ok: false, reason: 'Já escavando.' };
    let e = st.entity(id);
    const why = whyNot(e);
    if (why) return fail(auto ? why : why);
    let tv = terrainFor(e);
    if (!tv) return fail(auto ? 'Sem terreno sob esta água: o fundo continua virtual.' : 'Não há terreno cobrindo toda a água: amplie o terreno (📐 Área) ou mova a água, e escave de novo.', 'error');
    running.add(id);
    try {
      const tid = tv.e.id;
      // 1) intervalo de altura: o fundo não pode ficar abaixo do piso do terreno
      const minY = carveMinY(e);
      if (minY < tv.hOffset + 0.04) {
        const mh = maxHeightFor(minY, Number(tv.e.maxHeight) || 3);
        const r = resampleTerrain(tv, { minX: tv.minX, minZ: tv.minZ, size: tv.size, res: tv.res, maxHeight: mh });
        await commitResample(app, tv, r);
        for (let i = 0; i < 160; i++) { // espera a malha refazer na nova faixa
          const nv = app.scenes.viewsOf('terrain').find(v => v.e?.id === tid);
          if (nv && nv !== tv && nv.hOffset <= minY + 0.02) { tv = nv; break; }
          if (nv && nv.hOffset <= minY + 0.02) { tv = nv; break; }
          await sleep(50);
        }
        tv = app.scenes.viewsOf('terrain').find(v => v.e?.id === tid) || tv;
        if (tv.hOffset > minY + 0.02) return fail('O terreno não aceitou a nova altura máxima.', 'error');
      }
      // 2) baixa o relevo e envia os blocos
      e = st.entity(id) || e;
      const keys = tv.carveWater(e);
      const base = tv.takeCarveBase(); // P13: estado de antes (para devolver ao encolher/apagar) vai na mesma mensagem dos blocos
      if (keys.size || Object.keys(base).length) {
        const changes = { ...tv.encodeTiles([...keys]), ...base };
        await upd(tid, changes);
      }
      // 3) marca a água como escavada (assinatura da geometria: mexer depois sem escavar volta ao modo antigo)
      await upd(id, { carved: { sig: carveSig(e), tid, t: Date.now() } });
      const cells = tv._lastCarve?.n || 0;
      say(`⛏ Leito escavado (${cells} pontos do terreno, até ${(Number(e.depth) || 0).toFixed(1)} m de fundo).`, 'ok');
      return { ok: true, cells, tiles: keys.size, hOffset: tv.hOffset };
    } catch (err) {
      say('Escavar: ' + (err?.message || err), 'error');
      return { ok: false, reason: String(err?.message || err) };
    } finally { running.delete(id); }
  }

  /** Escava sozinho quando a água é "funda de verdade" (criação por preset/menu/ferramenta). */
  async function autoCarve(id) {
    if (!st.isGM || app.water?.options?.autoCarve === false) return null;
    await sleep(500); // a entidade e o terreno já chegaram
    const e = st.entity(id);
    if (!e || whyNot(e) || !holeOn(e) || !terrainFor(e)) return null;
    return carve(id, { auto: true, quiet: true });
  }

  // redimensionou/moveu uma água escavada: escava de novo (só o mestre que mexeu; espera o mestre parar de arrastar)
  const timers = new Map();
  st.on('entity.updated', (sid, e, ch, msg) => {
    if (e?.kind !== 'water' || !st.isGM || !e.carved || !ch || (msg && msg.by && msg.by !== st.user.id)) return;
    if (Object.keys(ch).every(k => k === 'carved' || k.startsWith('carved.'))) return;
    if (isCarved(e)) return;
    clearTimeout(timers.get(e.id));
    timers.set(e.id, setTimeout(() => {
      timers.delete(e.id);
      const cur = st.entity(e.id);
      if (cur?.carved && !isCarved(cur) && app.water?.options?.autoCarve !== false) carve(e.id, { auto: true, quiet: true });
    }, 900));
  });

  // P13: apagou a água escavada → o terreno volta ao que era (só o mestre; sem estado guardado, mapas antigos, o leito fica como estava)
  st.on('entity.deleted', (sid, ids, removed) => {
    if (!st.isGM || sid !== st.viewSceneId) return;
    for (const w of removed || []) {
      if (w?.kind !== 'water' || !w.carved) continue;
      clearTimeout(timers.get(w.id)); timers.delete(w.id);
      const tv = app.scenes.viewsOf('terrain').find(v => v.e?.id === w.carved.tid && v.heights) || terrainFor(w);
      if (!tv?.hasCarveBase?.(w.id)) continue;
      const keys = tv.uncarveWater(w.id);
      const changes = { ...tv.encodeTiles([...keys]), ...tv.takeCarveBase() };
      // fora do histórico: Ctrl+Z da exclusão é 1 passo só (a água volta e o handler abaixo escava de novo)
      if (Object.keys(changes).length) st.socket.request('entity.update', { sceneId: sid, id: tv.e.id, changes }).catch(() => { });
    }
  });
  // P13: desfazer a exclusão recria a água já marcada como escavada, mas o terreno foi devolvido: escava de novo
  st.on('entity.created', (sid, e) => {
    if (e?.kind !== 'water' || !st.isGM || sid !== st.viewSceneId || !isCarved(e)) return;
    setTimeout(() => {
      const cur = st.entity(e.id);
      if (!cur || !isCarved(cur) || app.water?.options?.autoCarve === false) return;
      const tv = terrainFor(cur);
      // noHist: a nova escavação não entra no histórico (senão apagaria o "refazer" logo após o Ctrl+Z)
      if (tv && !tv.hasCarveBase?.(cur.id) && !running.has(cur.id)) carve(cur.id, { auto: true, quiet: true, noHist: true });
    }, 800);
  });

  return { carve, autoCarve, whyNot, terrainFor, isCarved };
}
