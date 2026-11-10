#!/usr/bin/env node
// Cria um túnel público HTTPS (Cloudflare Quick Tunnel) para convidar amigos pela internet.
// Uso: npm run share            (porta 3000)
//      npm run share -- 8080    ou   node tools/share.js --port 8080   ou   PORT=8080 npm run share
// O servidor precisa estar rodando em outro terminal (npm start).

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const C = {
  reset: '\x1b[0m', bold: '\x1b[1m', dim: '\x1b[2m',
  green: '\x1b[32m', yellow: '\x1b[33m', cyan: '\x1b[36m', red: '\x1b[31m', magenta: '\x1b[35m',
};

function parsePort() {
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if ((a === '--port' || a === '-p') && argv[i + 1]) return Number(argv[i + 1]);
    const m = /^--port=(\d+)$/.exec(a);
    if (m) return Number(m[1]);
    if (/^\d+$/.test(a)) return Number(a);
  }
  if (process.env.PORT && /^\d+$/.test(process.env.PORT)) return Number(process.env.PORT);
  return 3000;
}

const PORT = parsePort();
const LOCAL_URL = `http://localhost:${PORT}`;
// V7: o link do túnel vai para data/tunnel-url.txt — a janela ✉️ Convidar da mesa mostra o link pronto (com o código da mesa)
const DATA_DIR = process.env.VTT_DATA ? path.resolve(process.env.VTT_DATA) : path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const TUNNEL_FILE = path.join(DATA_DIR, 'tunnel-url.txt');
const saveTunnel = url => { try { mkdirSync(DATA_DIR, { recursive: true }); writeFileSync(TUNNEL_FILE, url + '\n' + PORT + '\n'); } catch { /* só um atalho para o convite */ } };
const dropTunnel = () => { try { rmSync(TUNNEL_FILE, { force: true }); } catch { } };

