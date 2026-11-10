# Relatório da Versão 6 — os pedidos do "Claudio4"

Legenda: ✅ feito e testado no app · ⚠️ feito, com limitação importante (explicada no fim).
Como usar cada recurso: veja a seção **🆕 Versão 6** no [README](../README.md). Testes automáticos: `tools/qa/tests/v6*`.

| # | Pedido | Situação | Onde / observação |
|---|---|---|---|
| 1 | Título "PlayboyTop Simulator" | ✅ | Aba do navegador, lobby, aba da mesa, log do servidor, README |
| 2 | Estruturas duplicadas (computadores um dentro do outro) — checar tudo | ✅ | Mesa de escritório já tinha monitor (o computador extra saiu); louça/vela dentro dos pratos servidos; luz de emergência sobre a do teto; peças repetidas dentro de assets (balcão da cafeteria, lámen, mesa de tortura). Varredor `v6d_dups` em todos os mapas: zero |
| 3 | Mar desenhado por cima da terra; vida marinha embaixo da terra | ✅ | Mar 64.800 → ~37–47 mil triângulos; leito −35%; corais/peixes não nascem sob terra |
| 4 | Grama por cima da água | ✅ | Máscara de toda água (mar, rio, lago, piscina, pântano, rasa, poça): 0 lâminas na água |
| 5 | Frio sobe devagar demais (dobrar) | ✅ | A barra de frio sobe 2× mais rápido; esquentar igual |
| 6 | Neve no máximo congela a água; andar por cima deslizando e caindo | ✅ | Automático com neve ≥ 95% (40 s) ou pelo mestre; desliza ~3 m, pode escorregar e cair |
| 7 | Ponte quebrada (atravessa e quica na água) | ✅ | O chão passava pelas frestas das tábuas (~10% dos pontos); ponte de pedra da cidade medieval estava girada 90° |
| 8 | Token 2D quebrado nos ângulos fora de frente/costas | ⚠️ | Personagem de PNG reconstruído: cabeça, tronco, braço e pernas consertados; de lado continua fino (uma imagem só) |
| 9 | Ctrl+W e atalhos do navegador por cima dos comandos | ⚠️ | Ctrl+letra/F3/F6/F10 ficam com o jogo; Ctrl+W/T/N: confirmação ao fechar, e bloqueio total só na tela cheia do jogo (⛶ ou F11) |
| 10 | Pulo um pouco mais alto (cercas, carros) | ✅ | 0,95 → 1,15 m + agarrar bordas até 60 cm acima dos pés |
| 11 | Guardar itens do cenário no inventário mais intuitivo | ✅ | Tecla B, botão direito, etiqueta "✋ Na mão" arrastável, aviso quando não cabe |
| 12 | Lockers no meio do corredor das escolas | ✅ | Passagem aberta entre cômodos reservava só 0,5 m; 678 lockers testados, 0 no caminho |
| 13 | NPCs conversando sentados | ✅ | Pernas da pose sentada + gestos da conversa, alternando quem fala |
| 14 | d10 com "0" no lugar do 10 | ✅ | d10 mostra 10; d100 continua 00–90 + 0–9 |
| 15 | Finalização ao golpe letal (nocautear, matar, desarmar, desmembrar, decapitar); NPC → mestre escolhe | ✅ | 💥 Finalizações (liga o mestre); teclas 1–5; o servidor decide quem escolhe |
| 16 | Tochas flutuando nos parques das vilas | ✅ | Altura errada em todos os geradores + tocha de parede usada em praça → poste com lampião; 5.329 tochas testadas |
| 17 | Desfoque forte demais mesmo em 15% | ✅ | Nitidez do fundo em 15%: 0,21 → 0,94 (curva gradual até 100%) |
| 18 | Banho de banheira usava a animação do chuveiro | ✅ | Reclinado dentro da banheira, esfregando |
| 19 | Polígonos extras nos assets | ✅ | 391 assets auditados; cidade −9,7% e vila −12,6% de triângulos de objetos sem mudar a aparência |
| 20 | Interagir através das paredes | ✅ | Cliente e servidor: parede, porta e janela fechadas bloqueiam (sentar, armário, baú, pegar…) |
| 21 | Modelo do cavalo bugado | ✅ | Placa solta na coxa e crina "de dentes" consertadas |
| 22 | Linhas pretas nos monstros de terror transparentes | ✅ | Transparência de verdade em vez de pontilhado: linhas 20–77 → 1–5 |
| 23 | Mouse lento depois de entrar/sair do modo criativo | ⚠️ | Causa provável consertada (busca na cena a cada movimento do mouse: 1,5–4,3 ms → 0,03–0,12 ms); não reproduzido exatamente |
| 24 | Mortos não se movem (só o mestre) | ✅ | O dono "levantava" o corpo pelo console; agora o servidor recusa |
| 25 | Mapas temáticos (Japão, Tóquio, Cyberpunk) no padrão dos básicos | ✅ | Tóquio e Cyberpunk na infraestrutura da cidade (quadras, interiores, famílias, LOD); Japão feudal virou vila nova. Objetos/construções/NPCs (médio): feudal 294/6/1 → ~1.070/16/~70; Tóquio 688/7/6 → ~3.470/28/~100; Cyberpunk 439/6/10 → ~2.970/21/~100 |
| 26 | NPCs easter egg raros de séries | ✅ | 22 personagens de 5 séries; 1/100 por NPC e 1/100 por grupo (elenco inteiro), 1 de cada por mapa; medido 0,98% e 1,21%. ⚙️ Ajustes → 🎭 NPCs especiais |
| 27 | Área com paredes invisíveis "só entra" do mestre | ✅ | Ferramenta 🚧; não escalável; mestre libera token ou desliga |
| 28 | Áreas de teleporte ATP1, ATP2… ligáveis, inclusive entre cenas | ⚠️ | Destino só pelo mestre, sem volta obrigatória; ir para outra cena troca a cena de todos |

