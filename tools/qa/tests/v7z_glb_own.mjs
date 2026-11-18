// V7 (item 46, pedido Z): regras de posse dos modelos 3D e ciclo de vida do arquivo.
//  (6) jogadora com ficha só usa modelo importado NESTA mesa: criar token, mudar token (chave com ponto e aninhada)
//      e mudar tokenMedia da ficha. A mesa B tem um modelo com outros bytes que só existe lá.
//  (1) remover o modelo da mesa: tokens e fichas que o usavam voltam ao procedural (servidor, para todos); o arquivo
//      só sai do disco quando nenhuma mesa o referencia (a mesa B ainda tem o mesmo arquivo: fica).
//  (1b) token órfão (modelo que não existe mais): o cliente mostra o boneco procedural, sem bloco cinza.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { joinAsGM, joinAsPlayer, mainEval } from '../lib.mjs';
import { ev, sleep } from './v5k_lib.mjs';

const FX = fileURLToPath(new URL('../fixtures/', import.meta.url));

/** GLB mínimo com um texto de geração: cada variante tem outro hash (outro arquivo no servidor). */
function tinyGlb(tag) {
  const jsonBuf = Buffer.from(JSON.stringify({ asset: { version: '2.0', generator: 'v7z-own-' + tag }, scene: 0, scenes: [{ nodes: [] }] }));
  const pad = (4 - (jsonBuf.length % 4)) % 4;
  const chunk = Buffer.concat([jsonBuf, Buffer.alloc(pad, 0x20)]);
  const head = Buffer.alloc(20);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + chunk.length, 8);
  head.writeUInt32LE(chunk.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
  return Buffer.concat([head, chunk]);
}

