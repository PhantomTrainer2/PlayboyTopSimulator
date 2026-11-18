// V7 Z (servidor quente): equivalência do índice de tokens (server/mods/invlink.js, tokensOf) com a varredura antiga.
// Node puro. Carrega o módulo real invlink.js com ganchos de mentira e compara, a cada operação aleatória numa sala
// grande gerada (3 cenas, ~16,5 mil entidades), o resultado de tokensOf com a varredura original (cópia abaixo).
// Operações: criar token (entity.create), criar token por outro mod (markTokens), apagar token direto, mover token de
// cena (apagar de uma e pôr em outra), trocar o personagem do token (relink), trocar o objeto `entities` de uma cena,
// criar e apagar cena. Também mede o tempo da 1ª chamada (monta o índice) e das seguintes (com o índice).
// node tools/qa/tests/v7z_hot_equiv.mjs  → JSON com pass, checks e tempos.
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import { seedRoom, ROOT } from './v7z_hot_lib.mjs';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const DATA = path.join(here, '..', 'out', 'v7z_hot', 'data-equiv');

/** Varredura ORIGINAL de tokensOf (server/mods/invlink.js antes da mudança): referência. */
function naiveTokensOf(room, actorId) {
  const out = [];
  for (const [sid, sc] of Object.entries(room.state.scenes || {})) {
    const ents = sc?.entities;
    if (!ents) continue;
    for (const id in ents) { const e = ents[id]; if (e && e.kind === 'token' && e.actorId === actorId) out.push([sid, e]); }
  }
  return out;
}

/** Carrega o invlink.js real com ganchos de mentira. Devolve api.invLink (tokensOf, markTokens) e os ganchos. */
async function loadInvlink(room) {
  const handlers = {};
  const entityChangeHooks = [], actorChangeHooks = [], messageGuards = [], roomOpenHooks = [];
  handlers['entity.create'] = (client, r, msg) => {
    const sc = r.state.scenes[msg.sceneId];
    const ids = [];
    for (const raw of msg.entities || [msg.entity]) { const e = { ...raw, id: raw.id || 'n' + Math.random().toString(36).slice(2, 10) }; sc.entities[e.id] = e; ids.push(e.id); }
    return { ids };
  };
  const api = {
    handlers, isGM: () => true, ownsEntity: () => true,
    applyEntityChanges: (client, r, sid, e, changes) => { Object.assign(e, changes); for (const h of entityChangeHooks) h(client, r, sid, e, changes); },
    sendActorChange: () => { }, scheduleSave: () => { }, newId: p => p + Math.random().toString(36).slice(2, 8), clone: x => JSON.parse(JSON.stringify(x)),
    entityChangeHooks, actorChangeHooks, messageGuards, roomOpenHooks, postSystem: () => { },
  };
  const { register } = await import(url.pathToFileURL(path.join(ROOT, 'server/mods/invlink.js')).href);
  register(api);
  // a migração roda ao abrir a sala (ganho de roomOpenHooks); aqui basta chamar uma vez, como o servidor faz
  for (const f of roomOpenHooks) f(room);
  return { invLink: api.invLink, handlers, entityChangeHooks };
}

const same = (a, b) => a.length === b.length && a.every((x, i) => x[0] === b[i][0] && x[1] === b[i][1]);

