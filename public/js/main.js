// Inicialização: lobby (criar/entrar em mesas), conexão e criação da aplicação.
import { Socket } from './net/socket.js';
import { Store } from './state/store.js';
import { h, clear, toast, modal, prompt } from './ui/dom.js';
import { maybeInstallGlProbe } from './engine/glProbe.js'; // K3: sonda de WebGL, só com ?glprobe=1 (ou localStorage glProbe)
maybeInstallGlProbe();

const params = new URLSearchParams(location.search);
const lobby = document.getElementById('lobby');

function identity(roomId) {
  try { return JSON.parse(localStorage.getItem('vtt:id:' + roomId) || 'null'); } catch { return null; }
}
function saveIdentity(roomId, data) {
  try { localStorage.setItem('vtt:id:' + roomId, JSON.stringify({ ...(identity(roomId) || {}), ...data })); } catch { }
}
const lastProfile = () => { try { return JSON.parse(localStorage.getItem('vtt:profile') || '{}'); } catch { return {}; } };

async function api(path, opts = {}) {
  const r = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...opts, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}

async function connect(roomId, { name, color, password, gmPassword, asGM = false, streamKey, resume = false }) {
  const socket = new Socket();
  const store = new Store(socket);
  const id = identity(roomId);
  // entrada pelo formulário: o servidor sempre valida as senhas e o papel escolhido
  const hello = resume
    ? { roomId, userId: id?.userId, secret: id?.secret, resume: true } // F5 na mesma aba
    : { roomId, name, color, password, gmPassword: asGM ? gmPassword : undefined, asGM, streamKey, userId: id?.userId, secret: id?.secret, diceTheme: id?.diceTheme };
  lobby.classList.add('busy');
  // módulos extras (public/js/mods/*.js) carregam em paralelo com a conexão
  const modsP = fetch('/api/mods').then(r => (r.ok ? r.json() : [])).catch(() => [])
    .then(list => Promise.all(list.map(f => import('/js/mods/' + f).then(m => [f.replace(/\.js$/, ''), m.install]).catch(err => { console.error('[mod ' + f + ']', err); return null; }))));
  // criador de personagens: carregado à parte — um erro nele não impede a mesa de abrir
  const charP = import('./ui/charCreator.js').then(m => ['charCreator', m.install]).catch(err => { console.error('[criador de personagens]', err); return null; });
  try {
    const welcome = await socket.connect(hello);
    if (!streamKey) {
      if (welcome.secret) saveIdentity(roomId, { userId: welcome.user.id, secret: welcome.secret });
      saveIdentity(roomId, { name: welcome.user.name, color: welcome.user.color, role: welcome.user.role });
      localStorage.setItem('vtt:profile', JSON.stringify({ name: welcome.user.name, color: welcome.user.color }));
    }
    // reconexões automáticas (queda de rede) retomam a sessão sem reenviar senhas
    socket.helloMsg = streamKey ? { roomId, streamKey } : { roomId, userId: welcome.user.id, secret: identity(roomId)?.secret, resume: true };
    if (!streamKey) {
      try { sessionStorage.setItem('vtt:resume:' + roomId, '1'); } catch { }
      if (!params.get('room')) history.replaceState(null, '', `/?room=${roomId}`);
    }
    lobby.remove();
    const { App } = await import('./app.js');
    const app = new App({ socket, store, session: welcome.session });
    window.vtt = app; // depuração no console
    app.extraModules = [await charP, ...(await modsP)].filter(m => m && typeof m[1] === 'function');
    app.init(welcome);
    document.title = `${welcome.state.name} — PlayboyTop Simulator`;
  } catch (e) {
    lobby.classList.remove('busy');
    console.error(e);
    toast(e.message, 'error', 6000);
    throw e;
  }
}

