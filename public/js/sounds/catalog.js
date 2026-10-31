// Registro central de sons (V5, pedidos 2 e 42): cada som do tabuleiro ganha um id estável, rótulo e
// categoria. O padrão continua sendo o som atual (sintetizado/procedural/arquivo); o mestre troca por um
// arquivo de áudio, muda volume e tom, silencia ou volta ao original (room.state.sounds, servidor valida).
//
// Cada definição: { id, label, cat, sub?, kind: 'one'|'loop'|'ability', hooks: [[ns, chave], ...], pitch, silent? }
//   hooks = onde o som nasce: o motor de áudio liga (ns, chave interna do módulo) → id (engine/audio.js
//           sfxDefine/sfxAt) e os módulos consultam com 2 Map.get, sem alocar (passos, tiros).
//   pitch = o tom/velocidade vale também para o som ORIGINAL (buffers e sínteses renderizadas); senão só para
//           arquivo importado.
//   silent = não tem som próprio por padrão (ex.: estalo do raio — o trovão perto já tem); só toca com arquivo.
import { CLASSES, STYLES, abilityKey } from '../classes/catalog.js';
import { SYNTHS as HORROR_SYNTHS } from '../horror/spec.js';

export const SOUND_CATS = [
  { id: 'portas', icon: '🚪', label: 'Portas e janelas' },
  { id: 'moveis', icon: '🗄️', label: 'Móveis e objetos' },
  { id: 'energia', icon: '⚡', label: 'Energia (gerador e disjuntor)' },
  { id: 'aparelhos', icon: '❄️', label: 'Ar-condicionado e aquecedor' },
  { id: 'banheiro', icon: '🚽', label: 'Banheiro (descarga, chuveiro, vômito…)' },
  { id: 'bombeiros', icon: '🚒', label: 'Água e bombeiros (torneira, mangueira, sirene…)' },
  { id: 'clima', icon: '🌧️', label: 'Clima (chuva, vento, trovão, raio)' },
  { id: 'fogo', icon: '🔥', label: 'Fogo e explosões' },
  { id: 'impactos', icon: '💥', label: 'Impactos e destruição' },
  { id: 'armas', icon: '🔫', label: 'Armas' },
  { id: 'passos', icon: '👣', label: 'Passos' },
  { id: 'acoes', icon: '🤸', label: 'Ações dos tokens' },
  { id: 'agua', icon: '💧', label: 'Água e pesca' },
  { id: 'itens', icon: '🎒', label: 'Itens' },
  { id: 'comms', icon: '📻', label: 'Rádio e celular' },
  { id: 'veiculos', icon: '🚗', label: 'Veículos' },
  { id: 'sangue', icon: '🩸', label: 'Sangue' },
  { id: 'terror', icon: '🧟', label: 'Monstros de terror' },
  { id: 'magia', icon: '✨', label: 'Magia (genéricos)' },
  { id: 'mesa', icon: '🎲', label: 'Mesa (dados, ping, avisos)' },
  { id: 'classes', icon: '🎭', label: 'Classes e habilidades' },
];

const DEFS = [];
const one = (id, label, cat, hooks, o = {}) => DEFS.push({ id, label, cat, kind: 'one', hooks, pitch: true, ...o });
const loop = (id, label, cat, hooks, o = {}) => DEFS.push({ id, label, cat, kind: 'loop', hooks, pitch: false, ...o });

