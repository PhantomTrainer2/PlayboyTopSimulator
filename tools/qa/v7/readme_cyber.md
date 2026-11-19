# Cidade Cyberpunk: o que mudou (item 2)

## O que você vê agora
- **Prédios com fachada de janelas acesas**: os prédios de vários andares têm janelas em grade, a maioria acesa, em cores neon (rosa, ciano, laranja, verde, roxo, amarelo).
- **Letreiros verticais e painéis de LED** nas fachadas, com kanji, inglês e palavras como HOTEL, ARMAS e 24H.
- **Faixa de neon no topo** dos prédios e nas quinas, com brilho de cor no chão em frente.
- **Brilho colorido no chão** mais forte, visível nas calçadas e ruas à noite.
- **Torres e arranha-céus** com recuos, torres gêmeas, agulha, helipad ou antena com farol vermelho, e versões destruídas com fumaça e fogo.
- **Névoa noturna** mais escura e com menos excesso de roxo, para as janelas e o neon aparecerem.

## Como usar
- Escolha o tipo **Cyberpunk** no diálogo de gerar mapa. Tamanho "grande" tem mais quadras com prédios.
- Para ver o efeito completo, use a qualidade **alta** ou **ultra** à noite. Em "média" o brilho do chão e o reflexo nas poças são menores.

## Limitações conhecidas
- O mapa grande ainda pesa mais que a cidade moderna grande (cerca de 10% a 40% a mais de chamadas de desenho na vista de cima). A redução de custo ainda não foi concluída.
- Hologramas grandes, blimps de propaganda, gente com implantes e carros andando **ainda não foram feitos**.
- Algumas quadras continuam vazias (blocos escuros na vista de cima).

## Atualização (desempenho, U-perf)
- Carros estacionados longe da câmera (mais de 150 m) deixam de ser desenhados, o que deixa a cidade cyberpunk grande
  mais leve. Carros perto continuam aparecendo, inclusive na vista de cima.
- Ainda não mudou: quadras vazias escuras no topo, bairros diferentes entre si e becos. Isso fica para a próxima rodada.

## Atmosfera (novidades desta rodada, parcial)
- **Horizonte poluído**: faixa verde-ácida e laranja-magenta no limite da cidade, atrás dos prédios de fundo.
- **Relâmpagos de neon ao longe**: clarões magenta e ciano que piscam a cada 5 a 14 segundos.
- **Monotrilho elevado**: trilho com faixa de luz ciano sobre a avenida mais longa, com dois trens que passam.
- **Chuva ácida**: o traço da chuva fica verde-ácido no mapa cyberpunk.
- **Vapor de bueiro**: pequenas nuvens de vapor em alguns cruzamentos.
- **Névoa por zona**: a cor da névoa muda conforme a parte do mapa (magenta, ciano, verde, laranja).
- **⚙️ Ajustes (mestre)**: seção "Atmosfera cyberpunk" para ligar ou desligar cada parte na sala.

## Sons e intensidade (nesta rodada)
- **Sons ambientes da cidade cyberpunk**, feitos na hora pelo navegador (sem arquivos de áudio):
  - **Trânsito ao longe**: um ronco baixo que sobe e desce devagar.
  - **Vozes ao longe**: um murmúrio de multidão, com pulsação lenta.
  - **Sirene ocasional**: uma sirene a cada 25 a 70 segundos, para um lado ou para o outro.
  - **Música de bar**: perto de um letreiro BAR (até dois bares ao mesmo tempo, dentro de 45 m), um acorde em loop com baixo e chiado de chimbal, que fica mais baixo quanto mais longe você está.
  - **Zumbido de neon**: continua como antes.
- Os sons saem pelo mixer de **Ambiente**: o volume mestre e o de Ambiente já valem.
- **Intensidade por categoria** (mestre, em Ajustes): além de ligar ou desligar, cada categoria tem um controle de 0 a 100%.
  - **Hologramas, drones/blimps e vapor de bueiro**: a porcentagem é a quantidade de objetos mostrados (sempre os mesmos).
  - **Névoa por zona**: quanto a cor da zona aparece na névoa.
  - **Sons**: o volume de todos os sons da atmosfera.
  - **Monotrilho e chuva ácida**: só ligar ou desligar (não têm controle de quantidade).

## Limitações desta rodada
- A música de bar não é bloqueada por paredes: some só pela distância.
- Os sons não mudam por bairro; são os mesmos em toda a cidade.
- A névoa por zona usa quadrantes do mapa, não bairros reais, e a diferença de cor é discreta no horizonte.
- Os respingos das poças continuam com a cor padrão da chuva.
- O botão **Atmosfera toda** não desliga o relâmpago de neon nem o horizonte poluído (são leves); para tirar, use os outros controles.

## Rodada de bairros (U-bairros, parcial — o que não mudou)
- **Bairros**: a paleta e os lotes por região (corporativo no centro, neon no anel do meio, docas, industrial, favela e
  ruínas na borda) continuam os da rodada anterior. Nesta rodada não houve mudança visual: os prints de cima, de meia
  altura e de rua mostram quadras cheias e neon colorido, mas os bairros ainda se distinguem pouco.