// ---------------------------------------------------------------- telas
async function renderLobby() {
  clear(lobby);
  let rooms = [], info = { systems: [] };
  try { [rooms, info] = await Promise.all([api('/api/rooms'), api('/api/info')]); } catch (e) { toast('Servidor indisponível: ' + e.message, 'error'); }
  const prof = lastProfile();

  const list = h('div.room-list');
  for (const r of rooms) {
    list.append(h('div.room-card',
      h('div.room-info', h('div.room-name', (r.hasPassword ? '🔒 ' : '') + r.name), h('div.room-sub', `${info.systems.find(s => s.id === r.system)?.name || r.system || ''} · ${r.online} online`)),
      h('div.room-actions',
        h('button.primary', { onclick: () => renderJoin(r) }, 'Entrar'),
        h('button.icon', { title: 'Excluir mesa', onclick: async () => { const pw = await prompt('Senha do mestre para excluir "' + r.name + '"'); if (pw === null) return; try { await api('/api/rooms/' + r.id, { method: 'DELETE', body: { gmPassword: pw } }); renderLobby(); } catch (e) { toast(e.message, 'error'); } } }, '🗑'),
      ),
    ));
  }
  if (!rooms.length) list.append(h('div.empty', 'Nenhuma mesa ainda — crie a primeira ao lado!'));

  const f = {
    name: h('input', { type: 'text', placeholder: 'Ex.: Ordem — O Segredo na Floresta', value: '' }),
    system: h('select', info.systems.map(s => h('option', { value: s.id, selected: s.id === 'ordem-paranormal' }, s.name))),
    you: h('input', { type: 'text', placeholder: 'Seu nome', value: prof.name || '' }),
    gm: h('input', { type: 'password', placeholder: 'Senha do mestre (obrigatória)' }),
    pw: h('input', { type: 'password', placeholder: 'Senha para jogadores (opcional)' }),
  };
  const create = h('form.create-form', {
    onsubmit: async e => {
      e.preventDefault();
      try {
        const r = await api('/api/rooms', { method: 'POST', body: { name: f.name.value || 'Minha mesa', system: f.system.value, gmPassword: f.gm.value, playerPassword: f.pw.value } });
        await connect(r.id, { name: f.you.value || 'Mestre', gmPassword: f.gm.value, asGM: true, color: prof.color });
      } catch (err) { toast(err.message, 'error'); }
    },
  },
  h('h2', '✨ Criar nova mesa'),
  h('label', 'Nome da mesa', f.name),
  h('label', 'Sistema padrão', f.system),
  h('label', 'Seu nome (mestre)', f.you),
  h('label', 'Senha do mestre', f.gm),
  h('label', 'Senha da mesa', f.pw),
  h('button.primary.big', { type: 'submit' }, 'Criar e entrar como mestre'),
  h('div.hint', 'Você pode usar sistemas embutidos (Ordem Paranormal, D&D 5e, Tormenta20, Chamado de Cthulhu) ou importar o seu.'),
  );

  const importBtn = h('button', {
    onclick: async () => {
      const inp = h('input', { type: 'file', accept: '.json' });
      inp.onchange = async () => {
        const file = inp.files[0];
        if (!file) return;
        const gm = await prompt('Senha do mestre para a mesa importada');
        if (!gm) return;
        try { const data = JSON.parse(await file.text()); const r = await api('/api/rooms/import', { method: 'POST', body: { data, gmPassword: gm } }); toast('Mesa importada!', 'ok'); await connect(r.id, { name: prof.name || 'Mestre', gmPassword: gm, asGM: true }); }
        catch (e) { toast(e.message, 'error'); }
      };
      inp.click();
    },
  }, '📥 Importar mesa (JSON)');

  lobby.append(
    h('div.lobby-hero', h('div.logo', '🎲'), h('h1', 'PlayboyTop Simulator'), h('p', 'Mesa virtual 3D para RPG — qualquer sistema, direto no navegador.')),
    h('div.lobby-grid',
      h('div.panel', h('h2', '🚪 Mesas neste servidor'), list, h('div.panel-toolbar', importBtn)),
      h('div.panel', create),
    ),
    h('div.lobby-foot', 'Dica: o mestre abre o ', h('code', 'PlayboyTop Simulator.exe'), ' (ou ', h('code', 'npm start'), ') e manda o link do ✉️ Convidar. Passo a passo no ', h('code', 'Guia de uso.txt'), '.'),
  );
}

