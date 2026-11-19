## Desempenho: andar com o token não derruba mais o FPS

**O que mudou**

- **Mover o próprio token** (arrastando no tabuleiro ou andando em 3ª pessoa) não faz mais o jogo cair para 10–20 FPS.
  A causa era a névoa de guerra: a cada passo, o jogo recalculava do zero o que o personagem enxerga **e** a área
  iluminada por todas as luzes do mapa (numa cidade, centenas de postes e lâmpadas). Agora só é recalculado o que mudou:
  a visão de quem andou; as luzes paradas ficam guardadas e só são refeitas quando uma porta abre perto delas, um objeto
  muda ou a própria luz se mexe.
- **Visão do Grupo e Visão do Selecionado** (mestre) não travam mais enquanto os jogadores andam — pelo mesmo motivo.
- **Arrastar e andar** ficaram mais leves também por dentro: a colisão com paredes, a altura do chão (escadas, pisos de
  cima, pontes), os passos e o abafamento do som atrás das paredes agora olham só o que está perto do personagem, em vez
  de percorrer o mapa inteiro.
- **Mapas grandes no geral** (mesmo parado) ficaram mais leves: menos trabalho repetido a cada quadro com objetos
  parados, com as sombras e com a "bolha" que mostra o personagem atrás das paredes. NPCs **longe e fora da tela**
  animam com menos frequência (quem está na tela anima igual a antes).
- **Água na tela** (chafariz, lago, rio, fosso): o cálculo da espuma e da cor da água agora considera só o que está em
  volta da água e, com a câmera parada, reaproveita o quadro anterior — o resultado na tela é o mesmo.
- A área já explorada da névoa continua sendo lembrada, mas é gravada sem dar "engasgos" a cada poucos segundos.

**Quanto melhorou** (qualidade "Média", medido no computador de testes — no seu PC os números serão outros, mas a
proporção é parecida):

| Situação | Antes | Depois |
|---|---|---|
| Cidade média — jogadora arrastando o token | ~28 FPS (quedas a 10) | ~80 FPS |
| Cidade média — jogadora andando em 3ª pessoa | ~10 FPS | ~44 FPS |
| Cidade média — mestre na Visão do Grupo com a jogadora andando | ~13 FPS | ~56 FPS |
| Cidade média — mestre na Visão do Selecionado | ~13 FPS | ~61 FPS |
| Cidade média — jogadora parada | ~56 FPS | ~77 FPS |
| Cidade de terror — jogadora andando em 3ª pessoa | ~5 FPS | ~40 FPS |
| Cyberpunk — jogadora arrastando / andando | ~14 / ~6 FPS | ~42 / ~30 FPS |
| Vila — jogadora andando em 3ª pessoa | ~3 FPS | ~37 FPS |

**Como usar:** nada a fazer — vale para todos automaticamente, e o visual é o mesmo (nenhum ajuste gráfico mudou).
Se ainda faltar FPS num PC mais fraco, em ⚙️ Ajustes → Gráficos: "Sombras dinâmicas" é o que mais pesa nos mapas
grandes; "Escala de resolução" abaixo de 1 também ajuda. A cidade medieval grande continua sendo o mapa mais pesado.

## Desempenho, segunda rodada (o que mudou para você)

- **Viajantes não nascem mais dentro do rio.** Na cidade medieval, dois viajantes paravam no leito do rio, sob a ponte.
  Agora nascem na estrada seca. O gerador também confere todos os mapas: nenhum NPC ou monstro nasce dentro d'água
  sem estar nadando (se achar algum, leva para a margem).
- **Ligar profundidade de campo e luz volumétrica** (Ajustes, Gráficos) agora prepara os efeitos em segundo plano antes
  de aparecerem. Na nossa medição não houve travamento antes nem depois, então ainda não dá para prometer um ganho.
- **Primeiro carro da sessão**: o pico ficou perto de 75 ms na nossa máquina (antes, de 85 a 430 ms em outras rodadas).
  O primeiro token comum ainda pesa (cerca de 400 ms na nossa medição) e segue em aberto.
- **Mapas grandes** (cidade, cidade medieval, vila, terror): a otimização de desenho (menos chamadas de desenho) não
  foi feita nesta rodada.

## P4 — Tabela antes → depois (chamadas de desenho, mesma sessão, qualidade "média")