// ------------------------------------------------------------------ sons sintetizados do motor (engine/audio.js)
// usados por portas genéricas, janelas, móveis, armadilhas, golpes, explosões, dados, ping…
const S = (k) => [['sfx', k]];
one('mesa.dados', 'Dados rolando', 'mesa', S('dice'));
one('mesa.ping', 'Ping no mapa', 'mesa', S('ping'));
one('mesa.aviso', 'Notificação (turno, envio direto)', 'mesa', S('notify'));
one('porta.generica.abrir', 'Porta genérica abrindo (móveis, regras)', 'portas', S('door-open'));
one('porta.generica.fechar', 'Porta genérica fechando (móveis)', 'portas', S('door-close'));
one('porta.trancar', 'Trancar (porta, cadeado)', 'portas', S('lock'));
one('porta.destrancar', 'Destrancar', 'portas', S('unlock'));
one('janela.abrir', 'Janela abrindo', 'portas', [], { note: 'Sem arquivo: usa a "Porta genérica abrindo".' });
one('janela.fechar', 'Janela fechando', 'portas', [], { note: 'Sem arquivo: usa a "Porta genérica fechando".' });
one('janela.quebrar', 'Janela quebrando (vidro)', 'portas', [], { note: 'Sem arquivo: usa "Vidro quebrando".' });
one('objeto.armadilha', 'Armadilha disparando', 'moveis', S('trap'));
one('objeto.alavanca', 'Alavanca / botão / pisca-pisca', 'moveis', S('lever'));
one('objeto.bau', 'Baú abrindo', 'moveis', S('chest'));
one('objeto.sino', 'Sino / alarme', 'moveis', S('bell'));
one('objeto.passagem', 'Pedra deslizando (passagem secreta)', 'moveis', S('stone-slide'));
one('item.pegar', 'Pegar / guardar item', 'itens', S('pickup'));
one('explosao.generica', 'Explosão (objetos, carros, magias)', 'fogo', S('explosion'));
one('impacto.golpe', 'Golpe / pancada', 'impactos', S('hit'));
one('impacto.ar', 'Deslocamento de ar (whoosh)', 'impactos', S('whoosh'));
one('impacto.vidro', 'Vidro quebrando', 'impactos', S('glass'));
one('impacto.pedra', 'Impacto em pedra', 'impactos', S('stone-hit'));
one('impacto.madeira', 'Impacto em madeira', 'impactos', S('wood-hit'));
one('impacto.metal', 'Impacto em metal', 'impactos', S('metal-hit'));
one('impacto.madeira.quebrar', 'Madeira quebrando', 'impactos', S('wood-break'));
one('impacto.desmoronamento', 'Desmoronamento / entulho', 'impactos', S('rubble'));
one('magia.cura', 'Cura', 'magia', S('heal'));
one('magia.generica', 'Magia (genérico; crítico nos dados)', 'magia', S('magic'));

// ------------------------------------------------------------------ clima
loop('clima.chuva', 'Chuva (loop)', 'clima', [], { pv: 'rain' });
loop('clima.vento', 'Vento (loop)', 'clima', [], { pv: 'wind' });
loop('clima.chuva.telhado', 'Chuva no telhado (dentro de casa, loop)', 'clima', [], { pv: 'roof' });
one('clima.trovao', 'Trovão (perto)', 'clima', S('thunder'));
one('clima.trovao.longe', 'Trovão (longe)', 'clima', S('thunder-far'));
one('clima.raio', 'Raio caindo (estalo no clarão)', 'clima', [], { silent: true, note: 'Sem arquivo não toca nada: o estalo já faz parte do trovão perto.' });

// ------------------------------------------------------------------ portas por tipo (build/sounds.js)
const G = k => [['g', k]];
for (const [s, label] of [['wood', 'Madeira'], ['old', 'Velha (rangendo)'], ['metal', 'Metal'], ['glass', 'Vidro'], ['slide', 'De correr'], ['auto', 'Automática (shopping)'], ['double', 'Dupla / vai-e-vem'], ['shoji', 'Shoji / fusuma'], ['gate', 'Portão de grade'], ['cell', 'Porta de cela'], ['rollup', 'De enrolar (aço)']]) {
  one(`porta.${s}.abrir`, `Porta ${label.toLowerCase()} — abrir`, 'portas', G(`door-${s}-open`), { sub: '🚪 Por tipo de porta' });
  one(`porta.${s}.fechar`, `Porta ${label.toLowerCase()} — fechar`, 'portas', G(`door-${s}-close`), { sub: '🚪 Por tipo de porta' });
}
one('porta.trinco', 'Trinco pesado', 'portas', G('door-latch'));

// móveis que abrem (armário, gaveta, geladeira…)
for (const [s, label] of [['wardrobe', 'Guarda-roupa'], ['cabinet', 'Armário / máquina / forno'], ['drawer', 'Gaveta'], ['fridge', 'Geladeira'], ['freezer', 'Freezer'], ['locker', 'Armário de metal'], ['coffin', 'Caixão'], ['microwave', 'Micro-ondas'], ['safe', 'Cofre'], ['crate', 'Caixote'], ['bin', 'Lixeira']]) {
  one(`movel.${s}.abrir`, `${label} — abrir`, 'moveis', G(`furn-${s}-open`), { sub: '🗄️ Móveis que abrem' });
  one(`movel.${s}.fechar`, `${label} — fechar`, 'moveis', G(`furn-${s}-close`), { sub: '🗄️ Móveis que abrem' });
}