## Desempenho (medido nesta máquina, Edge sem janela)

| O quê | Antes | Depois |
|---|---|---|
| Triângulos da superfície do mar (vista de cima / costa / rasante) | 64.800 | 37.410 / 39.210 / 45.604 |
| Leito do oceano | 15.488 | ~10.100 |
| Triângulos de objetos — cidade média | 1,50 M | 1,36 M (−9,7%) |
| Triângulos de objetos — vila média | 401 mil | 350 mil (−12,6%) |
| Busca na cena por movimento do mouse (cidade) | 1,5–4,3 ms | 0,03–0,12 ms |
| 1º fantasma (monstro transparente) da sessão | trava de 3–4 s (sem pré-aquecimento) | 13–25 ms |

## Limitações honestas

- **8 (token 2D):** de lado e de ¾ o personagem continua reconstruído de uma imagem só; o tronco fica fino de perfil.
- **9 (Ctrl+W):** nenhum navegador deixa uma página bloquear Ctrl+W/T/N numa aba comum; por isso fechar pede confirmação, e o bloqueio total só vale na tela cheia do jogo (segure Esc para sair).
- **23 (modo criativo):** consertada a causa mais provável medida; o relato exato não foi reproduzido no navegador de testes.
- **24:** outro personagem ainda pode carregar o corpo (arrastar um aliado caído).
- **27:** dentro de uma área travada não dá para usar veículo.
- **28:** a mesa tem uma cena ativa para todos; atravessar para outra cena troca a cena de todo mundo.
- **6 (gelo):** vale para toda a água da cena (não lago por lago); poças e paredes do volume de água não congelam.
- **15:** as finalizações seguem desligadas por padrão (o mestre liga em 💥); desarmar tira só a arma equipada.
- **21:** o cavaleiro não mostra as pernas de lado.
- **22:** o fantasma não aparece no reflexo do "ultra" e a sombra continua sólida.
- **25:** prédios de Tóquio/Cyberpunk são caixas com janelas (sem fachada detalhada); a estação de metrô não tem trilhos; arranha-céus do Cyberpunk sem interior; casas do Japão feudal de 1 andar. Desempenho medido parecido com a cidade moderna (ruído de ±3–5 ms nesta máquina).
- **26:** só NPCs gerados daqui em diante (mapas já criados não mudam); a bengala do House só aparece na descrição. Séries modernas nascem em mapas modernos/cyberpunk e Assassin's Creed em medievais/feudais.
- **16/19:** com o conserto das passagens abertas, a mobília sorteada muda em construções com passagem aberta (mesma semente, móveis diferentes de antes); a mesa de tortura ganhou raios de verdade.

## Testes

`tools/qa/tests/v6_*` (coordenador), `v6a_*` (água), `v6b_*` (personagens), `v6c_*` (mestre), `v6d_*` (geradores),
`v6e_*` (mapas temáticos e NPCs); regressão completa: `bash tools/qa/regress.sh`.
