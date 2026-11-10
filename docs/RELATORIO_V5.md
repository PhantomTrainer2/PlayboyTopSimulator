# Relatório da Versão 5 — os pedidos do "Caludio V3"

Legenda: ✅ feito e testado no app · ⚠️ feito, com limitação importante (explicada no fim).
Como usar cada recurso: veja a seção **🆕 Versão 5** no [README](../README.md). Testes automáticos: `tools/qa/`.

| # | Pedido | Situação | Onde / observação |
|---|---|---|---|
| 0 | Microfone (ninguém se escutava) | ✅ | A voz passa pelo servidor quando a ligação direta não fecha; ⚙️ Ajustes → Voz mostra a rota |
| 0 | Filtros de voz do mestre e dos jogadores | ✅ | 📡 Comunicação → 🎛️ Filtros de voz (15 efeitos + ajuste fino, trava por jogador) |
| 0 | Músicas importadas, YouTube, várias, ordenar, várias faixas | ✅ | 🎵 Áudio (playlist, faixas simultâneas) |
| 0 | Soundboard com efeitos | ✅ | 🎵 Áudio → Soundboard |
| 1 | Profundidade de campo, luz volumétrica, fachos de lanterna (ajustáveis) | ✅ | ⚙️ Ajustes → Gráficos; DoF/volumétrica ligados em "ultra", opcionais em "alta" |
| 2 | Sons das habilidades de classe editáveis | ✅ | 🎭 Classes → 🔊 por habilidade |
| 3 | Tokens dentro do carro (cabeça e mãos) | ✅ | Carro, caminhão, moto e avião |
| 4 | Demora para dar ré depois de bater | ✅ | ~4 s → 0,3 s |
| 5 | Direção do barulho do incêndio | ✅ | O som saía do centro do mapa; agora sai das chamas |
| 6 | Área do terreno sem limite | ✅ | Até ~1 km (4 km com menos detalhe); pintar fora da borda amplia |
| 7 | Mapas personalizados desenhados (Dungeon Alchemist) | ✅ | 🏗️ Construir → ✏️ Desenhar mapa (estradas, água, zonas, cômodos, pontos, relevo) |
| 8 | Borrões rosa/coloridos em veículos e arbustos | ✅ | Teto de brilho antes do bloom/SSR |
| 9 | Menus móveis, voltar ao lugar, escala de menus/texto/HUD | ✅ | 🧩 Organizar a tela · ⚙️ Ajustes → 🖥️ Interface |
| 10 | GTAO atravessando os tokens | ✅ | |
| 11 | SSR com quadrado nos tokens | ✅ | |
| 11 | Água "ao redor" reta; terreno elevado; água em volume com mundo aquático | ✅ | Costa irregular, ilha, lagoa; plataforma/fosso; volume com alças ▲▼ |
| 12 | Água "tapete fino"; natação; fôlego; quão bem o token nada | ✅ | Paredes d'água, fundo real, 🫁 Fôlego, perícia 0–100 |
| 13 | Tempo e sombras aos trancos | ✅ | Relógio e sombra do sol suaves |
| 14 | Início/fim de combate com animação, música e sons | ✅ | ⚔️ Combate → cinemática (pode ficar sem som) |
| 15 | Escalada de braços cruzados | ✅ | Braços e pernas abertos, alternando |
| 16 | Laser do mamute no cursor | ✅ | Tecla R |
| 17 | 3ª pessoa: câmera pelo mouse com uma tecla | ✅ | Tecla Y (configurável); botão direito continua |
| 18 | Aba com todos os itens para o mestre | ✅ | 🧺 Itens (~450 itens) |
| 19 | Embriaguez pelo botão direito, só o mestre | ✅ | |
| 20 | Bolas verdes piscando na vila | ✅ | Vaga-lumes sobravam de outro mapa e acendiam rápido demais |
| 21 | Ferramentas do mestre bloqueadas para jogadores | ✅ | ⚙️ Ajustes → 🔐 Ferramentas e abas dos jogadores |
| 22 | Configurações de mapa e itens nos menus do mestre | ✅ | 🗺️ Cena (abas) e inspetor com todos os parâmetros |
| 23 | Comida, água e doce baixam a embriaguez | ✅ | |
| 24 | Escalada atravessando paredes e telhados | ✅ | |
| 25 | Fome e sede com limite | ✅ | 🍖 Necessidades |
| 26 | Visão em slider; botão direito na lista de tokens | ✅ | |
| 27 | Sentar com os braços para frente | ✅ | |
| 28 | Escada como terreno, sem E | ✅ | |
| 29 | Mamute derrubando o FPS | ✅ | Metade dos triângulos + modelo de longe |
| 30 | Montarias feias | ✅ | Cavalo, cavalo de guerra, mula, camelo, lobo, elefante + urso de guerra |
| 31 | Lousa atrás das carteiras | ✅ | |
| 32 | Armas nas mãos | ✅ | Boneco, PNG, modelo; imagem comum na borda da silhueta |
| 33 | Lanterna inclinada para cima | ✅ | |
| 34 | Ficha automática para inimigos, aliados e montarias gerados | ✅ | |
| 35 | Montaria morta cai e sangra | ✅ | |
| 36 | Animal morto montável; veículo destruído | ✅ | |
| 37 | Morto usando armas | ✅ | Bloqueado no cliente e no servidor |
| 38 | Bateria da lanterna zerando ao largar | ✅ | |
| 39 | Arrastar itens para o mapa e para um jogador | ✅ | |
| 40 | Ficha aleatória para todo personagem novo | ✅ | D&D, T20, Ordem, CoC, genérico |
| 41 | Rastro de tinta nas armas japonesas | ✅ | |
| 42 | Todos os sons editáveis pelo mestre | ✅ | 🔊 Sons (392 sons) |
| 43 | HUD de combate mais bonita e ajustável | ✅ | |
| 44 | Mixer de volume por jogador | ✅ | ⚙️ Ajustes → Voz e microfone |
| 45 | Chuva, neve e grama dentro das casas | ✅ | |
| 46 | Quantidade e altura da grama, editável depois | ✅ | |
| 47 | Fogo que se espalha e carboniza | ✅ | |
| 48 | Modo de edição universal (Criativo do The Sims) | ✅ | F4 |
| 49 | Mestre edita absolutamente tudo | ✅ | Modo Criativo + "Todos os dados" |
| 50 | Token travado enquanto o dado da escalada rola | ✅ | |
| 51 | Queda de lugar alto com dano | ✅ | Regra editável pelo mestre |
| 52 | Vento mais forte e aleatório | ✅ | |
| 53 | Letreiros editáveis | ✅ | |
| 54 | Fogo invertido no 3D + slider de volume do fogo | ✅ | |
| 55 | Sacudir árvore derruba frutas/flores | ✅ | |
| 56 | Todos os veículos utilizáveis | ✅ | Veículos de enfeite trocados automaticamente |
| 57 | Cidade grande com todos os estabelecimentos e NPCs | ✅ | |
| 58 | Formatos variados e quantas construções de cada tipo | ✅ | |
| 59 | Conversa entre tokens (agradável/tensa/desagradável) | ✅ | |
| 60 | Igreja | ✅ | |
| 61 | Vilas e cidades de terror inteiras | ✅ | 🏚️ Vila assombrada · 🌆 Cidade fantasma |
| 62 | Masmorras com puzzles | ✅ | 🧩 Masmorra de enigmas: 8 tipos, o mestre escolhe, edita a solução e reseta |
| 63 | Todas as raças de D&D | ✅ | 54 raças / 108 opções |
| 64 | Todos os equipamentos de D&D no criador | ✅ | |
| 65 | Monstros com billboard, aleatórios e exércitos | ⚠️ | Monstros desenhados de um lado só |
| 66 | Acampamentos de monstros | ✅ | Goblins, orcs, kobolds, gnolls, bugbears; também dentro de outros mapas |
| 67 | Cidade medieval com muralha e castelo | ⚠️ | Castelo de 3 andares, 201 NPCs, campos com animais, rio e acampamentos; pesada (36–60 ms por quadro em "alta") |
| 68 | Estantes com livros de verdade, PNG, comprar/alugar | ✅ | |
| 69 | Calendário (também no celular) | ✅ | |
| 70 | Bexiga, intestino, fedor, nojo, vômito | ⚠️ | O fedor não é barrado por paredes |
| 71–74 | Descarga, itens no vaso, entupir pelo tamanho, tamanhos dos itens | ✅ | |
| 75 | Vaso entupido inunda respeitando portas e paredes | ✅ | |
| 76 | Desentupidor | ✅ | |
| 77 | Vaso destruído jorra água | ✅ | |
| 78 | Hidrantes, mangueira, caminhão de bombeiros | ✅ | Jato com F7; mangueira no carretel ou no hidrante |
| 79 | Torneiras e recipientes | ✅ | Encher em torneira, poço, rio/lago; beber, jogar, apagar fogo pequeno |
| 80 | Mortos não interagem | ✅ | |
| 81 | Caído de bêbado continuava andando | ✅ | |
| 82 | Morte por cenário (carro, banco…) | ✅ | |
| 83 | Ragdoll leve com sangue escorrendo | ✅ | |
| 84 | Sangue espirrado na direção do corte (quantidade do mestre) | ✅ | |
| 85 | Barro na chuva | ✅ | Pés/canelas e corpo; chuveiro, água funda e mangueira limpam |
| 86 | Chuveiros e sujeira/suor | ✅ | |
| 87 | Cansaço, dormir, descanso curto/longo | ✅ | |
| 88 | Fontes termais | ✅ | |
| 89 | Examinar objetos em 3D | ✅ | |
| 90 | Notas, cartas, pergaminhos e livros 3D | ✅ | |
| 91 | Produtos com marcas-paródia | ✅ | 65 produtos |
| 92 | Frio na neve | ✅ | |
| 93 | Fogueiras e lareiras | ✅ | |
| 94 | Roupas quentes e força das fontes de calor (mestre) | ✅ | |
| 95 | Tremer de frio e pele perdendo a cor | ✅ | |
| 96 | Mestre desmembra qualquer parte | ✅ | |
| 97 | Sentar no chão por classe (escolha do jogador) | ✅ | |
| 98 | Encostar na parede/árvore; posturas nos assentos | ✅ | |
| 99 | Estilos de andar | ✅ | 9 estilos |
| 100 | Chuva abafada dentro de casa | ✅ | |
| 101 | Danças | ✅ | 8 danças |
| 102 | Boates | ✅ | |
| 103 | Show de luzes | ✅ | |
| 104 | Música por área | ✅ | |
| 105 | "Bola de luz" no para-brisa | ✅ | |
| 106 | Pinheiros e arbustos | ✅ | Também ficaram mais leves |
| 107 | Ar-condicionado e aquecedor por cômodo, controle remoto | ✅ | |
| 108 | Temperatura e animações de frio/calor | ✅ | |
| 109 | Consumíveis gelados/quentes com buff | ✅ | |
| 110 | Sorveterias | ✅ | |
| 111 | Cafeterias | ✅ | |
| 112 | Estados com animação definidos pelo mestre | ✅ | 11 estados + editor |
| 113 | Dinheiro dos NPCs e venda | ✅ | |
| 114 | Valor dos itens (moedas de D&D / reais) | ✅ | |
| 115 | Criador de monstros de terror (só mestre) | ⚠️ | Pintura 2,5D de 8 lados, não modelo 3D |
| 116 | Portas trancadas, chaves, arrombar com PV | ✅ | |
| 117 | Glory kill / Poupar / Desmaiar | ✅ | |