// ------------------------------------------------------------------ energia (mods/power.js)
one('gerador.ligar', 'Gerador ligando (partida)', 'energia', G('gen-start'));
one('gerador.desligar', 'Gerador desligando', 'energia', G('gen-stop'));
one('gerador.falha', 'Gerador falhando (sem combustível)', 'energia', G('gen-fail'));
loop('gerador.motor', 'Gerador funcionando (loop)', 'energia', [], { pitch: true, pv: 'gen' });
one('energia.disjuntor', 'Disjuntor / interruptor', 'energia', G('breaker-flip'));
one('energia.cilindro.por', 'Cilindro de energia encaixando', 'energia', G('fuse-insert'));
one('energia.cilindro.tirar', 'Cilindro de energia saindo', 'energia', G('fuse-remove'));
one('energia.queda', 'Queda de energia', 'energia', G('power-down'));

// ------------------------------------------------------------------ climatização (V5, pacote O: temperature/sounds.js)
// sem gancho interno: tocam pelo próprio id (playOneShot/addSpot com sid); prévia em app.sfxPreviews
one('aparelho.ar.ligar', 'Ar-condicionado ligando', 'aparelhos', []);
one('aparelho.ar.desligar', 'Ar-condicionado desligando', 'aparelhos', []);
loop('aparelho.ar.funcionando', 'Ar-condicionado funcionando (loop)', 'aparelhos', [], { pitch: true });
one('aparelho.bipe', 'Bipe do aparelho (controle remoto / botões)', 'aparelhos', []);
one('aparelho.aquecedor.ligar', 'Aquecedor ligando', 'aparelhos', []);
one('aparelho.aquecedor.desligar', 'Aquecedor desligando', 'aparelhos', []);
loop('aparelho.aquecedor.funcionando', 'Aquecedor funcionando (loop)', 'aparelhos', [], { pitch: true });

// ------------------------------------------------------------------ banheiro (V5, pacote Q1: bathroom/sounds.js)
// sem gancho interno: tocam pelo próprio id (playOneShot/addSpot com sid); prévia em app.sfxPreviews
one('banheiro.descarga', 'Descarga do vaso', 'banheiro', []);
one('banheiro.entupido', 'Vaso entupido (gorgolejo / transbordando)', 'banheiro', []);
one('banheiro.desentupidor', 'Desentupidor', 'banheiro', []);
one('banheiro.plop', 'Algo caindo na água do vaso (plop)', 'banheiro', []);
one('banheiro.vomito', 'Vômito', 'banheiro', []);
loop('banheiro.xixi', 'Xixi (fio de água, loop)', 'banheiro', [], { pitch: true });
loop('banheiro.chuveiro', 'Chuveiro / torneira da banheira (loop)', 'banheiro', [], { pitch: true });
loop('banheiro.jato', 'Jato de água do vaso quebrado (loop)', 'banheiro', [], { pitch: true });

// ------------------------------------------------------------------ água e bombeiros (V5, pacote Q2: firewater/sounds.js)
// sem gancho interno: tocam pelo próprio id (playOneShot/addSpot com sid); prévia em app.sfxPreviews
loop('agua.torneira', 'Torneira aberta (loop)', 'bombeiros', [], { pitch: true });
one('agua.encher', 'Enchendo copo / cantil / balde', 'bombeiros', []);
one('agua.jogar', 'Água jogada (balde, copo)', 'bombeiros', []);
loop('bombeiros.jato', 'Jato da mangueira de incêndio (loop)', 'bombeiros', [], { pitch: true });
loop('bombeiros.hidrante', 'Hidrante vazando / jorrando (loop)', 'bombeiros', [], { pitch: true });
loop('bombeiros.sirene', 'Sirene do caminhão de bombeiros (loop)', 'bombeiros', [], { pitch: true });
one('bombeiros.mangueira', 'Engate da mangueira / registro do hidrante', 'bombeiros', []);

