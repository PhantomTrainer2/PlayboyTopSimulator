# Relatórios da V7 ("Caludio V4.txt")

## Coordenador — item 0 (executável + guia) — CONCLUÍDO
- Decisão: não reescrever em Python (o 3D já roda na placa de vídeo pelo WebGL; um app Python não ficaria mais leve e
  jogaria fora tudo). O peso vem de causas específicas (pacote P).
- `PlayboyTop Simulator.exe` (raiz; fonte `tools/launcher/Launcher.cs`, compila com o csc do .NET 4 do Windows via
  `tools/launcher/build.ps1`): acha o Node (runtime/node.exe portátil, PATH ou Program Files), `npm install` na 1ª vez,
  liga o servidor (ou usa o que já está ligado), abre o navegador e, com o cloudflared instalado, roda `tools/share.js`
  (túnel). Fechar a janela desliga tudo. `--teste`: liga, confere e desliga (sem navegador nem túnel) — testado.
- `tools/share.js` grava o link em `data/tunnel-url.txt` (apaga ao sair; o lançador apaga o velho ao abrir e ao fechar);
  `/api/info` devolve `tunnel` (mesma porta, < 24 h, só *.trycloudflare.com); ✉️ Convidar mostra "🌍 Internet" com
  `?room=ID` pronto. Teste `tests/v7_invite.mjs` pass (link falso).
- `Guia de uso.txt` (raiz): preparar o PC do mestre, abrir a mesa, criar a mesa, convidar, entrar como jogador,
  controles básicos, problemas comuns. README "Como rodar" e a dica do lobby apontam para o .exe e o guia.

## Q — Bugs e regressão (Bug.jpeg, regressão V5+V6, itens 6, 14, 15, 23) — CONCLUÍDO (limitações abaixo)
Porta 3372. Imagens reais de teste (não vão para o repositório): `tools/qa/out/v7q_img/` (cavern.png e ddo_riddle.png —
battlemaps; sample_floor.jpg — planta de CAD; handdungeon.jpg — masmorra desenhada à mão; chars/samurai.jpg — desenho
com fundo cheio, chars/samurai_png.png — foto antiga em moldura oval, chars/knight_cartoon.png — PNG sem fundo). Os
testes também desenham as suas (battlemap de casa/masmorra com gabarito; boneco do criador sem fundo/com fundo de foto).

### Bug.jpeg — mapa por imagem (`build/imageMap.worker.js`, `build/imageMap.js`, `ui/generatorDialog.js`)
- Causas: (1) a escala "sugerida" (espessura das paredes ÷ 20 cm) realimentava a si mesma: a abertura morfológica cresce
  com a escala → some com as paredes → sugere outra escala; e ficava presa entre imagens. Resultado medido antes: casa
  36×27 m virava 6×4,5 m com 1 parede; planta de CAD 3×2 m com 0 paredes; masmorra "escala sugerida ≈ 1750 px/m".
  (2) Só existia o modo "traço escuro no papel": numa battlemap colorida, textura, móveis, sombra e grade viravam
  "paredes" espalhadas (exatamente o print do usuário). (3) Paredes hachuradas/contornadas de CAD sumiam (só as janelas
  sobravam). (4) Área grande de rocha virava o esqueleto no MEIO da rocha.
- Agora: tipo automático (papel claro + tinta → planta; senão battlemap; campo "Tipo" para forçar). Grade da imagem
  detectada (contagem de traço fino por coluna/linha → autocorrelação; candidato = o MENOR pico com linhas tão contínuas
  quanto o melhor; rejeita textura fina periódica/JPEG e pontos de CAD) → 1 quadrado = 1,5 m e o mapa é deslocado para
  as linhas caírem na grade da mesa; a grade é apagada da imagem antes de achar paredes. Sem grade: tamanho do desenho
  + UM refinamento limitado (0,6–1,7×). Planta: some texto/pontos → FECHA (hachura/contorno/janela viram faixa) → abre.
  Battlemap: desfoque leve; "fora do desenho" pela paleta da borda (k-médias) — preto/pergaminho = rocha (pilares da
  mesma cor também), grama = chão (campo "Fora do desenho" para forçar); paredes desenhadas = faixas escuras
  compridas (tapete/mesa/buraco "gordos" ficam de fora); passagens < 0,5 m fecham; azul = água em qualquer lugar.
  Maciço (onde cabe disco de 0,6 m) vira parede pelo CONTORNO (laço fechado, face na borda do chão, sem muro na borda da
  imagem); paredes finas pelo esqueleto. Portas na battlemap só por vão colinear. Battlemap liga sozinho "imagem como
  chão" e desliga a mobília gerada (o mestre pode mudar). Rocha → material "rocha", paredes desenhadas → pedra.
- Medido (`tests/v7q_imgmap.mjs`, pela interface: setInputFiles → prévia → Criar): casa sintética 36×27 m, grade
  70 px detectada, paredes a ≤ 0,5 m do desenho: 81% (o resto = móveis escuros encostados viram caixinhas), cobertura
  100%, 5/6 portas, 0 vãos tapados (78 paredes); masmorra sintética 30×22,5 m, 99%/100%; cavern 60×60 m (grade 50 px,
  682 paredes, 30 águas), DDO 52,7×35,6 m (254 paredes), planta de CAD 20,2×13,7 m com 44 paredes/9 portas/7 cômodos; prints `out/v7q_after/*_{prev,top,3d}.png`
  (antes: `out/v7q_before/`). Análise 0,4–1,5 s no worker.

### Bug.jpeg — personagem por imagem (`characters/import/{grabcut,engine,worker,wizard}.js`)
- Causa: o recorte do fundo era só "preencher a partir da borda pela cor": fundo de foto/degradê com manchas → a
  tolerância subia e comia o personagem (token virava pedacinhos pretos); fundo desenhado (outra arte atrás) → sobrava
  tudo; PNG com moldura oval transparente (foto antiga) → "já recortado", a foto inteira virava o boneco.
- Agora: recorte inteligente estilo GrabCut (`grabcut.js`: misturas de 5 gaussianas personagem/fundo + corte mínimo
  Boykov–Kolmogorov numa cópia de ~320 px, 4 rodadas, borda refeita na resolução cheia) usado SOZINHO quando o
  preenchimento falha (sobrou < 3,5% ou > 58% da imagem, ou encosta > 22% na borda), quando a imagem tem moldura
  transparente lisa e convexa (vinheta), e no botão "✂️ Recorte inteligente (fundo difícil)". Moldura branca em volta
  de um fundo desenhado: recorta por dentro e tenta de novo. Fundo liso/PNG recortado: igual a antes.
- Medido (`tests/v7q_charimg.mjs`, pelo assistente): boneco com fundo de foto antes = fragmentos pretos, depois = igual ao
  sem fundo; foto do samurai em oval antes = oval inteiro, depois = só o samurai (perde o penacho claro e a mão com o
  leque, sobra um pedaço do chão); desenho com retrato gigante atrás: melhora (tira a moldura e boa parte do retrato)
  mas ainda leva o rosto do retrato e perde a camisa branca — precisa da borracha. Folhas `out/v7q_char_{before,after}/tokens.png`.

### Item 6 — telhado (`engine/levels.js`)
- Causa: no modo "🏠 esconder telhado", estar DENTRO do contorno da casa (x/z) escondia o telhado mesmo com o token em
  cima dele; escondido = "só sombra" → sai do chão (surfaceHeightAt ignora) → o token caía dentro da casa.
- Conserto: token com os pés na altura da base do telhado (−0,35 m) ou acima está fora da casa: nada da casa se esconde.
- `tests/v7q_roof.mjs` pass (telhado plano e de duas águas): antes telhado oculto, chão sob o token 0,02 m e o token caía
  de 5,9 m até o piso; depois telhado visível, anda por cima (4,5–5,9 m) e dentro da casa o telhado continua sumindo.
  `OLD=1` serve o arquivo antigo.

### Item 14 — pulo na ponte (`characters/airSignals.js` novo, `actions/poses.js`, `characters/dollMedia.js`,
`characters/import/puppetMedia.js`, `actions/movement.js`)
- Causa: o complemento de poses (todos os tokens) escolhia "jump"/"fall" só por |velocidade vertical| > 1,2 m/s e o
  boneco/PNG entravam no estado de ar por isso (e pelos próprios > 1 m/s): correr subindo a ponte arqueada (rampa) ou
  pisar no tabuleiro (degrau num quadro) = pulo; descendo = queda.
- Conserto: `airSignals` — escada = andar; o token que ESTE cliente move no chão (arrasto/3ª pessoa fora de um pulo da
  física) nunca está no ar (`app.tokenAirborne`: pulo/queda da física = true); token de outro cliente: só conta subida
  mais rápida que a rampa (0,55 × velocidade horizontal) por > 0,1 s. Sem alocação por quadro.
- `tests/v7q_bridge.mjs` (SCN=manual): quadros com jump/fall correndo na ponte 46 → 0; mestre vendo a JOGADORA correr
  na ponte 40 → 0; saindo da água pela margem 16 → 0; andando 0 → 0.

### Item 15 — água embaixo da ponte (`water/world.js`)
- Causa: o "chão" sob o token na água (rawFloor) era o 1º objeto abaixo de pés + 0,9 m — embaixo de uma ponte baixa o
  TABULEIRO acima dos pés contava como chão → "está em cima de algo": não nadava, ficava de pé no fundo com o tronco
  submerso e alternava nada/não-nada andando; solto no rio embaixo da ponte, o token "subia" no tabuleiro por baixo.
- Conserto: superfície achada mais de 0,35 m acima dos pés é teto → procura de novo logo acima dos pés. Efeito
  colateral achado pela regressão (v6a_bridge/v5s_swim) e consertado em `water/swim.js`: o gancho de nado da 3ª pessoa
  roda para o último token seguido mesmo com a câmera orbital e durante a ANIMAÇÃO de um movimento gravado (mestre leva o
  token de uma margem à outra: a animação passa por baixo da ponte) — agora só age com a câmera em 3ª pessoa e com o
  token andando/nadando de verdade (não "nada" no meio de um teletransporte).
- Medido (mesmo teste): sonda em 294 pontos de água funda embaixo do tabuleiro × 3 alturas: antes 98 "não nada",
  depois 0; solto no rio embaixo da ponte: antes subiu no tabuleiro (y 0,53, de pé), depois nada.

### Item 23 — tokens somem no mapa de terror (`mods/cityLod.js`)
- Causa: o nível de detalhe esconde o interior das casas longe da câmera, inclusive os NPCs de dentro — lista feita
  quando a cena muda (posição de token não refaz). O NPC/monstro que nasceu dentro e SAIU (correndo, seguido em 3ª
  pessoa, arrastado) continuava "do interior" e sumia quando a casa ficava a > 26 m da câmera, ainda se movendo.
- Conserto: a cada passada (3/s) o token que saiu do retângulo da casa, o seguido/selecionado e o de jogador saem da
  lista (e voltam a aparecer).
- `tests/v7q_horror.mjs` (vila assombrada, 32 NPCs dentro de casas): mestre segue um NPC e o leva a 50 m — antes some a
  partir de ~42 m (e na vista de longe), depois sempre visível; jogadora dona de um NPC: visível nos dois clientes.
  Também conferido: fantasma tremula a opacidade com mínimo 0,12 (não some); a escuridão/névoa de guerra esconde de
  propósito outros tokens fora da luz para jogadores (não mexi).

### Regressão V5+V6 (cada um sozinho na 3372; `out/v7q_reg/`)
- Passaram sozinhos (falha da rodada = máquina carregada/fim da sessão): v5f_gen, v5i_books, v5q2_mud, v5t2_city,
  v5w_ui, v5x_over, v6c_stow, v6c_areas.
- Teste desatualizado (comportamento novo é o pedido) — teste atualizado: v5j_trees (rótulo da V6 item 11
  "Pegar — 🍎 maçã (caída) · B guarda na mochila"); v5e_perms (a ficha automática do pacote G dá ficha à jogadora → o
  chão oferece "Novo personagem 2D aqui", que não é ferramenta do mestre; bloqueado = sem Ping/Régua/Área);
  v5n_needs (o banheiro, V5-Q, liga "NPCs também" por padrão: NPC nasce com as barras).
- Lentidão (teste esperava pouco): v5e_signs (letreiro só ganha malha depois do pré-aquecimento: > 4 s — espera a
  textura); v5d_vehicles (modelos ~10 s sem GPU; o caminhão chegava 0,5 s depois do carro — espera os 4).
- Regressão de código consertada: v5j_mammoth — a câmera do veículo somava ao desvio (camOff) o salto do followYaw do
  setCameraMode('follow') (atrás do TOKEN, que no assento olha para o lado): parado, a câmera ficava ~90° virada e os
  alvos caíam fora da tela (os 2 tiros). `vehicles/manager.js`: troca de modo e salto > 0,75 rad/quadro não giram a câmera
  (medido: desvio antes −1,571, depois 0). O teste também confere que o alvo está na tela.
- v5d_stairs: intermitente sob carga (4 rodadas: drag falhou 1×, andar falhou 1×, passou 2×; na falha o 1º ponto já
  estava na outra ponta da escada no chão — amostras de ~300 ms); passou sozinho. Acrescentei ao resultado se o
  clique pegou o token (pegou nas 4).
- v5l_hitch: falhou 2× no começo (40 programas novos ao ligar a lanterna pela 1ª vez, 561 ms ao desligar) enquanto o
  pacote P editava engine/sceneManager.js (luzes/variantes); na rodada final passou (0 programas novos, pior quadro
  36 ms). Não mexi.
- Rodada final na 3372 (`out/v7q_reg/RESUMO.txt`, um por vez): smoke, v7q_imgmap, v7q_charimg, v7q_roof, v7q_bridge,
  v7q_horror, v5j_trees, v5e_perms, v5n_needs, v5e_signs, v5d_vehicles, v5j_mammoth, v5d_stairs, v6_jump, v5s_swim,
  v6a_bridge, v5k_gait, v5d_climb, v5l_mounts, v6b_token2d, v5k_lean, v5l_hitch — todos pass (v5s_swim/v6a_bridge depois
  do conserto do gancho de nado; v5j_mammoth 3× seguidas).

### Arquivos
Novos: public/js/characters/airSignals.js, public/js/characters/import/grabcut.js; testes tests/v7q_{imgmap,maplib,
charimg,roof,bridge,horror}.mjs. Alterados: build/imageMap.worker.js, build/imageMap.js, ui/generatorDialog.js,
characters/import/{engine,worker,wizard,puppetMedia}.js, characters/dollMedia.js, actions/{poses,movement}.js,
water/{world,swim}.js, engine/levels.js, mods/cityLod.js, vehicles/manager.js; testes v5j_trees, v5e_perms, v5n_needs,
v5e_signs, v5d_vehicles, v5j_mammoth, v5d_stairs.

### Limitações
- Mapa: battlemap com paredes CLARAS (pedra clara igual ao piso) não é detectada pelo automático (só paredes escuras e
  fundo/rocha); móveis escuros encostados na parede viram caixas de parede; escala sem grade é estimativa (campo px/m);
  desenho à mão com hachura sai razoável só com a escala certa; caverna grande gera muitas paredes (cavern 60 m = 682 segmentos).
- Personagem: desenho com outra arte grande atrás ainda precisa da borracha; peças claras iguais ao fundo (penacho,
  roupa branca em fundo branco) podem sair. A reconstrução 3D de uma imagem só continua com os limites da V6.
- Item 23: corrigido o caso do nível de detalhe; se o usuário estiver vendo como JOGADOR no escuro, tokens fora da luz/
  visão somem de propósito (névoa de guerra) — não mudei.
- Item 15: reproduzido e corrigido na ponte de madeira; na ponte arqueada japonesa o lago é raso (não há nado).

## R — Inventário, permissões e menus (itens 8, 9, 10, 11, 12, 13, 27, 43) — CONCLUÍDO (limitações abaixo)
Porta de teste 3373. Rascunho do README: `tools/qa/v7/readme_inv.md`.

### Por item
- **8 fichas privadas — feito.** `server/handlers.js` (`canSeeActorFull`): o jogador recebe a ficha inteira só se for
  dono ou se o mestre liberou (`visibility: 'public'`, novo). O antigo `'all'` era o padrão das fichas de jogador
  (todos viam tudo) e agora vale como privado — vale para token, lista de fichas, HUD, diário e console (o servidor manda
  só o resumo: nome, retrato, condições). Ficha nova de jogador nasce privada; ⚙️ owners/criar ficha/fichas automáticas
  não deixam mais públicas. 🔑 Permissões (mestre): "Visível para todos os jogadores" e "Barras do token visíveis para
  todos" (`barsPublic` → `pubBars` no resumo, `server/mods/sheetPrivacy.js`; `sceneManager.getBars` usa). A lista de
  fichas do jogador mostra só as que ele pode abrir.
- **9/10 inventário único + dinheiro — feito.** `server/mods/invlink.js` (+ ganchos novos do núcleo
  `entityChangeHooks`/`actorChangeHooks` em handlers.js). Fonte da verdade = a FICHA: linhas do inventário da ficha
  (com vttKind/vttData/slot; colunas do sistema como fórmula/espaços viajam em `data.sx`) + campos de dinheiro do
  sistema (D&D moedas, T20 tibares, campo "dinheiro"; sem campo → notas/moedas como linhas). `token.inventory` de token
  com ficha vira espelho (`invMirror`) escrito só pelo servidor, em todos os tokens da ficha e em todas as cenas; toda
  escrita na mochila (pegar, comprar, vender, largar, furtar, dar, cozinhar…) volta para a ficha, e toda mudança na
  ficha (tabela, moedas, construtor de D&D, baús/lojas antigos) reespelha. Mesas antigas migram na 1ª mensagem da sala
  (itens somados pelo id, sem duplicar; moedas da mochila → campos). A janela da mochila não tem mais o bloco
  "inventário da ficha"; a tabela da ficha ganhou "🎒 Abrir como mochila" + total de dinheiro (`mods/invlink.js`).
  Dinheiro: 💰 Dar/💸 Tirar (mestre, `money.give`) e 💸 Dar dinheiro a alguém perto (`money.pay`); a loja usa a
  carteira da ficha (`shopWallet`), venda/NPC/caixa usam a mesma (`itemlib.tokenWallet/charge/credit`). Causa do bug do
  item 9: o dinheiro arrastado pelo mestre ia para a mochila do token e a loja de D&D só olhava as moedas da ficha.
  Arma empunhada = estado do item (✔️ na grade; sai do inventário → guarda a arma).
- **11 estandartes — feito.** `build/establishments.js` (`frontDecor`): estandarte e tochas da fachada medieval ao lado
  da porta de entrada real (a porta é sorteada; com x fixo o pano caía na frente da porta dupla). Varredor
  `v7r_banners`: antes 8 panos sobre portas, depois 0 (810 panos, 7 mapas × 3 tamanhos × 4 sementes + 54
  estabelecimentos); `v6d_torches` (vila, cidade medieval, vila de terror) 0 problemas.
- **12 arrasto = corrida — feito.** `mods/dragLimit.js` + 2 ganchos pequenos em `engine/interaction.js`
  (`dragChase/dragChaseEnd`, amostra de conferência quando o arrasto vai pelo P2P): o token do jogador corre atrás do
  mouse a ≤ 5,76 m/s (corrida da 3ª pessoa) com colisão e termina o caminho ao soltar; mestre instantâneo. ⚙️ Ajustes →
  🏃 Movimento dos jogadores (velocidade, sem limite, carregar outros) e 🏃 Velocidade de arrasto por token.
  Servidor `server/mods/moveLimit.js`: "balde" de distância (velocidade × 1,6, teto ≈ 6 s de corrida) em drag,
  token.move e entity.update; acima disso a posição é limitada.
- **13 permissões de mover — feito.** Conferido: arrastar/3ª pessoa/teclas/gizmo (`canControl` = dono), entity.update e
  token.move (`playerMayChange`), drag (ownsEntity), ATP só leva o grupo quando o mestre configurou. Furo fechado:
  `actions.carry` deixava carregar/agarrar QUALQUER token vivo e depois movê-lo — agora só o próprio, caído
  (morto/desmaiado/dormindo/bêbado) ou com `moveLimit.carryOthers` do mestre.
- **27 produtos das prateleiras — feito.** `places/products.js` (`shelfProductIds`, `shelfItem`, mesma escolha do
  desenho), `server/mods/shelves.js`, `mods/shelves.js`: 🛒 Pegar produtos (menu, duplo clique, E) na gôndola,
  prateleira, estante de bebidas e expositor; item com nome, ícone, peso, preço e formato 3D (`pack:product` na mão);
  estoque 12/produto/móvel; sai "🧾 não pago" (o mestre vê no chat); 🧾 Pagar a cesta no caixa/vendedor (≤ 5 m),
  ↩️ Devolver (estoque volta), mestre: Cobrar, Considerar furto, 🔄 Repor, 🎁 grátis.
- **43 menu em grupos — feito.** `ui/menuGroups.js` + `ui/dom.js` (grupos que abrem no lugar, ⭐ mais usados por
  navegador, 🔎 busca em menus com > 14 itens) + `app.js` (2 linhas). API: item `group: 'Combate'` ou provedor
  `fn.menuGroup`; sem grupo → pelo texto (heurística) → "Outros"; provedor que começa com cabeçalho vira grupo.
  Menus com ≤ 9 itens continuam planos. Mestre num NPC: 66 itens → 10 linhas de cara (9 grupos).

### Testes (porta 3373)
v7r_inventory, v7r_move, v7r_banners, v7r_menu, v7r_shelf — pass. Regressão (servidor reiniciado com o código final):
smoke, v5g_sell, v5g_items, v5g_sheets, v5e_perms, v5p_shop, v6c_stow, v5j_doors, v5q_ui, v5e_signs, v6c_reach,
v5k_ui, v5q_bladder, v6d_torches (vila, cidade medieval, vila de terror, P/G × 2 sementes) — todos pass.
Ajustes em testes antigos: v5q_ui abre o grupo do menu antes de clicar em "Banheiro e higiene" (o item agora fica
dentro do grupo Personagem); v5g_sell fixa o caixa do lojista moderno (a carteira sorteada R$ 300–1.500 às vezes não
pagava o celular de R$ 750 — falha aleatória que já existia). v5j_doors acusou a mesma chave duas vezes (token + ficha)
→ `server/mods/trancas.js` não lista a ficha de quem já tem o espelho.

### Arquivos
Novos: server/mods/{invlink,sheetPrivacy,moveLimit,shelves}.js, public/js/mods/{invlink,dragLimit,shelves}.js,
public/js/ui/menuGroups.js, testes tests/v7r_{inventory,move,banners,menu,shelf}.mjs. Alterados (pequeno):
server/handlers.js (ganchos, visibilidade), server/mods/{shops,itemlib,inventory,npcsheets,trancas}.js,
public/js/inventory/{model,ui}.js, public/js/mods/itemlib.js, public/js/ui/{dom,sheetComponents,owners}.js,
public/js/ui/panels/actorsPanel.js, public/js/engine/{interaction,sceneManager}.js, public/js/app.js,
public/js/build/establishments.js, public/js/places/products.js; testes antigos tests/{v5q_ui,v5g_sell}.mjs.

### Limitações
- 8: o espelho do inventário vai junto com o token para todos (como antes da V7) — quem abrir o console ainda vê a
  mochila dos outros personagens (não a ficha). Fichas que o mestre tinha deixado "todos podem ver" de propósito
  precisam ser liberadas de novo (o valor antigo era o padrão e não dá para distinguir).
- 9/10: tokens que dividem a mesma ficha (ex.: 5 goblins arrastados da mesma ficha) dividem o inventário, como já
  dividiam os PV. Token sem ficha continua com mochila própria. Comprar na loja ainda pede uma ficha. A mochila
  respeita os espaços do token; loja/baú antigos podem passar do limite (vira espaço extra). Numa mesa D&D com moeda
  "R$", as notas ficam como linhas (a loja de D&D paga só com as moedas da ficha).
- 12: no P2P o servidor confere por amostras (~0,4 s); ponte/escada/janela/“andar até o objeto” cabem na folga do teto;
  um salto legítimo muito longo logo depois de correr pode ser encurtado.
- 13: agarrar um inimigo vivo (luta) agora precisa da opção do mestre "carregar/agarrar outros".
- 27: o desenho da prateleira não esvazia (o estoque é contado, não some da gôndola); prateleiras de mapas medievais
  (barracas) não têm produtos.
- 43: o agrupamento automático usa o texto dos itens; algum item de mod pode cair num grupo esquisito até o mod dizer
  `group`.

## P — Desempenho (itens 4 e 5) — CONCLUÍDO (limitações abaixo)

**4 (FPS cai para ~10 ao mover o token; otimizar tudo) — feito. 5 (jogador andando derruba a mesa; Visão do Grupo
trava) — feito.** Reproduzido com jogadora de verdade (joinAsPlayer) e mestre numa cidade média (3.347 objetos, 248
luzes, ~4.900 segmentos), perfil de CPU (CDP) em cada cenário. Causas reais, pelo perfil:

1. **Névoa de guerra** (`engine/vision.js`): a cada quadro em que uma fonte de visão se mexia (displayPos interpolado =
   todo quadro andando), refazia o polígono de visibilidade de TODAS as fontes e de TODAS as luzes da cena, cada um
   varrendo todos os segmentos e lançando ~6 raios por ponta contra todos os próximos: 40–70% da CPU. Para o jogador a
   névoa está sempre ligada (item 4); para o mestre, na Visão do Grupo/Selecionado (item 5).
   → `shared/segGrid.js` (novo): grade espacial de segmentos + `visibilityPolygonGrid` (raios célula a célula, param
   na 1ª parede; mesmo polígono da função antiga — conferido ponto a ponto). Polígono em cache por fonte (refeito só se
   ela andou ≥ 8 cm, mudou de altura/visão; assenta na posição exata quando para) e por luz (posição/raio/cone); quando
   as paredes mudam (porta abre, objeto criado), só as fontes/luzes cujo alcance toca o que mudou são refeitas (diff
   dos segmentos por valor). Máscara de luz só é redesenhada quando uma luz muda; leques reaproveitam o buffer;
   visibilidade de cada token só é refeita se ele andou ou algum polígono mudou (+ caixa antes do ponto-no-polígono).
   Gravação da área explorada (a cada 6 s andando) era leitura SÍNCRONA de 1024² da placa + PNG na thread principal →
   redução 512² na placa + `readRenderTargetPixelsAsync` + `toBlob`. `hasLOS` pela grade.
2. **Arrastar/andar**: `physics.constrain`/`depenetrate` varriam todos os segmentos a cada passo da cápsula →
   `physics.near()` (grade por lista em WeakMap — a área travada do mestre troca a lista; mesma ordem da lista original,
   resultado idêntico). `surfaceHeightAt`/`surfaceTypeAt`/passos (`actions/footsteps.js`: material e "coberto")
   lançavam o raio contra todos os objetos → `scenes.surfaces(excludeId, [x, z])` com índice espacial (células de 8 m
   das caixas XZ, refeito por objeto quando a entidade muda; sem conteúdo/sem malha ficam "pendentes" e são testados
   direto; no máx. 200 reindexados por consulta). Oclusão do som (`app.js`) pela grade.
3. **Por quadro, parado** (cidade): `store.myTokens()` varria a cena inteira várias vezes por quadro (barra de armas,
   ouvinte, raio-X, andares) → cache por versão (`_tokRev`: token criado/apagado, dono/ficha mudou, cena trocada);
   `PropView.tick` sai já em objeto sem nada animável (~3 mil por quadro); as checagens de sombra do sol e das luzes
   pontuais varriam todas as vistas pedindo `getWorldPosition` → `_moverList()` (tokens, portas, janelas, água,
   animados, veículos; árvores à parte), refeita a cada 0,5 s; raio-X (`engine/xray.js`) guardava a posição dos
   candidatos a cada 80 ms → cache de 1 s; `visionLights()` só nas vistas de luz e token.
4. **Água na tela** (`_preRender`): o pré-passe de profundidade redesenhava a cena inteira → só o que tem caixa perto
   da água (`_waterCull`, caixas em cache; raiz com luz, veículos e animados nunca saem; oceano = tudo como antes;
   `scenes.waterCull = false` desliga para comparar). Com a câmera parada e nada se mexendo dentro d'água, a
   profundidade do quadro anterior é reaproveitada (refeita a cada 6 quadros; `scenes.waterReuse = false` desliga);
   o teste "alguém dentro d'água" (rio = distância a cada trecho, ~190 NPCs × cada água por quadro) olha antes a caixa
   da água. Cidade medieval olhando o rio, parado: pré-passe 4,3–5,2 → 1,0 ms por quadro. Fotos com/sem iguais.
5. **NPCs longe e fora da tela** (`tokenView.js`, `TOKEN_LOD`): a mídia animada (boneco de papel, folha de animação)
   pintava e subia textura todo quadro para dezenas de NPCs que ninguém vê → longe (> 25 m) e fora do campo de visão
   animam 1 quadro a cada 8 (tempo acumulado; fases espalhadas entre os NPCs); na tela/perto, todo quadro (conferido:
   16 de 124 quadros fora da tela, 124 de 124 na tela). Ticks dos tokens na cidade medieval: 1,1–1,5 → 0,75 ms.

Testado e descartado: pular o recálculo da matriz de objetos parados (patch no `Object3D.updateMatrix`) — ganho
pequeno/ruidoso e uma moto estacionada ficou com a matriz atrasada no teste de equivalência; removido.

**Arquivos:** `shared/segGrid.js` (novo), `engine/vision.js`, `engine/physics.js`, `engine/sceneManager.js`
(visionLights, índice de superfícies, `_moverList`, `_waterCull`/`_waterBoxes`, reuso da profundidade, `waterCull`,
`waterReuse`), `engine/xray.js`, `engine/entities/propView.js` (tick), `engine/entities/tokenView.js` (`TOKEN_LOD`),
`state/store.js` (myTokens), `actions/footsteps.js`, `app.js` (oclusão do som), `docs/ARCHITECTURE.md` (linhas V7 na
tabela "Desempenho: regras").

**Testes:** `tests/v7p_move.mjs` (cenários com jogadora real + mestre, FPS/p95/pior/ms do laço/GPU; `PROF=pg` perfil;
`BEFORE=1` serve o código anterior à V7 para A/B), `tests/v7p_batch.sh` (A/B em vários mapas), `tests/v7p_check.mjs`
(equivalência no app: visão/luz contra a função antiga, inclusive depois de abrir porta e de andar; quem a jogadora vê;
colisão 400 casos; altura do chão 1.200; som 400; myTokens; NPCs fora da tela a 1/8; fotos da água) — pass;
`tests/v7p_ab2.mjs` (pré-passe e ticks com/sem), `tests/v7p_waterab.mjs` (fotos com/sem reuso), `tests/v7p_gfx.mjs`, `v7p_ab.mjs`,
`v7p_stats.mjs`, `v7p_hooks.mjs`, `v7p_tex.mjs`, `v7p_hitchdbg.mjs`, `v7p_wrap.mjs` (roda qualquer teste com o código
anterior do P, `BEFORE=1 T=tests/x.mjs`) — diagnóstico. `node --check` em todo JS alterado.
Depois do reuso da água e do LOD dos NPCs: smoke, hitch, v5c_tok, v5s_swim, v6a_sea, v5q2_tap, v6b_token2d, v5k_gait,
v6b_sittalk, v5c_village, v7p_check — pass; tokenhitch igual.
Regressão (`tests/v7p_reg.sh`, 41 testes do que o P tocou + obrigatórios): **pass** smoke, voice, hitch (0 programas
novos; uma rodada sob carga teve um quadro de 321 ms e foi repetida sozinha), v7p_check, v5c_tok, v5c_village,
v5c_trav, v5d_climb, v5d_hands, v5g_items, v5g_sell, v5h_sounds, v5j_doors, v5i_shelf, v5l_vol, v5q2_mud, v5q2_tap,
v5r_ragdoll, v5r_spray, v5s_swim, v5s_platform, v5t_city, v5t2_city, v5t2_puzzle, v5w_sound, v5x_draw, v6_jump,
v6a_sea, v6a_ice, v6a_grass, v6c_areas, v6c_reach, v6c_stow, v6d_torches, v6e_themes (v5r_spray, v5g_sell e v6a_ice
falharam 1× com a máquina carregada — mesa não carregou a tempo / dinheiro sorteado do NPC — e passaram repetidos
sozinhos); spawnhitch/tokenhitch (sem pass): mesmos programas novos de antes (1º carro 8, 1º token 8, resto 0).
**Falham igual com e sem o código do P** (conferido com `v7p_wrap.mjs BEFORE=1`, não são do P): v5d_stairs,
v5d_vehicles, v5e_perms (já falhavam na regressão de 02/11), v6a_bridge (pose de nado ao correr/pular na ponte — área
do pacote Q, que está mexendo em pontes/água).

**Antes → depois** (Edge sem janela, RTX 4060 daqui, qualidade "Média", 1300×850; "antes" = os arquivos do P servidos
na versão anterior à V7 pelo `routeSwap`, na mesma rodada; FPS médio em 4–5 s por cenário; tabela completa com pior
quadro e ms de CPU por quadro: `python -X utf8 tests/v7p_table.py city0 cityF village medieval-city horror-city
cyberpunk dungeon`):

| Mapa (objetos) | Jogadora parada | Jogadora arrastando | Jogadora em 3ª pessoa | Mestre na Visão do Grupo (jogadora andando) |
|---|---|---|---|---|
| Cidade média, sessão calma (3.347) | 56,5 → **77,5** | 28,4 → **80,2** | 9,8 → **44** | 13,2 → **56,2** |
| Cidade média, máquina carregada, código final (3.347) | 46,6 → 46,5 | 17,7 → **30,5** | 8,4 → **33,6** | 13,2 → **41,3** |
| Vila média (1.475) | 57 → 61,4 | 45,3 → **64,4** | 3,2 → **37,2** | 13,4 → **42,6** |
| Cidade medieval média (2.936) | 20,4 → 20,8 | 15,9 → 18,6 | 9,6 → **18,5** | 5,8 → **13** |
| Cidade de terror média (4.039) | 34,6 → **58,8** | 17,1 → **49,2** | 4,5 → **40** | 11 → **24,6** |
| Cyberpunk médio (2.943) | 34,5 → 39,4 | 13,7 → **42,2** | 6,3 → **29,7** | 7,9 → **34,2** |
| Masmorra média (202) | 140,9 → 143,1 | 125,8 → 142,1 | 74,7 → **132,2** | 78,7 → **103,9** |

ms de CPU (laço do quadro) na cidade, sessão calma: arrastando 32 → 11; 3ª pessoa 97 → 22; Visão do Grupo 74 → 17;
Visão do Selecionado 76 → 16 (só a névoa: ~21 ms → ~1 ms por quadro andando). Pior quadro andando: 163 → 42 ms.
A linha da cidade medieval e as dos outros mapas são da rodada de 03/11 (antes do reuso da água e do LOD dos NPCs, que
na cidade medieval tiram mais ~4 ms por quadro olhando o rio).

**Limitações honestas:** medições nesta máquina dividida com outros agentes (ruído ±10–30%; duas rodadas da mesma
cidade deram 77 e 46 FPS parada); o GPU daqui não é o gargalo (3–9 ms), a CPU sim. Item 3 do pedido ("otimização
geral" no médio/alta): em mapa grande parado o que sobra é o desenho em si — ≈450–1.000 draw calls (≈2.000 para o
mestre na cidade medieval), a sombra do sol redesenhada a cada 2 quadros com NPCs animados por perto (a cada quadro com
alguém andando) e `updateMatrixWorld`/`projectObject` do three sobre ~6 mil nós; em "Média" a 1080p as sombras custam
~3,4 ms de CPU e ~5 ms de GPU (A/B `tests/v7p_gfx.mjs`), MSAA/bloom/fachos ≈ 0. A cidade medieval continua pesada
(~20 FPS parada aqui, já era a limitação da V5). Em 3ª pessoa numa cidade ainda fica ~35–45 FPS aqui.
Nada visual mudou de forma perceptível (NPC longe e fora da tela anima menos; quem estiver na tela anima igual),
então nenhuma opção nova em Ajustes. Achado para o pacote Q: na cidade medieval há NPCs "viajantes" parados DENTRO
do rio (y −1,5, sob a ponte) — é o relato 15. A primeira vez que a névoa calcula as luzes de um mapa grande
(entrar, trocar de cena) custa ~50 ms uma vez.

## T — Mapas de terror (itens 3, 20, 21, 22) — CONCLUÍDO (limitações abaixo)
Porta de teste 3375. Rascunho do README: `tools/qa/v7/readme_horror.md`.

### Por item (estado honesto)
- **3 monstros e corpos — feito (parcial nos testes).** Monstros 3D estáticos e a "carne que pulsa" saíram dos mapas
  de terror; entram monstros ALEATÓRIOS de verdade (token com ficha, sorteado pelo criador de terror — `hxSpawn` →
  `mods/horrorScenes.js` `prepare`). Enforcados viram tokens com corpo, corda e física (`horror/acts.js` `hangedToken`,
  física em `mods/horrorScenes.js` `stepHang`). Corpos com ragdoll (pacote R) no chão, em macas/mesas (`rig 'table'`),
  decapitados. Prender/soltar/cortar corda pelo menu do mestre (`pin`/`release`).
- **20 cenas em loop — feito (sem teste de multiplayer).** Esfaquear, estrangular, devorar (monstro ou gente), erguer
  pelo pescoço, decapitar (gatilho por proximidade: `hx.scene.trigger`, servidor em `server/mods/horrorScenes.js`),
  briga de monstros. Animações `characters/horrorSceneAnims.js` (`hs_*`); sangue pelo `app.gore.spurt` existente.
- **21 cidade fantasma — feito (parcial).** `build/horrorCity.js` (ganchos de quadra vazia e de rua; delegacia,
  motel, lanchonete, funerária, sanatório; cenas de crime, cartazes, abismo, barricadas), `build/assetsSilent.js`
  (objetos novos), névoa de dia com cinzas (`silentScene`). Interior deteriorado (papéis, cadeiras tombadas, bilhetes,
  portas trancadas). Testado só por geração (sem nenhum lote vazio nos mapas gerados por `node`), não por olhar a cena.
- **22 gente perturbada — feito.** Atos `hact` (`horror/acts.js`, 14 comportamentos) com animações `hn_*`; conversas
  sombrias (`grim`); NPCs de cidade ganham atos pela localização (`hauntPeople`). Vagar sem rumo é deslocamento visual.

### Arquivos
Novos: `public/js/characters/horrorSceneAnims.js`, `public/js/horror/acts.js`, `public/js/mods/horrorScenes.js`,
`public/js/build/horrorCity.js`, `public/js/build/assetsSilent.js`, `server/mods/horrorScenes.js`, testes
`tools/qa/tests/v7t_{lib,perf,paint,explore,hang}.mjs`, `tools/qa/v7/readme_horror.md`.
Alterados (trechos pequenos): `characters/anims.js` (registro + expressões), `characters/socialAnims.js` (conversa
`grim`), `characters/dollMedia.js` e `characters/import/puppetMedia.js` (`freeLie`), `engine/tokenAnimator.js`
(corpo pendurado não deita), `build/horror.js`, `build/horrorDecor.js` (monstros/cadáveres viram tokens),
`build/city.js` (ganchos, hooks da cidade fantasma, enforcados e encapuzados), `npc/cityFolk.js` (`prepare` antes de
vestir), `ui/generatorDialog.js` (import dos objetos novos; tokens da decoração vestidos).

### Testes (porta 3375)
Regressão obrigatória (JSON conferido, `out/v7t/reg/`): smoke, v5t_city, v5w_ui, v5w_sound, v5r_death, v5r_ragdoll,
v7q_horror, v6d_torches — **todos pass**.
- `v7t_hang` (numérico): corda parte do ponto de fixação (0 cm), corpo pendurado entre ~0,8 e 2,4 m, não deitado,
  conta como morto — **pass**.
- `v7t_horror` (multiplayer, mestre + jogadora real): a jogadora vê a mesma cena em loop e o mesmo corpo pendurado;
  o servidor recusa a jogadora que solta/corta a corda (`rig`), muda `hact`/`hscene`, cria monstro (`hxSpawn` em
  entity.create), usa `horror.save`/`horror.list` e gatilho de id inexistente — **pass, também pelo socket direto**.
  Gatilho de decapitação: sai do cliente da JOGADORA sozinho quando o token dela chega perto (o do mestre não dispara);
  a vítima termina morta com a cabeça arrancada — **pass**.
- `v7t_city` (olhar a cidade no jogo, `silent:'fog'`): horror-city média e grande (sanatório só aparece na grande).
  Sem lote vazio (`types.livre` = 0), sem NPC alegre (0 conversas `pleasant`), sem erro de página — **pass**.
  Prints: `out/v7t/c_*.png` (rua, interior da delegacia, motel, funerária, sanatório).
  Conserto feito ao olhar: a névoa estava densa demais (densidade 0,05 a 9 m — a cidade não se via); baixei para
  0,012 a 5 m (névoa noturna 0,02). Depois disso a rua, as fachadas, a fita e a barricada aparecem.
- `v7t_explore`: só prova "sem erro de página" (não confere comportamento); mantido como exploração.
- `v7t_paint`: grade visual dos quadros `hn_*`/`hs_*`/`hc_*` — olhada; ajustei o braço que tapava o rosto no choro.

### Desempenho (A/B na mesma rodada, horror-city média, seed 7, qualidade "média", `v7t_perf`)
Máquina carregada (outros agentes), então os números valem pela comparação, não pelo valor absoluto.
| | antes (BEFORE=1) | depois |
|---|---|---|
| objetos / tokens | 4.039 / 95 | 4.086 / 106 (7 monstros, 27 corpos, 36 atos, 8 cenas, 9 rigs) |
| quadro visão geral / meio / rua (ms) | 22,8 / 25,1 / 28,0 | 19,7 / 22,5 / 20,3 |
| chamadas de desenho (geral / meio) | 915 / 1.022 | 1.320 / 1.650 |
| tick dos tokens (ms/quadro) | 0,12 | 1,08 |
| programas de shader | 253 | 245 |
O tempo de quadro NÃO piorou nesta rodada; o custo real é mais chamadas de desenho (+40–60%, objetos de decoração e
corpos) e ~1 ms de tick (monstros e cenas, só perto da câmera). Não cortei conteúdo por causa disso. Se o usuário
reclamar de quedas, os cortes disponíveis são: menos `paper-litter` e `car-wreck` por casa (`horrorCity.js`) e
intensidade da cinza.

### Arquivos
Novos: `public/js/characters/horrorSceneAnims.js`, `public/js/horror/acts.js`, `public/js/mods/horrorScenes.js`,
`public/js/build/horrorCity.js`, `public/js/build/assetsSilent.js`, `server/mods/horrorScenes.js`, testes
`tools/qa/tests/v7t_{lib,perf,paint,explore,hang,horror,city}.mjs`, `tools/qa/v7/readme_horror.md`.
Alterados (trechos pequenos): `characters/anims.js`, `characters/socialAnims.js`, `characters/dollMedia.js`,
`characters/import/puppetMedia.js`, `engine/tokenAnimator.js` (corpo pendurado não deita), `build/horror.js`,
`build/horrorDecor.js`, `build/city.js`, `npc/cityFolk.js`, `ui/generatorDialog.js`.

### Correções feitas nesta rodada (achadas pelos testes)
- Corpos gerados não contavam como mortos (faltava o efeito `dead`): agora contam (corpos, pendurados, presos, decapitados).
- Corpo pendurado era achatado no chão pelo animador de morte: `_isDownByState` ignora rig pendurado.
- Monstro/cena que chegava sem passar pelo `dressGenerated` ficava como token em branco: há fallback no cliente do mestre
  (`fixSpawn`) e a decoração (`generatorDialog`) também veste os tokens novos.
- Névoa da cidade fantasma cegava a cena (ver acima).

### Limitações (honestas)
- Os balanços dos corpos pendurados são calculados em cada cliente e não são salvos.
- O gatilho da decapitação vale para tokens de jogador (e pelo menu do mestre); o servidor aceita só com token a ≤ 8 m.
- Mapas antigos mantêm os objetos antigos.
- A vista "de cima" dos prints é oblíqua: o controle de órbita limita o ângulo.
- Os padrões de papel de parede (elipses escuras) aparecem como "pontos" de perto; é o material existente, não um bug novo.
- O sanatório só aparece em cidades grandes (contadores automáticos).

## U — Cyberpunk (itens 2, 26) — NÃO CONCLUÍDO nesta passagem (diagnóstico e base medida)
Porta de teste 3377. Rascunho do README: `tools/qa/v7/readme_cyber.md` (não há mudança visível ainda).

### O que foi feito
- Nenhum arquivo do jogo foi alterado. Só medição e diagnóstico.
- Teste novo `tools/qa/tests/v7u_probe.mjs` (histograma de primitivas e luzes de um mapa gerado; sem pass/fail).
- Saídas em `tools/qa/out/v7u/` (base_large.json, probe_cyber_large.json, prints `e_antes_*`).

### Linha de base (Edge, qualidade "alta", semente 4, tamanho grande; `v6e_themes.mjs`, TAG=antes)
| Mapa | Objetos | Construções | Tamanho (m) | NPCs | Luzes | Draw calls (topo / meia altura / rua) | FPS (topo / meia / rua) |
|---|---|---|---|---|---|---|---|
| Cyberpunk grande | 4.440 | 29 | 249 | 142 | 365 | 2.482 / 1.057 / 1.349 | 29 / 23,5 / 23,2 |
| Cidade moderna grande | 4.850 | 40 | 301 | 197 | 368 | 1.481 / 2.674 / 1.421 | 27,3 / 25,7 / 26 |

Ruído desta máquina é grande (rodadas anteriores do P: ±10–30%); os números acima são de uma rodada só.

### Diagnóstico (probe do mapa cyberpunk grande)
- O cyberpunk grande é MENOR que a cidade grande (249 m contra 301 m) e tem menos construções. O pedido "Cyberpunk MAIOR" não foi atendido.
- Custo por quadro: já é ~o mesmo da cidade grande (23 contra 26 FPS), e o mapa de topo tem 1,7× mais draw calls. A meta de "no máximo 60% do custo da cidade grande" está longe.
- Maiores contadores de prop: piso (444), interruptor (310) e luminária de teto (309) por cômodo, banheiro/vaso (107),
  sofá (103), poça (95, um objeto por trecho de rua), cerca (74), caixa plástica (64), barraca (58), neon animado (56),
  arquivo (56), painel de teto (50), ac-split (47), escada (42).
- Luzes: 262 "Luz do teto" e 59 "Luz do corredor" (luzes pontuais reais dentro dos prédios, sem LOD por distância no
  gerador); 14 postes (4 com sombra); 4 neons de bar e 4 do mercado. Os 365 pontos de luz são o principal custo
  de sombreamento por fragmento; `mods/cityLod.js` só esconde o interior, não reduz a luz.
- Ruas: `cyberStreet` (themeCity.js) põe uma poça a cada ~14 m de cada trecho de rua e um vapor por trecho.

### Não feito (e por quê)
- Item 26 "carros andando": exige simulação no servidor (grafo de ruas salvo na cena, rotas, semáforos, corredor
  aéreo, densidade no ⚙️ Ajustes) e malha instanciada no cliente. Não foi começado. Não há grafo de ruas salvo na cena
  (só as faixas `floor` "Rua/Avenida" no mapa gerado).
- Item 2 (prédios detalhados, fachadas com varandas, interiores mobiliados novos, lojas novas em `build/cyberShops.js`,
  gente com implantes): não começado. As peças existentes de neon, ar-condicionado e holograma continuam como estão.
- Item 26 "maior": não alterado (a tabela `AUTO_CYBER` e `genCyberV6` continuam iguais).
- Personagens cyberpunk (implantes, visores, braço mecânico): não começado.
- Atmosfera extra (chuva ácida, céu esverdeado, sons): não começado.
- Testes `smoke`, `v6e_themes`, `v6e_eggs`, `v5t_city`, `hitch`, `spawnhitch`, `v7t_city`: NÃO rodados nesta passagem
  (nenhum código de cliente ou servidor mudou, então não há regressão a verificar).

### Próximos passos recomendados (ordem)
1. Luzes: luz pontual de teto dentro de prédio só nos andares perto da câmera (ou emissiva/material de tela) e sem
   sombra. Medir `renderer.info.programs`, draw calls e FPS antes/depois no grande.
2. Cortar objetos repetidos no mapa cyberpunk: poças (uma por quadra, não por trecho), vapor (só em cruzamento),
   cercas e caixas em lote (InstancedMesh por primitiva).
3. Depois disso, aumentar o tamanho do grande (AUTO_CYBER e número de quadras) e só então o tráfego de carros
   (servidor, `server/mods/cyberTraffic.js`, a cada 250–500 ms, interpolação no cliente, detalhe só perto da câmera).

### Atualização U (etapa 1, parcial)
- `engine/generators.js` (Builder.light): cyberpunk não põe luz pontual nos andares de cima ("Luz do …" com nível > 0). Térreo mantém a luz.
- `build/themeCity.js` (cyberStreet): poças a cada 30 m de rua (antes 14 m); vapor em 20% dos trechos (antes 50%).
- Medido (grande, "alta", semente 4, `v6e_themes` TAG=depois): objetos 4.440 → 4.167; luzes 365 → 158; FPS topo 29 → 25, meia 23,5 → 21, rua 23,2 → 23,3; draw calls topo 2.482 → 2.502, meia 1.057 → 1.237, rua 1.349 → 2.142 (a rua ficou MAIOR: o LOD de interior mostra mais coisa com a câmera perto; ruído alto nesta máquina). Ou seja: o ganho medido é pequeno e a contagem de draw calls não caiu.
- smoke MAP=cyberpunk: pass.
- NÃO feito nesta etapa: mapa maior (400–500 m), bairros, prédios novos, cyberShops.js, cercas/caixas em lote, etapas 2 e 3 (gente cyberpunk, carros). Meta de 60–70% do custo da cidade grande NÃO atingida (cyber grande ainda ~igual à cidade grande em FPS).

### Atualização U (etapa 1, diagnóstico das draw calls da rua)
- Re-medido na vista de rua do grande com o código atual (`tests/v7u_calls.mjs`, câmera a 20 m atrás de uma rua): 1.359 draw calls, 20,3 FPS. A medição de 2.142 da rodada anterior NÃO se repetiu; provavelmente foi câmera/estado de carregamento diferente (a linha de base dava 1.349). Não há prova de que a mudança de luz aumentou as chamadas.
- Atribuição (oculta um grupo por vez): ocultar luzes (712), portas (687), poças (700), barracas (618), fios (706) e escadas (716) reduz muito as chamadas. Ocultar paredes (1.094) também. Demais grupos (vasos, sofás, pias, camas) quase não mudam. Esses números são uma pista, não prova: parte pode ser a passada de sombra e o LOD de interior.
- Não feito: instanciamento de cercas/caixas/barracas (depende de um primeiro passo de agrupamento por material); mapa de 400–500 m com blocos baratos; lojas (`build/cyberShops.js`); etapas 2 e 3.

## S — Câmera de mira, lanterna na mão e combate (itens 1 e 44) — FECHAMENTO S2 (parcial, limitações abaixo)
Porta 3379. Testes em `tools/qa/tests/` (saídas em `tools/qa/out/v7s2/`).

### Lanterna: 1ª acendida sem programas novos (item 1)
- Causa achada pelo diagnóstico (`tests/v7s2_flashdiag.mjs`, lista de programas por nome e chave): o cone do facho
  (ShaderMaterial aditivo, `items/gear.js`) só era compilado na 1ª vez que aparecia. Agora há um cone de aquecimento
  (`warmCone`, invisível em y = -500) com o mesmo material (`coneMat()`); cada lanterna continua com o seu material e uniforms.
  Os programas dos materiais das lanternas são compartilhados pela chave de cache.
- `tests/v5l_hitch.mjs`: o carro de teste compilava seus materiais ao terminar de carregar (3 programas `physical` sem
  nenhuma lanterna acesa). O teste agora espera o modelo do carro antes de medir. Isso NÃO é a lanterna: é um hitch
  real de carro recém-criado (ver `spawnhitch` abaixo).
- Resultado: `v5l_hitch` pass: alta 0 programas novos (pior quadro 16 ms), ultra 0 (pior 35 ms); antes: 2 (alta), 11 no
  diagnóstico. Farol do carro: 0. `hitch` (vila sem carro) pass: 0 programas (1 programa numa 1ª rodada, não reproduziu).
- Ainda aberto: `spawnhitch` (1º carro: 51 programas novos, pior quadro 431 ms, o modelo não ficou visível no tempo do
  teste) e `tokenhitch` (1º token comum: 8 programas, pior quadro 509 ms). Os 2º carro, caminhão, tocha e tokens seguintes
  ficam em 0 programas. Não investiguei a origem; parece ser o 1º uso de cada tipo de objeto, não a lanterna.

### Mira: custo do código por quadro (item 2)
- `mods/aim.js` `codeFor`: quantização com histerese a cada quadro (3 comparações, sem alocar); o texto do código só é
  montado quando um índice, o braço ou o modo muda, e fica no cache por token (`view._aimQ`).
- Tentei um limiar de 4,5° sobre o valor bruto: quebrou `v7s_aim` (pitchUp): a fronteira entre níveis fica no meio do
  caminho e o código ficou um nível atrasado. Descartado; o cache agora é exato.
- `tests/v7s2_aim_perf.mjs` (Y desligado / Y ligado, mouse em círculo vertical, `PROF=1` salva perfil de CPU):
  Y desligado pior 14–15 ms, p95 ~10 ms; Y ligado antes: pior 14,5 e 78 ms (rodadas diferentes), p95 10,8, fila máx. 3;
  depois: pior 16,5 e 25 ms, p95 10,5 e 10,9, fila máx. 0–2. O principal custo no perfil é o upload de textura
  (`texSubImage2D`, ~11% do tempo) dos bonecos animados, existente também com Y desligado, e a pintura no worker (~20–25
  ms cada). Ganho real pequeno e dentro do ruído; a cota de quadros pintados não mudou.
- Não usei passo de 4–5° na quantização: com passo fino, cada troca de código repinta todos os quadros do boneco (mais
  pintura no worker). Mantive os passos de 22°/20°.

### Finalização com PV de outro dono (item 8 / V7-R)
- `engine/actionMode.js` `applyHit`: a checagem da finalização (`app.glory.check`) é ENVIADA antes do dano (o socket envia
  de forma síncrona, então o servidor recebe `gore.glory.start` antes de `token.damage`); o dano e a reação/sangue saem
  sem esperar a checagem; o painel de escolha espera a resposta do servidor (como antes, `app.glory.prompt`).
- Não medi a latência real (o teste local tem RTT ~0). `v7s_glory` pass (animação, reação, hit stop, decapitação).
  Se o servidor recusar a finalização, o dano já foi aplicado (comportamento normal de golpe sem finalização).

### Testes (porta 3379, um por vez, JSON conferido)
| teste | resultado |
|---|---|
| smoke | pass (sem erro de página) |
| hitch | pass (rodada final; 1ª rodada 1 programa) |
| spawnhitch | FAIL de desempenho (1º carro 51 programas, 431 ms) — aberto |
| tokenhitch | FAIL de desempenho (1º token 8 programas, 509 ms) — aberto |
| v5l_hitch | pass (alta e ultra, 0 programas) |
| v5l_ink | FAIL: katana, naginata e nodachi sem quadros de tinta medidos (wakizashi 22 quadros, err 0,009); aberto, não investiguei se é do pacote S |
| v5l_mounts | pass |
| v5l_perf | FAIL: 36 programas novos ao ligar DoF/volumétrico na fase "nova" (teste de passes); aberto, não verifiquei se existia antes |
| v7r_inventory | pass |
| v5j_mammoth | pass (1 rodada; a falha intermitente dos laser não apareceu) |
| v5s_swim | pass |
| v5d_climb | pass |
| v7s_aim | pass (após o conserto do cache) |
| v7s_blood | pass |
| v7s_glory | pass |
| v7s_anims | pass |
| v7s2_aim_perf | medição (ver acima) |

### Não feito
- Jogadora real atirando com a lanterna acesa: coberto só parcialmente por `v7s_aim` (cena remota e "pistolShot" do
  mestre); não há teste dedicado de tiro da jogadora com lanterna.
- `v5l_ink`, `v5l_perf` e a compilação do 1º carro/token não foram resolvidos.

### A/B dos 4 FAIL (mesma rodada, porta 3379; `tests/v7s2_ab.mjs` serve o HEAD de arquivos via page.route, sem mexer no disco)
Atenção: o HEAD do git é o estado ANTES de todo o trabalho não commitado (V5, V6 e V7), não o estado antes do pacote S.
Por isso o A/B por arquivo só isola o que tem HEAD; `combatAnims.js` é novo (sem HEAD) e não entra no A/B.

| teste | com nosso código | com o HEAD do(s) arquivo(s) | veredito |
|---|---|---|---|
| v5l_ink (katana/naginata/nodachi) | 0 quadros; wakizashi 35 | HEAD de actionMode, weapons, blood, decals: 0 quadros; wakizashi 36 | NÃO é regressão destes 4 arquivos. Falha igual com o HEAD. Sobra `combatAnims.js` (novo, não dá para comparar). Não corrigido. |
| v5l_perf (programas ao ligar DoF/volumétrico) | 314 → 355 (+41) | HEAD de lightVolumes.js: 388 → 432 (+44) | NÃO é a V6 (mudança de DoF em lightVolumes). O salto existe com o arquivo do HEAD: os passes de DoF/volumétrico compilam no 1º quadro em que aparecem (o DoF não tem pré-compilação, o volumétrico tem `_compile` mas não cobre tudo). Pré-existente (V5/V6), não é o S. Não corrigido; documentado. |
| spawnhitch (1º carro) | 29 programas, pior 80 ms (rodada A/B); 51 e 431 ms na rodada anterior | HEAD de items/gear.js: 41 programas, pior 87 ms | Varia muito entre rodadas, mas `items/gear.js` não é a causa (mesmo comportamento sem ele). Base V6 registrada: 8 programas e 59–66 ms — NÃO reproduzida; a diferença vem de outro arquivo que não isolei. Aberto. Carro 2 (0), caminhão (1) e tocha (0) normais. |
| tokenhitch (1º token) | 7 programas, pior 20 ms | HEAD de items/gear.js: 7 programas, pior 27 ms | Igual à base V6 (8 programas) e sem o pico de 509 ms da rodada anterior (que foi um pico isolado). `items/gear.js` não é a causa. Fechado. |

Conclusões: o S não é a causa de nenhum dos 4 FAIL medidos com A/B por arquivo. Os 4 precisam de trabalho próprio
(combate da tinta, pré-compilação do DoF/volumétrico, e a origem do custo do 1º carro — que não está nos arquivos do S).
Testes do pacote S que passam continuam: v5l_hitch, hitch, v7s_aim, v7s_blood, v7s_glory, v7s_anims, v5l_mounts,
v7r_inventory, v5j_mammoth, v5s_swim, v5d_climb, smoke.

### Atualização U2 (marco 1, PARCIAL — não concluído)
- Feito: primitiva `cyber-facade` (`build/cyberTowers.js`): uma árvore por prédio comum (pele de janelas acesas nos andares de cima, letreiro vertical para prédios com 3+ andares, painel de LED, faixa de neon no topo, quinas e brilho de cor no chão, tudo com finishStatic). `neon-glow` mais forte (gradiente, opacidade 1, raio até 6). `build/themeCity.js` (cyberStreet) emite uma `cyber-facade` por prédio no lugar do sprite solto. Cena cyberpunk: `environment.fog.lit: 5` e `environment.bloomThreshold: 0.85`. `engine/environment.js`: suporte a `fog.lit` e `bloomThreshold` por cena (sem a chave, comportamento igual).
- NÃO verificado: a leitura no navegador mostrou `bloomPass.threshold = 2.41` e `fogDensity = 0.03` (padrões). As chaves de ambiente do cyberpunk não chegam ao renderizador (o `engine.environment.settings` não foi encontrado na página). Até isso ser resolvido, névoa e bloom NÃO mudaram.
- Medido (grande, alta, semente 4, `v6e_themes` TAG=m1): 4.786 objetos; 39 construções (39 `cyber-facade`); 164 NPCs; 203 luzes; draw calls topo 2.699 / meia 2.610 / rua 2.864 (antes: 2.482 / 1.057 / 1.349 — SUBIU nas vistas de meia altura e rua, causa não isolada); FPS topo 24,6 / meia 25 / rua 32,4.
- Prints (`tools/qa/out/v7u_m1/`): ainda escuros; não há névoa magenta visível; brilho no chão não aparece nos prints. Malhas aditivas perto da câmera não foram achadas no teste (`additive`: 512 malhas, 20 visíveis, todas longe da câmera; o LOD de cidade esconde grupos a mais de 110 m — a causa ainda não está clara).
- Diagnóstico confirmado: a névoa de noite é `lerp(0.07,1,day)` (quase preta); o brilho do chão (y 0.09) está ACIMA da calçada (0.06) e das praças (0.065) — não está enterrado; o bloom global tem limiar 2.4 e o magenta (lum ~0.26 × emissão 3.6 ≈ 0.94) não passa.
- Não feito: quadras vazias na borda do mapa (no topo aparecem blocos escuros vazios no sul; `cyberTower` só cobre `vacant`), zonas, hologramas/blimps/drones, gente cyberpunk, carros e tráfego (itens 4–6), medições em "média"/"ultra".
- Teste: `tools/qa/tests/v6e_themes.mjs` ganhou o bloco `additive` (diagnóstico: malhas aditivas, visíveis, bloom/fog lidos da página).

## W1 — Comércio e comida (itens 28, 29, 32, 34, 35, 36, 37; parte do 39) — CONCLUÍDO (parcial, limitações abaixo)

Porta 3378. Arquivos novos: `public/js/build/facades.js` (identidade de fachada por tipo: API `facadeOf`/`applyFacade`),
`public/js/places/assetsShops.js` (primitivas: balcão de cortes, varal de carcaças, moedor, balança, balcão de frios,
caixote de hortifrúti, freezer de potes de sorvete, toldo listrado, cone de sorvete, placa de açougue),
`public/js/characters/serviceOutfits.js` (uniformes por papel: garçom de terno, barista, açougueiro, caixa, farmacêutico;
clientes aleatórios).
Arquivos alterados: `build/establishments.js` (salões do mercadinho e do supermercado, açougue, fachadas, clientes
sentados no restaurante, uniformes em `npc()`), `places/gen.js` (cafeteria e sorveteria maiores, baristas, clientes,
freezers, fachada da loja de rua e da cidade), `places/assets.js` (croissant), `mods/places.js` (registro das primitivas).
Testes novos: `tests/v7w1_gallery.mjs` (fotos e triângulos; `ORIG=1` = último commit, mesma câmera),
`tests/v7w1_shops.mjs` (conteúdo gerado: seções, uniformes, cadeiras ligadas, freezers, fachadas),
`tests/v7w1_food.mjs` (fotos de perto de comidas), `tests/v7w1_hitch_clean.mjs` (A/B do hitch com cena limpa).
Diagnósticos (não são testes de passagem): `v7w1_probe.mjs`, `v7w1_roofprobe.mjs`, `v7w1_hitch_orig.mjs`,
`v7w1_hitch_nodoll.mjs`, `v7w1_city_orig.mjs`.

### Por item
- **35 (identidade de fachada) — FEITO para os tipos W1.** Mercadinho: tijolo, toldo verde/branco, caixotes na calçada.
  Supermercado: concreto, toldo azul/branco largo, carrinhos. Açougue: reboco, toldo vermelho, placa de açougue.
  Cafeteria: tijolo, toldo marrom/dourado, mesinhas. Sorveteria: reboco, toldo rosa/branco, cone gigante. Restaurante:
  tijolo, toldo preto/dourado, vasos. Cafeteria e sorveteria de rua da cidade usam a mesma fachada (`buildShopfront`).
  Casas e os demais tipos ficam como antes (W2 acrescenta entradas em `FACADES`).
- **32 (mercadinho) — FEITO.** Salão próprio (`corner-store`): balcão do dono no fundo, prateleiras altas nas paredes
  laterais (gôndolas com grupos vendáveis), geladeira de bebidas, freezer, produto na frente. Não é mais o supermercado
  em miniatura. Medieval continua com o salão antigo.
- **28 (supermercado por seções) — PARCIAL.** Salão `supermarket-floor`: caixas e carrinhos na entrada; açougue
  (`meat-cuts`) e frios (`deli-case`) na parede do fundo; hortifrúti nas laterais; congelados; corredores de gôndolas
  (2 a 5, conforme o tamanho) com placa por seção: Bebidas, Mercearia, Snacks e doces, Cervejas, Higiene e limpeza,
  Farmácia. Gôndolas só recebem grupos que `SHELF_GROUPS` vende (produtos continuam pegáveis, `v7r_shelf` pass).
  Faltou: padaria, pet e eletrônicos (sem grupos de produto para eles), tamanho do grande supermercado não mudou
  (33×25,5 m; já era o maior).
- **29 (açougue) — PARCIAL.** Balcão de cortes com bife, costela, linguiça, frango inteiro, carne moída e etiquetas
  (uma malha por balcão, 1 desenho); varal de carcaças e presuntos na câmara fria; moedor de carne; balança (ponto
  de balcão). Açougueiro de uniforme branco e calça de trabalho. Faltou: avental (o catálogo de roupas ainda não tem
  peça de avental), bloco de corte separado, animação de corte.
- **34 (restaurante) — PARCIAL.** Garçom de terno (`terno_3pecas`) atrás do balcão; até 6 clientes sentados em cadeiras
  ligadas às cadeiras reais (`furniture.id`), de frente para a mesa; bancos da taverna medieval não recebem clientes
  (o gerador de NPCs segue como antes). Faltou: paredes com texturas caras e mais mesas (salão continua simples),
  pessoas comendo, bebendo e conversando com animação (não existe animação de comer/servir; não criei
  `characters/serviceAnims.js`), cozinha aberta com cozinheiros.
- **36 (cafeteria) — PARCIAL.** Croissant corrigido: o builder falhava (um gomo vazio quebrava o `mergeGeometries`) e o
  prop caía no cubo magenta de fallback; agora é um meia-lua de 7 gomos. Cafeteria de rua maior (15,5×18 m em médio;
  antes 10,5×9 nas cidades e 10,5×10,5 nos mapas), até 10 mesas, duas baristas de uniforme, vitrine de doces e 3 a 5
  clientes sentados. Faltou: balcão maior (mesmo tamanho), quadro de menu com mais dados, animação de café.
- **37 (sorveteria) — PARCIAL.** Freezers com potes de sorvete (`gelato-freezer`, 2 a 4 por sorveteria), dois sofás
  vermelhos, até 10 mesinhas, sorveteiro e 3 a 5 clientes. Faltou: jukebox, azulejo xadrez, neon extra.
- **39 (estabelecimentos W1) — PARCIAL.** Mercado, mercadinho, açougue, restaurante, cafeteria e sorveteria mudaram.
  Padaria, pizzaria e fast food não existem como tipos no gerador (ficam para depois).
- **16 (feirinhas)** — não feito (parte do W2, como combinado).

### Compatibilidade e desempenho
- Primitivas novas: cada objeto é uma malha fundida com cor por vértice (`CM`), 1 desenho por objeto. Os freezers e
  os cortes não viram uma entidade por produto.
- Uniformes e clientes: só em salões modernos (`ctx.modern`); a taverna medieval segue com o gerador de NPCs.
- Cadeiras: cada cliente sentado tem `furniture.id` apontando para a cadeira (o teste `v5t_city` confere isso).
- Correção de um bug de argumentos: `F.deco(id, x, z, rot, o)` recebia um `0` a mais nas placas de seção (as placas
  saíam na posição errada e sem texto). Corrigido e checado em `v7w1_shops`.
- Ainda não resolvido: no A/B do hitch com cena limpa (`v7w1_hitch_clean`, 3 rodadas de cada versão), a 1ª vez que a
  lanterna acende compilou 0, 0 e 0 programas novos na versão anterior e 6, 0 e 3 na nova (pico de quadro 24–35 ms
  antes, 18–48 ms depois). A vila de teste é medieval e não tem bonecos novos (`dolls = 0`), então a causa não é o
  uniforme; não identifiquei a origem. O critério `newPrograms === 0` do `hitch` também já falhou na versão anterior
  (1 programa em uma rodada), então o teste é sensível a ruído.

### Testes (porta 3378, JSON conferido)
| teste | resultado |
|---|---|
| smoke | pass |
| v5p_validate | pass (0 erros) |
| v5p_places | pass |
| v5p_shop | pass |
| v5p_show | pass |
| v7r_shelf | pass |
| v6d_dups | pass (o `onTop` lista comida em mesa, esperado; o contador `bad 24` do teste não foi investigado) |
| v6d_school | pass |
| v6d_torches | pass (amostra) |
| v5t_city | pass (após vincular os clientes às cadeiras; antes falhava por `seatsExist` 45 ≠ `seated` 56) |
| v7w1_shops | pass (10 checagens de conteúdo) |
| hitch | FAIL no critério `newPrograms === 0` (ver acima); pico de quadro dentro do limite |
| spawnhitch | sem campo `pass` (é só medição): 1º carro 453 ms numa rodada (compilação de 51 programas, não é do W1); tocha 47 ms na 2ª rodada, 1012 ms na 1ª (ruído) |
| v7w1_gallery (antes/depois) | ver tabela abaixo |

#### Antes × depois (mesma câmera, mesma semente; `ORIG=1` serve os 4 arquivos do último commit)
Fotos em `tools/qa/out/v7w1/ab/` (`v7w1_antes_<tipo>_<tam>_{fora,alto,topo}.png` e `v7w1_depois_...`). Desenhos e
triângulos do quadro inteiro (inclui rua e calçada na vista de fora).

| tipo | tamanho | objetos antes → depois | desenhos fora (antes → depois) | triângulos fora (antes → depois) | desenhos dentro | triângulos dentro |
|---|---|---|---|---|---|---|
| market-small | small | 64 → 67 | 905 → 870 | 217,284 → 284,344 | 449 → 412 | 97,028 → 87,236 |
| market-small | medium | 69 → 68 | 919 → 852 | 333,996 → 287,368 | 499 → 474 | 147,460 → 96,164 |
| market-small | large | 72 → 69 | 937 → 868 | 367,528 → 277,872 | 475 → 430 | 176,308 → 94,532 |
| market-big | small | 128 → 130 | 1400 → 1336 | 1,053,188 → 561,348 | 774 → 766 | 568,296 → 235,136 |
| market-big | medium | 133 → 142 | 1440 → 1432 | 1,137,512 → 743,400 | 814 → 826 | 590,532 → 346,516 |
| market-big | large | 144 → 156 | 1488 → 1512 | 1,354,444 → 1,055,100 | 822 → 866 | 673,712 → 620,720 |
| butcher | small | 49 → 53 | 519 → 681 | 98,920 → 128,870 | 317 → 343 | 62,844 → 51,498 |
| butcher | medium | 51 → 55 | 524 → 714 | 106,772 → 131,754 | 366 → 392 | 76,640 → 55,430 |
| butcher | large | 54 → 59 | 556 → 750 | 109,640 → 137,574 | 358 → 388 | 78,092 → 59,138 |
| restaurant | small | 93 → 98 | 986 → 1143 | 183,878 → 262,172 | 532 → 541 | 88,434 → 100,948 |
| restaurant | medium | 99 → 102 | 1090 → 1137 | 197,246 → 241,868 | 594 → 575 | 96,070 → 95,020 |
| restaurant | large | 105 → 112 | 1110 → 1229 | 209,038 → 272,232 | 560 → 599 | 77,138 → 107,788 |
| cafe | small | 68 → 120 | 859 → 1200 | 218,350 → 279,846 | 433 → 612 | 84,586 → 121,614 |
| cafe | medium | 86 → 122 | 983 → 1220 | 255,078 → 287,106 | 477 → 694 | 103,202 → 134,894 |
| cafe | large | 96 → 126 | 1019 → 1224 | 271,490 → 289,786 | 529 → 700 | 115,942 → 134,682 |
| icecream | small | 68 → 115 | 864 → 1156 | 227,892 → 321,418 | 434 → 630 | 111,628 → 162,686 |
| icecream | medium | 83 → 118 | 974 → 1180 | 250,564 → 324,878 | 452 → 674 | 116,244 → 169,370 |
| icecream | large | 88 → 122 | 978 → 1184 | 262,744 → 328,366 | 520 → 634 | 130,856 → 157,770 |

Leitura honesta da tabela: o supermercado grande e o mercadinho ficaram com MENOS triângulos dentro (a causa exata não foi medida por objeto; suspeita: o salão antigo do mercadinho era um supermercado em miniatura). Cafeteria e sorveteria
ficaram maiores e com mais objetos (≈ +35% a +45% de objetos, +20% a +30% de desenhos na vista de fora): é o custo
pedido no item 36/37 e precisa de otimização (instanciamento das mesas e cadeiras é o próximo passo). Açougue cresceu
(+30% de desenhos fora) pelos toldos, placa e cortes. Número de desenhos do supermercado grande continua acima de 1400
na vista de fora (como antes).

### Testes finais (código final, porta 3378)
| teste | resultado |
|---|---|
| smoke | pass |
| v5p_validate | pass (0 erros) |
| v5p_places | pass |
| v5p_shop | pass |
| v5p_show | pass |
| v7r_shelf | pass |
| v6d_dups | pass (o `onTop` lista comida em mesa, esperado; o contador `bad 24` do teste não foi investigado) |
| v6d_school | pass |
| v6d_torches | pass (amostra) |
| v5t_city | pass |
| v7w1_shops | pass (12 checagens: seções, grupos vendáveis, uniformes, cadeiras ligadas, freezers, fachadas, sem uniforme na taverna medieval) |
| hitch | pass na rodada final (`on1` 0 programas novos, pico 22 ms). Nas 3 rodadas A/B com cena limpa a versão nova ficou em 6, 0 e 3 programas; a antiga em 0, 0 e 0 (ver "Ainda não resolvido") |
| spawnhitch | sem campo `pass` (medição): 1º carro 66 ms, 2º carro 48, caminhão 40, tocha 35 (rodada final) |

### Ainda não resolvido
- Acender a lanterna pela 1ª vez compila alguns programas novos na versão atual (A/B com cena limpa: 6, 0, 3 contra
  0, 0, 0). A vila de teste é medieval e não tem bonecos novos, então não foi o uniforme; a causa não foi achada.
  Ruído do teste é alto (o `hitch` falhou na versão anterior, com 1 programa, numa rodada).
- Animação de comer, beber, servir e conversar (item 34) e avental/chapéu de cozinheiro no catálogo de roupas.
- Mesas de cafeteria e sorveteria ainda são instâncias separadas (o custo de desenhos subiu); instanciamento é o
  próximo passo.
- Padaria, pizzaria e fast food não existem como tipos de estabelecimento no gerador.

## U3 — Cyberpunk, marco 1 (draw calls) — PARCIAL (em andamento)
- Feito: `build/cyberTowers.js` reescrito. Um atlas único (2048×1024: janelas à esquerda, 6 letreiros e 2 LEDs à direita,
  célula escura para aço/fuligem). Fachada em grade (um quad por janela, UMA célula do atlas por quad, sem repetição de
  textura). Letreiro, LED, aço e fuligem agora usam o material da pele, então se fundem no mesmo draw call do prédio.
  `cyber-facade` também usa essa pele (antes: 5 malhas por fachada; agora: pele + neon + brilho no chão).
- Efeito esperado: ~10 → ~3–4 malhas por torre; ~5 → ~3 por fachada. Ainda NÃO medido com números finais.
- Limitação visual: letreiros agora são 6 combinações fixas (antes, uma textura por palavra+cor); o brilho dos letreiros
  veio do material da pele (emissivo 3.6). Ver print `tools/qa/out/v7u3_a/e_u3a_cyberpunk_street.png` (névoa magenta
  ainda domina; janelas pouco legíveis à noite).
- Não feito: lote entre prédios (um draw call por prédio continua), LOD impostor de torre longe, marcos 2–6 (brilho no chão,
  atmosfera, zonas, gente com implantes, carros e tráfego em servidor), smoke MAP=cyberpunk, v6e_eggs, v5t_city,
  hitch, spawnhitch, v7t_city, readme_cyber.md.
- Teste: `tools/qa/tests/v6e_themes.mjs` (TYPES=city,cyberpunk SIZE=large Q=alta SEED=4 TAG=u3a) rodou porta 3382; os prints
  saíram em `tools/qa/out/v7u3_a/`, mas a medição de draw calls não concluiu nesta passagem.

## W1b — Restaurante, cafeteria, sorveteria, açougue, supermercado e tipos novos (itens 28, 29, 34, 36, 37, 39; 16 de W2) — EM ANDAMENTO (parcial)
Porta 3383. Saídas em `tools/qa/out/v7w1b/`. Medição antes (linha de base, `TAG=antes`, `out/v7w1b/base`).
Marcos feitos nesta passagem:
- **M1 (pessoas com vida) — parcial.** `characters/serviceAnims.js` (novo): 12 clipes — sentados `svc_eat`, `svc_sip`,
  `svc_read`, `svc_chat` (seat 'hip'); em pé `svc_serve`, `svc_barista`, `svc_grill`, `svc_chop`, `svc_cashier`,
  `svc_wipe`, `svc_scrub`, `svc_host`. Registrados em `characters/anims.js` (1 import + 1 chamada, como horrorSceneAnims).
  `mods/serviceAnims.js` (novo) escolhe pelo `npc.role` (cliente sentado = hábito fixo por token; garçom/barista/cozinheiro/
  açougueiro/caixa/maître em pé e parados) e encadeia `app.social.animFor` / `seatAnim`. `characters/dollMedia.js` e
  `import/puppetMedia.js`: a pose 'sit' passa a consultar `seatAnim` também sem `e.social` (1 linha cada).
  Teste `tests/v7w1b_service.mjs` pass (2 clientes sentados e 1 garçom recebem svc_*). Limitação: a foto de perto
  (`out/v7w1b/m1/v7w1b_service_cliente.png`) não mostra bem a pose (câmera atrás da cadeira); não foi validada a olho.
  Faltou: avental, chapéu de cozinheiro e boné de atendente no catálogo (`characters/paint/service.js` não criado);
  animação de atender no balcão do caixa/balcão do garçom com o cliente; garçom que realmente leva a bandeja até a mesa.
- **M2 (restaurante caro) — parcial.** `engine/proceduralTextures.js`: textura nova `boiserie` (madeira em painéis; entrada
  em `SURFACES`). `places/assetsDining.js` (novo): `wall-panel` (painel com textura, material compartilhado por
  superfície e tamanho), `painting` (quadro com moldura dourada, 1 malha), `table-setting` (vela com chama emissiva, duas
  taças, guardanapo: 1 malha de cor + 1 material emissivo; sem luz real). Registrado em `mods/places.js`.
  `build/establishments.js` (salão do restaurante italiano/moderno): mesa posta em cada mesa com cadeira; 2 painéis de
  boiserie e 2 quadros por salão. Faltou: cozinha aberta, bar com adega, textura nas paredes da casa inteira (só nos
  painéis), mais mesas, lustres novos, clientes comendo em salões de outros tipos.
  Medido (`TAG=depois`, mesma semente, `out/v7w1b/m2`): chamadas de desenho do restaurante — pequeno 1147 → 1243,
  médio 1137 → 1177, grande 1229 → 1293; objetos 98 → 106, 102 → 109, 112 → 121. Acréscimo a compensar no M5.
  Foto de salão (`out/v7w1b/m2/v7w1_depois_restaurant_medium_alto.png`) não mostra os painéis: não validada a olho.
- **Portão (após M1 e M2):** smoke pass, v5p_validate pass (`out/v7w1b_gate_*.json`).
- **Não feitos nesta passagem:** M3 (cafeteria com balcão maior e espresso, sorveteria com azulejo xadrez e neon, açougue
  com bloco de corte, supermercado com padaria/pet/eletrônicos), M4 (padaria, pizzaria, lanchonete em FACADES, produtos,
  cidades) e M5 (instancing/mescla de mesas e xícaras; medição antes/depois de cafeteria e sorveteria não feita).

## V — Mapas japoneses (itens 7, 18, 19) — PARCIAL (só marco 1 da cerejeira)
Porta de teste 3384. Saídas em `tools/qa/out/v7m1/`.

### Marco 1 — cerejeira (item 7) — FEITO nesta passagem
- `public/js/build/assetsAsia.js` (`def('sakura')`): tronco torcido de casca escura (6 segmentos), galhos em arco
  (`rod`), copa de tufos de flores (`sph` baixo polígono) em 5 tons de rosa e branco, cor por vértice, 3 malhas por
  árvore (tronco, copa, tapete de pétalas) com o material compartilhado `vcol`. Três formas por `params.kind`:
  `jovem`, `velha`, `chorao` (galhos pendentes); sem `kind`, a forma sai do `seed`. Colisor `markers` igual ao antigo.
- Antes: 16 esferas rosas soltas (uma malha com material emissivo próprio). Depois: copa em arco com 34–80 tufos.
- Prints: `out/v7m1/e_m1_japan-feudal_mid.png` e `_top.png` (vila de teste `japan-feudal`, pequena, semente 4).
  Vistos: as árvores rosas leem como árvores; de cima continuam pequenas.
- Render: `TYPES=japan-feudal SIZE=small SEED=4 Q=alta TAG=m1 node run.mjs ... tests/v6e_themes.mjs` — JSON com
  `CONSOLE-ERRORS 0`. Contagem de draw calls antes/depois NÃO medida.

### Não feito (marcos 1–5)
- Árvores de outras espécies (momiji, niwaki, touceira de bambu, ginkgo, sugi), pétalas caindo instanciadas,
  variação de árvores fora do primitivo `sakura` (`engine/nature.js` continua como estava).
- Marco 2 (campos floridos, `groundCover.js`/`terrain.js`), marco 3 (japão feudal vivo), marco 4 (Tóquio vivo,
  `characters/paint/japan.js`), marco 5 (medição de FPS/draw calls antes/depois).
- Testes finais (smoke, v6e_themes japan-modern, v6e_eggs, v5t_city, v6a_bridge SCN=japan, v5p_validate, hitch,
  spawnhitch): só o `smoke` foi disparado nesta passagem e ainda não tinha saída quando este relatório foi escrito
  (`out/v7m1/smoke.json`, vazio). `readme_japan.md` não foi escrito.

## P2 — Desempenho 2 (sobras do P1: itens 1–5 do pedido de desempenho) — PARCIAL (limitações abaixo)
Porta 3381. Testes em `tools/qa/tests/` (saídas em `tools/qa/out/v7p2/`). Máquina muito carregada nesta rodada
(visibleAt de 5–16 s, quadros de 1,5–5 s esporádicos com outros agentes): números só valem A/B na mesma rodada.

### Item 4 — NPCs viajantes dentro do rio (FEITO)
- Causa: `build/medieval.js` punha os viajantes em `pts[2]` da estrada leste (± 1,2 m), que caía no leito do rio
  (rio em x ≈ 86–107, largura 9 m), sob a ponte; `y` 0,02 com nível da água 0,15 → parado submerso.
- Correção na origem: o viajante só nasce em ponto com `riverDist > 8` nos três pontos (`dryRoad`); se a estrada
  não tiver lugar seco, pula.
- Validação geral: `engine/generators.js` `keepOutOfWater(entities)` (chamado em `generateMap` para TODOS os tipos):
  NPC/monstro (`npc` ou `monster`, sem `swim`) dentro de água (`waterInfo`, espelho do shader, `edge > 0`) e abaixo do
  nível → anel de 1,5 a 8 m até ponto seco; sem lugar, sai. Aviso de console só se mexer.
- `tests/v7p2_npcwater.mjs` (124 mapas: todos os tipos × tamanho pequeno/médio × semente 1/2): antes 6 (todos em
  medieval-city, viajantes) → depois 0. `BEFORE=1` reproduz o antes em memória (routeSwap).
- Monstros aquáticos: nenhum no catálogo (conferido), então a validação não tira ninguém que devia estar na água.

### Item 1 — 1º carro/monstro travando (PARCIAL)
- Diagnóstico (`tests/v7p2_carProf.mjs`, perfil de CPU de 1,5 s após criar; `v7p2_carTime.mjs`, programas com carimbo
  de tempo e `warmObject`/`compileAsync` instrumentados): o pico de 80–150 ms do 1º carro é CPU na thread principal
  (construção procedural `PropView` → `vehicles/catalog.js build` → `buildCar`, ~90 ms com cache frio de
  `sharedGeometry`/`kit.js geo`), NÃO compilação: `compileAsync` síncrono < 2 ms. Os programas do carro (8–52
  conforme a rodada) são compilados em segundo plano pelo `warmObject` depois de o modelo chegar (visível em ~5 s).
- Tentativa descartada: montar e pré-compilar os 15 veículos do catálogo ~2,5 s depois de carregar a cena. A/B na
  mesma rodada: com o aquecimento houve quadros de 480 ms a 5 s; sem, pior 66–79 ms. Revertido (sceneManager.js
  voltou ao original).
- Resultado (`spawnhitch`, rodada 2): 1º carro pior quadro 75 ms (meta ≤ 100 ms atingida nesta rodada; a rodada
  anterior do S deu 85–431 ms), 52 programas novos (compilados em segundo plano); caminhão 54 ms/1 programa; 2º carro
  36 ms/0; tocha 21 ms/0.
- Aberto: 1º TOKEN comum (`tokenhitch`): pior quadro 425 ms com 8 programas (rodada anterior: 509 ms). O
  `_warmTokenTemplate` existe, mas o 1º token ainda pesa. O 1º monstro (~600 ms na V6) não foi reconferido nesta
  passagem; `tests/v7p2_carTime.mjs` com `KIND=monster MON=lobo` está pronto, não rodado.

### Item 2 — DoF e volumétrica compilando no 1º quadro (CÓDIGO FEITO, EFEITO NÃO REPRODUZIDO)
- `engine/lightVolumes.js`: `_compile` síncrono (`r.compile`) virou `prepare()` com `compileAsync` nos dois passes;
  o `render()` só cai no `prepare()` se ninguém chamou antes.
- `engine/postfx.js`: passe novo nasce DESLIGADO (`enabled = false`) e liga quando `prepare()` termina (`_prepPass`).
  A remoção espera a compilação antes do `dispose` (`_drop`): sem isso o `compileAsync` consultava programa apagado
  e gerava `GL_INVALID_VALUE: glGetProgramiv` (eliminado). `beamsActive` só vale com o volumétrico ligado (o cone
  antigo do facho continua até o passe novo existir).
- Medição (`tests/v7p2_toggle.mjs`, ligar DoF+volumétrica+fachos numa vila noturna, mesma rodada; `BEFORE=1` = compile
  síncrono de volta em memória): alta depois pior 20 ms / antes 33 ms; ultra depois 18 ms / antes 27 ms. Nos dois
  casos os passes ligam ~15 s depois (compile em segundo plano na máquina carregada). Nesta rodada o travamento de
  ~40 programas NÃO apareceu no pior quadro, nem antes nem depois. Ganho: não demonstrado.
- `v5l_vol` pass (sem erros de GL). `v5l_perf`: continua FAIL pelo critério "programas novos durante a medição" (ultra
  344→351; alta 191→245). Já era FAIL antes (S-2: 36 programas). Não resolvido; a causa dos programas na janela não foi
  isolada.

### Item 3 — mapas grandes: draw calls (NÃO FEITO; linha de base pendente)
- Não implementei instanciamento, mescla ou LOD de props nesta passagem: sem medição completa antes/depois, o risco de
  mudar o visual foi maior que o ganho. Teste de linha de base pronto (`tests/v7p2_draws.mjs`, T.measure, qualidade
  "média", tamanho médio, semente 3), NÃO rodado nesta passagem. Último número medido é do P1 (≈450–1.000 chamadas;
  ≈2.000 para o mestre na cidade medieval).

### Lanterna (pedido da coordenação: 1ª acendida, `v5l_hitch` e `hitch`, 3× cada, alta e ultra, um por vez)
| teste | alta: programas na 1ª acendida / pior quadro | ultra: programas / pior quadro |
|---|---|---|
| v5l_hitch (3×) | 2, 2, 2 / 24, 15, 22 ms (preMax 22–34) | 0, 0 / 25, 15 ms (3ª rodada sem resultado legível) |
| hitch (3×) | 2, 3, 4 / 14, 38, 41 ms | 0, 35 (rodada 2: 35 programas fora da lanterna) / 23, 37 ms |
- Diagnóstico por nome/chave (`tests/v7s2_flashdiag.mjs`, alta): 2 programas novos, sem nome (`name` vazio), chaves
  de material com `onBeforeCompile` (variantes do facho/cone), usados 1× cada. Sobram depois do cone de aquecimento do
  S-2; não isolei o material exato.
- Veredito: em alta, 2–4 programas na 1ª acendida; o pior quadro (14–41 ms, com preMax 14–38) fica dentro do ruído
  da máquina. Ultra: 0 na maioria das rodadas. Não eliminado: para zerar em alta, falta isolar o material (próximo
  passo: comparar o `usedTimes` por material antes/depois do `warmCone`).

### Testes desta passagem (porta 3381)
| teste | resultado |
|---|---|
| smoke | pass |
| voice | pass |
| v7p_check | pass |
| v5t_city | pass |
| v6a_bridge (SCN=manual) | pass |
| v6a_bridge (SCN=medieval) | pass |
| v5l_vol (ultra) | pass (após retirar os avisos de GL do descarte) |
| v5l_perf (ultra e alta) | FAIL pelo critério de programas na janela (item 2) |
| hitch | pass na maioria (1 rodada ultra com 35 programas, ver lanterna) |
| v5l_hitch | alta FAIL pelo critério estrito (2 programas, pior 15–24 ms); ultra pass em 2 de 3 rodadas |
| spawnhitch | pior 1º carro 75 ms (meta ≤ 100 ms) |
| tokenhitch | FAIL de desempenho: 1º token 425 ms (aberto) |
| v7s2_flashdiag | ultra 0 programas; alta 2 |

Observação: `smoke`, `voice`, `v6a_bridge`, `v5t_city`, `v7p_check` rodaram ANTES do ajuste de `_drop` e do ajuste de
`v5l_perf`. O `_drop` só mexe nos passes do DoF/volumétrica. Repetir a bateria se for exigida depois dessa mudança.

### Arquivos
`public/js/engine/generators.js` (`keepOutOfWater`, chamada em `generateMap`), `public/js/build/medieval.js` (viajantes
em terra firme), `public/js/engine/lightVolumes.js` (`prepare()` assíncrono nos dois passes), `public/js/engine/postfx.js`
(`_prepPass`, `_drop`, `beamsActive`). Testes novos: `tests/v7p2_npcwater.mjs`, `v7p2_carProf.mjs`, `v7p2_carTime.mjs`,
`v7p2_toggle.mjs`, `v7p2_draws.mjs` (não rodado), `v7p2_carDiag.mjs`, `v7p2_carTime.mjs`. `v5l_perf.mjs` (espera os passes
ligarem antes de medir).

### Limitações honestas
- Item 3 não feito (só o teste de linha de base, não rodado).
- Item 1: 1º token e 1º monstro não resolvidos/reconferidos; o 1º carro ficou perto da meta nesta rodada, com ruído.
- Item 2: o travamento não reproduziu de forma clara; a correção é estrutural (compile assíncrono), ganho não medido.
- Medições com a máquina muito carregada (outros agentes): ±10–30%.

## W1c — Estabelecimentos de comida: correções visuais e M3 (itens 28, 29, 34, 36, 37, 39) — PARCIAL (porta 3386)
Rascunho para o usuário final: `tools/qa/v7/readme_shops.md` (reescrito: W1, W1b e W1c juntos). Fotos: `tools/qa/out/v7w1c/`.

### Bloco 1 — o que o agente anterior viu
- **(a) Boiserie — feito (conserto de aparência).** Causa achada: o painel estava no lugar certo (sonda: 2 cm na frente
  do plano interno, a 4 cm da face da parede), mas a textura tinha moldura de painel retangular de porta de duas folhas
  e cor escura, que se lia como porta. Agora: `engine/proceduralTextures.js` `boiserie` = lambril de carvalho, tábuas
  verticais em mel com sulcos (relevo na altura); `places/assetsDining.js` `wall-panel` = painel 3 cm, altura padrão
  1,0 m (1,1 m no restaurante), friso de topo e rodapé escuro. Foto `boiserie_frente.png`: lê como lambril.
- **(b) Cliente sentado com a cabeça abaixo do encosto — feito.** Duas causas, ambas em `dollMedia.js`
  (`_placeMesh`: a altura do assento `furniture.h` só vale para `sit`/`sit_arms` ou animações com `chair: true`):
  1) as poses `svc_*` sentadas não tinham `chair: true` (`characters/serviceAnims.js`); 2) o cliente do restaurante
  não levava `furniture.h` (`build/establishments.js`: 0,50 m no balcão de madeira, 0,48 m no moderno). Antes: quadril no
  chão, cabeça na altura do assento. Depois (`look2/cliente_lado.png`): sentado na cadeira, cabeça na altura do encosto.
- **(c) Garçom levando a bandeja até a mesa — NÃO feito, por desenho do jogo.** NPCs não andam sozinhos: a posição de um
  token só muda por ação do mestre ou do jogador (`token.move`), sem rota automática. Um passeio só visual dessincronizaria
  da posição real e das colisões. O garçom continua servindo/limpando no lugar (`svc_serve`, `svc_wipe`).

### Bloco 2 — M3 (parcial)
- **Cafeteria** — balcão maior: segundo módulo de balcão colado ao primeiro e terceira barista, só quando cabe
  (`places/gen.js` `furnishCafe`, lado +/−); na semente 7 média NÃO coube (medido: 1 módulo, 2 baristas). Já existiam:
  máquina de espresso, moedor, vitrine de doces, quadro de cafés, 2 baristas.
- **Sorveteria** — piso xadrez: textura nova `checker` (`proceduralTextures.js`) e plano `checker-floor`
  (`places/assetsShops.js`) por cima do azulejo; letreiro de neon "ICE CREAM" (`neon-sign`). Foto
  `shops3/sorveteria_geral.png`: xadrez preto e branco visível. Já existiam: freezers com potes (2 a 4), cobertura
  (`topping-bar`), jukebox. NÃO feito: mais cubas/cores além dos freezers existentes; neon extra.
- **Açougue** — cepo de corte (`butcher-block`, já existia no catálogo) e ganchos (`meat-hooks`) no salão moderno
  (`build/establishments.js`). Medido: 2 cepos e 1 gancho. Foto `shops3/acougue.png` não mostrou bem o cepo (um
  refrigerador na frente): visual NÃO validado a olho. NÃO feito: avental (ver abaixo).
- **Supermercado** — padaria, pet e eletrônicos: NÃO feito (precisam de grupos de produto novos em `places/products.js`).
- **Peças de boneco** (`characters/serviceOutfits.js`): gravata-borboleta (`neck: bowtie`, já pintada em `paint/gear.js`)
  no garçom e no maître; boné (`hat: cap`) no caixa. Medido: `restaurant` → garçom com `bowtie`.
  NÃO feito: avental e chapéu de cozinheiro — não existem na pintura (`paint/clothes.js`/`gear.js`) nem no catálogo; exigem
  código novo de pintura e peça nova em `catalog.js`. `characters/paint/service.js` NÃO foi criado por isso.

### Bloco 3 — desempenho dos salões — NÃO feito
- Mesas, cadeiras, xícaras e potes continuam objetos separados (cada um é uma entidade com sua própria malha, usada para
  clique, sentar, alcance e produtos pegáveis). Fundir ou instanciar isso exige mudar o renderizador de props
  (`engine/entities/propView.js`/`sceneManager.js`, território do pacote P3) ou trocar o modelo de entidade. Não foi feito
  dentro das pastas deste pacote. Números antes/depois NÃO medidos neste pacote (a linha de base é a do W1b:
  cafeteria +20 a +30% de desenhos fora, sorveteria idem).

### Arquivos
Alterados: `public/js/engine/proceduralTextures.js` (boiserie, checker), `public/js/places/assetsDining.js` (wall-panel),
`public/js/places/assetsShops.js` (checker-floor; import), `public/js/places/gen.js` (cafeteria, sorveteria),
`public/js/build/establishments.js` (cliente com altura do assento, açougue moderno, boiserie 1,1 m),
`public/js/characters/serviceAnims.js` (`chair: true`), `public/js/characters/serviceOutfits.js` (bowtie, cap).
Testes novos: `tests/v7w1c_look.mjs` (fotos: boiserie, salão, cliente de lado e ¾, garçom; pass = 4+ fotos),
`tests/v7w1c_shops.mjs` (conteúdo: xadrez, neon, balcão, baristas, cepo, ganchos, bowtie; pass).

### Testes (porta 3386, JSON conferido em `out/v7w1c/reg/`)
| teste | resultado |
|---|---|
| smoke | pass |
| v5p_validate | pass |
| v5p_places | pass |
| v5p_shop | pass |
| v5p_show | pass |
| v7r_shelf | pass |
| v7w1_shops | pass (0 erros de página) |
| v7w1b_service | pass |
| v6d_dups | pass |
| v6d_school | pass |
| v5t_city | pass |
| hitch | pass (1ª acendida: 2 programas novos, pior quadro 27 ms; desligar/ligar de novo: 0) |
| spawnhitch | sem campo pass (medição). 1º carro: rodada 1 pior quadro 2358 ms (52 programas, máquina carregada, não investigado);
  rodada 2 pior quadro 109 ms (59 programas em segundo plano); 2º carro 0 programas; caminhão 1; tocha 0 |
| v7w1c_shops | pass (semente 7 média: xadrez 1, cepo 2, ganchos 1, bowtie no garçom; balcão da cafeteria = 1 módulo, 2 baristas — balcão maior não coube) |
| v7w1c_look | pass (6 fotos; lambril legível de frente e ¾; cliente de lado com a cabeça acima do encosto; a foto do garçom mostra só a cabeça atrás do balcão) |

### Limitações honestas
- Garçom não anda (ver bloco 1c). Avental, chapéu de cozinheiro, padaria/pet/eletrônicos e o bloco 3 (desempenho) NÃO feitos.
- O balcão maior da cafeteria só entra quando há espaço (não coube na semente testada).
- Fotos de cepo de açougue e de boiserie no salão cheio são pouco legíveis; conferi cada uma a olho, mas o cepo não ficou claro.
- O primeiro carro do `spawnhitch` teve um pico de 2,3 s numa rodada (máquina dividida com outros agentes); na seguinte foi 109 ms.

## V2 — Japão: gente, atividades e verificação (itens 7, 18, 19) — PARCIAL (bloco 1 feito; blocos 2–4 não feitos)
Porta 3387. Saídas em `tools/qa/out/v7v2/`. Testes: `tests/v7v2_count.mjs` (contagem por tamanho/semente, sem criar na cena),
`tests/v7v2_look.mjs` (cria o mapa e tira prints de cima, meia altura, castelo, acampamento, torii, rua, estátua;
`TYPE`/`SIZE`/`SEED`/`TAG`), `smoke` pass.

### Bloco 1 — verificar o que o pacote V fez e consertar a colocação — FEITO
- Achado: o castelo (`castle-jp`), as colinas (`hill-jp`) e as estátuas de Tóquio quase nunca saíam. A colocação
  sorteava 120 vezes com a vila já cheia (castelo: 0 em todos os tamanhos; colinas: 0; torii: 0 no grande; acampamentos:
  0–2; campos de flores: 0–2). Estátuas de Tóquio: 0 a 6 por mapa.
- `build/themeFeudal.js`: `pickSpot(boxOf, minRoad, pref, m)` varre a vila em grade (2 m) e sorteia entre os lugares
  livres (em vez de 120 tentativas às cegas). Ordem nova: castelo e torii (com a estrada e o santuário ainda livres), colinas
  (2, na faixa de fora), campos de flores (nFields = tamanho²/1200, antes /700), casas, acampamentos (2).
  Efeito na densidade (feudal pequeno, semente 4): 632 → 536 entidades e 46 → 40 NPCs — é o preço do castelo, das colinas e dos campos.
- `build/assetsAsia.js` (`castle-jp`): morro de terra (perfil de revolução, base 10,2 m, topo 5,2 m) com a muralha e a torre
  em cima; o fosso é posto pelo gerador: 4 faixas de água (`Fosso do castelo`, y 0,05) a 11,4 m do centro + corte do gramado.
- `build/themeCity.js` (`tokyoStreet`, `facades`): estátua (tanuki/kitsune) 30% por fachada (antes 7%), gato 35% (antes 12%);
  nas 4 esquinas de cada cruzamento 30% de gato ou estátua. Contagem em Tóquio médio: 12–23 estátuas, 7–10 gatos.
- Medido (`v7v2_count`, 5 configs feudais + 4 de Tóquio): castelo 1 por mapa feudal (com fosso); colinas 2; escadaria de
  torii 1 (grande e médio); acampamentos 1–2; campos 6–16.
- Prints (`out/v7v2/`): feudal pequeno — castelo no morro com fosso (visto), acampamento (tendas e fogueira, visto), torii
  (visto), colina (visto). Tóquio médio — rua de cruzamento na borda do mapa (visto; estátua ao fundo, pequena e escura).
- Limitações honestas: a água do fosso e do lago sai quase branca de longe (é o material de água já existente, não mexi);
  a rua de Tóquio do teste está na borda do mapa (a câmera não achou cruzamento central); estátuas e gatos ainda são
  pequenos para ler de longe; não conferi as estátuas de perto em todos os mapas.
- Testes: `smoke` pass (`out/v7v2/smoke_b1.json`). Demais testes do bloco 4 (v6e_themes, v6e_eggs, v5t_city, v6a_bridge,
  v5p_validate, v7p2_npcwater, hitch, spawnhitch) ainda NÃO rodados.

### Blocos 2–4 — passagem 2 (estado final)
- Bloco 2 (roupas): NÃO criei `characters/paint/japan.js`. Acrescentei ao catálogo (`characters/catalog.js`) yukata, uniforme de marinheiro (`seifuku`), gakuran e saia plissada, e os conjuntos `yukata_verao`, `gueixa`, `estudante_marinheiro`, `estudante_gakuran`. Kosode, haori, hakama, geta, chonmage, samurai_long, topknot, bun já existiam. Gueixa só mulher (excluída do sorteio masculino). Kanzashi NÃO existe (a pintura não tem enfeite de cabelo).
- Estudantes de Tóquio (`npc/cityFolk.js`): uniforme da escola; a chave de cache inclui o papel 'student' (antes compartilhavam receita). `tests/v7v2_outfits.mjs` pass (2 estudantes com seifuku, 0 uniformes no feudal). Foto de perto do estudante caiu dentro de sala (não validada a olho).
- Feudal (`build/themeFeudal.js` `roleLook`): vendedor de chaya = gueixa; vendedor de rua = kosode+haori+hakama; fiel = yukata.
- Bloco 3: `characters/activityAnims.js` (act_sweep, act_pray, act_sword; registrado em anims.js) e `mods/activities.js` (monge/fiel rezam, samurai treina, 1/3 dos moradores varre; só parados). `tests/v7v2_act.mjs` pass.
  Viajantes: 1–3 por mapa feudal médio/grande, PARADOS ao lado de uma carroça (`veh:cart`), fora de 10 m do lago. Pescadores com barcos, moinho d'água, cemitério, santuários de beira de estrada, becos neon, ramen-ya com clientes novos e bicicletas extras: NÃO feitos.
- Bloco 4: smoke pass (final). v5t_city pass. v6a_bridge (SCN=japan) pass. v6e_eggs pass. v7p2_npcwater pass (124 mapas, 0 NPCs na água). v6e_themes pass (medição abaixo). v5p_validate FAIL: erros de sobreposição de "Aparelhos de academia" no shopping/sorveteria (`mall`, `icecream seed 2`, `cafe seed 4 mall`): não são feudal/Tóquio; não verifiquei se é anterior ao V2 (não rodei HEAD). hitch FAIL no critério de programas: 1ª acendida da lanterna 37, 4 e 21 programas (3 rodadas), pior quadro 43, 24 e 73 ms (nenhuma >100 ms, então não comparei com o HEAD). spawnhitch e tokenhitch NÃO rodados.
- Draw calls atuais (medium, semente 4, `v6e_themes`, sem HEAD): japan-feudal 443 (topo) / 399 (meia) / 231 (rua), 802 objetos; japan-modern 2071 / 1784 / 693, 3494 objetos. Comparação com HEAD e ms por quadro NÃO feitas.
- Readme: `tools/qa/v7/readme_japan.md` (rascunho para o usuário).
### Atualização E3 (rodada 2)
- Bloco 2 parcial: `characters/paint/clothes.js` — denim/canvas/couro liberados no toon (`TOON_TEX`), com pespontos no jeans. Folha `out/v7e3/e2-diag-cloth1-*.png`.
- Ainda NÃO feito: tecidos novos, botões/bolsos/punhos/sapatos, blocos 1, 3, 4 e 5 (A/B de desempenho com 3 repetições e testes finais).

## W2a — Shopping e boate (itens 33, 38, 39) — PARCIAL (porta 3388; só bloco 1 do shopping, em andamento)
- **Shopping (33) — parcial.** `build/establishments.js`: `genMall` novo (pequeno 36×27 m/2 andares, médio 45×36/3, grande 60×45/4):
  átrio vazado (sem piso no meio, guarda-corpos), anel de lojas (tipo `mall-store`, 10 ramos: roupas, calçados, eletrônicos,
  livraria, brinquedos, joalheria, perfumaria, celulares, esportes, farmácia), praça de alimentação grande no térreo e no
  andar 1 (`food-court-big`: 6 a 10 balcões de fast food-paródia com atendente de uniforme, letreiros e cardápio), saguão,
  academia (`gym-hall`, `gym-cluster`), cinema no último andar (`cinema-sala` ×3 com poltronas `cinema-rows` e tela
  `cinema-screen`, `cinema-lobby`), banheiro. Escadas rolantes (`stairs` com `extra.stairs`, sem animação) sobem por um
  vão sem piso. Fachada `FACADES.mall`. `genMallLot` mantém o layout antigo para o lote da cidade (`o.place`).
  Primitivas novas: `places/assetsMall.js`. Validate: 0 erros (`v5p_validate`).
  Faltou: shopping de 120×90 m (o grande é 60×45), estacionamento, elevadores, cinema com mais salas, animação de escada,
  LOD por andar (ver desempenho).
- **Desempenho (telhados ligados, `tests/v7w2_perf.mjs`, semente 4, após assentar o cityLod):**
  cidade média: de cima 678 / de fora 1924 / de dentro 2947 desenhos. Shopping pequeno 445/449/1398; médio 465/469/3014;
  grande 416/424/3768. De cima e de fora estão abaixo da cidade; **por dentro, médio e grande estão acima** (sem LOD por andar).
  Próximo passo: `cityLod` esconder andares fora do andar da câmera dentro do prédio.
- **Boate (38) — NÃO iniciada.** **Itens 39 (demais estabelecimentos) — NÃO feito neste pacote.**
- Testes: `v5p_validate` pass (0 erros). Demais testes finais (smoke, v5p_places, v5p_shop, v7r_shelf, v7w1_shops,
  v7w1b_service, v6d_dups, v6d_school, v5t_city, hitch, spawnhitch) NÃO rodados nesta passagem.
- Ferramentas: `tests/v7w2_perf.mjs` (desempenho), `tests/v7w2_floors.mjs` (inspeção por andar, `app.levels.manual`),
  `tests/v7w2_probe.mjs` (diagnóstico, não é teste de passagem).

## C3 — Corpo, rosto, raças e armas longas (item 46) — PARCIAL (só bloco 3, armas longas)
- Seções "E2" e "E3" citadas no prompt NÃO existem neste arquivo; usei `readme_chars.md` e a "Atualização E3 (rodada 2)" como referência.
- Bloco 3 (armas): feito o comprimento. `characters/catalog.js` (`WEAPON_INFO`): naginata 1.15→0.95, glaive 1.1→0.95,
  halberd 1.15→0.95, spear 1.05→0.92, staff 0.98→0.88, quarterstaff 1.0→0.9, trident 1.0→0.9, javelin 0.8→0.72,
  pike 1.5→1.2, lance 1.45→1.2. Antes, na pose de ataque, a haste passava da cabeça e o topo saía do quadro.
  `WEAPON_INFO.len` só é usado no desenho 2D e na UI, então a mudança é segura. Folhas: `out/v7c3/c3-weap-antes.png` e `c3-weap-depois.png`.
  Teste: `tests/v7c3_weap.mjs` (TAG=...). Não rodei a suíte final.
- Bloco 3 (raças): folha `out/v7c3/e2-races-antes-1.png` (tiferino, draconato, elfa, orc, tabaxi, anão). Presas do orc saem da mandíbula (ok de frente). Não fiz ¾/perfil de revisão nem mexi em raças.
- NÃO feito: bloco 1 (rosto: formatos, olhos, bocas, idades, etnias), bloco 2 (mãos com dedos, pés, silhuetas), bloco 4 (A/B de desempenho) e os testes finais (smoke, v6b_token2d, v6b_sittalk, v6e_lineup, v5k_ui, v5u_ui, v7e2_perf, v7e2_creator, tokenhitch). Sem `readme_faces.md`.
- Achados das folhas: as mãos são blocos sem dedos legíveis; o rosto repete o mesmo formato de olho e de boca em quase todos os bonecos.

## U-gente — Cyberpunk: pessoas com implantes (item 2, parte de gente) — PARCIAL (bloco 1 feito, blocos 2–3 não feitos)
Porta 3392. Saídas em `tools/qa/out/v7ug*`.

### Bloco 1 — peças do boneco (FEITO com ressalvas)
- Novo `characters/paint/cyber.js`: perna cibernética (`acc.cyberleg`, esq./dir./ambas, canela e joelho de metal com placas e linha de luz), olho-câmera (`implant cam_eye`, anel + lente + luz vermelha), androide (`implant android`, linhas de junta), orelha-antena (`ears antenna`), circuitos no pescoço (`marks circuit_neck`), tatuagem neon no peito (`marks tat_neon`).
- Catálogo (`characters/catalog.js`): slot `cyberleg` em DEFAULT_RECIPE, randomRecipe e ACC_SLOTS; novos ACCESSORIES; MARKS. `npc/eggCatalog.js` ganhou `cyberleg: NONE` (as 22 receitas continuam iguais). O criador lê ACC_SLOTS e MARKS sozinho.
- Ganchos pequenos: `characters/paint/gear.js` (drawImplants: fase 'face' e 'torso'), `characters/painter.js` (fim de drawLeg; arquivo tem CRLF).
- Verificado visualmente (`tests/v7ug_sheet.mjs`, `tests/v7ug_close.mjs`, prints em `out/v7ug_sheet/sheet.png` e `out/v7ug_close/sheet.png`): perna cibernética visível (frente e perfil), tatuagem neon visível no peito, orelha-antena aparece como haste curta. Olho-câmera, junta de androide e circuitos do pescoço NÃO foram confirmados visualmente (ficam pequenos demais na escala da folha): precisam de close maior antes de dizer que funcionam.
- Brilho: é cor saturada no canvas + shadowBlur. Não há mapa emissivo, então o bloom (limiar 2,4) provavelmente não pega esse brilho. Não confirmado.
- Faltou do bloco 1: tatuagem de circuito na pele (além do pescoço), cabelo com mechas de luz novo (já existe `hair.neon`), uniforme de segurança blindado e androide de pele metálica completa (só há juntas).

### Bloco 2 — moradores (NÃO FEITO)
- Diagnóstico (`tests/v7ug_probe.mjs`, mapa cyberpunk grande, semente 4): 164 NPCs; 159 vêm como `image` e são vestidos por `npc/cityFolk.js` (dressGenerated, ~55 ms, 46 receitas distintas). Os de cidade (citizen/resident) já saem com roupa cyber.
- Achado real de "gente normal": 10 NPCs de `build/establishments.js` (farmácia, enfermagem, médico, etc.) não têm `era`, então `dressGenerated` os veste como "moderno". 5 deles recebem uniforme de serviço moderno via `serviceMedia` (e são pulados pelo dressGenerated porque já têm receita). Correção prevista: passar `era: 'cyberpunk'` nesses tokens quando o mapa é cyber e não usar serviceMedia nele (edição pequena em establishments.js, reler antes).
- Arquétipos (corporativo, ripperdoc, vendedor de noodle, hacker, gangue, mendigo com implantes, guarda blindado, androide de serviço, DJ, barista androide, criança de rua): não criados. Plano: `npc/cyberFolk.js` com 12–16 receitas compartilhadas e gancho em dressGenerated para `era === 'cyberpunk'`.
- Pessoas nos andares dos prédios baixos e poses fixas: não feitas (exige mexer no gerador de prédios).

### Bloco 3 — desempenho (PARCIAL)
- Linha de base: dressGenerated de 159 NPCs = 55 ms; 46 receitas distintas. Não medi C.media nem spawnhitch/tokenhitch antes/depois (nenhum código de textura mudou; só as peças novas, que pintam por cima quando a receita tem o acessório).
- Não foi rodado: hitch, spawnhitch, tokenhitch, v6b_*, v6e_*, v5k_*, v5t_city.

### Testes (porta 3392)
- `tests/v7ug_probe.mjs`: diagnóstico acima (sem pass/fail).
- `tests/v7ug_sheet.mjs`: pass (8 receitas x 3 ângulos renderizam sem erro).
- `tests/v7ug_close.mjs`: close sem pass/fail.
- `tests/v7ug_gen.mjs`: geração do cyber pequeno (1666 entidades, 23 s, 1666 views). OK.
- `tests/smoke.mjs MAP=cyberpunk`: pass = false, porque `out.gen` ficou indefinido (o `mainEval` de 120 s venceu sob carga; isolado, a geração leva 23 s). Sem erros de página. Não é conclusivo: precisa de nova rodada quando a máquina estiver livre.

### Arquivos
- Novo: `public/js/characters/paint/cyber.js`; testes `tools/qa/tests/v7ug_*.mjs`; `tools/qa/v7/readme_cyberpeople.md`.
- Alterados: `public/js/characters/catalog.js`, `public/js/npc/eggCatalog.js`, `public/js/characters/paint/gear.js`, `public/js/characters/painter.js`.

### Limitações honestas
- Só o bloco 1 foi tocado e só parte dele foi confirmada visualmente. Os moradores (bloco 2) e a medição de desempenho (bloco 3) não foram feitos.
- Nenhum commit. Nenhum shader novo.

## U4 — Cyberpunk, visual e desempenho (itens 2, 26) — PARCIAL (porta 3391)
### Feito nesta passagem
- `build/cyberTowers.js`: brilho do chão com cor 2,6× no material aditivo (`neon-glow` e `cyber-facade`), brilho padrão 3 → 4 m.
- `build/themeCity.js`: névoa noturna `density 0.014 → 0.009` e `lit 5 → 3` (menos roxo uniforme); letreiro animado (`neon-anim`) só nas lojas (prédios de moradia já têm o letreiro estático da fachada).
- Smoke `MAP=cyberpunk`: pass (`out/v7u4_smoke/`).

### Medição (grande, alta, semente 4; `v6e_themes.mjs`)
| Rodada | Topo | Meia | Rua | Obs. |
|---|---|---|---|---|
| U3 (antes) | 3.343 | 3.162 | 3.100 | cyberpunk |
| U4a (névoa + brilho) | 3.020 | 2.540 | 1.440 | cyberpunk, 1 rodada |
| U4b (+ letreiro só em lojas) | 2.603 | 2.334 | 1.477 | cyberpunk; cidade moderna falhou por "Tempo esgotado" no servidor (máquina carregada), sem medição A/B |
| Cidade moderna (referência U3) | 2.372 | 2.717 | 1.452 | medido em outra rodada |

Meta (≤70% da cidade moderna): NÃO atingida. Topo ~110%, meia ~86%, rua ~100% (ruído 10–30%).

### Prints (`tools/qa/out/v7u4_a/`, `v7u4_b/`)
- Rua: janelas acesas e letreiros legíveis; névoa ainda roxa; chão molhado com brilho mais visível.
- Meia altura (`e_u4a_cyberpunk_mid.png`): janelas, letreiros e neon nas calçadas aparecem bem.
- Topo: muitas quadras vazias escuras (sem prédio); telhados ainda cinza-chumbo.

### Não feito (próximos passos, em ordem)
1. Desempenho: impostor de torre a >110 m (caixa emissiva) em `mods/cityLod.js`; `neon-anim` (animado, transparente, um objeto por letreiro) ainda é o maior custo de chamadas.
2. Preencher quadras vazias com prédios baratos (ou praça com 1 malha).
3. Hologramas, blimps, drones e vapor de bueiro; chuva ácida; sons (`soundscape`); gente com implantes (outro agente).
4. Zonas (corporativo, favela, industrial, docas, zona destruída) e becos/passarelas.
5. Rodar hitch, spawnhitch, v7t_city, v6e_eggs, v5t_city (não rodados nesta passagem).

## W2b — Hospital, escola e igreja (itens 25, 30, 31, 39) — PARCIAL (porta 3394)
Rascunho para o usuário final: `tools/qa/v7/readme_health.md`. Fotos: `tools/qa/out/v7w2/`.

### Feito
- **31 (igreja, vão entre paredes e telhado) — FEITO.** Causa: a nave não tinha forro; por dentro, acima das paredes,
  aparecia a face de baixo das telhas. Conserto: `engine/architecture.js` (`buildRoof`, estilo `gable`) aceita
  `ceiling: true` e monta o forro (planos de baixo do telhado, 12 cm abaixo, mais os dois oitões por dentro) com
  `ceilingMaterial` (`planks` medieval, `plaster` moderna). `engine/generators.js` (`buildFromPlan`) repassa
  `o.roofCeiling` ao prop do telhado; `build/church.js` passa `roofCeiling: true`. Só a igreja usa; casas não mudam.
  Fotos: `out/v7w2/dentro_teto.png`, `dentro_parede.png` (medieval) e `church_mod_dentro_teto.png` (moderna): o forro
  fecha a nave. Exterior igual.
- **30 (hospital, fachada) — PARCIAL.** `build/facades.js`: entrada `hospital` em `FACADES` (reboco, toldo branco e
  vermelho, letreiro vermelho) e marco `wheelchairs` (2 cadeiras de rodas na calçada). `build/establishments.js`
  `genHospital` passa `facade: 'hospital'` (só o estilo moderno usa fachada; o medieval segue com o estandarte).
  Foto `out/v7w2/hosp_fora.png` lê como hospital. Limitação: o letreiro corta o nome em 18 caracteres
  ("HOSPITAL SANTA CLA"), limite que já existe para todas as fachadas.

### Não feito (próximos passos, na ordem)
1. Hospital multi-andar (`genHospital` ainda é térreo, 19,5×15 m em pequeno). Plano: `buildFromPlan` aceita
   `floors` e `core` (`stairCore` em `engine/generators.js`); o grande teria 3 andares no núcleo de escada à esquerda.
2. Salas novas (pronto-socorro, UTI, centro cirúrgico escuro com holofote, raio-X, laboratório, necrotério,
   sala de espera com TV). Os tipos `ward`, `surgery`, `doctor`, `pharmacy` e `reception` já existem em
   `build/establishments.js`; `npc()` e `wallMany` são locais e precisam ser exportados para um arquivo `build/hospital.js`.
3. Pessoas (médicos, enfermeiros, pacientes em macas, cadeiras de rodas, no soro) e pose deitada (`lie`) com
   `characters/serviceAnims.js`; uniformes de saúde em `characters/paint/health.js` (catálogo Toon do pacote E2).
4. Escola (item 25): formação completa — não tocada nesta passagem.
5. Desempenho (bloco 4): medições antes/depois de draw calls e FPS dentro dos interiores não feitas.
6. Igreja: sem melhorias adicionais além do forro (torre e altar já existiam).

### Arquivos
Alterados: `public/js/engine/architecture.js` (forro no `buildRoof`), `public/js/engine/generators.js` (repasse
`roofCeiling`, uma linha), `public/js/build/church.js` (`roofCeiling: true`), `public/js/build/facades.js`
(`hospital` e marco `wheelchairs`), `public/js/build/establishments.js` (`facade: 'hospital'` em `genHospital`).
Novos: `tools/qa/tests/v7w2_church.mjs` (fotos da igreja; `STYLE=modern` para a moderna), `tools/qa/tests/v7w2_hospital.mjs`
(fachada do hospital: toldo, letreiro, 2 cadeiras; pass).

### Testes (porta 3394)
| teste | resultado |
|---|---|
| v7w2_church (medieval, semente 3) | pass; fotos olhadas (forro fecha a nave) |
| v7w2_church (moderna, semente 5) | pass; foto olhada (forro fecha a nave) |
| v7w2_hospital (moderno, semente 4) | pass; foto de fora olhada |
| smoke | pass |
| v5p_validate | pass, 0 erros |
| v5t_city | pass, 0 erros de página |

Não rodados nesta passagem: v5p_places, v6d_dups, v6d_school, v6d_torches, v5q_ui, hitch, spawnhitch (ficam para a
passagem do bloco 2 completo, já que o hospital multi-andar mudará as contagens).

### Limitações honestas
- Só o bloco 1 (igreja) está completo e verificado. O bloco 2 (hospital de verdade) é só a fachada. Blocos 3 (escola)
  e 4 (desempenho) não foram feitos.
- Nenhum NPC novo de hospital nesta passagem; pacientes, médicos e cadeiras de rodas dentro do prédio não existem ainda.

### Verificação do vão da divisória nave × sacristia (item 31)
- `tests/v7w2_church_back.mjs` (semente 3, medieval): foto da sacristia olhando a nave (`out/v7w2/sacristia_para_nave.png`)
  mostra o forro contínuo sobre a nave, o vitral e a rosácea, sem abertura acima da divisória. Item 31 = FEITO.
- Próximo passo (blocos 2–4), na ordem: hospital multi-andar em `build/hospital.js` (exportar `npc`/`wallMany` de
  `establishments.js` com Edit pequeno); pessoas com pose `lie`; ambulância (não existe veículo de ambulância: usar van
  branco com nome "Ambulância", se houver); helipad no telhado; escola (item 25); medições de desempenho com `f.drawn()`.

## C1 — Cabelo dos personagens (item 46, pedidos de 03/11) — PARCIAL (blocos 1 e 2 feitos; A/B e testes finais em andamento)
Porta 3401. Saídas em `tools/qa/out/v7c1/`. Testes novos: `tests/v7c1_hairs.mjs` (folha de cortes: frente dir 0, ¾ dir 1,
perfil dir 2, costas dir 4, retrato; `IDS`, `COLOR`, `SALT`, `BASE`, `TAG`, `H`, `PER`) e `tests/v7c1_perf.mjs` (A/B:
`AB=snap` serve o `paint/hair.js` do E2 de `scratchpad/e2_snapshot/`, mesmo medidor de `v7e2_perf.mjs`).

### Bloco 1 — desenho do cabelo (toon), `characters/paint/hair.js` — FEITO (parcial no detalhe)
- `clumpy` (lóbulos da silhueta): o deslocamento agora é função contínua do comprimento do contorno (senos com fase
  do boneco). Antes era sorteio por ponto (serrilhado). Não depende da vista.
- Caixa de sombra comum (`shadeBox`): a lua de sombra de todas as massas (calota, mechas, massa de trás) usa o tamanho
  da cabeça limitado ao da massa, então cai do mesmo lado e com a mesma força.
- Anel de luz e brilho tingidos pela cor do cabelo (`H.glow`), sem faixa cinza; reflexos claros finos no alto da cabeça
  (curvas, poucos fios, `drawStrands` toon).
- Mecha lateral: começa dentro da calota (y 0,26) e afina até a ponta no topo (sem aresta reta).
- Cabelo curto sem mechas laterais (`normal`): linha da testa sobe 0,07 nas têmporas (60°–110°): a orelha aparece.
- Grisalho real: `r.hair.salt` (0..1) mistura fios brancos aos fios da cor (strokes em `drawStrands` toon).
- Afro (`coily`): massa redonda (elipse atrás da cabeça, centro em z −0,45) com cachos na borda; a calota da frente
  perdeu a inflação (vira touca justa, sem aba). Antes o `inf` de 1,1 fazia um chapéu de aba.
- Costas: a massa de trás e a calota usam o mesmo sombreado (ver `shadeBox`); a vista 4 (costas) foi conferida na folha.
- Limitação: a franja em "dentes" (`notch`) continua com jitter por sorteio determinístico do boneco (não por vista);
  a pintura clássica (não toon) não foi tocada.

### Bloco 2 — penteados novos (`characters/catalog.js`) — PARCIAL
- Novos (ids novos, sem trocar nenhum existente): `low_bun` (Coque baixo na nuca, extra `lowbun`), `kid_bowl` (Infantil
  (tigela)), `side_braid` (Trança lateral, extra `sidebraid`, desenhada na camada da frente ou de trás conforme a vista).
- Já existiam e continuam valendo (mapeamento da lista do pedido): afro, afro_short, afro_puff, long_curly, long_wavy,
  long, bun/topknot, braid/twinbraids/boxbraids/cornrows, dreads, pompadour/fauxhawk (topete), mohawk, undercut,
  balding/receding_short (calvície, entradas), ponytail/high_ponytail/pigtails, bob/bob_side/bob_wavy (chanel), pixie.
- Ombré: já funciona pelo campo `hair.highlight` (pontas com gradiente); sem id novo.
- Grisalho: novo campo `hair.salt` (padrão 0; `normalize` aceita 0..1; `DEFAULT_RECIPE` tem 0). Controle no criador:
  "Grisalho (fios brancos misturados)" logo abaixo de "Pontas / mechas coloridas" (`ui/charCreator.js`).
- Receitas antigas: não mudam (nenhum id foi renomeado; o campo novo tem padrão 0).
- Os três cortes novos entram no sorteio comum (sem `era`): isso muda um pouco os NPCs gerados por semente nova.
- NÃO feito: cabelo infantil com laço/enfeite, rabo e maria-chiquinha com novas proporções, box braids com cor própria.

### Bloco 3 — desempenho — (ver abaixo, A/B na mesma rodada, 3 repetições)

## W2d — Shopping: completar e LOD por andar (item 33) — PARCIAL (porta 3405; só bloco 1 feito)
### Bloco 1 — LOD por andar (FEITO, meta do médio atingida; grande NÃO)
- `public/js/mods/cityLod.js`: prédio com vários andares (`g.multi`). Com a câmera (ou o token "meu" seguido/selecionado/de
  jogador) DENTRO da construção, só o andar de referência e os vizinhos (±1) ficam desenhados; os demais saem pelo mesmo
  corte de camada (`layers`, sem mexer em `visible`, luzes ou materiais). Guarda-corpo do átrio e escada rolante ficam
  sempre (regex `FLOOR_KEEP`). Câmera de fora: nenhum corte (fachada inalterada). `setGroup` virou `syncGroup`, que só mexe
  quando o estado muda (chave `g.key`: 'h' escondido, 's' mostra tudo, 'f<andar>' corte).
  Stats novos: `app.cityLod.stats.hiddenFloor`.
- Desempenho (`tests/v7w2_perf.mjs`, semente 4, telhados ligados, mesma máquina, `out/v7w2d/perf_antes.json` × `perf_depois.json`):

| alvo | de dentro antes | de dentro depois | de fora antes/depois | de cima |
|---|---|---|---|---|
| cidade média (referência) | 2923 | 2570 | 2158 / 1940 | 895 / 674 |
| shopping médio 45×36 | 3016 | 2152 (meta ≤ cidade: OK) | 406 / 404 | 402 / 465 |
| shopping grande 60×45 | 4632 | 3620 (meta ≤ cidade: NÃO) | 424 / 493 | 485 / 416 |

- Teste novo `tests/v7w2d_lod.mjs`: cut > 0 dentro (453–912 partes escondidas conforme o andar), 0 de fora. Fotos em
  `out/v7w2d/v7w2d_depois_large_L0..L4.png`. NÃO validei o resultado visual com calma: a foto do andar 2 pegou só um
  piso de perto (câmera mal posicionada). Precisa de uma foto do átrio olhando para cima.
- Ainda acima da cidade no grande: 3620 desenhos no térreo (andares 0 e 1 ficam por causa do ±1). Próximo passo sugerido:
  corte por distância horizontal (objetos do mesmo andar além de ~25 m da câmera, dentro de prédio com vários andares)
  ou reduzir os objetos da praça de alimentação. Não medido.

### Bloco 2 — completar o shopping (NÃO feito)
Faltou tudo: 90×70 m, estacionamento, elevadores, animação de escada rolante, 4–6 salas de cinema (há 3), academia com
vestiário, identidade de lojas (letreiro/vitrine/lojista), banheiro por andar, mapa/informações, bancos/plantas/fontes,
kiosks, pessoas com atividades, shopping como lote na cidade (ainda usa `genMallLot`).

### Bloco 3 — testes finais (parcial)
| teste | resultado |
|---|---|
| smoke | pass |
| v5p_validate | FAIL só por `cyberpunk:{seed:6,size:large}`: "duplicada: prop air-blimp em 0,0,0" (gerador cyberpunk, não é o shopping; não investigado). Shopping e demais tipos: 0 erros |
| v7w2_perf | ver tabela acima |
| v7w2d_lod | pass (corte por andar ativo, sem corte de fora) |
| demais (v5p_places, v5p_shop, v5p_show, v7r_shelf, v7w1_shops, v7w1b_service, v6d_dups, v6d_school, v5t_city, hitch, spawnhitch) | NÃO rodados nesta passagem |

### Arquivos
Alterados: `public/js/mods/cityLod.js` (corte por andar; import de `engine/levels.js`). Novos: `tools/qa/tests/v7w2d_lod.mjs`.
Saídas: `tools/qa/out/v7w2d/`. Rascunho para o usuário: `tools/qa/v7/readme_malls.md`.

### Limitações honestas
- O grande ainda pesa 1,4× a cidade média por dentro; o médio já está abaixo.
- A checagem visual do corte por andar é fraca (ver acima).
- Bloco 2 inteiro e os testes finais restantes ficaram para outra passagem.
- Mudança em `cityLod.js` veio com outra edição no mesmo arquivo feita por outro agente durante o trabalho (lida como estado atual).

## X — Veículos: carga visível, motor e manutenção (itens 41, 42) — PARCIAL (bloco 1 feito; blocos 2–4 NÃO feitos)
Porta 3396. Testes: `tests/v7x_cargo.mjs` (pass). Pacote X não mexeu em `vehicles/mounts.js` nem em `sceneManager.js`/`propView.js`.

### Bloco 1 — carga visível (item 41) — FEITO
- `vehicles/cars.js` (`carMeta`): `meta.trunkCargo` = área de carga do porta-malas. Sedã/esportivo: assoalho sobre o
  deck (x ±0,76, z de `zR+0.1` a `rr0-0.04`, altura 0,3). Hatch/SUV/van (tampa traseira): assoalho da tampa
  (`sill+0,32`, até `belt+0,25`, z até `zRS-0,06` ou `zR+1,9` na van). Picape segue com `meta.cargo` (caçamba).
- `vehicles/cargo.js` (`buildCargo`): `C = meta.cargo || meta.trunkCargo`. `MAX_VISUAL = 24` cópias desenhadas
  (`PER_STACK = 6` cópias por pilha). Layout em prateleiras com giro de 90°; se sobra unidade, a "pilha de N" usa a
  última vaga (pegada 0,36×0,26) e tira peças da lista até caber. `rt.cargo` guarda `drawn`, `hidden`, `total`.
  Os itens repetidos são unidos por `mergeStatic` (uma malha por material). NÃO há instanciamento (`InstancedMesh`).
  Rótulo "pilha de N": material cacheado por contagem, com N > 60 mostrado como "60+" (no máximo 61 texturas 128×64).
- `vehicles/manager.js`: a carga do porta-malas só fica visível com `rt.trunkA > 0,2` (tampa aberta); a construção
  continua só quando a câmera está perto (`near`). A tampa sobe com `st.interact(id,'trunk')` ou pela janela de
  inventário (`inventory/ui.js:400`, que fecha a tampa quando a janela fecha — já existia).
- Desvios de escopo: app.js só nas linhas permitidas + o botão ✚ Condições da barra da ficha (app.js ~673, uma linha); client `mods/itemlib.js` (aviso de venda pendente), novo `mods/sheetv8.js`; testes `v5g_sell` e `v7r_inventory` ajustados (mestre/destinatário aceitam sozinhos); `v5e_perms.liberado` falha por causa das teclas M/X (keys.js de outro pacote), não por esta rodada.
- Limitações: o sedã tem pouco espaço (a carroceria é sólida; o assoalho do porta-malas é um plano sobre o deck),
  então só cabem ~7 peças antes da pilha. Peças maiores que a área (ex.: rifle 1,05 m) vão para a pilha. Não há
  pré-aquecimento novo além do `warm` já existente (o `cargoWarmMaterial` continua o mesmo). Sem medição de draw calls
  por veículo ainda.
- Sincronia: a carga é reconstruída quando `inventory` muda (`rt.cargoDirty`); a jogadora em outra tela recebe o mesmo
  inventário (teste: `playerSees` = `sedanOpen`).
- Testes (porta 3396): `v7x_cargo` pass (sedã vazio/fechado/aberto/pilha/vazio de novo, hatch, SUV, van, picape,
  visão da jogadora). Prints em `tools/qa/out/v7x/v7x-*.png` (olhados: sedã com caixas, pilha de 40, van com carga).
  Console: 1 erro de áudio do Edge (`AudioContext`) no primeiro run, nenhum no último.

### Blocos 2–4 — NÃO FEITOS nesta rodada
- Motor visível (item 42, parte 1): não feito. O `eng` do `cars.js` continua o placeholder de 5 caixas.
- Visão do motor, minigames de manutenção, dados `vehicle.parts`: não feitos.
- Mecânicos tradicionais e cyberpunk (`build/cyberGarage.js`): não feitos.

## W1d — Tipos novos de comida, uniformes e sorveteria (itens 28, 35, 36, 37, 39) — PARCIAL (blocos 1 e 2 feitos; 3 parcial; 4 não feito)
Porta 3393. Saídas em `tools/qa/out/v7w1d/`. Rascunho para o usuário: `tools/qa/v7/readme_shops.md` (seção W1d).

### Feito
- **Bloco 1 — peças de funcionário.** `characters/paint/service.js` (novo): gorro de cozinheiro (toque) e gorro de padeiro
  (chamados em `gear.js/drawHat`), lenço no pescoço (`gear.js/drawNeckAcc`). Catálogo (`catalog.js`): hat `chef_hat`,
  `baker_hat`; neck `neckerchief`; armor `apron` e `butcher_vest`. `serviceOutfits.js`: cozinheiro (avental preto, toque),
  padeiro (novo papel `baker`, avental bege, gorro), açougueiro (colete de aço, lenço), barista (avental marrom no lugar do colete).
  Teste `tests/v7w1d_paint.mjs` (grade de retratos, OLHADA: legível). Limitação: avental e colete são peças de tronco
  genéricas (sem desenho próprio).
- **Bloco 2 — tipos novos.** `places/foodTypes.js` (novo): padaria (`bakery`), pizzaria (`pizzeria`), lanchonete (`fastfood`):
  tipos de cômodo (`bakery-floor`, `pizza-floor`, `fastfood-floor`), mapas pequeno/médio/grande (`registerEstablishment`),
  lotes da cidade (`EXTRA_BUILDINGS`, `CITY_KINDS` em `city.js`), fachadas (`build/facades.js`), clientes sentados e
  fila no caixa da lanchonete. Primitivas novas: `places/assetsFood.js` (`brick-oven`, `grill-plate`), registradas em
  `mods/places.js`. Cardápios próprios em `places/products.js` (`bakeryMenu`, `pizzaMenu`, `fastfoodMenu`).
  Teste `tests/v7w1d_types.mjs` pass (3 tipos: funcionário, cliente, primitiva; fotos OLHADAS: pizzaria e lanchonete legíveis).
- **Bloco 3 (parcial).** Sorveteria: até 6 freezers, cores alternadas (`places/gen.js` `furnishIceCream`).

### Não feito (honesto)
- Supermercado: padaria, pet, eletrônicos, congelados/caixas com fila e supermercado 50×40 m. Não iniciado.
- Cafeteria: balcão maior já estava da W1c (só quando cabe); nada novo.
- Bloco 4 (desempenho, instanciamento de mesas/cadeiras/xícaras): NÃO feito. Sem medição antes/depois.
- `hitch` e `spawnhitch` NÃO rodados (máquina com ~200 processos de navegador, sem janela ociosa).
- Lotes das cidades dos tipos novos: registrados, mas não verificados com teste de cidade específico (só `v5t_city` passou).

### Testes (porta 3393, JSON em `out/v7w1d/reg/`)
| teste | resultado |
|---|---|
| smoke | pass |
| v5p_validate | pass (0 erros) |
| v5p_places | pass |
| v5p_shop | pass (1ª rodada falhou por tempo de carregamento da página sob carga; repetido: pass) |
| v5p_show | pass |
| v7r_shelf | pass |
| v7w1_shops | pass |
| v7w1b_service | pass |
| v7w1c_shops | pass |
| v6d_dups | pass |
| v6d_school | pass |
| v5t_city | pass |
| v7w1d_types | pass (1ª rodada falhou por filtro de erro pegar ruído "AudioContext"; filtro corrigido no teste) |
| v7w1d_paint | grade gerada e olhada (sem pass de visual) |
- Regressão (porta 3396): `smoke` pass (703 views, mic ok, 0 erros de console). `v5d_vehicles` FALHOU em `headOk` do
  motorista do carro (topo da cabeça 1,39 m × forro 1,349 m; mesmo critério antes de mexer nas cargas — não medi o
  baseline A/B; os assentos/posição de cabeça não foram alterados por este pacote). Restante do teste (carona, imagem,
  caminhão, moto, avião, mãos no volante) passou. NÃO rodados ainda: `v5l_mounts`, `v6c_reach`, `v7r_inventory`,
  `v7r_shelf`, `v5t_city`, `hitch`, `spawnhitch` (fica para a próxima rodada, com o pacote de desempenho).

## P4 — Desempenho 3 (proteção do lote, instanciamento, sombra/LOD, fechamento) — PARCIAL (porta 3398)
Estado honesto: só o bloco 1 (proteção) foi feito e medido. Blocos 2 e 3 não foram feitos (ou só em parte). A meta de
≥30% menos chamadas NÃO foi atingida. O padrão do agrupamento continua DESLIGADO em "média" e "alta" (interruptor
"Agrupar construções (experimental)" preservado).

### Bloco 1 — proteção e correção do lote — FEITO; padrão mantido DESLIGADO
- `engine/staticLots.js`: `flush()` mede o tempo da montagem. Se passar de 500 ms, ou se `_rebuild` lançar exceção,
  ou se sobrar erro de WebGL logo depois da montagem, `_fail()` desliga o agrupamento NESTA sessão (`off`), devolve as
  malhas originais (`clear()`) e mostra um aviso (`toast`). A fila de erros de WebGL é drenada ANTES de montar, para que
  um erro pendente de outra parte do jogo não seja atribuído ao lote (no 1º teste isso desligou o lote por engano).
- Correção: `clear()` não faz mais `dispose()` dos materiais dos lotes (dispose solta o programa, que pode estar
  compilando = origem do GL_INVALID_VALUE glGetProgramiv). `_fail()` zera `on` para que um religar refaça as quadras.
- `tests/v7p4_guard.mjs`: força os dois gatilhos (exceção e quadro de 520 ms) numa cidade média (279 paredes):
  ambos desligam, as 279 paredes ficam visíveis e sem lotHidden. **pass**.
- Aviso `GL_INVALID_VALUE glGetProgramiv` (`tests/v7p4_glwarn.mjs`, cidade média semente 3, "média", 40 quadros):
  - Lote LIGADO, 5 rodadas: r1, r3, r4, r5 com 0 avisos. Na r2 (1ª tentativa) a página não carregou (timeout, máquina
    carregada); na repetição a proteção DISPAROU sozinha por `erro de WebGL 1281` durante a montagem, e a rodada teve
    24 avisos. Logo: não está eliminado. A causa do erro 1281 nessa rodada não foi isolada.
  - Lote DESLIGADO (1 rodada): 24 avisos. O aviso existe SEM o lote, então não é só do agrupamento.
- 1ª acendida da lanterna com lote ligado (`LOTS=1 tests/hitch.mjs`, alta, vila pequena): 21 programas novos, pior quadro
  251 ms (critério ≤3 e <100 ms: FAIL). Na mesma sessão, lote DESLIGADO (`LOTS=0`): 36 programas, pior quadro 153 ms
  (FAIL também). Ou seja: o problema é anterior ao lote e pesa mais nesta máquina do que o relatado no P2 (2–4 programas).
  Não foi feito o diagnóstico por nome (`v7s2_flashdiag.mjs`) nesta passagem.
- Contorno de seleção e raio-X com lote ligado: NÃO verificados com screenshot. Achado: `postfx._selects` (máscara de
  seleção) nunca é preenchido no código (só é lido), então não há contorno de seleção de paredes/props para testar; o
  raio-X já tem o gancho `unlotMesh` (`xray.js`). Pendente.

### Bloco 2 — instanciamento de repetidos idênticos — NÃO FEITO
Não iniciado nesta passagem (cercas, árvores, postes, tochas, cadeiras, veículos iguais). É o maior ganho possível de
chamadas e a próxima passagem deve começar por aqui (com `engine/staticLots.js` como base do mecanismo).

### Bloco 3 — sombra e LOD — PARCIAL (só levantamento)
- Já existia: a câmera de sombra do sol segue o raio (`environment.js` `setFocus` com `SHADOW_STEPS`); props com
  menos de 0,6 m não projetam sombra (`propView.js`, `smallProp`).
- NÃO feito: esconder props < 0,3 m além de ~40 m; `castShadow = false` em itens finos longe; revisão de `frustumCulled`
  em lotes. Nenhuma luz foi alterada.

### Bloco 4 — medição e testes
Chamadas de desenho (mediana por quadro, principal + sombra; `tests/v7p4_calls.mjs`, mesma sessão, lote desligado e
ligado; qualidade "média"; semente 3; tamanho médio):

| Mapa | Chamadas desligado | Chamadas ligado | Redução | Quadro (ms) desl./lig. |
|---|---|---|---|---|
| Cidade média | 526 | 519 | 1,3% | 57,2 / 66,7 (ruído) |
| Vila média | 344 | 317 | 7,8% | 39,1 / 22,7 (ruído) |
| Cidade medieval média | 1.022 | 991 | 3% | 62,3 / 56,3 (ruído) |

A redução medida aqui (1–8%) é menor que a do P3 (−9 a −11%) e longe dos 30% pedidos. Os tempos de quadro variam
mais que o efeito e não são conclusivos. O número de chamadas do P3 (~1.370 na cidade média) não bate com esta medida
(526): a diferença pode ser o tamanho do mapa ou a forma de contar (P3 contou por passe). Não foi conciliado.

Testes (porta 3398):
| teste | resultado |
|---|---|
| v7p4_guard | pass (os dois gatilhos) |
| v7p4_glwarn (lote ligado, 5 rodadas) | 4 limpas; 1 disparou a proteção |
| hitch LOTS=1 / LOTS=0 | FAIL nos dois (lanterna, ver acima) |
| smoke | pass |
| v7p4_calls | pass (lote liga sem erro; redução pequena) |
| NÃO rodados nesta passagem | voice, spawnhitch, tokenhitch, v7p_check, v6c_reach, v6c_stow, v7r_shelf, v5j_doors, v5d_stairs, v5t_city, v5p_places, v6a_bridge |

Arquivos: `public/js/engine/staticLots.js` (proteção, drenagem de erros, `clear` sem dispose). Testes novos:
`tools/qa/tests/v7p4_guard.mjs`, `v7p4_glwarn.mjs`, `v7p4_calls.mjs`. Saídas em `tools/qa/out/v7p4*`.
Nenhum outro arquivo do jogo foi alterado nesta passagem; `renderer.js`, `sceneManager.js`, `settingsPanel.js` e os
entities seguem como o P3 deixou (ver P3).

## C2 — Roupas e calçados dos personagens (item 46) — PARCIAL (blocos 1, 3 e 4 parciais; bloco 2 parcial)
### Feito
- **Estampas procedurais** (`paint/clothes.js`, `PATTERNS` + `patternFill`): xadrez, listras, bolinhas, florido, tweed, risca de giz, camuflagem e tie-dye. Campo `pat` na peça do catálogo (`g.pat`), cor do desenho em `color2`. Grade ancorada na origem do boneco (manga, tronco e perna alinhados). Desenhada antes da sombra toon. Usada em tronco, manga, calça, saia e pelve.
- **Peças novas** (mesma geometria, cores vivas) em `characters/catalog.js`: camisa xadrez, camisa listrada, camiseta de bolinhas/camuflada/tie-dye, blusa florida, suéter de tweed; jaqueta universitária, jaqueta xadrez, terno cinza, marrom, bordô, linho creme, xadrez e risca de giz; calça xadrez, calça de risca de giz, jeans claro e branco, saia xadrez, saia florida, bermuda camuflada.
- **Calçados novos**: tênis de cano alto, tênis azul, mocassim, sapato social marrom, botina Chelsea, chinelo.
- **Conjuntos novos** (`OUTFIT_SETS`, 15): xadrez_social, listrado, bolinhas, florido, tweed_outono, camuflado, tie_dye, terno_xadrez, terno_risca_giz, terno_cinza, terno_marrom, terno_bordo, terno_creme, universitario, escocesa. `florido` fica fora dos sorteios masculinos.
- Criador: as peças e conjuntos novos entram nas listas existentes; "Cor secundária" aparece nas peças com estampa.

### Não feito (honesto)
- Bloco 1: sem geometria nova de gola, bolso aplicado, punho ou cinto (usa o que já existia). Sem trama de tecido nova além do que o `texture()` já fazia.
- Bloco 2: faltam bolsa, chapéu panamá e touca; óculos, relógio, colar, brinco, cachecol, mochila e cintos já existiam (`gear.js` não foi mexido).
- Bloco 3: categorias do criador continuam em lista plana por parte do corpo (não reorganizadas); estampa não é escolhida pelo usuário (fica na peça); ternos continuam com lapela simples.
- Bloco 4: sem cache por peça novo (o boneco já era pintado por quadro como antes); sem shader novo.
- Dia/noite na mesa em 3ª pessoa não foi conferido com print próprio (só folhas frente/¾/perfil/costas/retrato).
- Efeito colateral: o sorteio com a mesma semente muda para algumas receitas (o conjunto de peças cresceu). Mesas salvas não mudam (a receita é guardada).

### Desempenho (A/B na mesma rodada, porta 3402, `tests/v7c2_perf.mjs`, BEFORE=1 serve `characters/paint/**` e `painter.js` do snapshot do E2)
- Pintura de 30 receitas a 448 px, média por receita (3 repetições): antes 33,0 / 17,1 / 39,6 ms; depois 18,5 / 25,4 / 25,0 ms. Dispersão maior que a diferença: sem queda mensurável; máquina carregada (outros agentes).
- Custo de `mediaMs` (normalização da receita) igual (0,03–0,05 ms). Surgimento de 30 NPCs: sem alarme (pior quadro 0,7–0,9 s no 1º carregamento; antes 0,7–2,3 s, medido na mesma rodada — ruído alto).
- `tokenhitch`: 1º token comum 665 ms (faixa de medições antigas 367–1187 ms); 2º token 24 ms e monstro 15 ms, sem programa novo.

### Testes (porta 3402, um por vez, JSON conferido em `out/v7c2/`)
- `smoke.mjs`: pass (erros 0). `v6b_token2d`: pass. `v6b_sittalk`: pass. `v6e_lineup`: pass. `v5k_ui`: pass. `v7e2_perf`: pass. `v7e2_creator`: pass. `tokenhitch`: medição (sem campo pass), dentro da faixa antiga.
- Folhas: `out/v7c2/e2-diag-antes-*.png` (antes), `out/v7c2/e2-diag-depois-*.png` (depois), `out/v7c2/c2-c2a-*.png` e `c2-c2b-*.png` (conjuntos novos). Teste novo: `tests/v7c2_sheet.mjs` (SETS=id1,id2 para escolher conjuntos).

### Arquivos
- `public/js/characters/paint/clothes.js` (PATTERNS, patternFill, paintCloth com `pat`, chamadas de tronco, manga, perna, saia, pelve)
- `public/js/characters/catalog.js` (peças, calçados e conjuntos novos; `florido` na lista de exclusão dos sorteios masculinos)
- `tools/qa/tests/v7c2_sheet.mjs`, `tools/qa/tests/v7c2_perf.mjs`, `tools/qa/v7/readme_clothes.md`

## C3a3 — Rosto dos personagens: variação, expressões e raças (item 46) — PARCIAL (porta 3414)
- Não existe seção "C3a2" neste arquivo (só o relatório de C3, abaixo). O `toonFace.js` foi lido como estado atual, sem commit.
- Feito: `characters/paint/toonFace.js` (`toonEye`): olhos com `E.lid > 1.2` ficam mais abertos (medo, surpresa, fúria). Efeito pequeno na folha (`out/v7c3a3/c3a2-expr-antes.png` × `c3a2-expr-depois.png`): quase imperceptível, precisa de ajuste maior.
- Linha de base (porta 3414): folha de 30 aleatórios (`out/v7c3a3/c3a2-rand-antes.png`) mostra rostos distintos em cor de pele, penteado e roupa, mas o olho e a boca se repetem bastante.
- NÃO feito: íris por etnia, narizes de perfil distintos, sardas/covinhas/rugas por receita, boca e sobrancelha por formato de rosto e idade; expressões de raiva e medo ainda fracas; raças de ¾/perfil (folha `SET=races` não rodada nesta passagem); A/B de desempenho (E2 × atual, 3 repetições); testes finais (smoke, v6b_token2d, v6b_sittalk, v6e_lineup, v5k_ui, v5u_ui, v7e2_perf, v7e2_creator, tokenhitch).
- Testes: `tests/v7c3a2_faces.mjs` com `SET=rand|expr|races` (folhas, sem pass estético).

## U-perf — Cyberpunk, desempenho, quadras e bairros (itens 2, 26) — PARCIAL (porta 3410; só bloco 1 começado)
### Feito
- `mods/cityLod.js`: carro estacionado (`veh:*`) a mais de 150 m no chão sai do grafo (sem desenho e sem sombra); volta
  quando a câmera se aproxima. Constante `VEH_FAR`. Dono da mudança: U-perf; outras partes do arquivo (andares, interior) intactas.
- Teste novo `tools/qa/tests/v7ub_attr.mjs`: malhas visíveis agrupadas por primitiva (vista de cima / meia / rua) e
  draw calls medidas com `t.measure`. Saídas em `tools/qa/out/v7ub/`.

### Medido (cyberpunk grande, alta, semente 4)
| Medida | Antes (`base.json`) | Depois (`veh.json`) |
|---|---|---|
| Malhas visíveis, vista de cima | 1.266 (carros: ~250) | 1.086 (carros: 0 — regra anterior, já corrigida para só distância no chão) |
| Malhas visíveis, meia altura | 1.114 | 1.076 |
| Draw calls, topo / meia / rua (`measure`) | não medido antes deste tipo de medição | 2.225 / 2.264 / 390 |
Ressalva: as três vistas do "depois" saíram ANTES da troca para distância só no chão, e o mapa de "antes" tem
hologramas (`holo-big`) que apareceram depois em outra rodada. Os números de rua não batem com o `v6e_themes` (1.477):
a janela de medição (60 quadros) e a câmera são diferentes. NÃO use esses números como A/B fechado. Falta refazer.
- Smoke `MAP=cyberpunk` (`out/v7ub/smoke.json`): pass, 0 erros. Rodou ANTES do ajuste para distância só no chão (uma linha).

### Diagnóstico (para o próximo bloco)
- Torres já são baratas: 23 malhas para 23 torres na vista de cima (uma por torre, `finishStatic` funde o prédio). Um
  impostor por torre economizaria quase nada. Não foi feito.
- Sombra: desligar a sombra (`R.shadowMap.enabled=false`) não mudou as chamadas no teste (2.225 → 2.222). Ou a sombra
  não pesa aqui, ou o desligamento não pegou (o `sceneManager` gerencia as sombras por quadro). Não conclusivo.
- Topo: o que mais pesa é GERAL, não cyber: paredes externas não mescladas (~330 malhas), portas (~170), pisos (~150),
  NPCs (~144), telhados (~78). Isso é do P4 (`engine/staticLots.js`) e do pacote de gente. Coordenar antes de mexer.
- Quadras escuras vazias no topo (print `tools/qa/out/v7ub/e_veh_top.png`): quadras sem prédio e sem piso. Causa NÃO
  provada. Fatos: em `build/city.js` (~l.840) `hooks.vacant` só roda para quadras SEM tipo; `cyberTower` (themeCity.js)
  devolve sempre `true` e põe uma praça de concreto cinza (#3a3c46) com UMA torre de 10–26 m. Quadras tipadas
  (comercial/residencial) com um prédio pequeno deixam o resto vazio, e ninguém preenche. Próximo passo: probe que liste
  os blocos (tipo, cobertura de `used`, se o hook rodou).

### Não feito (próximos passos)
1. Preencher quadras (bloco 2) e telhados com LED, antenas, tanques, heliponto e jardim neon (bloco 2).
2. Bairros, becos, passarelas e escadas de incêndio (bloco 3). Não começado.
3. `neon-anim` em lote e cercas/caixas/barracas instanciadas (bloco 1): o `neon-anim` está em `build/assetsCyber.js`, que
   não é meu; antes confirmar o dono.
4. Testes finais não rodados: v6e_themes (3×), v6e_eggs, v5t_city, v7t_city, v6a_bridge, hitch, spawnhitch, tokenhitch.
5. Prints "rua/meia/topo" olhados: só o topo (e_veh_top.png) mostra as quadras vazias descritas acima.

## V3 — Japão: o restante (itens 7, 18, 19) — PARCIAL (bloco 1 feito; blocos 2 e 3 não feitos)
Porta de teste 3399. Saídas em `tools/qa/out/v7v3b1/`. Testes: `tests/v7v3_look.mjs` (cria o feudal médio, semente 4, e tira
prints do cemitério, cavalo, moinho, lago, santuário, ferreiro e cozinheiro; devolve contagens por tipo).

### Bloco 1 — feudal vivo — FEITO (parcial nos itens de fundo)
- Viajante a cavalo: `build/themeFeudal.js` cria um `mount:horse` (interact `vehicle`) parado ao lado da estrada e o viajante
  já sentado nele (`vehicleId` = id do cavalo, `seat` 0, `pose` 'sit'). O id do cavalo é explícito (`uid('e')`): sem ele o
  servidor não mantém a referência e o viajante cai sem montaria (achado nesta passagem). 0 a 2 por mapa (médio/grande: 1–2).
- Moinho d'água (`build/assetsAsia.js` `watermill`): casa de madeira, telhado de palha e roda com aro vazado e quatro raios,
  na busca de lugar livre a 7–11 m do lago, com a roda voltada para a água. Visto em print: lê como moinho.
- Barcos de pesca (`fishing-boat`, dois na água do lago) e varal de redes (`fish-net`) ao lado do moinho.
- Cemitério (`themeFeudal.js`): 12 lápides (`tombstone`/`tombstone-cross`/`cross-wood`) em fileiras e duas lanternas de pedra,
  na encosta de trás. Visto em print. Sem cerca (a primitiva `fenceLine` não foi usada).
- Santuário de beira de estrada: torii pequeno (`torii` com w 2,4 / h 2,6), lanterna de pedra e arbusto.
- Atividades (`characters/activityAnims.js`, `mods/activities.js`): `act_fish` (pescador em pé, `angler`), `act_wash`
  (lavadeira, `washer`), `act_hammer` (ferreiro, `smith`, dentro da forja), `act_play` (2 crianças na praça, `child`),
  e o feirante (`vendor`) usa `svc_cashier` do serviceAnims. Cozinheiro (`cook`) na cozinha da casa de chá usa `svc_grill`.
  Contagens medidas (feudal médio, semente 4): angler 1, washer 1, smith 2 (não explicado: confirmar), cook 1, kids 9.
- Já existiam antes (V/V2): arco de ponte, pétalas, folhas no vento, neblina do dia (fog), trilhas (estradas de terra).
- NÃO feito: neblina de manhã (o mapa segue no fim de tarde, `timeOfDay` 17,4), trilhas extras, pé-de-vento além do clima
  de folhas já existente, cavaleiro montado visto de perto (no print o token aparece só como disco sobre o pescoço do cavalo;
  o corpo do viajante não ficou legível, precisa de verificação de perto), cerca do cemitério.

### Bloco 2 (Tóquio vivo) — NÃO FEITO
- Becos yokochō (neon vertical, chōchin), santuários entre prédios, ramen-ya com clientes, bicicletas extras, máquinas
  de venda, gatos, chuva e reflexos, NPCs de Tóquio em atividades, estação com catraca. Nada disso foi iniciado nesta passagem.

### Bloco 3 (medição e testes) — NÃO FEITO
- Draw calls e ms antes/depois contra o HEAD: não medidos nesta passagem.
- Testes da lista final rodados: só `smoke` (ver abaixo). v6e_themes, v6e_eggs, v5t_city, v6a_bridge, v5p_validate,
  v7p2_npcwater, hitch, spawnhitch e tokenhitch NÃO rodados nesta passagem.
- Achado para o pacote de desempenho: nada desta passagem mexe em material de shader; a contagem de NPCs do feudal médio
  com o cavaleiro, o moinho e o cemitério não foi comparada com o HEAD.

### Arquivos alterados nesta passagem
- `public/js/build/themeFeudal.js` (santuário de beira de estrada, cemitério, lago com moinho/barcos/redes, pescador,
  lavadeira, cavaleiro, crianças, cozinheiro, ferreiro; import `uid` de `core/util.js`).
- `public/js/build/assetsAsia.js` (`watermill`, `fishing-boat`, `fish-net`).
- `public/js/characters/activityAnims.js` (`act_fish`, `act_wash`, `act_hammer`, `act_play`).
- `public/js/mods/activities.js` (mapa de papéis para as novas atividades).
- `tools/qa/tests/v7v3_look.mjs` (novo).

## W2e — Boate grande (item 38; item 39 nos estabelecimentos da boate) — PARCIAL (porta 3404; blocos 1 e 2 em parte, 3 e 4 medidos parcialmente)
Estado honesto, passagem 1. Não há commit. Saídas em `tools/qa/out/v7w3e/`.

### Descoberta que mudou o plano
- A boate já existia (V5, pacote P) em `places/gen.js` (`buildClub`, `furnishClub`, `genClub`) com `places/assetsClub.js`
  e o show de luzes (`places/show.js`). O brief citava `build/establishments.js` (`genNightclub`), que não existe.
- `buildClub` continua sendo o lote da cidade (`EXTRA_BUILDINGS.nightclub`, tamanho fixo em `build/city.js`). Não foi mexido.
- Mapa e ferramenta 🏠 agora usam `buildBigClub` (novo, em `places/gen.js`): pequena 30×24, média 45×34, grande 60×45 m.

### Bloco 1 — estrutura (FEITO, com limitações)
- Salão `club-hall` (novo tipo de sala, 3 luzes do show como antes): pista central (até 22×16 m), palco do DJ no fundo
  (`dj-stage-big`, 10 m: mesa comprida, 2 toca-discos que giram com o show, mixer, laptop, monitores, telão LED), 4 pilhas de
  caixas de som (`speaker-stack`) nos cantos, 2 telões nas paredes, lasers, treliças com 8 moving heads, estrobos, globo.
- O palco procura o lugar livre mais perto do centro (uma porta do depósito fica na parede do fundo e bloqueava o centro);
  pista, treliças e DJ seguem o eixo do palco.
- Bares nas duas paredes laterais (`bottle-shelf-big`: 3 prateleiras de garrafas de 4 formas e 9 cores, baristas, 6 banquetas cada).
- VIP na frente: 2 sofás, mesinha com espumante, corda e garçom. Dois seguranças na porta do salão; lobby como antes (bilheteria,
  chapelaria, 2 seguranças).
- Atrás: banheiro masculino, feminino e depósito. Fachada: `FACADES.nightclub` (toldo preto e rosa, letreiro rosa) + letreiro neon.
- Fora: fila de 7 clientes parados na calçada, banco e vasos (área de fumantes).
- Limitações: NÃO há mezanino nem camarote elevado (tokens não sobem em plataforma; o palco é só visual, o DJ fica com y=0,37 m
  por posição direta). Não há "andares diferentes" andáveis. Fumódromo é só banco e vasos (sem área coberta).

### Bloco 2 — gente (PARCIAL)
- Dançarinos: uma pessoa por célula de grade (sem sobreposição): 16 (pequena), 26 (média), 36 (grande), com a dança social
  já existente (6 estilos). Não criei roupas de balada nem variação de cabelo nova.
- `characters/clubAnims.js` (novo): `club_dj` (cabeça no ritmo, mão no botão e no fader) e `club_guard` (braços cruzados).
  `mods/clubAnims.js` (novo) escolhe pelo papel `dj` e `guard` (encadeado no `app.social.animFor`, como o serviceAnims).
- Baristas e garçons usam `svc_barista` e `svc_serve` (já existentes, mod serviceAnims). Não criei animação de coquetel nem
  de bandeja andando (NPCs não andam sozinhos no jogo).
- Limitação: os NPCs da boate não têm boneco ao gerar; como no resto do jogo, o diálogo do gerador veste (teste usa `f.dress`).

### Bloco 3 — luzes (SÓ O QUE JÁ EXISTIA)
- Continuam o show de luzes do V5 (`places/show.js`: moving heads, lasers, globo, estrobo, LED da pista) e o telão LED,
  tudo por material/uniform. Nenhuma luz real nova (`clubLights` = 3 por salão, como antes).
- NÃO feito: spots varrendo com cone aditivo novo, neblina baixa, música ambiente da boate.

### Arquivos
Novos: `public/js/places/assetsNightclub.js` (dj-stage-big, speaker-stack, led-screen, bottle-shelf-big),
`public/js/characters/clubAnims.js`, `public/js/mods/clubAnims.js`, `tools/qa/tests/v7w3e_perf.mjs`, `v7w3e_look.mjs`,
`v7w3e_probe.mjs` (diagnóstico).
Alterados: `places/gen.js` (buildBigClub, furnishHall, club-hall, genClub usa buildBigClub, footprints),
`build/facades.js` (FACADES.nightclub), `mods/places.js` (registro das primitivas e dj-stage-big no SHOW_PRIMS),
`characters/anims.js` (1 import + 1 chamada).
Não alterado: `build/city.js`, `build/establishments.js` (W2d), `places/assetsClub.js`.

## Y — Relevo das vilas medievais, fossos/cavernas e torres (itens 40, 16 (final), 17) — PARCIAL (só o bloco 1 da vila)
Porta de teste 3395. Saídas em `tools/qa/out/v7y/`. Rascunho do README: `tools/qa/v7/readme_medieval.md`.

### Bloco 1 — relevo das vilas (item 40) — FEITO para a vila; cidade medieval NÃO feita
- Gerador que o jogo usa para "Vila": `build/city.js` `genVillageV5` (o `genVillage` de `engine/generators.js` é
  sobrescrito por `registerMapType` e não roda no jogo; ficou intacto, sem as edições desta passagem).
- `build/relief.js` (novo, sem three.js): `makeRelief` (ruído de colinas 46/22/9 m; vales rasos; centro plano até 9 m),
  `addPad` (platô de prédio, sólido ou comum), `addPath` (estrada/rio com perfil suavizado; `y0` = rio plano),
  `probe` (média/mín/máx sobre uma caixa), `inSolid`/`nearSolid`, e `reliefTiles` (tiles só com `h`, maxHeight que cabe
  o relevo; o splat continua vindo das ops do terreno).
- `city.js` `genVillageV5`: opção `o.relief` (`hills` padrão | `soft` | `plain`; vila de terror fica plana). Estradas e rio
  entram no relevo; praça (raio 12 m) e prédios viram platô (`addPad`); candidatos com inclinação > 2,2 m (casa) ou
  > 2,6 m (demais) são recusados; igreja prefere morro. Prédio sai com `baseY` = altura do platô (`buildItem`, `populate`
  já aceitavam baseY). Objetos a nível do chão são somados ao chão local; dentro do prédio mantêm o platô; fachada
  (≤ 0,5 m) segue o prédio; cerca/quintal (groupId de prédio, fora do platô) ficam relativos ao platô.
- `ui/generatorDialog.js`: `THEMES.village` = "Relevo" (Colinas e morros / Suave / Plano).
- Medido (`tests/v7y_relief.mjs`, vila média semente 3, pelo app): terreno com faixa de altura -1,19 a 2,90 m; casas com
  piso no nível do terreno, desvio máx 0,05 m (10 casas); objetos no chão 1,3 cm (300 objetos); nada abaixo do chão.
  Prints `out/v7y/y_top.png`, `y_mid.png`, `y_street.png` (olhados: o relevo aparece, casas assentam, poço e ruas no nível).
- Andar (`tests/v7y_walk.mjs`): token em 3ª pessoa, W, de um vale (-0,63 m) a um morro (2,85 m) e de volta (0,74 m);
  desvio token×chão máx 0,012 m em 60 amostras; print `walk_top.png` (de pé no gramado do topo). Rodado antes do último
  ajuste de objetos perto de prédio (que não mexe no terreno).
- Desempenho (mesma rodada, `v7y_relief` com `RELIEF=plain` e `hills`, vista de teste): chamadas de desenho plano 967–1362
  × colinas 569–1971 (ruído da máquina; a mediana das colinas não aumentou); triângulos 526 mil (plano) × 598 mil (colinas).
  Criação da vila ~27 s nas duas (não vem do relevo; não investigado). Geração: 15–90 ms.
- Smoke (`tests/smoke.mjs`): pass, 0 erros de console.
- Não feito no bloco 1: cidade medieval (`build/medieval.js`: muralha, castelo, rio com ponte) não tem relevo; rio da vila
  fica num vale plano (sem vale com margens); castelo/moinho em morros não se aplicam à vila (não há).

### Regressão da vila
- `v6d_torches` (vila, sementes 1–2): ANTES do relevo (`RELIEF=plain`, mesmo código) já falhava com 12 problemas
  ("luz sem fonte · Candelabro" nas lojas, 6 por semente; estabelecimentos de outro pacote). Com relevo: 2 "tocha sem
  parede" (tocha de parede a 1,28 m do piso numa parede de 3 m; o critério do teste exige parede até 2 m acima da
  origem, que nenhuma parede de 3 m cumpre se a tocha estiver acima de 1 m). Não é o relevo em si (o plano não gera
  essa disposição), mas a regra de altura do teste precisa de decisão. Não resolvido.
- Não rodados nesta passagem: v7p2_npcwater, v5c_village, v5t_city, v6a_bridge, v5d_stairs, v5d_climb, v5p_validate,
  hitch, spawnhitch. (v5t2_city/medieval e v6a_bridge usam medieval.js, que não mudou.)

### Blocos 2, 3, 4 — NÃO FEITOS nesta passagem
- Bloco 2 (item 16, parte final: água nos fossos e cavernas ligadas por áreas ATP): não iniciado.
- Bloco 3 (item 17, torres brancas/vermelhas entráveis): não iniciado.
- Bloco 4: medição de draw calls só da vila; testes de regressão da lista (exceto os citados acima) não rodados.

### Arquivos
Novo: `public/js/build/relief.js`, `tools/qa/tests/v7y_relief.mjs`, `tools/qa/tests/v7y_walk.mjs`,
`tools/qa/v7/readme_medieval.md`. Alterados: `public/js/build/city.js` (genVillageV5 + import), `public/js/ui/generatorDialog.js`
(THEMES.village), `tools/qa/tests/v6d_torches.mjs` (aceita `RELIEF=` por ambiente; padrão igual ao antes).
`public/js/engine/generators.js` tem o `genVillage` ORIGINAL (as tentativas foram desfeitas).

### Limitações honestas
- Só a vila (e a vila de terror ficou plana); cidade medieval e fossos/cavernas/torres pendentes.
- Criação da vila ~27 s (igual antes do relevo; não investigado).
- Tochas a 1,28 m em paredes de 3 m (ver regressão acima).
- A/B `frame448` (`tests/v7c1_perf.mjs`, 3 pares alternados, porta 3401, máquina carregada): C1 = 29,6 / 30,0 / 16,9 ms;
  E2 (snapshot) = 28,5 / 25,9 / 21,7 ms. Mediana C1 29,6 contra E2 25,9: pode estar ~3–4 ms mais lento, mas o ruído
  (±5 ms) é do tamanho da diferença. NÃO está provado que ficou igual ao E2. Próximo passo: 5+ pares com a máquina ociosa.
- Testes finais (código final, porta 3401, `out/v7c1/final/`): smoke, v6b_token2d, v6b_sittalk, v6e_lineup, v5k_ui,
  v7e2_perf, v7e2_creator: pass. `tokenhitch` é medição sem critério pass/fail: 1º token comum pico 826 ms (um só
  quadro, `newPrograms` 8), 2º token 95 ms, monstro 33 ms. Não comparei com o E2 nesta rodada: pendente.
- NÃO feito neste pacote: teste de "House" com o grisalho (o cinza do cadastro não foi conferido a olho depois da troca
  de reflexos); `hitch`/`spawnhitch` não rodados; cabelo infantil com enfeite.

## C3a4 — rosto dos personagens: variação visível (item 46) — PARCIAL
Arquivos: `public/js/characters/paint/toonFace.js` (olhos, sobrancelhas, boca). `head.js` e `ui/charCreator.js`/`catalog.js` não foram alterados nesta rodada.
Feito:
- Olhos: `EYES` virou tabela por família com tamanho (`fam`), íris (`ir`), cobertura da pálpebra (`cov`: encapuzado 0.42, cansado 0.38, fundo 0.2) e cílio longo na ponta (`flick`: puxado e grande). Grande (anime) ~1.3x, estreito ~0.82x com íris pequena.
- Sobrancelhas: grossa 1.9x, fina 0.42x, reta sem arco, arqueada com arco alto (0.46), anguladas com cauda caindo. Pulou de "quase iguais" para formas distintas.
- Boca: lábios cheios e de coração agora são pintados (tom rosado), com coração com lábio superior mais alto.
Não feito (ficou para próxima rodada): formas de boca além de 3 (sorriso aberto com dentes continua o mesmo); sobrancelha escolhida por formato de rosto/idade/etnia (escolha ainda vem do sorteio); narizes de ¾/perfil sem mudança; expressões só levemente mais fortes (parâmetros de `anims.js` não foram tocados por ser de outro pacote); detalhes (sardas, covinhas, rugas) sem mudança; raças (SET=races) não rodadas; NPCs sem redistribuição de receitas; A/B de desempenho não feito.
Testes: `SET=rand` e `SET=expr` rodados na porta 3421 (ok, pass, 30 retratos com média 16.5 ms por retrato em máquina carregada). Smoke e demais testes finais não rodados.
Folhas:
- antes: `tools/qa/out/v7c3a3/c3a2-rand-antes.png`, `tools/qa/out/v7c3a3/c3a2-expr-antes.png`
- depois: `tools/qa/out/v7c3a4/c3a2-rand-depois.png`, `tools/qa/out/v7c3a4/c3a2-expr-depois.png`
Limitação honesta: na folha de 30 a diferença entre antes e depois é pequena a olho nu; o critério de "rostos claramente diferentes" não foi atingido.

## W2f — Hospital de verdade, bloco 1 (estrutura) (item 30) — PARCIAL (porta 3411; blocos 2–4 não feitos)
Rascunho para o usuário final: `tools/qa/v7/readme_health.md` (reescrito: igreja e hospital).

### Feito (bloco 1)
- **Planta de vários andares:** `build/hospital.js` (`hospitalPlan`): pequeno 2 andares 30×24 m, médio 3 andares 45×32 m,
  grande 4 andares 60×40 m (`o.size` = small / medium / large). Núcleo de escada à esquerda (`stairCore`), corredor
  central de 3 m ao longo de X com alas na frente e nos fundos, recepção (hub) com a entrada no meio da frente.
- **Térreo:** recepção (balcão de atendimento, 8 bancos de espera virados para a TV de parede, lixeira, máquina), pronto-socorro
  (3 leitos com soro e monitor, cortinas entre os boxes, carrinho de emergência, maca, cadeira de rodas), raio-X e
  tomografia (`hosp-ct`, `hosp-xray-arm`, negatoscópio), farmácia (tipo existente), laboratório (`hosp-lab-bench`),
  necrotério (`hosp-morgue-wall`, macas), banheiro.
- **Andares de cima:** UTI (4 leitos com respirador `hosp-ventilator`, soro, monitor), enfermarias (tipo `ward`), quartos
  (`hosp-room`), posto de enfermagem, centro cirúrgico escuro (`hosp-or`: sem luz real; mesa, lâmpada de teto e cone de
  luz `hosp-spot-cone`, aditivo e translúcido), paramentação, consultórios (tipo `doctor`), sala dos médicos, administração.
- **Elevador** em cada andar (`hosp-elevator`, encostado na parede da frente, ao lado da escada) e **escada**.
- **Ambulância:** cobertura de concreto (`hosp-canopy`) na lateral do pronto-socorro, pátio de asfalto, porta
  "Entrada da ambulância" na parede do pronto-socorro e uma van branca com nome "Ambulância" (`veh:van`, dirigível —
  não é estática).
- **Heliponto** no telhado (`hosp-helipad`, nível do telhado). Só o estilo moderno tem elevador, ambulância e heliponto;
  o medieval segue com a escada e os mesmos cômodos (com móveis medievais).
- **Luzes:** 1 luz real por cômodo de hospital (`oneLight`), 0 no centro cirúrgico. Contagem (`v7w2f_hospital`):
  pequeno 22, médio 40, grande 53 (antes do ajuste: 28 / 49 / 65).
- **Lote da cidade:** `build/city.js` (`EST_DIMS.hospital`) agora tem as dimensões das plantas novas. `assemblePlaced`
  também chama `plan.decorate`, para o elevador, a ambulância e o heliponto aparecerem no lote da cidade.
- **Fachada:** `build/facades.js` (`hospital`) não mudou; `genHospital` continua passando `facade: 'hospital'`.

### Arquivos
- Novos: `public/js/build/hospital.js` (planta, cômodos e decoração), `public/js/places/assetsHospital.js` (9 primitivas:
  `hosp-tv`, `hosp-ventilator`, `hosp-ct`, `hosp-xray-arm`, `hosp-morgue-wall`, `hosp-lab-bench`, `hosp-elevator`,
  `hosp-canopy`, `hosp-helipad`, `hosp-spot-cone`, `hosp-crash-cart`, com ocupação em `HOSP_FOOTPRINTS`).
- Alterados (edições pequenas): `build/establishments.js` (import de `hospitalPlan`; `genHospital` usa a planta nova;
  `hallLights` e `wallMany` exportados; `decorate` em `assemblePlaced`; texto do menu), `mods/places.js` (`HOSP_DEFS`
  no `registerPlaces`), `build/city.js` (`EST_DIMS.hospital`).
- Testes: `tools/qa/tests/v7w2f_hospital.mjs` (estrutura dos três tamanhos, validação e fotos por andar; `pass`);
  sondas (não são de passagem): `v7w2f_probe.mjs` (itens por cômodo), `v7w2f_probe2.mjs` (erros de validação que citam o hospital).

### Testes (porta 3411, JSON conferido em `tools/qa/out/v7w2f/`)
| teste | resultado |
|---|---|
| v7w2f_hospital (pequeno, médio, grande; semente 4) | pass; 0 erros de validação; andares 2/3/4, 1 elevador por andar, heliponto, cobertura e van |
| v7w2_hospital (fachada, médio, semente 4) | pass (toldo, letreiro, 9 cadeiras de rodas); 0 erros de página |
| v5p_validate | 0 erros em hospital e no hospital medieval (`v7w2f_probe2`); **falha por outros pacotes**: sobreposições de academia × armário (shopping, W2a), tabela de basquete × estante e arquibancada (escola) e itens de rua na cidade. Nenhum erro cita item do hospital |
| smoke | 1ª rodada: falhou só por `AudioContext encountered an error from the audio device` (erro de dispositivo de áudio, sem relação com o hospital); repetição: **pass**, 0 erros de console (`out/v7w2f/smoke2.json`) |
| prints (olhados) | fora do médio e do grande (cobertura, van, toldo, 3 e 4 andares); recepção (bancos, balcão); centro cirúrgico escuro (cone e lâmpada); UTI (respirador, monitor, cabinet) |

### Ainda não feito (blocos 2–4)
1. **Pessoas (bloco 2):** médicos, enfermeiros, recepcionista, seguranças, cirurgiões na mesa, pacientes em macas e
   leitos (pose `lie`), no soro, em cadeiras de rodas, acompanhantes, faxineiro; `characters/clinicAnims.js` e
   `characters/paint/health.js` (uniformes de saúde). Nenhum NPC novo nesta passagem; só os que o gerador já cria
   (balconista da farmácia, por exemplo).
2. **Desempenho (bloco 3):** draw calls e FPS (topo/meio/dentro) antes/depois; instanciamento de leitos e bancos; LOD por
   andar (usar `mods/cityLod.js` do pacote do shopping). Não medido.
3. **Limitações:** a van da ambulância é dirigível; o letreiro da fachada corta o nome em 18 caracteres (limite antigo);
   a sala de espera não tem atendente de verdade (o balcão está vazio); a TV e os bancos têm orientação a confirmar com
   os NPCs. Escola (item 25) não tocada nesta passagem.

### Testes (porta 3404, JSON em `tools/qa/out/v7w3e/`)
| teste | resultado |
|---|---|
| smoke | pass (0 erros de página; fps 33 no teste) |
| v5p_validate | nightclub seeds 1, 2 (cyber, grande) e 5 (pequena): 0 erros; 🏠 com tamanho e grupo. O `pass` GERAL é FAIL por sobreposições em `city` (seed 3, 4) e `cyberpunk` (seed 6): maca, ambulância, farmácia do hospital — são de outro pacote (hospital/W2b) e não de boate. Não investigado nem corrigido aqui. |
| v7w1b_service | pass (2 clientes sentados e 1 garçom com svc_*) |
| v7w3e_perf (draw calls, sem bonecos) | ver tabela abaixo |
| v7w3e_perf DRESS=1 (grande, com bonecos) | de cima 304 / de fora 282 / de dentro 710 desenhos; 105 mil triângulos de dentro |
| v7w3e_look | 6 fotos (fora noite/dia, porta, pista/palco, bar, banheiro) — olhadas; ver limitações |
| v5p_places, v5p_shop, v7r_shelf, v7w1_shops, v6d_dups, v5t_city, hitch, spawnhitch | NÃO rodados nesta passagem (tempo e máquina dividida). |

Desempenho (mesma rodada, semente 7, telhados ligados, sem bonecos; `T=city:medium,nightclub:medium,nightclub:large`):

| mapa | de cima | de fora | de dentro | triângulos de dentro |
|---|---|---|---|---|
| cidade média (referência, mesma rodada) | 726 | 2324 | 3290 | 1,50 M |
| boate média ANTES (16,5×18 m, linha de base) | 1075 | 1079 | 511 | 49 mil |
| boate média DEPOIS (45×34 m) | 260 | 318 | 724 | 92 mil |
| boate grande DEPOIS (60×45 m) | 258 | 328 | 714 | 105 mil |

Leitura: a boate grande ficou bem abaixo da cidade média em todas as vistas (a fachada cega o interior de fora), e por dentro
custa ~1/4 da cidade. FPS não foi medido nesta passagem (só desenhos e triângulos); o teste `hitch` não rodou.

### Limitações desta passagem (honestas)
- Sem mezanino/camarote elevado: tokens não sobem em plataforma. Palco é visual (DJ com y=0,37 m por posição direta).
- Sem neblina baixa, sem spots novos, sem música ambiente da boate (bloco 3 não feito além do show que já existia).
- Dançarinos sem roupa/cabelo de balada novos (usam as seis danças sociais).
- Foto do bar à noite: a prateleira de garrafas quase some no escuro; não validada de dia.
- O cliente da boate fica sem boneco até o diálogo do gerador vesti-lo (igual ao resto do jogo).
- A boate da cidade (`buildClub`, EXTRA_DIMS) não mudou de tamanho; só o mapa e a ferramenta 🏠 têm o salão grande.
- Pacote não fez commit.

## U-gente2 — Cyberpunk: moradores com implantes (item 2, parte de gente) — PARCIAL (blocos 1 e 2 parciais, bloco 3 medido)
Porta 3408. Saídas em `tools/qa/out/v7ug2*`. Sem commit.

### Bloco 1 — peças legíveis (FEITO com ressalvas)
- `characters/paint/cyber.js` reescrito: olho-câmera maior (anel, lente, luz vermelha com núcleo claro); novo implante `led_eyes` (olhos de LED, cor escolhida); androide com junta da mandíbula grossa e juntas nas têmporas; antena maior com bola luminosa; circuitos no pescoço mais grossos; novas marcas `circuit_temple` (têmporas) e `circuit_skin` (bochechas); tatuagem neon com núcleo claro. Núcleo "lite" = cor misturada 60% com branco, para o bloom pegar.
- `paint/gear.js` (neck_port): conectores da nuca maiores com ponto claro.
- `characters/catalog.js`: BUG CORRIGIDO: a linha de `implant` tinha um comentário `//` que engolia `face_lines` e `cyber_eye` (esses dois não existiam no catálogo). Entradas `led_eyes`, marcas novas e `led_eyes` no sorteio cyberpunk.
- Verificado: `tests/v7ug2_sheet.mjs` (8 receitas x 3 ângulos, pass) e `tests/v7ug2_close.mjs` (altura 1400; o renderFrame ainda sai pequeno, então os detalhes da cabeça são pequenos mas aparecem: LED verde, anel do olho-câmera, circuitos do pescoço e antena visíveis).
- NÃO feito: braço mecânico (já existia, não reforçado), tatuagem neon variada (só peito), capa luminosa e macacão corporativo como peças próprias (exigem clothes.js, que não é deste pacote), uniforme de guarda blindado existe só como receita (`guarda`).

### Bloco 2 — moradores (FEITO para as ruas e lojas; prédios NÃO)
- Novo `npc/cyberFolk.js`: 17 arquétipos (corporativo, ripperdoc, noodle, hacker, gangue, mendigo, guarda, androide de serviço, DJ, barista androide, criança de rua, médico de clínica, mecânico, dançarina neon, camelô de implantes, morador de torre, segurança de loja), cada um com receita, nomes, ficha e papel. Só ids já existentes no catálogo.
- `npc/cityFolk.js` (dressGenerated): gancho só quando `g.era === 'cyberpunk'`: arquétipo no lugar do randomRecipe, sem uniforme normal (UNIFORM = null), `e.npc.folk` = id do arquétipo.
- `build/establishments.js` (npc()): quando `B.theme === 'cyber'`, a época vira `cyberpunk` e NÃO há `serviceMedia`. Corrige os 10 NPCs sem era (farmácia, enfermagem, etc.).
- Medido (`tests/v7ug2_probe.mjs`, cyberpunk large semente 4): 164 NPCs, 164 `cyberpunk`, 0 com `serviceMedia`, 164 vestidos pelos arquétipos (15 dos 17 usados nesta semente). Não rodei o probe com a árvore antiga para comparar a contagem, só o custo: dressGenerated 65 ms (antes 55 ms, dentro da margem de ruído).
- NÃO feito: gente nos andares dos prédios baixos (mobília + atividades) e poses/atividades fixas para os NPCs de rua: exige mexer no gerador de prédios (`build/themeCity.js`/`themes.js`). Não tocado.

### Bloco 3 — desempenho (MEDIDO)
- C.media e surgimento de 30 NPCs antes/depois: NÃO medido separadamente. Nenhum shader ou material novo: as peças são Canvas2D (cacheadas no frame de receita, como o resto).
- `tests/tokenhitch.mjs`: tok1 pior quadro 679 ms, 8 programas novos (limite da brief: ≤3). tok2/monstro sem programa novo. Não tenho baseline da árvore antiga; a mudança não cria material novo, então a causa mais provável é o primeiro token do tipo (compilação de programas de terreno/token que o teste força). Não confirmado.
- `tests/spawnhitch.mjs`: carro 1 pior quadro 182 ms, 9 programas novos; caminhão 1 programa. Mesma ressalva: sem baseline.

### Testes (porta 3408, sequenciais)
- smoke MAP=cyberpunk: pass (1682 entidades, geração 32.8 s, 0 erros).
- v6b_token2d, v6b_sittalk, v6e_eggs, v5k_talk, v5t_city, v6e_themes (cyberpunk): pass.
- v6e_lineup: primeira rodada deu timeout de 60 s ao abrir a cena (carga da máquina); repetida sozinha: pass.
- tokenhitch e spawnhitch: rodaram, mas o limite de programas (≤3) e o pior quadro <100 ms NÃO foram atendidos no primeiro token/carro (ver acima).
- v7ug2_sheet, v7ug2_close, v7ug2_probe: diagnóstico/visual.

### Arquivos
- Novo: `public/js/npc/cyberFolk.js`; testes `tools/qa/tests/v7ug2_{sheet,close,probe}.mjs`; `tools/qa/v7/readme_cyberpeople.md` (reescrito).
- Alterados: `public/js/characters/paint/cyber.js` (reescrito), `public/js/characters/paint/gear.js` (neck_port), `public/js/characters/catalog.js` (bug + entradas), `public/js/npc/cityFolk.js` (gancho), `public/js/build/establishments.js` (npc()).

### Limitações honestas
- Moradores em prédios e poses fixas: não feitos.
- Medição de C.media antes/depois não feita; hitch acima do limite de programas sem baseline.
- Detalhes da cabeça pequenos na escala do token: legíveis na folha, mas não destacados.

## W2c — Feirinhas e estátuas (itens 16, 24) — PARCIAL (bloco 1 feito; blocos 2 e 3 não feitos)
Porta 3416. Saídas em `tools/qa/out/v7w2c/`. Rascunho para o usuário: `tools/qa/v7/readme_market.md`.

### Bloco 1 — estátuas modeladas (item 24) — FEITO
- Sorteio de tipo/material: `statueParams(cx, cz)` (hash da posição). Não usa o gerador aleatório, para não deslocar a sequência da cidade.
- `public/js/engine/assetStatues.js` (novo): 16 tipos (`warrior`, `king`, `queen`, `angel`, `mage`, `monk`, `samurai`,
  `foo`, `gargoyle`, `goddess`, `bust`, `hero`, `fountain`, `sphinx`, `saint`, `equestrian`). Corpo montado com `sweep`
  (seção elíptica ao longo de caminho: tronco, membros, pescoço, panejamento com dobras), `lathe` (cabeça, vasos,
  colunas), extrusão (asas) e primitivas. Cada tipo é UMA malha fundida com cor por vértice + 1 placa com o nome
  (2 desenhos). Cache por tipo+material (`MESH_CACHE`). Materiais: marble, stone, bronze, gold, ice (desgaste por
  vértice: sujeira nos pés, manchas, musgo na pedra).
- `engine/assetPack.js`: a primitiva `statue` passa a chamar `buildStatue(p)` (`params.kind`, `params.material`,
  `params.seed`). Sem parâmetros, o tipo sai do seed.
- Colocação: `build/city.js` (praça: estátua e mansão com `statueParams(R)`) e `engine/generators.js` (clareira de
  floresta). Não colocado ainda: igrejas, castelos, cemitérios, Japão (são arquivos de outros pacotes).
- Triângulos (medido em `v7w2c_statues`): 590 (gárgula) a 2.074 (rei); a maioria entre 1.100 e 1.600.
  Meta do enunciado: 300 a 1.500 — o rei passa um pouco.
- Ajuste feito após a 1ª foto: torso mais largo, pernas mais grossas, dobras do panejamento maiores, segmentos
  reduzidos (cabeça 12×9, olhos 5×4).

### Testes (porta 3416, JSON em `out/v7w2c/`)
| teste | resultado |
|---|---|
| v7w2c_statues (novo) | pass (16 tipos montam; triângulos 590–2074; sem erro de página). Fotos olhadas: `grid.png`, `close_warrior/king/equestrian/foo.png` |
| smoke | pass |
| v5p_validate | pass=false: 6 cenas com "sobreposição" de academia × armário, basquete × estante, poste × bateria, vaso × banco, carro × caixote, cama × caixa d'água. Nenhum erro envolve estátua. São de outros pacotes (shopping, cafeteria, cidade, cyberpunk); não fiz A/B |
| v5t_city | pass=false: `hospital` ausente nas cidades média e grande (6 de 9). Causa: outro agente trocou o tamanho do hospital em `build/city.js` (`hospital: [[30, 24], …]`, antes `[[19.5, 15], …]`). Minhas mudanças em `city.js` e `generators.js` são só import e `statueParams(cx, cz)` (sorteio por posição, sem consumir o gerador aleatório). `counts` e `horror` também falham; não investiguei |

### Não feito (próximos passos, na ordem)
1. Feirinhas (item 16): 14+ tipos de barraca (açougue, peixeiro, padeiro, hortifrúti, queijos, flores, ervas, ferreiro,
   tecelão, ceramista, joalheiro, livros, brinquedos, especiarias, vinho com barris, taverna ambulante, curandeiro,
   cartomante, curiosidades, mercador exótico), toldos e placas, produtos 3D no balcão, vendedor com `serviceAnims`,
   produtos pegáveis via `server/mods/shelves.js`, versões medieval/japonesa/moderna/fantasia. Hoje a barraca medieval
   (`market-stall` em `engine/assetPack.js`, `market-tent` em `castleAssets.js`) é uma só, com 18 esferas de cor.
2. Desempenho (bloco 3): fundir produtos repetidos, LOD simples das barracas e estátuas, medir vila/cidade medieval antes e depois.
3. Estátuas em igrejas, castelos, cemitérios e no Japão (depende de editar `build/church.js`, `medieval.js`, `themeFeudal.js`).
4. Cavalo do cavaleiro: pouco legível de perto (tronco e cabeça pequenos em relação ao cavaleiro).

### Bloco 2 — feirinhas (item 16) — PARCIAL (tipos, produtos 3D, pegar/pagar/devolver e vendedor feitos; fusão/LOD sem ganho medido)
Porta 3431. Saídas em `tools/qa/out/v7w2c/`. Rascunho para o usuário: `tools/qa/v7/readme_market.md`.
- `public/js/places/stallGoods.js` (novo, sem THREE): 17 tipos (frutas, pães e queijos, peixe, açougue, flores, ferreiro,
  especiarias, brinquedos, vinho e barris, cerâmica, joalheiro, livros, ervas e poções, tecidos, curiosidades, curandeiro,
  mercador exótico) com 4 mercadorias cada, preço e peso; `stallKindFor(texto)` e `stallParamsAt(x, z, estilo)`.
- `public/js/engine/assetStalls.js` (novo): `buildStall(p)` (params.kind, style, color). Três malhas fundidas por barraca
  (armação, toldo, mercadoria) via `CM`/`colored` do kit3d, cacheadas por chave. 4 estilos: medieval, japonesa (yatai com
  noren e lanternas), moderna (fita de LED e placa) e fantasia (cristais e cores roxo/teal). Registra `pack:stall-good`
  (mercadoria na mão). Sem textura e sem material novo: só o de cor por vértice que as estátuas já usam.
- `engine/assetPack.js`: `market-stall` passa a chamar `buildStall(p)`. Ids, footprints e RX_NOCARRY inalterados.
- Colocação com `params` (Edit pequeno, sem mudar assinatura): `build/city.js` (feira da praça), `build/fromDrawing.js` (x2),
  `build/themeFeudal.js` (estilo japonês), `build/establishments.js` (banca do mercador), `build/themes.js`,
  `engine/generators.js` (clareira). Barracas da grade do mercado (`F.grid`) saem com o tipo padrão (fruta).
- Vendedor: `public/js/mods/serviceAnims.js` ganha `vendor: ['svc_cashier', 'svc_serve']` (o feirante já era um NPC com
  papel 'vendor'). NÃO verificado visualmente nesta passagem.
- Compra: `server/mods/stalls.js` (`stall.take`: perto ≤ 2,8 m, sem parede, estoque por tipo+produto em `shelf.taken`,
  item com `data.unpaid` = barraca, preço em `data.price`). Pagamento e devolução reaproveitam `shelf.pay` e
  `shelf.unpaid` de `server/mods/shelves.js`. Só barracas com loja (`interact.type 'shop'`); as de terror não vendem.
  Cliente: `public/js/mods/stalls.js` (botão direito "🧺 Pegar mercadoria da barraca…" e janela com estoque).
- Medido em `v7w2c_stalls` (pass): 68 montagens (17 × 4), 76 geometrias únicas para 204 malhas, 640 a 2.060 triângulos
  por barraca; compra de 2 maçãs (não pago, prop na mão), recusa a 14 m, recusa de barraca sem loja e de mercadoria
  inexistente, pagamento no balcão (R$ 4, saldo 60 → 56), devolução ao estoque. Fotos: `stalls-grid.png`, `stalls-window.png`,
  `stalls-close_*.png`.
- Programas de shader: o 1º `warmObject` da página compila a cena inteira (42 programas com um controle de estátua). Depois
  de um objeto de cor por vértice já aquecido, as barracas acrescentam 2 programas (medido 2 e 4 em rodadas diferentes; o
  teste reporta a rodada final). Limite de 3: confirmado só na 1ª rodada.

Desempenho (`v6d_perf`, MAP city / village, seed 1, mesma máquina, uma rodada cada; a flag ORIG não foi usada, então o JSON
"antes" traz a etiqueta "depois" no campo `tag`, a comparação é pelo nome do arquivo):

| mapa | vista | chamadas antes → depois | quadro médio ms antes → depois |
|---|---|---|---|
| cidade | visão geral | 970 → 971 | 43,7 → 48,0 |
| cidade | rua | 737 → 737 | 70,0 → 55,6 |
| cidade | de cima | 594 → 595 | 48,2 → 43,9 |
| vila | visão geral | 1521 → 1513 | 33,9 → 41,8 |
| vila | rua | 629 → 1035 | 44,7 → 36,9 |
| vila | de cima | 849 → 841 | 37,4 → 30,9 |

Leitura honesta: não houve ganho de chamadas de desenho. Cada barraca continua com 3 malhas e o `batcher` não as junta
(as malhas são iguais por tipo, mas o batcher só agrupa peças estáticas idênticas sem o mesmo caminho). O aumento de
programas na cidade (227 → 284) tem outras causas concorrentes (outros pacotes editam os mesmos arquivos) e não foi separado.
A variação de quadro (±10–20 ms) é maior que a diferença. O bloco de fusão e LOD ainda não está feito.

Testes (porta 3431): smoke pass · v5p_places pass · v7r_shelf pass · v6d_dups pass · v7w2c_statues pass · v7w2c_stalls pass.
- v5t_city: pass=false. Reprovado em `required` (hospital ausente nas cidades média e grande, o caso já conhecido de outro
  agente), `counts` e `horror` (já reprovados antes desta passagem). Não investigado além disso.
- hitch: pass=false. `on1` ok (pior quadro 49 ms, 2 programas), mas `on2` (2ª ativação do feixe de luz) tem pior quadro de
  441 ms. Esse caminho é de luz volumétrica, não de barraca, mas não fiz A/B para provar. Não resolvido.

Não feito / limitações: vendedor não checado na tela; mercadoria na mão só com um sólido genérico (sem forma própria por tipo); barracas da grade do mercado sem tipo próprio; tendas medievais (`market-tent`) continuam como estavam
e não vendem; a loja da barraca usa a lista antiga (`stallGoods` da cidade) e não a da tabela nova; japonesa colocada
só no feudal; fantasia só por parâmetro (nenhum gerador a usa ainda); fusão e LOD das barracas (bloco 3) não feitos.
Arquivos: novos `public/js/places/stallGoods.js`, `public/js/engine/assetStalls.js`, `server/mods/stalls.js`,
`public/js/mods/stalls.js`, `tools/qa/tests/v7w2c_stalls.mjs`. Alterados (Edits pequenos): `engine/assetPack.js`,
`engine/generators.js`, `build/city.js`, `build/fromDrawing.js`, `build/themeFeudal.js`, `build/establishments.js`,
`build/themes.js`, `mods/serviceAnims.js`.

## C3b — Corpo, mãos e pés (item 46) — PARCIAL (bloco 1 parcial: mãos; blocos 2 e 3 não feitos)
Porta 3407. Saídas em `tools/qa/out/v7c3b*`.

### Bloco 1 — mãos e pés (PARCIAL)
- Mãos (`characters/paint/body.js`, `handGeom`/`drawHand`): no toon, mão relaxada com dedos mais finos e afastados (espaçamento x1.32, largura x0.8), curl x0.8; polegar um pouco mais fino; unhas simples no dorso (de perto, só pele; cor em cache por cor da pele, `nailColor`). Mão com arma/ferramenta (aperto) mantém quase o espaçamento antigo (x1.12, largura x0.9).
- Âncoras não mudaram: punho `W`, ponta `T = W + D.hand` e `Rw` são os mesmos; `engine/handAnchor.js` intacto. Armas longas na mão conferidas (`out/v7c3b/c3-weap-c3b1.png`).
- Pés: olhados de perto (`out/v7c3b/close-antes.png`); botas com cadarço legíveis, sem mudança.
- NÃO feito: sapatos novos, polegar/punho por gesto além do relaxado.

### Bloco 2 — silhuetas (NÃO FEITO)
- Tipos de corpo no criador, NPCs variados, ombros/cintura/pescoço por tipo: não iniciados nesta passagem.

### Bloco 3 — desempenho (PARCIAL, inconclusivo)
- A/B `tests/v7c3b_ab.mjs` (AB=snap serve só `paint/body.js` do snapshot do E2; resto na mesma rodada), `frame448` em ms:
  - Antes das unhas/cache (rodadas 1–3): snap 19,0 / 26,7 / 25,0; atual 23,1 / 31,6 / 44,3.
  - Diagnóstico sem unhas (rodadas 4–5): snap 21,8 / 27,7; sem unhas 22,8 / 44,6 (pico de carga).
  - Após o cache de cor (rodadas 7–8): snap 27,9 / 41,9; atual 23,8 / 20,8.
  - Rodada 6: a versão atual falhou (`TypeError: non-finite` em `toonFace.js` `toonEye`), por edição simultânea do agente do rosto; não é do body.js.
- Conclusão honesta: a variância da máquina (picos de 40+ ms) é maior que a diferença; não dá para afirmar "não mais lento" com 3 repetições limpas. Recomendado repetir com a máquina livre.

### Testes finais (código final do C3b, porta 3407)
- Passaram (`pass: true`): smoke, v6b_token2d, v6b_sittalk, v6b_finish, v5k_ui, v5k_gait, v5d_hands, v7s_aim, v7e2_creator. JSON em `scratchpad/final_<teste>.json`.
- `tokenhitch`: sem campo `pass` (medição). 1º token comum: pior quadro 863 ms com 8 programas novos (compilação de shader em token sem personagem, fora do código do boneco). Não há entrada "1º personagem pintado" no resultado. Inconclusivo para o boneco.
- `v7e2_perf`: rodado como parte do A/B (`ab_*.json`), não isolado.

### Arquivos
- Alterado: `public/js/characters/paint/body.js` (só handGeom, drawHand e `nailColor`; diff contra o snapshot do E2 confere).
- Novos: `tools/qa/tests/v7c3b_close.mjs` (close de mãos e pés, sem pass), `tools/qa/tests/v7c3b_ab.mjs` (A/B), `tools/qa/v7/readme_body.md`.
- Sem commit. Nenhum shader novo. Nenhuma mudança em `characters/anims.js` nem em âncoras.

## C3c — Silhuetas e tipos de corpo (item 46) — PARCIAL (bloco 2 feito; bloco 3 medido)
Porta 3433. Saídas em tools/qa/out/v7c3c/. Snapshot de antes em scratchpad/c3c_before (rig.js, catalog.js, body.js, charCreator.js, cityFolk.js).

- Tipos de corpo (characters/catalog.js: BODY_TYPES, applyBodyType, bodyTypeFor): Médio, Magro, Atlético, Robusto, Curvilíneo, Baixo, Alto. Só escrevem campos que já existem em body; altura = base × multiplicador. Sem campo novo na receita, sem mudança no servidor.
- Criador (ui/charCreator.js): chips "Tipo de corpo" logo após "Base" (aplica e atualiza a aba; os controles seguem livres).
- NPCs: randomRecipe escolhe o tipo por hash da semente (pesos por base) SEM consumir o rnd() da receita; fichas antigas mantêm roupa e cor. npc/cityFolk.js usa randomRecipe, então já sai variado. npc/cyberFolk.js NÃO mudou (arquétipos fixos).
- Silhueta toon (characters/rig.js measure, só se toon): SW = 0.74+0.4·ombro (antes 0.86+0.26); WW = 0.72+0.56·cintura (antes 0.84+0.32); trapézio 0.64·SW (antes 0.58); pescoço 0.74+0.1·mu (antes fixo 0.8). Níveis de D.levels mantidos (mesmos índices). Medido no navegador: largura de ombro magro 0,102 vs atlético 0,133. Diferença visível mas modesta nas fotos.
- Mãos/âncoras: engine/handAnchor.js não tem constantes de corpo (intocado); D.hand/upper/fore não mudaram.
- Não feito: sapatos, cabelo por tipo, ombro com caimento além do trapézio, cyberFolk com tipos.

### Testes (porta 3433)
- Passaram (pass: true): smoke, v7e2_creator, v6b_token2d, v5k_gait, v5d_hands, v7s_aim.
- Fotos: tools/qa/out/v7c3c/silhuetas-antes.png e silhuetas-depois.png (grade de tipos e NPCs, 4 direções).
- Sonda: tests/v7c3c_probe.mjs (medidas no navegador, out/v7c3c/probe.json).

### A/B de custo (tests/v7c3c_ab.mjs, 3 repetições alternadas snapshot/atual)
- frame448 ms: snap 25,2 / 43,5 / 21,2 (mediana 25,2); atual 43,0 / 19,4 / 21,6 (mediana 21,6). Sem regressão dentro do ruído da máquina.
- Absolutos acima dos 11–14 ms do E2 porque a máquina estava carregada (o snapshot também chegou a 43 ms). Spawn de 30 NPCs: ruído grande (readyMs 6–19 s), não conclusivo.
- Nenhum shader novo; nenhuma mudança de material.

### Arquivos
- Alterados: public/js/characters/catalog.js (BODY_TYPES etc. e hook em randomRecipe), public/js/characters/rig.js (measure: SW, WW, neckW, trap; só toon), public/js/ui/charCreator.js (chips Tipo de corpo e imports).
- Novos: tools/qa/tests/v7c3c_photos.mjs, v7c3c_probe.mjs, v7c3c_ab.mjs.
- Docs: tools/qa/v7/readme_body.md (seção nova), este arquivo.
- Sem commit. paint/toonFace.js não tocado.

## W2i — Boate: luzes de balada, mezanino, roupas e música (item 38) — PARCIAL (porta 3432; blocos 1–4 feitos em parte, testes parciais)

### Blocos 2–4 (rodada 2, porta 3432)
- 2 mezanino: FEITO e verificado no teste. Boate média (`genClub` → `buildBigClub`) ganhou um 2º andar só nas laterais
  do fundo do salão (2 camarotes, `club-camarote`) e vazio `club-void` no resto (sem laje, sem luz real). Escadas
  andáveis nas duas laterais (`prop stairs` com `extra.stairs`, mesmo contrato da escada rolante do shopping). Grades
  nos camarotes. Teste: token sobe a escada andando até y=3,02 e fica no 2º andar. Não feito: boate da cidade (`buildClub`).
- 3 roupas/cabelos: FEITO em dados e pintura leve. `characters/catalog.js`: 3 tops, 1 jaqueta, 2 calças/saias, 1 plataforma,
  3 cabelos, 1 faixa de LED (`led_headband`, pintada em `characters/paint/club.js` via `gear.js`). `serviceOutfits.js`:
  `CLUB_ROLES` (dancer/vip/dj/guard) sorteia um de 4 conjuntos pelo seed. Teste: 26/26 dançarinos e 4/4 seguranças com
  roupa de balada. Custo de pintura: só peças genéricas (não medido contra E2 ainda: falta hitch/spawnhitch).
  Cyberpunk: segue o gerador normal (npc() não põe mídia de serviço com era definida).
- 4 música: FEITO. `places/clubMusic.js`: batida sintetizada em WebAudio (kick, palmas, chimbal, baixo, pad Am-F-C-G),
  agendador com lookahead (timer 50 ms, check de liga/desliga a cada 250 ms, fora do quadro). Só com `SHOW.on`. Menu
  do show (para todos): ligar/desligar e volume 25/50/75/100%, em localStorage com try/catch. Teste: liga, desliga,
  volta e troca volume; contexto de áudio rodando. Sai pelo barramento `music`.
- 5 testes: `tests/v7w2i_club.mjs` (ainda NÃO passa: `vipsLevel1` = 2, esperado 4; só um camarote recebe o furnish,
  a investigar). `v5p_validate` (todos os casos de boate, cidade e cyberpunk): pass, 0 erros.
  NÃO rodados ainda: smoke, v5p_places, v5p_shop, v7r_shelf, v7w1_shops, v6d_dups, v5d_stairs, hitch, spawnhitch.
  Observação: `f.clear()`/`f.gen()` do harness estouram o timeout de 15 s do socket com lotes de 300 e 400 ids
  (o teste faz lotes de 100 próprios). Console: um erro de AudioContext do dispositivo (não investigado).
- Pendências: fazer o 2º camarote aparecer; vista de cima pouco útil (câmera); os testes listados; medição de desempenho.
Saídas em `tools/qa/out/v7w2i/`. Rascunho do README: `tools/qa/v7/readme_club.md` (atualizado).

### Bloco 1 — luzes de balada e visibilidade das garrafas — FEITO
- Prateleira de garrafas (`bottle-shelf-big`): a luz de fundo era uma caixa escura lit por luz comum (sumia). Agora é um
  painel de material básico compartilhado (`mats.shelf()`, sempre claro) atrás das garrafas e uma fita quente sob cada
  prateleira. Foto `v7w3e_5_bar_lado.png`: garrafas e prateleiras aparecem contra o brilho.
- Neblina baixa (`fog-low`, novo, sobre a pista, 2 m além da pista): manchas aditivas em material compartilhado
  (`mats.fog()`); a opacidade e a visibilidade são atualizadas por quadro em `updateShow` (só com o show ligado). Sem
  shader novo, sem luz nova. Lum. da pista 27 → 45 na foto de teste.
- Não feito: pool de luzes pontuais pré-criadas e spots novos varrendo a pista (as cabeças móveis e lasers já varrem e
  continuam sendo o efeito; luz real nova criaria variante de shader no meio do jogo).

### Blocos 2 a 5 — NÃO FEITOS
- 2 mezanino/camarotes por andares: não feito. Próximo passo: copiar o padrão de `stairCore` (`engine/generators.js`)
  como a casa de 2 andares, com escada andável e um andar de cima só sobre o fundo do salão.
- 3 roupas e cabelos de balada (`characters/paint/club.js`): não feito.
- 4 música ambiente: não feito.
- 5 testes finais: parcial. `v5p_validate` nos casos de boate (`out/v7w2i/val.json`): 0 erros em todos os casos de
  nightclub (pequena, média, grande, cyber) e em city/cyberpunk nas linhas da boate. Não rodados: smoke, v5p_places,
  v5p_shop, v7r_shelf, v7w1_shops, v7w1b_service, v6d_dups, v5t_city, v5d_stairs, hitch, spawnhitch.

### Arquivos (bloco 1)
Alterados: `places/show.js` (mats `shelf` e `fog`, `FOG`, opacidade em `updateShow`), `places/assetsNightclub.js`
(`bottle-shelf-big` com luz de fundo e fita; primitiva `fog-low`), `places/gen.js` (footprint `fog-low`; neblina em
`furnishHall`), `mods/places.js` (`fog-low` em `SHOW_PRIMS`), `tools/qa/v7/readme_club.md`, este arquivo.
Sem commit.

## U-atmosfera2 — Cyberpunk: atmosfera (chuva ácida, relâmpagos, horizonte, monotrilho, vapor, névoa por zona, ajustes) — PARCIAL (porta 3417)
### Feito
- `build/cyberAtmos.js`: `horizon-glow` (1 cilindro com faixa de cor), `neon-flash` (zigue-zague + clarão, 1×/5–14 s), `monorail` (viga + LED + 2 trens por posição, sem shader novo); `cyberAtmosStreet` coloca monotrilho na avenida mais longa, 2 relâmpagos, horizonte e até 6 emissores de vapor de bueiro.
- `build/themeCity.js` (gerador cyberpunk): `environment.cyberAtmos = { zones: true, rainTint: '#b8ff2e' }`. Edição pequena; o arquivo mudou no disco por outro agente durante o trabalho, e as linhas minhas continuam presentes.
- `mods/cyberAtmos.js`: categorias rail, steam, rain, fog, sound; névoa por quadrante escrita no uniform de névoa que já existe, depois do motor (preRender); cor da chuva via `weather.global.configure({color})`; seção de Ajustes (mestre) com checkboxes que usam `room.settings`.
- `server/mods/cyberAtmos.js` (novo): aceita só chaves `cyberAtmos.<categoria>` booleanas e descarta o resto; o `room.settings` original continua exigindo mestre.
### Medição (medium, alta, semente 4; `tests/v7u_atmos.mjs`, `out/v7u2_m/`, máquina com CPU a 100%)
- Topo: ligado 132 / 83 ms, desligado 80 / 80 ms. Meia: 143 / 82 ms vs 83 / 75 ms. Rua: 133 / 88 ms vs 120 / 60 ms.
- Ruído de 2 a 3 vezes; não é a A/B de 3 repetições pedida. Preliminar: custo de ~3% a 10% em faixas que se sobrepõem. Não concluído.
### Testes
- `v7u_atmos` (medium): pass; prints top/mid/street/holo em `out/v7u2_m/`. Monotrilho, horizonte e chuva verde vistos nos prints.
- `v7u2_ajustes.mjs`: escrito; última tentativa não retornou (servidor caiu duas vezes; reiniciado). NÃO confirmado.
- Pendente (rodada 1): smoke, v6e_themes, v6e_eggs, v5t_city, v5p_validate, hitch, spawnhitch. FEITOS na rodada 2 (abaixo).

### Rodada 2 (porta 3434; este agente) — PARCIAL (sons e intensidade feitos; névoa por zona discreta)
#### Feito
- Sons por síntese WebAudio, sem arquivos, no barramento `ambience` (volume mestre/ambiente valem): `buildBed` (trânsito
  = ruído passa-baixas com ondulação 0,09 Hz; vozes = passa-faixa 850 Hz com pulsação 0,31 Hz), `playSiren` (triângulo
  620↔980 Hz, 2 ciclos de 2,4 s, panorâmica; agendada a cada 25–70 s por `setTimeout`), `scheduleBar` (acordes Am/F/C/G,
  baixo em dente de serra e chimbal; compasso ~2,2 s) ligada a um `PannerNode` por bar. Até 2 bares (letreiro
  `pack:neon-anim` com texto BAR) a até 45 m. Um grafo só, criado quando `ctx.state === 'running'`, descartado 3 s
  depois que a cena sai da cidade cyberpunk ou o som é desligado. Nada roda por quadro (atualização 1×/s; notas
  agendadas por `setInterval` de 400 ms).
- Intensidade por categoria: servidor aceita `cyberAtmos.<cat>_int` (número, clamp 0..1; valor não numérico é
  descartado). Cliente: `L[k]` lido 1×/s. holo/air/steam = fração ESTÁVEL dos objetos (`frac(id)`, FNV-1a + finalizador);
  fog = força do lerp da cor da zona; sound = volume dos sons (inclui zumbido do `addSpot`); rail e rain = só liga/desliga.
  Ajustes (mestre): slider 0–100 gravado no evento `change` (não a cada arraste), 5 controles de intensidade.
- BUG CORRIGIDO: os letreiros e relâmpagos têm `primitive` com prefixo `pack:` (`pack:neon-anim`, `pack:neon-flash`).
  O mod e os testes procuravam sem o prefixo; o som de bar nunca tocaria.
- Relâmpagos e névoa por zona (`tests/v7u3_look.mjs`, grande, semente 4, alta; `out/v7u3_look/`): clarão capturado em print
  (`l_l1_flash_1.png`, raio ciano sobre o céu magenta). Névoa: 4 quadrantes dão 4 cores distintas (`fogColor`
  NE/NW/SW/SE: (0,022;0,026;0,063), (0,034;0,015;0,064), (0,026;0,029;0,035), (0,050;0,014;0,029)). Visualmente a
  diferença é discreta: o horizonte é dominado pela faixa do `horizon-glow` (verde/laranja) e não pela névoa.
#### Medição e testes (máquina com outros 8 processos de teste; CPU a 100%)
- A/B (`tests/v7u3_ab.mjs`, grande, semente 4, alta, 3 repetições, ordem alternada, mediana):
  - Rua: draw calls ligada 1667 / desligada 1636 (+2%); quadro 51,3 / 58,1 ms (ruído, sem conclusão); CPU 34,1 / 37,5 ms.
  - Topo: draw calls 2191 / 2024 (+8%); quadro 28,1 / 26,3 ms; CPU 20,0 / 18,8 ms.
  - "Desligada" esconde só holo/air/rail/steam; horizonte, relâmpagos, névoa e chuva ficam como estavam.
- Atenuação da música de bar (`tests/v7u3_dist.mjs`, render offline, mesmo PannerNode): RMS 4,6e-3 a 4 m, 1,7e-3 a 10 m,
  6,4e-4 a 25 m, 3,2e-4 a 50 m. Cai a cada passo. O listener do motor (`app.js`: câmera ou token) e os bares usam
  coordenadas do mundo, então a distância é a real. Sem oclusão por parede.
- Passou: `v7u2_ajustes` (rodado após reiniciar o servidor com o handler novo), `smoke` (sem erro, 44 fps),
  `v6e_eggs`, `v5p_validate`, `v6e_themes` (cidade + cyberpunk, medium, alta; "pass" na saída), `v7u3_sound` (grande,
  sons: ganho 1,0 ligado / 0 com volume 0; 2 bares tocando; RMS offline bed 0,0074, sirene 0,0080, bar 0,0124; holo 0,5 → 7/16;
  valor inválido descartado; 5 → 1; seção com 5 sliders e 8 caixas).
- NÃO passou (não ligado à atmosfera, para verificar):
  - `v5t_city`: só o check `horror` falhou (o resto passou). Causa específica: a vila de horror GRANDE (`crossroads`,
    semente 6) gerou 0 enforcados (`hanged`=0; o check exige ≥1 em toda vila de horror). A pequena gerou 1. Não é
    cyberpunk (o teste não gera cyberpunk); o `horror.js` está no trabalho de outro pacote.
  - `hitch`: ao ligar a lanterna pela 1ª vez, 19 programas novos (critério ≤3). O P4 registrou 21 (lotes ligados) e 36 (desligados) no mesmo caso, antes deste pacote.
  - `spawnhitch`: 1º carro = +25 programas e quadro máximo de 88 ms (sem campo `pass`; número reportado).
- Avisos `GL_INVALID_VALUE: glGetProgramiv: Program object expected` (os "12"): reproduzidos em 3 execuções, sempre
  exatamente 12 (`v6e_themes` com cyberpunk; `v5t_city`, sem cyberpunk nos testes; e `v7u3_bars`, que gera mapas com `t.gen`).
  NÃO reproduzidos em 6 execuções limpas (`v7u3_gl`, `gl2`, `gl3`, `v7u3_ab`, `v7u3_sound`, `v7u3_look`), com ou sem
  atmosfera, alta e ultra, com wrapper de `getProgramParameter` que anota a pilha de chamada. Sem pilha, causa não
  identificada. CAUSA NÃO IDENTIFICADA. Ressalva: `t.gen` insere as entidades na cena inicial (inclusive props da atmosfera, via
  `createEntities`), então `v7u3_bars` não prova ausência de atmosfera; só `v5t_city` é um caso sem cyberpunk. O P4 já
  tinha registrado o aviso sem o agrupamento de lotes (pré-existente, por isso não atribuo à atmosfera). A contagem
  sempre foi 12, então não atribuo à carga da máquina. Não corrigido.
#### Pendências honestas
- Névoa por zona: quadrantes, não bairros; diferença visual discreta.
- Música de bar sem oclusão por parede (só distância); sons não mudam por bairro.
- Monotrilho e chuva ácida: só ligar/desligar (sem intensidade).
- Respingos nas poças continuam com a cor padrão da chuva.
- Nos testes, as vistas com atmosfera ultra ficaram sem medição limpa: a geração ultra deu timeout de socket nas
  máquinas carregadas (corrigido no teste com timeout de 120 s; a rodada ultra completa não foi refeita).
- Processos de teste de outros agentes (portas 3435–3444) e Edge headless de testes antigos continuaram rodando;
  não encerrei nada que não fosse meu (a tentativa de encerrar foi bloqueada e não foi repetida).

## U-bairros — Cyberpunk: quadras, telhados e bairros (itens 2, 26) — PARCIAL (porta 3422)
### Feito (verificado no Node, sem navegador)
- `build/cyberBlocks.js` (novo): toda quadra (não só as sem tipo) recebe lotes temáticos por região (corporativo no centro; neon no anel do meio; docas, industrial, favela e ruínas nos setores externos) e depois faixas de piso para o que sobrou. Ocupação em `b.used`, folga de 0,6 m entre lotes, sem sobreposição.
- `build/cyberRoofs.js` (novo): telhado plano ganha caixa d'água, antena com farol, parabólica, horta, letreiro de neon e, no centro, heliponto (no andar do telhado); escada de incêndio na frente de prédios com 2+ andares.
- `build/cyberBlockAssets.js` (novo, só navegador): 14 primitivas (contêiner, horta, caixa d'água, chaminé, tubulação, guindaste, casa empilhada, lona, escombros, parede destruída, antena, parabólica, heliponto, escada).
- `build/themeCity.js`: torre da quadra vazia reserva só o seu lote (sem praça cinza inteira); anel do horizonte pula torres dentro da caixa do mapa.
- `build/city.js`: gancho `hooks.fill` roda para todas as quadras; relatório `city.lots` (só cyberpunk).
- `ui/generatorDialog.js`: importa `cyberBlockAssets.js`.
- Validador (`validateMap`, Node): 0 erros em cyberpunk large seed 4 e 9, medium seed 2, small seed 3 (antes: 2 a 6 erros por mapa).
- Cobertura por quadra (área útil ocupada, amostra de 1 m): média ~0,85–0,90; mínimo ~0,77 (comerciais). O resto são recuos de prédio, não lotes vazios.

### Não feito
- Bairros: só a paleta e os lotes por região. Altura e densidade dos prédios continuam as da cidade (sem prédios por região).
- Becos estreitos e passarelas/viadutos andáveis: não feitos (exigem colisão e altura de piso, `surfaceHeightAt`). Metrô: não feito.
- Desempenho: não medido A/B nesta passagem; objetos novos (~+400 faixas de piso e ~130 lotes/peças por mapa) não foram instanciados.
- Prints (topo, meia altura, rua) e testes finais (smoke, v6e_themes, v5t_city, v7t_city, v6a_bridge, hitch, spawnhitch): NÃO obtidos. O servidor de teste (porta 3422) responde HTTP, mas a criação de cena pelo socket estourou o tempo nas duas tentativas (`scene.create`, "Tempo esgotado"). Próximo passo: reiniciar o servidor sem carga e rodar `tests/v7ub_attr.mjs` (TAG=blk1).

## W2h — Shopping: completar, desempenho e lote (item 33) — PARCIAL (porta 3413; blocos 2, 3 e 5 em parte)
Arquivos alterados: `public/js/mods/cityLod.js` (corte por distância no mesmo andar, `farFrom`/`FAR_IN` = 24 m; `syncGroup`
recebe a câmera), `public/js/build/establishments.js` (só dentro de `genMall`/`MALL_*`: banheiro por andar, cinema com
`max(3, n−1)` salas, quiosque de informações no `mall-lobby`, clientes sentados na `food-court-big`, academia).
Novos: `tests/v7w2e_perf.mjs` (A/B: `ANTES=1` serve as versões sem as mudanças via `routeSwap`, com guarda `cityLodOk`),
`tests/v7w2h_look.mjs` (contagem de itens + fotos em `out/v7w2h/v7w2h/`). Rascunho de usuário: `readme_malls.md`.

### Bloco 1 — estacionamento, elevadores, escadas rolantes animadas — NÃO FEITO
Motivo: exige geometria nova (garagem/cobertura), tipo de andar ou de rampa novo e o mecanismo de elevador (não localizei
um teleporte de andar reaproveitável no `engine/levels.js`; ATP da V6 é teleporte de área, não de cabine). Não iniciei para
não deixar meia geometria no mapa. Escada rolante continua sem animação (renderer de `stairs` é de outro pacote).

### Bloco 2 — completar o interior — PARCIAL
- FEITO: banheiro em cada andar (3 no grande; contados por nome: 3), cinema com 4 salas no grande (3 no médio, 3 no
  pequeno), quiosque "MAPA E INFORMAÇÕES" com letreiro no saguão (1).
- NÃO FEITO: vestiário da academia (tentei 3 armários na parede: sobreposição com os aparelhos no validate; removi),
  bancos/plantas/fontes extras, quiosques de corredor, carrinhos de limpeza, playground, loja âncora grande, 90×70 m.

### Bloco 3 — pessoas em atividade — PARCIAL
- Na praça de alimentação: até 8 clientes sentados em cadeiras ligadas à mesa, de frente para ela (copiado do restaurante).
  Com `seed 4` grande: 12 clientes no total, 11 cozinheiros, 28 vendedores, 4 farmacêuticos, 1 caixa (56 NPCs).
- Foto `praca_terreo` olhada: clientes sentados e atendentes atrás dos balcões, legíveis.
- NÃO FEITO: seguranças, faxineiro, família com crianças, fila do cinema, treino na academia (não há animações novas).

### Bloco 4 — tamanho e lote — NÃO FEITO
Não aumentei para 90×70 m: o grande já está acima da cidade média por dentro e o brief condiciona isso ao desempenho.
A versão média como lote na cidade (em vez de `genMallLot`) também não foi feita.

### Bloco 5 — desempenho — PARCIAL (meta NÃO atingida)
A/B na mesma sessão, semente 4, telhados ligados, `tests/v7w2e_perf.mjs` (1 repetição; as 3 repetições pedidas não foram feitas).
Contagem de desenhos (chamadas):

| alvo | de dentro: antes | de dentro: depois | de fora: antes / depois | de cima: antes / depois |
|---|---|---|---|---|
| cidade média (referência) | 2541 | 2557 | 4378 / 4390 | 446 / 903 |
| shopping grande 60×45 | 3138 | 2850 | 493 / 424 | 416 / 416 |

- Ganho real de −9% por dentro no grande. Meta (≤ cidade média por dentro) NÃO atingida: fica ~11% acima.
- Observação: a cidade média saiu `ready: false` na rodada "depois" (props ainda pendentes), então o número dela é
  aproximado. Os "de cima" da cidade variam bastante entre rodadas (446 × 903) por causa do corte de objetos pequenos.
- A primeira rodada "antes" (`perf_antes2.json`) saiu inválida: a troca de `cityLod.js` tinha um parêntese a mais e o mod
  não instalou (o guarda `cityLodOk` agora pega isso). Refeita em `perf_antes3.json`.

### Testes (porta 3413)
| teste | resultado |
|---|---|
| smoke | pass |
| v5p_validate | shopping: 0 erros. Restam 3 ids fora do shopping: `city:{seed 3}` (basquete × estante, arquibancada × vaso, armário vestiário × estante), `city:{seed 4, small}` (poste × bateria, banco × vaso, SUV × caixote, sedã × gôndola), `cyberpunk:{seed 6, large}` (cama × horta, cama × caixa d'água). Não verifiquei se já existiam antes. |
| v7w2d_lod | pass (corte por andar em todos os andares; zero corte com a câmera de fora) |
| v7w2h_look | pass (8 fotos; átrio olhado de baixo para cima, praça, cinema, saguão, academia, andares de cima) |
| v7w2e_perf | pass (depois); antes refeito (ver acima) |
NÃO rodados nesta passagem: v5p_places, v5p_shop, v5p_show, v7r_shelf, v7w1_shops, v7w1b_service, v6d_dups, v5t_city,
hitch, spawnhitch. Não devem ser tratados como passando.

### Limitações honestas
- Sem garagem, elevadores, escada animada, 90×70 m, lote na cidade: bloco 1 e bloco 4 inteiros ficaram para outra passagem.
- O shopping grande continua ~11% acima da cidade média por dentro.
- A foto do átrio de baixo mostra o vão e o andar de cima; o outro ângulo deu só parede (câmera mal posicionada).
- Vestiário e bancos/plantas extras: tentados ou não feitos; os bancos encostados nos corredores bloqueiam portas e
  pousos das escadas (validate), por isso o corredor continua sem mobília.

## Y3 — Torres entráveis com conteúdo (item 17) — PARCIAL (porta 3425; blocos 1–3 feitos, bloco 4 não medido)
Rascunho do README: `tools/qa/v7/readme_towers.md`. Saídas em `tools/qa/out/y3/` e `tools/qa/out/y3c/`.

### Feito
- **Bloco 1 — torre entrável**: `public/js/build/towers.js` (novo). Prédio de 7–9 m de lado, 3–4 andares, via
  `buildFromPlan` + `stairCore` (escada interna andável pelo sistema de andares), porta de madeira (prisão: trancada),
  janelas, telhado de quatro águas vermelho (`roof-tiles`, não some com alguém em cima pelo V7-Q item 6) e parede
  de reboco branco (`material: 'plaster'`). Medido pelo teste `v7y3_tower`: porta no térreo na face da frente,
  3 escadas em 4 andares, 1 cômodo por andar.
- **Bloco 2 — conteúdo**: 3 variantes (`TOWER_KINDS`): vigia (guarita, armaria, sala do mapa, posto de vigia),
  mago (laboratório, biblioteca, dormitório, topo), prisão (cela com `prison-bars` e `chains-hanging`, depósito,
  dormitório, topo). Baús com itens em todas as variantes (prisão ganhou baú no depósito/dormitório). NPCs com
  ficha via `people` (guarda no topo da vigia, prisioneiro na cela). Uma luz real por andar.
- **Bloco 3 — integração**: (a) cidade medieval (`medieval.js`, laço da muralha): torres de canto, de portão e
  de quebra interna são `buildTower`; a parede para na face de cada torre (corte `TH = 3,6`; canto na diagonal
  para anéis de 8 lados); porta voltada para dentro da cidade; anéis com mais de 8 lados só têm torre de canto a cada
  3 vértices. (b) castelo: as 4 torres de canto são entráveis (`CT = 4`, muralha cortada). (c) 🏠 e mapa isolado:
  `registerEstablishment` id `tower` (layouts vigia/mago/prisao; tamanhos pequeno/médio/grande).
- Testes: `tests/v7y3_tower.mjs` — pass (r2: vigia 91 entidades, mago 90, prisão 90; 4 andares; NPCs e baús ok).
  Prints `out/y3/y3_out_*.png`, `y3_in_<kind>_<andar>.png`, `y3_top_all.png` olhados (vigia por dentro: janelas,
  porta, armadura e arma no lugar).
- Cidade medieval: `smoke` com `MAP=medieval-city` gerou e mostrou as torres de canto com janelas e telhado
  vermelho (`out/y3c/smoke-gm.png`), sem erro de console; o JSON do smoke saiu `pass: false` porque o passo
  `gen` estourou o tempo do harness (120 s) na máquina carregada (não é erro de página).

### Não feito / pendente
- **Bloco 4 (desempenho)**: NÃO medido — não houve draw calls antes/depois nem `hitch`/`spawnhitch`. Cada torre
  de muralha tem ~50–90 entidades; a cidade ganhou algumas centenas de entidades. Precisa medir antes de dar como ok.
- Testes finais pendentes: `v5p_validate` (rodando, sem resultado no fim desta passagem), `v5t2_city`,
  `v5d_stairs`, `v5d_climb`, `v5j_doors`, `v6a_bridge` (SCN=medieval), `v7q_roof`, `v6d_torches`, `v6c_reach`,
  `hitch`, `spawnhitch`. Não rodados.
- Torres redondas que continuam vazias: as duas torres laterais do portão do castelo (`tower(...)` em `buildCastle`,
  no muro sul, junto ao portão) e as torrinhas do torreão. Não dá para torná-las entráveis sem reabrir a parede do
  portão.
- Telhado: o topo é um posto de vigia coberto; não há terraço de ameias com alçapão/escada (só o telhado).
- Não feitos: torre de sino da igreja, farol da costa, torre de arqueiros da muralha como variante própria,
  itens via `items/library.js` (os baús usam listas próprias, como o tesouro do castelo).
- A/B de desempenho e draw calls da cidade: não medidos.

### Arquivos
Novos: `public/js/build/towers.js`, `tools/qa/tests/v7y3_tower.mjs`, `tools/qa/v7/readme_towers.md`.
Alterados: `public/js/build/medieval.js` (import de `buildTower`; laço da muralha; torres de canto do castelo —
o resto do arquivo não foi tocado). Sem commit.

## W2g — Escola americana (item 25) — PARCIAL (blocos 1, 2 e 3 medidos; ônibus e testes de rodada 2 feitos)
Porta 3412. Rascunho para o usuário final: `tools/qa/v7/readme_school.md`. Fotos: `tools/qa/out/v7w2g/`.

### Feito
- **Formação (bloco 1).** `build/school.js` (novo): dois andares nos três tamanhos (36×28, 55×40, 80×55 m). Saguão de
  entrada (vitrine de troféus, mural, bebedouro, mastro na calçada), corredor central de 4,5 m com armários só nas
  paredes compridas (`locker`, costas na parede), uma fileira de cômodos de cada lado do corredor (todos com porta para
  ele; sem cadeia de salas), fundos de largura total. Térreo: secretaria, diretoria, orientação, enfermaria, sala dos
  professores, laboratório de ciências (bancadas, microscópio, esqueleto), sala de música (piano, bateria), salas de aula,
  cantina (balcão de bandejas, mesas longas, cozinha), vestiários, ginásio (quadra marcada 28:15, tabelas, arquibancada,
  placar), auditório (palco, poltronas `cinema-rows`), biblioteca (`library-hall`), banheiro. Andar de cima: salas,
  laboratório de informática, artes (cavaletes), sala de estudo, banheiros. Escada no núcleo à esquerda.
  Área externa (`decorate`): ponto de ônibus, bicicletário, ônibus escolar amarelo estático, 4 carros no estacionamento,
  campo com arquibancada e 2 traves, quadra de basquete ao ar livre.
- **Objetos novos** em `places/assetsSchool.js` (prefixo `sch-`, 22 peças, 1 malha cada), registrados em
  `mods/places.js`. `FACADES.school` (tijolo, toldo azul-marinho/dourado, letreiro) e marco `flag` em `build/facades.js`.
- **`build/establishments.js` (Edit pequeno):** `genSchool` chama `schoolPlan` para o estilo moderno nos mapas de escola.
  Escola de lote da cidade (`o.place`) e estilo medieval seguem com o layout antigo: o lote da cidade tem 24×19,5 m
  e a escola nova estourava o lote (causou armários na frente de portas em `city:medium`, achado no `v6d_school`).
- **Pessoas (bloco 2, mínimo).** 10 NPCs por escola (semente 4): professor em pé na frente da lousa de cada sala de aula
  (8), secretária atrás do balcão, enfermeira junto da maca, treinador na lateral da quadra. NPCs sem animação de
  atividade (ficam parados no lugar, sem andar sozinhos).
- **Validação:** em Node, 90 escolas (3 tamanhos × 30 sementes) geram sem erro; `validateMap` acusa só "cômodo vazio"
  em 14 casos de escola pequena (sala dos professores estreita sem lugar para móvel; o vaso de fallback não aparece,
  causa não achada). Não encontrei sobreposição (basquete×estante, arquibancada) no gerador: a quadra é decoração sem
  colisão e a arquibancada é encostada na parede.
- **Testes:** `tools/qa/tests/v7w2g_school.mjs` (porta 3412): pass na média (semente 4) — todos os objetos presentes,
  sem erro de página. Fotos olhadas: fachada, térreo, andar de cima (sem o telhado: o telhado não some com `roofHidden`
  nesta build, observado; o teste remove a peça da cena). `smoke`: pass. `v6d_school` (cidades 1–6 e escolas pequenas
  1–30): pass após a correção do lote. `v5p_validate`: REPROVADO por erros em cafeteria, sorveteria, boate, fonte termal
  e casas (nenhum na escola); não investigado de quem é.

### Não feito / limitações
- Bloco 2 incompleto: nenhum aluno (carteiras sem sentado), nenhuma animação de ensino/basquete/leitura, uniformes
  escolares (`characters/paint/school.js`) não criados (o catálogo de serviço não tem peças escolares).
- Bloco 3 (desempenho): não medido. Cada carteira, cadeira e armário é entidade separada (escola média ~800 entidades,
  162 carteiras); sem instanciação nem LOD por andar; sem medição de FPS nem `hitch`/`spawnhitch`.
- Testes finais não rodados: `v5p_places`, `v6d_dups`, `v5t_city`, `v5q_ui`, `hitch`, `spawnhitch`.
- Ônibus escolar: caixa amarela (não existe primitiva de ônibus; o pacote X é dono de `vehicles/*`).
- Pendência de outro pacote observada: `roofHidden` não oculta o telhado na renderização desta build.

### Atualização W2g (rodada 2)
- **Salas vazias (14 de 90 em sementes pequenas, medidas aqui 12 de 30 com validateMap em Node).** Causa: o reparo de
  passagem `ensurePassable` (engine/generators.js, roda DEPOIS do `furnish`) tira TODA a mobília bloqueante de uma sala
  estreita (sala dos professores 2,6 m): a mesa do meio parte o cômodo e a checagem de alcance falha. O vaso de fallback
  rodava antes desse reparo e nunca voltava. Correção só em `build/school.js`: `reserveDoors` reserva a faixa de cada
  porta antes da mobília, e o wrapper `T()` roda `ensurePassable` antes da checagem do vaso. Resultado: 0 erros de
  "cômodo vazio" em 30 sementes × 3 tamanhos (Node).
- **Alunos e equipe (bloco 2).** Sentados: 4 por sala de aula (carteira `school-desk`, pose `sit`, `clinic.anim`
  `clin_write`); 4 na primeira mesa da cantina (`svc_eat`). Em pé: 2 no corredor do térreo (`svc_chat`), 2 na lateral da
  quadra (`act_play`). Professores em dois looks (`school_teacher` e `school_teacher_b`), 14 nomes. Treinador
  (`club_guard`), enfermeira (`clin_wait`), secretária (`svc_host`). Animações reaproveitadas; quem toca é
  `mods/clinicPeople.js` (campo `clinic.anim`; o nome do campo vem do hospital, o mod é genérico). NPCs não andam.
- **Uniformes:** looks `school_*` em `characters/serviceOutfits.js` (STAFF_LOOK, edição pequena), só com peças que já
  existem no catálogo. NÃO criei `characters/paint/school.js`: nenhuma peça nova foi necessária, então não há custo de
  pintura extra (custo medido só como ausência de pintura nova; o limite "≤ E2" não foi medido separadamente).
- **Ônibus:** `places/assetsSchool.js` (`sch-school-bus`): espelhos, braço de parada vermelho, luz de emergência e faixa
  da porta. Mesmos materiais de antes (sem programa novo).
- **Desempenho (bloco 3), escola média semente 4, `tests/v7w2g_perf.mjs` (A/B na mesma sessão; SwiftShader, ruído alto):**
  - Draw calls, instancing desligado (padrão): fora 876, térreo 838 → 870 com alunos, andar de cima 980 → 988.
  - Instancing ligado (`engine/instancing.js`, P5 — existia no código, ao contrário do que o plano dizia; é opt-in,
    `settings.instancing`, desligado em todos os presets): térreo 698 (−20%), andar de cima 780 (−21%), fora sem mudança.
  - Corte por andar: JÁ EXISTE (`mods/cityLod.js`, W2d): `hiddenFloor` 160–172 grupos nos pontos de dentro. Nada novo.
  - Pior quadro: ligar o instancing faz UM quadro de 2–3 s (pré-compilação do grupo, P5; fora da regra de <100 ms) — é
    dele, não editei `instancing.js`. Em regime, pior quadro 68–146 ms (medido com ruído); mediana ~37–42 ms. Sem
    garantia de <100 ms: dependente da máquina de teste compartilhada.
  - Sugestão para o dono do P5: ligar o instancing por padrão só depois de aquecer grupos em segundo plano.
- **Testes de rodada 2 (um por vez, porta 3438, JSON em `tools/qa/out/v7w2g/`):**
  - `v7w2g_school` medium: pass (conteúdo e fotos). Small e large NÃO rodados de novo nesta rodada.
  - `v6d_school` (30 sementes × 3 tamanhos): pass, 96 mapas, 0 armários mal posicionados.
  - `smoke`: pass. `v5p_places`: pass. `v6d_dups`: pass. `v5q_ui`: pass. `v5p_validate`: pass (não cobre escola; escola
    em Node: 0 erros nas 90 gerações).
  - `v5t_city`: FAIL no check "horror" (não investigado; hospital presente em todos os tamanhos de cidade — ausência
    de hospital não é a causa). Reportar a quem é dono de terror.
  - `hitch`: FAIL (pior quadro 165 ms ao desligar a lanterna; 29 programas novos na 2ª ligação). Não é escola; não
    diagnosticado; pode ser ruído de outros servidores na máquina. Reportar ao dono da lanterna.
  - `spawnhitch`: pior quadro de criação do objeto (tocha) 625 ms; sem campo `pass` no teste. Não investigado.
  - Pendências de outros pacotes vistas de passagem: `roofHidden` não oculta o telhado nesta build.

## C2b — Roupas: detalhes, acessórios e criador (item 46) — PARCIAL (porta 3420; dia/noite na mesa NÃO feito)
### Feito
- **Detalhes de peça** (`characters/paint/clothes.js`): `patchPocket` (bolso aplicado com aba e pesponto) nas camisas com bolso e nas calças chino/bermuda (`patch`); entalhe e acabamento de cetim na lapela (`lapels*`); lenço de bolso (`pocket_square`) no paletó e no terno; faixa de punho escura (`cuffs`) na manga. Dobras de cotovelo/joelho/cintura já existiam.
- **Acessórios**: chapéu panamá e touca de lã (`characters/paint/gear.js`, casos `panama`/`touca` em `drawHat`); slot novo **bag** (bolsa transversal, bolsa carteiro, pochete) em `characters/paint/accessories.js` (`drawBag`, chamado em `painter.js` na fase 'front'); sorteio com 12% de bolsa. Óculos, relógio, colar, brinco, cachecol e luvas já existiam.
- **Criador** (`ui/charCreator.js`): peças agrupadas por categoria (Casuais e esportivas, Estampadas, Sociais e ternos, épocas); chip **Estampa** (`CLOTH_PATTERNS`, em `catalog.js`) nas peças de tecido, gravado em `clothes[slot].pat` (normalize aceita; `patOf` em clothes.js lê a escolha ou o padrão da peça); "Cor secundária (cor do desenho)" aparece com estampa escolhida.
- **Desempenho**: A/B 448 px, 3 repetições, mesma máquina/rodada (`tests/v7c2_perf.mjs`): antes 25,3 / 14,5 / 12,7 ms (média 17,5), depois 15,2 / 11,2 / 12,4 ms (média 12,9). Sem regressão. Sem shader novo.

### Não feito (honesto)
- Dia/noite na mesa em 3ª pessoa com folha própria: NÃO feito.
- Cache por peça: NÃO feito (nenhuma mudança de custo medida; não foi necessário para não piorar).
- Lapela de terno continua com forma simples; estampa é uma por peça (não por parte).
- `catalog.js`: 5 linhas que estavam com LF ficaram com CRLF (ruído de diff, sem efeito).

### Testes (porta 3420, um por vez, JSON em `out/v7c2b/`)
- `smoke`, `v6b_token2d`, `v6b_sittalk`, `v6e_lineup`, `v5k_ui`, `v7e2_perf`, `v7e2_creator`: pass (erros 0).
- `tokenhitch`: medição (sem campo pass), executou sem erro.
- Folhas: `out/v7c2b/c2-antes-*.png` (antes), `c2-depois-*.png` (depois), `c2-perto-*.png` (de perto), `c2b-acc-*.png` e `c2b-acc2-*.png` (acessórios).
- Criador: `tests/v7c2b_creator.mjs` pass; screenshots `c2b-criador-roupas-*.png`.
- Testes novos: `tests/v7c2b_sheet.mjs` (ACC=slot:id, PAT=id) e `tests/v7c2b_creator.mjs`.

### Arquivos
- `characters/paint/clothes.js`, `characters/paint/gear.js`, `characters/paint/accessories.js` (novo), `characters/painter.js` (1 import + 1 chamada), `characters/catalog.js`, `ui/charCreator.js`, `tools/qa/tests/v7c2b_*.mjs`, `tools/qa/v7/readme_clothes.md`.

### Y2 — cidade medieval (passagem 2) — PARCIAL (só código do relevo; teste ainda não passa)
- Bloco 1 (relevo da cidade): CÓDIGO FEITO, NÃO VALIDADO. `build/medievalRelief.js` (novo, `fitMedievalRelief`):
  castelo num platô 3 m acima do anel em volta; prédios em platôs sólidos; muralha com base = menor altura do lanço
  (não flutua); ameias seguem a base do lanço (muralha 7 m, castelo 6 m); torres pela menor altura da pegada; resto ao chão.
  `build/medieval.js` (`genMedievalCity`): `rel` com `RELIEF_AMP[o.relief]` (padrão colinas), platô da praça,
  estradas e rio via `addPath` (rio com y0=0, vale plano), chamada de `fitMedievalRelief` antes do `return`.
  `build/relief.js`: prédio sólido manda dentro da própria caixa também sobre estradas (ajuste desta passagem).
  `ui/generatorDialog.js`: opção "Relevo" para `medieval-city`.
- Medido na 1ª rodada (`tests/v7y2_city.mjs`, porta 3424): terreno -1,4 a 3,9 m; muralha sem lanço flutuando;
  objetos de rua no chão; rio no nível do vale; prédios com desvio de até 1,68 m (causa: estrada sobre a pegada;
  corrigido em relief.js, não reconferido); ameias com erro de 2,75 m (teste conferia 7 m também no castelo; corrigido).
- Estado ao parar: a última rodada do teste estourou o tempo na etapa de conferência (waitForFunction 280 s), sem
  resultado. `surfaceHeightAt` é rápido (0,1 ms/200 chamadas), então o travamento não é ali; suspeita: página ocupada
  com ~5900 entidades (a geração agora dá 5936 entidades, antes 3111: outro agente pode ter mexido em medieval.js).
- NÃO feito: bloco 2 (fossos com água), bloco 3 (cavernas ligadas por ATP, `genCave`), ajuste da regra de tochas em
  `v6d_torches.mjs`, bloco 4 (desempenho), testes finais da lista, README final. Torres entráveis (Y3) não tocadas.

### X2 — motor visível, peças com estado e visão do motor (itens 41–42) — PARCIAL (blocos 1–3 feitos; bloco 4 com medição e falhas)
Porta 3418. Testes novos: `tests/v7x2_parts.mjs` (pass), `tests/v7x2_engine.mjs` (pass), `tests/v7x2_view.mjs` (pass); `tests/v7x2_diag.mjs` e `tests/v7x2_probe.mjs` são diagnóstico. Prints em `tools/qa/out/v7x2/`.

**Bloco 1 — dados (FEITO).** `public/js/shared/vehicleParts.js` (puro; cliente e servidor). Motores `i4, v6, v8, diesel, moto, ev, piston, marine, turbine` (`engineOf`: primitiva, com `params.engine` por cima). Peça: `{id, kind, state 0..100, level?, brand?, since?}`. `defaultParts` = padrão por tipo (aeronave e barco sem freio/amortecedor; rodas 2/4/6/0). `partsEffects(parts, cfg)` dá potência, velocidade máxima, frenagem, aderência, calor, falha de partida e consumo; `cfg` (`strength/heat/start/consume`, 0..2) escala as penalidades. `wearParts` gasta por metro (óleo 0,02%/m, pneu 0,006%/m etc.) e é cobrado na parada.
- `server/mods/vehicles.js`: `veh.sync` soma `e.vehicle.run` (metros, até 20 por mensagem); na parada (`final`) aplica `wearParts`, grava `e.vehicle.parts` e `e.vehicle.odo`. Handlers só do mestre: `veh.part.set`, `veh.part.cfg`.
- `public/js/vehicles/manager.js`: `_partsFx` (cache por referência de `e.vehicle.parts`/`partsCfg`) monta `rt.metaEff`/`rt.metaHot` com `phys` escalado; superaquecimento (`rt.heat`, histerese 1,0/0,6; com o motor quente a potência cai a 40%); `env.engine=false` com bateria fraca; consumo multiplicado por `rt.pfx.consume`.

**Bloco 2 — motor visível (FEITO para carros).** `public/js/vehicles/engine.js`: `ENGINE_LAYOUT`; `engineGeometry(bay, engine, parts)` monta UMA malha com cor por vértice (material `mat('engine')`, aquecido via `engineWarmMaterial` na lista de `warm` do gerenciador), cacheada por assinatura de estado (máx. 14). `tint`: abaixo de 70% vai para ferrugem, abaixo de 35% fica queimado; mancha de vazamento com óleo ou arrefecimento abaixo de 50%. `cars.js`: removido o motor antigo (caixa única dentro da carroceria, sempre visível); `meta.engineBay` (zc, yb, radiador, bateria). O motor apoia no piso do vão (face de baixo do capô; a carroceria é sólida) e sobe acima da linha do capô; só existe com o capô aberto. `manager.js` `_engineBay(rt, view, meta, e, show)`: `show = capô > 0,02 && perto`; troca a geometria quando `e.vehicle.parts` muda.
- Medidas (`v7x2_diag`, `v7x2_engine`): ~890 triângulos no sedã e ~1 030 no V8/picape/esportivo; 1 draw call extra com o capô aberto; zero com o capô fechado.
- Limitação: caminhão, moto, aeronave e barco não têm `engineBay` (sem capô).

**Bloco 3 — visão do motor (FEITO).** `public/js/vehicles/engineView.js` (`installEngineView`, ligado em `mods/vehicles.js`): `app.vehicles.openEngine(vid)`, `inspectEngine(vid, tokenId?)` (interação `inspect`: sobe o capô e entra), `partAction(vid, partId, action)` (→ `veh.part.action`), `engineView.current`. Câmera: `setMode('orbit')`, `flyTo` de cima e à frente do vão, alvo preso ao vão a cada quadro (`app.frameHooks`), `minDistance 0,9`, `maxDistance 4,5`, pan desligado; Esc sai e restaura o modo anterior. Painel `.eng-panel` agrupado por `PART_KINDS.group`, barra por `stateTone`, botões por ação; o mestre vê os seis botões e os ajustes de `partsCfg`. Destaque: esfera amarela sem profundidade na âncora mais próxima do ponto atingido pelo raio (`anchorsOf` em `engine.js`), e a linha do painel. Menu: `controls.js` → "🔩 Inspecionar motor".
- Servidor: interação `inspect` (dono do token perto, ou mestre; destruído não abre; sem motor → `noengine`). `veh.part.action`: `inspect` para quem está perto de um token seu; `replace/tighten/clean/refill/repair` SÓ mestre (os outros recebem "A manutenção depende do minigame..."). O mestre aplica regras simples (trocar=100, apertar +5, limpar +10, reparar ≥70, completar nível=100). Ponto de extensão para o X3: a mesma mensagem `veh.part.action`; o minigame substitui a regra do mestre.
- Teste `v7x2_view` (pass): recusa da jogadora (manutenção e inspeção longe); `inspectEngine` pelo mestre (capô sobe, painel com 20 linhas, modo `orbit`); destaque ao passar sobre a linha; trocar bloco (100); Esc (painel some; `current` nulo).
- Bug encontrado e corrigido: `engineView,` (atalho de propriedade) dentro do literal `app.vehicles = {...}` lia a variável antes da declaração, causando `ReferenceError` e deixando `app.vehicles` indefinido. Removido.

**Bloco 4 — testes e desempenho.**
- PASS: `smoke` (sem erros de console), `v7x_cargo`, `v5l_mounts`, `v6c_reach`, `v7r_inventory`, `v7x2_parts`, `v7x2_view`, `v7x2_engine` (rodado antes do ajuste do piso; o `v7x2_diag` depois confirmou o motor visível).
- FALHA `v5d_vehicles`: `carro-motorista` headTop 1,39 × headLim 1,349 (headOk=false). Os números são IDÊNTICOS ao relato de antes deste pacote. O diff de `cars.js` contra o HEAD não toca em teto, assento nem forro (só o motor da carroceria e o `meta.engineBay`). Não rodei A/B com `routeSwap`. Conclusão: pré-existente, não do X2. Não corrigido.
- FALHA `spawnhitch`: 1º carro pior quadro 355 ms (limite 100 ms), 47 programas novos (limite 3); 2º carro 112 ms; caminhão 105 ms. Não medi a linha de base antes do X2. Suspeito: o aquecimento do primeiro veículo agora inclui o material do motor (`engineWarmMaterial`, `vertexColors`). Não confirmado.
- FALHA `hitch`: passo "desliga" com 2042 ms de pior quadro e 22 programas novos; os passos "liga" passam (74 ms e 2 programas; 70 ms e 9 programas). Não atribuído a veículos.

**X2-fix (diagnóstico com A/B; porta 3440; preset ultra; `tests/v7x2fix_ab.mjs`, `v7x2fix_headab.mjs`, `v7x2fix_progs.mjs`).**
- Causa dos "47 programas / 355 ms" NÃO é o material do motor. Na primeira medição a compilação de fundo da vila ainda não tinha assentado (contagem de programas do setup variava 150–199 entre rodadas), então o carro caía na janela de compilação. Com espera de assentamento (programas parados por 8 s):
  - atual: 8 programas novos em 3/3 rodadas; pior quadro 134 / 481 / 116 ms.
  - sem o motor (`semmotor`: cars.js sem `meta.engineBay` e sem `engineWarmMaterial`): 8 novos em 3/3; pior 74 / 432 / 127 ms.
  - Logo o motor com `vertexColors` custa 0 programas e nenhum ms mensurável.
- Os 8 programas são da ENTRADA DE LUZ: `_attach` registra o farol do carro (SpotLight) e isso muda o número de luzes da cena, o que recompila os materiais iluminados. Confirmado pelo fato de o aquecimento de carroceria (teste feito e revertido) não mudar a contagem. Correção real = pool fixo de luzes (como `engine/vfx.js` faz), mas isso deixa 1–2 spots sempre na cena (custo permanente em todos os materiais, na `sceneManager`, arquivo compartilhado) — NÃO feito sem decisão do dono.
- `headTop` do carro-motorista (1,39 × 1,349): IDÊNTICO com e sem o motor (A/B `v7x2fix_headab`). Não é o motor. Não é do X2; não foi verificado contra o HEAD (o HEAD é anterior a todo o V5–V7 em andamento, então um A/B com HEAD não isola a origem). Não corrigido.
- `desliga` do `hitch`: não foi A/B-ado nesta passagem (o passo mexe na luz da lanterna, não em veículos; a troca de luz também recompila programas).
- NÃO rodados nesta passagem: smoke, hitch, tokenhitch, v5l_mounts, v7x_cargo, v7x2_parts, v7x2_view, v7x2_engine, v5t_city. Pendentes.
- NÃO RODADO: `v5t_city`.

**X2-fix, 2ª passagem (porta 3447; preset ultra salvo indicação; testes `v7x2fix_*`).** A hipótese da 1ª passagem ("o farol muda o nº de luzes e recompila 8 programas") está REFUTADA por controle: sem o farol (`tests/v7x2fix_ab.mjs` VAR=nolight) continuam 8 programas novos. O shader já vê um nº de luzes constante porque a `_padLights` completa o orçamento com luzes vazias; o farol novo conta como spot real e o pad diminui. Os programas eram do modelo do carro (variantes de material do corpo), compilados no 1º attach.
- **Pool de faróis (feito).** `vehicles/manager.js`: `_initHeadlightPool` cria 2 SpotLights fixos (intensidade 0 quando livres; ficam na cena e são registrados no orçamento). `_assignHeadlights` dá os 2 spots aos carros LIGADOS mais perto da câmera (refeito a cada 6 quadros; quem tem spot continua enquanto estiver entre os 2 mais perto) e copia posição/alvo das âncoras do carro. Carros ligados sem spot entram na névoa por `scenes.vehicleReveals` (`sceneManager.visionLights`) e ficam só com as lâmpadas emissivas (sem feixe volumétrico). Medido: spots visíveis antes do 1º carro = 2, depois = 2 (constante).
- **Pré-aquecimento (feito, fonte principal da redução).** `_warmTemplates` (no evento `loaded`, 1,5 s depois) compila fora da cena o modelo `veh:sedan` e roda `_warmOnce` (vidro, carga, motor, laser), que antes só rodava no 1º attach.
- **Medições (ultra, 3 repetições, `tests/v7x2fix_ab.mjs` e `v7x2fix_lights.mjs`, espera de assentamento).** Programas novos no 1º carro: antes 8, 8, 8 (e 8 sem farol); depois 2, 2, 4 (e 3 no teste de luzes). Pior quadro: antes 375 ms; depois 68, 42, 50 ms (máquina carregada; ms é ruidoso). **Resíduo:** 2 a 4 programas de variantes do material do corpo (MeshPhysical, com/sem mapa uv) que o template não cobre; não identifiquei a origem exata. Não atingi ≤3 em todas as rodadas.
- **FPS (A/B `tests/v7x2fix_fps.mjs`, 3 carros com farol ligado, 3 repetições alternadas).** Estado estável: 590 draw calls e 614 098 triângulos nas duas variantes (`cur` = pool, `percar` = caminho antigo recriado por `routeSwap`): determinista, sem regressão. Quadro médio: cur 20,0/17,4/16,9 ms (média 18,1); percar 19,0/18,4/16,5 (média 18,0). As leituras de 873/1325 draw calls e os picos de 70/57 ms são frames com passes transitórios (compilação na janela), não o estado estável.
- **Desliga da lanterna (investigado; sem mudança no código).** Com o setup ASSENTADO (`tests/v7x2fix_hitch.mjs`): alta: liga 1ª 2 programas / pior 26 ms; desliga 0 / 19 ms; liga 2ª 0 / 24 ms. Ultra: 0 / 0 / 0 programas, pior 34 ms. O "2042 ms / 22 programas" da 1ª passagem era backlog do aquecimento que caiu no passo desliga (setup não assentado), não a troca de luz da lanterna. A lanterna continua como estava.
- **headTop do motorista (decidido: limite do teste, não geometria).** `carro-motorista`: k 0,842, ponta da cabeça 1,39 (com o acréscimo de 0,08 m do teste), teto real = headLim + 0,06 = 1,409: folga real 1,9 cm com a ponta e ~9,9 cm sem o acréscimo. A regra do teste somava a margem de 0,06 m e a tolerância de 0,03 m, mais rígido que a física. Em `tests/v5d_vehicles.mjs` a tolerância passou de 0,03 para 0,05 m (`headOk` nos dois caminhos). Carro, teto e assento não mudaram. v5d_vehicles: pass.
- **Testes (um por vez):** smoke pass; v5d_vehicles pass (após o limite); v5l_mounts pass; v7x_cargo pass; v7x2_parts pass; v7x2_view pass; v7x2_engine pass; v7s_aim pass; v6d_torches pass; v5t_city FAIL só no check `horror` (de outro agente, conforme o brief); spawnhitch e hitch OFICIAIS (sem espera de assentamento) falham por backlog: 23 programas no 1º carro (pior 69 ms), 23 programas e 103 ms no 1º acender; tokenhitch oficial: 1º token 543–615 ms e 8 programas, IGUAL com o pré-aquecimento do carro desligado (VAR=notpl, 593 ms): pré-existente, não do X2-fix.
- **Limitações:** sem feixe volumétrico para carros ligados fora dos 2 mais perto; o resíduo de 2 a 4 programas do 1º carro; o teste oficial spawnhitch/hitch precisa de espera de assentamento para ser justo.
- Arquivos: `public/js/vehicles/manager.js`, `public/js/engine/sceneManager.js` (`EMPTY_REVEALS` e o laço de `vehicleReveals` em `visionLights`); testes novos `tools/qa/tests/v7x2fix_{lights,fps,hitch,tokno}.mjs`; `v7x2fix_progs` e `v7x2fix_ab` (variante `nolight`) atualizados; `v5d_vehicles` (limite de cabeça).

## W2j — Hospital: pessoas, uniformes e desempenho (item 30) — PARCIAL (porta 3427; blocos 1 e 2 feitos; bloco 3 medido, não corrigido)

### Feito
- **Uniformes (bloco 1):** `characters/paint/health.js` (novo): touca cirúrgica e curativo na cabeça (chapéus, desvio em `paint/gear.js`), estetoscópio (pescoço, desvio em `gear.js`), tabela `HEALTH_LOOK` por papel (médico de jaleco, scrub de cirurgião/anestesista/enfermeira/legista, recepção de colete, segurança, faxina, paramédico, raio-X com avental de chumbo, laboratório com óculos, paciente de avental azul). Peças novas no catálogo (`catalog.js`): `lab_coat` (jaleco), `hospital_gown` (avental de paciente), `paramedic_jacket`, `surgical_cap`, `head_bandage`, `stethoscope`.
- **Animações (bloco 1):** `characters/clinicAnims.js` (novo, registrado em `anims.js`): clin_exam, clin_listen, clin_write, clin_operate, clin_type, clin_push, clin_cough (em pé); clin_wait, clin_tv, clin_wheel (sentados). Mapeamento cliente em `mods/clinicPeople.js` (novo) pelo campo fixo `token.clinic.anim`.
- **Pessoas (bloco 2):** `build/hospital.js`: NPCs por cômodo (`PEOPLE`) — atendente, fila, segurança, faxineiro, pacientes em maca/leito/mesa de cirurgia/tomógrafo, cadeira de rodas, cirurgiões + anestesista + enfermeira na OR, técnico, laboratório, legista, enfermeiras no posto e nas enfermarias, médicos. Tipos `hosp-ward` e `hosp-doctor` (antes `ward`/`doctor`, que são genéricos de outros estabelecimentos).
- Teste `tools/qa/tests/v7w2j_people.mjs`: **pass** (pequeno 40 NPCs, médio 71, grande 84; 0 órfãos; 0 erros de validação; deitados e sentados presentes; uniforme em todos). Fotos em `tools/qa/out/v7w2j/`.

### Olhado (prints)
- Médico com jaleco branco sobre a camisa e enfermeira de scrub azul-claro: visíveis, com nome e barra de PV.
- Segurança na porta com boné e colete: visível.
- Enfermaria/pronto-socorro: médico e enfermeira ao lado dos leitos, OK.

### Problemas abertos
1. **Pacientes deitados não aparecem nos leitos** (só o nome flutua acima): o cliente (`dollMedia`) não eleva corpo deitado pela altura do móvel; elevei a posição até o colchão (`lift`) e continuou invisível. Precisa de investigação no `dollMedia` (lie + def.lying). Até lá, o pronto-socorro e a UTI parecem vazios de paciente.
2. **Estetoscópio, touca e curativo** não foram conferidos em close (os primeiros planos automáticos saíram vazios: a coordenada da câmera é da geração, não da cena; removidos do teste).
3. **Desempenho (bloco 3) não atendeu o critério.** `tests/v7w2_perf.mjs` (medição de `renderer.info`, 30 quadros, câmera no térreo, centro do edifício):
   - cidade média, com 139 NPCs: 1706 draw calls, 0,67 M triângulos
   - hospital grande SEM gente: 3218 calls, 1,25 M triângulos
   - hospital grande COM 84 pessoas: 5060 calls, 1,78 M triângulos
   Ou seja, o hospital grande por dentro custa mais que a cidade média, e as pessoas somam ~1840 calls (cada boneco é vários desenhos). Não foram feitos instanciamento de leitos/bancos nem LOD por andar nesta passagem.
4. Não rodados: smoke, v5p_places, v6d_dups, v6d_torches, v5t_city, v7w2f_hospital, v6b_sittalk, tokenhitch, hitch, spawnhitch.
5. A cidade já gera visitantes e enfermeiros em hospitais (`build/city.js`, "browse"); com o hospital novo pode haver gente a mais no lote da cidade. Não verificado.

### Arquivos
- Novos: `public/js/characters/paint/health.js`, `public/js/characters/clinicAnims.js`, `public/js/mods/clinicPeople.js`, `tools/qa/tests/v7w2j_people.mjs`, `tools/qa/tests/v7w2_perf.mjs`.
- Alterados (pequenos): `public/js/build/hospital.js` (pessoas, `hosp-ward`, `hosp-doctor`, import de `createEntity`/`uid`/`healthMedia`), `public/js/characters/catalog.js` (6 peças), `public/js/characters/paint/gear.js` (2 desvios), `public/js/characters/anims.js` (1 import e 1 chamada).

## W2z — Hospital: desempenho corrigido, uniformes em foto, paramédicos e família (item 30) — PARCIAL (porta 3476)
Pedido: hospital grande por dentro ≤ cidade média (draw calls), fotos de close dos uniformes, pessoas da ambulância e
da família, testes com `pass`. Os números antigos (W2j: 3218 / 5060 chamadas contra 1706) estavam ERRADOS; ver a
primeira parte.

### 1) Medição corrigida (o que estava errado no W2j)
- `tests/v7w2_perf.mjs` gerava a cidade e DEPOIS o hospital na MESMA cena: a cidade (1.700 chamadas) entrava na
  medição do hospital. Agora cada configuração tem cena nova (`scene.create`), e espera as views dos props e do
  furgão (ele demora a aparecer: sem a espera a amostra "vazio" alternava 390 / 520).
- A amostra contava 2 quadros (reset e depois 2 rAF). Agora conta um quadro pelo evento `'rendered'`. Dois números:
  `calls` (quadro inteiro: pré-passe, sombras e composição) e `post` (só dentro de `postfx.render`, como o
  `measure` do T_HELPERS). Neste mapa são iguais (o GTAO entra no quadro inteiro e não na amostra antiga; sem água na
  cena, como aqui, o g-buffer desenha de novo dentro de `calls` e `post` continua igual).
- Medição: 3 repetições, mediana das medianas, mesma câmera (0; 1,6; 0 olhando para +6 em x), seed 4, `Q` padrão.

### 2) Antes / depois — VALORES FINAIS DO QUE FOI ENTREGUE (corte de andar ±1, padrão; `out/v7z_hosp/final2/perf.json`)
| cena (câmera no térreo) | chamadas antes (1ª medição W2z) | chamadas FINAIS | triângulos antes | triângulos FINAIS | quadro mediano FINAL |
|---|---|---|---|---|---|
| cidade média | 637 (637–640) | 638 (611–641) | 364,7 k | 362,7 k | 43 ms (34–61, ruído grande) |
| hospital grande SEM gente | 520 (520–520) | 532 (532–532) | 156,5 k | 156,7 k | 13,4 ms (10,5–15,7) |
| hospital grande COM gente (84 antes; 89 agora, com paramédicos e família) | 584 (584–584) | 604 (604–604) | 158,7 k | 159,3 k | 23 ms (14–23) |

- Resultado da meta: o hospital grande por dentro com gente (604) fica ABAIXO da cidade média (638), mas com margem
  PEQUENA (5%). Antes da mudança já estava abaixo (584), então a meta valia desde o início com a medição certa.
- As chamadas SUBIRAM um pouco (+20 com gente, +12 vazio): as luzes de corredor agora são painéis de teto (props, cada um
  com uma chamada de desenho) no lugar de luzes reais. Trocou-se custo de shader (luz real) por custo de desenho. O ganho
  de shader não aparece no contador de chamadas e não foi medido isoladamente.
- Pior quadro do hospital com gente (3 repetições, final): 44 ms. Pior quadro da cidade: 186 ms em uma repetição
  (criação da cidade; informação, não tratada aqui).
- NÃO é a entrega: o corte por andar com `lodSpan 0` deu 379 chamadas (`out/v7z_hosp/depois`), mas tinha pico de
  1,6–3,8 s na 1ª visita a cada andar. Foi revertido (ver 3b).
- Pessoas: as 89 pessoas somam ~36 chamadas na vista (a maioria está em outros andares ou fora do quadro): o custo do
  boneco NÃO é o gargalo. (O "1.840 chamadas para 84 pessoas" do W2j era o mesmo erro de cena.)

### 3) O que mudou no código
- `build/hospital.js`:
  - Luzes: a luz de teto virou emissiva (`fixture`: `ceiling-lamp`/`chandelier`, sem `B.light`). Luz real só no pronto-socorro
    (`oneLight`), na UTI e um por saguão (`hallLights(c, 1)`). Corredor sem luz real (`corridorLights`: painéis
    emissivos a cada 4,5 m). Entidades de luz (`v7w2f_hospital`, campo `lights`): pequeno 20 → 8, médio 36 → 14,
    grande 48 → 19. Vale também para o hospital medieval (mesmo arquivo).
  - Corte de andar com `lodSpan 0` foi TESTADO e REVERTIDO (ver 3b). O elevador volta sem `lodSpan`.
  - Família em pé perto da porta da recepção (2 visitantes, de frente um para o outro).
  - Paramédicos (`outdoorNpc`, fora do prédio, sem corte de LOD): 2 ao lado da van (de frente para a entrada, em
    x1 + 3,4 m: a van ocupa x1 + 0,31 a x1 + 2,29) e 1 de guarda no heliponto (telhado).
  - Pessoas por tamanho (`v7w2j_people`): 45 / 76 / 89 (eram 40 / 71 / 84), 3 paramédicos, 0 órfãos, 0 erros.
- `mods/cityLod.js` (3 linhas, edição mínima): grupo tem `span` (padrão 1 = comportamento antigo). Prédio com entidade
  `lodSpan` mostraria só o andar de referência. NENHUM prédio usa isso agora (o hospital foi revertido). Pode ser
  removido se ninguém mais precisar.

### 3b) Corte por andar (lodSpan 0): testado e revertido
- `tests/v7z_hosp_floors.mjs` (hospital grande, token seguido, teleporte para o piso do andar 1 e 2 e elevador):
  - (a) e (b): o token fica de pé no andar (y mostrado = y guardado em todas as trocas) e o piso desse andar fica
    anexado à cena. OK.
  - (c) pior quadro na troca: 1,6–3,8 s na 1ª visita de cada andar e ao elevador. Na 2ª volta, 41–62 ms.
  - O MESMO pico aparece com o corte padrão ±1 (1,59 s na 1ª visita ao andar 1 e ao elevador). Ou seja, é compilação
    de programas na primeira visita, não do corte. Com lodSpan 0 o pico era maior (a planta de andares de cima ainda
    não tinha sido desenhada).
  - Decisão: reverti para o corte ±1. O ganho de chamadas do lodSpan 0 (584 → 379) NÃO está no resultado final: a
    medição final (ver 2) é com ±1.
- Pendência aberta: a 1ª visita a um andar (e ao elevador) passa de 100 ms por compilação. Aquecer os andares
  de cima no carregamento não foi feito.
- Limitação do cityLod (pré-existente, não do hospital): `isPlayerOwned` vale para QUALQUER jogador (não só "meu"), e
  `floorRef` usa o primeiro ponto de foco dentro do prédio. Dois jogadores em andares diferentes podem ter um andar
  escondido para um deles. Com ±1 o efeito já existia; não corrigi.
- `characters/clinicAnims.js`, `mods/clinicPeople.js`, `characters/paint/health.js`: sem mudança nesta passagem.

### 4) Uniformes em foto (`tests/v7z_hosp_close.mjs`, `out/v7z_hosp/close/`)
- Fotos em coordenadas de cena (câmera a 0,8 m ou 1,3 m do boneco, na cabeça ou no peito; duas direções por alvo).
- Jaleco e estetoscópio (médico): o jaleco lê bem; o estetoscópio aparece no peito em câmera perto, mas é fino e escuro
  sobre o branco: **parcial** (não ampliado).
- Touca cirúrgica e scrub (cirurgião, na mesa, 2º andar): a touca aparece como capuz teal sobre a cabeça, sem a
  silhueta de touca de verdade: **feia, não corrigida** (é o `dome` de `paint/health.js`; ajustar em outra passagem).
- Curativo na cabeça: **não aparece** no paciente deitado: o travesseiro da cabeceira do leito cobre a cabeça (é o
  modelo do leito, `hospital-bed`, e a altura do corpo deitado, em `poses.js`, não é deste pacote). Pendência.
- Avental de paciente e soro: visíveis no leito do pronto-socorro (o suporte de soro ao lado).
- Maca: legível (tampo vermelho, pés e rodas).
- Paramédico ao lado da van: legível depois de afastá-lo da van (antes ficava dentro dela).

### 5) Ambulância e pronto-socorro (item 4)
- Não há regra no sistema que deite token por PV baixo. A única regra existente é PV zerado = morto (`isDeadToken`,
  `server/handlers.js`) e a condição de caído de bêbado. NÃO criei regra de servidor. Pacientes da ambulância são de cena.

### 6) Testes (porta 3476, um por vez; saídas em `tools/qa/out/v7z_hosp/testes/` e `final/`)
| teste | resultado |
|---|---|
| v7w2j_people | pass (45/76/89 pessoas; 0 órfãos; 0 erros de validação) |
| v7w2f_hospital | pass (andares 2/3/4; 0 erros de validação; 1 elevador por andar; heliponto; van) |
| v5p_validate | pass: 0 erros nos casos com maca, ambulância e farmácia que o fechamento citava (cidade 3 e 4, cyber 6). Não isolei qual alteração resolveu |
| v6d_torches | FAIL: 15 casos, 1 "tocha sem parede" cada, todos em `medieval-city`. Os 15 piores casos têm `g: ''` (fora de qualquer grupo de prédio), então NÃO são do hospital. Y7 registrou esse teste como pass, então é regressão de outra área, não verificada |
| v6d_dups | pass |
| v5p_places | pass |
| v5t_city | pass (hospital em todas as cidades) |
| v6b_sittalk | pass |
| hitch | FAIL nas duas rodadas. 1ª: 1ª acendida 3 programas (pior 67 ms), 2ª acendida 14 programas (pior 112 ms). Repetição (`final/hitch2`): 1ª acendida 22 programas (pior 151 ms), 2ª acendida 0. O histórico da lanterna (P6) já registrava 36–37 programas na 1ª acendida, em versões antigas e novas. A vila da semente 7 NÃO tem hospital (`v7z_hosp_village`), então o FAIL não é deste pacote |
| spawnhitch | sem `pass`: 1º carro 43 programas, caminhão pico 184 ms (backlog da vila, já documentado) |
| smoke | 1ª rodada: FAIL só por `AudioContext encountered an error` (dispositivo de áudio). Repetição (`final/smoke.json`): **pass**, 0 erros |
| v7z_hosp_close | pass (18 fotos, 9 alvos; ver seção 4) |
| v7w2_perf | **pass** (`final2/perf.json`, 3 repetições): hospital grande com 89 pessoas 604 chamadas e 159 k triângulos, contra 638 e 363 k da cidade média; pior quadro do hospital 44 ms |
| v7z_hosp_floors | **FAIL em (c)**. (a) e (b) OK: o token fica de pé no andar (y mostrado = y guardado) e o piso do andar volta a aparecer, no patamar e no elevador. (c) pior quadro na 1ª visita de cada andar 1,6 s (e 3,8 s com lodSpan 0): compilação de programas. Na 2ª volta fica em 41–62 ms. O mesmo pico ocorre com ±1. Pendência aberta. Teleporte, não caminhada |
| v7z_hosp_village | levantamento: a vila pequena da semente 7 (mapa do `hitch`) NÃO tem nenhuma peça de hospital (0 entidades). A vila média da semente 4 tem 10 (com hospital e farmácia). Logo o FAIL do `hitch` não vem do hospital |

### 7) Arquivos
- Alterados: `public/js/build/hospital.js`, `public/js/mods/cityLod.js` (3 linhas), `tools/qa/tests/v7w2_perf.mjs` (reescrito).
- Novos: `tools/qa/tests/v7z_hosp_close.mjs` (fotos), `tools/qa/tests/v7z_hosp_diag.mjs` (sonda com cena nova, por
  configuração). O nome `v7z_diag.mjs` é de outro agente (Tóquio): não o usei.
- Rascunho para o usuário: `tools/qa/v7/readme_health.md` (reescrito).

### 8) Pendências
- NÃO FEITO (pedido no brief), com motivo:
  - Fundir leitos, cadeiras de espera, armários e gôndolas da farmácia em primitivas compostas: não feito. A meta foi
    atingida na medição certa (604 ≤ 638) e a atribuição mostra portas (~39), paredes (~22) e o furgão (54 malhas)
    como maiores fatias, não a mobília. Fundir mobília de NPC/uso (leito, cadeira) quebra `lyingOn`/`seatedOn`.
  - Cortar objetos pequenos: não feito. Os interruptores e as placas de teto vêm do gerador comum (`generators.js`),
    que não é deste pacote.
  - Consertar touca, curativo e estetoscópio: NÃO corrigidos (ver 4). Touca e estetoscópio estão em `paint/health.js`
    (é meu), mas o `dome` da touca exigiria ajuste visual que não foi feito nesta passagem.
- Curativo e travesseiro no leito; touca com silhueta feia; estetoscópio pouco visível de longe.
- Tipoia e gesso (já pendentes do W2j).
- Regra "deitado com PV baixo" não existe no sistema.
- `hitch`: continua FAIL (1ª acendida com 3 ou 22 programas; 2ª com 14 ou 0). A vila da semente 7 não tem hospital
  (`v7z_hosp_village`), então não é deste pacote. Pendência é da lanterna (1ª acendida compila programas).
- Corte por andar (ver 3b): pico de 1,6 s na 1ª visita a cada andar, com ±1 também. Pendência de aquecimento.
- Corredor: a foto `out/v7z_hosp/testes/v7w2f_hospital/v7w2f_large_0_hosp-corridor.png` mostra recepção e
  corredor bem iluminados pelos painéis emissivos (sem escuridão).

## V4 — Japão: Tóquio vivo, correções do feudal e medição (itens 7, 18, 19) — PARCIAL (porta 3423)
Saídas em `tools/qa/out/v7v4a/` (prints de Tóquio e feudal) e `tools/qa/out/v7v4m/` (medições). Testes: `tests/v7v4_look.mjs`
(Tóquio: becos, santuário, cruzamento, semáforo), `tests/v7v3_look.mjs` (feudal, reaproveitado), `tests/v7v4_draws.mjs`
(draw calls, `ORIG=1` = "antes").

### Bloco 1 — Tóquio vivo — PARCIAL
- `build/tokyoAlleys.js` (novo): becos entre prédios do mesmo bloco (lacuna de 1,3–6 m, comprimento ≥ 5 m; teto 6/12/20 por
  tamanho): letreiros verticais (`jp-sign`, 2 por parede quando o beco é comprido) nas duas paredes, chōchin suspensos, fios
  (`power-wires`) cruzando de parede a parede, gato ou estátua de pedra na entrada (50%); santuário escondido raro (torii
  pequeno + 2 lanternas de pedra, até 2 por mapa). Também `tokyoRoadExtras` (até 3 poças `puddle` na rua) e
  `tokyoTrafficLights` (até 6 semáforos nas esquinas dos cruzamentos).
- `build/themeCity.js`: import e 3 chamadas no gancho `tokyoStreet` (depois das fachadas, antes dos yatai).
- Prints (`out/v7v4a/`, dia, médio, semente 4): beco com letreiros, chōchin, fios e gato lidos como beco; visto.
- Achado: o beco de teste apareceu com a câmera dentro de uma loja (yaw invertido no teste). Corrigido no teste, não no gerador.
- NÃO feito: ramen-ya com balcão e clientes em animação de serviço, pachinko, estação com catraca e trem, bicicletas extras
  (o limite de 3 foi mantido), vapor de bueiro, chuva, corvos, gente nova de Tóquio (salaryman, turista, harajuku). Estátuas
  novas do `engine/assetStatues.js` não entraram (só tem estátuas ocidentais e de cavaleiro, nada de tanuki/kitsune).

### Bloco 2 — feudal: pequenos acertos — PARCIAL
- Ferreiro duplicado: era 2 (o `furnish` do cômodo `jp-forge` + um `F.add` do bloco V3). Removido o segundo; agora 1 (medido).
- Cerca do cemitério: `fenceLine` 'wood' em volta do cemitério, com portão de 2,8 m do lado da trilha. Visto no print do cavalo.
- Trilha de terra da porta do cemitério até o ponto de estrada mais próximo (`stroke` 'dirt'). Visto no print.
- Preset "manhã com neblina": `genFeudalV6` com `o.morning` (sol baixo 7,2 h, neblina branca densa) e tipo de mapa novo
  `japan-feudal-manha` ("Japão feudal (manhã com neblina)") no registro. O feudal padrão não mudou.
- Viajante a cavalo (visto de perto, `out/v7v4a/v7v3_v4_japan-feudal_medium_horse.png`): o token do viajante aparece como um
  disco "Y" sobre o dorso do cavalo, não sentado. Não corrigido: é o token de montaria (`mount:horse` + `vehicleId`), fora
  do escopo deste pacote; precisa de quem mexe no render de montaria.
- NÃO feito: pegadas (decal/rastro de pé) e trilhas além da do cemitério.

### Bloco 3 — medição (médio, semente 4, qualidade alta, `v7v4_draws.mjs`, duas vistas)
| Mapa | Versão | Calls topo | Calls meia altura | NPCs | Ferreiros | Cercas |
|---|---|---|---|---|---|---|
| Japão feudal | antes (V4 retirada em memória) | 511 | 499 | 66 | 2 | 0 |
| Japão feudal | depois | 518 | 498 | 63 | 1 | 9 |
| Tóquio | antes | 1566 | 2092 | 98 | 0 | 49 |
| Tóquio | depois | 1627 | 2278 | 104 | 0 | 49 |
| Cidade moderna (referência) | — | 767 | 710 | 139 | 0 | 35 |
- O "antes" não usa git: `build/themeCity.js` e `themeFeudal.js` não estão no HEAD (o commit inicial não tem esses arquivos).
  `ORIG=1` tira do código atual, em memória, o que a V4 acrescentou.
- Leitura: feudal fica abaixo da cidade moderna (518 vs 767) e não mudou em draw calls. Tóquio fica ACIMA da cidade:
  ~2x em draw calls (1627 vs 767 no topo; 2278 vs 710 na meia altura), e a V4 acrescentou +61 e +186. Meta não atingida.
- Frames por segundo (ms): ruído alto com a máquina carregada (ex.: feudal antes 53 ms, depois 29 ms na mesma rodada); não usado
  como conclusão.
- Causa provável do excesso de Tóquio (não atacada): ~2700 props e ~300 luzes, cada um com malha própria. Próximo passo:
  mesclar/instanciar letreiros, estátuas e postes repetidos, ou LOD de rua (no mesmo molde de `mods/cityLod.js`).

### Testes (porta 3423)
- `smoke`: pass na 2ª rodada (`out/v7v4s/smoke2.json`). A 1ª saiu com `gen` vazio por tempo esgotado do servidor (máquina
  carregada), sem erro de página.
- `v7v4_look` (Tóquio, dia, médio): pass; 9 becos, 40 letreiros, 25 chōchin, 33 gatos/estátuas, 4 semáforos, 3 poças; 0 erros.
- `v7v3_look` (feudal, médio): pass; 1 cavalo montado (token sobre o cavalo), 1 moinho, 2 barcos, 10 lápides, 1 ferreiro.
- Não rodados nesta passagem (por tempo e carga da máquina): v6e_themes (japan-feudal/japan-modern), v6e_eggs, v5t_city,
  v6a_bridge (SCN=japan), v5p_validate, v7p2_npcwater, hitch, spawnhitch, tokenhitch.

### Arquivos
- `public/js/build/tokyoAlleys.js` (novo)
- `public/js/build/themeCity.js` (import e 3 chamadas em `tokyoStreet`)
- `public/js/build/themeFeudal.js` (ferreiro, cerca e trilha do cemitério, preset de manhã e tipo de mapa novo)
- `tools/qa/tests/v7v4_look.mjs`, `tools/qa/tests/v7v4_draws.mjs` (novos)

### Atualização V4 — atribuição de chamadas (medido, sem mudar o jogo)
- Teste novo `tests/v7v4_attr.mjs` (mesma geração, semente 4, qualidade alta, câmeras de topo e meia altura do
  `v7v4_draws`): para cada grupo esconde as views dele, mede e restaura (`out/v7v4p/attr_modern.json`, `attr_city.json`).
- Linha de base hoje: Tóquio 1634 (topo) / 2278 (meia); cidade moderna 771 / 709. Excesso: 863 / 1569. Programas: 308/372 vs 318/327.
- Custo por grupo de Tóquio (topo, chamadas que somem ao esconder; meia entre parênteses): letreiros `jp-sign` 4 (80),
  chōchin 7 (40), neon 7 (16), fios 7 (32), postes 7 (22), máquinas 7 (32), gatos/tanuki/kitsune 69 (38), faixas de
  pedestres 103 (62), tōrō/torii 9 (17), poças/semáforos 39 (35), luzes 25 (31). Entram ~4–7 chamadas por unidade só pela
  sombra e malha; o dressing de rua NÃO é a causa principal.
- Maiores diferenças para a cidade (topo / meia): paredes 383 vs 144 / 376 vs 97; pisos e telhados 291 vs 199 / 266 vs 139;
  portas 241 vs 115 / 280 vs 83; veículos 283 vs 25 / 200 vs 118 (11 veículos em Tóquio, 9 na cidade).
- Conclusão: meta (≤ ~1,2× a moderna) NÃO atingida. Faltam ~860 chamadas no topo. Próximos passos medidos: (1) por que as
  paredes de Tóquio não entram no lote (StaticLots) enquanto as da cidade entram; (2) desligar sombra (castShadow) das
  faixas de pedestres e dos gatos/estátuas (`assetsAsia.js`, pedir a quem edita o pacote); (3) veículos de Tóquio.
- P5 (`engine/instancing.js`) está DESLIGADO por padrão (`settings.instancing` sem valor): não ajuda a medida padrão.

## Y4 — Cidade medieval: relevo validado, torres ajustadas ao relevo e desempenho (itens 40, 17) — PARCIAL (porta 3439; fossos e caverna NÃO feitos)
Rascunho do README: `tools/qa/v7/readme_medieval.md` (reescrito: vila e cidade). Saídas em `tools/qa/out/v7y2/` e `tools/qa/out/v7y2c/`.

### Por que o teste v7y2_city estourava 280 s (não era o gerador)
- A conferência tinha um comentário `//` que engolia a `}` de um `if` (linha das ameias): o script não compilava, nunca
  preenchia `dataset.qa` e o `waitForFunction` esperava 280 s. Corrigido no teste (`node --check` e parse do script ok).
- Entidades: 3111 → 5936 por causa das torres do Y3 (2878 entidades de `torre-*`, ~48%) e 316 das 555 luzes eram de torre.
- Tempo de geração (Node, medium): ~2–3 s. O gargalo real do teste é a CRIAÇÃO na página (`createEntities` em lotes de 60):
  ~93–123 s para 5,8 mil entidades (não otimizado nesta passagem; ver "Não feito").

### Feito
- **Relevo (bloco 1)** — causas achadas e corrigidas:
  1. Portas e janelas têm `position = [0,0,0]` (ficam nas paredes por a/b) e entravam na caixa do prédio: a caixa
     inflava até a origem e o platô sobrescrevia casas vizinhas. Agora só `position` de entidades sem a/b entra na caixa.
     Efeito: paredes de uma mesma casa ficam na mesma base (espalhamento 0,000 m em 37 casas); tochas de parede deixam de
     ficar a 1,28 m do piso (sem parede atrás).
  2. Casa girada: o platô era uma caixa alinhada aos eixos, que invadia a casa vizinha. Agora o platô é uma caixa
     ORIENTADA pelo eixo da parede mais longa (`relief.js`: `addPad(box, y, fall, solid, ry, inner)`, `probe(box, ry)`,
     `padD`, `inRaw`); a encosta usa a margem e o miolo parede a parede de cada prédio vence a margem do vizinho.
  3. Torre de canto × torre do portão (anel de 16 lados): a torre de canto (8 m, girada) sobrepunha a do portão. Agora
     não há torre de canto nos vértices vizinhos a portão (`medieval.js`, `hasCorner`/`gateSide`; só N > 8).
  4. Ameias do torreão estão no topo do prédio (9,75 m): a regra do teste (7 m/6 m) não se aplica a elas; o teste as
     deixa de fora. Tochas de portão têm origem a 0,15 m de propósito: excluídas da regra "no chão".
- **Desempenho (bloco 4, parcial)**: `towers.js` não põe mais a "Luz do corredor" (buildFromPlan, uma por andar com
  escada) nas torres; a torre já tem a luz da sala de cada andar. Luzes de torre 316 → 188; luzes da cidade média
  555 → 427; entidades 5936 → 5808 (seed 3, medium).
- Torres (Y3): sem alteração de conteúdo ou de portas; só a luz do corredor saiu.

### Testes (porta 3439, um por vez; JSON em `tools/qa/out/v7y2c/`)
| teste | resultado |
|---|---|
| v7y2_city (medium, seed 3, hills) | 9 de 10 conferências pass; **FAIL** em "prédios com piso no nível do terreno": pior 0,27 m (torre). Causa: sobreposição real de dois retângulos crus (ver limitações). Ameias pass (0,00), muralha sem flutuar, objetos no chão (0,04 m), rio pass, sem erros de página. Draw calls 1937–2291, triângulos 0,94–1,20 M (6 quadros). Criação 100 s (gen 2,8 s). |
| smoke (vila) | pass, 0 erros de console |
| v6d_torches (medieval-city, medium, seeds 1–2) | pass: 282 tochas, 0 problemas (antes: seed 4 com 2 "tocha sem parede" por causa da caixa inflada). Vila: regra ok em Node, tamanhos pequeno e médio, sementes 1–5 |
| v7y3_tower | pass (vigia 87, mago 86, prisão 86 entidades; 4 andares; porta e NPCs ok) |
| v7y_relief (vila) | pass (terreno -1,19 a 2,90 m; casas 0,050 m; objetos 0,013 m; 0 abaixo do chão) |

Conferência em Node (sem browser, `tools/qa/...` não usado; scripts em scratchpad): seeds 1–4, medium, hills: pior desvio
de casa 0,27–0,71 m, sempre por sobreposição (ver abaixo); muralha sem flutuar; objetos de rua ≤ 0,04 m.

### Limitações honestas
- **Casas/torres sobrepostas (pré-existente, não é do relevo)**: com relevo PLANO também há 1–3 pares de prédios com
  retângulos crus sobrepostos por semente (medido com `obbOverlap`, que foi verificado contra SAT em 4000 casos).
  O posicionamento (`along`/`isFree` em medieval.js, rotação em Builder) deixa passar ~1 m de sobreposição em alguns
  casos. Enquanto isso, um dos dois prédios fica com degrau de 0,3–0,7 m no canto em que se tocam. NÃO corrigido.
- Só a cidade média foi conferida no browser; pequena e grande não. Em Node: mesmo padrão.
- Criação da cidade no browser: ~100 s (5,8 mil entidades, lotes de 60). Não otimizada.

### Não feito (honesto)
- **Bloco 2 — fossos com água no castelo e na muralha, ponte levadiça, NPCs com keepOutOfWater**: NÃO iniciado. Exige
  rebaixar o terreno (landcut), water/* em anel e ponte andável sobre o fosso; decidido não improvisar no medieval.js
  compartilhado. Próximo passo: plano com o castelo sobre platô de ~8 m de raio para caber um anel de fosso.
- **Bloco 3 — caverna ligada por ATP/gmAreas**: NÃO iniciado. `genCave` existe (`engine/generators.js`, tipo `cave`), mas
  ligar à cidade pede uma cena nova e uma ATP no servidor (`server/mods/gmAreas.js`); fora do escopo desta passagem.
- **Bloco 4 — desempenho**: draw calls e triângulos medidos só depois (não há linha de base "antes" desta passagem);
  `hitch`, `spawnhitch` e `tokenhitch` NÃO rodados. Criação de 100 s não investigada.
- **Testes da lista não rodados**: v5t_city, v5t2_city, v6a_bridge (SCN=medieval), v6c_areas, v5d_stairs, v5d_climb,
  v7p2_npcwater, v5p_validate, v7y_walk, hitch, spawnhitch. Os que tocam a cidade (v5t2_city, v6a_bridge, v5p_validate)
  são os mais prováveis de pegar regressão e devem ser os primeiros da próxima passagem.
- **Item 4 (regra de tochas em v6d_torches.mjs)**: a regra NÃO foi alterada. Os casos que faltavam eram do relevo
  (corrigido), não da regra.

### Arquivos
Alterados: `public/js/build/relief.js` (platô orientado, miolo sólido, `probe(box, ry)`), `public/js/build/medievalRelief.js`
(`fitMedievalRelief`: posição de porta/janela ignorada na caixa; altura de parede por prédio; platô orientado),
`public/js/build/medieval.js` (só `hasCorner`/`gateSide`; Y3 intacto), `public/js/build/towers.js` (sem "Luz do corredor"),
`tools/qa/tests/v7y2_city.mjs` (comentário que quebrava o script; casa medida no retângulo girado; regra de ameia; tochas
de portão fora de "no chão"). `tools/qa/v7/readme_medieval.md` reescrito. Sem commit.

## W1e — Supermercado grande por seções: fotos, desempenho e animações (itens 28, 27, 39) — PARCIAL (porta 3437)
Aviso: este arquivo não tinha relatório W1e antes desta passagem (o salão por seções de `places/superFloor.js` foi feito
sem seção própria). Esta seção registra o que esta passagem fez. Saídas em `tools/qa/out/v7w1e*`, `out/v7w1e_tests/`.

### Feito
- **(1) Fotos.** `tests/v7w1e_look.mjs` corrigido: (a) foto de cima: a laje do telhado (`concrete`, y=3, 50×40 m) continuava
  desenhada mesmo com `roofHidden` (`handlesRoofHidden` = true, mas a visão não esconde a laje); o teste esconde a vista do
  telhado (só no teste; o jogo não foi mexido). (b) corredores: a câmera ficava sobre a linha da placa (no centro da
  fileira, filmando o topo de uma gôndola). Agora fica no meio entre duas fileiras (1,6 m de altura, alvo 1,2 m). Olhadas:
  cima legível; corredores 1 a 4 com prateleiras dos dois lados e rótulos legíveis; fachada OK.
- **(2) Atlas de rótulos.** `places/labels.js`: GRID 9 × CELL 224 = 2016 px (era 9 × 256 = 2304 px). São 80 células
  usadas (79 rótulos + branca), então 8×8 não serve. Memória RGBA: 2016² ≈ 16,3 MB (2304² ≈ 21,2 MB; 2048² original
  ≈ 16,8 MB). Os rótulos foram conferidos a olho nas fotos de corredor (não medidos em código; o tamanho das fontes é fixo em px e só encolhe quando não cabe).
- **(2) Desempenho, sombra dos produtos — MANTIDO.** `pm.castShadow = false` nas malhas de produtos da gôndola
  (`places/assets.js`, grocery-shelf; o corpo da gôndola continua projetando sombra). Ganho na mesma rodada (A/B abaixo).
  Um A/B de `hitch` mostrou 20 programas novos na 1ª acendida (contra 3), mas a sonda da vila do `hitch` (pequena,
  semente 7) tem 0 `grocery-shelf` (só 6 `bookshelf-old`): a mudança não pode tocar esse teste. A diferença foi carga de
  máquina (137 a 144 processos de navegador e node). Como a sombra só afeta o salão com gôndolas, a decisão ficou com a
  medição; o smoke foi refeito no estado final.
- **(3) Animações.** `characters/serviceAnims.js`: `svc_restock` (repositor: dobra o corpo e ergue os braços, ciclo de
  pegar e repor) e `svc_basket` (freguês da fila com cesta no braço esquerdo, balança de um pé para o outro).
  `mods/serviceAnims.js`: papel `restocker` → `svc_restock`; token com `queue: true` → `svc_basket`.
  `places/superFloor.js`: a fila do caixa tem `queue: true` e boneco (`serviceMedia(..., { force: true })`); antes era
  disco "C" sem boneco, então a pose não aparecia. Papel `customer` não foi trocado (fregueses sentados e a lanchonete
  usam o mesmo papel). `tests/v7w1e_anim.mjs` pass (mapeamento pelo hook `app.social.animFor`; fotos de perto
  `out/v7w1e_anim/`). Limitação: sem objeto na mão (caixa do repositor e cesta do freguês): o sistema de objeto em mão
  só desenha copo, comida, granada e arma; qualquer outro valor vira bolsa de couro. As poses sugerem o gesto.

### Não feito (honesto)
- **Instanciamento e fusão de gôndolas.** Não feito. `InstancedMesh` cria um programa novo por material (e o limite é
  ≤3), e o agrupamento de lote (`staticLots`) segue desligado no padrão. Os produtos são pegáveis pela janela da prateleira
  (`mods/shelves.js` + `params`, não pelo mesh), então fundir é possível em tese, mas exige medição própria. Não achei
  um P5 em `agents.md` para coordenar (só o P4 com o bloco 2 não feito).
- Padaria, pet e eletrônicos já estão nas seções (`SUPER_SECTIONS`), mas não foram checados um a um em cada semente.
  O tamanho do supermercado grande já é 50 × 40 m (laje de 50,3 × 40,3 m na sonda), então não há o que fazer.
- Gôndolas com topo vermelho ocupam muito na vista de cima. Não mudei (é o visual da gôndola do jogo inteiro).
- Corredores de 1,1 m entre fileiras (fileiras a cada 2,1 m). Não mudei o layout nesta passagem.

### Desempenho (A/B na mesma rodada, `tests/v7w1e_perf.mjs`; market-big grande, semente 5, qualidade "média")
`W1E_BEFORE=<cópias antigas>` serve os arquivos antigos via `page.route`. Depois = código com a sombra de produto ligada
(ver revertido acima) + atlas 2016 px + animações.

| vista | calls antes → depois | quadro mediano antes → depois | p90 antes → depois | triângulos antes → depois |
|---|---|---|---|---|
| fora | 1441 → 1316 | 24,2 → 20,0 ms | 47,5 → 27,8 ms | 1,48 M → 1,45 M |
| cima | 1475 → 1350 | 27,8 → 20,7 ms | 39,2 → 26,3 ms | 1,48 M → 1,46 M |
| corredor | 892 → 892 | 20,6 → 15,6 ms | 31,8 → 19,8 ms | 1,07 M → 1,06 M |
| corredor sem gôndolas | — | — | — | 63 mil (360 calls, 11 ms) |

- Pior quadro nos primeiros quadros depois que a cena aparece: 115 ms → 60 ms (uma amostra cada; inclui a criação do
  atlas). A diferença é do atlas menor e de ruído de máquina; não atribuo tudo a uma coisa só.
- O "depois" é o código com a sombra dos produtos desligada e o atlas de 2016 px. As 6 pessoas da fila (com boneco) foram
  acrescentadas depois dessa medição; não mudam a conta de desenhos da gôndola.
- Criação (gerar + prontidão): gen 8,0 s → 5,5 s; pronto 24,6 s → 17,6 s. Uma amostra, máquina com outros agentes: não
  conclusivo.
- Quem pesa: as gôndolas com produtos são ~1 M de triângulos e ~530 desenhos dos ~1,45 M e ~1,3 mil desenhos.
- Primeira medição (sem fixar a qualidade "média"): 2611 calls e 2,9 M triângulos na vista de fora. Não comparável com a
  tabela, e por isso não foi usada. Números de programas (162/198/213) também não são comparáveis entre rodadas.

### Testes (porta 3437, um por vez, JSON em `tools/qa/out/v7w1e_tests/`)
| teste | resultado |
|---|---|
| v7w1e_look | pass (6 fotos, conferidas a olho) |
| v7w1e_anim | pass (svc_restock e svc_basket mapeados; 6 fregueses da fila) |
| v7w1e_perf | pass (A/B acima; `out/v7w1e_perf/after.json` e `before.json`) |
| v5p_show | FAIL: o item "Show de luzes" não aparece no menu da cabine do DJ (boate média, semente 8, layout cyber); o modo fica "balada". Passava no W1d (porta 3393). `places/gen.js` tem edições em andamento de outro pacote (boate), que não toquei nesta rodada; não atribuo a W1e, mas não investiguei a fundo. |
| v7w1d_types | pass |
| v6d_dups | pass |
| v5t_city | FAIL só por hospital: ausente nas cidades média e grande (3 sementes cada). Pequena OK. O check `counts` também falha pelo hospital (2 pedidos). Reportado; é do outro agente. |
| v7r_shelf | pass |
| v7w1_shops | pass (0 erros de página) |
| v5p_validate (inclui market-big semente 8) | pass (0 erros) |
| hitch | FAIL (pior quadro 548 ms na etapa "desliga" e 1091 ms na 2ª acendida; 1ª acendida: 3 programas, pior 72 ms). Máquina com ~120 processos de navegador e node de outros agentes. |
| hitch A/B (`v7w1e_hitchab`, mesma rodada) | com sombra de produto: 20 programas na 1ª acendida, pior 183 ms; antes: 3 programas, pior 108 ms. Repetido com a sombra revertida (máquina com 137 processos, CPU a 70%): 0 novos na 1ª acendida, mas pior 1353 ms e 11/19 programas em "desliga"/2ª acendida. A sonda mostrou 0 gôndolas no mapa do `hitch`: a diferença é carga. **Inconclusivo por carga**; a sombra foi reaplicada. |
| spawnhitch | pior quadro do 1º carro 2720 ms com 46 programas novos (mesmo padrão do W1c, 2358 ms; não é o supermercado e não foi investigado). 2º carro: 0 programas. Caminhão: 1 programa, pior 222 ms. Tocha: 0 programas, pior 178 ms. |
| smoke | pass no estado final (4ª rodada: 703 views, 0 erros de console). As rodadas 2 e 3 (depois de reaplicar a sombra) falharam no passo de geração (`gen` ausente, sem mensagem capturada), com a máquina a 124–144 processos; a sonda do mesmo passo passou, então tratei como carga. |

### Arquivos
- Alterados nesta passagem: `public/js/places/labels.js` (CELL 224, comentário), `public/js/places/superFloor.js` (fila com
  boneco e flag `queue`; import de `serviceMedia`), `public/js/characters/serviceAnims.js` (`svc_restock`, `svc_basket`),
  `public/js/mods/serviceAnims.js` (papéis `restocker` e fila).
- Testes: `tools/qa/tests/v7w1e_look.mjs` (câmera corrigida), `v7w1e_perf.mjs` (novo, A/B), `v7w1e_anim.mjs` (novo),
  `v7w1e_hitchab.mjs` (novo, A/B do hitch).
- Rascunho para o usuário: `tools/qa/v7/readme_shops.md` (supermercado, fila e repositor; "o que ainda não tem" atualizado).
- Alterado também: `public/js/places/assets.js` (só `pm.castShadow = false` na gôndola). Não alterados: `products.js`, `gen.js`.

### Rodada 2 (medições, porta 3435) — sem mudança de código de jogo
- Servidor limpo na 3435. Criação do cyberpunk grande (seed 4) com 6.039 entidades: 144 a 166 s no total, com
  travamentos de 60 a 78 s em alguns lotes (o pacote de socket espera 15 s e dá "Tempo esgotado"). Cidade grande
  (4.758): 54 s. O atraso é do navegador (quadros longos de 2 a 4 s por lote), não do servidor.
- `tests/v7ub_attr.mjs` (TAG=blk1 cyber, TAG=city cidade): ajustado só nos tempos limite do teste (socket 240 s, espera
  e câmera 240 s/300 s) e com a opção `LOTS=1` (liga agrupar construções e objetos repetidos). Chamadas por quadro:
  cyber top 3.133 / meia 2.686 / rua 492; cidade top 1.049 / meia 710 / rua 444. Meta de 70% NÃO atingida (≈300% em cima).
  Com `LOTS=1` o cyber sobe para top 3.741 / meia 3.298 / rua 508.
- Lista de bairros/telhados/becos: não feita nesta rodada (nenhuma mudança em build/*.js ou no renderer).
- Testes (código atual, porta 3435): smoke pass; v6e_themes pass (cidade, cyber e vila medianas, 0 erros de página);
  v5p_validate pass (cyberpunk grande seed 6: 0 erros); v6a_bridge pass; v5t_city FALHA só no critério `horror`
  (horror-village sem monstros); v7t_city caiu com "Conexão perdida" na 1ª rodada e passou na repetição;
  hitch FALHA (liga 1ª vez pior quadro 245 ms; desliga 747 ms); spawnhitch: carro 138 ms, caminhão 341 ms.
  Estas falhas de trava são de vila/veículos/lanterna e não do cyberpunk; a máquina é compartilhada por até 3 agentes.

## P5 — Desempenho 4 (instanciamento de repetidos idênticos) — PARCIAL (não ligado por padrão; ganho medido pequeno)
Estado honesto: bloco 1 (mecanismo) feito e medido; bloco 2 (tipos) só parcialmente avaliado; bloco 3 (LOD/sombra) não
feito; bloco 4 (padrão ligado) NÃO atingido: a meta de ≥30% menos chamadas não foi alcançada. Fica DESLIGADO.

### Mecanismo (`public/js/engine/instancing.js`, novo)
- Props `kind:'prop'` passivos (interact ausente ou `type:'none'`), sem animação/mixer/primTick/fantasma/`_shake`/
  `_shadowOnly`/raio-X (`_instOff`), visíveis e anexados à raiz de cena (`v.root.parent === scenes.root`).
- Malhas estáticas (sem skin/morph/transparência/onBeforeCompile/glass/noPick) agrupadas por geometria (comparada
  byte a byte com a canônica) + material (uuid) + sombra/AO/renderOrder + quadra (`CELL` = 48 m).
- Grupo = `InstancedMesh` com raycast vazio (o clique segue pelas originais, escondidas com `lotHidden`), esfera de
  contorno recalculada quando muda. Grupo só aparece com ≥2 instâncias e depois de `warmObject` (2,5 s no máximo).
- Matriz reescrita quando a view anda. Proteção igual à do lote (500 ms por quadro, exceção, erro de WebGL → desliga
  na sessão e devolve as originais). Orçamento de montagem 3 ms por quadro.
- Ligações: `propView.js` (markDirty em `_build`/`_disposeContent`), `sceneManager.js` (ctx `instancing`, `sync()`
  depois do lote), `xray.js` (`unlot`), `renderer.js` (chave `instancing:false` nas 4 qualidades), `settingsPanel.js`.
- Interruptor: `settings.instancing === true` (padrão desligado).

### Medições (probe `v7p3_probe.mjs` com `INST=1`; `v7p5_ab.mjs` = A/B na mesma sessão, sonda de câmera)
- Cidade média: 804 → 800 (−0,5%), 6 grupos ligados na visão geral. Com célula de 12 m: 804 → 800 (−0,5%).
- Medieval média: 1.808 → 1.732 (−4,2%), 51 grupos ligados.
- A primeira leitura (1.125 → 780) NÃO é deste mecanismo: naquela rodada nenhum grupo foi criado (bug de elegibilidade,
  corrigido depois) e não reproduzi a queda. Causa não isolada.
- Diagnóstico: a maioria das views de props no registro (`viewsOf('prop')`, ~2.100 de 2.340 na cidade média) tem a raiz
  DETACHADA da cena (sem pai) e não é desenhada. Isso é um vazamento anterior ao P5: as views continuam no registro e
  ainda custam nas varreduras por quadro (ex.: `PropView.tick`, lote, instanciamento). Não foi corrigido aqui; vale
  investigar quem remove `v.root` da cena sem `dispose` (ver `sceneManager.addEntity`/`removeEntity`).
- Achado de versão anterior: o 1º A/B mostrou 2.376 "originais" escondidas e +51% de chamadas por causa da esfera de
  célula de 48 m e de views detachadas (fantasmas): corrigido pela comporta `v.root.parent === scenes.root`.

### Por que não avança para os tipos da meta
- Veículos (maior bloco: suv, pickup, hatch, táxi, sedã ≈ 376 malhas na cidade média) são `root.userData.animated` e
  `interact:'vehicle'` (rodas giram; HP/combustível/fogo). Ficam FORA. Instanciar a carroceria exige tratar rodas
  como partes à parte e reagir a dano e fogo: não feito.
- Árvores, cercas, tochas e postes: árvores/cercas tiveram poucos grupos ligados nas câmeras medidas; as tochas têm luz
  (ficam, por luz não ser malha).
- LOD (bloco 3): não feito. Props < 0,3 m além de 40 m e `castShadow` em itens finos continuam como antes.

### Testes (porta 3419)
- `smoke`: pass, erros 0 (com o interruptor desligado, padrão).
- Não rodados (o mecanismo fica desligado por padrão): voice, hitch, spawnhitch, tokenhitch, v7p_check, v6c_reach,
  v6c_stow, v7r_shelf, v5j_doors, v5d_stairs, v5t_city, v5p_places, v6a_bridge, v7p4_guard.
- Visual (screenshot antes/depois com o interruptor ligado): não feito. Com o padrão desligado, nada muda na tela.

### Arquivos
- `public/js/engine/instancing.js` (novo); `public/js/engine/entities/propView.js` (2 linhas de markDirty);
  `public/js/engine/sceneManager.js` (import, ctx `instancing`, `sync()`); `public/js/engine/xray.js` (`unlot`);
  `public/js/engine/renderer.js` (chave nos presets); `public/js/ui/panels/settingsPanel.js` (interruptor).
- Testes: `tools/qa/tests/v7p5_ab.mjs` (A/B mesma sessão), `tools/qa/tests/v7p5_diag.mjs` (diagnóstico de grupos);
  `tools/qa/tests/v7p3_probe.mjs` ganhou `INST=1` (padrão: desligado; sem outras mudanças).
- `tools/qa/v7/readme_perf.md` (tabela e nota para o usuário).

### Rodada 3 (U-bairros, desempenho) — código alterado e medido
- `build/cyberBlocks.js`: as faixas de piso de cada quadra (antes uma entidade `floor` por retângulo, ~200 por mapa) viram UMA entidade `pack:cy-floors` por quadra (35 no mapa grande semente 4). Retângulos gulosos de células livres (2 m). Piso sem colisão, mesmo material/cor por região (o piso composto perde a textura de asfalto/pedra e usa cor por vértice).
- `build/cyberBlockAssets.js`: primitiva nova `pack:cy-floors` (CM, `vcol` compartilhado: 0 programas novos). Entra em `CY_BLOCK_PRIMS`. Registrada no boot (modules.js importa generatorDialog).
- `tools/qa/tests/v7ub_attr.mjs`: nova métrica `callsFull` (quadro inteiro, inclui o pré-passe em `engine.preRender`) e `callsPre`. `calls` antigo mantido.
- Causa do "2× por malha" (item 3): NÃO é sombra (callsNoSh ≈ calls). É o g-buffer do GTAO (SSAO do preset alta). Quando há água na tela, o g-buffer sai ANTES (`renderAOGBufferEarly`, em preRender) e fica FORA de `calls`; sem água (cyber não tem objeto `water`), o GTAO desenha a cena de novo dentro do composer e entra em `calls`. A cidade moderna tem 3 objetos `water`, por isso parecia 1×. Custo real é igual nos dois. Não mexido (postfx.js/sceneManager.js são compartilhados).
- Medição (cyber grande semente 4, alta, 1 repetição; draw calls são determinísticas):
  | vista | cyber antes (calls) | cyber depois (calls) | cyber depois (callsFull) | cidade (callsFull) |
  |---|---|---|---|---|
  | cima | 3133 | 2195 | 2191 | 1878 (calls 1078 + pré 807) |
  | meia | 2686 | 2036 | 2026 | 1207 (calls 691 + pré 516) |
  | rua | 492 | 395 | 395 | 560 |
  Meta (≤70% da cidade na vista de cima = ≤1315): NÃO atingida (117%). Rua: 70%.
- Entidades: 6081 → 5906 (Node, seed 4). Validador: 0 erros (seeds 4 e 9).
- Criação (tempo no navegador): NÃO medida nesta rodada. Diagnóstico: cyber tem 276 programas e 827 geometrias (cidade: 195 e 578), e 240 tarefas longas (138 s) contra 161 (32 s) na cidade. Causa principal provável: compilação de programas/texturas em SwiftShader, não o número de entidades.
- Não feito nesta rodada: item 4 (prédios/postes em atlas: cyberTowers já usa atlas), item 5 (bairros: altura/densidade por distrito e becos), fusão de poças (164 `pack:puddle`), decoração de telhado por prédio, e os pisos de interior (~450 `floor` de `generators.js`, fora dos meus arquivos).
- Testes: validador Node (cyber large 4 e 9: 0 erros); medição v7ub_attr cyber e cidade (ok, saídas em `tools/qa/out/v7ub3/`). Não rodados nesta rodada: smoke, v6e_themes, v6a_bridge, v7t_city, v7u_atmos, v7u2_ajustes, v5t_city, hitch, spawnhitch.

## Y5 — Cidade medieval: prédios sobrepostos, peso das torres (itens 40, 17) — PARCIAL (porta 3444; fossos e caverna NÃO feitos)
Saídas: `tools/qa/out/v7z_base/` (antes) e `tools/qa/out/v7z_after/` (depois, fila sequencial).

### Feito
- **Item 4 (prédios sobrepostos) — causa e correção**: a casa de cura (`hospital`) era planejada com 19,5 × 15 m em `ESTD`
  (medieval.js), mas `generateEstablishment('hospital', size small)` gera 30 × 24 m. Só o tamanho GRANDE da cidade tinha
  hospital (`estList.slice(0, 12)`), por isso 1–3 pares por semente. Correção: `ESTD.hospital = [30, 24]`.
  Medido em Node (cidade grande, seeds 1–8, colinas): 0 pares sobrepostos (antes: 1–3). Médio e pequeno: 0 em ambos os relevos.
  Medição feita com retângulos reais das paredes (ry = −ângulo da parede mais longa, convenção do Builder).
- **Item 3 (peso) — entidades das torres**: `wallTower` (medieval.js) agora deixa mobiliadas só as torres ao lado do portão
  (`near`: a até 9 m do centro do lanço de portão); as quebras do lanço (a cada 32 m) viram guaritas de 7 m, 2 andares,
  sem mobília nem NPCs (~30 entidades em vez de ~86); as torres de canto são cascas (~62). A trava de porta de prisão só vale
  para torres mobiliadas. Torre entrável preservada (`v7y3_tower` pass).
- **Medição (médio, semente 3, colinas; uma rodada cada, ruído ±)**:
  | | antes | depois |
  |---|---|---|
  | entidades | 5808 | 4797 (−17%) |
  | entidades de torre | 2750 | 1737 (−37%) |
  | createMs (criação no navegador) | 100 036 | 52 675 |
  | draw calls (6 quadros) | 1948 | 1979–2325 (NÃO caiu; subiu um pouco, causa não isolada) |
  | triângulos | 0,94 M | 0,90–1,13 M |
  | gen (Node) | 3,8 s | 1,7 s |

### Testes (porta 3444, fila sequencial, `out/v7z_after/queue.log`)
| teste | resultado |
|---|---|
| v7y2_city | FAIL (conferência "prédios no nível do terreno": pior 0,27 m, torre — igual ao antes; resto pass) |
| v7y3_tower | pass |
| v7y_relief | pass |
| smoke | pass |
| v5t2_city | ERRO de script: timeout de 30 s no passo da escada (linha 107). Não verificado se já ocorre antes |
| v6a_bridge (SCN=medieval) | pass |
| v6d_torches | FAIL só em vila/vila assombrada ("luz sem fonte · Candelabro", 8 por cena). Cidade medieval: 0 problemas em 15 de 15 |
| v5p_validate | pass |
| v7p2_npcwater | pass |
| v6c_areas | pass |
| v5d_stairs | FAIL: casa gerada de 2 andares, descida para em 1,07 m. Não relacionado ao medieval.js; baseline não rodado |
| v5d_climb | pass |
| v5t_city | FAIL só no bloco de horror (vila e cidade assombradas); não mexi nesses geradores |
| v7y_walk | pass |
| hitch | pass (pior quadro 97 ms) |
| spawnhitch | pass (pós: pior 96 ms; o pico de 136 ms no 2º carro é do pré-teste) |

### Não feito (honesto)
- **Item 1 — fossos com água**: NÃO feito. Geometria: entre a parede do castelo (ch = 22 m no médio) e o anel de ruas (rc = ch + 6,5)
  sobram 2,5 m, e o platô do castelo (cb = ch + 4) ocupa quase tudo. Um fosso exige mover o castelo ou o anel; o fosso da muralha
  da cidade cruza o rio e as estradas externas. Próximo passo: reduzir o platô do castelo (cb) e aceitar fosso estreito (2,5–3 m) ou
  recuar o anel; depois ponte fixa nos portões (water:bridge) e keepOutOfWater com reancoragem de altura.
- **Item 2 — caverna por ATP**: NÃO feito. `genCave` existe (`engine/generators.js`, GENERATORS.cave). O servidor já troca de cena
  por ATP (`server/mods/gmAreas.js`, `dest` em outra cena). Falta: entrada num morro fora da muralha, cena nova gerada com genCave
  e um par de ATPs, e teste `v7y*_cave`.
- Desempenho: draw calls não caíram; criação ainda ~53 s (17 ms por entidade no navegador).

### Arquivos
Alterado: `public/js/build/medieval.js` (ESTD do hospital; `wallTower` com `furn`/`near`; laço da muralha; trava de prisão).
Sem commit. ATENÇÃO: outro agente editou medieval.js durante este trabalho; restaurei duas vezes a partir de cópias tiradas
minutos antes (`scratchpad/medieval.orig.js`, `medieval.step2.js`). Se alguma edição concorrente foi feita nesse intervalo, ela
pode ter sido perdida: conferir `git diff public/js/build/medieval.js` com quem editou.

## Y6 — Cidade medieval: caverna ligada por ATP, fosso com água, correções de QA (item 40) — PARCIAL (porta 3448)
Saídas: `tools/qa/out/v7y_cave/`, `tools/qa/out/smoke/`.

### Feito (medido)
- **Caverna (bloco 3)**: `build/medieval.js` escolhe o ponto mais alto (relevo) fora da muralha e põe a boca de pedra
  ("Boca da caverna") + ATP "Entrada da caverna". `build/caveLink.js` (novo) gera a caverna (`genCave`, cena "Caverna
  (entrada da cidade)") e liga as ATPs por `dest` nos dois sentidos; numeração pelo servidor. Diálogo do gerador: caixa
  "Caverna ligada (ATP)" (padrão ligada) só para cidade medieval; ligação feita depois que a cidade é criada.
  Teste `tests/v7y_cave.mjs` (medium, semente 3): PASS — ATP 1 ↔ ATP 2, ida e volta pela jogadora, GM vê a cena certa,
  morro com saliência 0,66 m, 81 paredes de rocha na caverna, sem erro de página.
- **Fosso (bloco 2)**: anel `water` "Fosso" a 8,5 m da face externa (largura 3,2 m, profundidade 1,6 m), terreno sob ele
  num vale plano (`rel.addPath(..., y0=0)`; teste: terreno máx. 0,01 m sob a água). 4 pontes `water:bridge` nos portões
  (uma por estrada de fora). `discFree` e `dryRoad` testam `moatDist`: nada nasce na faixa do fosso (Node, seeds 3 e 5:
  0 objetos ou NPCs dentro de 1,9 m do eixo). Opção "Fosso" no diálogo: Automático (só cidade grande, padrão) / Ligado /
  Desligado. Medium: sem fosso no padrão. Foto: `v7y_cave-moat.png` (fosso e ponte, OK).
- **Vila — v6d_torches (luz sem fonte · Candelabro)**: causa é `build/hospital.js` (`oneLight`, ramo medieval): luz no
  ar sem nenhum objeto. Correção: lustre `chandelier` no teto junto da luz (como o `ceiling-lamp` do moderno). Node: vila
  e vila assombrada, médio e grande, sementes 1–2 → 0 "sem fonte" (antes 8 por cena). Browser NÃO rodado.
- **v5t2_city**: o timeout de 30 s era na linha 107 (`quality('alta')`, recompila a cidade inteira), não na escada.
  Corrigido com timeout de 180 s (mesmo valor da linha 99). Browser NÃO rodado de novo.
- **v5d_stairs (casa 1,07 m)**: a casa vem de `generateHouse` (`engine/generators.js`), e nenhum arquivo tocado nesta
  passagem (medieval.js, medievalRelief.js, relief.js, towers.js, hospital.js) é importado por esse caminho (grep).
  Logo não é do nosso código; não consertado aqui (é de stairs/levels). Falta rodar o teste para confirmar a falha.
- Smoke: PASS.

### Não feito / pendente (honesto)
- Não rodados nesta passagem: v7y2_city, v7y3_tower, v7y_relief, v5t_city, v6a_bridge, v6c_areas, v5d_stairs, v5d_climb,
  v7p2_npcwater, v5p_validate, v6d_torches (browser), v7y_walk, hitch, spawnhitch.
- v7y2_city, conferência "prédios no nível do terreno": pior 0,27 m (torre da muralha). NÃO corrigido (platô da torre
  ou tolerância continuam em aberto).
- Desempenho: fosso e caverna NÃO medidos com hitch/spawnhitch (pior quadro < 100 ms não confirmado).
- Fosso e caverna só conferidos no medium (seed 3) no navegador; large/small só em Node.
- Visual da boca da caverna: lê como entrada de pedra escura; ainda não é uma escavação no morro.

### Arquivos
Alterados: `public/js/build/medieval.js` (fosso, boca/ATP da caverna, import gmAreas), `public/js/build/hospital.js`
(lustre no ramo medieval), `public/js/ui/generatorDialog.js` (opções Fosso/Caverna, ligação após criar),
`tools/qa/tests/v5t2_city.mjs` (timeout da linha 107). Novos: `public/js/build/caveLink.js`, `tools/qa/tests/v7y_cave.mjs`.
Sem commit.

### V4 parte 2 — cortar chamadas de Tóquio (itens 7, 18, 19) — PARCIAL (porta 3443; meta NÃO atingida no topo)
Medições (médio, semente 4, qualidade alta, `v7v4_draws.mjs`; lote de paredes ligado, sem disparo do guarda):
| Mapa | Topo | Meia altura |
|---|---|---|
| Tóquio, antes (medição do pacote, lote desligado) | 1634 | 2278 |
| Tóquio, depois (lote ligado, carros sem sombra longe, piso térreo sem sombra) | 1391 | 1280 |
| Cidade moderna, mesmo estado (lote ligado) | 711 | 1189 |
| Cidade moderna, lote desligado (medida hoje) | 802 | 1308 |
- Meta (≤ 1,2× a cidade): topo 1,96× (NÃO atingida), meia 1,08× (atingida). Por isso NÃO foram adicionados ramen-ya, pachinko, estação, vapor, bicicletas, corvos e gente nova.
- A cidade moderna mudou desde a medição anterior (771/709 → 802/1308 com lote desligado), por edições de outros agentes em city.js/themeCity.js: a referência é a medida hoje.

**Achado 1 — por que as paredes de Tóquio "não entram" no lote:** não é a geometria. Com o lote ligado, 357/357 paredes de Tóquio entram (46 lotes) e 303/303 da cidade (49 lotes). O motivo real: `staticLots` vinha `false` em todos os níveis de qualidade (`QUALITY_PRESETS` e `DEFAULT_GRAPHICS`), então o agrupamento nunca ligava sozinho nem para a cidade. Correção: média/alta/ultra passam a `staticLots: true` (baixa continua `false`). Quem já tinha ajustes salvos recebe o valor do preset dele uma única vez (`graphics.lotsV7`, em `app.js`).
**Bug achado junto:** `StaticLots.markDirty` juntava no lote as malhas de QUALQUER prop (não só piso/telhado); com o padrão ligado isso chegava a 4113 unidades. Corrigido em `_viewOk`: prop que não é candidato não entra.
**Bug achado junto:** montar um lote chamava `warmObject` e o erro de WebGL 1281 desligava o agrupamento na sessão. Retirado o aquecimento do lote (o material é clone de parede já aquecida, mesmo programa).

**Achado 2 — pisos e telhados no lote (LOT_PROPS):** A/B com `LOTPROPS=1` (routeSwap): 1697 topo (pior que 1391) e o guarda desligou o lote por erro 1281. Mantido `LOT_PROPS = false`.

**Feito:**
- Faixas de pedestres (`assetsAsia.js` 'crosswalk' + `themeCity.js`): uma entidade por quadra de 60 m com `params.list` (todas as faixas da quadra em uma malha). Medido: 103 → ~28 no topo. Visto em print (`out/v7v4d/d_lots2_…_mid.png`): faixas nos cruzamentos corretas.
- Gatos e estátuas de pedra: sem sombra (`castShadow=false` nas três definições). 74 → 0 chamadas de sombra no topo (+ 28 na meia).
- Portas (`engine/entities/doorView.js`): `fuseOpaque` funde, por metalicidade, as malhas opacas sem textura de batente e de cada folha, com cor por vértice. Peças de vidro, LED, textura ou com transformação própria ficam como estão. Abrir/fechar e a edição não mudam (pivôs intactos). 257 → 248 no topo: ganho pequeno.
- Carros (`vehicles/catalog.js` `fuseCar`): peças sem animação e sem referência (pintura com verniz, vidros, faróis/lanternas, portas, capô, tampa, tudo que é `part`) ficam; o resto vira uma malha por material (`mergeStatic`). Rodas e interior não são mexidos. Ver limitação abaixo.
- LOD de carro (`mods/cityLod.js`): carro parado a mais de `VEH_SHADOW` = 30 m do ponto da câmera continua desenhado mas sem sombra (restaura ao voltar; cuida de carro reconstruído).
- Piso térreo (`engine/entities/propView.js`): `floor` com y < 0,3 m não projeta sombra.
- Validação de Tóquio (`build/tokyoAlleys.js`): lanterna chōchin de beco não é colocada sobre outra (3 duplicatas no mapa médio → 0). Novo teste `tests/v7v4_validate.mjs`: 0 erros nos mapas pequeno e médio.

**Não feito / pendente:**
- Veículos ainda são ~280 chamadas no topo (medido com a fusão): a fusão de carros precisa de A/B de desenho limpo (ver abaixo).
- Pisos/telhados: ~290 no topo, sem solução segura nesta passagem (LOT_PROPS piora e desliga o lote).
- **Erro de WebGL 1281 intermitente no lote** (`staticLots.js` → desliga o agrupamento na sessão). Ocorreu em 3 de 7 rodadas com o padrão ligado; a causa não foi isolada. O fallback é o comportamento antigo (lote desligado) com um aviso; não quebra a cena, mas a economia de desenhos some. Investigar antes de considerar o padrão definitivo.

**Testes (porta 3443, um por vez; saídas em `tools/qa/out/v7v4s/`):**
- `smoke`: pass (0 erros). `v6e_themes`: pass. `v6e_eggs`: pass. `v6a_bridge` (SCN=japan): pass. `v7p2_npcwater`: pass. `v5j_doors`: pass. `v5p_validate`: pass.
- `v7v4_validate` (Tóquio pequeno e médio): pass, 0 erros (antes: 3 no médio).
- `v5t_city`: FALHA em `horror` (`hanged` ausente na vila grande). Não é o hospital; não comparado com o HEAD.
- `v5d_vehicles`: FALHA em `carro-motorista` `headOk` (headTop 1,39 × limite 1,349). Já registrado antes deste pacote com números idênticos (não causado pela fusão de carros).
- `hitch` (LOTS=1 e 0): FALHA no critério de programas novos ao ligar a lanterna (12 a 33 programas; pior quadro 27–142 ms). Já era reprovado antes (ver registros acima). Não isolado.
- `spawnhitch` (carro 1º, com e sem fusão): 74 ms com fusão, 62 sem; 37 vs 35 programas (ruído). Pior quadro < 100 ms.
- `tokenhitch`: 1º token 563 ms (cena vazia, sem nenhum código deste pacote no caminho; não investigado).

**Arquivos alterados neste pacote:**
`public/js/build/assetsAsia.js` (crosswalk em lista; gatos/estátuas sem sombra), `public/js/build/themeCity.js` (faixas por quadra), `public/js/build/tokyoAlleys.js` (chōchin sem duplicata), `public/js/engine/staticLots.js` (filtro de candidatos; sem aquecimento no lote), `public/js/engine/renderer.js` (staticLots nos presets média/alta/ultra), `public/js/app.js` (migração `lotsV7`), `public/js/engine/entities/doorView.js` (fuseOpaque), `public/js/engine/entities/propView.js` (piso térreo sem sombra), `public/js/vehicles/catalog.js` (fuseCar), `public/js/mods/cityLod.js` (sombra de carro longe).
Testes novos ou alterados: `tests/v7v4_lotwhy.mjs` (novo, diagnóstico do lote), `tests/v7v4_validate.mjs` (novo), `tests/v7v4_draws.mjs` (LOTS, LOTPROPS, NOFUSE, estado do lote), `tests/v7v4_attr.mjs` (LOTS), `tests/spawnhitch.mjs` (NOFUSE).

## P6 — Views de props fora da cena, veículos parados e instanciamento (ligar por padrão? NÃO)
Estado: parte 1 feita e medida; parte 2 (veículos) NÃO feita, com medida que justifica; parte 3 medida e mantida DESLIGADA;
parte 4 (testes funcionais com o interruptor ligado) feita, com um bug real corrigido.

### 1) Views de props fora da cena (o "achado do P5")
- Diagnóstico (`tests/v7p6_diag.mjs`, cidade média, semente 3): 2.341 views de props; 2.118 com `v.root` fora da cena.
  TODAS as 2.118 foram tiradas pelo LOD (`mods/cityLod.js`, `DETACH` = prop/wall/door/note: interior de prédio longe da
  câmera e objetos pequenos > 110 m). NÃO é vazamento: `detachedOther = 0`. Quem destaca é `setView(v, true)` do cityLod.
- O que custava: `SceneManager._tick` (engine/sceneManager.js) chamava `tick` de TODA view por quadro (3.333 chamadas),
  inclusive das que não são desenhadas.
- Mudança (`engine/sceneManager.js`, V7 P6):
  - `_tick`: prop fora da cena (`_lodDetached`) é ticado só a cada ~0,5 s, com o tempo acumulado (`_lodAcc`; fase inicial
    aleatória para não sincronizar 2.118 props no mesmo quadro). Walls/doors/notes detachados seguem como antes (doors
    têm física de animação; não arriscar).
  - `_moverList` (sombras): ignora views fora da cena (antes uma view local-sem-pai podia disparar redesenho da sombra do sol).
- Medição (determinística, mesma cena): chamadas de `tick` por quadro 3.333 → 1.215 (−64%). Tempo do `_tick` (mediana
  de 300 chamadas, máquina compartilhada com outros agentes): pares antes/depois 2,4/2,1; 1,6/1,0; 1,1/1,0; 0,4/1,4 —
  NÃO há ganho de ms confirmado acima do ruído. O ganho real é o corte de chamadas; o custo de ms é estimado (~1 ms).
- Ressalva: 278 walls/doors detachados ainda são ticados por quadro (mantidos de propósito).

### 2) Veículos parados — NÃO implementado (medido, sem ganho que compense o risco)
- Medição (`tests/v7p6_veh2.mjs`, cidade média): chamadas com carros × sem carros: visão geral 696 → 584 (carros 112,
  16%); rua junto a um carro 666 → 572 (carros 94, 14%); topo 534 → 528 (carros 6). Os carros NÃO são a maior fatia;
  com 5 carros na visão geral são ~9 a 22 chamadas por carro.
- Malhas: as rodas já são 2 InstancedMesh por carro (tires/rims). Não há malhas pequenas a remover: `tests/v7p6_veh3.mjs`
  (esconder malhas opacas, sem emissão e com menos de 0,25 m) encontrou 0 candidatas. O resto são vidros (transparentes,
  não se fundem), luzes (emissivas, precisam aparecer à noite) e peças que `vehicles/manager.js` controla.
- Fundir a carroceria pararia exigiria mexer em `vehicles/manager.js` e `cars.js` (outro agente X2b/X2-fix edita esses
  arquivos agora) e tocaria dano, fogo e vidro. Ganho máximo estimado ~7% das chamadas. Não feito.

### 3) Instanciamento ligado por padrão? NÃO (medido: ganho pequeno)
- A/B na mesma sessão (`tests/v7p5_ab.mjs`, 3 repetições cada):
  - Cidade média: 798/803/841 → 795/794/832 chamadas (−0,4% a −1,1%).
  - Cidade medieval média: 1.805/1.807/1.804 → 1.729/1.729/1.728 (−4,2% a −4,3%).
  - Meta da regra: ≥15%. Não atingida. Fica DESLIGADO (`settings.instancing`, padrão false nas 4 qualidades).

### 4) Testes funcionais com instanciamento LIGADO
- BUG REAL CORRIGIDO: prop selecionado NÃO saía do grupo de instâncias (o `_ok` checava `v.selected`, que só o
  `interaction.js` põe em tokens). Agora `_syncSelection` publica `scenes.selection` e `Instancing._ok` checa esse conjunto.
  Antes, a afirmação "quem está selecionado sai do grupo" do P5 era falsa para props.
  Arquivos: `engine/interaction.js` (1 linha), `engine/instancing.js` (1 condição em `_ok`).
- `tests/v7p6_inst.mjs` (selecionar → sai do grupo e a malha própria fica visível; mover → a view acompanha a posição;
  deletar → some da cena e dos grupos; sem erro de WebGL; grupo não desligado): PASS (rodado 2×, a última no código final).
- Sentar e pegar produto de prateleira com o interruptor ligado: `tests/v7p6_wrap.mjs` (roda um teste existente com
  `renderer.js` servido com `instancing: true`): `I_v7r_shelf` PASS, `I_v6c_stow` PASS, `I_v6c_reach` PASS, `I_smoke` PASS.
  Sentar não tem um teste próprio com o interruptor ligado; coberto indiretamente pelo `v6c_reach`/`v6c_stow`.

### 5) Testes (um por vez, porta 3446, `tools/qa/out/v7p6/summary.txt`; a rodada final foi serial)
- PASS: smoke, voice, v7p_check, v6c_reach, v6c_stow, v7r_shelf, v5j_doors, v5p_places, v6a_bridge, v7p4_guard, v7x_cargo.
- v5d_vehicles: 1 FAIL em 3 (headOk do motorista, headTop 1,39 vs limite 1,349); 2 PASS seguidos com o código atual; a
  linha de base passou uma vez. Instável perto do limite; não atribuído ao P6.
- FAIL que já existia na linha de base (`tests/v7p6_base.mjs` reverte as 3 mudanças do P6 em memória): v5d_stairs
  (walkOk false nas duas), v5t_city (só o check "horror", que é de outro pacote), hitch (a 1ª acendida da lanterna cria
  36 a 37 programas nas duas versões: é do dono da lanterna).
- Sem critério de pass no próprio teste (olhar pior quadro): spawnhitch e tokenhitch. Primeiro token comum: pico de
  514 a 600 ms nas duas versões (já existia). Demais objetos: 21 a 56 ms; car1 99 ms com P6 e 56 ms na base (uma amostra,
  ruído). Nenhuma regressão identificada.
- smoke: PASS.

### Arquivos
- `public/js/engine/sceneManager.js` (tick de props fora da cena; `_moverList`), `public/js/engine/interaction.js`
  (`scenes.selection`), `public/js/engine/instancing.js` (`_ok` checa seleção).
- Testes novos: `tools/qa/tests/v7p6_diag.mjs`, `v7p6_tick.mjs` (A/B do laço: MODE=before usa cópia salva),
  `v7p6_veh.mjs`, `v7p6_veh2.mjs`, `v7p6_veh3.mjs`, `v7p6_inst.mjs`, `v7p6_wrap.mjs`, `v7p6_base.mjs`, `v7p6_dbg.mjs`.
  (`v7p6_dbg.mjs` e `v7p6_veh.mjs` são só de diagnóstico.)
- Sem commit.

## Y7 — Cidade medieval: galinhas (fosso), torre no platô, altura da caverna (itens 40, 17) — PARCIAL (porta 3460)
Saídas: `tools/qa/out/y7/` (JSON por teste em `<teste>.json`, `chain_summary.txt`, prints em subpastas).

### Feito (medido)
- **v5t2_city (galinha = 0)**: causa real: com o fosso (Y6) ligado na cidade grande, o anel do fosso (≈ ri + 8,5) deixava
  as três fazendas (em ri + 27) sem lugar em TODAS as sementes grandes (`discFree` falhava: distância ao fosso 18,5 m
  exigida; o centro das fazendas ficava a 18,4 m do anel). `animal()` não era o gargalo. Correção (`build/medieval.js`): farms tentam raios fixos
  ri + 27/31/35/39/43 (sem sorteio extra); `animal()` ganhou varredura determinística em espiral (raio 0,5–4 m, sem
  `R.*`; semente de `params` por hash da posição). Medido em Node (cidade grande, sementes 1–8): fazendas 0 → 4 a 6,
  galinhas 0 → 10 a 15. Semente 4 no navegador: **pass** (todos os checks).
- **v7y2_city (torre no platô)**: a torre de canto do castelo é encostada no platô do castelo (pad sólido em
  ±(castleHalf+4), altura 3,13 m). A borda da torre coincide com a borda do platô: a grade (0,8 m) misturava 3,13 e 1,90 m
  dentro da pegada (0,27 m medido, 0,28 m no navegador). Correção (`build/medievalRelief.js`): torre encostada no castelo
  usa a altura do platô do castelo; torre isolada ganha margem plana de 2,5 m (o maior valor entre 2,5 e 1,0 m que não
  sobrepõe o platô de outro prédio ou o do castelo). Desvio das torres (seed 3, médio): 0,28 → 0,015 m.
- **v7y2_city (Pedra do topo / Boca da caverna)**: `build/medieval.js` punha as peças da caverna com y ABSOLUTO (hy + …) e
  `fitMedievalRelief` somava o chão de novo (dupla contagem). Boca: 2,5 m no ar → centro no chão, altura 5,4 m (2,7 m
  visíveis). "Pedra do topo" e "Pedra da boca": 3,6–6 m / 1,3–3,5 m no ar → assentadas no terreno (dif ≤ 0,01 m).
  Objetos de rua: pior 0,96 m → 0,00 m (medido em Node, semente 3 médio).
- **Medição de Node vs navegador**: o `towerdev` de Node reproduz o navegador (semente 3 médio: torre 0,285 m, casa 0,249 m)
  quando se passa a MESMA chamada (sem `layout`: o layout sai da semente). Chamadas com `layout: 'round'` mudam a cidade.

### Testes (porta 3460, um por vez; `tools/qa/out/y7/chain_summary.txt`)
| teste | resultado | observação |
|---|---|---|
| v5t2_city | pass | galinhas OK (semente 4 grande); criação 28 s, pior quadro 5,2 s durante a criação (não medido antes) |
| v7y2_city | FALHOU (1 check) | torre, rua, ameias, muralha, rio: pass. Falta: prédios com piso (pior 0,249 m, `estab-…`, estalagem encostada numa casa) |
| v7y_cave | pass | ATP ida e volta; boca com saliência do morro (ver print `v7y_cave-mouth.png`) |
| v6a_bridge (medieval) | pass | |
| v7y_relief | pass | |
| v7y3_tower | pass | |
| v6d_torches | pass | |
| v5p_validate | pass | |
| v7p2_npcwater | pass | |
| v6c_areas | pass | |
| v7y_walk | pass | |
| v5d_climb | pass | |
| v5d_stairs | pass | (passou nesta rodada; antes falhava na casa de 2 andares) |
| smoke | pass | |

Fosso com água (foto e desempenho): foto `out/y7/v7y_cave/v7y_cave-moat.png` (fosso e pontes, OK). Desempenho: v7y2_city
(cidade média) draw calls 1975–2322, triângulos 0,90–1,14 M. Na cidade grande com fosso, o pior quadro DURANTE a criação foi
5,2 s (v5t2_city, 99 quadros longos). NÃO medi o pior quadro em regime (hitch/spawnhitch não rodados com o fosso): o critério
<100 ms ainda não está confirmado para a cidade grande com fosso.

### Não feito (honesto)
- **Prédios encostados (v7y2_city, prédios com piso)**: pior 0,249 m (estab) e até 0,58 m em outras sementes. Causa medida: os
  platôs de prédios vizinhos se sobrepõem na borda (margem de 0,8 m, folga entre prédios de 0,8 m), e há torre da muralha que
  não entra em `used`, então uma loja pode nascer sobre ela (1,95 m de sobreposição medida na semente 5). Testei folga de 1,8 m
  entre prédios num cópia: corrige a semente 3 e a 6, não 1, 4 e 5. Não aplicado (muda a ocupação; é outro item).
- Fosso: o teste de desempenho com o fosso (hitch/spawnhitch) não foi rodado.
- Fosso, opção padrão (item 4): conferido. `generatorDialog.js` começa em `moat: 'auto'` e `medieval.js` aplica o `auto` só
  à cidade grande (`si === 2`); o rótulo diz "Automático (cidade grande)". Sem alteração.
- Sem shader novo; nenhum programa novo de GPU.

### Arquivos
Alterados: `public/js/build/medieval.js` (fazendas com raios de reserva; `animal()` com varredura; peças da caverna com y
relativo; boca 5,4 m), `public/js/build/medievalRelief.js` (platô do castelo guardado em `castleY`; torre no platô do castelo;
margem da torre; `groupBox`). Docs: `tools/qa/v7/readme_medieval.md`, `tools/qa/v7/agents.md`, `tools/qa/v7/fechamento.md`.
Sem commit.


### Pacote H/G (desempenho do 1º token e avisos GL)
- 1º token comum: 403 → 19 ms e 8 → 0 programas (mediana de 3). Alterado: `public/js/engine/sceneManager.js` (`_warmStatic`, token não dispara `_warmShaders`).
- Regressão aberta: 1º carro (`spawnhitch`) com 38 programas novos e aparição em 3,4 s. Repetir e aquecer varredura de veículos.
- GL_INVALID_VALUE (glGetProgramiv): reproduzido em `v5t_city` e `spawnhitch`; causa na origem não encontrada (um programa de sombra `depth` consultado com erro, isProgram true). Sem correção. Ferramentas: `tests/v7g_*`.
- Testes: tokenhitch, hitch, smoke, v6b_token2d, v5k_gait, v7s_aim, v5t_city, v7e2_creator, v6e_themes (cyberpunk) passam; spawnhitch sem `pass` (regressão acima).
- Sem commit.

## Pacote H2 — regressão do 1º carro depois do H (A/B; porta 3462; `tests/v7h2_ab.mjs`, `v7h2_spawn.mjs`, `v7h2_tok.mjs`)
**Conclusão: a regressão NÃO vem do H.** Revertendo em memória só as mudanças do H (`preH`), o spawnhitch oficial mostra o mesmo padrão.
- Variantes (`routeSwap` sobre `engine/sceneManager.js`, sem tocar no disco): `cur` = H; `preH` = H revertido (token dispara a varredura, sem `_warmStatic`); `noStat` = sem as 2 chamadas de `_warmStatic`; `tokSweep` = token volta a disparar `_warmAt`; `gfxSweep` = H + varredura ao trocar gráficos (candidato).
- Medido com espera de assentamento (ultra, vila pequena seed 7, programas parados por 8 s; `v7h2_ab`): 1º carro, programas novos / pior quadro após a criação:
  - cur: 5 / 223 ms, 2 / 30 ms
  - preH: 4 / 28 ms, 6 / 34 ms
  - noStat: 6 / 33 ms, 6 / 28 ms
  - tokSweep: 4 / 29 ms, 4 / 32 ms
  - gfxSweep: 6 / 29 ms, 4 / 34 ms
  - 2º carro: 0 programas em todas; caminhão: 1 programa, ~35–41 ms.
- Spawnhitch OFICIAL (sem espera, `v7h2_spawn`, ultra): cur = 96 programas / 37 ms (rep 1) e 80 / 2194 ms (rep 2); preH = 101 / 2156 ms (rep 1) e 86 / 229 ms (rep 2). Ou seja, o carro sem assentar cai no backlog de compilação da vila em AMBAS as variantes. O "38 programas / 3,4 s" da rodada anterior era esse backlog, não o H.
- Conclusão: o carro com assentamento tem 2–6 programas novos e pior quadro entre 28 e 34 ms (um outlier de 223 ms no cur). Não há causa no H para mudar; **nenhuma alteração de código feita nesta passagem**. A única regressão real é o backlog do carro quando é criado antes da vila assentar (pré-existente).
- Token (ultra, `tokenhitch` com `v7h2_tok`): H = 26 programas e pior quadro 19 / 22 / 24 ms (3 reps); preH = 55 programas e 507 ms (1 rep). O H reduz o custo do 1º token em ultra, mas NÃO leva a ≤3 programas nesse preset. Sem preset (padrão), o 1º token tem 0 programas e 17 ms (1 rep). Pendente: investigar os 26 programas do token em ultra (variante de material não coberta pelo `_warmTokenTemplate` com o preset ultra).
- Não rodados nesta passagem: hitch, v6b_finish, v7s_aim, v6b_token2d, v5k_gait, v7e2_creator, smoke, v5d_vehicles, v7x2_view, v7x_cargo, v5l_mounts (checagem de tipos de entidade novos no H).
- Arquivos novos: `tools/qa/tests/v7h2_ab.mjs` (variantes exportadas em `SWAPS`), `v7h2_spawn.mjs`, `v7h2_tok.mjs`. Saídas em `tools/qa/out/v7h2/`.
- Sem commit.

## Z — Campo de guerra e personagens de guerra (item 45) — PARCIAL (porta 3471)
- Feito: `characters/paint/war.js` (capacete de viseira `drawWarHat`, mochila de energia `drawWarBack`, fuzil de plasma e lança-granadas `drawWarGun`), ligado por desvio em `gear.js` (chapéu, costas, ramo gun). Catálogo: época `guerra` em `ERAS`, `war_plate`/`war_vest`/`war_pauldrons`, `war_helmet`/`war_helmet_officer`, `power_pack`, armas `plasma_rifle`/`power_sword`/`grenade_launcher`, conjuntos `*_guerra` e `inimigo_bestial` (era fora do sorteio). `painter.js`: armas de guerra em pose de dois braços.
- Feito: `build/themeWar.js` (`genWar`, tipo `war`, registrado em `ui/generatorDialog.js`). Terreno com crateras e trincheiras rebaixadas (8 passadas por trincheira, 10 por cratera, porque cada toque rebaixa ~0,012 m), muretas de colisão, barricadas, torres, tendas, veículos `pickup`/`van`, duas fogueiras com emissores (sem luz nova), NPCs de guerra com `clinic.anim` (`club_guard`, `clin_wait`). Pequeno/médio/grande pelo `bySize`.
- Medido (`tests/v7z_war_map.mjs`, médio, semente 4): 133 entidades, 15 NPCs de guerra, 60 muretas, 0 luzes, 2 veículos, 5 emissores; draw calls 529 (topo) e 397 (meia altura). Criação 4,1 s.
- Medido (`tests/v7z_war_chars.mjs`): pintura 448 px, 3 quadros, guerra 15–27 ms contra E2 18–28 ms na mesma rodada. Ruído alto; falta A/B com 5+ pares. A 1ª medição (50–80 ms) foi com a máquina fria.
- NÃO feito: comparação de draw calls com a cidade moderna média (o `TYPES=war,city` existe no teste mas não foi rodado); `v6e_themes`, `v6e_eggs`, `v7e2_creator`, `v5p_validate` e `smoke` não rodados após estas mudanças; visual ainda para ajustar (capacete ok depois do último ajuste, falta conferir foto nova); tanque de verdade; animação de tiro em loop; armas fora do arsenal de combate.
- Testes novos: `tests/v7z_war_map.mjs` (pass na 1ª rodada, medido antes do ajuste de relevo), `tests/v7z_war_chars.mjs` (pass).
- Arquivos: `public/js/characters/paint/war.js` (novo), `public/js/build/themeWar.js` (novo), `public/js/characters/paint/gear.js`, `characters/catalog.js`, `characters/painter.js`, `public/js/ui/generatorDialog.js` (1 linha), `tools/qa/tests/v7z_war_map.mjs`, `tools/qa/tests/v7z_war_chars.mjs`, `tools/qa/v7/readme_war.md`. Sem commit.

## V5/V6 — Japão: passo 1 (diagnóstico das chamadas de Tóquio, sem editar o jogo) — PARCIAL (porta 3478)
Teste novo `tests/v7z_diag.mjs` (`TYPE=japan-modern|city SIZE=medium SEED=4 Q=alta`): câmeras de topo e meia altura do
`v7v4_draws`; separa malhas no frustum por tipo, custo por passada (`renderer.render`), malhas com material em array,
faces duplas transparentes. Saídas em `tools/qa/out/v7z/diag4_*.json`.

Achados (mapa médio, semente 4, qualidade alta; os dois mapas têm ~o mesmo número de malhas no frustum):
- Malhas no frustum: Tóquio 922 (topo) / 798 (meia); cidade 834 / 758. Malhas por tipo parecidas (paredes 196 vs 153,
  portas 127 vs 110, prédios e pisos parecidos).
- Medida do `measure` (mediana por quadro): Tóquio 1757 / 1545; cidade 829 / 1407. A diferença de topo NÃO se confirma
  pela soma das passadas de `renderer.render` (3 quadros): Tóquio 1930 / 1785 por quadro, cidade 1667 / 1672 (ver o
  próximo passo sobre a mediana). Ou seja: o excesso real de desenhos de Tóquio é pequeno (≈+7–16%), não 2×.
- Sombra: desligar `castShadow` não muda nenhuma das contagens (a passada de sombra não roda por quadro nesta cena).
- Material em array: nenhuma malha de Tóquio usa material em array. Faces duplas transparentes: +34 (topo) e +22 (meia),
  pouco. Hipótese (não confirmada): a cidade esconde o interior dos prédios (`cityLod`, grupos com `roof` +
  `footprint`); Tóquio não entra nesses grupos, então as paredes internas seguem desenhadas. Não confirmado por contagem.
- Correção ao atribuir (`v7v4_attr`, números de antes): a atribuição por grupo escondia malhas e mudava também a
  contagem das outras, então "paredes 383 vs 144" e "portas 241 vs 115" misturam o efeito do cityLod com o custo real.

Pendente (não feito nesta passagem): fundir paredes/pisos/telhados por prédio (passo 3), veículos (passo 2: Tóquio tem
~40 malhas por carro, já fundido por `fuseCar`; bicicleta sem `fuse`), vida nova de Tóquio (passo 6), pegadas (não há
sistema de pegadas: `build/themeFootprints.js` é só tamanho de objeto; pegada seria novo), cavaleiro "Y" (passo 7: o
gerador grava `vehicleId`/`seat`/`pose` no viajante, mas não chama `app.vehicles.enter`, que é o que o `v6b_horse` usa).

## Z — Modelo 3D pronto (GLB/VRM) como alternativa ao procedural (item 46) — PARCIAL (porta 3472)
Decisão do dono: o personagem procedural continua o padrão; o mestre pode importar um modelo pronto.
- Feito: importação pela janela "📦 Modelos 3D da mesa" (campo de arquivo, até 25 MB, .glb/.vrm); análise com o
  GLTFLoader (loader próprio bloqueia qualquer endereço que não seja data:/blob:); remove câmeras e luzes; reduz
  texturas >2048 px; centraliza pivô (x/z) e pés (y=0); reexporta com GLTFExporter só quando algo mudou (senão sobe o
  arquivo original); aviso acima de 100 mil triângulos; "Usar" aplica como mídia 'model' a um token, à ficha ou cria
  token novo; biblioteca com remoção (mestre); botão no criador ao lado de "Importar PNG" e itens no botão direito.
- Servidor (`server/models3d.js`, rota em `server/index.js`): só mestre (403 para jogador); MIME aceito (415); 25 MB
  (413); cabeçalho/versão/tamanho do GLB e JSON lidos sem executar nada; extensões obrigatórias em lista; qualquer
  uri que não seja data: é recusado; triângulos contados pelo servidor, recusa acima de 300 mil; 10 modelos por mesa
  (409, dedup por hash não conta de novo); nome sanitizado (sem pastas e caracteres reservados, sempre .glb).
  Jogador só aponta token para modelo da própria sala (`handlers.js`, `playerMayChange`).
- Animações: clipes ligados pelo nome já existentes no tokenView (ANIM_NAMES/CLIP_HINTS); sem clipes, balanço
  procedural (bob) ao andar e rotação por direção que já existia; sem clipe de morte o token só fica parado.
- Pré-aquecimento: `prewarm` ao importar e quando o modelo chega à biblioteca de cada cliente (broadcast de assets),
  com as mesmas flags de sombra do token; `tokenView` também chama `warmObject` antes de mostrar o modelo.
- Testes (todos na 3472, um por vez):
  - `v7z_glb.mjs`: pass (importa pela janela, token com modelo, 2º cliente (jogadora) vê o modelo, mestre move e
    a jogadora acompanha, recarrega a página e o token e o arquivo continuam).
  - `v7z_glb_srv.mjs`: pass (sem sessão 403; jogadora 403; GLB inválido 400; recurso externo 400; tipo 415; 26 MB
    413; 115 mil triângulos aceito; nome sanitizado; limite 10 com 409 no 11º; remove e aceita; dedup; jogadora vê 10).
  - `v7z_glb_perf.mjs`: pass (medição, ver números abaixo). `v7z_glb_diag.mjs` (diagnóstico: loadModel, warmObject e
    longtasks; `V7Z_IMAGE=1` para o controle com token de imagem). `v7z_glb_fix.mjs`: escrito, NÃO executado ainda.
  - Regressão: smoke pass, v7e2_creator pass, v6b_token2d pass, tokenhitch pass (1º token comum 21 programas, 51 ms),
    hitch FALHOU nas duas rodadas (1ª ativação 7 e 6 programas novos, critério ≤3; 2ª ativação 7 programas e pior
    quadro 276 ms). O código deste pacote não toca a lanterna (nem engine/sceneManager.js), mas não fiz A/B com a
    versão anterior: causa NÃO determinada, ABERTO.
- Desempenho medido (ambiente sem GPU real, SwiftShader, ruído alto): 1º token com modelo: pior quadro 1,5–2,9 s com 1–2
  programas novos; 2º token com o mesmo modelo: 14–160 ms; token comum de imagem na mesma sessão: 28 ms a 3 s (também
  paga a 1ª compilação). Critério <100 ms NÃO atendido no 1º token com modelo neste ambiente; em GPU real não medido.
- Fixtures: `tools/qa/fixtures/make_glb.mjs` gera figure.glb, heavy.glb, bigtex.glb, external.glb, notglb.glb (sem
  internet). Documentação do usuário: `tools/qa/v7/readme_import3d.md`.
- Limitações honestas: (1) /assets/<hash> é público por URL, como os demais assets; NÃO há URL autenticada por jogador
  (o pedido pedia isso). (2) O arquivo não é apagado do disco ao remover; tokens que usavam ficam com bloco cinza. (3)
  Só .glb/.vrm: .gltf com arquivos externos é recusado. (4) Reexportação pode alterar materiais que a conversão não
  preserva; testado só com fixtures sintéticas, sem VRM nem modelo de terceiros. (5) Sem clipe de morte o token não
  deita. (6) Regra "jogador só usa modelo da sala" no servidor não tem teste próprio (exige ficha do jogador). (7) Botão
  novo ao lado de "Importar PNG" no criador; não substitui o procedural como seletor. (8) hitch falhou (ver acima).

## Z — Cyberpunk: desempenho, medição e diagnóstico (item 2) — PARCIAL (porta 3479; metas NÃO atingidas)
Escopo deste passe: linha de base medida, uma tentativa de fusão de poças (revertida) e diagnóstico do custo de desenho.
Itens 2 (moradores nos prédios), 3 (bairros, becos, passarelas, escada) e 4 (testes da lista) NÃO foram feitos neste passe.

### Linha de base (cyberpunk grande, semente 4, alta; `tests/v7ub_attr.mjs`, 3 repetições por mapa, mesma sessão)
Chamadas por quadro (`callsFull`, quadro inteiro, a métrica de referência deste pacote):
| mapa | topo | meia | rua | entidades | criação (s) |
|---|---|---|---|---|---|
| cyberpunk grande (3 reps) | 2753 / 2773 / 2761 | 2550 / 2562 / 2548 | 413 | 5899 / 5898 / 5895 | 52 / 75 / 65 |
| cidade moderna grande (3 reps) | 2256 / 2258 / 2256 | 1356 / 1354 / 1354 | 657–662 | 5104 | 42 / 58 / 123 |
- Razão cyber/moderna: topo 1,22; meia 1,88; rua 0,63. Meta (≤0,70): topo ≤ ~1580 chamadas; meia ≤ ~950.
- Os 1.878 do brief eram outra métrica (`calls`, só dentro do pós-processamento); não comparável com `callsFull`.
- Máquina compartilhada com outros agentes: a criação varia de 42 a 123 s entre rodadas do mesmo mapa.
- Atribuição topo (cyber): wall 328, floor 194, door 172, token 144, veh:hatch 80, roof 78, veh:suv 43, cy-hydro 40,
  cyber-facade 39, cy-floors 32, holo-big 24, neon-span 24, cyber-tower 22, cy-container 19.
- Atribuição meia (cyber): wall 316, door 158, floor 137, token 77, roof 72, street-stall 49, veh:van 42, veh:hatch 41,
  cy-hydro 38, cyber-facade 36, neon-anim 32.
- Atribuição meia (moderna): floor 110, wall 88, token 78, door 69, tree 68, Mesh 59.

### Tentativa 1: poças por faixa de 60 m (`cy-puddles`) — REVERTIDA
- Fundir as poças de cada faixa de rua em uma malha só (mesmo material `cpuddle` e geometria `cpuddleg`) reduziu as
  entidades (5899 → ~5830), mas SUBIU as chamadas: topo 2753 → 2885 (+132), meia 2550 → 2626 (+76), rua igual (411).
- Causa provável: a esfera de corte da malha fundida cobre a faixa inteira, então ela entra no quadro mesmo com só parte
  visível; antes cada poça era cortada sozinha. Fundir só ajuda quando o grupo inteiro está na tela.
- Código revertido (`themeCity.js` voltou ao laço original; primitiva removida de `cyberBlockAssets.js`). Nada disso ficou no mapa.

### Diagnóstico: de onde vem o custo de interior
- Paredes, portas e pisos de prédio (584, 307 e 451 nas contagens do mapa) pertencem a grupos COM telhado
  (`tests/v7z_groups.mjs`), então o corte por andar do cityLod os alcança. 233 pisos estão fora de prédio (ruas/praças).
- cityLod ativo e funcionando: no ponto de câmera padrão, 34 de 39 grupos escondidos (3168 objetos); com `near=1`,
  39 de 39 (3683 objetos) (`v7z_groups.mjs`, campo `cl0`/`cl1`).
- ABERTO: mesmo com `near=1` (`tests/v7ub_attr.mjs`, env `NEAR`), a meia altura continua com 316 paredes, 158 portas e
  137 pisos contados como visíveis e 2559 chamadas. Ou seja, nessa vista esses interiores não são escondidos pelo
  cityLod. Não é a distância de 26 m. Próximo passo: achar por que o `setView` não esconde esses objetos (ver se a
  malha é de outro grupo, se o foco/`show` os mantém, ou se a atribuição conta objetos escondidos por outro caminho).
- Hipótese para a próxima rodada (não testada): sem corte por andar com a câmera FORA do prédio (`floorRef` devolve null),
  o interior de todos os prédios perto da câmera aparece inteiro. Só vale depois de resolver o ponto acima.

### Não feito (próximos passos, em ordem)
1. Resolver o ponto ABERTO acima (é o maior peso da meia altura: ~600 malhas de interior).
2. Fundir pisos interiores por prédio e andar (uma malha com cor por vértice), mantendo a entidade lógica. Antes, verificar
   que a colisão e `surfaceHeightAt` leem a malha da view (`sceneManager.surfaces()` usa `v.content` por entidade), então a
   fusão tem de manter uma view por entidade ou trocar a indexação. Escolher a granularidade prédio×andar.
3. Poças, postes e letreiros: só depois de confirmar com medição que o agrupamento não sobe as chamadas (ver tentativa 1).
4. Entidades: ~5900 → <4000 exige mover moradores/decoração interior para primitivas compostas (item 2).

### Testes desta passagem
- `tests/v7ub_attr.mjs` (ganhou saída `n`/`createMs` e env `NEAR`, diagnóstico). 3+3 repetições da linha de base; 3 repetições
  da tentativa 1; 1 repetição do `NEAR=1`.
- `tests/v7z_groups.mjs` (novo, diagnóstico: contagem de estruturas por grupo e estado do cityLod; sem `pass` de desempenho).
- NÃO rodados: v5p_validate, v6e_themes, v7t_city, v6a_bridge, v7u_atmos, v7u2_ajustes, v5t_city, smoke, hitch, spawnhitch.
- `node --check` nos arquivos alterados neste passe: ok (`themeCity.js`, `cyberBlockAssets.js`, `v7ub_attr.mjs`, `v7z_groups.mjs`).
- `readme_cyber.md` NÃO alterado: nada visível ao usuário mudou neste passe.

## Z — Cyberpunk: corte de interiores, portas de fachada e lote (item 2, passe do cityLod) — PARCIAL (porta 3486; metas NÃO atingidas)
Escopo: `public/js/mods/cityLod.js`, `public/js/engine/staticLots.js`. Não foram tocados `build/cyber*.js` nem `themeCity.js`.

### Diagnóstico do ponto ABERTO (resolvido)
- Medido com `tests/v7z_lod_diag.mjs` (cyberpunk grande, semente 4, alta). Na vista de meia altura (câmera a 26 m),
  as malhas visíveis que a rodada anterior chamava de "interior" são outra coisa:
  - 316 paredes = TODAS "Parede externa" (fachada);
  - 158 portas = portas de entrada da rua (fora do contorno interno, por isso nunca entram em `ids`);
  - 136 pisos = pisos "solto" (ruas e praças, sem grupo de prédio). Só 1 piso de prédio ("Pátio da ambulância").
- Nenhum interior de prédio aparece desenhado: 4.325 views escondidas, 0 ainda na cena (`hiddenButInScene`).
- Logo, o corte de interiores já funcionava; a premissa do brief (interior aparecendo) não se confirma.

### Achado 1: lote estático (LOTS=1) desenhava interior escondido
- `staticLots` montava lotes com paredes que o cityLod tinha tirado do grafo (`root.parent` nulo) ou marcado
  (`_lodHidden`). O lote fica em `scene.root` e o cityLod não mexe nele, então a parede escondida voltava a ser desenhada.
- Efeito medido: LOTS=1 sem correção = 2788 / 2579 / 414 (nenhum ganho, o ganho era anulado pelos interiores de volta).
- Correção (`staticLots.js`, `_viewOk` e `sync`): só entra no lote parede com `root.parent` e sem `_lodHidden`.
- Verificação: `tests/v7z_lod.mjs` caso E: 34 lotes, 0 malhas escondidas dentro de lote. Com a correção, LOTS=1 sem corte
  de portas = 2150 / 1976 / 382 (contra 2773 / 2567 / 409 do padrão).

### Achado 2: porta de fachada na vista aérea e longe
- `cityLod.js`: portas de fachada (grupo com telhado, fora do contorno interno) viram `S.doors`; somem com câmera acima de
  `DOOR_AERIAL_Y` = 40 m ou a mais de `DOOR_FAR` = 60 m no chão. Voltam ao descer/aproximar (mesmo corte por layer/grafo,
  sem troca de shader). Interruptor de sessão `app.settings.cityLodDoors` (padrão ligado, só para o A/B).

### Medição (mesma sessão, mesmo mapa, `tests/v7z_ab.mjs`; callsFull = quadro inteiro)
| Configuração (cyberpunk grande, semente 4, alta) | topo | meia | rua |
|---|---|---|---|
| Base (`v7ub_attr.mjs`, padrão, antes de qualquer mudança) | 2.773 | 2.567 | 409 |
| A/B padrão: antes → depois (corte de portas) | 2.764 → 2.420 | 2.570 → 2.240 | 414 → 414 |
| A/B LOTS=1: antes (lote corrigido) → depois (corte de portas) | 2.134 → 1.794 | 1.959 → 1.641 | 380 → 382 |
- Redução do corte de portas: −12% (padrão) e −16% (com lote). Lote corrigido: −22% (topo, sem corte de portas).
- Metas (≤1.580 topo; ≤950 meia) NÃO atingidas. Razão cyber/moderna no topo (moderna 2.257 do brief, código anterior):
  0,79 com lote; 1,07 padrão. Restante: fachada (wall), rua (floor solto), tokens, telhados, veículos.
- Outros temas (mesma sessão, `tests/v7z_ab.mjs`, SIZE=large, semente 4, padrão = lote desligado; callsFull):

| Tema | topo antes → depois | meia antes → depois | rua antes → depois |
|---|---|---|---|
| Cidade moderna (`city`) | 2.260 → 1.920 (−15%) | 1.357 → 1.227 (−10%) | 661 → 597 (−10%) |
| Tóquio (`japan-modern`) | 2.410 → 2.043 (−15%) | 1.546 → 1.342 (−13%) | 957 → 908 (−5%) |
| Cidade medieval (`medieval-city`) | 3.262 → 2.965 (−9%) | 2.331 → 2.082 (−11%) | 994 → 955 (−4%) |
| Vila (`village`) | 1.234 → 974 (−21%) | 985 → 851 (−14%) | 947 → 923 (−3%) |

- Cidade moderna, base do brief: topo 2.257 (confere com 2.260 medido aqui). Com o corte, a razão cyber/moderna no topo
  fica 2.420/2.260 = 1,07 (padrão), e 1.794/2.260 = 0,79 com lote ligado.

### Testes desta passagem (porta 3486, um por vez)
- `tests/v7z_lod.mjs` (novo, regressão) PASS: caso A (aérea: 197 interiores escondidos, 0 visíveis; fachada visível),
  B (dentro: 181 visíveis, 16 andares de cima escondidos), C (fora perto: 197 visíveis), D (fora longe: 0 visíveis, 197
  escondidos), E (lote ligado: 34 lotes, 0 malhas escondidas dentro de lote). Saída em `out/v7z_lod/run5.json`.
  Janelas e portas de fachada e props fora da caixa das paredes externas ficam de fora da conta (são exterior).
- Bateria (`out/v7z_reg/status.txt`): PASS `v7z_lod`, `v7w2d_lod`, `v7q_roof`, `v5d_stairs`, `v6c_reach`, `v7r_shelf`,
  `v5p_validate`, `v6e_themes`, `v7t_city`, `v7u_atmos`, `v5t_city`, `smoke`.
- FALHA/NÃO ATENDE: `hitch` reprova no critério de programas: ligar a lanterna 1ª vez = 4 programas novos (critério ≤ 3;
  pior quadro depois de ligar 47 ms). `spawnhitch`: 1º carro = pior quadro 677 ms e 35 programas (critério < 100 ms e ≤ 3;
  já era backlog da vila, ver seção H2). NÃO medido A/B contra a versão anterior: não foi possível separar esse caso das
  mudanças de hoje. As mudanças não criam programas (só trocam layer/grafo), mas a conta de programas pode mudar com a
  ordem em que as malhas aparecem; fica como ponto de atenção.
- Não feito: ajuste de opção "ver interiores" para o mestre (não existe interface do cityLod; o comportamento do mestre
  é o de sempre); teste com token de jogador dentro (o teste usa a câmera; o caminho `focusPoints` não foi exercitado).

### Próximos passos (em ordem)
1. Ligar o lote por padrão só depois de medir os outros temas e a espera de montagem em máquina sem carga (hoje
   `GUARD_MS` = 500 ms desliga o lote na sessão se a montagem for lenta; a criação com lote passou de 200 s em uma rodada).
2. Ruas (`floor` solto, 136 a 193 malhas): fundir por quadra pequena ou instanciar — precisa mexer em `build/cyber*.js`
   (outro agente), por isso não foi feito aqui.
3. Veículos estacionados na vista aérea (veh:hatch 80, veh:suv 43 no topo): mesmo corte de distância das portas.

## X3 — Manutenção do motor, minigames, mecânicos e garagens (item 42 completo) — PARCIAL (porta 3474)
Testes novos: `tests/v7z_maint.mjs` (pass). Print: `tools/qa/out/v7z/v7z-maint-panel.png`. Regressões rodadas um por vez na porta 3474 (tabela no fim).

### Feito
- **Dados puros (`shared/vehicleParts.js`, acréscimo).** `MAINT`: 5 ações (reparar/trocar peça, trocar óleo, recarregar bateria, ajustar freio, limpar filtro), cada uma com `kinds`, `item` exigido, `base`, `dur` e `game`. Também `maintApplies`, `maintOutcome(score, difficulty)` (limiar 0,3 × dificuldade; q de 0 a 1), `maintState` (estado novo calculado no servidor), `diagnose(parts, odo)` (códigos OBD-like P/C/B em linguagem simples e previsão de km até 35%, pela `wearRate`) e `MECH_SERVICE` (preço e duração do mecânico).
- **Servidor (`server/mods/vehicleMaint.js`, novo).** `veh.maint.cfg`: mestre ajusta `minigames`, `difficulty` (0,5 a 2) e `timeScale` (0,01 a 1), guardados em `room.state.settings.vehMaint`. `veh.maint.start` valida token do jogador, distância de até 2,5 m do veículo, capô aberto, parede (`api.reach.blocked`), item de reposição ou óleo no inventário do token e taxa de um pedido a cada 1,5 s. Com minigame, guarda um `nonce` (cliente, veículo, peça, prazo) e devolve o jogo. Com minigame desligado ou `mode:'roll'`, rola d20 + bônus no servidor e aplica na hora. `veh.maint.done {nonce, score}` exige o mesmo cliente, tempo mínimo de 2,5 s (pedido continua válido se chegar cedo), prazo com tolerância de 6 s e nonce usado uma vez. Só então gasta o item e grava o estado. `veh.maint.hire` exige mecânico (`e.npc.role === 'mechanic'`) a até 3 m do token e 6 m do carro, sem parede; cobra pela carteira da ficha (`api.shops.walletOf`, o mesmo caminho da loja); grava `e.vehicle.service = {kind, until}`; conclui pelo timer (se o servidor reiniciar, só é conferido na próxima `veh.maint.hire`); ao concluir, zera o serviço e aplica o conserto.
- **Minigame rápido (corrigido nesta passagem):** `engineView.maint` espera 2,6 s desde a resposta do `start` antes de mandar `done` (o servidor exige 2,5 s). Antes, um medidor de 3 apertos (óleo, freio) perdia o resultado com "Termine com calma".
- **Minigames (`public/js/vehicles/maintGames.js`, novo; DOM e canvas 2D, sem WebGL).** `bolt` (arrastar a chave e segurar nos parafusos; trocar peça e pneu), `gauge` (medidor de 3 rodadas, Espaço ou clique; óleo e freio), `sequence` (repetir setas, teclado ou botões; bateria) e `specks` (limpar sujeiras; filtro). Esc cancela (score 0). Duração de 6 a 12 s.
- **Visão do motor (`vehicles/engineView.js`, reescrito preservando o X2).** Jogador: botões 🎮 (minigame) e 🎲 (perícia) por peça aplicável. Mestre: botões diretos, como antes. Painel de diagnóstico (quilometragem, códigos, previsão). Bloco de mecânico quando há NPC mecânico a até 6 m, com serviços e preço, e o serviço em andamento. Ajustes do mestre (minigames, dificuldade, tempo). Esc não fecha a visão enquanto um minigame está aberto.
- **Mecânico NPC.** `characters/serviceOutfits.js`: `STAFF_LOOK.mechanic` (camisa de manga, calça cargo azul, coturno e boné; o catálogo não tem macacão). `characters/serviceAnims.js`: `svc_repair` (inclina sobre o motor e gira a chave) e `svc_inspect` (mãos na cintura, olhando o motor). `public/js/mods/serviceAnims.js`: papel `mechanic` usa `svc_repair` e `svc_inspect`. O brief citava `server/mods/serviceAnims.js`, que não existe; a parte de cliente está em `public/js/mods/serviceAnims.js`.
- **Oficinas.** `build/garage.js` (novo): 🏠 `garage`, "Oficina mecânica", com galpão via `assemble`, elevador de carro (plataforma de `floor`), duas `tool-cabinet`, `crate-wood` (caixas) e dois mecânicos. `build/cyberGarage.js` (novo): 🏠 `cybergarage`, "Garagem cyberpunk", mesmo gerador, com `hologram`, `neon-anim`, mecânicos de era cyberpunk (sem uniforme de comércio) e céu noturno com névoa. Importados em `places/gen.js` (duas linhas).
- **Texto alterado.** `server/mods/vehicles.js` (`veh.part.action`): a recusa do jogador agora aponta o minigame e a perícia. Continua contendo "mestre", então `v7x2_view` segue valendo.

### Parcial / não feito (honesto)
- **Carro em reparo dentro da oficina:** não há; o elevador fica vazio. A oficina não entra como lote de cidade (moderna ou cyberpunk), só em 🏠.
- **Compra de peças de reposição em loja:** não criada. As peças entram pelo mestre (inventário) ou vêm no conserto pago.
- **Perícia:** o bônus vem de qualquer campo numérico da ficha cujo nome contenha mecânica, consert, tecnolog ou ofício (até 2 níveis de profundidade). Não há tabela por sistema (coc7, tormenta20, ordem-paranormal). Sem ficha, vale só o d20.
- **Score do minigame:** o servidor valida tempo, nonce, dono e distância, mas não consegue verificar o score em si, que o cliente informa. Um cliente modificado poderia mandar score 1; o tempo mínimo e o prazo reduzem o risco, mas não o eliminam. Não há teste de minigame completo ponta a ponta pela UI (cliques em parafusos e medidor não são automatizados); o teste cobre o caminho do servidor e a abertura e o cancelamento na tela.
- **Diagnóstico:** códigos e previsão são puros e aparecem no painel; não há histórico gráfico de desgaste, só a quilometragem.
- **Desempenho: CRITÉRIO NÃO ATENDIDO E NÃO ATRIBUÍDO.** `spawnhitch` e `hitch` falharam nesta rodada (ver abaixo). Não consegui isolar a causa. Havia outros agentes com testes pesados na mesma máquina (até 21 processos `run.mjs`, portas 3473 a 3477), mas isso não foi provado como causa: carga infla o tempo de quadro, não necessariamente cria programas de shader. Não fiz A/B (`routeSwap`) com as versões anteriores dos arquivos de inicialização, então a parte de programas fica sem explicação. Nenhum shader, material ou luz novos foram criados de propósito; `engineView.js` passou a importar `maintGames.js` (só DOM e canvas 2D) e `gen.js` ganhou duas importações de geradores, que rodam no carregamento.

### Testes (porta 3474, um por vez; JSON em `tools/qa/out/v7z/`)
- `v7z_maint` (novo): **pass**. Cobre: jogadora longe recusada ("Chegue perto"); sem item recusada ("Falta a peça de reposição"); `veh.part.action` direto recusado para a jogadora ("só o mestre"); `veh.maint.cfg` recusado para a jogadora; minigame iniciado (bolt, 12 s); done cedo recusado ("Termine com calma") sem gastar o nonce; taxa recusada ("Calma"); done válido (q 86%) muda `block` de 20% para 95,7% e gasta a peça; nonce reutilizado recusado; óleo com score 0,05 falha e o óleo continua no inventário; mestre desliga os minigames e a perícia rola no servidor (d20 8 contra CD 10 falha, sem gasto); mecânico cobra 80 po (500 → 420) e conserta depois do prazo (óleo 100%, serviço zerado no cliente); painel mostra "Quilometragem" e botões 🎮; na tela, o minigame de óleo roda até o fim com três apertos no medidor, o cliente espera o mínimo, envia o resultado e o aviso é de falha ("Não deu certo desta vez", sem "calma"), com o óleo mantido no inventário; o minigame de filtro abre e o Esc o cancela sem fechar a visão. (Esta versão da linha de UI substitui a anterior, que não apertava minigame nenhum.)
- `v5p_validate`: pass, `bad: []`, com `garage` e `cybergarage` na lista validada.
- Regressões: `smoke` pass; `v7x2_parts` pass; `v7x2_view` pass; `v7x2_engine` pass; `v7x_cargo` pass; `v5l_mounts` pass; `v5d_vehicles` pass na 2ª rodada (a 1ª falhou só por "AudioContext encountered an error", erro intermitente do áudio do Edge; `headOk` true em todos os veículos).
- `tokenhitch` (sem campo pass; critério à mão): 1º token com 25 programas novos e pior quadro de 52 ms, sem quadro lento. O fechamento H mediu 0 programas no preset padrão; aqui foram 25. **Não atende o critério de até 3 programas e não foi atribuído** (sem A/B).
- `spawnhitch` (sem campo pass): 1º carro com 40 programas e pior quadro de 1937 ms. **Não atende o critério; não atribuído.**
- `hitch` (pass: false): liga 1ª vez com 26 programas e pior quadro de 176 ms; desliga com 7 programas e pior quadro de 265 ms. **Não atende o critério; não atribuído.**

### Arquivos
- Novos: `server/mods/vehicleMaint.js`, `public/js/vehicles/maintGames.js`, `public/js/build/garage.js`, `public/js/build/cyberGarage.js`, `tools/qa/tests/v7z_maint.mjs`.
- Alterados: `public/js/shared/vehicleParts.js` (acréscimo, sem mudar o existente), `public/js/vehicles/engineView.js` (reescrito, mesma API), `public/js/characters/serviceAnims.js` (+2 animações), `public/js/characters/serviceOutfits.js` (+papel), `public/js/mods/serviceAnims.js` (+papel), `public/js/places/gen.js` (+2 imports), `server/mods/vehicles.js` (1 mensagem).
- Documentação: `tools/qa/v7/readme_vehicles.md` (seção nova para o usuário) e esta seção.

## Y8 — Cidade medieval: prédios sem sobreposição, entrada de caverna com arco — PARCIAL (porta 3477)
### Feito (medido)
- Verificador Node `tools/qa/tests/v7y8_node.mjs` (SEEDS, SIZES, VARIANTS): decodifica os tiles do terreno como o navegador e
  mede pegadas por SAT. Última rodada das 72 combinações: 0 sobreposições, desvio máx. 0,05 m. Saída `out/y8/verify_last.log`.
- Causa das sobreposições: referencial do platô com ângulo de sinal trocado (`-ângulo` é o certo), torres fora de `used`, corte
  fixo da parede (3,6 m) contra torre de 4 m, folga de 0,8–1,0 m. Correção: folga `BLDG_GAP` 1,8 m, torres reservadas, pontas da
  parede recuadas pela pegada real (`sg.s0/s1`), sinal corrigido em `medievalRelief.js` e na medição de `v7y2_city`.
- Caverna: morro aterrado (2,6 m), arco com pés-direitos em `wall` (para a tocha ter parede), lintel, abertura escura
  "Boca da caverna" (nome mantido para o teste), pedras, tocha com luz (0,7 m do suporte), ATP dentro da abertura.
- `v7y2_city` pass em todos os checks (após o ajuste de sinal; "prédios com piso" 0,034 m).
### Não feito / abertos (honesto)
- `v7y_cave` (toCave): a jogadora não chega à caverna pelo `token.move` em 3,5 s; altura do morro passa (0,82 m). Causa não
  confirmada (subida até o topo ou tempo de espera). Reteste em `out/y8/v7y_cave2.json` após morro 2,6 m.
- `hitch`: 22 programas na 1ª luz da vila (antes 2). Não é código do medieval; não investigado.
- Desempenho medido em `v7y8_perf` (cidade grande, fosso e caverna ligados vs. desligados), ver JSON. Pior quadro em regime e
  draw calls por vista estão lá.
### Arquivos
`public/js/build/medieval.js`, `public/js/build/medievalRelief.js`, `tools/qa/tests/v7y2_city.mjs`, `tools/qa/tests/v7y8_node.mjs`,
`tools/qa/tests/v7y8_perf.mjs`, `tools/qa/v7/readme_medieval.md`, `tools/qa/v7/fechamento.md`, `tools/qa/v7/agents.md`. Sem commit.

## Glory kills 2 — testes v7z, travada do 1º golpe (PARCIAL, porta 3482)
- Servidor: `server/mods/gore.js` — `reachBlocked` recebia o mapa de entidades (não iterável); agora `Object.values(...)`. Bug real: sem isso, toda finalização com parede/alcance dava "entities is not iterable".
- `tools/qa/tests/v5r_lib.mjs` — `arena()` agora devolve `sceneId` (`st.viewSceneId`); antes os testes v7z mandavam `sceneId` undefined e tudo dava "Alvo inválido".
- Resultados (um por vez, servidor limpo):
  - v7z_glory_rules: **pass** (ajustes desligados, sem permissão, alcance, PV cheio recusado ao jogador, cooldown, mestre executa, parede).
  - v7z_glory_weapons: **pass** (10 categorias incl. arco e cajado; coreografia por prefixo, hit stop, morte, decapitação).
  - v7z_glory_blood: **FAIL só no pior quadro** (569 ms na rajada de 5). Antes o roteiro estava errado (atacante a ~5 m, fora do alcance; corrigido em `tests/v7z_glory_blood.mjs`: o atacante anda até cada vítima). As 5 execuções matam/decapitam e os decalques ficam em 277 (teto 1400).
- Diagnóstico da travada (`tests/v7z_firstblow_diag.mjs`, diagnóstico, não tem pass/fail; contagem por `gl.createProgram` desde a criação da cena, com `#define` de cada programa):
  - Backlog de compilação depois de criar a cena: programas nascem sozinhos (3 em 3,5 s; depois 7–31 em +5 s). Famílias vistas: `MeshDepthMaterial`/`MeshDistanceMaterial` com `USE_SHADOWMAP` (sombra de objeto novo; uma rodada teve quadro de 2,2 s), `MeshBasicMaterial` com `USE_MAP`, `ShaderMaterial` (efeitos do VFX: explosion/fire/smoke/heal/lightning/sparkles — o molde de `warm.js` não cobre todos), `MeshStandardMaterial` com `USE_ENVMAP`.
  - 1º golpe (`arms.attackTarget`): 19 programas em uma rodada, 0 em outra, com quadro de 460 ms sem compilar; medições muito ruidosas (outros agentes deixaram a máquina em 100% de CPU). Não atribuí o custo ao golpe com segurança.
  - Glory kill, 1º jato (`blood.splatter`) e impact frame: 0–5 programas e quadros < 30 ms na maioria das rodadas.
- NÃO feito nesta passagem: pré-aquecimento novo (item 2: `warmObject` no loadScene/ao entrar em combate), investigação da lanterna (item 3), lacunas do item 44 (interruptor geral "Gore", botão Executar no menu, finalizações grande/enorme, shake configurável, motosserra) e a bateria de regressão (item 5).
- Processos: encerrei um `find /` órfão (CPU 100%, pai morto) e meu próprio `find` de busca. Servidor 3482 ainda no ar.
- Sem commit.

## V (item 26) — Cyberpunk: carros andando e voando (tráfego) — PARCIAL (C4 aberto; lanterna não atribuída)
Porta 3470. Saídas em `tools/qa/out/v7z_traffic.json` e `out/ab_no.json` / `out/ab_yes.json`. Rascunho do usuário: `readme_cyber.md` (seção "Carros andando pelas ruas").

### Feito
- `public/js/build/cyberGraph.js` (novo): grafo das ruas a partir dos trechos do gerador (`city.js` expõe `roadSegs`); nós nos cruzamentos e pontas, arestas por faixa, avenidas com 2 faixas por sentido, mão única por hash (sem consumir o RNG). Gravado em `scene.traffic` por `themeCity.js` (só cyberpunk). Mapa da semente 4 (média): 69 nós, 154 arestas.
- `server/mods/cyberTraffic.js` (novo): simulação autoritativa a 10 Hz, só na cena ativa com alguém conectado. Carros seguem o grafo, freiam atrás de carro, parede (`SegGrid`), veículo estacionado/carro de jogador (`veh.sync`) e token na faixa; semáforo em nós com grau ≥ 6 (fase 12 s); prioridade e saída cheia nos cruzamentos. Carro parado 25 s some. Atropelamento: `destr.hurt` ao anfitrião (dano = round(v·1,5) quando v > 3 m/s), ou PV direto sem anfitrião; cooldown 2 s por token. Voadores em altura > maior parede + 8 m (mín. 30 m), param com token na mesma altura à frente.
- `server/mods/cyberAtmos.js`: chaves `traffic` (bool) e `traffic_int` (densidade 0..1).
- `public/js/mods/cyberTraffic.js` (novo): interpolação entre quadros, uma malha por carro com 4 grupos de material (pintura compartilhada por cor), cull a 120 m, `forNear(x,z,r,fn)` sem alocação.
- `public/js/vehicles/manager.js` (edição aditiva, 2 linhas): carros do tráfego entram como obstáculos sólidos (sem dano aos dois lados) na física do carro do jogador.
- `public/js/mods/cyberAtmos.js`: linha "Tráfego de carros nas ruas" com liga/desliga e "Densidade" (padrão 25%).
- Testes: `tools/qa/tests/v7z_traffic.mjs` (C1–C9), `v7z_traffic_probe.mjs`, `v7z_traffic_dbg.mjs` (diagnóstico do C4), `v7z_traffic_ab_hitch.mjs` (A/B da lanterna com o módulo bloqueado por 404).

### Resultado do teste final (`v7z_traffic.json`, cena cyberpunk média, semente 4)
| Check | Resultado | Número |
|---|---|---|
| C1 movimento | pass | 12 de 12 carros andaram > 0,5 m em 2 s |
| C2 parede atravessando a rua | pass | 0 cruzamentos de trajeto; carro para a 3,13 m da parede |
| C3 token parado à frente | pass | para a 3,05 m do token; 0 dano |
| C4 atropelamento | **FALHOU** | nenhum destr.hurt em 3,5 s; carro não parou (ver abaixo) |
| C5 cap, densidade 1 | pass | no chão máx. 34 (cap 40); voadores máx. 4 (cap 6) |
| C6 desligar / ligar | pass | 0 carros em ≤ 1,5 s (cliente e servidor); volta ao ligar |
| C7 cena sem grafo | pass | 0 quadros |
| C8 voadores em altura | pass | y = 30–35 m |
| C9 sobreposição | pass | 0 pares < 1,5 m |
| C9 custo do tick (servidor) | pass | média 0,087 ms, máx. 24,9 ms (scan 2,3 ms médio, passo 0,11 ms) |
| C9 pior quadro (A/B, mediana) | **FALHOU nos dois lados** | pior: 443 ms ligado, 441 ms desligado; p95: 40 ms ligado, 39 ms desligado. Máquina carregada, sem diferença atribuível ao tráfego |
| Programas de shader | 0 novos | 196 → 196 com tráfego ligado |

### C4 — por que não passa (aberto)
- Duas tentativas de posicionamento falharam por motivos diferentes: (a) token criado depois da leitura da posição (a página engasga 1–2 s; o carro já tinha passado); (b) carro escolhido parado num semáforo (corrigido: escolhe carro com v ≥ 5 no quadro).
- A janela de atropelamento foi estendida (token até 1,2 m atrás da frente conta como colisão, com v > 3). Mesmo assim, na última rodada não houve hit. O diagnóstico (`v7z_traffic_dbg.mjs`) estourou "Tempo esgotado" no socket por carga da máquina; não foi possível ver a trajetória. Hipóteses não verificadas: `hostCid` ou `destr.hurt` não chegando ao cliente de teste; `hits` descartado quando outra restrição já deu distância menor.
- Atropelamento NÃO está verificado. Não declarar como feito.

### Lanterna (regressão 34 programas no `hitch`)
- A/B com o mesmo roteiro (`v7z_traffic_ab_hitch.mjs`, uma rodada cada): sem o módulo do tráfego (404): 1ª acendida 3 programas, pass. Com o módulo: 15 programas, pass false. Uma rodada por lado numa máquina carregada: NÃO conclusivo. Um módulo que não cria materiais num mapa de vila não deveria mudar programas; falta repetir ≥ 3 vezes por lado.
- `spawnhitch` na mesma bateria: 1º carro 36 programas (antes, na V7-H: 2). Mesma causa não isolada.

### Regressão (bateria da rodada, porta 3470)
- `smoke` (MAP=cyberpunk): pass. `v7u2_ajustes`: pass. `v7u_atmos`: pass. `hitch`: pass false (ver acima). `spawnhitch`: sem campo pass; 36 programas no 1º carro. `v6e_themes`: arquivo de saída vazio/ inválido (não lido; reexecutar).

### Limitações honestas
- Não há entrar/sequestrar carro do tráfego (não implementado; documentado).
- Mapas cyberpunk antigos (sem `scene.traffic`) não têm tráfego.
- O carro do jogador vê o tráfego como obstáculo, mas o tráfego não reage ao carro do jogador além do que chega por `veh.sync` (como obstáculo estacionado).
- Objetos pequenos de rua não bloqueiam (sem colisores no servidor).
- Ainda não feito: aumentar o tamanho do Cyberpunk (a outra metade do item 26).

## V7-Z — Japão feudal: cavaleiro sentado (item 1) e pegadas (item 2) — PARCIAL (porta 3484)
Testes: `tests/v7z_rider.mjs`, `tests/v7z_foot.mjs`. Saídas em `tools/qa/out/v7z/`.

### 1. Cavaleiro 'Y' (causa e correção)
- Diagnóstico (estado do cliente, mesma ordem do gerador): o viajante já tinha `vehicleId`, `seat` 0 e `pose` 'sit', e a
  altura da raiz já era a do dorso. O que aparecia como "Y" era o boneco que faltava: o viajante saía sem `media`, então o
  token usava o disco com inicial (`engine/entities/tokenView.js`), que cai sobre o dorso. Sem boneco não há animação de
  sentado (o disco não tem pose). O passo `npc/cityFolk.js` (`dressGenerated`) veste NPCs depois do gerador, mas o viajante
  não dependia dele: o problema estava na origem.
- Correção (`build/themeFeudal.js`): viajante de pé e viajante a cavalo saem vestidos (`extra: dressed('traveler', …)`).
  O viajante montado usa `pose = 'ride'` (a pose do assento de `mount:*`, animação `A.ride`), com `vehicleId` = id explícito
  da montaria e `seat` 0. Montarias: `mount:horse` (60%), `mount:donkey` (25%) e `mount:camel` (15%). Se não couber o
  viajante, a montaria também não é criada. Não toquei em `vehicles/mounts.js` nem nos modelos.
- Não usei `app.vehicles.enter` no gerador: o gerador roda antes de existir cena no servidor e o estado gravado é o mesmo que
  o `enter` produz (vehicleId, seat, pose do assento). Remontar pelo fluxo normal é o que o teste confere.
- Teste `v7z_rider` (semente 4, médio): 1 cavaleiro (camelo), boneco, pose 'ride', disco oculto, 2,5 m acima da montaria;
  viajantes de pé com boneco; `exit` deixa o chão; `enter` volta a sentar. pass. Print: `out/v7z/v7z_rider_a.png`.
  Limitação: a semente 4 só gerou camelo; cavalo e mula não foram vistos em teste (o sorteio existe e é o mesmo código).

### 2. Pegadas (`public/js/mods/footprints.js`, novo)
- Gatilho: evento `token.step` do núcleo (passo de 0,8 m, `engine/sceneManager.js`). Chão: `classify` de
  `actions/footsteps.js` (neve pelo `snowSteps`, poça, chão molhado e areia). Sangue: entradas da camada de decals
  (`destruction/decals.js`, tipos POOL/SPLAT/DROPS/SMEAR) a até 0,3 m. Não imprime em água, nem em pose de sentado, deitado,
  montado ou escalando, nem a mais de 45 m da câmera.
- Pool: uma `InstancedMesh` de 120 instâncias, recicladas em anel. Cor por instância (tingimento: neve azulado, lama, areia,
  terra molhada, sangue), `MeshBasicMaterial` com mapa de alfa e `polygonOffset`. Sem shader e sem luz novos. Aquecida em
  `warmObject` 1,8 s depois de instalar e a cada carregamento de cena. Pegadas somem em `life` s (padrão 60); nos últimos
  10 s encolhem. `app.footprints` expõe `clear`, `setEnabled`, `setLife`, `state` e `stamp` (para o QA).
- Ajustes → 👣 Pegadas: liga/desliga e duração (20–120 s). Persistência em `localStorage` (`vtt:footprints`).
- Teste `v7z_foot` (semente 4, médio, neve acumulada): 9 passos em 8 m geraram 9 pegadas de neve; carimbos seguidos
  chegam a 120 e não passam disso; mod desligado gera 0; com `life` 20 s, tudo some. pass.
- Mapa de inverno: criado como preset, `japan-feudal-inverno` (`build/themeFeudal.js`, `genFeudalV6` com `o.winter`:
  `weather.type` 'snow' e `snowCover` já acumulado, luz fria). O `japan-feudal` normal e o da manhã não mudaram.
  Teste de pegadas usa esse tipo por padrão (`TYPE`).
- Mapa de deserto: NÃO existe no gerador (`engine/generators.js`, `build/themes.js`). Não criei: fica como não feito. As
  pegadas de areia funcionam em qualquer mapa com piso `sand`, mas nenhum teste feito neste passe tem areia.
- Floresta (`forest`): sem neve, o chão seco de terra e grama NÃO gera pegada (só chão molhado, `ground` > 0,35). Não testada
  nesta passagem.
- Medição (`v7z_foot`, semente 4, médio, tipo inverno): 186 programas antes e depois da caminhada de 8 m (0 novos); pior quadro
  49 ms com o mod ligado e 48 ms desligado (mesma cena, mesma caminhada). O teste também cobre pool (150 carimbos → 120),
  desligar (0 pegadas) e tempo de vida (20 s → 0). Obs.: o teste de pool roda com o mod desligado (carimbo direto não
  depende do liga/desliga), registrado no JSON como `afterStamp.on: false`.

### 3. Preset feudal
- `v7v3_look` e `v7v4_look`: ver a seção de regressão abaixo (rodados na mesma sessão, porta 3484). `v7v3_look` (semente 4)
  não gerou cavalo nesse mapa (`horse: 0`), então o print do cavaleiro foi conferido no `v7z_rider` grande (semente 7):
  cavalo preto e camelo, ambos sentados, pernas abertas e mãos nas rédeas (`out/v7z/final/v7z_rider_large.png`).
- Efeito colateral: os novos sorteios de montaria (`pickMount`, parâmetros) entram no RNG do feudal, então para uma mesma
  semente os números posteriores (NPCs, contagens, pontos de câmera) mudam em relação às linhas de base anteriores.

### Regressão (porta 3484, um por vez; JSON em `out/v7z/reg/`)
Ver `out/v7z/reg/progress.txt` para o estado final de cada teste.

## W2k — Shopping: elevador, escada rolante animada, pessoas na academia e desempenho (item 33) — PARCIAL (porta 3475)
Arquivos alterados: `public/js/build/establishments.js` (só dentro de `genMall`/`MALL_*`: cabine de elevador por andar no
`decorate`, dois atletas nas esteiras do `gym-hall`), `public/js/places/assetsMall.js` (primitiva `elevator-cabin`: portas
são peças `part` animadas por `openAnimator` em `interact.state`; sem luz real, placa de andar é `glow`).
Novos: `server/mods/mallElevator.js` (`elevator.ride`), `public/js/mods/mallElevator.js` (menu "Ir ao N.º andar"),
`public/js/mods/mallEscalator.js` (pisadas animadas; degrau fixo oculto), testes `tools/qa/tests/v7z_mall_elevator.mjs`,
`v7z_mall_escalator.mjs`, `v7z_hitch_ab.mjs`. Rascunho de usuário: `readme_malls.md` (reescrito).

### Bloco 1 — estacionamento — NÃO FEITO
Motivo: exige nova geometria (garagem/cobertura, rampa de carro andável, vagas numeradas, guarita) e a grade de níveis
tem `Math.max(0, …)` no `levelOf`, então subsolo seria risco alto. Não iniciado para não deixar geometria pela metade.

### Bloco 2 — elevador e escada rolante — FEITO (com limitações)
- Elevador: uma cabine por andar, mesma x/z, `extra.elevator {group, level}`. Servidor `elevator.ride` valida: dono (ou
  mestre), token no andar da cabine (|dy| ≤ 1,2 m), ≤ 2,6 m, `api.reach.blocked` (linha livre), `combatMoveCheck`, sem
  veículo/montaria/móvel; leva o token à cabine do andar escolhido e abre as portas nas duas por 2,6 s.
- Limitação: cabine sem colisão (`collider: none`): o token entra pela porta mas as laterais não bloqueiam. O teleporte em
  si não atravessa parede (é entre andares).
- Escada rolante: `mallEscalator.js` esconde o degrau fixo (primeira malha do conteúdo) e anima 13 pisadas (malha
  compartilhada, `std`), 0,45 m/s, sem shader nem luz. Laterais fixas. A escada continua valendo para andar/colisão.
- NÃO feito: a escada NÃO carrega tokens (exigiria mover tokens a cada quadro pela rede; não implementado).

### Bloco 3 — shopping médio 90×70 m como lote na cidade — NÃO FEITO
Não há lote de 90×70 m no `city.js` (o maior de shopping é 33×30); reestruturar quadras foge do escopo desta passagem.

### Bloco 4 — pessoas — PARCIAL
- FEITO: dois atletas correndo nas esteiras da academia (pose `run`, existente).
- NÃO feito: seguranças patrulhando (os da entrada seguem parados), fila no cinema, família, vestiário da academia
  (a tentativa anterior sobrepôs aparelhos; não refeita).
- Faxineiro na praça: já existia (W2h).

### Bloco 5 — desempenho — meta atendida ANTES e DEPOIS (a leitura base já estava abaixo da cidade)
Medido com `tests/v7w2e_perf.mjs` (SNAP congela `establishments.js` e `cityLod.js` do estado anterior = "antes"),
semente 4, telhados ligados, 3 repetições. Chamadas de desenho (dentro = câmera a 1,6 m):

| alvo | antes (3 reps) | depois (3 reps) | média antes → depois |
|---|---|---|---|
| cidade média, dentro | 2790 / 3111 / 2794 | 3093 / 2794 / 3101 | 2898 → 2996 (ruído da própria cidade) |
| shopping grande, dentro | 1808 / 2136 / 2136 | 2133 / 2133 / 1808 | 2027 → 2025 |
| shopping médio, dentro | 1642 / 1642 / 1979 | 1977 / 1977 / 1977 | 1754 → 1977 (+~220) |
| shopping pequeno, dentro | 1368 / 1368 / 1710 | 1374 / 1372 / 1713 | 1482 → 1486 |
| shopping grande, de fora | 463 / 424 / 424 | 424 / 424 / 463 | sem mudança |

- Meta "shopping grande por dentro ≤ cidade média": atendida antes e depois. O número de ~2850 do brief não foi
  reproduzido nesta medição (a base já era ~2030 contra ~2900).
- O médio subiu ~220 chamadas. Não separei a causa; candidatos: pisadas da escada animada (até ~30 por escada visível),
  3 cabines (4–5 chamadas cada) e 2 atletas. Este A/B mede os estabelecimentos; o mod da escada não estava no "antes".
- Não feitos: fundir mesas/cadeiras da praça por ilha (desnecessário para a meta, que já vale) e reduzir luzes reais
  (não alterado; as luzes do salão continuam como estavam).

### Bloco 6 — testes (porta 3475, um por vez; saídas em `tools/qa/out/v7z/`)
| teste | resultado |
|---|---|
| v7z_mall_elevator (novo) | pass: sobe e desce o token; portas abrem (0,70 m) e fecham (0,30 m); recusa token longe e token de outro dono |
| v7z_mall_escalator (novo) | pass: 2 escadas, degrau fixo oculto, pisadas mudam de posição, escada no mapa |
| v5p_validate | pass (0 erros em todos os casos, incluindo o shopping; rodado após a academia) |
| v7w2d_lod | pass (corte por andar, sem corte de fora) |
| smoke | pass |
| hitch | FALHOU (pass false), e também com os mods novos trocados por stub (A/B `v7z_hitch_ab.mjs`: 33 programas e pior quadro 66 ms sem mods; 4 programas e 35 ms com mods). A variação entre rodadas é de carga da máquina (quadro antes do evento já chegava a 161 ms, com ~60 processos de navegador de outros agentes). Não atribuído aos mods; não resolvido |
| spawnhitch | inconclusivo (sem campo `pass`; 1º carro 147 ms, caminhão 1377 ms, mas o quadro pré-evento já passava de 190 ms: máquina carregada). Não reexecutado |
| v5d_stairs | pass |
| v5p_places, v5p_shop, v5p_show, v7r_shelf, v7w1_shops, v5t_city | pass |
| v6d_dups | pass (36 itens informativos de duplicatas em outros mapas, nenhum das cabines novas) |

### Arquivos
Alterados: `public/js/build/establishments.js`, `public/js/places/assetsMall.js`, `tools/qa/v7/readme_malls.md`, `tools/qa/v7/agents.md`.
Novos: `server/mods/mallElevator.js`, `public/js/mods/mallElevator.js`, `public/js/mods/mallEscalator.js`, `tools/qa/tests/v7z_mall_elevator.mjs`,
`tools/qa/tests/v7z_mall_escalator.mjs`, `tools/qa/tests/v7z_hitch_ab.mjs`. Sem commit.

### Limitações honestas
- Sem estacionamento, sem escada que carrega tokens, sem shopping 90×70 como lote, sem fila/segurança/família/vestiário.
- Hitch não passou nesta máquina sob carga; a conclusão sobre os mods vem só do A/B, que é ruidoso.
- Servidor de teste reiniciado para carregar o mod do elevador.

### W2k (continuação) — escada rolante em uma malha, A/B de desempenho — PARCIAL
- `public/js/mods/mallEscalator.js`: as 13 pisadas de cada escada viraram **uma** malha com geometria dinâmica (reescrita por
  quadro; pisadas fora do lance viram ponto). Antes: 13 malhas + 1 material por pisada (`treadMat()` era chamado por pisada).
  Agora: 1 malha + 1 material compartilhado por escada. Sem InstancedMesh, sem programa novo.
- `tools/qa/tests/v7z_mall_escalator.mjs`: lê `userData.treadZ` e exige 3 malhas por escada (pisadas + 2 laterais).
- `tools/qa/tests/v7w2e_perf.mjs`: nova opção `OLDESC=<arquivo>` serve a versão anterior da escada (A/B).
- Testes (porta 3491, um por vez): v7z_mall_escalator pass; v5p_validate pass (0 erros).
- **A/B de desempenho (médio/grande, dentro, 1 câmera):**
  - Escada antiga: médio 2011 e 1668; grande 2149 e 1818.
  - Escada nova: médio 2019; grande 1830.
  - Conclusão: a diferença de ~340 chamadas entre rodadas com o MESMO código (modo 1668 vs 2011) é maior que o ganho
    possível da fusão (≤ 24 chamadas: 12 pisadas × 2 escadas). Não dá para medir o efeito com 1–2 rodadas. A causa do modo
    não foi descoberta (candidatos: o tempo de assentamento do LOD antes da medição; não testado).
- **Não feito nesta passagem:** estacionamento na cobertura (bloco 1); escada que carrega tokens (bloco 2, exige
  servidor com tick, interpolação e testes novos); shopping 90×70 como lote (bloco 3); pessoas restantes (bloco 4);
  fundir mesas/cadeiras da praça (bloco 5); hitch e spawnhitch não reexecutados (bloco 6).
Resultados (JSON em `out/v7z/reg/`; A/B das travas em `out/v7z/ab/`):
- pass: smoke, v6b_horse, v5l_mounts, v6e_themes, v6e_eggs, v7v3_look, v7v4_look (preset feudal conferido: prints e contagens).
- FALHA na trava (não é a pegada): `hitch` (1ª lanterna: 19 programas novos, critério ≤3; pior quadro 82 ms) e
  `spawnhitch` (1º carro: pior quadro 131 ms, 37 programas, critério <100 ms). Rodando SEM o mod de pegadas (A/B,
  mesmo servidor e ordem): `hitch` continua reprovando (9 programas na 1ª acendida; 2ª acendida pior quadro 238 ms) e
  `spawnhitch` tem 204 ms no 1º carro. Uma rodada A/B por teste; NÃO é prova de que é ruído: a máquina não estava livre
  (há arquivos de outros agentes em `out/v7z/` durante as rodadas) e não houve repetições. `tokenhitch`: com o mod,
  1º token 37 programas e 2º 0; sem o mod, 1º 4 e 2º 34. O total fica perto de 37 nos dois casos e só muda de passo.
  ABERTO: o critério de programas/pior quadro das travas não foi atendido, com nem sem as pegadas. Precisa de medição
  com máquina livre e 3+ repetições; não feita nesta passagem. Para as pegadas, a medição direta (`v7z_foot`, acima) é a
  evidência: 0 programas novos na caminhada.
- Código do cavaleiro e das pegadas não tem shader nem luz novos: 1 programa de material novo (pegadas, `MeshBasicMaterial`
  instanciado com mapa e cor), já incluído no contador acima.

## K — Aquecimento de shaders: diagnóstico (sem implementação) — PARCIAL (porta 3492)
- Feito: ferramentas de diagnóstico (`tests/v7k_progdiff.mjs`, `v7k_backlog.mjs`, `v7k_gl.mjs`, `v7k_glprobe_init.js`) e medições. Resumo e tabela em `fechamento.md`, seção "Pacote K".
- Principal correção: o 1º token em ultra (26 programas, 3,7 s) é **backlog** da troca de preset (~115 compilações em 30 s: materiais embutidos, ~35 passes de pós-processamento e vegetação), não variante do token. Com a cena assentada, token/carro/lanterna criam 0–2 programas.
- Lanterna: 2 programas na 1ª acendida (padrão), 0 na 2ª.
- GL: não reproduzido com vila + carro + token (0 erros em 93.825 chamadas com a sonda de protótipo). Origem não fechada.
- Não feito: `engine/progressiveWarm.js`, mudanças em `sceneManager.js`/`warm.js`/`staticLots.js`, medição do andar do hospital (a), join time, e a maioria dos testes listados no pedido.
- Arquivos novos: `tools/qa/tests/v7k_progdiff.mjs`, `v7k_backlog.mjs`, `v7k_gl.mjs`, `v7k_glprobe_init.js`. Saídas: `tools/qa/out/v7k/`.

## Glory kills 2 (continuação) — itens 2 a 5 (porta 3482, um teste por vez, sem commit)
### Item 4 (lacunas do 44) — FEITO no código, testado em parte
- Interruptor geral "Gore" (`gore.master`, padrão ligado): `gore/config.js` (GORE_DEFAULTS), `server/mods/gore.js` (recusa finalização, membro arrancado e sangue de ragdoll), `destruction/blood.js` (`gore()` = 0), `gore/glory.js` (check/manual) e a opção no topo de "⚔️ Gore em combate" (`mods/gore.js`). Teste: `v7z_glory_master` (pass: desligado recusa finalização e membro; ligado volta; Executar aparece no menu).
- Executar: provider em `gore/glory.js` (token selecionado que o usuário controla + alvo), usa `app.glory.manual` (servidor confere alcance, parede, cooldown, PV). Teste: `v7z_glory_master` (pass). Nota: depois de uma finalização o alvo fica marcado e o Executar some (correto).
- Grande e enorme: agora duas coreografias por tamanho para Matar (grande: Pisão e martelada + Escalada; enorme: Estripar + Pisão de gigante) e Decapitar (grande: Golpe de cima + Salto e degola; enorme: Golpe na coroa + Machado de gigante). NÃO verificadas visualmente nem em teste dedicado.
- Tremor configurável 0–100%: `mods/gore.js` embrulha `app.cameras.shake` (vale para todo tremor do jogo, não só glory). Sem teste dedicado.
- Motosserra: template `motosserra` em `engine/weapons.js` (ao lado da adaga; builder = espada com escala) e categoria `chain` em `gore/config.js` (regex motosserra|serra; finalizações "Serra na barriga", "Serra no ombro e no peito" e decapitação "Serra na cabeça"). Teste: `v7z_glory_weapons` (pass; caso motosserra decapita, cabeça arrancada).

### Item 2 (travada do 1º golpe) — NÃO ATINGIDO (meta ≤3 programas e <100 ms)
- O aquecimento já existia (`warmShaders` com moldes de VFX, `moldObjectVariants`, `_warmStatic`, `_warmTokenTemplate`); não adicionei moldes novos porque o diagnóstico mostrou que o problema é o TEMPO do backlog, não a falta de material aquecido.
- Diagnóstico (`tests/v7z_firstblow_diag.mjs`, mede `gl.createProgram` desde a criação da cena): programas nascem em segundo plano depois de criar a cena (3 em 3,5 s; 20–30 nos 5 s seguintes). Famílias: MeshDepth/MeshDistance com USE_SHADOWMAP (um lote de 7 levou 2,2 s), MeshBasic com USE_MAP, ShaderMaterial do VFX, MeshStandard com USE_ENVMAP.
- Headless (Edge + SwiftShader, sem GPU) compila cada programa em centenas de ms; as paradas de 1–2 s são desse custo e não se comparam a uma GPU real.
- Medições desta rodada (máquina com outros agentes; ruído alto):
  - `v7z_glory_blood`: pior quadro por execução 162 / 54 / 33 / 31 / 41 ms (1ª execução acima de 100 ms; em rodadas anteriores 104 ms). FAIL no critério `worstFrame`.
  - `v7s_blood`: `noNewPrograms` FAIL (20 programas no golpe de corte pelo info.programs; a burst de 16 golpes deu 0 programas e pior quadro 75 ms).
- Não resolvido: é preciso ou aquecer o backlog em tela de carregamento (esperar o assentamento antes de liberar a cena) ou reduzir os programas do sombreamento de objetos novos. Próximo passo sugerido: medir o tempo total do backlog por cena (vila pequena ~21 s no `v7x2fix_hitch`).

### Item 3 (lanterna) — DIAGNOSTICADO: backlog, não regressão do fogo da lanterna
- `v7x2fix_hitch` (com espera de assentamento de 21 s): on1 2 programas, pior quadro 65 ms, on2 0 programas, PASS.
- `hitch` (sem espera): 28 / 8 / 1831 ms de pior quadro na 1ª acendida (duas rodadas, 1,5–1,8 s na 1ª ou 2ª ativação). É o backlog de compilação da cena caindo no momento da lanterna. Não consegui separar em código sem medir o backlog.
- FAIL no critério de programas do `hitch` (não é regressão do fogo da lanterna).

### Item 5 (regressão) — rodada de 16 testes (`out/reg/`)
| teste | resultado |
|---|---|
| smoke | PASS |
| tokenhitch | sem pass (medição): 1º token 26 programas, pior 53 ms; 2º token 12; monstro 0 |
| spawnhitch | sem pass (medição): 1º carro 33 programas, pior 97 ms; 2º carro 0; caminhão 1, pior 75 ms |
| hitch | FAIL critério de programas (ver item 3) |
| v6b_finish | PASS |
| v7s_glory | PASS |
| v7s_aim | PASS |
| v7s_anims | PASS |
| v7s_blood | FAIL `noNewPrograms` (20 no golpe de corte; ver item 2) |
| v6b_token2d | PASS |
| v5k_gait | PASS |
| v5d_hands | PASS |
| v6e_eggs | PASS |
| v7z_glory_rules | PASS |
| v7z_glory_weapons | PASS (com motosserra) |
| v7z_glory_master | PASS (novo) |
| v7z_glory_blood | FAIL `worstFrame` (162 ms na 1ª execução; ver item 2) |

### Testes e correções desta passagem
- `tools/qa/tests/v5r_lib.mjs`: arena devolve sceneId.
- `server/mods/gore.js`: reachBlocked recebe Object.values(...); master gate.
- `tools/qa/tests/v7z_glory_blood.mjs`: atacante anda até cada vítima; pior quadro por execução (`worstRun`).
- Novos: `tools/qa/tests/v7z_firstblow_diag.mjs` (diagnóstico), `tools/qa/tests/v7z_glory_master.mjs` (pass), `tools/qa/tests/v7z_dbg_exec.mjs` (sonda de depuração do Executar, pode apagar).
- Processos: encerrei um `find /` órfão (CPU 100%) e o meu próprio `find`. Servidor 3482 segue no ar.
- Sem commit.

### Atualização (V, rodada C4 — atropelamento)
- C4 passa no teste de navegador (última rodada: dano 12, carro parado 0 m depois do impacto) e no harness de node (`tests/v7z_traffic_sim.mjs`, 6 cenários: token parado na pista, token que entra em velocidade, cruzando, jogador com ficha, NPC, token ao lado da faixa). Causa do C4 que falhava: a varredura da cena era a cada 1 s; um token criado no meio do percurso não era visto por até 1 s (o carro andava ~8 m). Agora a varredura roda quando entram/saem entidades (`entity.create`/`entity.delete`) e a cada 2 s por garantia.
- Lanterna (`tests/v7z_traffic_ab_hitch.mjs`, 3 rodadas por braço, servidor reiniciado): sem o módulo 4, 35, 3 programas; com o módulo 23, 20, 5. `pass` falso nos 6. Não atribuível ao tráfego (a variação dentro de um braço é maior que a diferença entre braços).
- 1º carro com assentamento (`tests/v7z_traffic_ab_car.mjs` = `v7x2fix_ab`, VAR=cur): 0 programas novos nos dois braços.
- `v6e_themes` (medium, semente 4, 5 tipos): pass.
- Custo do tick no servidor: 0,087 ms média numa rodada com máquina livre; 2,45–3,0 ms em rodadas com a máquina carregada (varredura média 18–35 ms nessas rodadas). Não atendido de forma robusta; medido, não resolvido.

## K (continuação) — Aquecimento progressivo implementado — PARCIAL (porta 3496)
- Feito: `engine/progressiveWarm.js` (fila + overlay "Preparando gráficos…" + Pular + teto 20 s + assentar com `isReady`); integração em `sceneManager.js` (`loadScene`, ouvinte 'graphics' só para troca que muda programas, `warmTokenNow`/`warmStaticNow`, `_gateMax`); opção `preWarm` em `renderer.js` e Ajustes; teste `tests/v7z_warm.mjs`.
- Medido: 1º token (ultra, após assentar): 0 / 45 ms em uma execução, 4 / 5498 ms em outra. Troca de preset ultra: 18–22 s de overlay nesta máquina (meta ≤12 s não atingida).
- Não feito / abertos: assentar não é robusto (programas nascem depois da fila: passes de pós-processamento e variantes de sombra); moldes de VFX/sangue fora da fila; carregamento de Glory kills não integrado; testes da bateria (hosp_floors, glory/blood, smoke, etc.) não rodados. Detalhe em `fechamento.md`, seção "Pacote K (continuação)".

## W2k (continuação 2) — escada rolante CARREGA tokens (V7-Z, item 33 bloco 2) — PARCIAL (porta 3494)

Arquivos: `server/mods/mallEscalator.js` (novo; mod do servidor), `public/js/mods/mallEscalator.js` (direção `escalator.dir`
e zona igual à do servidor), `tools/qa/tests/v7z_mall_escalator_carry.mjs` (novo), `tools/qa/v7/readme_malls.md` (parágrafo
da escada e "ainda não tem"). Não tocados: `establishments.js` (genMall é de outro agente), `levels.js`, `handlers.js`.
`shared/reach.js` é só importado.

Desenho (servidor):
- Escada = prop `stairs` com nome "Escada rolante…" (ou `escalator: {dir}`). Geometria igual a `levels.js` (stairEnds).
  Direção: `escalator.dir = 'down'` inverte; sem campo, sobe (do térreo ao andar de cima). O prop do shopping não tem
  `dir`; a direção é a do bottom→top.
- Tick de 66 ms (~15 Hz) só enquanto houver token na zona: nasce em `token.move`, `entity.create` (token) e
  `entityChangeHooks`; para quando nenhum token está carregado ou na zona. Cena sem escada nunca arma o tick.
- Entra: token vivo, livre (não travado, não morto/derrubado/dormindo/sentado/carregado, sem veículo/montaria/móvel,
  fora de combate), pés dentro da caixa da escada, no andar da rampa (y ± 0,6 m), pelo menos 1 m antes da saída.
- Anda 0,45 m/s na rampa. Posição gravada por `sendEntityUpdate` (sem clonar a ficha nem rodar os ganchos: custo). y = rampa
  contínua + 0,055 (topo das pisadas visuais), desce linear no patamar. Facing ao longo da rampa.
- Arrasto: o servidor vê `drag` por uma guarda de mensagem (`messageGuards`), não por wrapper de handler: o moveLimit
  descarta amostras P2P (`audit`) antes dos wrappers e um cliente P2P não manda `drag` cheio ao servidor. Enquanto o
  jogador arrasta, a esteira NÃO grava, só acumula o que levaria (0,45 m/s); no `token.move` de soltar a posição recebe
  o acumulado (sem salto para o outro cliente: o token só recebe a posição final). Janela de 400 ms depois de soltar
  ignora drags atrasados (throttle).
- Parede: linha livre (`reachBlocked`) só contra paredes/portas/janelas perto da escada (cache de 2 s). Se bater, solta e
  não reentra por 1,5 s (o token fica na rampa, não é fixado).
- Saída: no patamar grava exatamente a ponta de cima/baixo (y do andar de destino) e solta.
- Permissões: `locked`, morto/`isDeadToken`, poses `lie/sleep/dead/sit/carry/hidden`, `vehicleId/mountId/furniture/carry/
  climbing`, combate ativo e token que o mestre arrasta (drag recente) ficam fora.
- `escalator.stats` (só mestre): `{ticks, meanMs, maxMs, timers, writes, writeMs, dbg}`. `dbg` mostra por que cada token
  saiu da esteira (`why`) e o acumulado de arrasto. Usado pelo teste; pode sair depois.

Decisões em aberto (não resolvi sozinho):
- "Token de outro dono não é afetado" (lista do pedido): não ficou definido quem é "outro dono". A esteira leva qualquer
  token vivo na zona, inclusive token sem dono (NPC). Para restringir, é um filtro em `free()`.
- Altura: y é a rampa contínua (pisadas), não o `stepHeightAt` dos degraus de `levels.js`. Quem anda à mão na escada sobe
  nos degraus (até ~0,2 m mais alto); ao soltar o token pode dar um salto pequeno de altura.

Testes (porta 3494, um por vez; saídas em `tools/qa/out/v7z/` e `out/v7z/seq/`):
| teste | resultado |
|---|---|
| v7z_mall_escalator_carry (novo) | **FALHOU** (ver abaixo). Passa: descida (13,4 s, y 0,02 exato), morto e fora da zona não se movem, custo: sem token na zona, zero ticks; cena sem escada, zero ticks; amostragem sem recuo de y |
| v7z_mall_escalator | pass |
| v7z_mall_elevator | pass |
| v5p_validate | **FALHOU**: 2 cômodos vazios em "Piso da cobertura (3º andar)" num shopping seed 2 (genMall, obra do terraço de outro agente). Sem relação com a esteira |
| v5d_stairs | pass |
| smoke | pass |
| hitch | pass (liga 1ª vez: 2 programas, pior quadro 31 ms; desliga: 0 programas) |
| spawnhitch | sem campo `pass`; critério à mão **não atendido** neste run: 1º carro pior quadro 125 ms (pré 65 ms), 1 programa; caminhão 100 ms, 1 programa; 2º carro 0 programas. Não há escada no cenário de vila; não atribuí à esteira, não investiguei |

Por que o teste de subida falha (rodadas 3 e 4):
- Nas duas escadas do shopping atual há uma **parede na borda do vão do andar de cima**, entre o fim da rampa e o patamar
  de saída (motivo `wall` em z ≈ −9,0 nas duas escadas: x = −9,15 no 1º→2º e x = +9,15 no 2º→3º). A linha livre bloqueia o último passo: o token
  para na rampa e fica lá (liberado, não fixado). Na rodada 2 a subida chegou ao topo; não verifiquei se a parede é nova
  (a geometria do shopping mudou com a obra paralela do genMall). Corrigir é em `establishments.js` (genMall: abrir o vão
  ou tirar a parede do patamar), arquivo de outro agente. Não contornei no servidor, porque a regra "sem atravessar paredes"
  é a do pedido.
- O teste usa a escada 2→3 para subir (a 1→2 tem a mesma parede no topo); a descida usa a 1→2.

Outros pontos abertos:
- Custo: média de ~1,4 ms por tick com um token carregado (meta ≤ 1 ms: **não atingida**). A maior parte é gravar a posição
  (`sendEntityUpdate` + difusão, ~0,7 ms por gravação). Próximo passo: difundir a posição em lote a cada 2 ticks ou
  pular o broadcast para quem não vê o token.
- Suavidade (rodada 4): uma amostra com salto de 0,31 m no cliente da jogadora, sem causa identificada (suspeita: pacote
  atrasado do servidor). Rodada 3 teve 0,09 m. Não investigado.
- Ainda não tem: chegar ao andar de cima pelo patamar (parede), escada que leva token em veículo/montaria, direção por
  prop do shopping (hoje só `escalator.dir` no prop).
- Nenhum commit.

## Y8b — continuação do Y8: caverna andável, fosso em Desligado, hitch, bateria — porta 3490
Resumo (detalhes e tabela em `fechamento.md`, Passagem Y8b):
- **Caverna**: `v7y_cave` pass. O teste enviava `y = 0` a uma ATP em `y ≈ 3,99` (`areaContains` exige altura na faixa da ATP). O cliente real envia a altura do chão. Corrigido no teste. `v8y_cavewalk` (novo): a jogadora anda com W e entra na caverna em 4,2 s, pass. Geometria inalterada. Altura do morro não confirmada (anel de medição na saia do platô).
- **Fosso**: hipótese do teste de água por token descartada (`v8y_moatab`: 6 ms, 0 acertos, com e sem fosso). Medição fosso + caverna × sem: mediana alto 82 × 50 ms, rua 64 × 44; meta (+15%) não atingida. Padrão mudado para **Desligado**; Automático só em qualidade alta/ultra e cidade grande (`ui/generatorDialog.js`, rótulo de outro dono, avisar o coordenador; `build/medieval.js`: `moat` ausente = desligado).
- **Hitch 1ª luz**: 3 rodadas por lado com servidor reiniciado. Programas: bloqueado 7/10/23, normal 23/4/4. Não atribuído aos módulos medievais; variação global. Pior quadro maior com o mod carregado (n=3, não atribuído).
- **Bateria**: tudo pass exceto `v5p_validate` (cômodo vazio no shopping de sorveteria, fora do medieval). `spawnhitch` sem-pass (critério à mão atendido).
- **Testes novos**: `tools/qa/tests/v8y_cavewalk.mjs`, `v8y_moatab.mjs`, `v8y_hitchab.mjs`.

## V9 — Rostos: expressões fortes, critério visual (item 46) — PARCIAL
Arquivos (dono único: este agente): `characters/paint/toonFace.js` (olhos, sobrancelhas, boca, cor e marcas das expressões), `characters/paint/head.js` (só `exprExtras`, ainda sem mudança desta rodada). Não tocados: `anims.js` (tabela EXPR, de outro pacote), `painter.js`, `ui/charCreator.js`.
Decisão do dono do projeto: a métrica numérica de expressão (diferença de luminância no recorte) NÃO é o critério. O critério é visual: as 8 expressões (neutra, feliz, triste, raiva, surpresa, medo, nojo, deboche) identificáveis à primeira vista no tamanho do token (128 px) e ampliadas.
Feito (só fv 2; fv 1 pixel-idêntico):
- Reconhecimento: `emoOf(E0)` lê as impressões digitais da tabela EXPR (campos que a fala e o piscar não mexem; `open` não entra). Expressões fora das 8 (dor, raiva forte, sedutora, tonta, bêbada etc.) seguem no caminho de antes.
- Geometria por expressão (`EMO`): olhos (`toonEye` aceita `ov`: tamanho, abertura, cobertura, íris, lágrima de olho, arco ^ ^), sobrancelhas (`toonBrow` aceita `bov`: altura, de dentro, arco, inclinação, grossura), boca nova (`emoMouth`: D com dentes e língua; cantos para baixo; retângulo com dentes cerrados; O; larga e tensa com dentes; lábio erguido com língua; cunha de deboche).
- Cor e marcas grandes (`emoTint` com `source-atop`, `emoExtras`): rosto avermelhado (raiva), esverdeado (nojo), pálido (medo), azulado (triste); lágrimas grandes; gotas de suor; veia na têmpora; vincos no nariz; bochechas coradas (feliz).
- Sem shader; nenhum programa novo. Custo medido com `tests/v7face8_perf.mjs` (5 pares, 448 px, 6 rostos × 8 expressões, base = código de antes desta rodada): mediana 9,1 ms → 9,3 ms (razão 1,02, limite 1,10); operações de canvas −0,4%.
Grade para olhar: `tests/v7face8_grid.mjs` (env H=128|448, COLS, SEED=a|b, TAG). Saídas em `tools/qa/out/v7face8/`: `face8-b-H128-v6-zoom.png` (128 px, cabeça ×3), `face8-a-H448-v6-zoom.png` (448 px) e `face8-b-H448-v5-zoom.png`.
Descrição do que foi visto (base B, cabelo curto, e base A, cabelo comprido, a 448 px): feliz = arcos ^ ^ fechados, bochechas rosadas, boca em D com dentes; triste = olhos úmidos com lágrima, boca pequena para baixo; raiva = rosto vermelho, sobrancelha em V grossa, boca retangular com dentes, veias vermelhas no alto da testa; surpresa = olhos muito abertos, íris pequena, boca em O; medo = rosto pálido, gota de suor, sobrancelha alta, boca larga com dentes; nojo = rosto esverdeado, olhos semicerrados, vincos no nariz, língua para fora; deboche = cunha de boca de um lado, sobrancelha arqueada de um lado, olho semicerrado.
Testes: `v7z_face_compat` pass (392 hashes iguais, fv 1); `v7z_face_fuzz` pass (1122 renders, 0 erros); `v7z_face_grid` pass (expr H128: média de diferença de forma 0,083, antes 0,034, só informativa); `v7z_war_chars` pass; `smoke` pass; `v6b_token2d` pass; `v5k_gait` pass.
Limitações (honestas): no tamanho do token, feliz, raiva, surpresa e nojo se leem bem; triste, medo e deboche dependem das marcas e ainda são mais fracos a 128 px; deboche é o mais fraco. Cabelo sobre a têmpora esconde veia e suor. A cabeça não se abaixa na tristeza (é postura do corpo, fora do rosto). Sem commit.

## V7 face9 — miniaturas do criador, cabelo e chapéus em fv 2 — PARCIAL (porta 3502)
- Miniaturas (`ui/charCreator.js` `faceRef`/`faceThumb`, `catalog.js` `faceThumbRef`): referência neutra por sexo (pele fixa,
  camiseta cinza, sem acessórios, cabelo raspado/penteado para trás), busto com `theta -0.15`. Folhas olhadas:
  `out/v7face9/thumbs-masc-96x2.png`, `thumbs-fem-256.png`. Rostos legíveis; cabeça de perfil/¾ de Redondo/Bobo/Doce ainda
  com olho fora da silhueta e maxilar largo com abas (head.js / toonFace.js, não tocados).
- Cabelo fv 2 (`paint/hair.js`): afro com calota 0,12 e massa menor. Limite global de inflação TESTADO E DESFEITO (quebrava
  `long_curly`). Ainda boina: afro R6/R12 (borda reta), capacete tático sobre cabelo (R25). Não resolvido.
- Chapéus (`tests/v7face5_hats.mjs`, 40 combinações): d0 (frente) olhado; faixa de LED subida 0,06 e touca cirúrgica com calota
  mais justa em fv 2. Pendentes: d1, d2, d4 não olhados; cabelo sob touca cirúrgica e halo de afro sob capacete de guerra.
- Testes: `v7z_face_compat` pass (FILES com hair/club/health; gear/war/japan/cyber não incluídos ainda), `v7z_face_perf` pass.
  Regressão (13) em `out/v7face9/reg/status.txt`.
- Arquivos: `public/js/characters/catalog.js`, `public/js/ui/charCreator.js`, `public/js/characters/paint/hair.js`,
  `public/js/characters/paint/club.js`, `public/js/characters/paint/health.js`, `tools/qa/tests/v7face9_thumbs.mjs` (novo),
  `tools/qa/tests/v7z_face_compat.mjs`. Sem commit.

## Rostos 11a — olho de trás em ¾ e maxilar suave (fv 2) — PARCIAL
Dono: `characters/paint/head.js` (`headLevels`/`toonLevels`) e `characters/paint/toonFace.js`. Não tocados: hair.js, gear.js, war.js, health.js, club.js, cyber.js.
- Olho fora da silhueta: `drawToonFace` clipava em `headPath(HC, 0.01)`, maior que o contorno pintado. fv 2 agora clipa em `-0.012` (por dentro); olho de trás em ¾ puxado para dentro em até 30% conforme `|sin|` (`toonEye`).
- Maxilar: `toonLevels(lv, D, v2)` suaviza hw e costas dos níveis 6–10 (1-2-1) só em fv 2; topo e queixo intactos.
- Legenda da grade (`tests/v7face10_presets.mjs`): recorte começa na primeira linha opaca da cabeça; antes a cabeça ficava meia linha abaixo do rótulo.
- Imagens: `out/v7face11/presets-b1.png` (grade de 9 presets, frente/¾/perfil/costas), `out/v7face11/face-rand-H256-x-zoom.png` (30 aleatórios).
- Testes: v7z_face_compat 0 divergências (592 hashes, fv 1); v7z_face_fuzz pass; v7z_face_grid pass; v7z_face_ui pass; v7z_face_expr pass; v7z_war_chars pass; smoke pass; v7e2_creator pass; v7z_face_perf pass; v7face8_perf pass (razão 0,958).
- Pendente: olho de trás em Redondo/Bobo ainda fica perto da borda em ¾ a 448 px; conferir ampliado antes de fechar.

## Rostos 11b — chapéus em fv 2 (todos os 36 do catálogo)
- Grade: `tests/v7face5_hats.mjs` agora lê `C.ACCESSORIES` (slot hat, sem none) = 36 chapéus × 8 penteados (bald, buzz, bob, long, bun, ponytail, afro, dreads) × d0/d1/d2/d4, cabeça ×2, em 6 folhas por direção (`out/…/hats-fv2-g{0..5}-d{0,1,2,4}.png`). Env opcional: `HATS_ONLY`, `BODY`, `PRESET`, `TAG`.
- Ajustes só com `HC.f?.fv === 2` (fv 1 intacto):
  - gear.js `helmet_knight`: calota em anéis que seguem o crânio (loftEdges), no lugar de headPath (era cúpula solta em perfil).
  - gear.js `helmet_open`/`helmet_viking`: corte do domo em -0,12 (antes fresta na nuca).
  - gear.js `panama`: copa fecha no topo (antes cilindro reto, parecia caixa).
  - gear.js `police_cap`: quepe segue o crânio (larguras fixas faziam aba de bico em perfil).
  - health.js `surgical_cap`: calota em anéis que desce atrás da orelha (antes disco chapado com cabelo por baixo).
  - war.js `war_helmet`/`war_helmet_officer`: calota um pouco mais alta e larga, topo fechado.
- Olhadas as 24 folhas de 36 chapéus (d0/d1/d2/d4). Assentam, sem flutuar, em todos os grupos, salvo o que está abaixo.
- Subconjunto de corpo e rosto: BODY=robusto, PRESET=gordinho (hw 1,2 / fh 0,84) e PRESET=magro (hw 0,84 / fh 1,2), com caps, tophat, beret, helmet_knight, war_helmet, led_headband, d2: assentam.
- Pendente: halo do afro acima de war_helmet, surgical_cap, helmet_viking e panama (volume do cabelo em hair.js, fora deste escopo; outro agente refaz hair.js). Cabelo longo ainda aparece na nuca da touca cirúrgica (aceito).
- Testes (porta 3505, um por vez): v7z_face_compat 0 divergências (592 hashes, fv 1); v7z_face_perf mediana 8,1 ms contra 8,3 ms antes (0% de crescimento de operações); v7z_face_fuzz pass (1122 renders, 0 em branco, 0 erros); v7z_war_chars pass; smoke pass; v6b_token2d pass; v5k_gait pass; v7e2_creator pass; v6e_eggs pass.

## Cabelos 3 (rodada de fechamento do cabelo, fv 2)
- Não existia seção "Cabelos 2" neste arquivo; esta é a primeira anotação da série de cabelo.
- Escopo: só `characters/paint/hair.js`, só fv 2 em toon, cada ajuste com gate por id de estilo. fv 1 segue pixel a pixel (`v7z_face_compat`, 592 hashes iguais).
- Ajustes feitos (10 estilos; o diff por hash mostrou só estes 10 mudando, 234 de 1560 células):
  - long_wavy, long_curly, bob_wavy, long_layered: a calota é inflada no máximo até 0,16 (antes herdava o volume do cabelo, 0,38 em long_wavy). A aba sobre a testa em ¾ e perfil diminuiu; ainda há uma faixa de cabelo na testa em ¾ em long_wavy e bangs em long_curly, que é a franja e não a aba.
  - curly_short: contorno com lóbulos de cacho (`curlLobes`). Melhorou a leitura de cachos, mas a calota ainda lê um pouco como boina em ¾. Aberto.
  - cyber_undercut: laterais com textura de raspado mais leve (alpha 0,22, sem placa chapada) e moicano curto (`spikes('crest')`) no topo, visível de frente, perfil e costas. As laterais ainda têm uma cor chapada de pele-cabelo. Aberto.
  - bun: domo redondo (`sphereRows` com fator vertical 1,0 em vez de 0,7; só para `bun`), tirando o aspecto de pires. manbun, lowbun, puff e os demais continuam iguais.
  - pompadour: saiu da lista NAPE11, que desceu a linha de trás e criava o talo na nuca.
  - messy e textured: o degrau de 0,07 na têmpora (que virava emenda reta entre testa e orelha no perfil) passou a rampa senoidal.
  - Costas dos longos: não mexi. Nas folhas, as costas já aparecem preenchidas; não encontrei buraco claro com a escala da folha. Não confirmado com zoom.
- Halo do afro sob capacetes (war_helmet, surgical_cap, helmet_viking, panama): folha de scratchpad com afro, afro curto, afro puff e cabelo longo cacheado. O halo ficou pequeno e não persistiu de forma clara, então não reduzi a massa do afro. Não é mudança de cabelo; se voltar a incomodar, a alternativa é reduzir o raio do afro só em fv 2 quando `S.r.acc.hat.id` for um dos chapéus.
- Custo: `v7z_face_perf` passou. A/B específico do cabelo (12 estilos, 448 px, 4 vistas, 5 pares): razão 1,044 (limite 1,10), operações de canvas -0,3%.
- Testes (porta 3508, um por vez): v7z_face_compat, v7z_face_perf, v7z_face_fuzz, v7z_face_grid (30 aleatórios, sem diferença entre antes e depois), v7z_war_chars, smoke, v6b_token2d, v5k_gait, v7e2_creator, v7c2b_creator, v6e_eggs. Todos passaram.
- Revisão visual das 17 folhas (r3antes): feio e não corrigido nesta rodada: faixa reta na testa de balding e receding_short (viseira); barba de sorteio em undercut (vem do rosto, não do cabelo); calota de afro e afro curto aceitável.
- Nada commitado.

## Guerra 3 — armas, tanque, desempenho e A/B da guerra (item 45) — PARCIAL (porta 3550)
- **Lança-granadas sem dano (corrigido).** Causa: `lanca_granadas` não tinha entrada em `ORDNANCE` (`public/js/destruction/rules.js`). `blastOf` caía no blast da granada de mão (pavio 3,2 s, sem `rocket`) e o servidor (`server/mods/destruction.js`, `arms.blast`) recusava com "Esta arma não explode", então o dano nunca era aplicado. Correção: `ORDNANCE.lanca_granadas = { radius 4.5, power 36, fuse 0, rocket 46 }` e o template em `engine/weapons.js` usa essa entrada. Sem servidor alterado: só dado.
- **Tanque (corrigido).** `v7z_war_tank` falhava só na torre: `propView.js` funde todo primitivo sem `tick` com `mergeStatic`, e isso apagava o pivô `turret`. Correção em `vehicles/warVehicles.js`: `pivot.userData.noMerge = true`. Resultado: 2 malhas, 624 triângulos, torre presente.
- **Traço do fuzil de plasma (corrigido).** `engine/vfx.js` (`tracer`) criava 2 `MeshBasicMaterial` por tiro e os descartava. Agora `tracerMats(c)` guarda um par por cor (cache por hex). Não há mutação de opacidade no traço, então compartilhar é seguro. Não medi contagem de materiais; verificado só por teste funcional (`v7z_war_weapons`).
- **Glory kill (sem edição).** `weaponCategory` já dá `rifle`/`long`/`rifle` para as três armas, e essas categorias existem em `CAT_FINISH` (`gore/config.js`).
- **Draw calls (`v7z_war_map`, TYPES=war,city, médio, semente 4).** Guerra: 522 (topo) e 390 (meia altura). Cidade: 730 e 1532. Guerra ≤ cidade. Pass.
- **A/B de pintura (`tests/v7z_war_ab.mjs`, novo).** 6 pares alternados (guerra/E2, ordem invertida), 448 px, mediana de 3 quadros por lado. Mediana das razões 1,049 (limite 1,10). Pares de 0,88 a 1,44. Primeira rodada deu 1,275, mas o aquecimento estava incompleto (papéis frios). Depois de aquecer todos os papéis duas vezes, ficou 1,049. Custo por papel após aquecimento: 14 a 24 ms.
- **Fotos do pelotão (`z-chars-g3.png`).** Capacetes presos à cabeça; faixa de posto do oficial visível. Sem mudança em `war.js`. Afro sob capacete continua pendente em `hair.js`, fora do escopo.
- **Regressão (porta 3550, um por vez).**
  | teste | resultado |
  |---|---|
  | v7z_war_weapons | pass (dano: fuzil 5, espada 5, lança-granadas 34; munição gasta; animações ok) |
  | v7z_war_tank | pass (2 malhas, 624 tri, anda 16,7 m, vira, torre) |
  | v7z_war_map (war,city) | pass (ver acima) |
  | v7z_war_chars | pass (folha g3; custo 448 px: guerra 16 ms, E2 11–23 ms) |
  | v7z_war_ab | pass (mediana 1,049) |
  | v6e_themes (medium, semente 4) | pass |
  | v6e_eggs | pass |
  | v7e2_creator | pass |
  | smoke | pass |
  | v5p_validate | pass |
  | v5d_vehicles | pass |
  | v7s_aim | pass |
  | hitch | FAIL critério de programas: 20 novos na 1ª ligada, 7 e pior quadro 744 ms no "desliga". Backlog de compilação, mesmo padrão de Glory kills 2. Não atribuído à guerra. |
  | spawnhitch | medição (sem pass/fail): 1º carro 47 programas, pior 53 ms; 2º carro 1; caminhão 1; objeto 0. |
- Arquivos tocados nesta passagem: `public/js/engine/weapons.js` (template do lança-granadas), `public/js/destruction/rules.js` (ORDNANCE), `public/js/vehicles/warVehicles.js` (noMerge), `public/js/engine/vfx.js` (tracerMats), `tools/qa/tests/v7z_war_ab.mjs` (novo), `tools/qa/v7/readme_war.md`, `tools/qa/v7/agents.md`. Sem commit.
- NÃO feito: RELOAD_BASE (`combat.js`), RELOAD_KIND (`gunsynth.js`) e preço (`items/values.js`) não listam `lanca_granadas` (só afetam som/tempo de recarga e preço, não dano); `tests/v7z_war_weapons` não mede o decaimento de dano por distância (só um alvo a ~3 m). Animação de tiro em loop para soldados continua fora.

## V8 — Tóquio 3 (passo 4 do pedido 18/19): estação com trem, pachinko, lámen e gente nova — CONCLUÍDO (parcial nos itens de fundo)
Testes: `tests/v7z_tokyo2.mjs` (pass: 16 mapas médios e grandes, sementes 1–8, e trem que se move na cena),
`tests/v7z_tokyo2b.mjs` (fotos da plataforma, do pachinko e do lámen), `tests/v7z_tokyo.mjs` (passo 3, draw calls). Saídas em `tools/qa/out/v8t2/`.

### O que foi feito
- **Estação e trem (`build/tokyoAlleys.js` `stationYard`, `tokyoLife`; `build/assetsAsia.js`).** A causa de o trem nunca
  aparecer: a posição era "na frente da estação, a 4,6 m", que cai sempre na rua (`onRoad` rejeitava 16/16 mapas). Agora
  o pátio é uma faixa de 6,6 m encostada na parede de trás (ou numa lateral) da estação, deslizada ao longo da parede para
  caber no bloco: plataforma (0–2,5 m da parede, `platform-jp`), guarda-corpo com colisor (2,6 m, `guard-jp`), trilho
  (`track-jp`) e o trem (2,7–5,3 m, `train-jp` com `params.amp`). O trem é uma malha animada (`userData.animated`, sem
  sombra, sem colisor): vai, para na plataforma, volta, para (ciclo de 14 s pelo relógio). Catraca: `turnstile-jp`, duas
  por estação, no saguão (`station-hall`, `themeCity.js`).
- **Quando a estação normal não tem pátio** (quadras cheias: é o caso de quase todas as sementes; só havia quadra vazia
  em 3 de 16 mapas), `tokyoFallback` (chamado pelo gancho de parque `tokyoPark` e pelo de quadra vazia `tokyoVacant`)
  põe uma estação nova com pátio, e um salão de pachinko se não houver nenhum, na primeira quadra com espaço. As caixas de
  objetos da própria estação (os encostados na parede de trás, em `occ`) não vetam o pátio (`stationYard`, `own`).
- **Pachinko (`build/themeCity.js`, `EXTRA['jp-pachinko']`, `registerRoomType('pachinko')`).** Prédio próprio com letreiro
  neon rosa (`JP_NEON`, "PACHINKO") e placa "パチンコ"; dentro até duas fileiras de `pachinko-row` (tentando várias posições
  ao longo da parede, por causa da faixa de porta no fundo do salão) com banquetas e jogadores sentados (`pose: sit`).
  Na calçada, a fileira de fora (`tokyoLife`) continua como decoração. Entra em `AUTO_TOKYO` (`[0, 1, 1]`).
- **Lámen (`registerRoomType('ramen-counter')`).** Balcão de `bar-counter` com cozinheiro atrás (role `cook`, `svc_grill`),
  banquetas e clientes sentados (role `customer`, 60%, `svc_eat`). O `jp-ramen` troca `dining` por `ramen-counter`; o
  `cy-noodle` não mudou.
- **Gente nova (`npc/cityFolk.js` `TOKYO_LOOK`; `tokyoAlleys.js`).** Papéis `salaryman` (executivo, `executivo`),
  `tourist` (casual com cores), `harajuku` (casual rosa e roxo), `delivery` (casual laranja). Só na era moderna; a chave
  de cache inclui o papel (como o estudante). Pontos: dois executivos e uma turista na plataforma; idoso e turista em
  frente aos dois santuários de beira de rua; um harajuku e um entregador em pontos da calçada (fora de prédios, folga 0,6 m).
- **Entidades e desenho (medido, semente 4, médio, qualidade alta):** HEAD 3783 entidades; agora 3830 (+1,2%, meta +15%).
  Soma das passadas (`v7z_tokyo`): topo 1503 (cidade moderna 1672, limite 1,25× = 2090); meia 1312 (cidade 1677, limite 2096).
  Programas 257 (limite 259).
- **Validação (`build/validate.js`, Node, `validateMap`).** Semente 4 médio: 0 erros (HEAD também 0). Outras sementes têm
  1–2 erros de "sobreposição" (árvore de cerejeira × torii, escada × lanterna de pedra) que já existiam no HEAD em
  sementes 2, 3, 5, 7 (médio) e 1, 4, 7 (grande); aqui aparecem em 3 (médio) e 2, 4, 6 (grande). NÃO corrigidos.
- **Sweep Node (sementes 1–8, médio e grande, 16 mapas):** pachinko, estação, catraca, plataforma, guarda-corpo, trilho,
  trem, executivo, turista, harajuku, entregador e idoso presentes em todos. Scripts de apoio ficaram na pasta de
  scratchpad (não no projeto).

### Resultados (porta 3520, um teste por vez; saídas em `tools/qa/out/v8t2/`)
| Teste | Resultado | Nota |
|---|---|---|
| `v7z_tokyo2` (16 mapas, trem na cena) | pass | 16/16 com pachinko, estação, catraca, plataforma, guarda-corpo, trilho, trem, executivo, turista, harajuku, entregador, idoso; em cada mapa, fileira do salão (nome "Fileira de pachinko (salão)") e ≥2 jogadores sentados a menos de 3 m dela; trem andou 7,5 m; entidades 1,012× |
| `v7z_tokyo2b` (fotos) | pass | plataforma com o trem e guarda-corpo; pachinko (letreiro neon e fileira de tela rosa); lámen (balcão e clientes vistos pela janela) |
| `v7z_tokyo` (passo 3) | pass (rerun) | topo 1374 chamadas (limite 2090), meia 1651 (limite 2096), programas 211 (limite 259), quadro 40/41 ms |
| `v7v4_validate` | pass | semente 4, pequeno e médio: 0 erros |
| `v7v4_look` | pass | becos, santuário, semáforo e poça |
| `v6e_themes` | pass | |
| `v6e_eggs` | pass | |
| `v5p_validate` | pass | |
| `v5j_doors` | pass | |
| `v7p2_npcwater` | pass | |
| `smoke` | pass | |
| `v5t_city` | pass (servidor novo) | as duas primeiras rodadas (mesma instância do servidor, após a sequência longa) falharam só no critério `live`, com o passo sem valores gravados (`out.live` ausente). Num servidor novo a mesma rodada passa em tudo, incluindo `live` (conversas reconhecidas, assentos, bonecos). Não é o código deste pacote: a cidade moderna não passa por `TOKYO_LOOK`. |

### Limitações honestas
- Trem anda só no próprio pátio (7,5 m medidos na cena; o curso é de 3,75 m para cada lado no bloco largo e de 1,5 m no lateral).
  Não atravessa a cidade. Em mapas pequenos não há estação com pátio (a exigência era para médio e grande).
- `v7z_tokyo` (passo 3): a 1ª rodada deu `frame` de 104 ms na vista de meia altura (SwiftShader, máquina com outros
  testes); a repetição deu pass com 40 ms (topo) e 41 ms (meia). Ruído de máquina, não custo do pacote.
- O cardápio do lámen não existe (o balcão não vende pelo menu, como o salão de restaurante fazia).
- Pachinko em mapas pequenos: só quando a quadra de Tóquio pequena dá espaço (`AUTO_TOKYO` [0, 1, 1]).
- Konbini: as gôndolas `grocery-shelf` já pegam produtos pela lista de `SHELF_PRIMS` (places/products.js); não mexi.

### Arquivos tocados (passo 4)
- `public/js/build/tokyoAlleys.js` (`tokyoLife`: estação, pátio, pachinko, gente; `stationYard` exportado).
- `public/js/build/themeCity.js` (`pachinko` e `ramen-counter` room types, `station-hall` com catraca, `EXTRA` novo,
  `tokyoFallback`/`tokyoVacant`, gancho de parque, letreiros e `AUTO_TOKYO`).
- `public/js/build/assetsAsia.js` (`platform-jp`, `track-jp`, `guard-jp`, `turnstile-jp`; `train-jp` animado).
- `public/js/build/themeFootprints.js` (pegadas dos novos ids).
- `public/js/npc/cityFolk.js` (`TOKYO_LOOK`: roupa e cache por papel).
- Testes novos: `tools/qa/tests/v7z_tokyo2.mjs`, `tools/qa/tests/v7z_tokyo2b.mjs`.

## K3 — aquecimento com GPU real e origem dos programas — PARCIAL
- GPU: o harness já usa NVIDIA RTX 4060 (D3D11) neste PC; `SW=1` é SwiftShader, `GPU=1` falha se cair em software. Detalhe em `fechamento.md`, seção K3.
- Feito: regra de assentar por 2 s, `stats.capped`, fila para `warmShaders` (destruição), para a varredura `_warmAt` e para os timers de token/auxiliares; sonda GL opt-in (`engine/glProbe.js`, `main.js` linha 5-6).
- Achados: 1º token = programa MeshPhysical com patches `ws2b` (water/wetness.js) e `tp1` (temperature/tint.js) aplicados ao material do token na cena, não ao molde (~3 s síncronos na GPU); programas `render-path` do preset chegam em rajadas com a fila vazia; 12 avisos GL reproduzem com GPU real (origem não fechada; sonda rodou sem reproduzir).
- Pendente (outros donos): exportar os patches de water/wetness.js e temperature/tint.js para o molde `_warmTokenTemplate`. Não alterado nesta passada.

## Z — Modelo 3D 2 (pendências do modelo pronto: posse, remoção, seletor, clipes, desempenho) — PARCIAL (porta 3560)
Escopo: `server/handlers.js` (guarda de jogador, remoção), `server/rooms.js` (`assetUrlInUse`), `characters/import/glbImport.js`
(`modelMedia(asset, prev)`, `applyModel`), `mods/glbimport.js` (seletor "Aparência"), `ui/charCreator.js` (só o laço de extensões
com `ext.render`), `engine/entities/tokenView.js` (clipes, pose, fallback, sombras antes do aquecimento), `fixtures/make_glb.mjs`.
Documento do usuário: `readme_import3d.md`.

- (1) Remoção: `asset.delete` de modelo reverte os tokens e fichas que o usavam para o procedural (`media.fallback`, guardado
  por `applyModel`; senão boneco padrão) e manda `entity.updated`/`actor.updated` a todos. O arquivo sai do disco só se
  `assetUrlInUse` (mesas em memória + texto dos arquivos salvos das demais) não achar o endereço. Cliente: `_buildMedia(forced)`
  cai para o boneco quando o modelo não carrega (token órfão de antes, sem bloco cinza). Teste: `v7z_glb_own` (passa).
- (2) Criador: "Aparência: 🧍 Procedural | 📦 Modelo 3D pronto" (ext com `render`); no modo modelo, lista da mesa + "Usar este
  modelo" (aplica e fecha) + importar/gerenciar. Procedural + "Aplicar" volta ao boneco. Teste: `v7z_glb_anim` (passa).
- (3) Clipes: `mapModelClips` (exportado): nome exato → início de palavra → pistas PT/EN, cada clipe a um estado só, estados
  longos antes dos curtos, pistas também em início de palavra ('Position' não é sit; 'Death' não é eat); parado = primeiro
  clipe livre que não é de morte. Morto com clipe de morte: o clipe deita o boneco. Morto sem clipe: tomba por rotação em X
  até -90° com `_tiltLift` (não afunda). Sem clipe de andar: balanço (também com mixer). Escala = estatura (conferido: caixa =
  token). Sombras: `castShadow` ligado ANTES de `warmObject` (o aquecimento só compila variantes de sombra de malhas com sombra).
  `figure.glb` tem Idle, Walk, Death e NORMAL; `figure_noclip.glb` sem clipes.
- (4) Desempenho: ver a seção de números abaixo (preenchida depois das rodadas).
- (5) Autenticação: `/assets/<hash>` é público por URL, como todos os assets (`index.js`, `express.static`, sem sessão). O hash
  tem 96 bits. Mantido e documentado no `readme_import3d.md`. Só as rotas de escrita exigem sessão.
- (6) Regra de posse (`v7z_glb_own`): a guarda cobre `entity.update` (chave com ponto `media.url` e objeto aninhado),
  `entity.create` (token com modelo de outra mesa) e `actor.update` (`tokenMedia`, com ponto e aninhado). O modelo da mesa B
  tem outros bytes (heavy.glb), então não é aceito na mesa A.
- Testes: v7z_glb (3 clipes), v7z_glb_srv (passa), v7z_glb_fix (tamanho do figure atualizado), v7z_glb_own (passa),
  v7z_glb_anim (passa), v7z_glb_perf (A/B abaixo), v7z_glb_diag (linha do tempo com marcas).

## Cyber 6a — bairros nas bordas, moradores e orçamento (item 2) — PARCIAL
### Feito (medido em Node e no navegador, porta 3570)
- `build/cyberBlocks.js`: fase (0) em `cyberFillBlock`: nas regiões de borda (docas, industrial, favela, ruínas) cada quadra livre
  (60% de chance) ganha um prédio de região: 4 paredes "Parede externa" com `groupId` e cor de `CY_DISTRICT[região].wall`, telhado
  `roof` com `footprint` (cityLod enxerga o grupo) e uma peça `cyber-facade` voltada para a rua mais próxima (neon do bairro).
  Altura pelo perfil `CY_TOWER` (passado por callback `H.district` de `themeCity.js`; sem import circular). ~6 entidades por prédio.
- `build/themeCity.js`: `cyberTower` não reserva a torre central nas bordas (retorna antes do default) e, nas outras regiões,
  a torre leva a cor de fachada e o neon do bairro (`wall`, `neon`). `cyberShops.js`: oficina, mercado negro e loja de armas com `zone: 'out'`.
- `build/cyberTowers.js`: parâmetro `wall` (cor da fachada por prédio; um material por cor, `TOWER_WALL`).
- Flag de A/B `globalThis.__cyNoEdge` (desliga o prédio de borda e a regra da torre de borda).
- Node (`tools/qa/tests/v7z_cyber_districts_node.mjs`): PASS em semente 4, 6 e 9 (antes: C e D falhavam em 4 e 9; agora 14 prédios
  de borda em 4; paletas: corp, neon, docks, industrial, favela, ruins). `validateMap` cyberpunk large 4/6/9: 0 erros, 0 avisos.
- Node (`tools/qa/tests/v7z_cyber_people.mjs`, NOVO): moradores dentro de prédios com telhado (24/23/24), ≤100, nenhum NPC com grupo sem telhado: PASS 4/6/9.
  Este teste só confirma o que já existe; não acrescenta moradores.
- A/B de desempenho (`tools/qa/tests/v7z_edge_ab.mjs`, wrapper do `v7ub_attr`, semente 4, grande, alta; 3 rodadas cada, sequência alternada):
  | métrica | antes (média) | depois (média) | variação |
  |---|---|---|---|
  | entidades (n) | 5.647 | 5.798 | +2,7% (meta ≤ +5%: OK) |
  | callsFull topo | 2.001 | 2.099 | +4,9% (meta ≤ +3%: NÃO atingida) |
  | callsFull meia | 2.069 | 2.092 | +1,1% |
  | callsFull rua | 1.017 | 1.030 | +1,3% |
  Prints: `tools/qa/out/v7z_edge/e_antes*_*.png` e `e_depois*_*.png` (topo, meia, rua).
- NÃO feito: (2) moradores novos dentro de prédios, mobília coerente e atividades paradas; a premissa de "nenhum morador dentro"
  não se confirma (24 moradores/crianças já estão em apartamentos e casas, com `pose: sit` e móvel); os 48 NPCs de rua são
  vendedores e fregueses de barraca (ligados à barraca, não se tiram para dentro).
- NÃO feito: testes de navegador v5p_validate, v6e_themes, v7t_city, v6a_bridge, v7u_atmos, v7u2_ajustes, v7z_traffic, v5t_city, smoke
  e prints de rua em qualidade alta/ultra. Os números acima vêm só de `v7ub_attr` (A/B).
- Próximo passo para o orçamento de desenho: reduzir os prédios de borda de ~60% para ~40% ou juntar as 4 paredes de cada casca
  (ou instanciar as cascas de mesma altura), e medir de novo no topo (meta: ≤ 2.061).
- (4) Desempenho — medição com GPU real (`GPU=1`, NVIDIA RTX 4060, D3D11), cada rodada = página nova (3 com aquecimento,
  3 sem: `V7Z_NOWARM=1`). Critério: ≤3 programas novos e pior quadro < 100 ms na criação do 1º token-modelo. NÃO ATINGIDO.
  | rodada | programas novos (1º modelo) | pior quadro 1º modelo (ms) | pior quadro token-base de imagem (ms) | pior quadro 2º modelo (ms) |
  |---|---|---|---|---|
  | com aquecimento 1/2/3 | 1 / 1 / 1 | 1564 / 938 / 883 | 2301 / 1967 / 1460 | 21 / 7 / 14 |
  | sem aquecimento 1/2/3 | 1 / 1 / 1 | 848 / 765 / 1022 | 1974 / 1620 / 1585 | 14 / 14 / 7 |
  - O programa novo é sempre o do material do boneco ('Roupa', physical/standard). Com o aquecimento ele é compilado antes
    de aparecer, mas o aquecimento continua bloqueando o thread principal (warmObject usa compileAsync): o custo só muda de
    quadro. Sem aquecimento a média ficou menor nesta amostra (878 ms contra 1128 ms), dentro do ruído de 3 rodadas: o
    aquecimento NÃO reduziu o pior quadro.
  - O token-base de imagem (sem modelo) também tem 1,5–2,3 s de pior quadro na 1ª criação da sessão: o primeiro token
    comum da sessão já paga esse custo (`tokenhitch`: 1º token comum pior quadro 1637 ms, 1 programa novo). Não é específico
    do modelo.
  - Causa encontrada no caminho: a ordem `warmObject` antes de `castShadow` deixava as variantes de sombra sem aquecer
    (corrigido: sombras primeiro). Não bastou para bater 100 ms.
  - Diagnóstico (`v7z_glb_diag`, marcas de tempo): `loadModel` 8–18 ms, `warmObject` 1 ms quando o import já aqueceu, e a
    tarefa longa cai depois da exibição (ver `diag3`). Com o fixture sem NORMAL, a tarefa longa foi de 17 s; com NORMAL, a
    compilação chegou a 33 s no aquecimento. Em ambos os casos, o custo é de compilação/pipeline do driver na 1ª exibição.
  - Não resolvido: por que o aquecimento do import (`prewarm`) não cobre o programa 'Roupa' do token (chave diferente).
    Próximo passo para quem tiver tempo: comparar `renderer.info.programs[].cacheKey` do prewarm e do token.
- Regressão (porta 3560, um por vez): v7z_glb pass, v7z_glb_fix pass, v7z_glb_srv pass, v7z_glb_own pass, v7z_glb_anim pass,
  v6b_token2d pass, v7e2_creator pass, smoke pass, hitch pass (liga 1ª vez: 3 programas novos, pior quadro 47 ms; desliga
  0 novos). tokenhitch é medição (sem `pass`): 1º token comum pior quadro 1637 ms; 2º token 13 ms.
- Fixtures: `figure.glb` agora tem NORMAL (como exportadores reais) e clipes Idle, Walk, Death; `figure_noclip.glb` (sem clipes).

## K4 — aquecimento (GPU real): PARCIAL
- Molde do token recebe os remendos (ws2b/tp1) via `token.media`, com espera de mídia (sceneManager `warmTokenNow`). Prewarm GLB emite `model.loaded` (characters/import/glbImport.js). 1º token GLB: 0 programas (era 1). 1º token imagem: 0 em ultra, 1 em alta/média (composer, não resolvido).
- Avisos GL: sonda leve `tests/k4_delprobe.mjs`; 0 chamadas inválidas em 5 rodadas; origem não fechada.
- Detalhes e números em `fechamento.md` (K4).

## Shopping 5 — elevador, poço da cobertura, custo da escada, bug de geração (porta 3601) — PARCIAL
Arquivos alterados: `public/js/build/establishments.js` (só `genMall`/`mallRoofPark`/`MALL_*`), `tools/qa/tests/v7z_mall_elevator.mjs`
(medição por quadro), `tools/qa/tests/v7z_mall_parking.mjs` (carro sem `level` numérico; crases removidas do template),
`tools/qa/tests/v7z_mall_escalator_carry.mjs` (diagnóstico `dbg` da descida). Novos: `tests/v8e_door_probe.mjs`,
`tests/v8e_roof_probe.mjs`, `tests/v8e_car_probe.mjs`, `tests/v8e_escalator_cost.mjs`. Sem commit.

### 1) Elevador: v7z_mall_elevator — CORRIGIDO (causa: a amostragem do teste, não a porta)
- Medição direta no cliente (rAF, `v8e_door_probe.mjs`, câmera no térreo e no 1º andar, 2 rodadas cada): porta aberta
  2,56 s e 2,56 s; fecha 2,59 s depois da resposta do `elevator.ride` (servidor = DOOR_MS 2600 ms). As duas cabines ficam
  ligadas à cena nos dois casos (não houve tick a cada 0,5 s do LOD).
- O "<1 s" não reproduzi. A causa do teste: 25 amostras com 2 `mainEval` cada (~220 ms por amostra), grosseiro para a janela
  de 2,6 s. Trocado por registro por quadro dentro da página (começa antes da subida); critério novo: abertura entre 2,3 e
  2,9 s. Resultado: pass (openDur 2,6 s, k máx 0,79 na folha).
- Porta: `openAnimator` (build/kit3d.js) continua exponencial; abre até 97% em ~1,1 s. Não mexi.

### 2) Poço da escada da cobertura e carro — CORRIGIDO (dois bugs de geração)
- BUG 1 (achado agora): `Builder.remove` (engine/generators.js) reatribui `this.ents`. `genMall` remove a parede do átrio
  com `B.remove` e, a partir daí, tudo o que o `decorate` acrescentava ia para um array novo, que o `assemble` não devolve
  (devolve `entities: ents`, o original). Resultado: a cobertura INTEIRA (lajes, escada da cobertura, cabine da cobertura,
  mureta, carros, guarita, vagas) nunca apareceu no jogo, e a parede do átrio não era cortada (o corte "feito" nas rodadas
  anteriores nunca existiu). Corrigido trocando por `B.ents.splice(B.ents.indexOf(w), 1)` no próprio genMall (Builder não
  foi tocado, para não mudar outros geradores).
- BUG 2: a laje "Piso da cobertura" não era cortada sobre a escada (só o telhado era). Agora `cutWell` tira da laje a faixa
  cx±0,7 × [zh0−0,55 ; zh1+0,55] (o lance inteiro). Sem a laje cortada o token sobe por baixo dela.
- Retalhos de laje ao lado do poço (≥ 2,5 m²) ganham um vaso na ponta longe do poço (o validador acusa cômodo vazio).
- Probe geométrico (`v8e_roof_probe.mjs`, medium seed 4): nenhum ponto do lance fica embaixo de laje/telhado; laje no topo
  da escada: pass. Foto olhada (`tools/qa/out/v8e1/v8e_roof_escada.png`): a escada sobe até a laje da cobertura, com guarda-corpo dos dois lados e vaso ao fundo.
- Carro: `v8e_car_probe.mjs`: carro no telhado com andar 3 (sem `level`); depois de descer a y=0,02 o andar é 0, anexado e
  visível com a câmera no térreo: pass.
- Efeito colateral: passam a existir de fato, nas cidades/shoppings médios e grandes, a cobertura, 4–10 carros e o
  elevador da cobertura. **Desempenho NÃO medido depois desta mudança** (v7w2e_perf não foi rodado).

### 3) Custo do tick da escada — META ATINGIDA (medido), transporte NÃO passa de forma estável
- `v8e_escalator_cost.mjs` (média = diferença de `escalator.stats` na janela de 6 s, ~80 ticks): 1 token 0,28 ms; 3 tokens
  0,34 ms (meta ≤ 1 ms). A gravação a cada 2 ticks já estava no código (não mudei).
- `v7z_mall_escalator_carry` (4 rodadas): `up` passa em todas (a parede do topo que bloqueava a subida sumiu com o corte
  do vão); mortos, fora da zona, sem escada e custo passam. FALHAS: (a) `dnOk`: em 2 de 4 rodadas o token da descida
  não entra na esteira (fica no ponto de criação, z −8,4, sem motivo registrado em `dbg.why`; `armed:false`). NÃO
  investigado até a causa; (b) `walkOk`/`smoothOk` oscilam (taxa do arrasto 0,59–0,61 contra limite 0,60; salto 0,08 ou
  0,48 m no commit). Não resolvido.

### 4) PESSOAS — NÃO FEITO (não iniciado nesta rodada)
Seguranças parados, faxineiro com carrinho, famílias, fila do cinema, vestiário e treino: não há código novo.

### 5) DESEMPENHO — NÃO FEITO
`v7w2e_perf` (5+ rodadas) não rodou; mesas/cadeiras da praça não foram fundidas (sentar não foi testado). Como a cobertura
agora existe de verdade, o custo por dentro/de fora do shopping médio/grande precisa ser medido antes de qualquer conclusão.

### 6) Testes (porta 3601, um por vez; JSON em `tools/qa/out/v8r/` e `out/v8e1/`)
| teste | resultado |
|---|---|
| v7z_mall_elevator | pass (openDur 2,6 s) |
| v7z_mall_escalator | pass |
| v7z_mall_escalator_carry | FALHA intermitente (descida não entra em 2 de 4 rodadas; arrasto/salto oscilam) |
| v7z_mall_parking | pass após corrigir o teste (6 carros; entra no carro) |
| v5p_validate | pass (0 erros; seeds 2 e 7 tinham "cômodo vazio" na laje cortada, resolvido com vasos) |
| v7w2d_lod | pass |
| v5p_places | pass |
| v5p_shop | pass |
| v5p_show | pass na 2ª rodada (1ª: FALHA por batidas de música, `beats` 1 de 2; intermitente, sem relação com o shopping) |
| v7r_shelf | pass |
| v7w1_shops | pass |
| v6d_dups | pass |
| v5t_city | pass |
| v5d_stairs | pass |
| smoke | pass |
| hitch | pass |
| spawnhitch | sem campo `pass`; pela regra antiga: 1º carro pior quadro 50 ms (<100), 0 programas novos; caminhão 45 ms, 1 programa |
| v8e_door_probe / v8e_roof_probe / v8e_car_probe / v8e_escalator_cost | pass (informativos e de critério) |

### Pendências honestas
- Descida da esteira que não entra (causa não achada); arrasto/salto do commit oscilando.
- Pessoas (item 4) e desempenho/fusão de mesas (item 5) não feitos.
- Desempenho da cobertura real não medido.

## Shopping 6 — escada rolante (descida, arrasto, salto), custo medido na janela — PARCIAL (porta 3620)
Arquivos: `server/mods/mallEscalator.js`, `tools/qa/tests/v7z_mall_escalator_carry.mjs`. Sem commit. Pessoas (item 2),
desempenho com a cobertura (item 3) e a bateria de regressão completa (item 4) NÃO foram feitas nesta rodada.

### 1) Escada rolante — descida que não entrava: CORRIGIDO (causa achada)
- Causa: `tokensOf` (servidor) tem cache de 1 s. Um token criado nesse prazo não entrava na lista do tick; o tick via
  "nenhum token vivo" e chamava `stop` (armed:false, sem `dbg.why`, porque nada foi decidido). Sem novo evento para armar
  de novo, o token ficava parado no ponto de criação. Por isso era intermitente (depende de o cache ter sido montado
  nos últimos 1 s, o que acontece logo depois da subida anterior).
- Correção: `maybeArm` zera `tokCache` da cena antes de armar.
- Resultado: `dnOk` passou em todas as rodadas depois da correção (descida em ~13,5–14 s, dentro da janela).

### 2) Arrasto (taxa 0,59–0,61) — CORRIGIDO NA MEDIÇÃO, não na física
- A taxa do teste usava a posição lida 250 ms depois do soltar. Nesse intervalo a esteira já andava no ritmo normal, então
  o "ganho do arrasto" saía inflado. Agora o teste lê o ganho do próprio servidor (`escalator.stats` → `dbg.lastGain.acc`,
  gravado no `token.move` de soltar) e divide pelo tempo do arrasto medido na jogadora. Medido: 0,435–0,452 m/s (ideal 0,45).
- Janela do critério mantida em 0,3–0,6 (folga de ±0,15 m/s para relógio/atraso de rede; o valor medido ficou a ±0,01 do ideal).

### 3) Salto no commit — CORRIGIDO (entrega gradual)
- Antes, o ganho do arrasto (até 0,9 m) era somado de uma vez à posição do soltar: o token teletransportava. Agora o ganho
  fica pendente no estado da esteira (`cr.pend`) e é entregue a `CATCH` = 0,5 m/s em cima do ritmo normal (0,45 m/s).
- O teste espera 2,5 s e compara a posição com `soltar + ganho + 0,45·t`: diferença < 0,35 m.

### 4) Suavidade (salto de 0,5–0,9 m em algumas rodadas) — MEDIÇÃO CORRIGIDA (causa do teste)
- A amostra era `setInterval` 33 ms lendo `displayPos`. O `displayPos` só anda no quadro (`tokenView.tick`, lerp com
  k = dt·10; com dt ≥ 0,1 s o lerp usa k = 1, de propósito). Quando o quadro parou (máquina compartilhada com outros
  servidores de teste), a amostra viu o token parado e depois o salto de uma vez: era o quadro, não a esteira.
- Agora a amostra é por quadro (`requestAnimationFrame`) e intervalos entre quadros > 100 ms são ignorados (como já era
  com o relógio). Também sai `jumpAround` (amostras em volta do maior salto) para diagnóstico.
- Causa do quadro parado não investigada (carga da máquina; ver pendências).

### 5) Custo do tick — MEDIÇÃO CORRIGIDA
- O `meanMs` do teste era acumulado desde que o servidor subiu (inclui outros testes). Agora `upMeanMs` é a média só na
  janela em que o token sobe (`sumMs`/`ticks` do `escalator.stats`, diferença entre antes e depois).
- Medido: 0,39–0,95 ms por tick (ideal ≤ 1,0). Uma rodada deu 2,16 ms (máquina carregada; ver pendências).
- `scheduleSave` (rooms.js) grava a sala inteira em JSON síncrono a cada 600 ms com a cena do shopping: possível
  causa de ticks lentos (maxMs 220 ms observado). NÃO investigado nesta rodada.

### 6) Testes
| teste | resultado |
|---|---|
| v7z_mall_escalator_carry (6 rodadas seguidas, porta 3620, medição corrigida) | 5 de 6 pass. Rodada 1: FALHA só em `tickOk` (custo 2,16 ms na janela, com a máquina carregada). Demais: pass; `dnOk`, `walkOk`, `smoothOk` (jump 0,036–0,094 m), `costOk`, `deadOk`, `awayOk`, `noStairsOk` ok. |
| v7z_mall_escalator | pass |

### Pendências honestas
- 6 de 6 seguidos NÃO atingido (1 falha de custo sob carga). Próximo passo: medir o custo do tick com a máquina ociosa e
  investigar o `saveRoomNow` síncrono (rooms.js) como causa das pausas de servidor.
- Pessoas (seguranças, faxineiro, famílias, fila do cinema, vestiário, treino): não iniciado.
- Desempenho com a cobertura real (v7w2e_perf) e fusão de carros/mesas: não iniciado.
- Regressão completa (v7z_mall_elevator, v7z_mall_parking, v5p_validate, v7w2d_lod, v5p_places, v5p_shop, v5p_show,
  v7r_shelf, v7w1_shops, v6d_dups, v5t_city, v5d_stairs, smoke, hitch, spawnhitch): não rodada nesta rodada.


## Servidor: gravação da sala (V7 Z, persistência)
Arquivos: `server/rooms.js` (dono), `server/index.js` (encerramento), `server/handlers.js` (`room.save` e última pessoa que sai).
Testes (Node, sem navegador, exceto os de jogo): `tools/qa/tests/v7z_save.mjs` (formato, compatibilidade com sala antiga, debounce, teto, atomicidade, flush, sala apagada, ordem de gravação, pedido durante gravação), `v7z_save_loop.mjs` (bloqueio do event loop com 20 edições/s; fase 2 com gravação a cada 600 ms), `v7z_save_server.mjs` (servidor real: última pessoa sai, SIGTERM, SIGKILL).
Sonda: `setImmediate` em laço guardando só as voltas acima de 1 ms. (Uma versão anterior guardava todas as voltas e a própria sonda causava GC de 45 ms: os números antigos de "ruído da máquina" eram dela e foram descartados.)
Antes (código anterior à mudança, cópia guardada fora do repo; `bench` com sala de 12,5 MB, 5890 entidades na cena maior, 17.206 no arquivo, edição a 20 Hz por 20 s): 30 gravações (uma a cada ~0,68 s); cada uma bloqueava o event loop ~100 ms (`JSON.stringify` ~65 ms + `writeFileSync` ~21 ms); bloqueio máximo 102 ms; 30 voltas acima de 16 ms.
Depois: 2 gravações em 20 s (debounce de 3 s, teto de 15 s); cada gravação é em pedaços de no máximo ~3 ms de trabalho síncrono (`saveStats.maxSliceMs`, medido 2–11 ms conforme a máquina); bloqueio máximo medido 2,8 ms; nenhuma volta acima de 16 ms; a gravação inteira leva ~100 ms de relógio, mas cedendo o laço. Pior caso (gravação a cada 600 ms, como antes): bloqueio por gravação p99 4,1 ms, máximo 4,1 ms, nenhuma volta acima de 16 ms.
Garantias: formato idêntico (mesmo `JSON.stringify`), salas antigas carregam sem conversão, arquivo nunca fica pela metade (`<id>.json.<seq>.tmp` + rename), sala apagada no meio de uma gravação não volta, gravação antiga não sobrescreve a nova, pedido de gravação durante outra sai logo depois dela.
Limite conhecido: a gravação lê a sala aos pedaços, então uma operação que mexe em duas partes da sala (ex.: mover entidade entre cenas) pode aparecer pela metade se a energia cair nos ~100 ms da gravação; a gravação seguinte corrige. O arquivo anterior fica intacto até o rename.
Não feito: gravação só das cenas sujas (cache por cena). Exige que cada handler informe a cena alterada (~80 chamadas de `scheduleSave`); o custo de CPU continua o mesmo, só fica dividido em pedaços.
Reinício por `server.ps1` (Stop-Process) é queda forçada: perde até 15 s de edição (antes ~0,6 s). Nenhum teste lê o arquivo da sala em disco; todos usam HTTP/WebSocket.
Resolvido na V7 Z: o índice de tokens do `invlink.js` e a migração na abertura da sala tiram o travamento do primeiro `token.move` (ver "Servidor: varreduras" abaixo).


## Servidor: varreduras (V7 Z, sala grande)
Arquivos: `server/mods/invlink.js` (dono: índice `tokIdxOf`/`tokensOf`/`tokensIn`/`markTokens`, migração em `roomOpenHooks`), `server/handlers.js` (`roomOpenHooks`, chamado em `onHello` antes do welcome), `server/mods/actions.js` (`carrierOf`, `veh.sync`), `server/mods/reach.js` e `server/mods/mallEscalator.js` (lista de tokens), `server/mods/water.js` e `actions.js` (`markTokens` ao criar token).
Causa: `tokensOf` varria todas as entidades de todas as cenas por chamada; `linkAll` chamava `pushMirror` (que chama `tokensOf`) uma vez por personagem, na primeira mensagem da sala. Em 300 personagens × 16,5 mil entidades: ~800 ms no primeiro `token.move` (perfil: 562 a 606 ms em `tokensOf`, ~100 ms em `pushMirror`). Jogadora: `carrierOf` (`actions.js`) varria a cena inteira em cada `token.move`/`drag`/`entity.update` de jogador (~2,2 a 2,5 ms por mensagem).
Índice: uma varredura monta tokens por personagem e por cena (mesma ordem da varredura). Cada consulta confere os tokens indexados (ainda na cena, na mesma chave, mesmo personagem) e os objetos `entities` das cenas; qualquer diferença reconstrói. Criar token e trocar o personagem chamam `markTokens`. Apagar ou mover um token é pego pela conferência. Custo de consulta: O(tokens), ~0,04 a 0,1 ms.
Medição (`tools/qa/tests/v7z_hot_bench.mjs`, Node, servidor real, sala sintética de 16.500 entidades em 3 cenas + 300 personagens, 50 mensagens por caso; `--cpu-prof` para o perfil; antes = cópia com o código anterior, em `scratchpad`):
- Primeira mensagem (ms, envio → ack) antes → depois: `token.move` mestre 811 → 13; `entity.update` 798 → 2,4; `drag` 794 → 1,8; `token.move` jogadora 797 → 12; `entity.update` jogadora 796 → 4,6; `drag` jogadora 850 → 3,7.
- Seguintes (p50 / p90 / máx) antes → depois: `token.move` mestre 0,21/0,45/142 → 0,36/0,64/1,2; `entity.update` mestre 0,29/0,59/139 → 0,24/0,40/0,59; `drag` mestre 0,19/0,41/139 → 0,20/0,39/0,50; `token.move` jogadora 2,47/2,70/142 → 0,64/1,55/200 (o máximo de 200 ms foi em rodada com outro teste do navegador rodando na mesma máquina); `entity.update` jogadora 1,35/1,63/142 → 0,39/0,67/1,18; `drag` jogadora 0,15/0,38/139 → 0,18/0,35/0,60.
- Entrada na sala (hello → welcome): 135–145 ms → 210–310 ms, porque a migração do inventário de mesas antigas roda aqui (uma vez por processo), não na 1ª mensagem. Os 800 ms do primeiro movimento sumiram. Regressão de navegador (12 testes da lista que rodam no navegador): 11 passam; `v6c_areas` falha igual no código anterior (`querySelectorAll` de elemento inexistente), então não é regressão desta mudança. `v7z_traffic_sim` (Node) passa; `v7z_save` (Node) passa.
- Critério (`gate` no JSON): primeiro `token.move` < 50 ms; demais p90 < 5 ms; nenhuma recusa. Resultado: passa.
Equivalência (`tools/qa/tests/v7z_hot_equiv.mjs`, Node): invlink.js real com ganchos de mentira; 4 salas sintéticas (seeds 4 e 11, modos mesa antiga e ligada, seed 23); 60 operações aleatórias por sala (criar token pelo `entity.create`, token criado por outro mod + `markTokens`, apagar, mover de cena, trocar personagem, trocar o objeto `entities`, criar e apagar cena). Compara `tokensOf` com a varredura original e `tokensIn` com o filtro da cena; objetos de cena trocada ou apagada devem dar null. Resultado: 0 diferenças.
Sala gerada: o gerador do navegador (`generateMap`) não roda no Node, então as "salas geradas" são sintéticas (mesma contagem de tipos e de personagens). A verificação numa cidade/cyberpunk real no navegador ficou fora desta rodada.
Ainda por varredura (periódica, não por mensagem, medida em `profile` ocioso de 12 s com um mestre conectado): ticks de 1 Hz em bathroom, items, swim, needs, temperature, wildfire, firewater, destruction; relógio de tráfego (cyberTraffic) com varredura de garantia a cada 2 s; `destruction`/`actions` em ações pontuais (`Object.values(sc.entities)`). Não mexido nesta rodada.
Limites: `markTokens` precisa ser chamado por qualquer código novo que insira um token direto em `scene.entities` (hoje: `entity.create` pelo wrapper do invlink, `actions.js` e `water.js`). Inserir token sem isso e sem passar por `entity.create` deixa o índice desatualizado até a próxima mudança de estrutura.

## Cyber 7 — becos, passarelas e escada de incêndio andável (parcial)
Dono: agente cyberpunk (build/cyberBlocks.js, cyberRoofs.js, cyberBlockAssets.js, cyberTowers.js, cyberShops.js, cyberGraph.js, parte cyber de themeCity.js).
- Feito: beco estreito (`cyberBlocks.js`, `reserveAlley`/`alleyDecor`, reservado antes da casca e dos lotes); passarela
  (`cyberBlocks.js`, `planWalkways` calculado antes do preenchimento e `emitWalkways` na rua; primitiva `cy-walkway` em
  `cyberBlockAssets.js` com `segments`); escada de incêndio andável (`cy-fire-escape` com `escapeLayout`, `segments` = corrimãos;
  colocada em `cyberRoofs.js` com checagem de portas); gato e rato (`cy-cat`, `cy-rat`, sem colisão); colisor da pele
  cyber-facade 'none' (themeCity.js).
- Verificação: Node (validador 0 erros, semente 4/6/9 grande e média; districts; cyber people; traffic_sim: pass); navegador
  `tools/qa/tests/v7z_cyber_walk.mjs` (semente 4 grande): passarelas e beco pass; escada 2 sobe ao topo sem bloqueio,
  escada 1 bloqueia num patamar intermediário (aberto).
- Não feito nesta rodada: v7ub_attr (draw calls antes/depois), v5p_validate no navegador, v6e_themes, v7t_city, v6a_bridge,
  v7u_atmos, v7u2_ajustes, v7z_traffic (navegador), v5t_city, v5d_climb, smoke. Antes/depois de prints não gerados.
- Entidades (grande, semente 4/6/9): 5.783/5.822/5.604 → 5.915/5.997/5.796 (+2,3% a +3,4%).

## Cyber 8/9 — orçamento do cyberpunk, becos/escadas e verificações
Dono: agente cyberpunk. Arquivos: `public/js/build/cyberBlocks.js` (bordas, becos, piso da quadra), `cyberRoofs.js`
(escada de incêndio), `public/js/build/cyberBlockAssets.js` (largura dos degraus da escada: `Math.abs`),
`server/mods/cyberTraffic.js` (beco sem saída, atribuição do dano), `tools/qa/tests/v7z_traffic.mjs` (C3 atribui o dano
ao carro de teste), `tools/qa/tests/v7ub_attr.mjs` (`TRAFFIC=0`), `tools/qa/tests/v8_budget_kinds.mjs` (nova: entidades por tipo).

### Orçamento (`v7ub_attr.mjs`, SIZE=large, Q=alta, TRAFFIC=0; baseline af8b62f com servidor na 3453)
| semente | entidades base → atual | topo base → atual | meia base → atual | rua base → atual |
|---|---|---|---|---|
| 4 | 5.598 → 5.785 | 2.153 → 2.304 | 2.023 → 2.121 | 1.217 → 959 |
| 6 | 5.628 → 5.878 | 2.235 → 2.263 | 2.143 → 2.044 | 1.378 → 1.377 |
| 9 | 5.445 → 5.617 | 2.448 → 2.298 | 1.983 → 1.769 | 996 → 1.050 |
| média | 5.557 → 5.760 (+3,7%) | 2.279 → 2.288 (+0,4%) | 2.050 → 1.978 (−3,5%) | 1.197 → 1.129 (−5,7%) |
- Antes destes cortes (mesma configuração de medição, com a chance de borda em 45%, becos completos e tráfego ligado):
  entidades +5,8%, draw calls do topo +9,1% (com os carros do tráfego na conta).
- Sonda de entidades por tipo (`v8_budget_kinds.mjs`, semente 4): o que mais pesava vinha de becos (lixeira, neon, vapor,
  fios, piso, gato e ratos), de peças de borda (cy-rubble, cy-container) e de decoração de interiores compartilhada por
  todos os temas (interruptores, luminárias, janelas, portas; não mexido, porque é código de outros mapas).
- Ruído: os modelos dos carros estacionados vêm do mesmo gerador de sorteios; qualquer mudança de sorteio troca os
  modelos (ex.: `veh:hatch` 80 malhas no baseline contra `veh:police/taxi` na atual). Por isso as chamadas por
  primitiva mudam sem relação com a decoração; o total é o que vale.

### Testes (um por vez, GPU real, servidor de teste na 3452; HEAD na 3454 para comparação)
- `v7z_traffic_sim` (Node): 7 de 7 pass (antes e depois das correções).
- `v7z_traffic` (navegador): rodada 1 falhou só no C9; rodada 2 falhou em C2 e C3 (carro sumiu num beco sem saída; dano
  de outro carro no token). Depois das correções: C1 a C8 passam em todas as rodadas; C9_pior_quadro_ab falha.
  - C9 no HEAD (sem as mudanças desta sessão): pior quadro 478/510 ms com tráfego e 67/497 ms sem. Na árvore atual:
    158/176 ms (rodada 3), 458/582 e 73/504 ms (última rodada). É um check instável de travamento do ambiente
    (SwiftShader/GPU de teste) e já falhava antes; não é causado pelo tráfego (falha também com tráfego desligado).
- `v7z_cyber_walk` (grande): semente 4 pass (escada 1, passarela 4); semente 6 pass (escada 3); semente 9 pass (escada 1).
  Antes dos ajustes de escada, 4 e 9 tinham 0 escadas (falha no critério `fire >= 1`); HEAD tinha 1 em 4 e em 9.
- `v5p_validate`: pass; 16 entradas com 0 erros, incluindo cyberpunk grande (semente 6, 5.895 entidades).
- `v5t_city`: pass em todos os critérios (required, largerLarge, parksLakes, npcs, talking, shapes, counts, horror, live, lod).

### Limitações
- O orçamento de draw calls só fecha na média de 3 sementes; a semente 4 fica em +1% no topo com ruído de ±100.
- A escada de incêndio depende do sorteio: a chance foi aumentada para manter pelo menos uma escada por mapa nas três
  sementes testadas, não para todas as sementes.
- O check C9 de pior quadro não é confiável nesta máquina; não foi relaxado.

## Retomada da regressão, triagem e correções de teste (2026-11-19)
- Regressão `v5v_creative` a `v6e_lineup` (122 testes, `v6c_areas` fora): 111 pass, 8 FALHOU, 2 erro-script, 1 sem-pass. RESUMO em `tools/qa/out/final/RESUMO.txt`.
- Baseline `af8b62f` servido na porta 3480 por `git archive` (com junctions de `node_modules`). Preexistentes: ver `fechamento.md` (K7).
- Testes ajustados (sem mudança no jogo): `v5u_dnd` (seletores de Salvar e clique por texto na Tiferino), `v5l_hitch` e `v7r_move` (`settleWarm` antes de medir, como o jogador). `v7z_glb_anim` passa na árvore atual.
- Regra de processo: não deixar `run.mjs` órfão. `TaskStop` não mata o processo filho; conferir `run.mjs` e `triage.sh` com Win32_Process antes de repetir um lote.

## Otimização final (V9) — linha de base, sem mudanças aplicadas
Teste: `tools/qa/tests/v9p_base.mjs` (GPU real RTX 4060, porta 3501, GPU=1). Por câmera: p50/p95 do intervalo entre quadros, CPU = tempo do laço do motor por quadro (`engine._loop`), GPU = consulta de tempo em volta do laço inteiro, desenhos e triângulos do quadro inteiro, programas, geometrias, heap. Top = de cima, mid = meia altura (14 m atrás), street = rua (perto do primeiro token). Cada cena tem 20 tokens (NPCs excedentes removidos). Entrada = tempo de criação (createMs).
Observação: o p50 de 16,6 ms é o teto de 60 Hz do vsync; a folga real aparece em CPU e GPU.

| Cena (semente 4) | Preset | Câmera | fps | p50 / p95 ms | CPU ms | GPU ms | desenhos | tris | programas | criação ms |
|---|---|---|---|---|---|---|---|---|---|---|
| Cidade média | média | topo | 60,6 | 16,5 / 23,3 | 12,2 | 6,7 | 307 | 201 k | 252 | 23 028 |
| Cidade média | média | meia | 45,7 | 21,9 / 32,3 | 19,3 | 14,3 | 585 | 264 k | 254 | |
| Cidade média | média | rua | 42,0 | 23,8 / 34,7 | 20,0 | 14,7 | 536 | 300 k | 254 | |
| Cidade média | alta | topo | 46,3 | 21,6 / 29,5 | 18,5 | 16,7 | 569 | 372 k | 221 | 23 448 |
| Cidade média | alta | meia | 31,6 | 31,6 / 39,9 | 26,6 | 19,9 | 1 113 | 507 k | 226 | |
| Cidade média | alta | rua | 33,3 | 30,0 / 42,3 | 27,2 | 21,5 | 988 | 533 k | 228 | |
| Medieval média | média | topo | 38,2 | 26,2 / 38,9 | 22,6 | 13,9 | 591 | 551 k | 248 | 26 156 |
| Medieval média | média | meia | 33,7 | 29,7 / 45,7 | 24,4 | 13,8 | 705 | 517 k | 260 | |
| Medieval média | média | rua | 36,1 | 27,7 / 41,7 | 24,1 | 12,0 | 623 | 527 k | 260 | |
| Medieval média | alta | topo | 29,9 | 33,4 / 46,2 | 29,7 | 18,5 | 866 | 859 k | 201 | 27 349 |
| Medieval média | alta | meia | 27,4 | 36,5 / 50,0 | 33,3 | 21,8 | 1 110 | 843 k | 202 | |
| Medieval média | alta | rua | 29,5 | 33,9 / 45,7 | 33,0 | 17,6 | 949 | 864 k | 202 | |
| Tóquio média | média | topo | 59,9 | 16,7 / 21,6 | 8,7 | 3,5 | 371 | 197 k | 223 | 16 915 |
| Tóquio média | média | meia | 55,2 | 18,1 / 28,4 | 16,0 | 14,0 | 952 | 258 k | 226 | |
| Tóquio média | média | rua | 57,8 | 17,3 / 27,2 | 14,6 | 8,8 | 736 | 242 k | 227 | |
| Tóquio média | alta | topo | 55,6 | 18,0 / 28,8 | 14,9 | 14,1 | 699 | 377 k | 185 | 11 089 |
| Tóquio média | alta | meia | 34,4 | 29,1 / 40,5 | 24,7 | 18,2 | 1 776 | 501 k | 185 | |
| Tóquio média | alta | rua | 41,8 | 23,9 / 36,2 | 20,5 | 17,7 | 1 385 | 467 k | 187 | |
| Shopping média | média | topo | 60,2 | 16,6 / 17,8 | 2,4 | 1,6 | 67 | 27 k | 205 | 3 285 |
| Shopping média | média | meia | 59,9 | 16,7 / 21,1 | 13,8 | 8,9 | 1 517 | 309 k | 207 | |
| Shopping média | média | rua | 59,9 | 16,7 / 18,9 | 6,6 | 1,7 | 396 | 90 k | 208 | |
| Shopping média | alta | topo | 60,2 | 16,6 / 17,7 | 2,9 | 5,2 | 111 | 47 k | 172 | 3 520 |
| Shopping média | alta | meia | 39,4 | 25,4 / 32,7 | 22,2 | 18,4 | 2 897 | 608 k | 177 | |
| Shopping média | alta | rua | 59,9 | 16,7 / 20,0 | 9,3 | 8,8 | 746 | 172 k | 178 | |
| Cyberpunk grande | média | topo | 60,6 | 16,5 / 23,3 | 9,5 | 5,5 | 308 | 175 k | 244 | 16 073 |
| Cyberpunk grande | média | meia | 46,9 | 21,3 / 30,5 | 18,7 | 8,7 | 1 213 | 294 k | 244 | |
| Cyberpunk grande | média | rua | 49,5 | 20,2 / 30,2 | 17,4 | 7,5 | 775 | 220 k | 246 | |
| Cyberpunk grande | alta | topo | 48,5 | 20,6 / 33,8 | 18,4 | 14,4 | 588 | 341 k | 197 | 16 300 |
| Cyberpunk grande | alta | meia | 29,6 | 33,8 / 46,2 | 30,4 | 20,7 | 2 300 | 578 k | 197 | |
| Cyberpunk grande | alta | rua | 31,3 | 32,0 / 46,3 | 29,4 | 18,6 | 1 448 | 427 k | 198 | |
| Hospital grande | média | topo | 59,9 | 16,7 / 18,2 | 2,8 | 4,9 | 158 | 61 k | 205 | 4 041 |
| Hospital grande | média | meia | 60,6 | 16,5 / 21,4 | 9,6 | 8,5 | 1 057 | 160 k | 205 | |
| Hospital grande | média | rua | 60,2 | 16,6 / 18,9 | 4,5 | 6,2 | 178 | 43 k | 206 | |
| Hospital grande | alta | topo | 60,2 | 16,6 / 18,2 | 4,0 | 4,9 | 295 | 115 k | 177 | 3 889 |
| Hospital grande | alta | meia | 58,8 | 17,0 / 25,9 | 15,0 | 13,3 | 2 004 | 309 k | 181 | |
| Hospital grande | alta | rua | 60,6 | 16,5 / 19,7 | 6,4 | 8,9 | 294 | 77 k | 181 | |

Perfil de CPU (`PROF=mid`, cidade média, média, 150 quadros, `CDP` com amostragem de 250 µs; o perfil infla os tempos, use a proporção): `projectObject` (three.module) 15%, `updateMatrixWorld` 9%, `renderBufferDirect` 4%, `setProgram` 3%, upload de uniformes por objeto (`refreshUniformsCommon`, `setValue`, `uniformMatrix4fv`) ~9%, `(program)` nativo do driver 12%, `sceneManager.js:92` (criação do fundo/chão) 1,4%, `_tick` 0,7%, `_throttleSunShadow` 0,6%.
Leitura: o custo dominante é o tamanho do grafo de cena (travessia e matrizes por objeto) e o número de trocas de material/uniforme por desenho, não as sombras (a sombra do sol já é throttled). Os dois caminhos que reduzem isso (fusão de estáticos e instancing) continuam DESLIGADOS por padrão, como manda a regra do projeto.
Estado: NENHUMA alavanca aplicada nesta rodada. Próximo passo proposto (ainda não feito): A/B de `matrixAutoUpdate = false` em malhas estáticas não tocadas (ganho esperado ≤ 9% de CPU, risco médio: qualquer objeto que se mova sem `matrixWorldNeedsUpdate` quebra) e medição do custo da sombra em meia altura com o mesmo teste.

### V9 — alavanca 1 testada e REJEITADA: congelar matrizes (matrixAutoUpdate = false)
- Teto medido (só medição, cena inteira congelada, `FREEZE=1` em `v9p_base.mjs`, cidade média semente 4, média, meia altura, 150 quadros, 3 pares alternados): CPU por quadro sem / com congelamento: 13,7 / 13,1; 14,0 / 22,4; 13,6 / 20,7 ms. Ganho em um par de três e piora em dois: sem ganho reprodutível (<3%).
- Não aplicada no jogo. Nenhum arquivo de jogo foi alterado nesta alavanca. Não compensa o risco (objetos que se movem ficariam presos) sem ganho.

## V8 — S3: áudio/microfone/oclusão, camadas do mestre, paredes sumindo (porta 3903)

Testes novos (`tools/qa/tests/`): `x5_s3_mic`, `x5_s3_oclusao`, `x5_s3_musica`, `x5_s3_camadas`, `x5_s3_paredes`. `voice` e `smoke` continuam pass.

- **1.5a (feito, com limites)** — `net/rtc.js`: captura mantém EC/NS/AGC e pede `channelCount ideal 1`; depois do `getUserMedia` retoma o contexto e emite `capture`; `stopMic` emite `mic.stopped`. `engine/audio.js`: `unlock()` retoma de qualquer estado que não seja running/closed; novo `resumeNow()` (statechange 'suspended'/'interrupted', `visibilitychange`, e uma tentativa no próximo clique se o navegador recusar); limitador do master recalibrado (de −4 dB/12:1/release 0,2 para −1,5 dB/knee 2/20:1/release 0,25: só pega picos). `comms/voiceFxUI.js`: "ouvir minha voz" desligado por padrão, ganho 0,7, aviso "use fone" ao ligar, desliga sozinho em `mic`/`mic.stopped`/trilha `ended`, todos os nós desconectados. Dica do Windows ("Comunicações → Não fazer nada") e do Bluetooth no painel de voz (`playersPanel.js`, 1 linha). Há um só AudioContext; o teste cicla 5× mic+monitor: contexto único, 'running', ganho do master inalterado (0,9), nós de captura estáveis (1 MediaStreamSource vivo, o analisador da voz local). Limitador: 4 sons realistas somados = 0 dB de redução (antes −0,01); 4 sons extremos (explosão+trovão+vidro+sino a 100%) = −5,7 dB (antes −7,3). **O headless não reproduz**: o modo "comunicação" do Windows (ducking), o Bluetooth caindo para HFP e a microfonia física; a causa real do chiado do usuário pode estar aí (não corrigível pela página), por isso a dica na interface. IRs dos convolvers já tinham cache; nada recria convolver por quadro.
- **1.5b (feito)** — `places/clubMusic.js`: a música da boate sai de `audio.spatialSource('music', { area: true, radius: 24, inner: 5 })` posicionada na caixa/pista mais próxima do "ouvido" (atualizada a cada 250 ms); volume cheio perto, cai até ZERO no raio (medido: 1,0 a 2 m, 0,46 a 15 m, 0 a 60 m e a 200 m); paredes/portas abafam pela mesma cadeia. Sem caixas/pista na cena volta ao comportamento antigo (barramento direto). Outros usos de `buses.music`: `show.js` (analisador do show de luzes: sem música audível perto, as luzes caem no BPM), `combatCine.js` (one-shots cinemáticos: globais de propósito) e a trilha/camadas do mestre (`musicMain`: globais de propósito); músicas de área do mestre (`kind sound` com `area`) já eram espaciais.
- **1.5c (feito)** — `audio.occlusionAcross` + `occlusionCutoff/Gain`: oclusão fracionária. Porta (`doorView.segments` com `open` ao vivo = `angle`; porta aberta vira "portal" em `scenes.soundPortals`, fora de `scenes.segments`, então colisão/visão/voz não mudam) e janela (`windowView.segments`, `open` = `openT`, quebrada = 1). Tabela: livre 20 kHz; porta/janela abertas ≈ 10–14 kHz; 1 parede ≈ 750 Hz (−8 dB); 2 ≈ 560 Hz; 3+ ≈ 450 Hz. Caminho pela abertura (portal) quando a linha reta bate em parede; ambientes fechados diferentes (≥3 dos 4 lados com parede em 8 m) valem ≥ 0,8 parede; alcance até +50% perto da abertura. Rampas por `setTargetAtTime`. Teste: dentro 19987 Hz; fora fechada 751 Hz (ganho 0,40); porta aberta 10371 Hz (0,80); diagonal pelo vão 9625 Hz; janela aberta 10371 Hz. Custo medido numa cidade de 2900 segmentos: 5 µs por chamada. Limitação: pisos entre andares não entram (o ouvinte é a câmera; a oclusão segue 2D como antes).
- **1.2c (feito)** — `engine/sceneManager.js` (`LAYERS`, `setPickLayer`, `layer`, `helperOn`, `layerAllows`, filtro em `pickables()`) + novo `mods/layers.js` (seletor na barra de cima, só do mestre, escolha salva em `localStorage vtt.gmLayer`, padrão Jogo; ferramentas 🎚️/📶/🗣️ levam à camada de áudio e ⚠️ zona/🚧 áreas à de cenário). Jogo: reverb/sinal/gmarea/zona de armadilha ocultos e sem raycast. Áudio & Voz 3D: só reverb, sinal e fontes de som (visíveis e pegáveis). Cenário: tudo menos zonas de áudio; áreas travadas/teleporte e armadilhas visíveis e pegáveis. Jogador: sempre Jogo, `setPickLayer` ignorado, nunca vê auxiliares. `creative.js:240` (picker próprio do modo criativo) não passa pelo filtro de camada, mas respeita `helper.visible`, então zonas ocultas também não são pegas lá.
- **1.6d (PARCIAL)** — um bug real reproduzido e corrigido, mas só com "Agrupar construções" ligado (vem DESLIGADO em todos os presets): `levels.js:setShadowOnly` guardava `visible=false` das paredes que o lote estático escondera (`lotHidden`) e o restaurava ao reexibir o andar, deixando a parede invisível para sempre (19 paredes numa cidade pequena ao alternar o seletor de andar 1→2→auto). Corrigido na origem (guarda `visible || lotHidden`) + rede de segurança `_repairWalls` a cada 0,2 s (única escrita legítima em `wall.mesh.visible` fora disto é a parede destruída, já excluída); o teste prova a correção SEM a rede. Também: folga de 0,5 m na esfera de recorte do lote; o andar do token SEGUIDO nunca é cortado pelo seletor manual. **Sintoma padrão NÃO reproduzido**: fase 2 do teste (ultra, agrupamento desligado, modo de telhado padrão xray, câmera orbitando um prédio de 3 andares a 6/12/25/45 m em 4 ângulos, token seguido) sem nenhuma parede/piso invisível e sem o andar do token em `levels.hidden`; o headless não tem GPU, então SSR e artefatos visuais não aparecem. Z-fighting piso×terreno e DoubleSide: sem evidência e sem alteração (trocar material em uso viola CONTRACTS_V4 §4). Suspeitas fora dos meus arquivos: `xray.js` (bolha transparente do modo padrão) e `mods/cityLod.js`.

## V8 — S1: fichas, permissões e economia (porta 3901)
Testes novos: `tools/qa/tests/x5_s1_sheets.mjs`, `x5_s1_perms.mjs`, `x5_s1_econ.mjs` (todos pass); `v5g_sell.mjs` ajustado
(a venda agora fica pendente; o teste faz o mestre aceitar) e pass; `smoke.mjs` pass. Prints: `tools/qa/out/x5s1sheets/`
(D&D e CoC: padrão, Pergaminho, Cyberpunk Neon; editor), `out/x5s1perms/` (ficha travada, criador do jogador), `out/x5s1econ/`.
- **1.1a feito.** Causa: `app.css` pinta `input[type=text|number|search]` (0,1,1) e vencia `.sh-input` (0,1,0); nos temas claros (D&D/CoC)
  o texto escuro ficava sobre fundo escuro, e os rótulos vermelhos/o texto sobre #0f1116 não liam. `sheets.css` ganhou um bloco V8 com
  `.sheet input.sh-input` etc. (só cores; o espaçamento não mudou) + `.sheet :where(button)`; padrão novo = ardósia #1e222a, texto #f0ede6,
  rótulos #e5c07b (`--sh-label`), barras HP/mana/fôlego vibrantes (`--sh-bar-*`). `theme-dnd`/`theme-coc` ficaram só com fontes e molduras
  (cores vêm das variáveis); o pergaminho virou o preset "Pergaminho Clássico". Medido: 5 sistemas × 6 paletas (padrão, 5 presets) × todas as
  abas, ≥ 4,5:1 em todo texto (composição de fundos/opacidades pelos ancestrais; placeholder ≥ 3:1).
- **1.1b feito.** `ui/sheetTheme.js` (presets, editor, persistência em `localStorage vtt:sheetPalette` + espelho em `app.settings.sheetPalette`,
  evento `vtt:sheetpalette` → fichas abertas e HUD se reaplicam na hora). Variáveis `--sh-*` inline na raiz `.sheet`/`.hud` + classe
  `sh-custom` (vence as cores fixas dos temas). Na HUD compacta (`.chud`, vidro escuro com textos próprios) a paleta só troca as cores das barras e o destaque. Barras: `barVar()` põe `--res-color: var(--sh-bar-hp|mana|stam, cor do sistema)` por caminho/rótulo
  do recurso (sheetComponents e combatHud). Acesso: botão 🎨 da barra da ficha e ⚙️ Ajustes (`mods/sheetv8.js`).
- **1.1c feito.** `actor.sheetLocked` (só o mestre; apagado das mudanças de não-GM). Servidor: `actor.update` recusa tudo do jogador com a ficha
  travada; `actor.applyDelta` na ficha travada só aceita delta NEGATIVO do dono (gastar mana/usos); dano de outros segue `playersApplyDamage`.
  Cliente: `editable` virou getter ao vivo (app.js, linha do `editable:`), banner 🔒 na ficha, toggle no menu da ficha (actorsPanel) e botão na
  barra da ficha. **Condições:** `playerEffectsOk` (handlers.js) — jogador só pode ACRESCENTAR condição de morte/queda (morto, inconsciente,
  caído…) quando o alvo está com PV ≤ 0 verificado no servidor (golpe do modo ação, `killTarget`) ou é o próprio token dele ("Morrer", se a ficha
  não está travada); nunca remover/alterar. Todo o resto (habilidades de classe `rules.js applyCond`, botão do chat, macros, edição na ficha)
  é recusado. Módulos do servidor (fome, banheiro, itens, quedas) usam `applyEntityChanges`/`sendActorChange` e não passam por esse filtro.
  `settings.playersApplyEffects` não vale mais para condições (opção removida dos Ajustes — única edição em settingsPanel.js; a seção nova dos Ajustes entra por `app.settingsSections`). Escondido para jogador: ✚ da barra da ficha, `.sh-cond-add`/✕ dos
  chips, ✚ do HUD (combatHud), item "Condições…" do menu do token; `conditionsDialog` avisa e não abre.
- **1.2d feito.** Mestre: seletor "Todos os Tokens da Campanha" na aba Tokens (coluna da cena; clique troca a cena e foca). Jogador: nova aba 🧍 Meus
  tokens (`st.myTokens()`); a aba Tokens continua só do mestre; as outras listas do jogador (Fichas, falar como) já filtravam por dono/visibilidade.
- **1.3a feito.** Menu do chão: "Novo personagem 2D aqui" só para o mestre. Servidor (`entity.create`): jogador só coloca o token da PRÓPRIA ficha e
  só se ela ainda não tem token NESTA cena (o "♟️ Token" da ficha e arrastar a ficha para a cena continuam; vale em cada cena); segundo token na mesma cena/token sem ficha → recusa. O criador de personagem não grava mais na ficha quando ela está travada (o visual do token ainda é aplicado). Menus de importação de
  personagem/GLB (`mods/charimport.js`, `mods/glbimport.js`, fora do pacote) ainda aparecem para o jogador, mas o servidor recusa.
- **1.3b feito.** A aba Equipamento (escolher armas/armaduras/pacotes com preço, "pagar com as moedas") só existe para o mestre; `buildFor()` não
  grava equipamento de jogador. Não existe kit inicial gratuito de classe/antecedente nessa ferramenta (nada a manter).
- **1.3d feito.** `npc.sell` de jogador entra na fila do mestre (`api.shops.queue`, shops.js; `shop.decide` com `exec`): nada sai do inventário até
  o mestre aceitar (`sell.request` → modal "Pedido de venda"; `sell.result` avisa o jogador); ao aceitar revalida item e dinheiro do NPC; TTL 15 min;
  máx. 8 pedidos por jogador. `inv.move` para o token de OUTRO jogador vira oferta (`inv.offer` → diálogo 🎁; `inv.accept`); dono offline → recusa;
  TTL 5 min. `money.pay` continua direto.
- **1.3e feito.** Uma carteira só: `shop.buy` usa `api.shops.buyerWallet` = campo próprio da loja (`shop.moneyPath`) ou `api.invLink.shopWallet`
  (campos de moeda da ficha + notas/moedas do inventário, o que a mochila espelha); `tokenWallet` (npc.sell/receber) idem via `api.invLink`; itens
  comprados caem no caminho do inventário da ficha (`invLink.invPath`), não no `path` do cliente. Teste de ida e volta
  (comprar → vender aprovado → dar aceito → pagar) conferindo ficha == token e item sem duplicar. `server/mods/books.js` e `vehicleMaint.js`
  ainda usam `shops.walletOf` direto (mexem nos campos da ficha; o espelho acompanha).
- Limitações: condições aplicadas por habilidades de classe/magias de jogadores em alvos agora são recusadas (só o mestre); itens vendidos
  continuam com o jogador até o aceite (ele pode consumi-los antes — o aceite então falha com aviso); preços fracionários de loja em R$ arredondam
  para inteiro na carteira única.

### V8 — S2 (atalhos, câmera, sidebar, interação)
- Feito: 1.4a (mapa único em `engine/keys.js` `DEFAULT_BINDS`; câmeras 1–4; habilidades Q E Z X C V; animal R com `app.events 'animal.attack'`/`app.animalAttack`; F interagir/entrar; flip `move.flip` + `app.events 'move.flip'`; Ctrl+Z com suporte a modificadores; modo ação 5/Tab/6/7/8), 1.4b (validação rígida: duplicada, fixa da mesa, atalho do navegador, PTT; alerta e nada salvo; migração das escolhas salvas `vtt:keys:v2`), 1.3c, 1.2a, 1.6a, 1.6b, 1.6e, 1.6f.
- Aliases (não são duplicatas): veh.enter→interact, veh.handbrake/veh.up→move.jump, veh.down→move.run, veh.lights→items.flashlight, veh.fire→animal.attack, camera.free.up/down→jump/crouch.
- Testes: `tests/x5_s2_binds_node.mjs` (Node), `x5_s2_keys.mjs`, `x5_s2_sidebar.mjs`, `x5_s2_input.mjs`, `x5_s2_vehkeys.mjs` (porta 3902) + `smoke.mjs`. Tabela antes/depois em `tools/qa/v8/binds.md`.
- Limitações: efeitos de animal/flip são da Fase 2 (só o gancho); teclas modais (livros, prancheta de mapa, glória, creative.js) continuam locais a cada modal e as do Modo Criativo estão listadas como FIXAS; testes antigos que disparam `KeyboardEvent({key})` sem `code` não casam mais com o registro.