async function checkRoom(seed, mode, ops) {
  const info = await seedRoom(DATA, { seed, mode });
  const room = { state: JSON.parse(fs.readFileSync(info.file, 'utf8')) };
  // o servidor compara identidade de objetos: carregamos a sala como um único grafo (room.state.scenes[...] vivos)
  const L = await loadInvlink(room);
  const actorIds = Object.keys(room.state.actors);
  const checks = { ok: 0, bad: 0, firstMs: null, nextMs: [], firstOfEachMs: [] };
  const retired = []; // objetos `entities` de cenas trocadas ou apagadas: tokensIn deve dar null
  const compare = label => {
    const probe = [...actorIds.slice(0, 40), actorIds[actorIds.length - 1], 'inexistente'];
    for (const a of probe) {
      const t0 = process.hrtime.bigint();
      const got = L.invLink.tokensOf(room, a);
      const dt = Number(process.hrtime.bigint() - t0) / 1e6;
      if (checks.firstMs === null) checks.firstMs = +dt.toFixed(2); else checks.nextMs.push(dt);
      const want = naiveTokensOf(room, a);
      if (same(got, want)) checks.ok++; else { checks.bad++; if (checks.bad < 4) console.error('DIFERENTE', label, a, got.length, want.length); }
    }
    // tokensIn(objeto entities) = tokens da cena, na ordem da varredura; objeto que não é de cena da sala = null
    const current = new Set(Object.values(room.state.scenes).map(sc => sc.entities));
    for (const sc of Object.values(room.state.scenes)) {
      const got2 = L.invLink.tokensIn(sc.entities);
      const want2 = Object.values(sc.entities).filter(e => e && e.kind === 'token');
      if (got2 === null || got2.length !== want2.length || !got2.every((e, i) => e === want2[i])) { checks.bad++; if (checks.bad < 4) console.error('tokensIn DIFERENTE', label, got2 && got2.length, want2.length); }
      else checks.ok++;
    }
    for (const r of retired) { if (current.has(r)) continue; if (L.invLink.tokensIn(r) === null) checks.ok++; else { checks.bad++; console.error('tokensIn de cena apagada/trocada deveria ser null', label); } }
  };
  compare('inicio');
  let rnd = seed * 7919 + 1; const R = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647);
  const sids = () => Object.keys(room.state.scenes);
  const pickScene = () => { const s = sids(); return s[Math.floor(R() * s.length)]; };
  const tokensIn = sid => Object.values(room.state.scenes[sid].entities).filter(e => e.kind === 'token');
  const anyToken = () => { const s = pickScene(); const t = tokensIn(s); return t.length ? { sid: s, t: t[Math.floor(R() * t.length)] } : null; };
  for (let i = 0; i < ops; i++) {
    const k = Math.floor(R() * 9);
    const label = 'op' + i + ':' + k;
    if (k === 0) { // criar token pelo entity.create (o gancho marca o índice)
      const sid = pickScene();
      L.handlers['entity.create'](null, room, { sceneId: sid, entities: [{ kind: 'token', name: 'novo', actorId: actorIds[Math.floor(R() * actorIds.length)], position: [0, 0, 0], inventory: { items: [] } }] });
    } else if (k === 1) { // token criado por outro mod, sem passar pelo entity.create (actions/water chamam markTokens)
      const sid = pickScene();
      const e = { kind: 'token', id: 'm' + i + Math.random().toString(36).slice(2, 6), name: 'mod', actorId: actorIds[Math.floor(R() * actorIds.length)], position: [0, 0, 0] };
      room.state.scenes[sid].entities[e.id] = e;
      L.invLink.markTokens(room);
    } else if (k === 2) { // apagar um token direto (sem gancho: a conferência da entrada pega)
      const x = anyToken(); if (x) delete room.state.scenes[x.sid].entities[x.t.id];
    } else if (k === 3) { // mover token de cena (apagar de uma, pôr na outra; o gancho não conta: a conferência pega)
      const x = anyToken();
      if (x && sids().length > 1) { const other = sids().find(s => s !== x.sid); delete room.state.scenes[x.sid].entities[x.t.id]; room.state.scenes[other].entities[x.t.id] = x.t; }
    } else if (k === 4) { // trocar o personagem do token (relink): o gancho de entidade é quem avisa
      const x = anyToken();
      if (x) { const old = x.t.actorId; x.t.actorId = actorIds[Math.floor(R() * actorIds.length)]; L.entityChangeHooks.forEach(h => h({}, room, x.sid, x.t, { actorId: x.t.actorId })); if (old === 'nunca') console.error(); }
    } else if (k === 5) { // trocar o objeto `entities` de uma cena (import): identidade muda
      const sid = pickScene();
      retired.push(room.state.scenes[sid].entities);
      room.state.scenes[sid].entities = { ...room.state.scenes[sid].entities };
    } else if (k === 6) { // criar cena vazia
      const id = 'sc' + i; room.state.scenes[id] = { id, name: 'nova', entities: {} };
    } else if (k === 7) { // apagar uma cena (se não for a única)
      const s = sids(); if (s.length > 2) { retired.push(room.state.scenes[s[s.length - 1]].entities); delete room.state.scenes[s[s.length - 1]]; }
    } else { // mudar a cena de um token por troca de ids (sem alterar o conjunto de tokens)
      const x = anyToken(); if (x) { x.t.position = [x.t.position[0] + 1, 0, x.t.position[2]]; }
    }
    compare(label);
  }
  checks.nextMs = stats(checks.nextMs);
  return { seed, mode, counts: info.counts.total, ops, ...checks };
}

function stats(xs) { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const q = p => s[Math.min(s.length - 1, Math.floor(p * s.length))]; return { n: s.length, p50: +q(0.5).toFixed(3), p90: +q(0.9).toFixed(3), max: +s[s.length - 1].toFixed(3) }; }

const runs = [];
runs.push(await checkRoom(4, 'old', 60));
runs.push(await checkRoom(4, 'linked', 60));
runs.push(await checkRoom(11, 'old', 60));
runs.push(await checkRoom(23, 'linked', 60));
const totalBad = runs.reduce((a, r) => a + r.bad, 0);
const out = { pass: totalBad === 0 && runs.every(r => r.ok > 0), totalBad, runs };
fs.writeFileSync(path.join(here, '..', 'out', 'v7z_hot', 'equiv.json'), JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