export default async ({ page, browser, base, msgs }) => {
  const out = {};
  // mesa A (a da teste) e mesa B (outro contexto: outro mestre, outra sessão)
  const roomA = await joinAsGM(page, base, 'Mestre A');
  const gmA = await ev(page, 'return window.vtt.session;');
  const ctxB = await browser.newContext({ viewport: { width: 1300, height: 850 } });
  const pB = await ctxB.newPage();
  pB.on('dialog', d => { if (d.type() === 'beforeunload') d.accept().catch(() => { }); });
  const roomB = await joinAsGM(pB, base, 'Mestre B');
  const gmB = await ev(pB, 'return window.vtt.session;');

  const upload = async (sess, room, body, name) => {
    const r = await fetch(`${base}/api/rooms/${room}/models?name=${encodeURIComponent(name)}`, {
      method: 'POST', headers: { 'x-session': sess, 'content-type': 'model/gltf-binary' }, body,
    });
    const j = await r.json().catch(() => ({}));
    return { status: r.status, url: j.url || null, id: j.id || null, error: j.error || null };
  };
  const heavy = fs.readFileSync(path.join(FX, 'heavy.glb'));          // só na mesa B (outros bytes da mesa A)
  const figure = fs.readFileSync(path.join(FX, 'figure.glb'));        // só na mesa A
  const cross = tinyGlb('cross-' + Date.now());                       // na mesa A e na mesa B: mesmo arquivo
  out.upB = (await upload(gmB, roomB, heavy, 'pesado-b.glb')).status;
  out.upA = (await upload(gmA, roomA, figure, 'figure.glb')).status;
  const crossA = await upload(gmA, roomA, cross, 'cruzado.glb');
  const crossB = await upload(gmB, roomB, cross, 'cruzado.glb');
  out.crossSameUrl = crossA.url === crossB.url;
  await sleep(1500); // broadcast dos assets às duas mesas
  const heavyUrl = await ev(pB, `return window.vtt.store.state.assets.find(x => x.folder === 'Modelos 3D' && x.name === 'pesado-b.glb')?.url || null;`);
  const figUrl = await ev(page, `return window.vtt.store.state.assets.find(x => x.folder === 'Modelos 3D' && x.name === 'figure.glb')?.url || null;`);
  out.heavyUrl = heavyUrl;
  out.figUrl = figUrl;
  // ---- (6) jogadora com ficha, na mesa A
  const scene = await ev(page, 'return window.vtt.store.viewSceneId;');
  const P = await joinAsPlayer(browser, base, roomA, 'Jogadora', msgs);
  await sleep(2000);
  const pEval = async code => { const r = await mainEval(P.page, code, 60000); if (!r.ok) throw new Error(r.e); return r.r; };
  const req = (type, payload) => `try { const r = await window.vtt.socket.request(${JSON.stringify(type)}, ${JSON.stringify(payload)}); return { ok: true, r: r ?? null }; } catch (e) { return { ok: false, e: String(e && e.message || e) }; }`;
  const ficha = await pEval(req('actor.create', { actor: { name: 'Jogadora QA', type: 'character' } }));
  out.fichaOk = ficha.ok;
  const aid = ficha.r?.id;
  const tokRaw = (media, extra = {}) => ({ kind: 'token', name: 'Jog QA', actorId: aid, position: [1, 0, 1], size: [0.5, 1.7], media, ...extra });
  out.ownCreate = await pEval(req('entity.create', { sceneId: scene, entity: tokRaw({ type: 'model', url: figUrl, name: 'figure.glb' }) }));
  out.foreignCreate = await pEval(req('entity.create', { sceneId: scene, entity: tokRaw({ type: 'model', url: heavyUrl, name: 'pesado-b.glb' }) }));
  const tid = out.ownCreate.r?.ids?.[0] || null;
  out.foreignDotted = await pEval(req('entity.update', { sceneId: scene, id: tid, changes: { 'media.type': 'model', 'media.url': heavyUrl } }));
  out.foreignNested = await pEval(req('entity.update', { sceneId: scene, id: tid, changes: { media: { type: 'model', url: heavyUrl, name: 'pesado-b.glb' } } }));
  out.ownUpdate = await pEval(req('entity.update', { sceneId: scene, id: tid, changes: { media: { type: 'model', url: figUrl, name: 'figure.glb' } } }));
  out.foreignActorDotted = await pEval(req('actor.update', { id: aid, changes: { 'tokenMedia.type': 'model', 'tokenMedia.url': heavyUrl } }));
  out.foreignActorNested = await pEval(req('actor.update', { id: aid, changes: { tokenMedia: { type: 'model', url: heavyUrl } } }));
  out.ownActor = await pEval(req('actor.update', { id: aid, changes: { tokenMedia: { type: 'model', url: figUrl, name: 'figure.glb' } } }));
  // o servidor não aceitou o modelo de outra mesa: a ficha continua com o que estava (não tem modelo estrangeiro)
  out.actorTokenMediaAfter = await pEval(`return window.vtt.store.state.actors?.['${aid}']?.tokenMedia?.url || null;`);

  // ---- (1) o mestre remove o modelo cruzado (mesmo arquivo nas duas mesas): o arquivo fica (mesa B usa)
  const T2 = await ev(page, `const { createEntity } = await import('/js/shared/entities.js');
    const r = await window.vtt.socket.request('entity.create', { sceneId: window.vtt.store.viewSceneId, entity: { kind: 'token', name: 'Doll QA', position: [-2, 0, 2], size: [0.5, 1.7], media: { type: 'doll', recipe: {} } } });
    return r.ids[0];`);
  out.t2 = T2;
  // aplica o modelo cruzado ao token procedural: o procedural anterior fica guardado em media.fallback
  await ev(page, `const a = window.vtt.store.state.assets.find(x => x.folder === 'Modelos 3D' && x.name === 'cruzado.glb'); await window.vtt.glbImport.apply(a, { tokenId: ${JSON.stringify(T2)} }); await new Promise(r => setTimeout(r, 800)); return 1;`);
  out.t2Fallback = await ev(page, `return window.vtt.store.state.scenes[window.vtt.store.viewSceneId].entities[${JSON.stringify(T2)}].media?.fallback || null;`);
  const crossUrl = crossA.url;
  const remove = async (name) => ev(page, `const a = window.vtt.store.state.assets.find(x => x.folder === 'Modelos 3D' && x.name === ${JSON.stringify(name)}); await window.vtt.socket.request('asset.delete', { id: a.id }); await new Promise(r => setTimeout(r, 1200)); return 1;`);
  await remove('cruzado.glb');
  out.t2AfterRemoveGM = await ev(page, `return window.vtt.store.state.scenes[window.vtt.store.viewSceneId].entities[${JSON.stringify(T2)}].media || null;`);
  out.t2AfterRemovePlayer = await pEval(`return window.vtt.store.state.scenes[window.vtt.store.viewSceneId].entities[${JSON.stringify(T2)}]?.media || null;`);
  out.fileKeptWhileMesaB = (await fetch(base + crossUrl)).status;           // 200: a mesa B ainda usa o arquivo
  // mesa B remove o mesmo arquivo: agora ninguém usa → sai do disco
  await ev(pB, `const a = window.vtt.store.state.assets.find(x => x.folder === 'Modelos 3D' && x.name === 'cruzado.glb'); await window.vtt.socket.request('asset.delete', { id: a.id }); await new Promise(r => setTimeout(r, 1200)); return 1;`);
  out.fileGoneAfterBoth = (await fetch(base + crossUrl)).status;           // 404

  // ---- (1b) token órfão (o modelo não existe mais): o cliente mostra o boneco, não o bloco cinza
  const T3 = await ev(page, `const r = await window.vtt.socket.request('entity.create', { sceneId: window.vtt.store.viewSceneId, entity: { kind: 'token', name: 'Orfao QA', position: [3, 0, 3], size: [0.5, 1.7], media: { type: 'model', url: '/assets/000000000000000000000000.glb', name: 'sumido.glb', fallback: { type: 'doll', recipe: {} } } } }); return r.ids[0];`);
  out.t3 = T3;
  out.orphanView = await ev(page, `for (let i = 0; i < 120; i++) { const v = window.vtt.scenes.views.get(${JSON.stringify(T3)}); if (v?.custom?.isDoll) return { doll: true, model: !!v.model }; await new Promise(r => setTimeout(r, 200)); } const v = window.vtt.scenes.views.get(${JSON.stringify(T3)}); return { doll: !!v?.custom?.isDoll, model: !!v?.model };`, 60000);

  // o servidor não permite jogadora em outro token com modelo: nada de pageerror
  out.errors = msgs.filter(m => /pageerror/i.test(m) && !/AudioContext/i.test(m)).slice(0, 6);
  const denied = r => r && r.ok === false;
  out.pass = out.upB === 200 && out.upA === 200 && out.crossSameUrl && out.fichaOk && !!aid && !!tid
    && out.ownCreate.ok && denied(out.foreignCreate) && /só usa modelo/i.test(out.foreignCreate.e || '')
    && denied(out.foreignDotted) && denied(out.foreignNested) && out.ownUpdate.ok
    && denied(out.foreignActorDotted) && /só usa modelo/i.test(out.foreignActorDotted.e || '') && denied(out.foreignActorNested) && out.ownActor.ok
    && out.t2Fallback?.type === 'doll'
    && out.t2AfterRemoveGM?.type === 'doll' && out.t2AfterRemovePlayer?.type === 'doll'
    && out.fileKeptWhileMesaB === 200 && out.fileGoneAfterBoth === 404
    && out.orphanView?.doll === true && out.orphanView?.model === false && !out.errors.length;
  return out;
};