/** Candidatos ao executável do cloudflared (PATH + locais comuns de instalação). */
function cloudflaredCandidates() {
  const list = [];
  if (process.env.CLOUDFLARED_PATH) list.push(process.env.CLOUDFLARED_PATH);
  list.push('cloudflared');
  if (process.platform === 'win32') {
    const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    const pf = process.env.ProgramFiles || 'C:\\Program Files';
    list.push(path.join(pf86, 'cloudflared', 'cloudflared.exe'));
    list.push(path.join(pf, 'cloudflared', 'cloudflared.exe'));
    if (process.env.LOCALAPPDATA) {
      list.push(path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links', 'cloudflared.exe'));
    }
  } else {
    list.push('/usr/local/bin/cloudflared', '/opt/homebrew/bin/cloudflared', '/usr/bin/cloudflared');
  }
  // remove caminhos absolutos inexistentes
  return list.filter(p => !path.isAbsolute(p) || existsSync(p));
}

function tryBinary(bin) {
  return new Promise(resolve => {
    let out = '';
    let child;
    try {
      child = spawn(bin, ['--version'], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    } catch {
      resolve(null);
      return;
    }
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { out += d; });
    child.on('error', () => resolve(null));
    child.on('close', code => resolve(code === 0 ? out.trim().split('\n')[0] : null));
  });
}

async function findCloudflared() {
  for (const bin of cloudflaredCandidates()) {
    const version = await tryBinary(bin);
    if (version) return { bin, version };
  }
  return null;
}

function checkLocalServer() {
  return new Promise(resolve => {
    const req = http.get(LOCAL_URL, res => { res.resume(); resolve(true); });
    req.on('error', () => resolve(false));
    req.setTimeout(2000, () => { req.destroy(); resolve(false); });
  });
}

function banner(lines, color = C.green) {
  const width = Math.max(...lines.map(l => [...l.replace(/\x1b\[[0-9;]*m/g, '')].length)) + 4;
  const bar = '═'.repeat(width);
  console.log(`\n${color}╔${bar}╗${C.reset}`);
  for (const l of lines) {
    const visible = [...l.replace(/\x1b\[[0-9;]*m/g, '')].length;
    console.log(`${color}║${C.reset}  ${l}${' '.repeat(width - visible - 2)}${color}║${C.reset}`);
  }
  console.log(`${color}╚${bar}╝${C.reset}\n`);
}

function printInstallHelp() {
  console.log(`${C.yellow}${C.bold}cloudflared não encontrado.${C.reset}
O comando "npm run share" usa o Cloudflare Quick Tunnel (gratuito, sem conta, HTTPS).

${C.bold}Instalação:${C.reset}
  ${C.cyan}Windows:${C.reset}  winget install --id Cloudflare.cloudflared
            (depois feche e reabra o terminal para atualizar o PATH)
  ${C.cyan}macOS:${C.reset}    brew install cloudflared
  ${C.cyan}Linux:${C.reset}    baixe o pacote em https://github.com/cloudflare/cloudflared/releases
            (ex.: sudo dpkg -i cloudflared-linux-amd64.deb)
  Ou defina a variável CLOUDFLARED_PATH com o caminho do executável.

${C.bold}Alternativas para convidar amigos:${C.reset}
  • ${C.bold}Rede local (LAN):${C.reset} seus amigos na mesma rede acessam http://SEU-IP-LOCAL:${PORT}
    (o servidor mostra os IPs ao iniciar).
  • ${C.bold}Redirecionamento de porta:${C.reset} no roteador, encaminhe a porta TCP ${PORT} para este PC
    e passe seu IP público (https://ifconfig.me). Libere a porta no firewall do Windows.
  • ${C.bold}VPN de jogos:${C.reset} Tailscale, ZeroTier ou Radmin VPN — todos entram na mesma rede
    virtual e acessam http://IP-DA-VPN:${PORT}.
  • ${C.bold}Túnel SSH (sem instalar nada):${C.reset}
      ssh -R 80:localhost:${PORT} nokey@localhost.run
    (mostra uma URL https pública).

${C.yellow}Importante:${C.reset} o chat de voz (microfone) só funciona em HTTPS ou em localhost.
Pelo túnel (https://...) funciona; por http://IP:${PORT} na LAN o navegador bloqueia o microfone.
`);
}

async function main() {
  console.log(`${C.dim}VTT Engine — compartilhamento da mesa (porta ${PORT})${C.reset}`);

  const serverUp = await checkLocalServer();
  if (!serverUp) {
    console.log(`${C.yellow}Aviso:${C.reset} não encontrei o servidor em ${LOCAL_URL}.`);
    console.log(`       Rode ${C.bold}npm start${C.reset} em outro terminal (o túnel funciona assim que o servidor subir).\n`);
  }

  const cf = await findCloudflared();
  if (!cf) {
    printInstallHelp();
    process.exitCode = 1;
    return;
  }
  console.log(`${C.dim}Usando ${cf.bin} (${cf.version})${C.reset}`);
  console.log('Abrindo túnel seguro... (pode levar alguns segundos)');

  const child = spawn(cf.bin, ['tunnel', '--url', LOCAL_URL, '--no-autoupdate'], {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  let announced = false;
  const urlRx = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i;
  let buffer = '';

  const onData = chunk => {
    const text = chunk.toString();
    if (process.env.VTT_SHARE_DEBUG) process.stderr.write(C.dim + text + C.reset);
    if (announced) {
      if (/ERR|error/i.test(text) && !/Retrying|context canceled/i.test(text)) {
        process.stderr.write(`${C.dim}[cloudflared] ${text.trim()}${C.reset}\n`);
      }
      return;
    }
    buffer += text;
    const m = urlRx.exec(buffer);
    if (m) {
      announced = true;
      buffer = '';
      const url = m[0];
      saveTunnel(url);
      banner([
        `${C.bold}🎲 Mesa online!${C.reset}`,
        '',
        'Envie este link para seus amigos:',
        `${C.cyan}${C.bold}${url}${C.reset}`,
        '',
        'Eles abrem o link, escolhem um nome e o código da sala.',
        'Dentro da mesa, o botão ✉️ Convidar já mostra este link com o código da mesa.',
        `O servidor precisa continuar rodando (${C.bold}npm start${C.reset} em outro terminal).`,
        'O link muda a cada vez que você roda "npm run share".',
        '',
        `${C.dim}Ctrl+C encerra o túnel.${C.reset}`,
      ]);
    } else if (buffer.length > 20000) {
      buffer = buffer.slice(-4000);
    }
  };
  child.stdout.on('data', onData);
  child.stderr.on('data', onData);

  const timer = setTimeout(() => {
    if (!announced) {
      console.log(`${C.yellow}O túnel está demorando... verifique sua conexão.${C.reset}`);
      console.log(`${C.dim}Defina VTT_SHARE_DEBUG=1 para ver a saída completa do cloudflared.${C.reset}`);
    }
  }, 30000);

  const stop = () => {
    clearTimeout(timer);
    dropTunnel();
    if (!child.killed) child.kill();
  };
  process.on('SIGINT', () => { console.log('\nEncerrando túnel...'); stop(); setTimeout(() => process.exit(0), 300); });
  process.on('SIGTERM', () => { stop(); process.exit(0); });

  child.on('error', err => {
    console.error(`${C.red}Falha ao iniciar cloudflared:${C.reset} ${err.message}`);
    process.exitCode = 1;
  });
  child.on('close', code => {
    clearTimeout(timer);
    if (!announced) console.error(`${C.red}cloudflared encerrou (código ${code}) antes de criar o túnel.${C.reset}`);
    else console.log('Túnel encerrado.');
    process.exit(code ?? 0);
  });
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
