// V7 (item 46, pedido Z): regras do SERVIDOR para modelos 3D. Envio direto (fetch) com a sessão do mestre e da
// jogadora: recusa arquivo inválido (cabeçalho, recurso externo), arquivo grande (>25 MB), tipo de conteúdo errado,
// jogadora (não-mestre), mais de 10 modelos por mesa; aceita um GLB pesado (115 mil triângulos); nome sanitizado.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { joinAsGM, joinAsPlayer, mainEval } from '../lib.mjs';
import { ev } from './v5k_lib.mjs';

const FX = fileURLToPath(new URL('../fixtures/', import.meta.url));

/** GLB mínimo (sem malha) com um texto de geração: cada variante tem outro hash. */
function tinyGlb(tag) {
  const jsonBuf = Buffer.from(JSON.stringify({ asset: { version: '2.0', generator: 'v7z-' + tag }, scene: 0, scenes: [{ nodes: [] }] }));
  const pad = (4 - (jsonBuf.length % 4)) % 4;
  const chunk = Buffer.concat([jsonBuf, Buffer.alloc(pad, 0x20)]);
  const head = Buffer.alloc(20);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + chunk.length, 8);
  head.writeUInt32LE(chunk.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
  return Buffer.concat([head, chunk]);
}

export default async ({ page, browser, base, msgs }) => {
  const out = {};
  const roomId = await joinAsGM(page, base);
  const gmSess = await ev(page, 'return window.vtt.session;');
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  const plSess = (await mainEval(P.page, 'return window.vtt.session;')).r;

  const post = async (sess, body, name, ct = 'model/gltf-binary', extraQ = '') => {
    const r = await fetch(`${base}/api/rooms/${roomId}/models?name=${encodeURIComponent(name)}${extraQ}`, {
      method: 'POST', headers: { 'x-session': sess || '', 'content-type': ct }, body,
    });
    let j = null;
    try { j = await r.json(); } catch { j = null; }
    return { status: r.status, error: j?.error || null, asset: j?.url ? j : null };
  };

  const figure = fs.readFileSync(path.join(FX, 'figure.glb'));
  const heavy = fs.readFileSync(path.join(FX, 'heavy.glb'));
  out.noSession = (await post('', figure, 'figure.glb')).status;           // 403
  out.playerRefused = await post(plSess, figure, 'figure.glb');             // 403: não-mestre não importa
  out.badMagic = await post(gmSess, fs.readFileSync(path.join(FX, 'notglb.glb')), 'notglb.glb');   // 400
  out.external = await post(gmSess, fs.readFileSync(path.join(FX, 'external.glb')), 'external.glb'); // 400
  out.badType = await post(gmSess, figure, 'figure.glb', 'text/html');      // 415
  out.tooBig = await post(gmSess, Buffer.alloc(26 * 1024 * 1024, 1), 'grande.glb'); // 413 (passa do limite de 25 MB)
  out.heavy = await post(gmSess, heavy, '  ../../Terreno<>:pesado.VRM  ');  // 200: 115200 tris (aviso no cliente)
  out.heavyTris = out.heavy.asset?.model?.tris;
  out.heavyName = out.heavy.asset?.name;                                    // nome sem pastas, caracteres proibidos, .glb
  out.figureOk = (await post(gmSess, figure, 'figure.glb')).status;         // 200
  // limite de 10 modelos por mesa: já há 2 (heavy + figure). Mais 8 → 10; o 11º é recusado
  let fill = [];
  for (let i = 0; i < 8; i++) fill.push((await post(gmSess, tinyGlb('n' + i), 'extra' + i + '.glb')).status);
  out.fill = fill;                                                          // 8× 200
  out.eleventh = await post(gmSess, tinyGlb('n99'), 'onze.glb');            // 409
  // mesmo arquivo de novo: devolve o existente, não conta de novo
  out.dedup = (await post(gmSess, figure, 'figure.glb')).status;            // 200
  const count = await ev(page, `return window.vtt.store.state.assets.filter(x => x.folder === 'Modelos 3D' && x.type === 'model').length;`);
  out.count = count;                                                        // 10
  // o mestre remove um; o 11º passa a caber
  await ev(page, `const a = window.vtt.store.state.assets.find(x => x.folder === 'Modelos 3D' && x.name === 'extra0.glb'); await window.vtt.socket.request('asset.delete', { id: a.id }); await new Promise(r => setTimeout(r, 800)); return 1;`);
  out.afterRemove = (await post(gmSess, tinyGlb('n99'), 'onze.glb')).status;  // 200
  // a jogadora vê os modelos da mesa (a lista chega pelo mesmo broadcast dos demais assets)
  await new Promise(r => setTimeout(r, 1500));
  out.playerCount = (await mainEval(P.page, `return window.vtt.store.state.assets.filter(x => x.folder === 'Modelos 3D' && x.type === 'model').length;`)).r;
  out.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 6);
  out.pass = out.noSession === 403 && out.playerRefused.status === 403
    && out.badMagic.status === 400 && /cabe/i.test(out.badMagic.error || '')
    && out.external.status === 400 && /externo/i.test(out.external.error || '')
    && out.badType.status === 415 && out.tooBig.status === 413
    && out.heavy.status === 200 && out.heavyTris === 115200
    && out.heavyName === 'Terrenopesado.glb'
    && out.figureOk === 200 && fill.every(s => s === 200) && out.eleventh.status === 409
    && out.dedup === 200 && out.count === 10 && out.afterRemove === 200 && out.playerCount === 10 && !out.errors.length;
  return out;
};
