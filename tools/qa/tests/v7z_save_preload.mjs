// V7 Z (teste de servidor): carregado com `node --import` no servidor de teste. No Windows, child.kill('SIGTERM')
// é um término forçado (não chama handlers JS), então o teste pede o sinal por IPC e o servidor o recebe como
// process.emit('SIGTERM'): passa pelo mesmo handler de index.js (shutdown → flushAllAsync → exit).
process.on('message', m => { if (m && typeof m.sig === 'string') process.emit(m.sig); });