Mesma sessão, lote de construções desligado e depois ligado (`tests/v7p4_calls.mjs`, semente 3, tamanho médio).
Chamadas = mediana por quadro (principal + sombra). Os tempos de quadro desta rodada são ruído da máquina e não foram usados.

| Mapa | Chamadas (sem agrupar) | Chamadas (agrupado) | Redução |
|---|---|---|---|
| Cidade média | 526 | 519 | 1% |
| Vila média | 344 | 317 | 8% |
| Cidade medieval média | 1.022 | 991 | 3% |

Meta da V7 (30% menos na cidade, vila e medieval): NÃO atingida. O que ficou para depois: instanciamento de repetidos
(cercas, árvores, postes, tochas, cadeiras, veículos iguais), que é a alavanca grande que falta.

O agrupamento de construções segue DESLIGADO por padrão, com o interruptor em Ajustes → Gráficos. Motivo: a 1ª
acendida da lanterna não passou no critério com ele ligado (e também não passou com ele desligado, então o problema
não é só dele), e uma rodada de 5 disparou a proteção por erro de WebGL. Quando ligado, se algo der errado o próprio
agrupamento se desliga nesta sessão e o jogo segue normal (com um aviso discreto).

## Agrupamento de objetos repetidos (P5) — NÃO LIGADO POR PADRÃO

Existe um interruptor novo em Ajustes → Gráficos: "Agrupar objetos repetidos" (desligado em todas as qualidades).
Ele junta props estáticos iguais (mesma geometria e mesmo material) num desenho só por quadra de 48 m. Medido,
o ganho é pequeno (abaixo), por isso não foi ligado por padrão. Quando ligado, quem está selecionado ou sendo editado
sai do grupo na hora; se a montagem der problema, o agrupamento se desliga sozinho nesta sessão.

Chamadas de desenho (principal + sombra), mesma sessão, lote de paredes desligado, qualidade "média", semente 3, câmera
da sonda `v7p3_probe` (visão geral):

| Mapa | Sem agrupar | Com agrupar | Redução |
|---|---|---|---|
| Cidade média (3.895 objetos) | 804 | 800 | 0,5% |
| Cidade medieval média | 1.808 | 1.732 | 4,2% |

Não chega perto dos 30% pedidos. Os grupos atingem sobretudo pisos, tetos, lâmpadas, vasos e mobília; veículos,
árvores de movimento e tochas com luz ficam de fora (ver `tools/qa/v7/agents.md`, seção P5).
Observação: uma rodada inicial mostrou 1.125 → 780 na cidade média, mas essa queda NÃO foi reproduzida e não veio do
agrupamento (naquela rodada nenhum grupo foi criado); a causa ficou em aberto.

## Desempenho, terceira rodada (o que mudou para você)

- **Objetos fora da vista deixam de ser atualizados a cada quadro.** Numa cidade grande, os milhares de
  objetos que estão dentro de prédios longe da câmera (ou pequenos e muito distantes) não são mais "animados" a cada
  quadro: são atualizados a cada meio segundo, e recebem o tempo acumulado quando voltam à vista. O visual é o mesmo.
- **Agrupamento de objetos repetidos (Ajustes → Gráficos):** continua desligado por padrão. Medido de novo: ganho de
  0,4% a 1% na cidade média e de 4% na cidade medieval, bem abaixo do que justificaria ligá-lo por padrão. Quando ligado,
  um objeto selecionado agora sai do grupo corretamente (antes isso não acontecia com objetos soltos).
- **Veículos estacionados** não mudaram nesta rodada: são cerca de 14% a 16% do desenho numa visão de rua ou geral, e
  não há como reduzi-los sem mexer na aparência ou no dano dos carros. Fica para uma rodada própria.

## Desempenho, quarta rodada (cyberpunk: interiores e portas de fachada)

- **Interiores de prédio já saíam do desenho longe da câmera; continuam saindo.** Medido de novo: com a câmera de fora e
  a mais de 26 m, nenhuma parede, porta ou piso interno de prédio aparece desenhado. Na vista de meia altura, o que
  ainda é desenhado é fachada (paredes externas), porta de entrada e rua. Dentro do prédio os interiores voltam.
- **Portas de entrada (fachada) somem na vista aérea (câmera acima de 40 m) e longe (mais de 60 m no chão).** Voltam ao
  descer ou aproximar. Fachadas, telhados e tokens não mudam.