- **Desempenho (ainda acima da meta)**: na vista de cima, o cyberpunk grande desenha cerca de 3.100 chamadas por
  quadro contra cerca de 1.050 da cidade moderna grande (mesma máquina, mesma semente). A meta é até 70% da cidade.
  Na vista de meia altura a diferença é parecida (cerca de 2.700 contra 710). Na rua as duas ficam perto (cerca de 490 contra 440).
  Causa principal: cerca de 445 peças de piso na vista de cima (a cidade tem cerca de 100), além de mais prédios e postes.
- **Agrupar construções e agrupar objetos repetidos** (Ajustes → Gráficos): ligá-los no cyberpunk fez o número de
  chamadas SUBIR (cerca de 3.700 na vista de cima). Por isso não foram ligados para o cyberpunk.
- **Criar um mapa grande demora**: nesta máquina de teste, o cyberpunk grande levou cerca de 2 minutos e meio para
  criar (a cidade moderna, cerca de 1 minuto). Parte disso é a máquina de teste sem placa de vídeo de verdade.
- **Becos estreitos e passarelas andáveis**: não feitos nesta rodada.

## Atualização (desempenho, rodada 3)
- O piso das ruas e pátios de cada quadra agora é uma peça só (uma por quadra, em vez de uma por retângulo). Visual: as faixas ficam com cor lisa por região, sem a textura de asfalto/pedra. Os lotes com objetos (praça, fliperama, contêineres) continuam como antes.
- Na vista de cima, o mapa cyberpunk grande agora desenha cerca de 2.200 peças por quadro (antes ~3.100). A cidade moderna grande desenha cerca de 1.900 na mesma conta, então o cyberpunk ainda pesa mais de cima. Na rua, ele já desenha menos que a cidade.
- Ainda não mudou: criação do mapa (demora mais que a cidade), bairros mais distintos, becos e poças agrupadas.

## Carros andando pelas ruas (item 26)
- **Carros de verdade na cidade**: no mapa Cyberpunk, carros andam pelas ruas nas faixas, respeitam mão única em algumas
  ruas estreitas e usam duas faixas por sentido nas avenidas.
- **Semáforo e prioridade**: cruzamentos grandes têm semáforo (troca a cada 12 s); nos menores, quem chega primeiro passa
  primeiro. Um carro não entra no cruzamento se a rua de saída estiver cheia.
- **Batem em tudo que está na frente**: param atrás de outro carro, de carro estacionado, de um carro de jogador e antes de
  paredes. Uma parede que atravessa a rua faz os carros pararem antes dela.
- **Pessoas bloqueiam a rua**: um token parado na faixa faz o carro parar antes, sem dano.
- **Atropelamento** (ainda não verificado nos testes): a intenção é que uma pessoa que surja logo à frente de um carro rápido
  leve dano (o mesmo dano de batida da mesa) e o carro pare por alguns segundos.
- **Carros voando**: poucos carros passam em altura, acima dos prédios. São só visuais: param se houver alguém voando
  na mesma altura à frente deles.

### Como usar (mestre)
- ⚙️ Ajustes > **🌃 Atmosfera cyberpunk (mestre)** > **Tráfego de carros nas ruas**: liga e desliga. Vem ligado.
- **Densidade** (logo abaixo): padrão 25%, com até 40 carros no chão e 6 voadores. Em 100% a cidade fica bem movimentada.
- O tráfego só aparece no mapa Cyberpunk gerado depois desta versão (ele guarda o desenho das ruas no mapa). Mapas
  Cyberpunk antigos e outros temas não têm carros.

### Limitações
- Carros de tráfego não podem ser assumidos pelos jogadores (não dá para entrar num carro do tráfego).
- Os carros andam só nas ruas: prédios e paredes bloqueiam, mas o tráfego não sabe desviar de objetos pequenos de rua (lixeiras, bancos, postes).
- Carros do tráfego não reagem a pessoas que correm para a rua de propósito: só param ou batem.
- A quantidade de carros é o que a densidade pede; em mapas enormes eles ficam concentrados perto das ruas principais.

## Bairros nas bordas (Cyber 6a, parcial)
- **Prédios de região nas bordas**: docas, industrial, favela e ruínas agora têm prédios próprios (paredes na cor do bairro,
  telhado plano e uma faixa de neon voltada para a rua). Antes, as bordas quase não tinham prédio com cor de bairro.
- **Lojas de borda**: oficina mecânica, mercado negro e loja de armas vão para as quadras mais externas.
- **Torres de borda sem torre central**: a quadra vazia da borda não ganha mais a torre no meio; o espaço vira prédio de região e lotes.
- **Cor da torre por bairro**: as torres do centro e do anel do meio usam a cor de fachada e o neon do seu bairro.

### Limitações desta rodada
- Os prédios de borda NÃO têm interior (são cascas); não dá para entrar neles.
- Moradores dentro de prédios: já existem 24 (moradores e crianças em apartamentos e casas, sentados nos móveis).
  Não foram acrescentados novos; os 48 NPCs de rua são vendedores e fregueses de barraca, que não foram tirados da rua.