// ------------------------------------------------------------------ fogo e sangue (destruction/sounds.js)
const D = k => [['destr', k]];
loop('fogo.crepitar', 'Fogo crepitando (loop)', 'fogo', [], { pitch: true, pv: 'fire' });
one('fogo.ignicao', 'Fogo pegando', 'fogo', D('ignite'), { pitch: false });
one('fogo.chiado', 'Chiado de pavio / gás', 'fogo', D('hiss'), { pitch: false });
one('explosao.estrondo', 'Estrondo grave (explosões e desabamento)', 'fogo', D('boom'), { pitch: false });
one('impacto.estrutura.rangido', 'Estrutura rangendo antes de cair', 'impactos', D('creak'), { pitch: false });
one('sangue.respingo', 'Respingo de sangue', 'sangue', D('splat'), { pitch: false });
one('sangue.desmembrar', 'Desmembramento', 'sangue', D('dismember'), { pitch: false });
one('sangue.poca', 'Poça se espalhando', 'sangue', D('pool'), { pitch: false });
// V5 (pacote R): morte e gore — gore/sounds.js
const GR = k => [['gore', k]];
one('sangue.jorro', 'Jorro de sangue (pescoço, artéria)', 'sangue', GR('gush'), { pitch: false });
one('sangue.osso', 'Osso quebrando', 'sangue', GR('crack'), { pitch: false });
one('sangue.pisao', 'Pisão / esmagar', 'sangue', GR('stomp'), { pitch: false });
one('sangue.execucao', 'Golpe de execução (glory kill)', 'sangue', GR('gslash'), { pitch: false });
one('sangue.corpo.cair', 'Corpo caindo no chão', 'sangue', GR('bodyfall'), { pitch: false });
one('sangue.corpo.deslizar', 'Corpo deslizando', 'sangue', GR('slide'), { pitch: false });

// V5 (pacote W, 115): monstros de terror — horror/sounds.js (sínteses renderizadas 1×; cada monstro escolhe as suas)
for (const [k, label] of HORROR_SYNTHS) one(`terror.${k}`, label, 'terror', [['terror', k]], { pitch: true });

// ------------------------------------------------------------------ armas (destruction/gunsounds.js, engine/weapons.js)
const A = k => [['arma', k]];
for (const [k, label] of [['pistol', 'Pistola'], ['revolver', 'Revólver'], ['rifle', 'Fuzil'], ['smg', 'Submetralhadora'], ['shotgun', 'Espingarda'], ['sniper', 'Rifle de precisão'], ['bow', 'Arco'], ['crossbow', 'Besta'], ['launcher', 'Lança-foguetes / bazuca'], ['throw', 'Arremesso'], ['pin', 'Pino da granada'], ['dry', 'Gatilho seco (sem munição)'], ['explosion', 'Explosão de granada'], ['explosion-big', 'Explosão grande (bazuca, C4)']]) {
  one(`arma.${k}`, label + (k === 'pin' || k === 'dry' || k.startsWith('explosion') || k === 'throw' ? '' : ' — disparo'), 'armas', A(k), { sub: '🔫 Disparos' });
}
for (const [k, label] of [['sword', 'Lâmina cortando o ar'], ['heavy', 'Arma pesada (martelo, machado)'], ['clang', 'Lâminas se chocando'], ['flesh', 'Golpe na carne'], ['wood', 'Golpe em madeira'], ['stone', 'Golpe em pedra']]) {
  one(`arma.${k}`, label, 'armas', A(k), { sub: '⚔️ Corpo a corpo e acertos', pitch: false });
}
for (const [k, label] of [['pistol', 'Pistola / submetralhadora'], ['revolver', 'Revólver'], ['rifle', 'Fuzil'], ['shotgun', 'Espingarda'], ['sniper', 'Rifle de precisão'], ['bow', 'Arco'], ['crossbow', 'Besta'], ['launcher', 'Lança-foguetes'], ['throwable', 'Granada / explosivo']]) {
  one(`arma.recarga.${k}`, `Recarga — ${label}`, 'armas', [['recarga', k]].concat(k === 'pistol' ? [['recarga', 'smg']] : []), { sub: '🔄 Recargas' });
}

