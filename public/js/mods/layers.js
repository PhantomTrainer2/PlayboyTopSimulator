// V8 (1.2c) — Seletor de Camadas do mestre. Instala o próprio seletor na barra de cima (só o mestre) e liga a camada
// escolhida ao SceneManager (setPickLayer): o clique (raycast) e o auxiliar visual de cada zona obedecem a camada.
//   🎮 Jogo (padrão)         — zonas de voz/reverb/sinal e áreas de efeito (travada, teleporte, armadilha) ficam ocultas e
//                               SEM raycast: o clique cai no token, na parede, no móvel…
//   🔊 Áudio & Voz 3D         — só zonas de reverb/voz/sinal (e fontes de som) aparecem e são pegáveis: criar, mover e
//                               redimensionar com as ferramentas de sempre (🎚️ reverb, 📶 sinal, 🗣️ ambiente de voz)
//   🏗️ Cenário / Construção   — móveis, containers, puzzles, luzes e sons editáveis + áreas de efeito visíveis; zonas de
//                               áudio ocultas e sem raycast
// A escolha fica salva neste navegador (localStorage) e vale só para o mestre; jogador sempre está em "Jogo".
import { LAYERS } from '../engine/sceneManager.js';

const KEY = 'vtt.gmLayer';
const LABELS = {
  game: '🎮 Camada de Jogo (Padrão)',
  audio: '🔊 Camada de Áudio & Voz 3D',
  scenery: '🏗️ Camada de Cenário / Construção',
};
const TITLES = {
  game: 'Jogo: zonas de voz, reverb, sinal e áreas de efeito ficam ocultas e não recebem clique (o clique pega tokens, paredes e móveis).',
  audio: 'Áudio e voz 3D: mostra e permite criar, mover e redimensionar áreas de voz, reverb e sinal (só elas são pegáveis).',
  scenery: 'Cenário/construção: edição de móveis, containers, puzzles, luzes e sons. Zonas de áudio ficam ocultas.',
};
// ferramenta ativada → camada onde ela faz sentido (o mestre não precisa trocar na mão)
const TOOL_LAYER = { reverb: 'audio', 'comms-signal': 'audio', 'comms-voicezone': 'audio', zone: 'scenery', 'gm-areas': 'scenery' };

function load() { try { const v = localStorage.getItem(KEY); return LAYERS.includes(v) ? v : 'game'; } catch { return 'game'; } }
function save(v) { try { localStorage.setItem(KEY, v); } catch { /* sem armazenamento: vale só nesta sessão */ } }

export function install(app) {
  const st = app.store, sm = app.scenes;
  if (!sm || typeof sm.setPickLayer !== 'function') return;
  let sel = null, stop = false;

  const paint = () => { if (sel) sel.value = sm.layer; };
  const apply = (name, persist = true) => {
    const L = sm.setPickLayer(name);
    if (persist) save(L);
    paint();
    return L;
  };

  function mount() {
    if (sel?.isConnected || stop) return !!sel?.isConnected;
    if (!st.isGM) return false;
    const bar = app.topbar;
    if (!bar || !bar.children.length) return false;
    sel = document.createElement('select');
    sel.className = 'fow-mode layer-select';
    sel.title = 'Camada de edição: ' + TITLES[sm.layer];
    for (const id of LAYERS) { const o = document.createElement('option'); o.value = id; o.textContent = LABELS[id]; o.title = TITLES[id]; sel.append(o); }
    sel.addEventListener('change', () => { apply(sel.value); sel.title = 'Camada de edição: ' + TITLES[sm.layer]; app.toast?.(`${LABELS[sm.layer]} ativada.`, 'info', 2500); });
    const anchor = bar.querySelector('.grow');
    if (anchor) bar.insertBefore(sel, anchor); else bar.append(sel);
    paint();
    return true;
  }

  // o papel (mestre/jogador) só é conhecido depois do 'load': monta e restaura a camada salva então
  const boot = () => {
    if (!st.isGM) { sm.setPickLayer('game'); return; }
    apply(load(), false);
    let n = 0;
    const t = setInterval(() => { if (mount() || ++n > 100) clearInterval(t); }, 100);
  };
  st.on('load', boot);
  st.on('user.updated', () => { if (st.isGM) { if (!sel?.isConnected) mount(); } else if (sm.pickLayer !== 'game') { sm.setPickLayer('game'); sel?.remove(); sel = null; } });
  boot();

  // ferramentas de zona levam à camada certa (e o mestre vê a zona que acabou de criar)
  app.interaction?.on?.('tool', id => {
    const L = TOOL_LAYER[id];
    if (!L || !st.isGM || sm.pickLayer === L) return;
    apply(L);
    app.toast?.(`${LABELS[L]} ativada para editar estas zonas.`, 'info', 3000);
  });

  app.layers = { get current() { return sm.layer; }, set: n => apply(n), list: () => LAYERS.slice(), labels: LABELS };
}