## Desempenho e travadas (medido nesta máquina, Edge sem janela, com outros testes rodando)

| Situação | Antes | Depois |
|---|---|---|
| Jogadora entrando numa mesa com vila pequena | ~50–62 s | 3–7 s |
| 1º token numa cena vazia | 1,2 s (alta) / 2,7 s (ultra) de tela parada | 0,37 s / 0,5 s, uma vez por sessão |
| Acender a 1ª lanterna em "ultra" (com os efeitos novos) | 1,5 s | sem shader novo, pior quadro 86 ms |
| Efeitos visuais novos em "alta" | +3 ms por quadro | +0,3 ms (DoF/volumétrica opcionais) |
| Vegetação de uma floresta grande em "ultra" | 69 ms de GPU | 8 ms |
| Cidade grande (agora 4.700 objetos, 196 NPCs) | — | 36–43 ms por quadro em "alta" com LOD (182 ms sem) |

## Limitações honestas

- **Monstros do bestiário (65)** têm um lado só desenhado (espelhado), sem as 8 vistas dos bonecos.
- **Criador de terror (115)** é pintura 2,5D de 8 lados (não modelo 3D); braços extras não são desmembráveis.
- **Fedor (70)** é um raio: atravessa paredes.
- **Voz pelo servidor** usa ~16 KB/s por pessoa falando; depende da conexão do servidor da mesa.
- **YouTube** toca sincronizado, mas não passa pelos efeitos nem pela música por área.
- **Cidade grande** aparece aos poucos enquanto os gráficos são preparados (~20 s até tudo); é mais pesada que a antiga.
- **Cidade medieval grande (67)** tem ~1 milhão de triângulos: 36–60 ms por quadro na visão geral em "alta" (igual à cidade
  moderna grande) e alguns segundos de preparo ao criar; os animais dela são decorativos.
- **Masmorra de enigmas (62):** o reset não desfaz o que uma corrente de alavancas da V4 disparada pelo enigma mudou depois.
- **Câmera de 3ª pessoa** ainda atravessa paredes.

## Testes

Bateria em `tools/qa/` (README lá): `tests/smoke.mjs` (vila e `MAP=city`), `tests/voice.mjs` e os testes de cada
pacote (`tests/v5*_*.mjs`), mais os de travada (`hitch.mjs`, `spawnhitch.mjs`, `tokenhitch.mjs`, `joinprof.mjs`).