// ------------------------------------------------------------------ passos (actions/footsteps.js + passos simples do motor)
const SURF = [['stone', 'Pedra / concreto'], ['tile', 'Piso / azulejo'], ['wood', 'Madeira'], ['metal', 'Metal'], ['carpet', 'Carpete'], ['grass', 'Grama'], ['dirt', 'Terra'], ['gravel', 'Cascalho'], ['sand', 'Areia'], ['snow', 'Neve'], ['water', 'Água rasa'], ['mud', 'Lama']];
for (const [k, label] of SURF) {
  const hooks = [['passo', k]];
  if (k !== 'mud') hooks.push(['sfx', 'step-' + k]);
  one(`passos.${k}`, label, 'passos', hooks, { sub: '👣 Pisos' });
}
one('passos.generico', 'Passo sem piso conhecido', 'passos', S('footstep'), { sub: '👣 Pisos' });
for (const [k, label] of [['puddle', 'Pisar em poça'], ['wetslap', 'Chão molhado'], ['soaked', 'Roupa encharcada'], ['scuff', 'Arrastar o pé'], ['squeak', 'Tênis rangendo'], ['heelclick', 'Salto alto'], ['clank', 'Grevas de metal'], ['creak', 'Assoalho rangendo'], ['leaves', 'Folhas secas']]) {
  one(`passos.${k}`, label, 'passos', [['passo', k]], { sub: '🥾 Detalhes (molhado, calçado…)' });
}

// ------------------------------------------------------------------ ações (actions/util.js)
for (const [k, label] of [['gulp', 'Gole'], ['crunch', 'Mordida crocante'], ['punch', 'Soco'], ['slap', 'Tapa'], ['thud', 'Baque (queda, empurrão)'], ['rustle', 'Farfalhar (esconder, mexer em coisas)'], ['splash', 'Splash'], ['grab', 'Agarrar / pegar'], ['throw', 'Arremessar'], ['land', 'Pousar depois do pulo'], ['pop', 'Estalo']]) {
  one(`acao.${k}`, label, 'acoes', [['acao', k]], { pitch: false });
}

// ------------------------------------------------------------------ água e pesca (water/sounds.js)
for (const [k, label] of [['puddle', 'Poça (pisar/respingo)'], ['splash', 'Mergulho / splash'], ['cast', 'Lançar a linha'], ['plop', 'Isca caindo na água'], ['bite', 'Peixe beliscando'], ['reel', 'Molinete'], ['snap', 'Linha arrebentando'], ['catch', 'Peixe fisgado']]) {
  one(`agua.${k}`, label, 'agua', [['agua', k]]);
}

// ------------------------------------------------------------------ itens (items/sounds.js)
for (const [k, label] of [['click', 'Clique da lanterna / interruptor'], ['whine', 'Óculos de visão noturna ligando'], ['gulp', 'Beber (gole)'], ['crunch', 'Comer (mastigar)'], ['sizzle', 'Chiado (ácido, fritura)'], ['bubble', 'Poção borbulhando']]) {
  one(`item.${k}`, label, 'itens', [['item', k]]);
}

// ------------------------------------------------------------------ rádio e celular (comms/sounds.js)
for (const [k, label] of [['radio-press', 'Rádio — apertar para falar'], ['radio-release', 'Rádio — soltar (chiado)'], ['radio-nosignal', 'Rádio — sem sinal'], ['ring', 'Celular tocando'], ['ringback', 'Chamando (do outro lado)'], ['beep-msg', 'Mensagem recebida'], ['beep-end', 'Ligação encerrada'], ['beep-busy', 'Ocupado'], ['buzz', 'Celular vibrando']]) {
  one(`comms.${k}`, label, 'comms', [['comms', k]], { pitch: false });
}

