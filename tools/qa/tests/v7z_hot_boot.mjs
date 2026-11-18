// V7 Z (servidor quente): inicializador de teste. Importa server/index.js (mesmo código do servidor) e sai com
// process.exit quando recebe "exit" na entrada padrão. Usado por v7z_hot_lib.mjs para que o --cpu-prof seja gravado.
import path from 'node:path';
import url from 'node:url';
const here = path.dirname(url.fileURLToPath(import.meta.url));
await import(url.pathToFileURL(path.join(here, '..', '..', '..', 'server', 'index.js')).href);
process.stdin.on('data', d => { if (String(d).includes('exit')) process.exit(0); });
process.stdin.resume();
