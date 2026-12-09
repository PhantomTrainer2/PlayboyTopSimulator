// Tamanhos dos objetos temáticos (Japão, Tóquio, cyberpunk) para o gerador e a validação — sem THREE.
// [largura, profundidade, alto (bloqueia janela), nome, colisão]
import { registerFootprints, FURNITURE } from '../engine/generators.js';

registerFootprints({
  // Japão feudal
  torii: [4.6, 0.7, 0, 'Torii', 'none'], pagoda: [4.4, 4.4, 1, 'Pagode'], 'stone-lantern': [0.7, 0.7, 0, 'Lanterna de pedra'], chochin: [0.4, 0.4, 0, 'Lanterna chōchin', 'none'],
  'zen-garden': [6, 4, 0, 'Jardim zen', 'none'], 'arched-bridge': [6, 1.7, 0, 'Ponte arqueada', 'none'], tatami: [3.6, 3.6, 0, 'Tatames', 'none'], byobu: [1.8, 0.5, 1, 'Biombo'],
  irori: [1.1, 1.1, 0, 'Irori'], kamado: [1.4, 0.75, 0, 'Kamado'], taiko: [1.2, 0.6, 0, 'Tambor taiko'], 'katana-rack': [0.9, 0.35, 0, 'Suporte de katanas'],
  'training-dummy': [0.7, 0.7, 0, 'Boneco de treino'], kamidana: [1.0, 0.35, 0, 'Kamidana', 'none'], sakura: [0.6, 0.6, 0, 'Cerejeira', 'none'], bamboo: [1.6, 1.6, 0, 'Bambuzal', 'none'],
  komodaru: [1.2, 0.6, 0, 'Barris de saquê'], andon: [0.4, 0.4, 0, 'Andon', 'none'], futon: [1.0, 2.0, 0, 'Futon', 'none'],
  'rice-paddy': [8, 6, 0, 'Arrozal', 'none'], // V6 (25)
  // Tóquio
  'vending-jp': [1.0, 0.75, 1, 'Máquina de bebidas'], 'utility-pole': [0.5, 0.5, 1, 'Poste com transformador'], 'power-wires': [0.1, 0.1, 0, 'Fios', 'none'],
  'jp-sign': [0.5, 0.2, 0, 'Letreiro vertical', 'none'], crosswalk: [4, 8, 0, 'Faixa de pedestres', 'none'], 'ramen-yatai': [2.2, 1.2, 0, 'Carrinho de lámen'],
  'mailbox-jp': [0.45, 0.45, 0, 'Caixa de correio'], 'ac-unit': [0.8, 0.35, 0, 'Ar-condicionado'], 'trash-bags': [1.0, 0.8, 0, 'Sacos de lixo', 'none'],
  // cyberpunk
  megatower: [14, 14, 1, 'Arranha-céu'], 'cyber-tower': [14, 14, 1, 'Arranha-céu cyberpunk'], 'neon-anim': [2.4, 0.2, 0, 'Letreiro neon', 'none'], hologram: [0.8, 0.8, 0, 'Holograma', 'none'], puddle: [2, 1.4, 0, 'Poça', 'none'],
  'steam-vent': [0.9, 0.9, 0, 'Grade de vapor', 'none'], drone: [0.6, 0.6, 0, 'Drone', 'none'], 'arcade-cabinet': [0.75, 0.8, 1, 'Fliperama'], 'capsule-pod': [1.25, 2.1, 0, 'Cápsula de dormir'],
  'ripper-chair': [0.8, 1.9, 0, 'Cadeira de ripperdoc'], 'cyber-limbs': [1.6, 0.45, 1, 'Prateleira de próteses'], 'holo-jukebox': [0.9, 0.6, 1, 'Jukebox holográfica'], 'street-stall': [2.4, 1.3, 0, 'Barraca de rua'],
});
FURNITURE['capsule-pod'] = { kind: 'locker', hide: true };
// V8 (Tóquio vivo): corvos (sem colisão), bicicletas fundidas, tampa de bueiro, pachinko (6 máquinas), santuário, trem (2 vagões)
registerFootprints({
  crows: [0.9, 0.3, 0, 'Corvos no fio', 'none'], 'bike-rack': [2.2, 1.2, 0, 'Bicicletas estacionadas'], manhole: [0.85, 0.85, 0, 'Tampa de bueiro', 'none'],
  'pachinko-row': [5.4, 1.1, 0, 'Fileira de pachinko'], hokora: [1.3, 1.2, 0, 'Santuário de beira de rua'], 'train-jp': [12, 2.9, 0, 'Trem', 'none'],
  // V8 (Tóquio vivo, passo 4): estação com plataforma, trilho, guarda-corpo e catraca (ids sem colisor fixo: o colisor vem da malha)
  'platform-jp': [16, 2.5, 0, 'Plataforma de estação', 'none'], 'track-jp': [16, 2.0, 0, 'Trilho', 'none'], 'guard-jp': [16, 0.1, 0, 'Guarda-corpo da plataforma'],
  'turnstile-jp': [0.5, 0.6, 0, 'Catraca de metrô'],
});
// V8 (J-A): Japão feudal — base de pedra, margem de pedra do fosso/lago, pedra musgosa, neve/gelo, raios de luz, carpas e brilho de shoji (sem colisão)
registerFootprints({
  ishigaki: [8, 8, 0, 'Base de pedra inclinada (ishigaki)', 'none'], 'moat-bank': [1, 1, 0, 'Margem de pedra', 'none'], 'moss-rock': [1, 1, 0, 'Pedra musgosa', 'none'],
  'snow-set': [1, 1, 0, 'Neve e gelo', 'none'], 'god-rays': [1, 1, 0, 'Raios de luz', 'none'], koi: [1, 1, 0, 'Carpas', 'none'], 'shoji-glow': [1, 1, 0, 'Brilho das janelas', 'none'], karesansui: [6.4, 4.4, 0, 'Jardim de pedras', 'none'],
});