// ------------------------------------------------------------------ veículos (vehicles/audio.js)
for (const [k, label] of [['car4', 'Motor 4 cilindros'], ['car3', 'Motor 3 cilindros'], ['v6', 'Motor V6'], ['v8', 'Motor V8'], ['sport', 'Motor esportivo'], ['diesel4', 'Motor diesel 4 cil.'], ['diesel6', 'Motor diesel de caminhão'], ['twin', 'Moto V2'], ['prop', 'Avião (hélice)'], ['outboard', 'Motor de popa'], ['rotor', 'Helicóptero (rotor)']]) {
  loop(`veiculo.motor.${k}`, label + ' (loop; o tom acompanha a rotação)', 'veiculos', [['motor', k]], { sub: '⚙️ Motores', pv: 'engine' });
}
for (const [k, label] of [['car', 'Carro'], ['car-hi', 'Carro esportivo'], ['car-lo', 'Carro grande'], ['compact', 'Compacto'], ['moto', 'Moto'], ['truck', 'Caminhão'], ['air', 'Buzina a ar'], ['train', 'Apito de trem'], ['ship', 'Apito de navio'], ['ship-small', 'Buzina náutica'], ['bell', 'Campainha de bicicleta'], ['ahooga', 'Klaxon antigo'], ['cucaracha', 'Musical (La Cucaracha)'], ['clown', 'Fonfom de palhaço']]) {
  one(`veiculo.buzina.${k}`, 'Buzina — ' + label, 'veiculos', [['buzina', k]], { sub: '📯 Buzinas', pitch: false, note: 'A buzina importada no próprio veículo (V4) continua valendo para ele.' });
}
for (const [k, label] of [['door-open', 'Porta do carro abrindo'], ['door-close', 'Porta do carro fechando'], ['trunk', 'Porta-malas fechando'], ['lock', 'Trava'], ['unlock', 'Destrava'], ['key', 'Chave'], ['airbrake', 'Freio a ar'], ['laser', 'Laser (elefante/mamute psíquico)'], ['ignition-fail', 'Partida sem chave'], ['gear', 'Troca de marcha'], ['pop', 'Estouro do escapamento'], ['clack', 'Skate batendo']]) {
  one(`veiculo.${k}`, label, 'veiculos', [['veic', k]], { sub: '🔧 Sons pontuais', pitch: false });
}

// ------------------------------------------------------------------ classes: sons base e habilidades
const CLS_SYNTH = [['roar', 'Grito de fúria'], ['breath', 'Respiração ofegante'], ['growl', 'Rosnado'], ['zap', 'Choque'], ['hack', 'Hack'], ['gun', 'Tiro'], ['sniper', 'Tiro de precisão'], ['silenced', 'Tiro silenciado'], ['shotgun', 'Espingarda'], ['click', 'Clique / recarga'], ['swish', 'Corte rápido'], ['swishheavy', 'Corte pesado'], ['punch', 'Soco'], ['chime', 'Sininhos'], ['bigbell', 'Sino grande'], ['heartbeat', 'Batimento cardíaco'], ['notes', 'Notas musicais'], ['teleport', 'Teleporte'], ['summon', 'Invocação'], ['ice', 'Gelo'], ['fireburst', 'Rajada de fogo'], ['missile', 'Míssil mágico'], ['pop', 'Estalo'], ['emp', 'Pulso eletromagnético'], ['chant', 'Cântico'], ['scream', 'Grito'], ['whisper', 'Sussurros'], ['radar', 'Radar'], ['laser', 'Laser'], ['beamhum', 'Zumbido do raio'], ['holy', 'Luz sagrada'], ['slam', 'Pancada no chão'], ['smokepuff', 'Fumaça']];
for (const [k, label] of CLS_SYNTH) one(`classe.som.${k}`, label, 'classes', [['classe', k]], { sub: '🔉 Sons base de todas as classes' });

/** Id do registro para uma habilidade de classe (chave do catálogo "classe--habilidade"). */
export const abilitySoundId = key => 'classe.' + String(key).replace('--', '.');

for (const st of STYLES) {
  for (const c of CLASSES.filter(x => x.style === st.id)) {
    for (const a of c.abilities) {
      DEFS.push({ id: abilitySoundId(abilityKey(a)), label: `${a.icon} ${a.name}`, cat: 'classes', sub: `${st.icon} ${c.icon} ${c.name}`, kind: 'ability', hooks: [], pitch: true, ab: abilityKey(a), cls: c.id });
    }
  }
}

export const SOUND_DEFS = DEFS;
export const SOUND_BY_ID = new Map(DEFS.map(d => [d.id, d]));
/** Todos os sons sintetizados "do jogo" que podem substituir outro (opção "outro som do jogo"). */
export const GAME_SOUNDS = [
  ...DEFS.filter(d => d.hooks[0]?.[0] === 'sfx').map(d => ({ name: d.hooks[0][1], label: d.label })),
  ...CLS_SYNTH.map(([k, label]) => ({ name: k, label: `${label} (classes)` })),
];
