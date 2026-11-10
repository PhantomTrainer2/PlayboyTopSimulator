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
