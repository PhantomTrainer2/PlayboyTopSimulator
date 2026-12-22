// V9: resposta que chega com a tela presa não pode virar "Tempo esgotado". Uso: node tests/y9_f2_timeout_node.mjs [socket.js]
import path from 'node:path'; import { pathToFileURL } from 'node:url'; import { readFileSync } from 'node:fs';
const f = path.resolve(process.argv[2] || '../../public/js/net/socket.js');
const src = readFileSync(f, 'utf8'), body = /request\(t, payload = \{\}, timeout = 15000\) \{([\s\S]*?)\n  \}/.exec(src)[1];
const S = { ws: { readyState: 1, send() { } }, pending: new Map(), rid: 1 };
const request = new Function('t', 'payload', 'timeout', body);
const ack = rid => { const p = S.pending.get(rid); if (p) { clearTimeout(p.timer); S.pending.delete(rid); p.resolve('ok'); } };
const p1 = request.call(S, 'x', {}, 200).catch(e => e.message);
const busy = Date.now() + 600; setTimeout(() => { while (Date.now() < busy); setTimeout(() => ack(1), 0); }, 20); // tela presa 600 ms; a resposta é lida logo depois do prazo
const presa = await p1, t0 = Date.now(), nunca = await request.call(S, 'y', {}, 200).catch(e => e.message), ms = Date.now() - t0;
const PASS = presa === 'ok' && nunca === 'Tempo esgotado' && ms < 2500 && S.pending.size === 0;
console.log(JSON.stringify({ PASS, presa, nunca, ms })); process.exit(PASS ? 0 : 1);
