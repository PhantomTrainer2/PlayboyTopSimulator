// Segura a trava dos testes de navegador enquanto o dono joga (a GPU não tem limite). Os testes na fila esperam a vez, sem falhar.
// Soltar: criar o arquivo out/.soltar (ou encerrar este processo).
import { mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, utimesSync } from 'node:fs';
import path from 'node:path';
const L = path.resolve('out/.browser.lock'), S = path.resolve('out/.soltar');
rmSync(S, { force: true });
const alive = () => { try { const p = Number(readFileSync(path.join(L, 'pid'), 'utf8')); if (!p) return true; process.kill(p, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
for (;;) { try { mkdirSync(L); break; } catch { if (existsSync(path.join(L, 'pid')) && !alive()) { rmSync(L, { recursive: true, force: true }); continue; } await new Promise(r => setTimeout(r, 60)); } }
writeFileSync(path.join(L, 'pid'), String(process.pid)); writeFileSync(path.resolve('out/.segurado'), String(process.pid));
const free = () => { rmSync(L, { recursive: true, force: true }); rmSync(path.resolve('out/.segurado'), { force: true }); rmSync(S, { force: true }); process.exit(0); };
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, free);
setInterval(() => { if (existsSync(S)) return free(); const t = new Date(); utimesSync(L, t, t); }, 5000); // renova a idade (run.mjs toma trava com mais de 40 min)