- Custo: mapa grande ~+3% de entidades; na vista de cima ~+5% de chamadas de desenho (acima da meta de 3%), na meia altura e na rua ~+1%.

## Cyber 7 (parcial): becos, passarelas e escada de incêndio andável
- **Becos estreitos (2,2 m)**: em quadras grandes (≥ 18 m), 1 beco por quadra quando há um vão livre de rua a rua.
  Piso escuro próprio, lixeira encostada na parede (sobram 1,6 m livres), neon, vapor, fios, gato e ratos (sem colisão).
  Não são arestas de tráfego: os carros não entram neles.
- **Passarelas elevadas**: 4 por mapa (grande e médio), tabuleiro a 5,4 m sobre a rua (acima dos carros), escada sólida
  de 12 degraus de 0,45 m em cada ponta, fora da pista, com corrimão de colisão e filete de neon. Não ficam sobre o trecho
  mais longo (monotrilho) e ficam a ≥ 10 m de cruzamentos. Os pilares são as próprias escadas, na calçada.
- **Escada de incêndio andável**: prédios com 3+ andares. Sobe da calçada até o telhado em lances zigue-zague (degraus de
  0,45 m), com patamares e corrimão de colisão. O patamar do topo avança 1,2 m sobre o telhado, porque o raio do motor não
  acerta a malha do telhado (ver limitações).
- **Fachadas**: a pele cyber-facade agora tem colisão 'none' (antes, a caixa padrão de 0,8 m bloqueava a calçada).
- Verificado no Node (semente 4/6/9, grande e média): validador 0 erros; entidades +2,3% a +3,4% (grande); distritos ok.
- Verificado no navegador (`tools/qa/tests/v7z_cyber_walk.mjs`, semente 4 grande): passarela 1 e 2 (sobe a escada,
  cruza o tabuleiro a 5,465 m, desce; por baixo, no chão, nada bloqueia); beco de ponta a ponta sem bloqueio;
  escada de incêndio 2: sobe todos os lances e chega ao patamar do topo (18,84 m) sem bloqueio.

## Limitações (Cyber 7)
- **Escada de incêndio 1 (semente 4)**: o passeio bloqueia num patamar intermediário, encostado na parede externa do prédio
  (causa não isolada; suspeita: folga entre a faixa do lance e a face da parede). Ainda NÃO resolvido.
- **Telhado**: o raio do motor (surfaceHeightAt) não acerta a malha do telhado de prédio gerado, então andar sobre o telhado
  em si não funciona; por isso o patamar do topo tem laje própria.
- **Ordem do piso e do telhado**: a escada depende da visão de telhados (cityLod ligada oculta o telhado de prédio longe da
  câmera). O teste desliga a LOD.
- **Não medido**: custo de desenho (v7ub_attr, 3 repetições) antes/depois. Os testes de regressão listados em Cyber 7
  (v5p_validate com semente 4/9, v6e_themes, v7u_atmos, v7z_traffic no navegador, smoke, etc.) NÃO foram rodados
  nesta rodada; só os de Node (districts, people, traffic_sim) e o walk novo.
- Carros do tráfego: passarelas não estão no grafo de ruas (não bloqueiam carros); a passagem "por baixo" foi testada
  com um token no chão, não com carros.

## Cyber 8 — orçamento e becos/escadas (atualização)
- **Orçamento (mapa, sem tráfego, cyberpunk grande, qualidade alta, sementes 4/6/9, média)**: entidades +3,7% contra o
  commit af8b62f (meta até +4%); draw calls na vista de cima +0,4% e na de meia altura −3,5% (meta até +3%); na rua −5,7%.
  Números por semente em `agents.md` (seção "Cyber 8/9").
- **O que saiu para caber no orçamento**: menos prédios nas bordas (chance de 45% para 20% por quadra); o emissor de
  fumaça e os fios de energia do beco; um rato por beco (antes 1 a 2); peças de borda com chance de 35% para 20%; o piso
  escuro do beco agora faz parte do piso da quadra (mesma peça, cor própria). Os becos, as passarelas e as escadas
  de incêndio continuam andáveis.
- **Escadas de incêndio**: a chance de uma escada em prédio alto subiu de 70% para 85%, para que o mapa tenha pelo menos
  uma escada andável nas sementes 4, 6 e 9 (com menos prédios de borda, a semente 4 e a 9 ficavam sem escada).
- **Tráfego**: carros não somem mais no fim de uma rua sem saída quando há outro caminho; o dano de atropelamento
  informa qual carro bateu.
- **Limitação**: as draw calls mudam de uma execução para outra, porque os modelos de carros estacionados são sorteados
  com o mesmo gerador do mapa (qualquer mudança no sorteio troca os modelos). As entidades são estáveis; as chamadas
  têm uns ±100 de variação por semente.
- **Carros do tráfego** entram na conta de draw calls quando o tráfego está ligado (uns 110 a 120 desenhos na vista de cima
  na semente 4). A medição de orçamento é feita com o tráfego desligado (`TRAFFIC=0`).