- **Lote de construções (Ajustes → Gráficos → "Agrupar construções", ainda desligado por padrão):** ao ligar, o lote
  desenhava de novo paredes de interior que o corte de andar tinha escondido. Corrigido: só entra no lote parede
  presente na cena e não escondida. Com o lote ligado, a cena cyberpunk cai cerca de 22% no topo e na meia altura.
- **Números (cyberpunk grande, semente 4, qualidade alta; chamadas de desenho por quadro inteiro):**

| Configuração | topo | meia | rua |
|---|---|---|---|
| Antes (padrão) | 2.773 | 2.567 | 409 |
| Depois (padrão, com corte de portas) | 2.420 | 2.240 | 414 |
| Antes com lote ligado (corrigido) | 2.134 | 1.959 | 380 |
| Depois com lote ligado e corte de portas | 1.794 | 1.641 | 382 |

- **Meta NÃO atingida:** o objetivo era 1.580 no topo e 950 na meia altura. O que sobra é fachada (paredes externas),
  ruas (pisos sem prédio), tokens e telhados, que ficam visíveis por regra. Para chegar perto seria preciso fundir as
  ruas e as fachadas de forma mais agressiva ou mexer em sombra, o que muda a aparência.
- **Outros temas (corte de portas, padrão, mesma sessão):** cidade moderna 2.260 → 1.920 no topo (−15%); Tóquio
  2.410 → 2.043 (−15%); cidade medieval 3.262 → 2.965 (−9%); vila 1.234 → 974 (−21%). Na rua, −3% a −10%.
- Para testar o antes/depois na mesma sessão existe a opção de sessão `app.settings.cityLodDoors` (padrão ligado).
- **Ainda não feito:** ligar o lote de construções por padrão (precisa de medição com máquina livre e da espera de
  montagem, que hoje derruba o lote na sessão se passar de 500 ms); fundir as ruas e os veículos da vista aérea.

## Preparando gráficos (nota ao usuário)

Ao entrar numa mesa ou trocar a qualidade gráfica, o jogo pode mostrar **"Preparando gráficos… N%"**. É o aquecimento dos shaders (os programas que a placa de vídeo precisa montar antes de desenhar): feito antes de você agir, para que o primeiro token, o primeiro andar ou o primeiro golpe não travem depois.

- O aviso some quando termina, ou depois de 20 s (aí o jogo libera e continua preparando em segundo plano).
- Botão **Pular** no próprio aviso.
- Em ⚙️ Ajustes → Gráficos: **"Pré-compilar gráficos ao entrar"** (ligado por padrão). Desligado, nada é preparado antes: os shaders são montados na hora do uso, e o primeiro uso pode travar.
- Trocar só o brilho, a exposição ou o campo de visão não mostra o aviso.
- Em máquinas sem GPU de verdade, o tempo do aviso é maior (a compilação roda na CPU). Nos nossos testes, a troca para "Ultra" ficou entre 18 e 22 s, então pode ser que o teto de 20 s seja atingido.

## K4 (aquecimento, GPU real)
- 1º token de imagem: 0 programas em ultra; 1 programa em alta e média (~0,8–1,2 s de quadro). Origem: composer (`ScenePass.render`), ainda não corrigida.
- 1º token GLB: 0 programas, pior quadro 76 ms (antes: 1 programa, 0,85–1,6 s), por causa do remendo de molhado/tingimento no prewarm do modelo.
- Overlay: ultra bate o teto de 20 s; média ~8,9 s; alta 2,5–18 s (variável). Meta ultra (≤20 s) quase atingida sem o teto; alta e média variam entre rodadas.

## Medições de hitch com aquecimento assentado
Pior quadro e programas novos depois que o aquecimento de shaders assenta (uma execução por preset). Primeiro token: 20 ms e 0 (alta), 19 ms e 0 (media). Lanterna 1ª vez: 15 ms e 2 (alta), 11 ms e 0 (media). Carro farol 1ª vez: 17 ms e 0 (alta), 13 ms e 0 (media). Pisos na troca de andar: 35 ms e 0 (alta), 21 ms e 0 (media). Primeiro golpe com tinta: 22 ms e 0 (alta), 25 ms e 0 (media). Todos dentro do critério (≤3 programas novos e pior quadro <100 ms).