async function renderJoin(room) {
  clear(lobby);
  const id = identity(room.id) || {};
  const prof = lastProfile();
  const name = h('input', { type: 'text', placeholder: 'Seu nome', value: id.name || prof.name || '' });
  const color = h('input', { type: 'color', value: id.color || prof.color || '#4fa3ff' });
  const pw = h('input', { type: 'password', placeholder: 'Senha da mesa' });
  const asGM = h('input', { type: 'checkbox', checked: id.role === 'gm' });
  const gmPw = h('input', { type: 'password', placeholder: 'Senha do mestre', autocomplete: 'off', style: { display: id.role === 'gm' ? '' : 'none' } });
  asGM.addEventListener('change', () => { gmPw.style.display = asGM.checked ? '' : 'none'; });
  const back = h('a', { href: '/', onclick: e => { e.preventDefault(); history.replaceState(null, '', '/'); renderLobby(); } }, '← todas as mesas');
  const form = h('form.join-form', {
    onsubmit: async e => {
      e.preventDefault();
      if (!name.value.trim() && !id.userId) return toast('Digite seu nome.', 'error');
      if (asGM.checked && !gmPw.value) return toast('Digite a senha do mestre.', 'error');
      if (room.hasPassword && !asGM.checked && !pw.value) return toast('Esta mesa tem senha — digite a senha da mesa.', 'error');
      try { await connect(room.id, { name: name.value.trim() || id.name, color: color.value, password: pw.value, gmPassword: gmPw.value, asGM: asGM.checked }); }
      catch { /* toast já exibido */ }
    },
  },
  h('h2', '🎲 ' + room.name),
  id.userId ? h('div.hint', `Você já entrou aqui como ${id.name || 'jogador'}. Sua ficha e permissões serão mantidas, mas as senhas são sempre conferidas.`) : null,
  h('label', 'Seu nome', name),
  h('label', 'Sua cor', color),
  room.hasPassword ? h('label', 'Senha da mesa', pw) : null,
  h('label.check', asGM, ' Entrar como mestre'),
  gmPw,
  h('button.primary.big', { type: 'submit' }, 'Entrar na mesa'),
  back,
  );
  lobby.append(h('div.lobby-hero.small', h('div.logo', '🎲'), h('h1', 'PlayboyTop Simulator')), h('div.panel.join-panel', form));
  setTimeout(() => name.focus(), 50);
}

// ---------------------------------------------------------------- início
(async function start() {
  const roomId = params.get('room');
  const stream = params.get('stream');
  if (roomId && stream) {
    lobby.append(h('div.lobby-hero', h('div.logo', '📺'), h('p', 'Conectando visualização para transmissão…')));
    try { await connect(roomId, { streamKey: stream }); } catch { lobby.append(h('p', 'Falha ao conectar. Verifique o link.')); }
    return;
  }
  if (roomId) {
    let rooms = [];
    try { rooms = await api('/api/rooms'); } catch { }
    const room = rooms.find(r => r.id === roomId);
    // recarregou a página na mesma aba: retoma a sessão sem pedir senhas de novo
    let canResume = false;
    try { canResume = sessionStorage.getItem('vtt:resume:' + roomId) === '1' && !!identity(roomId)?.secret; } catch { }
    if (room && canResume) {
      try { await connect(roomId, { resume: true }); return; }
      catch { try { sessionStorage.removeItem('vtt:resume:' + roomId); } catch { } }
    }
    if (room) return renderJoin(room);
    toast('Mesa não encontrada.', 'error');
  }
  renderLobby();
})();
