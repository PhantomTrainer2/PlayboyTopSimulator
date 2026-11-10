# Relatórios dos pacotes V5 (resumo do coordenador)

## Coordenador — microfone, filtros de voz, mixer (item 0 parte voz, item 44)
- Causa do "ninguém se escuta": voz só P2P com STUN; pela internet muitas redes não conectam direto.
- Relé pelo servidor (`net/voiceRelay.js`, quadros binários em `server/handlers.js`): automático após ~6 s sem P2P.
- Filtros de voz (`comms/voiceChanger.js`, `voiceWorklets.js`, `voiceFxUI.js`, `comms.voicefx` no servidor).
- Ajustes → Voz: medidor, ouvir a própria voz, rota (auto/servidor/P2P), mixer com volume por pessoa.
- Teste: `tests/voice.mjs` (pass).

## A — Áudio (itens 0 música/soundboard, 5, 54, 100, 104) — CONCLUÍDO
- Aba Áudio reescrita: importar vários arquivos (botão/arrastar/Biblioteca), links do YouTube (oEmbed + IFrame
  escondido, sincronizado por startedAt/offset, volume pelo mixer, aviso se não carregar), playlist ordenável
  (arrastar, ↑↓, A–Z, embaralhar), ⏮⏯⏭⏹, barra de progresso, modo no fim (repetir lista/faixa/uma vez),
  `audio.next` (requireGM). Faixas simultâneas (＋) com play/volume/loop próprios.
- Soundboard (`audio.pad`, requireGM): botões que tocam para todos; efeitos por botão (volume, velocidade/tom,
  eco, reverb, abafado, rádio/telefone, distorção, loop); loop salvo na mesa; "Parar tudo"; "testar só para mim".
- Fogo: `FireSounds.sync` lia `f.position` mas recebia `{ pos }` → som preso na origem. Agora sai das chamas pela
  cadeia 3D (HRTF, oclusão, reverb) num sub-barramento "fire"; slider "Fogo" no mixer (`settings.volumes.fire`).
  Medido: fogo à direita +7,7 dB no canal direito.
- Chuva abafada em casa: `mods/soundscape.js` (teto acima do ouvinte + paredes) → −14,6 dB e passa-baixas.
- Música de área: som espacial com "🎵 Música de área" (raio interno/externo, anéis para o mestre) e ducking da
  música geral (continua / metade / bastante / silencia).
- Arquivos: engine/audio.js, ui/panels/audioPanel.js, mods/soundscape.js (novo), destruction/{sounds,fire}.js,
  engine/entities/miscViews.js, ui/inspector.js, shared/entities.js, playersPanel.js (linha Fogo), server/handlers.js.
- Limitações: avanço da playlist precisa de mestre online; só vídeos do YouTube (não playlists) e sem efeitos/área
  no YouTube; velocidade muda o tom junto.

## B — Regras de token (itens 4, 19, 23, 26, 33, 36, 37, 38, 80, 81) — CONCLUÍDO
- 4: resto de velocidade ~1e-19 prendia o "freia em 0" → limiar 5 cm/s (`vehicles/physics.js`); ré de ~4,2 s → 0,28 s.
- 19: "🍺 Embriaguez…" (slider, atalhos, resistência) só do mestre; servidor `items.drunk` + `drunk` fora das chaves do dono.
- 23: comida, água (inclusive rio: `actions.drinkWater`) e doce baixam a embriaguez; álcool/poção não.
- 81: tombo sorteado só pelo responsável; ≥95% fica no chão até baixar; servidor recusa mover/virar/arrastar/escalar/entrar.
- 37: morto não ataca (todos os caminhos no cliente; servidor recusa tiro/golpe/explosivo/recarga/poder de token morto).
- 80: gancho `messageGuards` no despachante do servidor recusa portas, veículos, itens, baús, comida, lanterna,
  árvores, pesca para quem só tem token morto; cliente esconde prompts; mestre segue livre.
- 36: montaria morta sem "Montar" (servidor recusa); veículo destruído entra mas não liga até reparar.
- 38: lanterna largada vira saquinho com o item dentro (bateria/durabilidade/cor preservadas).
- 33: lanterna aponta para a frente (levemente para baixo), facho na altura da mão.
- 26: "👁️ Visão…" com sliders em tempo real (e "ver pelos olhos do token"); sliders no inspetor; botão direito
  na aba ♟️ Tokens abre o mesmo menu do mapa.
- Arquivos: server/handlers.js (pequeno), server/mods/{actions,items,vehicles}.js, vehicles/{physics,controls,
  manager,psychic}.js, actions/{drunk,movement,poses,carry,items,vision(novo)}.js, mods/{actions,items}.js,
  engine/{actionMode,thirdPerson}.js, ui/inspector.js, ui/panels/tokensPanel.js, characters/paint/gear.js,
  dollMedia.js, import/puppetMedia.js, combat.js, classes/service.js, items/gear.js, app.js (1 linha).
- Limitações: portas/baús bloqueiam só se TODOS os tokens do jogador na cena estiverem mortos; água do rio não é
  conferida no servidor (1 gole/5 s).

## C — Bugs visuais (8, 10, 11a, 105, 20, 13, 52) — CONCLUÍDO
- 10 (GTAO atravessa o token): os billboards (noAO) ficam fora do g-buffer do GTAO e o AO das quinas/caixas de trás
  era multiplicado por cima deles. Agora a mistura do GTAO tem máscara de profundidade (cena × g-buffer): onde algo
  fora do AO está na frente, não escurece. Nenhum material visível muda. Medido (miolo do token, AO ligado × desligado):
  34/32 → 0/0, em ultra e alta.
- 11a (quadrado do token no SSR): os passes de normais e de "metal" do SSR desenhavam o retângulo inteiro da imagem
  (material de substituição sem alphaTest); de quebra, partículas/efeitos sem normais viravam um quadrado de 1 m na
  origem do mapa. Agora os billboards com recorte são redesenhados à parte com o alfa deles ("fantasmas" num grupo
  próprio para as normais; MeshBasic preto com map/alphaTest no metal), partículas/sprites/linhas ficam fora do
  g-buffer; a classificação é refeita a cada 15 quadros. Medido no canto transparente do token: normal·piso 0 → 1,
  metal 0 → 1.
- 8 e 105 (borrões rosa/coloridos; "bola de luz" no para-brisa): picos no alvo HDR — sol no vidro/verniz chega a ~900 e
  luz encostada numa superfície satura o half-float (65504; Inf/NaN em alguns drivers). O bloom virava uma bola da cor
  da superfície (rosa no verniz vermelho, verde nas folhas) do tamanho de meia tela, piscando com o movimento. Agora:
  teto suave do HDR (até 6 nada muda; comprime até 12 mantendo o tom; NaN/negativos → 0) no 1º passe depois da cena
  (antes do bloom) e na cor lida pelo SSR; AO NaN vale 1. Vidro e verniz ficaram como estavam: aumentar a rugosidade
  espalhava o brilho e piorava. Medido com uma sonda saturada: tela quase branca 42% (ultra) / 72% (alta) → 0,2%; o
  sol no para-brisa vira um reflexo pequeno.
- 20 (bolas verdes na vila): (1) gerar a vila POR CIMA de uma floresta/acampamento mantinha os vaga-lumes
  (`weather.layers` herdado) → `generateMap` manda `layers: []` quando o mapa não define (antes ficavam os da floresta;
  agora `[]`); (2) os vaga-lumes eram ×6 (estouravam o bloom) e acendiam em fração de segundo → agora acendem/apagam em
  ~2 s, ×1,8 (sem bloom), menores, e de dia ficam a 15%. Contribuição só da camada (mesmo instante): dia 262 → ~10 px,
  noite 102 → 9–52 px. Continuam opcionais (camada ambiente da cena). O teto do HDR cobre folhagem perto de luz.
- 13 (tempo aos trancos): o host grava a hora a cada ~5 s e o cliente fazia uma transição de ~1 s e parava (77–81% dos
  quadros parados, ~10% pulando, até 0,15° por quadro). Agora o relógio é previsto no cliente (hora gravada +
  timeSpeed × tempo desde a gravação, erro corrigido devagar; mudança manual continua rápida) e a sombra do sol anda em
  passos 4× menores com o relógio correndo, redesenhando por causa do sol no máximo a cada 3 quadros. Medido a 2 h/min:
  0% parados/pulando, passo máximo 0,005°/quadro; redesenhos da sombra iguais com token perto (72/s), 21 → 30/s numa
  cena parada sem tokens a 144 FPS.
- 52 (vento): grama, flores, árvores, folhas e frutas respondem 1,75× mais (`VTT_SWAY`); arbusto, canteiro de flores,
  samambaia e juncos do pacote agora balançam (material próprio criado na construção, pré-aquecido); novo "Vento
  aleatório" (`weather.windRandom` 0..1, aba 🌿 → Vento global): manchas de rajada irregulares que correm com o vento,
  variando força e direção (±40°) por lugar — só uniform (`uWindTurb`), sem recompilar; `scene.update` já é requireGM.
  Medido: movimento da vegetação +24–29%; nenhum programa sem ligar.
- Desempenho (RTX 2060 dividida com outros testes): A/B no mesmo quadro em blocos sorteados (`v5c_micro`): PostFX inteiro
  (cidade + rio, ultra, SSR + GTAO) GPU −2,6 / +0,4 / +0,8 ms, CPU −1,8 / +0,6 / −0,2 ms, quadro igual; tempo + vento
  GPU −0,9 / −2,1, CPU −0,6 / −1,4. Laço do passe de metal +0,09 ms de CPU (1835 objetos). Nenhuma compilação no meio.
  Uma versão anterior (material de normais com `discard` em tudo) custava ~2 ms de GPU: trocada pelos "fantasmas".
- Arquivos: engine/postfx.js, engine/environment.js, engine/sceneManager.js (só `_throttleSunShadow`), engine/wind.js,
  engine/nature.js (5 constantes), mods/nature.js (1 linha), ui/panels/lightingPanel.js (slider), engine/assetPack.js
  (import + 2 linhas no registro), engine/particles.js (vaga-lumes), engine/generators.js (3 linhas em `generateMap`).
  vehicles/kit.js e materials.js: testados e desfeitos (sem mudança).
- Testes (porta 3323, `tools/qa/tests/v5c_*`): tok (ultra e alta), hdr (ultra e alta), village, fireflies, time, wind,
  ui, trav — todos `pass`; micro e perf são informativos (variam ±1–2 ms pela GPU dividida; perf confere que nenhum
  shader compila no meio); smoke `pass`. `v5c_lib.mjs` reconstrói o "antes" desfazendo as edições (`ORIG=…`, servido
  por page.route), então o A/B roda em qualquer máquina.
- Limitações: token com alphaMode "blend" sem depthWrite continua recebendo o AO de trás; folhagem instanciada segue com
  o cartão inteiro no g-buffer do SSR (só billboards comuns são recortados); objeto novo usa o caminho antigo do SSR por
  até 15 quadros; no D3D11 o estouro satura em 65504 (sem Inf), então a cor "rosa" vem do bloom da cor da superfície;
  bolas por folhagem encostada em luz não apareceram na vila gerada (nenhum pico > 32 à noite) — ficam cobertas pelo
  teto, com um halo pequeno; o vento aleatório não entra em `app.wind.at` (CPU: velas, partículas); o mapa de ambiente
  do céu continua trocando a cada 15 min de jogo.
## E — Ferramentas do mestre/UI (21, 53, 43, 9, 14) — CONCLUÍDO
- 21 (ferramentas do mestre só se liberadas): levantamento mostrou que, com a interface completa, a jogadora entrava
  em qualquer ferramenta por `setTool` (parede, objeto, pincel de terreno, casa, spray, rio…) e o servidor aceitava
  área de efeito, ping, régua e macro de qualquer jogador. Agora: `shared/playerTools.js` (lista + `playerCan`),
  `room.settings.playerTools` (todos) / `playerToolsUser` (por jogador) / `playersFullUI` (libera tudo). Tudo
  bloqueado por padrão, menos o ping. Cliente: `app.playerCan/toolAllowed` (barra, atalhos M/X/P, Alt+clique, menu
  "Ping aqui", cartões com área), ferramentas `gm` nunca abrem para jogador, abas liberáveis (Biblioteca, Combate,
  Áudio, Macros, Jogadores, abas de módulos como Arsenal) aparecem/somem na hora, sem recarregar. Servidor:
  `server/mods/gmtools.js` (messageGuard) recusa template/ping/régua/macro não liberados. Ajustes → "🔐 Ferramentas e
  abas dos jogadores" (só mestre): tabela Todos × cada jogador, Liberar TUDO, Bloquear tudo, Padrão.
- 53 (letreiros editáveis): `mods/signs.js` — "🪧 Editar letreiro…" (menu do mestre), botão no inspetor
  (`app.inspectorActions`) e "🪧 Letreiros da cena (N)…" (menu do chão: lista com o texto de todos, inclusive os das
  fachadas geradas). Texto, cor, fundo, fonte (`engine/signFonts.js`, só fontes do sistema), animação do neon,
  estilo/título/itens do cardápio, "Aplicar aos iguais", "Original". Builders com `params.font`: letreiro de loja,
  neon, neon animado, kanban, chōchin, lousa (várias linhas), escrita de sangue, cardápio; estandarte medieval ganhou
  texto opcional (nome do lugar). Jogador: servidor recusa (`Sem permissão`).
- 43 (HUD de combate): `ui/combatHud.js` — HUD compacta (padrão): retrato com anel da disposição, nome, barras finas
  da HUD do sistema (clique edita, roda ±1), números rápidos (CA/Inic./CD — clique rola), condições, brilho dourado
  no turno do token. ⤢ alterna para a completa (do sistema) com partes escondíveis (títulos, retrato, atributos,
  perícias, habilidades, condições); ⚙ tamanho/opacidade; ✥ arrasta; ✕ esconde (🧾 volta). `app.hudRenderer`.
- 9 (menus móveis e escaláveis): `ui/layout.js` — janelas (fichas, inventário, diário, celular, rádio, inspetor,
  mods) lembram a posição por id/família (`dom.setWindowMemory`); "🧩 Organizar a tela" põe quadros arrastáveis
  sobre as HUDs (HUD de combate, ferramentas, iniciativa, macros, classes, armas, rádio/celular, veículo, pesca…)
  usando a propriedade CSS `translate`; "↺ Lugar padrão" volta tudo; Ajustes → "🖥️ Interface": escala das janelas e
  menus, do texto dos painéis (`zoom` que reflui) e das HUDs. Tudo em `app.settings.ui` (por navegador).
- 14 (início/fim de combate): `mods/combatCine.js` — letreiro "INÍCIO DE COMBATE" estilo Fire Emblem (faixas
  diagonais, letras carimbadas, brilho, faíscas; 5 cores), som do início sintetizado (fanfarra, tambores, gongo,
  lâmina) ou arquivo importado pelo 📁 (pasta "Combate") com corte em N s, música de combate que troca a trilha
  principal e devolve a anterior, "VITÓRIA!" automática quando todos os hostis caem (host do mestre grava
  `combat.victoryAt`), "FIM DO COMBATE" quando o mestre encerra, som do fim (vitória/sino/gongo/arquivo), "sem som",
  faixa "RODADA N" opcional, prévias locais. Config em `combat.settings.cine` (combat.update = só mestre), seção na
  aba ⚔️ (`app.combatPanelSections`).
- Núcleo tocado (pequeno): app.js (permissões, abas/barra, `_updateHud(force)` + `hudRenderer`), engine/interaction.js
  (2 linhas), ui/dom.js (memória de janelas, menu com escala), ui/inspector.js (`app.inspectorActions`), ui/combat.js
  (`app.combatPanelSections`; e o "null" que aparecia no painel ⚔️ do jogador), ui/panels/settingsPanel.js (seções
  `gm`, saiu o checkbox antigo), engine/assetPack.js, engine/assetPack2.js, build/assetsCyber.js, build/assetsAsia.js.
- Testes (porta 3324, todos `pass`, sem erros de página): tests/v5e_perms.mjs (padrão/liberado/por jogador/bloqueado/
  tudo, servidor recusa pelo console da jogadora), v5e_signs.mjs (restaurante gerado, 6 tipos editados com textura
  conferida, jogadora recusada), v5e_ui.mjs (HUD compacta/completa/editar/arrastar, janela lembrada e "lugar
  padrão", escalas, organizar a tela, jogadora), v5e_combat.mjs (início/fim/vitória sincronizados, importação, música
  de combate volta à anterior, sem som, jogadora não configura), smoke.mjs.
- Limitações: escala das janelas usa `scale` (o "resize" pelo canto fica proporcional); HUDs presas ao token
  (fôlego/modo de andar) não entram no "Organizar"; fontes dependem do sistema (no Linux caem para alternativas);
  música de combate só com arquivo (não YouTube) e precisa de mestre online (host); vitória automática conta só
  combatentes com token hostil na cena ativa. Um 404 isolado apareceu numa rodada do v5e_ui e não se repetiu em 3
  execuções seguidas (provável arquivo de outro pacote sendo editado).

## G — Itens, fichas aleatórias e dinheiro (itens 18, 39, 40, 34, 114, 113) — CONCLUÍDO
- 18 (biblioteca de itens): aba **🧺 Itens** (só mestre, `mods/itemlib.js` + `items/library.js`) com ~450 itens em 18
  categorias (comida, bebidas, poções/remédios, armas do arsenal, munição/explosivos, armaduras, luz/eletrônicos,
  chaves, ferramentas, livros, roupas, tesouros/joias, dinheiro, ingredientes, frutas/sementes, pesca, achados dos
  mapas, personalizados): junta os itens prontos do pacote I, tudo o que os móveis gerados guardam (`build/loot.js`
  ganhou `export LOOT_TABLES`), pratos das receitas, peixes, armas do arsenal e itens novos. Busca, quantidade,
  🎒 dar ao token selecionado, ⬇️ pôr no chão, ✏️ editar (salva uma versão do mestre em `library.presets`), ➕ novo.
- 39 (arrastar para o mapa): arrastar um item da aba (ou um cartão do Arsenal) para o chão cria o saquinho com o item
  (`items.spawn`, só mestre); sobre um token/baú vai para o inventário dele (`inv.add`). O jogador pega pelo menu
  "🎒 Guardar na mochila…" (ou o "Pegar" do pacote B, que põe na mão). Servidor: `inv.add` não aceita mais item
  criado por jogador (a exceção comida/fruta não era usada por nenhum fluxo — colheita/pesca põem pelo servidor).
- 40 (ficha aleatória): `server/mods/npcsheets.js` envolve `actor.create`: ficha nova ainda com os valores do modelo
  ganha atributos coerentes (`npc/randomSheet.js`): D&D 4d6 descarta o menor por classe/raça, PV do dado de vida,
  CA, salvaguardas, perícias, ouro inicial, ataque; T20 modificadores + PV/PM da classe; Ordem 4 pontos + NEX +
  classe/origem (PV/PE/SAN pelas fórmulas do sistema); CoC 3d6×5/(2d6+6)×5, sorte, SAN = POD; Genérico; sistemas
  próprios por heurística. Fichas já preenchidas (exemplos, cópias) não mudam.
- 34 (NPCs gerados): `entity.create` envolvido — token novo sem ficha criado pelo mestre (gerador, criador de
  personagem, "Criar token aqui") ganha ficha de NPC própria (inimigo/aliado/figurante/fera pelo nome e disposição;
  D&D `monstro`, T20/Ordem `ameaca`, CoC `npc`), no grupo "🎲 Automáticas" da aba Fichas; montarias `mount:*` também;
  cópia colada ganha a sua; token dado a jogador vira ficha de personagem dele. Ficha automática intocada some com o
  token. Mestre: Ajustes → "🎲 Fichas automáticas" (desligar fichas/tokens, criar para tokens antigos), "🎲 Rolar de
  novo" na ficha e no menu do token (`sheet.randomize`, `sheet.autoToken` — só mestre).
- 114 (valor): `items/values.js` — preço de referência por item (po do Livro do Jogador/Guia do Mestre para medievais,
  R$ reais para modernos; 1 po ≈ R$ 100), raridade pelo valor (sem valor/comum/incomum/raro/muito raro/lendário, cores),
  moeda da mesa (auto pelo sistema: D&D pc·pp·po · T20 T$ · CoC US$ · resto R$; Ajustes → "💰 Economia").
  Inventário: valor na dica, nos detalhes e no editor (mestre muda valor/raridade, `data.price`), borda colorida.
- 113 (dinheiro dos NPCs): item `money` (moedas pc/pp/pe/po/pl, T$, R$, US$) no inventário dos NPCs (vendedor tem
  mais; animais nada), semeado ao criar ou na 1ª negociação. "💰 Vender itens a…" (menu do NPC e botão na loja):
  `npc.sell` paga valor × taxa (padrão 50%), tira do dinheiro do NPC, o item vai para o NPC (loja de balcão: vira
  "Usados" à venda); recusa NPC sem dinheiro, hostil, morto ou longe. O vendedor recebe na ficha (D&D moedas, T20
  tibares) ou em notas no inventário; `shop.buy` aceita esse dinheiro e paga o caixa do vendedor. Mestre: "👛 Carteira…".
- Arquivos novos: public/js/items/{values,library}.js, public/js/npc/randomSheet.js, public/js/mods/{itemlib,npcsheets}.js,
  server/mods/{itemlib,npcsheets}.js. Alterados (pequeno): inventory/{model,ui}.js (tipo `money`, ganchos
  tipExtras/slotDecor/detailExtras/editorExtras), server/mods/inventory.js (inv.add só mestre), server/mods/shops.js
  (carteira por itens, caixa do vendedor, usados), mods/shops.js (botão Vender, carteira), build/loot.js (1 export),
  ui/panels/arsenalPanel.js (cartão arrastável), ui/panels/actorsPanel.js (grupo por pasta).
- Testes (porta 3326, todos `pass`, sem erros de página): tests/v5g_items.mjs (biblioteca, busca, DragEvent real para
  o chão e para o token, arma do arsenal, jogadora pega o saquinho, valores, mestre muda valor, servidor recusa 5
  tentativas da jogadora), v5g_sheets.mjs (Nova ficha D&D, exemplo intacto, 4 NPCs, cópia, montaria, shopping gerado
  com 4 NPCs → fichas + dinheiro, rolar de novo, limpeza, Ordem/T20/CoC/Genérico, desligado, jogadora recusada),
  v5g_sell.mjs (venda D&D 7 po 5 pp na ficha, NPC paga 750 pc, recusas, compra paga o caixa, Ordem em R$ no
  inventário e compra com esse dinheiro), smoke.mjs (2 de 3 rodadas pass; a 1ª estourou o tempo da geração com a
  máquina ocupada — sem erro de página).
- Limitações: preços são aproximações (a referência real é de 2026 no Brasil; US$ = R$/5,4); itens que não estão na
  tabela caem no padrão do tipo; o dinheiro do NPC "troca" para as maiores moedas quando ele paga; a ficha de
  montaria fica no objeto (`actorId` no prop) e só abre pelo menu dele; cópia de cena (`scene.duplicate`) divide a
  ficha automática entre os dois tokens; desfazer a exclusão de um NPC recria a ficha sorteada de novo.

## D — Animação e movimento (itens 27, 15, 32, 50, 51, 24, 17, 28, 3) — CONCLUÍDO
- 27 (sentar): a pose `sit` punha os braços esticados para a frente, no ar. Agora as mãos ficam apoiadas nas coxas;
  assento com braços (poltrona, sofá, trono, cadeira de escritório/de rodas — `sitAnimFor(prop)`) usa `sit_arms`:
  encostado, cotovelos abertos e mãos soltas por cima das coxas. Vale para boneco pintado e personagem de PNG (também
  na animação "de uma vez" ao sentar).
- 15 (escalada estilo Link): as mãos cruzavam porque, com o braço acima de 90° (pitch), o "roll" invertia o lado.
  Nova escalada pelo roll: braços em "Y/W" alternando (a mão que sobe vai aberta, a que puxa segura), pernas de sapo
  com joelhos para fora e pé oposto subindo junto; `climb_idle` e `hang` (sem fôlego) também sem cruzar.
- 32 (armas na mão): `engine/handAnchor.js` acha a mão de cada mídia — boneco pintado e PNG pelo esqueleto do QUADRO
  que está na tela (mesma vista de 8 lados e espelhamento do desenho: `handLocal()` nos controladores), imagem comum
  pela borda da silhueta na altura das mãos (perfil de alfa da imagem, uma vez por textura), modelo 3D pelo osso da mão.
  `weapons.js`: a EMPUNHADURA de cada arma pronta (`GRIPS`) fica na mão; lâmina para o lado do polegar, cano na direção
  da mão (mirando em 3ª pessoa continua para onde mira); no ataque do boneco a arma acompanha a mão da animação. Só
  posição/rotação (nenhum material/shader trocado).
- 50 (travar enquanto o dado rola): ao agarrar com o teste de Escalar ligado e ficha, o token fica preso na parede
  (balão 🎲) até o resultado — não sobe, não anda de lado, não dá impulso, não gasta fôlego nem solta sozinho no
  chão; falhou → escorrega e cai como sem fôlego (e não reagarra por 2,5 s empurrando a parede).
- 51 (queda com dano): queda "de verdade" (sem fôlego ou falhou no teste) acima da altura mínima → servidor
  (`server/mods/falls.js`, `climb.fall`) confere a regra da mesa, rola, tira PV da ficha (recurso de dano do sistema,
  mesmo caminho do actor.applyDelta; sem ficha: `stats.hp`), grava posição + deitado (`pose 'lie'`) numa atualização e
  escreve no chat. Regra em `settings.falls` (`shared/falls.js`): ligado, altura mínima (padrão 10 pés), 1 dado a cada
  N pés, dado, máximo, cai deitado, "qualquer queda alta". Mestre: botão direito no token → "🤕 Dano de queda…"
  (`room.settings`, só mestre).
- 24 (não atravessar paredes/telhados): teto acima da cabeça (piso do andar de cima, beiral/telhado — também pelo
  contorno do telhado quando ele está escondido, laje) limita a subida; de lado não passa parede/objeto encostado;
  parede empilhada (térreo → 1º andar na mesma fachada) continua a escalada; "subir no topo" só com caminho livre (sem
  parede acima/atrás) e espaço para a cabeça. Avisos uma vez por escalada.
- 17 (3ª pessoa): tecla Y (configurável em Ajustes → Atalhos) liga/desliga a "câmera pelo mouse" (Pointer Lock: mover
  o mouse gira a câmera sem segurar botão); Esc solta; desligada, o botão direito arrastando funciona como antes.
  Botão "🖱️" no canto inferior direito na 3ª pessoa/câmera livre (clicar também liga). `cameras.setMouseLook/look`.
- 28 (escada como terreno): sobe/desce andando e arrastando, sem E (saiu o "E — subir a escada"; o menu "Subir/
  Descer" continua). Escadas viraram superfície; gancho de altura (`scenes.heightHooks`, levels.js) usa o degrau
  dentro da escada (raio começando dentro do degrau, escada escondida); colisão da escada só nas laterais e no fundo
  alto (`propView`); arrastar contra a parede de um andar de cima não cai mais pelo piso (a altura é a do ponto onde
  a colisão segura o token); o degrau não vira animação de pulo/queda (boneco, PNG e imagem); quem desceu a escada
  não "volta para cima e cai" quando a posição grava (sceneManager: a queda parte de onde o token está na tela).
- 3 (veículos): assentos com `headY` (forro do teto: carro pelo contorno da estufa, caminhão, avião) e `grip`
  (volante do carro/caminhão, guidão da moto). Boneco/PNG: escala só o necessário para a cabeça caber (sedã ≈ 0,8) e
  o quadril se ajusta para as mãos caírem no volante/guidão (pose `drive` nova com cotovelos dobrados); imagem comum:
  desce até o topo ficar sob o teto. PNG agora é tratado como boneco (antes encolhia para 0,62). Volante do caminhão
  subiu para a altura das mãos.
- Arquivos: characters/anims.js, characters/dollMedia.js, characters/import/puppetMedia.js, actions/climb.js,
  actions/movement.js, actions/poses.js (2 linhas), mods/actions.js (menu), shared/falls.js (novo),
  server/mods/falls.js (novo), engine/handAnchor.js (novo), engine/weapons.js, engine/cameras.js,
  engine/thirdPerson.js, engine/levels.js, engine/entities/propView.js, engine/sceneManager.js (3 trechos pequenos),
  vehicles/manager.js, vehicles/cars.js, vehicles/trucks.js, vehicles/moto.js, vehicles/models.js.
- Testes (porta 3325, todos `pass`, sem erro de página): tests/v5d_frames.mjs (folha de quadros + medidas: mãos nas
  coxas, braços abertos/sem cruzar), v5d_climb.mjs (casa de 2 andares: trava durante o dado, parede de cima, beiral,
  queda com dano e deitado, falha cai, teto por dentro), v5d_hands.mjs (espada/pistola em boneco, imagem e PNG de
  frente/lado/costas/ataque; cadeira e poltrona), v5d_mouselook.mjs, v5d_stairs.mjs (sobe/desce andando ida e volta e
  arrastando devagar/rápido/passando da parede, sem ficar abaixo do degrau), v5d_vehicles.mjs (carro, caminhão,
  moto, avião: cabeça × teto, mãos × volante ≤ 3 cm), v5d_falldialog.mjs, smoke.mjs.
- Limitações: imagem comum não tem mão de verdade — a arma vai na borda da silhueta na altura das mãos (imagem sem
  transparência mantém o lugar antigo); a arma do boneco segue o quadro pintado (8 direções), não a câmera contínua;
  o quadril do motorista pode encostar no encosto do banco; no avião o piloto usa `sit` (não há manche no modelo);
  queda que não vem da escalada (pular de um telhado) só dá dano com "qualquer queda alta" ligado; ao soltar o
  arrasto o token encaixa na grade e pode parar um ou dois degraus antes; a câmera de 3ª pessoa não tem colisão (a
  bolha de raio-X mostra o token quando ela passa do teto).

## H — Sons editáveis pelo mestre (itens 2, 42) — CONCLUÍDO
- Registro central (`public/js/sounds/catalog.js`): 392 sons com id estável, rótulo e categoria (17 categorias):
  sintetizados do motor (portas genéricas, trancar, golpe, vidro, explosão, dados, ping, sino…), portas por tipo
  (11 timbres × abrir/fechar), janelas, 11 móveis que abrem, gerador (ligar/desligar/falha/motor em loop), disjuntor e
  cilindros, clima (chuva, vento, chuva no telhado, trovão perto/longe, raio), fogo (crepitar em loop, ignição,
  chiado), estrondo, sangue, armas (14 disparos, 6 golpes, 9 recargas), passos (12 pisos + 9 detalhes), 11 ações,
  água/pesca, itens, rádio/celular, veículos (11 motores, 14 buzinas, 12 sons pontuais), 33 sons base das classes e
  as 143 habilidades das 32 classes (`classe.<classe>.<habilidade>`).
- Motor (`engine/audio.js`): `sfxDefine/sfxSet/sfxOf/sfxAt(ns, chave)/sfxRoute/sfxHook/sfxBuffer/onSfxChange/
  sfxOriginal/playRendered`. Consulta = 2 `Map.get` sem alocar (≈25 ns; sem sobreposições sai na 1ª linha);
  arquivos decodificados 1× e em cache (os > 1,5 MB só no 1º uso; chuva/vento só quando a camada vai tocar).
  `playOneShot` aplica sozinho (pelo nome sintetizado ou `opts.sid`), spots com `sid` (motor do gerador) trocam o loop,
  chuva/vento/telhado trocam a síntese por arquivo em loop (com o mesmo abafamento dentro de casa), trovão de arquivo
  também abafa. Tom/velocidade vale para arquivos, buffers e sínteses renderizadas offline (3 variações em cache);
  `opts.rate` em som sintetizado agora funciona (ex.: vidro do carro com rate 1,4).
- Ganchos de 1–4 linhas: `build/sounds.js` (portas/móveis/gerador), `destruction/{sounds,gunsounds}.js` (sangue,
  fogo em loop, tiros, recargas), `engine/weapons.js` (golpes), `classes/{sound,fxcore,recipes}.js` (sons base +
  proxy por habilidade: mudo, arquivo "uma vez por uso"/"em cada som", volume/tom dos originais),
  `water/sounds.js`, `items/sounds.js`, `comms/sounds.js` (gancho mínimo no `ctxOf`), `actions/{util,footsteps}.js`,
  `vehicles/audio.js` (motor por arquivo — voz própria com tom pela rotação —, buzina, sons pontuais; a buzina
  importada no veículo (V4) continua valendo), `engine/entities/windowView.js` (`sid` da janela), `mods/power.js`
  (`sid` do motor). Corrigido de passagem: 1ª partida de um gerador criado depois do carregamento saía muda.
- Servidor `server/mods/sounds.js`: `room.state.sounds` (só o que difere), `sounds.set` / `sounds.reset` só do
  mestre, URL só `/assets/…` da mesa, limites de volume/tom; vai no `welcome` (`filteredState`, 1 linha em
  handlers.js) e no `importRoom` (rooms.js).
- Interface (`mods/sounds.js`): aba **🔊 Sons** (mestre: categorias, busca, "só alterados", ▶ prévia, editor com
  📁 importar/arrastar, 🗂️ Biblioteca, 🎲 outro som do jogo, volume, tom, silenciar, ▶ original, ↺ voltar ao
  original, ↺ restaurar todos); **🔊 Sons deste objeto…** no menu do botão direito (porta, janela, quadro/gerador,
  móvel, baú, alavanca, veículo, fogo; chão → clima); aba **🎭 Classes**: "🔊 Editar" sons das habilidades da
  classe, 🔊 por habilidade (árvore do mestre e janela da classe) e seção "Som desta habilidade" no 🎚️.
  `app.sfx` (get/set/patch/reset/preview/editor/openSounds/openClass/openAbility). `docs/ARCHITECTURE.md`: linha V5.
- Testes (porta 3327, todos `pass`, sem erros de página): `tests/v5h_sounds.mjs` (mestre + jogadora; WAVs de tom
  puro: porta 1000 Hz, gerador ligar 1200 Hz e motor 300 Hz, chuva 2000 Hz no barramento de ambiência, trovão
  1500 Hz + raio 2500 Hz, Fúria 3600 Hz; antes = original, depois ≥ 75–99% da energia no tom do arquivo, tom 2× →
  2004 Hz, mudo, "voltar ao original" restaura; importação pelo botão real com seletor de arquivo; jogadora recusada
  em `sounds.set`/`sounds.reset`; URL externa recusada; menu do objeto; aba de classes), `tests/v5h_extra.mjs`
  (passos, pistola, espada, motor 500→870 Hz com a rotação, buzina, porta do carro, celular, água, item, ação,
  sangue, fogo em loop no barramento "fire", outro som do jogo — porta → notificação, Fúria → sininhos —, tom de
  síntese sem arquivo, mudo, prévia do original), `smoke.mjs` (pass). Prints: `out/v5h/h_panel.png`,
  `h_door.png`, `h_classes.png`.
- Limitações: sirene, skate/pneu cantando, bip de ré e zumbido psíquico (vozes contínuas de `vehicles/sound.js`) e os
  sons do início/fim de combate (já importáveis no pacote E) não entraram no registro; tom de sons sintetizados na
  hora (sangue, rádio/celular, ações, golpes, buzinas e sons pontuais de veículo, fogo pegando) só muda com arquivo;
  um arquivo longo trocado num one-shot toca inteiro (sem corte); a troca do motor do veículo reinicia a voz dos
  veículos que já estão ligados; o som novo das árvores (`mods/nature.js`, pacote J) herda as trocas genéricas
  ("Baú abrindo", "Golpe") em vez de ter id próprio.

## J — Portas trancadas, mamute, árvores e montarias mortas (itens 116, 16, 29, 55, 35) — CONCLUÍDO
- **116 portas trancadas e chaves — feito.** `server/mods/trancas.js` (novo; carrega depois de destruction/shops e
  encadeia os ganchos `kind:door`/`door`): chave = item `kind:'key'` com `data.doorIds` (uma ou várias portas); token
  SEU vivo a ≤ 3 m com a chave abre a porta trancada direto (`toggle` → `key-open`), `key.lock`/`key.unlock`;
  "porta do mestre" (`gmOnly` / `interact.gmOnly`): jogador não abre/fecha/tranca/usa chave/força fechadura (vínculos
  de botão/alavanca e o mestre continuam), também barrada no `entity.update`, no sensor automático e no
  `rules.unlock`; `noPick` (fechadura sem gazua); arrombar = ação `force` (o SERVIDOR rola 1d6+2 contra os PV, recarga
  1,1 s por token, conta no chat; `indestructible` → "não cede"); porta-objeto também tem PV/arrombamento (quebrada:
  sobra o batente); dano de arma de jogador em porta limitado a 40 por golpe. Handlers do mestre `door.key.create`
  (no chão ao lado da porta — prop `key:drop`, pode nascer oculta — ou no inventário de um token) e `door.keys`
  (onde estão as chaves). Cliente `public/js/mods/doorlocks.js` (novo): menus (mestre: criar chave p/ porta ou
  portas selecionadas, onde estão as chaves, porta do mestre, destrutível, PV; jogador: destrancar/trancar com a
  chave, "trancada — sem a chave", arrombar porta-objeto), rótulo do E, pegar a chave do chão com E, sons de tranca da
  porta-objeto, `app.doorLocks`. Seção "🔑 Tranca, chave e arrombamento" na janela ⚙️ Configurar porta
  (`build/doorsClient.js`, que também esconde as folhas da porta-objeto quebrada); campos no inspetor da porta
  (`ui/inspector.js`); "Arrombar (chute)" do pacote E agora usa a ação `force` (`destruction/ui.js`).
- **16 laser do mamute no cursor — feito.** `vehicles/psychic.js`: R mira no que está sob o CURSOR de quem monta
  (objeto/token pelo `scenes.pick`, senão o chão; com a câmera presa ao mouse, o centro da tela); raio dos olhos até o
  ponto, o que estiver no caminho leva o tiro; objeto com colisor leva dano cheio; a cabeça vira para o alvo (vai no fx,
  todos veem). `app.vehicles.laser = { fire, aimPoint(), lastShot() }` (`mods/vehicles.js`).
- **29 desempenho do mamute — feito (ganho medido em geometria; no FPS desta GPU ficou dentro do ruído).**
  `vehicles/mounts.js`: mamute com menos segmentos onde não aparece (tufos de pelo de 3 lados sem base, rugas da
  tromba, elipsoides, pernas, placa), malha de LONGE (> 34 m, mesma ossada), esfera de recorte fixa em TODAS as
  montarias (antes `frustumCulled = false`: o animal entrava em todo passe de sombra mesmo fora de vista), sem objeto
  novo por quadro na animação; `psychic.js`: olhos numa malha só, faíscas em quadros alternados. Medido (RTX 4060,
  ultra, 2 tochas com sombra, `v5j_mammoth_perf.mjs`, antes = arquivos originais em `tools/qa/v5/j_orig`):
  mamute 11.738 vértices / 10.044 triângulos / 9 malhas → 6.771 / 5.359 / 8 (longe: 3.004 / 2.244); 1 mamute:
  38,0 mil → 21,3 mil triângulos por quadro; 5 mamutes: 161,9 mil → 77,6 mil triângulos/quadro (−52%), 119 → 106
  desenhos, CPU de desenho 2,0 → 1,4 ms, atualização 0,6 → 0,4 ms; GPU 6,25 × 6,42 ms (ruído entre execuções ±1,7 ms;
  quadro p50 = 7 ms, vsync). Aparência igual (prints `v5j-mammoth-antes.png` × `-agora.png`).
- **55 frutas e flores ao sacudir — feito.** Servidor `server/mods/nature.js`: `nature.shake` (jogador: token seu a
  ≤ 3,5 m; mestre livre; recarga 1,5 s por árvore) derruba 1–3 frutas MADURAS (contam como colhidas e voltam com o
  tempo), cada uma vira prop `fruit:drop` no chão com a fruta no inventário largado (máx. 8 por árvore no chão); verde
  não cai. Cliente `mods/nature.js`: `shakeTree` chama o servidor; fruta cai da copa, quica e assenta no chão;
  E/duplo clique "Pegar maçã" guarda na mochila; pétalas caem conforme a florada (agora também na árvore marcada
  "Florada" pelo mestre fora da primavera). `server/mods/actions.js`: morto não sacode (guarda do pacote B).
- **35 montaria morta — feito.** `vehicles/manager.js`: `mountDead` (mesma regra do B: destruída, PV 0,
  `vehicle.dead`/`dead`); montaria não explode mais; ao morrer tomba de lado em ~1 s e fica deitada (`deadRig` em
  `mounts.js`; o mamute desce da levitação, aura/zumbido/brilho apagam), cena carregada depois já mostra deitada;
  reparada, levanta; o anfitrião pede 3 poças (`gore.add`, decalque POOL) do lado da barriga, proporcionais ao tamanho
  (cavalo ≈ 2,2 m, mamute ≈ 3,5 m). Corrigido: o pacote E transformava a montaria morta em entulho branco
  (`server/mods/destruction.js` não "quebra" montarias; `destruction/fire.js` mostra as que quebraram antes).
- Testes (porta 3329, todos `pass`, sem erros de página): `tests/v5j_doors.mjs` (mestre + jogadora: trancada não
  abre; console — unlock, entity.update, key.unlock sem chave, inv.add de chave falsa, door.key.create, gmOnly —
  tudo recusado; pega a chave do chão com E; abre/tranca/destranca com a chave; porta do mestre nem com chave nem
  gazua; mestre livre; porta de 10 PV arromba em 2–3 chutes; indestrutível não quebra nem com dano 99999; teto 40;
  porta-objeto), `tests/v5j_mammoth.mjs` (montado, mouse real + tecla R: chão erro 0,01 m, token 0,28 m, barril
  0,46 m; cavalo e mamute mortos deitados, sem explosão, aura apagada, poças 3,46 m × 2,24 m, cornaca desceu, morta
  não monta, reparada levanta), `tests/v5j_trees.mjs` (2 maçãs caíram, árvore 16 → 14, 70 pétalas, recarga, pegou
  do chão, longe recusado), `tests/v5j_mammoth_perf.mjs` (A/B acima), `smoke.mjs` (pass). Prints em `out/v5j/`:
  `v5j-doors-gm.png`, `v5j-doors-player-menu.png`, `v5j-doors-broken.png`, `v5j-laser.png`, `v5j-dead-mounts.png`,
  `v5j-dead-close.png`, `v5j-trees-fall.png`, `v5j-trees-ground.png`, `v5j-mammoth-antes/agora.png`.
- README: rascunho em `tools/qa/v5/readme_doors.md`.
- Limitações: o chute não usa a Força da ficha (1d6+2 fixo; o teste de Força do pacote de regras continua antes, no
  cliente); armas do cliente ainda decidem o dano (só limitado a 40 por golpe em portas); sem animação de chave
  girando; a chave-mestra da biblioteca não abre portas (de propósito: só chaves ligadas à porta); nesta GPU o mamute
  já não derrubava o FPS — o ganho é em triângulos/desenhos (vale para placas mais fracas); a poça da montaria é pedida
  pelo anfitrião (mestre online) — sem mestre, montaria morta tomba mas não sangra; frutas no chão não apodrecem
  (o mestre apaga).

## K — Animações sociais e de postura (itens 101, 98, 97, 99, 59) — CONCLUÍDO
- **101 danças — feito.** 8 danças em loop (Gingado, Disco, Samba, Robô, Balada pulando, Balé, Coreografia, Dança
  lenta): boneco pintado e PNG com quadros próprios (relógio do servidor → todos no mesmo ritmo); token comum
  (imagem/spritesheet/modelo) pula/balança/achata por transformação (spritesheet/modelo com `dance_<estilo>`/`dance`
  usa a própria). Andar (arrastar, setas, 3ª pessoa), pular, sentar, deitar, agachar, veículo, escalar, morrer
  encerram: o cliente para na hora (saiu > 0,45 m de onde começou) e o servidor limpa ao gravar a posição.
- **98 encostar / árvore / assentos — feito.** "Encostar na parede…" (só aparece com parede ou objeto alto de lado
  reto perto; também no botão direito da parede): o token vai até a parede, de costas, alinhado à face (braços e pernas
  cruzados, ou pé na parede). Árvore (menu do token perto dela ou botão direito na árvore): encostado em pé, sentado
  descansando com o braço no joelho, ou mãos atrás da cabeça com as pernas esticadas — tronco medido pela espécie/altura.
  Posturas nos assentos (`token.seatStyle`): automático (pacote D preservado: poltrona/sofá → braços abertos), reto,
  pernas cruzadas, esparramado, inclinado (cotovelos nos joelhos), braço no encosto — em qualquer cadeira/sofá/banco.
- **97 sentar no chão por classe — feito.** 9 jeitos novos + o padrão: pernas cruzadas, lótus (olhos fechados), seiza,
  joelho erguido, abraçando os joelhos, de lado, esparramado, de cócoras, ajoelhado num joelho; cada uma das 32 classes
  tem o seu (monge/sohei/ocultista lótus, samurai/clérigo/onmyoji seiza, ladino/ninja/nômade/infiltrador cócoras,
  paladino/atirador/agente ajoelhado, bárbaro/techie/explosivos esparramado…); sem classe = padrão. O jogador escolhe o
  do próprio token ("Jeito de sentar no chão…", `token.sitStyle`, sincronizado). Altura do quadril por pose (`seatH`).
- **99 estilos de andar — feito.** Normal, Delicado, Feminino (passarela), Rebolando, Bruto, Desengonçado, Elegante,
  Com postura (militar), Cansado, Gingado (malandro) — `walk_<id>`/`run_<id>` (andar E correr), `token.walkStyle`
  (menu "Estilo de andar…"); o token comum balança/pula diferente por estilo. A velocidade de jogo não muda.
- **59 conversa — feito.** "Conversar com Fulano…", "Conversar com quem está perto…" ou "(N selecionados)" →
  Agradável / Tensa / Desagradável. O servidor (`social.talk`) vira todos para o centro (quem está sentado continua
  sentado) e grava o grupo no token; a cada 3,6 s (relógio do servidor, sem mensagens) um fala e os outros reagem com
  gestos DIFERENTES entre si conforme o tipo: agradável (falar alegre, acenar com a cabeça, rir, ouvir sorrindo,
  pensar), tensa (falar nervoso, braços cruzados, pensar, dar de ombros, coçar a cabeça, mãos na cintura),
  desagradável (falar bravo apontando, balançar a cabeça, braços cruzados batendo o pé, apontar, mão na testa, mãos na
  cintura bravo) — 17 animações novas com rosto próprio; balões de emoji (quem fala; no token comum todas as
  reações). Quem sai andando deixa o grupo (índices refeitos); com 1, acaba. O jogador puxa conversa com os próprios
  tokens e com NPCs sem dono jogador (≤ 6 m); token de outro jogador recebe convite ("Entrar na conversa / Agora não",
  `social.join`).
- Regras/servidor (`server/mods/social.js`): chaves `social`, `walkStyle`, `sitStyle`, `seatStyle` do dono (o núcleo
  confere o dono); valores fora das listas recusados; `social` só inteiro e só dança/encosto por `entity.update`
  (conversa só pelos handlers; `t`/`p` reescritos no servidor; encosto ≤ 4 m e alvo existente); morto e caído de
  bêbado não dançam/encostam/conversam (regras do pacote B respeitadas; `social.talk` com morto → "☠️ …"); envolve
  `entity.update`/`token.move` para encerrar ao andar/sentar/veículo/escalar/morrer (vale para o mestre também);
  `refKeys` `social.id` (parede/árvore apagada desencosta). Saída: U / "Sair da ação" e "Destravar" (exits.js, 2 linhas).
- Arquivos: novos `public/js/characters/socialAnims.js` (poses + tabelas), `public/js/actions/social.js` (estado →
  animação, achar parede/árvore, comandos, camada procedural do token comum), `public/js/mods/social.js` (menus,
  convite, `app.social`), `server/mods/social.js`. Alterados (pequeno): `characters/anims.js` (chama socialAnims,
  `sitAnimFor(prop, tok)`, reexporta), `characters/dollMedia.js` e `characters/import/puppetMedia.js` (sentar no chão
  pela classe, estilo de andar, animação social parado, `seatH`, `chair`, `phase`), `actions/exits.js` (saída +
  destravar). Nada em arquivos de F/J/coordenador nem nos compartilhados (app.js, handlers.js, sceneManager.js, css,
  inspector).
- Desempenho: tudo por transformação ou quadro pintado no worker (nenhum material/shader trocado). Medido com 48 tokens
  (24 bonecos + 24 imagens dançando/conversando/andando com estilo): `animFor` 0,15–0,3 µs e camada procedural
  0,3–0,8 µs por token por quadro, sem alocação no laço; programas de shader 128 → 128; FPS 144 → 141 (ruído).
- Testes (porta 3330, todos `pass`, sem erro de página): `v5k_frames.mjs` (folhas de quadros de frente/3/4/lado de
  todas as ~60 animações + medidas de chão/costas), `v5k_dance.mjs` (boneco/PNG/imagem dançando, jogadora vê a mesma
  dança, imagem balança 0,19 rad/0,04 m, andar → walk → idle e `social` limpo no servidor), `v5k_lean.mjs` (parede:
  costas a 0,24–0,30 m da face, direção exata; árvore: 0,24–0,37 m do tronco; boneco, PNG e imagem; menu da parede;
  andar desencosta), `v5k_talk.mjs` (3 tipos × 3 bonecos: quadro pintado = reação calculada, 1 falante por rodada,
  ouvintes sempre diferentes, 3 falantes se revezam, conjuntos por tipo distintos, virados ao centro; misto
  boneco+PNG+imagem com balões; 3 → 2 → fim; jogadora com NPC entra direto e com outra jogadora por convite aceito na
  janela; servidor recusa conversa por token alheio, `social` em NPC/token de outra jogadora, conversa falsa e sair
  por token alheio), `v5k_sit.mjs` (monge lótus, samurai seiza, sem classe padrão, bárbaro PNG esparramado, guerreira
  joelho erguido; jogadora escolhe "abraçando os joelhos" e o mestre vê; servidor recusa sitStyle/walkStyle/seatStyle
  em NPC e valores inválidos; cadeira pernas cruzadas, sofá automático = sit_arms, sofá esparramado), `v5k_gait.mjs`
  (métricas do esqueleto: rebolando quadril 4× o normal, feminino passos em linha 0,3×, bruto largo e braços abertos,
  elegante sem sobe-e-desce, cansado inclinado, desengonçado braços 1,3×, delicado passada curta, militar braços
  maiores e reto, malandro quica; os 9 diferem do normal no andar e no correr; no app walk_/run_<estilo> no boneco e no
  PNG; imagem rebolando 0,2 rad × normal 0), `v5k_ui.mjs` (itens no menu, clique real em "Dançar… → Samba", U para,
  Destravar, menu da árvore e de outro token, morto/bêbado recusados no cliente e no servidor), `v5k_perf.mjs`;
  regressão `v5d_frames.mjs` e `v5d_hands.mjs` (pacote D) e `smoke.mjs` — pass. Prints em `out/v5k/`
  (dance-front/side, lean-front/side, tree-front/side, talk-*.png, sit-floor-front/side, seats-front/side,
  gait-front/side, folhas k_*.png).
- README: rascunho em `tools/qa/v5/readme_social.md`.
- Limitações: animações procedurais (sem captura de movimento) — algumas poses de chão vistas de frente ficam
  "amontoadas" (desenho 2,5D de 8 lados); o token comum só balança/pula (não tem braços para cruzar ou apontar — usa
  balões); modelo 3D só dança/conversa com animação própria se o arquivo tiver clipe com "dance"/"talk" no nome (senão
  balança como imagem); na conversa, quem está sentado continua com a pose de sentado (só balões); na dança lenta cada
  um dança no lugar (não "segue o par"); encostar em objetos usa a caixa do objeto (formas arredondadas podem ficar a
  alguns cm); a placa de nome de quem está sentado em cadeira segue a regra antiga do pacote D.

## F — Geradores e terreno (itens 31, 6, 46, 45, 56, 60, 93) — CONCLUÍDO
- 31 (lousa atrás dos alunos): a carteira escolar tem o assento em +Z e a mesa em −Z (o aluno olha para −Z), mas o gerador
  girava as carteiras em π → todos de costas para a lousa. Agora a sala é montada no referencial da lousa (parede de
  preferência a menor; outra se a do fundo não couber), carteiras com o mesmo giro da lousa, professor na frente dela; sem
  parede livre, a sala fica sem carteiras. Conferido em 9.767 carteiras (2 estilos × 3 tamanhos × 40 sementes): 0 de costas.
- 56 (veículos utilizáveis): `VEHICLE_KINDS`/`vehicleEntity`/`pickCar`/`Builder.vehicle` (generators.js) criam veículos
  'veh:*' de verdade (interact vehicle, PV, sem groupId) — cidade, Tóquio (carros e bicicletas), estabelecimentos modernos
  (carro estacionado), taverna/vila/acampamento (carroça e carruagem), terror (carro sem gasolina e vidro trincado / carroça).
  Os 8 "de enfeite" do pacote 1 (modern-car, police-car, car-wreck, van, pickup, motorcycle, bicycle, cart) ficaram
  `hidden` no catálogo (cenas velhas ainda abrem) e `mods/vehicleFix.js` (anfitrião do mestre, 1×/cena) troca os de cenas
  antigas por veículos de verdade (mesma posição, giro e cor). Testado: token entra no sedã gerado, motor liga, tanque 55 L.
- 60 (igreja): `build/church.js` — 10 objetos (banco, altar, púlpito, confessionário, vitral, rosácea, crucifixo, pia
  batismal, velas votivas, torre do sino com sino que balança), cômodos nave/sacristia/capela, `buildChurch()` (medieval ou
  moderna, 3 tamanhos, vitrais nas janelas da nave, rosácea no frontão, torre, padre NPC), tipo de mapa "⛪ Igreja"
  (Estabelecimentos) e `EXTRA_BUILDINGS.church` usado pela vila (médias/grandes; pequenas 50%) e pela cidade (1 quadra).
  Sino: interact 'bell' (`server/mods/church.js`: rungAt, 1×/6 s, qualquer um) + `mods/church.js` (badaladas sintetizadas em 3D).
- 93 (fogueiras e lareiras): `build/assetsFire.js` — lareira de pedra, lareira moderna, fogueira grande, fogueira de
  quintal (categoria Fogo); fogueira e braseiro antigos também. interact 'fire' → `server/mods/fires.js` liga/desliga a luz
  e as chamas companheiras (companionOf); o modelo troca brasas ↔ carvão só por visibilidade; crepitar 3D com o
  FireSounds do pacote A (`mods/fires.js`, ≤3 mais perto, 4×/s); mestre acende/apaga todos; cenas antigas ganham o
  interact e a luz/chama vizinha vira companheira. Geradores: salão/taverna medieval com lareira de pedra (braseiro se não
  couber), sala moderna 30% com lareira moderna, acampamento e braseiros da masmorra ligados (`linkFire`).
- 45 (chuva/neve dentro de casa): as camadas globais de chuva, respingos, gotas, neve, folhas, pétalas e cinzas leem a
  máscara de cobertura vista de cima (a mesma das superfícies molhadas) e somem abaixo de telhados/lajes (`uCovOn` só no
  clima global; emissores do mestre livres). A máscara agora inclui o telhado "só sombra" (oculto pelo mestre) — antes ele
  saía da máscara e chovia/nevava/molhava dentro —, é uma só por cena (natureza e clima) e também é atualizada quando cai
  algo sem chão molhado. Neve acumulada e poças só ao ar livre. Grama: nenhuma lâmina sob pisos térreos (casas, ruas,
  calçadas) nem no contorno dos telhados — inclusive mapas antigos (calculado ao carregar e refeito quando pisos mudam).
  Medido (pixels da região que mudam com a chuva, câmera dentro da casa): 0,57–1,36% → 0; com o telhado oculto
  1,02–1,40% → 0; sem chão molhado 0; idem em ultra (SSR).
- 46 (grama controlável e editável): aba 🏗️ → "🌾 Grama" (Nenhuma/Pouca/Normal/Muita/Densa + Altura) no gerador e seção
  "🌾 Grama desta cena" (liga, quantidade, altura, atalhos do pincel). Pincel 🖌️: ✂️ cortar/🌱 repor grama e 📏 grama
  alta/baixa por amostra (máscara e altura sincronizadas no campo 'g' dos blocos), sem mexer no chão.
- 6 (terreno sem limite): `engine/terrain.js` refeito por dentro (mesma entidade e API): malha em blocos 64×64 (128×128
  acima de 1100 amostras) com LOD 1/2/4/8/16 pela distância e saia contra frestas; texturas sobem só as linhas pintadas
  (updateRanges); grama só em blocos perto da câmera (estoque reaproveitado); até 2049 amostras por lado (~1 km com
  0,5 m) ou 4096 m com amostras maiores. Pincel amplia o terreno ao pintar fora (mesmo passo e grade alinhada: pintura
  idêntica), "📐 Área" mantém a pintura (`resampleTerrain`/`commitResample`, envio em partes ≤3 MB), gerar mapa na cena
  atual amplia o terreno existente e pinta as estradas do mapa novo (`app.terrain.mergeGenerated`).
  Desempenho (esta máquina, qualidade alta, cidade grande, mediana de 200 quadros, ±1 ms de ruído): terreno 240 m antigo
  × novo — quadro 28,0 × 27,8 ms, GPU 22,1 × 22,1 (vista geral); 18,4 × 19,6 / 13,7 × 14,2 (rua); com 1 km — 29–31 ms,
  GPU 23–24 (geral), 20–21 / 15–16 (rua): +0–1,5 ms. Construção: 240 m + grama 2,9 s → 2,2 s; 1 km 0,22 s (256 blocos,
  ~390 mil triângulos).
- Arquivos: engine/terrain.js (reescrito), engine/particles.js, engine/groundCover.js, engine/generators.js,
  engine/assetPack.js, build/establishments.js, build/themes.js, build/horror.js, build/validate.js, ui/generatorDialog.js;
  novos: build/church.js, build/assetsFire.js, mods/{vehicleFix,fires,church}.js, server/mods/{fires,church}.js.
- Testes (porta 3328, todos `pass`, sem erro de página): tests/v5f_gen.mjs (escola, cidade + conversão + dirigir,
  igrejas, sino, fogueira acende/apaga com luz/chama/crepitar, lareira da taverna, catálogo), v5f_terrain.mjs (vila sem
  grama nos pisos, cortar/alta, ampliar pintando, 800 m), v5f_weather.mjs (Q=ultra também), v5f_dialog.mjs (interface do
  gerador + ampliar terreno com outro mapa), smoke.mjs e MAP=city. v5f_perf.mjs (ORIG=1 = terreno antigo de
  tests/v5f_orig/terrain.js) é informativo; v5f_pjoin.mjs é diagnóstico de entrada da jogadora.
- Limitações: a máscara de cobertura cobre 96 m em volta do foco (neve acumulada dentro de casas mais longe que ~48 m pode
  aparecer) e copas de árvore também protegem da chuva; gotas acima de um telhado oculto continuam caindo (vistas de cima
  parecem sobre a casa); terreno sempre quadrado, ampliação re-envia os blocos pintados; acima de ~1 km a precisão cai
  (reamostra com leve borrão); veículos gerados ficam destrancados com a chave na ignição e o tanque é definido na 1ª
  entrada (70%); a cidade com veículos de verdade tem ~27 programas de shader a mais — nesta máquina carregada a 1ª
  entrada da jogadora levou +3–4 s e o smoke da cidade estourou o limite de 60 s em 2 de 4 rodadas (passou nas outras);
  o sino ('igreja.sino') não está no catálogo de sons editáveis do pacote H (o crepitar usa 'fogo.crepitar'); tochas e irori não
  acendem/apagam; pé-direito da igreja = 3 m (telhado de duas águas visto por dentro).

## I — Livros, notas, calendário e examinar objetos (itens 89, 90, 68, 69) — CONCLUÍDO
- **89 examinar — feito.** Menu do botão direito em qualquer objeto do mapa → "🔍 Examinar (ver em 3D)"; nos itens
  da mochila com forma 3D (objeto pego do chão = `data.prop`, arma do Arsenal, modelo, ou objeto do catálogo com o
  mesmo nome) aparece "🔍 Examinar". Palco local (`books/stage.js`): o objeto flutua no centro da tela de quem
  abriu; arrastar gira em qualquer direção (trackball, com inércia), roda aproxima, botão direito/Shift desloca,
  duplo clique reenquadra, setas/R/+/-, Esc ou ✕ fecha. Desenha no MESMO canvas depois do pós-processamento
  (evento `rendered` do Engine: fundo escurecido + cena do palco com luz de estúdio/RoomEnvironment) — o pipeline
  (PostFX/SSR/GTAO) não foi tocado e não há 2º contexto WebGL. Os materiais são CÓPIAS (o objeto do mapa nunca
  troca de variante); compila com `compileAsync` antes de aparecer. Teclas e mouse não vazam para o jogo; janelas e
  HUDs somem enquanto o palco está aberto e voltam ao fechar. Medido: programas 131 → 132 depois de examinar.
- **90 notas e livros — feito.** Aba **📚 Livros** (mestre): "➕ Livro" / "➕ Nova nota…" (papel amassado com vincos
  de verdade, pergaminho que desenrola, carta moderna dobrada, carta medieval com lacre em relevo, bilhete, folha de
  caderno). Editor (`books/editor.js`): título, autor, nome no inventário (o que o jogador vê), papel, letra (fontes
  do sistema), tinta, tamanho, cor da capa, capa e contracapa PNG (importar ou Biblioteca), nº de páginas, texto por
  página (`#`, `##`, `---`), imagem por página, "📷 Importar páginas (PNG)" em lote, prévia 2D com aviso de texto
  que não cabe, "👁 Prévia 3D", "🎒 Entregar…", "⬇️ Pôr no mapa", catálogo/qualquer um lê. Livro 3D
  (`books/book3d.js`): capa → guardas → páginas → contracapa; a folha vira curvando (puxada pelo canto), clique na
  página direita/esquerda ou ← →; "📄 Texto" abre o texto ao lado (o livro se desloca). Item `kind: 'book'|'note'`
  com `data.bookId` (KINDS em `inventory/model.js`); conteúdo em `room.state.books` (servidor `books.*`, só o
  mestre cria/edita/apaga/entrega/põe no mapa); quem tem o item (mochila, ficha, contêiner que alcança, papel no
  chão perto) lê; texto puro desenhado em canvas e mostrado com textContent (sem XSS). Largado no chão vira livro
  fechado/rolo/carta lacrada/papel dobrado (`vtt:book`, não saquinho). Itens "Livro/Carta/Diário" genéricos abrem
  em branco e o mestre usa "📝 Escrever este livro".
- **68 estantes — feito.** Estantes dos geradores (`pack:bookshelf-old`, `pack:bookshelf-modern`,
  `pack:library-shelf`) reconhecidas pelo tipo no cliente e no servidor; qualquer objeto vira estante (mestre). E /
  duplo clique abre a janela com lombadas (inventário do móvel, `inventory.shelf`): pegar (livre), folhear,
  comprar, alugar, devolver, guardar. Mestre: "➕ Pôr livro" (livre/venda/aluguel), "📷 Novo livro com páginas PNG",
  "💲 Preço / aluguel" (venda, aluguel por N dias, multa/dia, folhear antes), nome. Cobrança pela carteira do pacote G
  (`api.shops.walletOf` — moedas da ficha — ou `api.economy.tokenWallet` — dinheiro do inventário); aluguel grava a
  devolução no calendário (evento privado de quem alugou) e a multa por atraso é cobrada na devolução; mestre recebe
  aviso quando um aluguel atrasa. Livro à venda/aluguel não sai por `inv.move`/`inv.drop` (messageGuard); alugado
  não volta pela mochila nem é vendido a NPC. A aba 📚 do jogador lista o que ele tem (nomes dados pelo mestre),
  aluguéis e o catálogo; a janela do inventário ganhou a seção "📚 Livros e notas".
- **69 calendário — feito.** `room.state.calendar` (servidor `cal.*`): data da campanha (gregoriano, fantasia 12×30
  ou personalizado; era/sufixo), o dia vira quando a hora da cena ativa passa da meia-noite (envolve `scene.update`)
  ou pelo mestre (◀ dia / dia ▶ / semana / definir data). Eventos públicos (só o mestre), do grupo (todos os jogadores
  ou escolhidos) e privados (dono + mestre), com hora, tipo (missão, lembrete, devolução), cor, feito. Aba
  **📅 Calendário** (mês, dia selecionado, atrasados, próximos; duplo clique cria) e app **📅 Calendário** no
  celular (`app.phoneApps`, gancho mínimo em `comms/phone.js`).
- Arquivos novos: public/js/books/{model,paper,stage,book3d,reader,examine,client,editor,shelf,panel,style}.js,
  public/js/calendar/{model,client,ui}.js, public/js/mods/{books,calendar}.js, server/mods/{books,calendar}.js,
  tools/qa/v5/readme_books.md. Alterados (pequeno): inventory/model.js (2 tipos em KINDS), comms/phone.js
  (`app.phoneApps`: botões na tela inicial + `_extraApp/_renderExtra`), server/mods/shops.js (1 linha:
  `api.shops = { walletOf, itemWallet }`), server/rooms.js (`books`, `calendar` no importRoom).
- Testes (porta 3331, todos `pass`, sem erros de página): `tests/v5i_examine.mjs` (estante pelo menu, arrastar/roda
  reais, I bloqueado, Esc, janelas voltam, materiais do objeto real iguais, barril pego e espada da mochila, mestre
  examina bigorna), `v5i_books.mjs` (carta, pergaminho desenrolando, livro de 6 páginas com capa PNG folheado por
  cliques reais — print do meio da virada em câmera lenta —, XSS fica texto, 5 recusas do servidor pelo console,
  carta largada vira `vtt:book` e continua legível de perto, aba 📚 da jogadora), `v5i_shelf.mjs` (estante gerada,
  livro de páginas PNG pego e lido, venda/aluguel bloqueados no inventário comum, compra R$ 60, aluguel R$ 8 →
  devolução em 17/03 no calendário dela e do mestre, +9 dias → devolve com 2 dias de atraso e multa de R$ 4: 200 →
  128), `v5i_calendar.mjs` (mestre + Ana + Bia: público para as duas, privado da Ana não chega à Bia nem pelo
  servidor, grupo para as duas, 4 recusas da Ana e 3 da Bia, painel e app do celular, 23:58 → 00:02 vira o dia e
  14:00 → 10:00 não), `v5i_editor.mjs` (mestre em ULTRA: editor pela interface, aviso de texto grande, 4 páginas,
  prévia 3D, papel amassado, livro no mapa, "📝 Escrever este livro"), `smoke.mjs` (pass). Prints em `out/v5i/`.
- Limitações: o palco desenha por cima do canvas — HUDs/janelas são escondidas enquanto ele está aberto; a leitura 3D
  usa texturas de 768 px por página (zoom muito grande fica levemente borrado — o "📄 Texto" resolve); páginas são
  texto puro (sem negrito no meio da frase); estantes guardam até 60 exemplares; a compra/aluguel paga para ninguém
  (sem caixa do vendedor na estante); a multa que o jogador não pode pagar só fica registrada no chat; o dia só vira
  com a cena ATIVA e "voltar a hora" mais de 12 h conta como dia seguinte (o mestre corrige com ◀ dia); eventos não
  se repetem (sem "toda semana"); o aviso de atraso vai só para mestres online na virada do dia.

## N — Necessidades e condições (itens 25, 87, 112) — CONCLUÍDO
- **Base genérica `registerNeed` (para O e Q).** `public/js/needs/registry.js` (puro, cliente e servidor): barras 0–100
  em `token.needs`, taxa por hora de JOGO (dia do calendário × 24 + hora da cena ativa), multiplicadores dormindo/
  descansando, limiares (`at` ≥ / `below` ≤) com aviso ao dono, balão, animação (`mods`), velocidade, rosto, efeito de
  tela do dono, PV por hora e condição do sistema; `tick` opcional só no servidor. Documentação: `tools/qa/v5/needs_api.md`.
  Simulação 1×/s em `server/mods/needs.js` (grava quando muda ≥ 0,5 ou troca de nível; mudar a data no calendário e
  voltar a hora não contam; salto máx. 24 h; morto congela). Token novo nasce com as barras (jogador; NPC se a mesa ligar).
- **25 fome e sede — feito.** Fome +4/h, sede +6/h, estômago −20/h (digere). Comida/bebida sacia e OCUPA o estômago
  (`needs/nutrition.js`: padrões por tipo/nome — água, suco, café que tira cansaço, cerveja, destilado que dá sede, sopa,
  refeição, banquete, pão, fruta, doce, sorvete…; quente/gelado pelo nome; nomes com acento normalizados). Estômago
  cheio = servidor recusa: inventário (`api.itemHooks`, poção de cura não é barrada), ficha (`actions.useItem`), comida
  na mão mordida a mordida (guarda em `held.left` + `actions.drop` consumido — o resto fica na mão), água do rio,
  fruta do pé, prato do mapa (`food.consume`, envolvido quando o shops registra). Mestre edita no item (✏️ Editar →
  🍖 Nutrição, `data.nutri`) e no prato do mapa (`food.nutri`); detalhes do item mostram a nutrição.
- **87 cansaço — feito.** +4/h acordado, dormindo −12,8/h, sentado/deitado −2/h. 💤 Dormir / ☕ Descansar (menu do
  token e HUD) ou pela pose (cama/cadeira); `token.rest` acompanha: 8 h dormindo = descanso longo, 1 h = curto (o mestre
  muda). Regras por sistema (`needs/rest.js`, máximos derivados calculados no servidor): D&D longo PV cheios + todos os
  espaços, curto 1 dado de vida + CON; T20 PV/PM + nível (dobro na cama), sem curto; Ordem "Dormir" PV/PE + limite de PE
  (dobro na cama), "Relaxar" SAN + limite; CoC +1 PV e PM cheios / +1 PM por hora; genérico. Recursos de classe do token
  e estados que melhoram com descanso também. Mestre: liga/desliga mesa, NPCs, cada barra e taxa, velocidade, horas de
  sono, ⏩ passar o tempo (+1/4/8/24 h, `needs.advance`), cansaço imediato (🥴 Exausto agora / +25), descanso curto/longo
  na hora, por token "sempre ligado / desligado". Limiares aplicam condições do sistema (`source: 'needs'`: T20 fatigado/
  exausto/fraco, Ordem fatigado/debilitado, D&D exaustão) e as tiram ao baixar.
- **112 estados com animação — feito.** 11 estados (`needs/states.js`): resfriado, febre, com calor, com frio,
  debilitado, sangrando, mancando, perna ferida, braço ferido, tonto, enjoado — só o mestre (servidor `needs.state`):
  botão direito "🤒 Aplicar estado ▸", janela do token, seção nova na janela **✚ Condições…** do núcleo (gancho
  `app.conditionsExtras`, integra também 🍺 Embriaguez) e botão 🤒 Estados na ficha. Intensidade por token; 🔥 quentes / 🧊
  gelados diminuem por estado (mesa) e por token; "🤒 Estados da mesa…" muda animação/efeitos/condição/alívio/PV por
  hora e cria estados novos. Boneco pintado e PNG: animação composta `"<base>~<código>"` (`characters/conditionAnims.js`,
  criada sob demanda no `resolveAnim`, também no worker): mancar (tempo do ciclo torcido + perna dura, compõe com o estilo
  de andar do K — `walk_feminine~L___`), arrastar a perna, cambalear, curvado, segurar o braço, mão na barriga, abraçar o
  corpo de frio, abanar o rosto, tremer (alterna quadro a quadro); de uma vez, sincronizadas pelo relógio do servidor:
  espirrar, tossir, bocejar, ânsia, enxugar a testa, barriga roncando; rostos novos sick/tired/cold/hot; lado ferido não
  espelha. Token comum: afunda o passo, inclina, treme, cambaleia (transformação do grupo da pose do B). Sangrando pinga
  gotas (locais, sem rede). Velocidade em 3ª pessoa reduzida; efeito de tela do dono (tonto, febre, exausto, inanição).
- HUD compacta (canto superior direito; dono do token e mestre com seleção): barras, estados, descanso "💤 3/8 h",
  botões Dormir/Descansar; encolhe, esconde, entra no "🧩 Organizar a tela". Jogador não muda nada pelo console: guarda
  do servidor recusa `needs`/`states`/`rest`/`needsOn`/`needsOff` em `entity.update`, e `needs.set/state/cfg/advance` e
  descanso "na hora" são só do mestre.
- Arquivos novos: public/js/needs/{registry,states,nutrition,rest,client,ui}.js, public/js/mods/needs.js,
  public/js/characters/conditionAnims.js, server/mods/needs.js, tools/qa/v5/{readme_needs,needs_api}.md.
  Alterados (pequeno): characters/anims.js (import, chamada, gancho no `resolveAnim`, `Object.assign(EXPR…)`),
  characters/dollMedia.js e characters/import/puppetMedia.js (1 linha `app.condAnim`; boneco: não espelha anim. assimétrica),
  app.js (`conditionsExtras` na janela Condições), actions/items.js (comer na mão para quando enche; água pré-checa),
  docs/ARCHITECTURE.md (linha V5).
- Testes (porta 3334, todos `pass`, sem erro de página): `v5n_frames.mjs` (folhas de quadros: andar/parado/estilos/
  de uma vez; joelho direito 0,69 → 0,49 mancando e 0,37 arrastando, sobe-e-desce maior), `v5n_needs.mjs` (Ordem:
  +4 h → fome 15→31, sede 10→34, cansaço 10→26, estômago 25→0; ensopado 3× → 4º recusado com 90%; cansaço imediato →
  "fatigado" na ficha; dormir 8,5 h → +7 PV +7 PE, cansaço 0, condição sai; comida na mão para em 100% com sobra 0,2 e
  água recusada; D&D curto 2→9 PV, longo 17/17 e espaços 4/4, 2/2; 10 tentativas da jogadora pelo console recusadas;
  NPCs também), `v5n_states.mjs` (boneco, PNG e imagem: `idle~L___`, `idle~__CS`, `idle~__A_`, tremor, a jogadora vê as
  mesmas; andando `walk_feminine~L___`; imagem inclina 0,034 rad; velocidade ×0,65; espirro/tosse sincronizados; chá
  quente 1→0,75, refrigerante não baixa até o mestre ligar 🧊 → 0,55), `v5n_ui.mjs` (Ajustes com clique real em "+4 h",
  editor de estados da mesa, menu, editor de item, janela Condições), `smoke.mjs`; regressão `v5k_gait.mjs` (pass).
  Prints em `out/v5n/` (n_walk/idle/style/shots.png, n-states-front/close, n-limp-walk0-2, n-hud-player, n-sleep-player,
  n-gm-dialog, n-cond-dialog, n-ui-*.png).
- Limitações: sem relógio correndo (hora parada) nada muda — o mestre usa ⏩ ou a hora da cena; só a cena ATIVA move o
  relógio; descanso pela pose não confere "8 h seguidas sem combate"; Ordem/T20 seguem a leitura das regras (interlúdio,
  noite de sono) e o D&D gasta 1 dado de vida por descanso curto (sem controle do total de dados); NPCs ficam desligados
  por padrão; quente/gelado só pelo nome (ou o mestre marca); a animação do token comum é só balanço/inclinação; o
  espirro do boneco não toca enquanto ele anda (só o balão); sem som de espirro/tosse; animações procedurais (sem
  captura) — o mancar aparece mais no movimento do que num quadro parado; com DoF (pacote L) os prints usam DoF desligado.

## M — Vegetação: pinheiros/arbustos e fogo que se espalha (itens 106, 47) — CONCLUÍDO
- **106 pinheiros e arbustos — feito.** Pinheiro refeito (`engine/nature.js`): 15 verticilos (9 de longe) de galhos, cada
  um um leque de 3 cartões de agulhas (textura nova 'needle' com galho, raminhos, agulhas claras na ponta, sombra por
  baixo), galhinhos de madeira, broto no topo e miolo escuro; normais de "cone" (sombreia como copa). Arbusto: espécies
  ocultas `bush` (caducifólio, floresce/outono/galhos nus) e `boxwood` (perene, textura 'small'), hastes + 13 cachos de
  folhas num domo (normais da copa inteira); `pack:bush` agora é desenhado pela floresta instanciada (`buildShrub`,
  assetPack 1 def): vento (mesma sacudida/rajadas/vento aleatório do pacote C — o material próprio do C não embrulha mais
  o alvo invisível), estação, neve, fogo; tipo/tamanho/cor variam pelo id nos mapas gerados (params `kind`, `color`,
  `size`). Folhagem de TODAS as árvores: tom por árvore, translucidez com o sol atrás e borda clara; geada de inverno
  nas coníferas sem precisar nevar. Mesmo programa "sempre-verde" da palmeira (nenhum shader novo). De quebra: a
  assinatura de transformação por árvore era uma string por árvore por quadro → números (sem lixo para o GC).
- **47 fogo que se espalha — feito.** Servidor `server/mods/wildfire.js` (novo): camada 'wildfire' por cena, grade de
  ~1 m (até 512/lado) em blocos 16×16 base64 (só os blocos que mudam vão pela rede); combustível vem do anfitrião
  (`mods/wildfire.js` lê camada de grama, cortar/repor, grama alta, sem grama sob pisos/água, fatiado); relógio de 1 s:
  vizinhas por vento (fagulhas com vento forte), estação seca, umidade do mestre (`fire.humidity`), chuva apaga, chão
  molhado/neve seguram; célula acende objetos em cima; objeto/árvore acende a grama embaixo e copas vizinhas; fere tokens
  no fogo; limites 2500 células acesas/350 novas por s. Árvore/arbusto: carvão por instância (`aTreeD` = início, duração,
  estado, chamuscado) calculado no shader pelo relógio do servidor (frente sobe do pé ao topo, folhas somem, casca
  preta com brasa); queimado = tronco preto sem folhas; apagado no meio guarda `charred`. Chão e grama: máscara RGBA
  (`engine/burn.js`, uniform `BURN_U`) lida pelo terreno (carvão + cinza + brasa piscando) e pela grama (toco preto);
  texels recalculados 5×/s só onde muda, só as linhas sobem. Chamas/fagulhas/fumaça nas malhas do fogo dos objetos
  (`makeFireMesh`), focos de 8 m entram nas 2 luzes fixas e nos sons (`FireSystem.extra`). Mestre: botão direito no chão
  (atear fogo, apagar tudo, limpar o queimado), aba 💥 (propaga, velocidade, umidade, 🌱 limpar); `destr.extinguish all`
  apaga a grama, `destr.repair all` limpa o queimado. Arbusto queima até galho preto (`rules.js`); o que já queimou não
  reacende sozinho (`destruction.js`, 1 palavra); `api.destruction` exposto. `app.wildfire` = { ignite, clear, state,
  sendFuel, debug, charAt }.
- Desempenho (RTX 4060 dividida com os testes dos outros pacotes; floresta grande gerada + 300 arbustos + 150 árvores =
  250 árvores e 313 arbustos): chamadas 898 → 397, triângulos 1,175 → 1,126 mi; custo da vegetação medido no mesmo
  quadro-a-quadro (A/B escondendo): **alta 19,2 → 13,8 ms de GPU, ultra 69,4 → 8,0 ms** (antes os arbustos eram 6 malhas
  cada em todos os passes do SSR/GTAO). Incêndio grande (2500 células = limite, 270–500 objetos queimando): esconder todas
  as chamas/fumaça −0,1 a −0,8 ms, só as da grama −0,2/−0,8, máscara do chão −0,2/−0,6 (ruído ±1 ms); nenhum programa
  compilou durante o fogo; CPU de atualização p50 1,0→1,2 ms (alta) / 0,6→1,5 (ultra), p90 até ~8 ms no pico — perfil de
  CPU: o tempo é do three.js percorrendo a cena (fogo/natureza < 1%). Servidor: relógio do fogo p50 7 ms, máx. 14,5 ms
  por segundo no pico. Os tempos absolutos de quadro variam muito entre medidas (GPU dividida); os A/B no mesmo
  quadro-a-quadro são os números confiáveis.
- Arquivos: novos `public/js/engine/burn.js`, `public/js/mods/wildfire.js`, `server/mods/wildfire.js`; alterados
  `engine/nature.js`, `engine/assetPack.js` (import + bush + 1 condição), `engine/terrain.js` (shader do chão),
  `destruction/fire.js` (exporta a malha, chamas das árvores subindo, orçamento por ponto, focos extras, alcance da
  luz), `destruction/rules.js` (1 linha), `destruction/ui.js` (umidade + botão), `server/mods/destruction.js` (2 trechos).
  Originais para o A/B em `tools/qa/v5/m_orig/`.
- Testes (porta 3333, todos `pass`, sem erro de página): `v5m_look.mjs` (ORIG=1 = antes; Q=alta/ultra; perto, arbustos,
  pinheiro, longe, contraluz, outono, inverno com neve e só a estação), `v5m_bush.mjs` (catálogo, perene/cor/tamanho,
  cena antiga, clique, mover, apagar, queima até galho preto), `v5m_fire.mjs` (arbusto → grama → árvores com vento,
  sequência 3–70 s, carbonizado, jogadora vê as mesmas células/carvão/árvores, jogadora recusada, chuva apaga 232 → 6
  células, propagação desligada não cresce, apagar tudo, limpar), `v5m_perf.mjs` (A/B; DIAG embutido), `v5m_tick.mjs` e
  `v5m_prof.mjs` (informativos), `smoke.mjs` e `MAP=forest` (pass). Prints em `out/v5m/` (look_antes/agora_*,
  fire_alta_*, bush_*, perf_*).
- README: rascunho em `tools/qa/v5/readme_vegetation.md`.
- Limitações: fogo de grama só onde há terreno (o prop "grama animada" queima como objeto e vira cinza); o combustível
  é calculado pelo mestre anfitrião olhando a cena — sem mestre online a grama não espalha (árvores continuam passando o
  fogo de copa em copa); acima de ~384 m de terreno a célula cresce (até ~2,7 m num mapa de 1 km); grama queimada não
  rebrota sozinha (🌱 Limpar o queimado); as chamas da grama usam o shader do fogo dos objetos (ficam claras com o bloom);
  a geada de inverno aparece em toda conífera na estação inverno (sem opção por árvore); arbustos de cenas antigas mudam
  de aparência (eram bolhas) e, como as árvores, balançam quando um golpe acerta perto; objeto carbonizado não reacende
  sozinho (antes reacendia em ciclo).

## L — Efeitos visuais e montarias (itens 41, 1, 30) — CONCLUÍDO
- **41 tinta sumi-e — feito.** `engine/inkTrail.js` (novo): pincelada preta que nasce da LÂMINA NA MÃO (ponta/base da arma
  presa pelo pacote D, lidas no `engine.preRender`, depois das matrizes), segue o golpe (Catmull-Rom), seca com falhas de
  pincel seco, afina na cauda, se desfaz em manchas e solta **respingos** que caem, quicam e mancham o chão (256 gotas numa
  malha instanciada; 6 fitas reaproveitadas; 2 programas pré-compilados no `load`). Captura pela fase da própria animação
  (boneco/PNG: quadros 3–7 do `attack_slash`, 5–10 do `overhead`; imagem/modelo: o balanço procedural). Sem arma 3D →
  arco sintético. No alvo, corte de tinta no lugar do corte branco (efeito `impact` com `ink`). Armas novas no arsenal:
  Wakizashi, Tantō, Ninjatō, Nodachi, Naginata, Kusarigama (+ Katana) com `fx.ink`; `inkOf(def)` também liga por nome
  japonês; editor do arsenal: "Rastro de tinta (sumi-e)" e "Cor da tinta". Classes: iaijutsu/katana/naginata em tinta.
  Ajuste por cliente "Rastro de tinta nas armas japonesas" (desligado no baixa → arco branco antigo).
- **1 DoF, luz volumétrica e fachos — feito.** `engine/lightVolumes.js` (novo) + `mods/visualfx.js` (novo):
  - `VolumetricPass` (depois do GTAO, ANTES da atmosfera: a névoa de guerra cobre os feixes) em **meia resolução**, 3
    malhas instanciadas (≤ 3 desenhos) só como envelope; a luz no ar é calculada analiticamente no fragmento, cortada pela
    profundidade da cena: halos de luzes pontuais (tochas, postes, lâmpadas; integral exata de 1/d²), fachos de spot
    (lanterna L do token, **2 fachos por farol** — `beamSpread` em vehicles/manager.js —, refletores; abertura/penumbra/
    alcance, poeira, cortados na 1ª parede pelos segmentos) e **feixes de sol/lua pelas janelas** das casas geradas
    (janela varrida na direção do sol, lado de dentro pela planta da construção, 6 amostras do **mapa de sombra do sol**:
    beiral/telhado/móveis/vizinhos cortam o feixe). Halos e fachos somem de dia; com nada na tela o passe não desenha. O
    cone antigo da lanterna (items/gear.js) some quando os fachos novos estão ligados.
  - `DoFPass` (depois da atmosfera, antes do bloom): CdC pela profundidade, bokeh de 32 amostras em meia resolução sem
    vazar fundo sobre a frente, composição cheia; foco suave na GPU (1×1 realimentado): token seguido em 3ª pessoa, centro
    da tela nas outras câmeras (visão tática com desfoque 0,55×).
  - ⚙️ Ajustes → Gráficos (por cliente, `app.settings.graphics`): DoF (+ intensidade, faixa em foco), luz volumétrica
    (+ intensidade), fachos (+ intensidade), rastro de tinta. `QUALITY_PRESETS`: baixa tudo desligado; média/alta só fachos
    e tinta; **ultra tudo**. `fillFxDefaults`: ajustes salvos sem as chaves novas ganham o padrão do preset salvo (quem tem
    "alta" não ganha DoF/volumétrica de surpresa). Ligar/desligar cria/remove os passes (`PostFX.applyExtras`, programas
    compilados na criação); nenhum material da cena muda.
- **30 montarias — feito.** `vehicles/mounts.js`: construção nova (`buildMeshV5`) para cavalo, mula, camelo, lobo e
  elefante + **🐻 Urso de guerra** novo (`mount:bear`, catálogo): proporções reais (dorso/barriga/pernas), tronco com
  cernelha/garupa, pescoço arqueado, cabeça com seções perpendiculares ao focinho (antes saía torta), olhos/narinas/boca,
  orelhas por espécie, crina em mechas + topete, cauda de crina, **pernas em tubo liso** com antebraço/gaskin, joelho,
  jarrete, boleto, canela fina e casco (garras no lobo/urso, almofada no camelo, unhas no elefante), pelagem por vértice
  (barriga clara, pontas escuras no baio, tordilho rodado, malhado), arreios completos (manta com barra, sela com patilha e
  arção, cilha, loros/estribos, cabeçada, focinheira, bridão, **rédeas**; guerra: testeira, peitoral, capa com barra).
  Mesma ossada/animações (andadura dobra as juntas pela pele), 1 malha por animal, **malha de longe para todas**; mamute
  (pacote J) e regra de montaria morta deitada preservados (mamute usa a construção antiga intacta).
  Triângulos (perto → longe; antes): cavalo 3.424 → 5.380 / 2.330; de guerra 3.596 → 6.092 / 2.702; mula 3.472 →
  4.944 / 2.188; camelo 3.352 → 4.960 / 2.096; lobo 3.816 → 5.288 / 2.044; elefante 6.204 → 6.692 / 1.670; urso 5.660 /
  2.510; mamute 5.067 / 2.244 (igual). Fileira com as 9 montarias: 41 → 41 desenhos, 63,2 mil → 89,9 mil triângulos/quadro
  (sombras incluídas) de perto; além de ~34 m cai para ~40%.
- **Desempenho** (RTX dividida com outros testes). `v5l_perf.mjs` (cidade média com rio, 832 entidades, A/B em blocos
  sorteados de 4 quadros, consultas de tempo da GPU): passe isolado ultra noite **volumétrica 0,15 ms** (era 0,86 em
  resolução cheia) / **DoF 0,29 ms**; ultra dia 0,16 / 0,25; alta noite 0,08 / 0,10; alta dia 0,02 / 0,09. PostFX inteiro
  tudo ligado × desligado: ultra noite 25,4 → 26,1 ms (+0,7), ultra dia +0,7, alta noite 18,6 → 19,2 (+0,6), alta dia
  +0,04. CPU do alimentador 0–0,1 ms/quadro; nenhum programa novo durante as medições. **`tests/perfab.mjs`** (coordenador,
  vila, dia): antes (alta com tudo ligado) 13,21 × 10,24 ms sem os novos (+3 ms); **agora alta padrão 12,93 (p95 17,97) ×
  sem os novos 12,63 (p95 17,63) = +0,3 ms (ruído)**; ultra (tudo ligado) 21,12 (p95 43,0) × sem DoF 20,61 × sem
  volumétrica 21,18 × sem os novos 20,33 = **+0,8 ms** (uma 1ª rodada ultra deu 29,6 × 23,1 com a máquina ocupada; não
  se repetiu).
- Arquivos novos: engine/inkTrail.js, engine/lightVolumes.js, mods/visualfx.js. Alterados: engine/postfx.js (passes +
  `applyExtras`/`beamsActive`), engine/renderer.js (presets, `FX_KEYS`, `fillFxDefaults`), ui/panels/settingsPanel.js
  (8 campos), engine/weapons.js (armas japonesas, `bladeBase`, `inkOf`), combat.js e engine/actionMode.js (`ink` nos
  efeitos swing/impact), classes/recipes.js (cortes em tinta), ui/panels/arsenalPanel.js, ui/weaponIcons.js,
  items/values.js (preços), items/gear.js (1 linha), vehicles/manager.js (1 linha), vehicles/mounts.js,
  vehicles/catalog.js (urso).
- Testes (porta 3332, todos `pass`, sem erro de página): `v5l_ink.mjs` (ultra e alta: katana/naginata/nodachi em boneco,
  wakizashi em imagem; ponta da fita × ponta da lâmina ≤ 1,3 cm, 23–34 amostras, ~100 respingos, espada sem tinta,
  jogadora recebe o golpe, desligado → arco branco; tiras de quadros ink-seq-*.png), `v5l_vol.mjs` (ultra e alta: feixe
  na janela 47,5 → 57,1 de luminância, noite lanterna+faróis+halos 30,5 → 38,9, foco GPU 3,47 m × token 3,62 m, baixa sem
  passes), `v5l_mounts.mjs` (antes/agora com `ORIG=1`, closes, andadura passo/trote/galope de lado, morta deitada:
  cavalo e urso roll −1,42), `v5l_perf.mjs` (acima), `smoke.mjs` (pass). Contagem sem navegador: `node tools/qa/v5/l_tris.mjs`
  (cópia do original em tools/qa/v5/l_orig).
- **Correção — trava ao acender a lanterna (pedido do coordenador, `tests/hitch.mjs`).** Causa: programas pré-compilados
  com a chave diferente da do 1º uso, então o 1º facho/halo/golpe compilava no meio do jogo. (1) O motor pedia
  `PCFSoftShadowMap`, que o three r186 troca por PCF só no 1º render de sombra; o que compilava antes (passes novos,
  pré-aquecimento) saía com tipo de sombra 2 e recompilava com 1. Agora `engine/renderer.js` usa `PCFShadowMap` direto
  (é o mesmo filtro no r186). (2) Os passes volumétrico e DoF compilavam no construtor, antes do `onBeforeCompile`
  global do app; agora compilam no 1º quadro em que o passe existe, com a geometria do próprio FullScreenQuad (triângulo
  sem normais — a chave depende disso). (3) A tinta pré-aquece 3 quadros depois de carregar a cena e de novo a cada
  mudança de gráficos, quando o núcleo já completou as luzes até o orçamento (a chave inclui o nº de luzes).
  Resultado: `hitch.mjs` dá **0 programas novos e `pass: true` em ultra e em alta**. O teste
  `tests/v5l_hitch.mjs` (lanterna liga/desliga/religa, **farol** liga/desliga/religa e 1º golpe de katana com tinta)
  também dá 0 programas em tudo, em ultra e alta (alta e 2 de 3 rodadas de ultra com `pass`; a rodada que falhou não
  teve programa novo, só um pico de quadro). Os picos isolados de 0,4–1,2 s sem programa novo também aparecem com os
  efeitos novos DESLIGADOS (`Q=ultra FX=0`: 1.215 ms ao ligar a lanterna), então não vêm do pacote L — suspeita:
  troca de sombra no orçamento de luzes do núcleo. Regressão: `v5l_vol`, `v5l_ink` e `smoke` passam.
- README: rascunho em `tools/qa/v5/readme_visual.md`.
- Limitações: no boneco pintado a tinta segue os 12 quadros da animação (a arma do pacote D fica de pé no golpe lateral:
  a pincelada sai como uma faixa larga em volta da cabeça, não um crescente); halos e fachos não têm sombra (só o corte
  pela 1ª parede nos fachos); feixes só de janelas (entidade `window`) e o "lado de dentro" vem do retângulo da planta
  (casa em L pode perder um feixe); meia resolução deixa um halo leve na borda de objetos na frente do feixe; o DoF não vê
  vidro/transparentes (sem profundidade); andadura é a mesma (só a malha nova dobra melhor); cavalos de
  carruagem/carroça usam o modelo novo sem malha de longe.

## O — Temperatura: frio, calor, roupas, fontes de calor, ar-condicionado (itens 108, 92, 94, 95, 107, 109) — CONCLUÍDO
- **108 sistema de temperatura — feito.** Barras 🥶 Frio e 🥵 Calor (`registerNeed` do N, aparecem a partir de 25)
  seguindo a temperatura SENTIDA, calculada no SERVIDOR a cada 2 s: ar ao ar livre (clima da cena — temperado,
  subtropical, tropical, deserto, frio, polar — + estação da natureza ou escolhida + hora; ou fixo pelo mestre; ajuste
  ±°C) → chuva (−2 a −5 °C), neve (ar abaixo de zero) e vento esfriam ao ar livre → dentro × fora (telhado dos
  geradores + "cercado de paredes" pela grade de ar; porta aberta deixa o ar de fora entrar; cena sem céu = masmorra)
  → fontes → roupas → resistências → molhado. As barras andam em tempo real (`tau`, mesmo com o relógio parado) e no
  relógio de jogo (`tick` do registro do N). Limiares: com frio/congelando/hipotermia e com calor/muito calor/
  insolação (condições do sistema; −2 PV por hora de jogo nos extremos; efeito de tela). Os estados "com frio"/"com
  calor" do N entram e saem SOZINHOS pela barra (`auto`; os aplicados pelo mestre não são mexidos) → abraçar o corpo +
  tremer / abanar + enxugar a testa. A HUD do N ganhou a linha "🌡️ −6 °C · ar −2 °C 🏠" e as resistências.
- **92 frio na neve — feito.** Roupas quentes vestidas pelo inventário (🧥 Vestir/👕 Tirar, `temp.wear`, `token.worn`)
  e a roupa do boneco pintado (casaco, sobretudo, capa, luvas…) somam com retorno decrescente; fogueiras/lareiras
  acesas (pacote F), objetos pegando fogo (`e.burn`) e efeitos de fogo do mestre aquecem e "derretem" o frio mais
  rápido. Medido (neve, 22 h, clima frio de inverno, −16,5 °C): sem agasalho → frio 95 (hipotermia), casaco de
  inverno → 55, boneco com sobretudo → 41, a 1,3 m da fogueira grande → 9; levado até a fogueira: 95 → 30 em 9 s.
- **94 mestre define roupas e fontes — feito.** Ajustes → 🌡️ Temperatura e clima: "🧥 Roupas quentes…" (regras
  palavras → °C no frio / proteção no calor; valem para nomes de itens e peças do boneco), "🔥 Fontes de calor…"
  (força °C, raio m, "derrete o frio ×" por tipo: lareiras, fogueiras, braseiro, objeto em chamas, ar-condicionado,
  aquecedor), "🌡️ Clima desta cena…"; por objeto (botão direito) "🌡️ Fonte de calor…" (`e.heat`: raio/força/derrete,
  ou qualquer objeto vira fonte de calor/frio, força negativa) e "👁 Mostrar alcance" (mapa no chão que contorna
  paredes); por item ✏️ Editar → "🧥 Roupa quente" (`data.warm`); por token "🌡️ Temperatura…" (de onde vem cada grau,
  resistência natural, "não sente frio nem calor", dar/tirar resistência).
- **95 tremer e pele perdendo a cor — feito.** Tremor e braços pelo estado "com frio" do N (boneco/PNG: animação
  composta `idle~_WCS`; imagem: balanço). Pele: uniform `uTpTint` num remendo do material do token aplicado quando a
  mídia fica pronta (mesmo momento do molhado/neve, antes do 1º quadro; depois só o uniform muda) — pálida/azulada no
  frio, corada no calor, tom de pele estimado pela cor (a roupa quase não muda). Boneco, PNG, imagem e modelo 3D;
  muda devagar. Print lado a lado (normal × com frio).
- **107 ar-condicionado e aquecedor — feito.** Catálogo "Climatização": ar-condicionado split (parede, só com controle),
  portátil, aquecedor a óleo, aquecedor de resistência (barras acendem); LED, visor com a temperatura (atlas e material
  ÚNICOS para todos: o número muda pelas UVs), aleta que abre. Esfriam/aquecem até a temperatura escolhida (16–30 °C;
  resfriar/aquecer/ventilar) dentro do raio do mestre, pela distância que CONTORNA paredes (`temperature/space.js`:
  grade de ar com arestas bloqueadas por paredes sem os vãos, portas e janelas fechadas; Dijkstra 8 vizinhos sem cortar
  quina): porta fechada = só o cômodo; aberta e o raio passa → vaza. Medido (38 °C, sala 6×5 m, porta fechada): dentro
  18 °C (calor 0); logo fora da porta e do outro lado da parede 34 °C (calor 42, "com calor"); porta aberta → logo fora
  −5,5 °C vindos do aparelho, calor 42 → 20; do outro lado da parede continua nada. Controle remoto (item
  `kind: 'remote'`, universal ou ligado a aparelhos): até 15 m com linha de visão (parede/porta fechada no caminho
  bloqueia); E/duplo clique/menu/painel 🎛️ (clique real da jogadora: +1 °C, desligar, ligar). Sons sintetizados
  (ligar, desligar, bipe, funcionando em loop 3D) no catálogo editável do H (categoria "❄️ Ar-condicionado e
  aquecedor", 7 ids, prévias via `app.sfxPreviews`). Casas e estabelecimentos MODERNOS gerados ganham split na parede
  dos cômodos (desligado; 55–70% por cômodo; nunca banheiro/depósito/corredor) com o controle numa gaveta/armário do
  cômodo (sem móvel, aceita os botões).
- **109 gelados e quentes — feito.** Biblioteca 🧺 Itens: categorias "🧊 Gelados (bebidas geladas e sorvetes)" (11) e
  "♨️ Quentes" (7), roupas de frio/calor (13) e o controle remoto. Gelado → resistência ao CALOR, quente → ao FRIO, por
  minutos REAIS, com alívio na hora; valores naturais por tipo (`needs/thermal.js`: sorvete +8 °C/6 min, refrigerante
  gelado +5/4, sopa +9/8, chocolate quente +7/6, café/chá +5/5); sliders do mestre no ✏️ Editar ("🛡️ Resistência": °C
  e minutos, ↺ naturais). Mordidas somam; um segundo consumível nunca encurta o que já vale. Na HUD ("🧊 Resist. ao
  calor +8 °C · 6 min") e na janela do token.
- Servidor (`server/mods/temperature.js`): `temp.device` (jogador: perto e sem exigir controle, ou com controle; `cfg`
  só mestre), `temp.wear` (dono), `temp.token`/`temp.cfg` (mestre), `temp.info` (dono/mestre), `interactHooks.climate`;
  guarda recusa `thermo/tbuff/worn/thermal/heat` e `interact` do aparelho vindos de jogador. Custo medido (cidade
  grande, 1.100 entidades): varredura 0,24 ms por tick; grade + cômodos 18 ms só quando paredes/portas mudam; 10 tokens
  0,5 ms; campos das fontes em cache (≈0,6 ms cada, raio 8 m).
- Arquivos novos: public/js/temperature/{model,space,devices,sounds,tint,ui,generate}.js, public/js/needs/thermal.js,
  public/js/mods/temperature.js, server/mods/temperature.js, tools/qa/v5/readme_temperature.md, tests/v5o_*.
  Alterados (pequeno): needs/nutrition.js (resistência natural, `data.thermal`, mordidas, texto), server/mods/needs.js
  (`api.needs.onConsume`), needs/ui.js (`app.needsHudExtras`), sounds/catalog.js (categoria + 7 ids), mods/sounds.js
  (1 linha: `app.sfxPreviews`), items/library.js (2 categorias + itens), engine/generators.js (import + 2 linhas),
  docs/ARCHITECTURE.md (linha V5). Tipo de item `remote` registrado em tempo de execução (inventory/model.js intocado).
- Testes (porta 3335, todos `pass`, sem erro de página): `v5o_cold.mjs` (neve à noite, jogadora veste o casaco, barras,
  estados automáticos, animação e tom de pele no mestre e na jogadora, HUD, aquecer na fogueira, tirar o casaco, raio da
  fogueira e regra de roupa pelo mestre, 10 recusas pelo console), `v5o_ac.mjs` (cômodo fechado × porta aberta, loop de
  som com o id do registro, controle por linha de visão, clique real no painel, E/interact, raio do mestre, sorvete /
  picolé do mestre / chocolate quente, HUD, 7 recusas), `v5o_ui.mjs` (Ajustes digitando, tabela de fontes muda o raio da
  lareira, roupas, clima da cena, janela do token, configurar aparelho, menus, alcance no chão, editor de item,
  catálogo/biblioteca, casa moderna gerada com controle ligado ao aparelho, aba de sons), `smoke.mjs` (2×); regressão
  `v5n_needs`, `v5n_ui`, `v5h_sounds`, `v5g_items` (pass). `v5f_gen`: a etapa da cidade (troca do carro antigo em 9 s)
  falhou em 2 de 4 rodadas — o A/B `v5o_genperf.mjs` mostra que é carga da máquina (sem o ar-condicionado uma rodada
  travou 17 s num quadro e não trocou; com ele trocou em 2,5 s nas duas). Prints em `out/v5o/` (o-cold-*, o-ac-*, o-ui-*).
- Limitações: "dentro de casa" no servidor vem do telhado dos geradores (`roof` + `footprint`) e das paredes (telhado de
  modelo importado sem isso não conta; sala de reverb conta); grade de 0,5 m — token colado numa parede (< 25 cm) pode
  ser lido do outro lado; o fogo de grama do pacote M (células) não aquece; NPCs só com "NPCs também" nas
  necessidades; salto grande de relógio numa nevasca aplica a hipotermia o tempo todo (−2 PV/h, regra do N — no 1º
  rascunho do teste, mudar 14 h → 22 h com os tokens já criados matou dois); o ar-condicionado não depende do quadro de
  energia (só respeita `powered === false`); pele num material compartilhado por dois tokens iguais segue o primeiro
  (mesma limitação do molhado); vento/chuva não entram por janela aberta.

## P — Estabelecimentos e objetos (itens 91, 110, 111, 102, 103, 88) — CONCLUÍDO
- **91 produtos-paródia — feito.** `places/products.js`: 65 produtos (63 rótulos) com nomes-trocadilho (Koka-Lola, Pepsei,
  Fantasma, Red Boi, Monstrão, Brahmosa, Skool, Heinekão, Smirnova, Johnny Talker, Jack Danúbio, Dorinhos, Rúfulos,
  Pringuels, Kit Kot, Orelo, Nutelinha, Miojinho, Café Pilantra, Heinsz, Dorflexo, Neosaudina, Tylenou, Engove, Colgato,
  Omô, Raide, Pokari Suor, Kap Nudo, Neo-Kola…) — nenhum nome/logotipo real. Rótulos desenhados em canvas
  (`places/labels.js`, atlas 2048 px, 8×8 células, desenho por estilo: refrigerante, energético, cerveja, destilado,
  salgadinho, cereal, remédio, higiene…), 25 formas (lata, lata alta, PET, long neck, garrafa de destilado/vinho, tubo,
  pote, caixinha, pacote, cereal, barra, tijolo de café, cartela, spray, copo de lámen…). Os produtos de um móvel são
  UMA geometria (cor de vértice + UV do atlas) com UM material compartilhado: a gôndola nova (substitui a de
  caixinhas lisas; 6 variações pelo id) continua com 1 desenho. Novos/trocados: `grocery-shelf` (gôndola),
  `display-fridge` (expositor com portas de vidro que abrem, bebidas geladas), `product-shelf` (parede; grupo: bebidas,
  cerveja, destilados, salgadinhos, mercearia, remédios, higiene, café, japão, cyber), `bottle-wall` (estante de bar com
  espelho e LED), `product` (produto avulso: pega/examina/consome). Itens: `productItem(id)` → kind drink/food/potion/
  ingredient/generic com `data.preset` (preço no pacote G via `setPriceRef`, cliente e servidor), `data.nutri`
  (fome/sede/cansaço, quente/gelado), `alcohol`, remédios com `effect` (cura 1d4/1d6, sóbrio, cura). `extendLoot`: os
  produtos entram nas geladeiras, armários, gavetas, armários de remédio, freezer, micro-ondas, armário de vestiário e
  lixeira dos mapas gerados (moderno/japão/cyber) e assim na biblioteca 🧺 do mestre (64 dos 65). Lojas existentes
  vendem (mercado 13, farmácia 10, lanchonete 5, armazém 7 — vão para o inventário já com tipo/valor/nutrição).
  Farmácia, armazém e konbini ganharam prateleiras de produtos (furnish original + extra).
- **110 sorveterias — feito.** Tipo de mapa "🍦 Sorveteria" (Formato: loja de rua / loja de shopping), loja do shopping
  (`store-icecream` em `MALL_STORES`), quadra da cidade grande (`EXTRA_BUILDINGS.icecream`) e ferramenta 🏠. Objetos:
  balcão refrigerado com 12 cubas de sabores (montinho, pazinha, etiqueta) sob vidro curvo + trilho de casquinhas e
  copinhos (`gelato-case`, loja), bancada de coberturas, letreiro com casquinha gigante 3D e placa editável (pacote E:
  `defaults.text` + `signFont`), carrinho de picolé, mesinha e cadeira bistrô (cores pastel), luminária pendente.
  Cardápio (23 itens): casquinha/copinho por sabor (12 sabores com cor própria), sundae, banana split, milkshake, açaí,
  picolé — servidos como pratos 3D (`food-icecream-cone/-cup`, `food-sundae`, `food-milkshake`, `food-acai-bowl`,
  `food-popsicle`; as porções somem) com `nutri.temp: 'cold'` e `tags: ['sorvete','gelado']` (o buff do pacote O
  funcionou: casquinha → resistência ao calor +8 °C).
- **111 cafeterias — feito.** Mesmo esquema ("☕ Cafeteria", `store-cafe`, `EXTRA_BUILDINGS.cafe`). Objetos: máquina de
  espresso (2 grupos, porta-filtros, vaporizador com vapor, manômetros, xícaras no aquecedor), moedor com grãos,
  vitrine de doces (bolos, donuts, croissants, cookies, LED), balcão de madeira e mármore com caixa, copos e gorjeta
  (loja), sacas de café com rótulo, prateleira de cafés, cardápio de parede, sofá/poltrona/mesa de centro, mesinhas.
  Cardápio de 12 (espresso, coado, cappuccino com desenho na espuma, latte em camadas, mocha, chocolate quente, chá,
  café gelado, croissant, pão de queijo, bolo, cookie) — quentes com `temp: 'hot'` (cappuccino → resistência ao frio +5 °C).
- **102 boates — feito.** "🪩 Boate" (Formato: moderna / cyberpunk), uma quadra da cidade moderna
  (`EXTRA_BUILDINGS.nightclub`, sempre que couber) e lote do cyberpunk (`club-floor` no sorteio). Entrada com bilheteria
  (entrada/VIP/chapelaria) e 2 seguranças; pista de LED, cabine do DJ (toca-discos girando, painel de LED, notebook,
  fones), caixas de som com anel de LED, treliças com 4 moving heads e 2 estrobos, 2 lasers em leque, globo espelhado,
  fitas de LED, letreiro neon (editável), bar com bartender, banquetas e estante de bebidas-paródia, área VIP (sofás,
  espumante, corda), banheiros masc./fem. e estoque; 3–9 NPCs dançando (`social: {k:'dance'}` do pacote K, estilos
  balada/disco/gingado/samba/robô, de frente para o DJ).
- **103 show de luzes — feito.** `places/show.js`: estado `scene.club` (on, modo, velocidade, BPM, sincronizar,
  estrobo, lasers, moving heads, globo, 4 cores, intensidade, luz da casa) gravado pelo `scene.update` (requireGM;
  `server/mods/places.js` confere o formato e recusa `club.*` avulso). Modos: balada pesada, disco, arco-íris,
  lounge, uma cor, só estrobo. Janela do mestre "🪩 Show de luzes…" (menu do DJ/pista/caixa/luz do show) +
  ligar/desligar rápido. Tudo por materiais compartilhados atualizados 1×/quadro, só com objetos de show na cena:
  feixes (cones aditivos com degradê, 4 cores), lasers (planos aditivos), lentes, estrobo, anéis de LED, pontinhos do
  globo no chão (Points), pista/painel 16×16 (DataTexture ~30×/s); `material.visible` desliga feixes — nenhum shader
  troca. Luzes reais: só as 3 do gerador (`light.show = 'stage'|'house'`): cor + `userData.dim` (o `animateLight` já
  lia), restauradas ao desligar — a contagem de luzes nunca muda. "Sincronizar com a música": analisador no barramento
  `music` (graves → batida; sem sinal por 2 s volta ao BPM).
- **88 fonte termal — feito.** "♨️ Fonte termal (onsen)" em Temas (Japão feudal/moderno): casa de banho (recepção com
  atendente vendendo toalha/yukata/leite com café gelado/chá; vestiários masc./fem. com cestos, armário, estações de
  banho com banquinho e balde de madeira; saídas pelos fundos com noren 男湯/女湯), pátio de pedra cercado de bambu e
  dividido, 2 fontes `onsen-pool` (anel de pedras, água quente translúcida com ondulação animada, vapor próprio em
  sprites na GPU, banco submerso, bica de bambu), lanternas de pedra com luz, cerejeiras/bambu, noren ♨ (editável) na
  porta, 2–6 banhistas já sentados relaxando. "♨️ Entrar na fonte termal" (menu, E/duplo clique; vários
  selecionados): anda até a borda, pulinho para dentro, splash, senta no banco submerso virado para o centro, encostado
  de braços abertos nas pedras (`sit_arms` pelo `sitAnimFor`), rosto sereno, balão ♨️; "Sair da fonte"/andar/U volta
  para fora do lado em que entrou. Servidor: de molho o cansaço cai 18/h de jogo (gancho `tick` da barra do N; sentado
  fora −2/h) e a água é fonte de calor do pacote O (`entity.heat`).
- Arquivos novos: `public/js/places/{products,labels,assets,assetsClub,show,showCfg,gen,onsen,onsenData}.js`,
  `public/js/mods/places.js`, `server/mods/places.js`, `tools/qa/v5/readme_places.md`, testes `tools/qa/tests/v5p_*.mjs`.
  Alterados (pequeno): `build/establishments.js` (exporta `assemble`, `MALL_STORES` + `o.mustStores`,
  `registerEstablishment` com `noTool`), `engine/generators.js` (genCity: boate/cafeteria/sorveteria por
  `EXTRA_BUILDINGS`), `build/themes.js` (cyberpunk sorteia `club-floor`), `build/foodAssets.js` (1 linha de export),
  `server/mods/shops.js` (prato servido leva `drink`/`nutri`/`tags`/`alcohol` do cardápio), `characters/anims.js`
  (regex do `sitAnimFor` + onsen), `docs/ARCHITECTURE.md` (linha V5).
- Desempenho (RTX 4060 dividida com os testes dos outros pacotes — ~70% de uso por outros processos durante as
  medidas): boate média (111 entidades) show ligado × desligado em blocos alternados no mesmo quadro: alta GPU
  6,70 × 6,65 ms, CPU 2,6 × 2,6 ms, 785 × 719 desenhos, 95,8 × 95,4 mil triângulos; ultra GPU 7,08 × 6,57 ms, CPU
  3,0 × 3,0 ms, 797 × 731 desenhos. Programas 197 → 197 (alta) e 282 → 282 (ultra) depois de ligar/desligar 3× e
  passar pelos 6 modos (nenhum shader compila no meio). Shopping com sorveteria + cafeteria (alta): visão geral 2.232
  desenhos / 444 mil triângulos, quadro 9,3 ms; dentro da sorveteria 346 desenhos / 101 mil, GPU 6,5 ms; ultra, A/B
  escondendo os 65 objetos do pacote P no mesmo quadro: GPU 18,34 × 18,40 ms, CPU 3,1 × 2,7 ms (o custo alto do
  interior em ultra vem do pipeline/GPU dividida, não dos objetos).
- Testes (porta 3336, todos `pass`, sem erro de página): `v5p_validate.mjs` (14 mapas — tipos novos, cidade,
  cyberpunk, shopping e supermercado — sem erro de validação; ferramenta 🏠 para sorveteria/cafeteria/boate; onsen
  fora da 🏠), `v5p_places.mjs` (prints: gôndola de perto, expositor, corredor, sorveteria balcão/salão, cafeteria
  balcão/salão, boate com show em 3 quadros, onsen), `v5p_onsen.mjs` (5 banhistas sentados; token do mestre entra:
  pose sit, dentro da elipse, sereno; 2 h → cansaço 60→24 de molho × 60→56 sentado no chão; jogadora vê o menu, entra
  e sai; jogadora não muda `scene.club`), `v5p_shop.mjs` (jogadora abre a loja pela interação real, pede casquinha de
  morango e cappuccino, mestre aprova, pratos no balcão com `nutri.temp` cold/hot e etiquetas, come/bebe:
  necessidades e buff térmico do O), `v5p_show.mjs` (menu → janela → modo arco-íris pelo `<select>`; jogadora vê o
  mesmo estado; oscilador de 55 Hz pulsando no barramento de música → 8 batidas em 3 s; desligar apaga feixes/lasers e
  devolve cor/brilho da luz), `v5p_perf.mjs` (Q=alta e Q=ultra, informativo), `smoke.mjs` e `MAP=city` (pass). Prints
  em `tools/qa/out/v5p/` (`p_market_*`, `p_icecream_*`, `p_cafe_*`, `p_club_show_0-2`, `p_onsen*`, `p_shop_*`,
  `p_show_window`, `p_perf_*`). `v5p_dbg.mjs` é diagnóstico.
- Limitações: rótulos de lata repetem o nome na frente e atrás (a junta da textura corta letras nos lados); os
  produtos da gôndola ficam numa fileira só (sem profundidade atrás); a variação de gôndola se repete a cada 6; vapor e
  feixes não interagem com a névoa volumétrica do pacote L; os pontinhos do globo ficam só no chão (não nas paredes);
  lasers (6 m) podem atravessar paredes; o diálogo do gerador veste só 8 NPCs por mapa (os outros dançarinos ficam com
  o token padrão); a sincronia com a música só pega trilhas tocadas pelo navegador (arquivos), não as do YouTube (fora do
  grafo de áudio) — aí segue o BPM; todas as boates de uma cena seguem o mesmo show (`scene.club` é da cena);
  sorvete/café não esfriam/derretem com o tempo; produtos de higiene/limpeza ficam em "Achados dos mapas" na
  biblioteca; NPCs não sentam nas mesinhas; cozinhas de casas não ganharam prateleiras (só geladeiras/armários com os
  produtos dentro).

## U — Conteúdo D&D: raças, equipamento e monstros (itens 63, 64, 65) — CONCLUÍDO
- 63 (raças): `dnd/races.js` — 54 raças / 108 opções com sub-raças (Livro do Jogador 2014/2024 e suplementos: Volo,
  Mordenkainen, Tasha, Eberron, Ravnica, Theros, Elemental Evil, Spelljammer, Witchlight, Strixhaven, Van Richten,
  Fizban, Dragonlance, Wildemount, Locathah/Grung/Tortle, Acq. Inc.), com tamanho, deslocamento (voo/natação/escalada),
  visão no escuro, bônus de atributo, escolhas "à escolha", idiomas, CA natural, armas naturais, sopro e traços em pt-BR.
  Regra do mestre (⚙️ Ajustes → 🐉 D&D, `settings.dnd.asi`): clássica / flexível (Tasha) / 2024 (sem bônus).
  Criador: aba **🧝 Raça** (busca, sub-raça, quadro de traços, bônus à escolha, "Variar aparência", editor de traços
  visuais). O boneco muda: pele/cabelo/olhos/altura/proporções da raça + `recipe.feat` pintado por
  `characters/paint/race.js` em 3D (8 lados, animações): chifres (6), cauda (9), focinho/bico (14), presas, orelhas no
  alto (gato/lobo/redondas/coelho/coruja/antenas), padrão de pele em ladrilho (escamas, penas, pelo, manchas, pedra,
  placas, quitina, gosma, ar, rugas, podridão, faixas, ossos), orelhas novas (goblin, barbatana, caída, elefante,
  nenhuma), pernas de bode/ave, corpo de cavalo (centauro), casco (tortle), brilho nos olhos, asas de fada. Altura do
  boneco agora 0,6–3,5 m. Ficha D&D (`dnd/build.js applyBuild`, re-aplicável por `data._dnd`): atributos, PV extra
  (anão da colina), deslocamento, CA natural, idiomas, bloco 【Raça】 nos traços, ataques naturais/sopro, `tamanho`;
  ficha 'monstro' recebe tipo/tamanho/sentidos/ações. Token ganha `vision.darkRange` da raça.
- 64 (equipamento): `dnd/equipment.js` — 12 armaduras, escudo, 5 elmos (visuais), 37 armas simples/marciais, munição,
  7 pacotes, ~60 itens de aventura, ferramentas, instrumentos e focos, com CA/Des máx./For/Furtividade, dano/tipo/
  propriedades/alcance, peso (kg) e preço (po → pc/pp/po do G). Aba **🛡️ Equipamento**: quadro fixo com CA final e
  +acerto/dano de cada arma pelos atributos da ficha, custo na moeda da mesa, peso, "pagar com as moedas da ficha".
  No boneco: patch de roupa da armadura (cota, peitoral, placas…), elmo, escudo 3D no antebraço esquerdo (mount
  `offhand`, formatos heráldico/redondo/torre), arma principal na mão, 2ª arma leve na outra mão, resto na bainha/
  costas; 32 tipos de arma novos desenhados (cimitarra, rapieira, foice, machadinha, machado grande, picareta, clava,
  clava grande, martelo leve, malho, mangual, maça estrela, bordão, azagaia, tridente, alabarda, glaive, pique, lança de
  montaria, chicote, funda, dardo, zarabatana, rede, arcos curto/longo, bestas de mão/pesada, 3 escudos). Ficha: CA,
  cartões de ataque/dano (acuidade/distância usam Des), inventário (pacotes item por item), moedas. Biblioteca 🧺 do G:
  +124 itens de D&D (armas com `weaponId` do arsenal → equipar põe a arma 3D na mão) com preço próprio (`data.preset`).
- 65 (monstros): `dnd/monsters.js` — 50 monstros SRD em pt-BR (ficha: CA, PV em dados, deslocamentos, atributos,
  sentidos, idiomas, defesas, ataques com bônus/dano, traços/ações, ND/XP, ambientes). Arte (`dnd/monsterArt.js`):
  humanoides pelo pintor do boneco (receita curta → `dnd/look.js dollRecipe`), feras/dragões/gosmas/aberrações/
  elementais/esqueleto com pintores próprios; pintada num worker (`dnd/artWorker.js`), **uma textura por tipo**
  compartilhada por todas as cópias. Mídia de token `monster` (`mods/bestiary.js`): mesmo material/shader dos tokens de
  imagem (pré-aquecido com `scenes.warmObject` antes de criar), vira para o lado em que anda, respira, voadores
  pairam, placa do nome no tamanho normal. `app.bestiary.{spawn, spawnGroups, encounter, encounterXp, thumb, ready,
  warm, pickPoint}`; criação em lotes de 10. Aba **👹 Monstros** (só mestre; também "👹 Monstro aqui…" no menu do chão):
  grade com billboards, filtro por ambiente/ND, ficha, arrastar para o mapa (`application/x-vtt-monster`), 🎲 inimigos
  aleatórios (um / grupo líder+capangas / horda, por orçamento de XP do Guia do Mestre), ⚔️ exército (até 300, grade/
  linha/coluna/cunha/círculo/espalhado, lado, PV médios ou rolados). Servidor: `server/mods/dnd.js` registra
  `api.autoSheetProviders` (lido pelas fichas automáticas do G em `npcsheets.js`): token com `monster` → ficha do
  bestiário (cada um a sua); token do criador sem ficha (mestre) com `dndBuild` → ficha + raça/equipamento; "Rolar de
  novo" rola os PV do monstro. Jogador não cria monstro (servidor recusa).
- Arquivos novos: public/js/dnd/{races,equipment,monsters,build,look,monsterArt,artWorker,creatorTabs}.js,
  public/js/characters/paint/race.js, public/js/mods/bestiary.js, server/mods/dnd.js, tools/qa/v5/readme_dnd.md.
  Alterados: characters/catalog.js (FEATURES, `feat`/`race` na receita, armas, `offhand`, orelhas, asas de fada, altura),
  characters/painter.js (ganchos de raça), paint/{head,body,gear}.js, ui/charCreator.js (3 abas, salvar → ficha D&D,
  altura 0,7–2,6), items/library.js (2 linhas), server/mods/npcsheets.js (provedores + "rolar de novo" de monstro).
- Testes (porta 3339, todos `pass`, sem erro de página): `v5u_dnd.mjs` (15 conferências: 6 raças pelo criador com
  cliques → fichas com traços, draconato com focinho e sopro, anão 7,5 m + visão 18 m, goblin pequeno; jogadora Drow +
  camisão de malha + escudo + espada longa + arco: +2 Des/+1 Car, CA 17 = 13+2+2, ataques, inventário, boneco com escudo
  e cota, visão 36 m; 12 monstros com ficha; inimigos por ND; exército de 50 goblins: 50 fichas, 1 textura, 0 shader
  novo; p50 9,8 → 9,7 ms, p95 13 → 13,4, máx 15 → 18 ms), `v5u_ui.mjs` (menu do chão → aba Monstros, ficha do dragão,
  sorteio com XP, DragEvent real soltando 5 kobolds em cunha com ficha, regra nos ajustes, biblioteca com preço,
  jogadora recusada e sem a aba), `v5u_paint.mjs`/`v5u_faces.mjs`/`v5u_art.mjs` (grades de raças, retratos, armas
  novas e os 50 monstros — prints olhados), `v5u_progs.mjs`/`v5u_hitch.mjs` (informativos: programas e maior quadro por
  criação), `smoke.mjs` (pass). Prints em `tools/qa/out/v5u/` (`u_creator_race`, `u_creator_equip_player`,
  `u_races_scene`, `u_player_token`, `u_monsters`, `u_army`, `u_ui_*`, `races_*`, `faces`, `weapons`, `bestiary`).
- Limitações: billboards de monstro têm um lado só (vira espelhando; sem as 8 vistas/animações dos bonecos); o
  centauro é simplificado (barril + patas traseiras pintados atrás; as pernas humanas viram as dianteiras), thri-kreen
  sem os 2 braços extras, plasmoide opaco (recorte de alfa); o padrão de pele é um ladrilho na tela (não segue a malha
  do corpo); magias raciais ficam como texto nos traços; "Pequeno ou Médio" conta como Médio; elmos sem CA (como no
  Livro do Jogador) e com preço estimado; o pagamento sai só das moedas da ficha; o equipamento vai para o inventário da
  FICHA (o inventário do token, pacote I, recebe pela 🧺 biblioteca); personagem criado pelo mestre sem ficha vira ficha
  de NPC ('monstro', regra do G). O 1º token de uma cena vazia compila os shaders do token (núcleo, ~1–1,8 s no Edge
  sem GPU) — vale para qualquer token, não só monstros; depois disso criar 50 monstros não compila nada (maior quadro
  ~80–120 ms no headless). Arte dos monstros é paródia/estilizada (procedural), não as ilustrações oficiais.


## R — Morte e gore (itens 82, 84, 83, 96, 117) — CONCLUÍDO
- **82 morte por cenário — feito.** Quem grava a morte (`actions/death.js`) grava também `token.deathStyle { k, v }` e
  NÃO tira mais o token do móvel quando ele está sentado/deitado. Cenários: `sit` (cadeira/banco/sofá: tranco e morre
  sentado, cabeça tombada para a frente `dead_sit` ou jogada para trás `dead_sit_back`, braços pendurados), `bed`
  (fica na cama), `drive` (motorista sobre o volante), `seat` (passageiro/montaria tombado no banco), `water` (boia de
  bruços, balançando na superfície), `prone` (golpe pelas costas: cai de bruços, vista de costas) e `back` (de costas;
  variante braços abertos). Boneco/PNG: animações novas em `characters/goreAnims.js` (`death_sit`, `dead_sit*`,
  `death_drive`, `dead_drive`, `death_seat`, `dead_seat`, `dead_prone`, `dead_water`, `dead_sprawl`), escolhidas por
  `app.deathAnims(view)` no ramo "morto" de `dollMedia`/`puppetMedia` (`prone` = vista de costas no plano deitado).
  Imagem comum: `app.deathPose` no complemento de poses (`actions/poses.js`: sentado não deita e tomba de lado; cama na
  altura do colchão) e inclinação no banco do veículo. Sem estado gravado (NPC morto por jogador), o cenário é deduzido
  e fica fixo enquanto estiver morto. Sem poça no chão para quem morre dentro do veículo/montaria.
- **84 sangue no sentido do corte — feito.** `gore/spray.js` (`cutDirection`, `planCut`): golpe lateral (destro: a
  lâmina passa da direita para a esquerda de quem bate) → rastro pelo chão para aquele lado; estocada/tiro → atrás do
  alvo; de cima → à frente; corte explícito (`cut`) nas execuções e no desmembramento. O rastro sobe no tampo de mesas
  do caminho, respinga na face de objetos altos e termina na **parede mais próxima** (respingo + escorrido + gotas na
  base); o jato de gotas voa exatamente até as manchas. `applyHit` passa o estilo do golpe (`style`, `atk`) no efeito de
  impacto. **Quantidade do mestre**: aba 💥 → "Quantidade de sangue nos golpes" 0–3 (`cfg.gore.level`; 0 = sem
  sangue — cliente não pede e o servidor recusa `gore.hit/add/pool`). Camada: teto 520 → **1400** manchas; ao encher, o
  servidor **funde** as manchas de sangue antigas no chão (células de 0,9 m → uma poça maior com a idade da mais velha) em
  vez de apagar (`compactDecals` em `server/mods/destruction.js`); limites por mensagem 24 → 48 e 120 → 260 por 4 s.
- **83 ragdoll leve — feito.** `gore/death.js`: a morte local (`anim death`) manda `gore.fall { d, s, w }` (direção do
  golpe que matou); todos os clientes simulam o mesmo corpo (gravidade ao longo da rampa pela diferença de alturas,
  atrito estático/cinético μ 0,42, paredes pelos segmentos, cai de bordas de mesa/degrau, gira um pouco, inclina pela
  rampa) por no máximo 3,6 s e congela; rastro de sangue a cada 30 cm e gotas. Quem matou manda `gore.ragdoll`: o
  servidor confere (corpo morto, ≤ 8 m), grava posição/rumo e põe o rastro + **poça em 3 camadas com atraso (cresce)** +
  escorrido para o lado mais baixo. Jorros visuais por ~6 s depois de parar. Desligável (`settings.gore.ragdoll`).
- **96 desmembrar pelo menu — feito.** Botão direito no token (mestre) → 🪓 **Desmembrar (parte e atacante)…**
  (`gore/dismember.js`): parte (braço E/D, **mão E/D** — nova —, perna E/D, cabeça), atacante (lista dos tokens da cena;
  arma branca cortante ou garras/dentes sem arma) e golpe; o atacante avança, golpeia (efeito de golpe sincronizado), o
  membro voa (pacote E), sangue no sentido do corte e jorro do toco (`fx gore.gush`); reação: braço/mão grita e recua,
  perna desaba (`pose lie`), cabeça fica de pé 1,3 s jorrando e morre. Mãos: `LIMBS` ganhou `handL/handR`
  (`destruction/rules.js`; braço perdido cobre a mão), o boneco deixa de pintar a mão e pinta o toco no pulso
  (`characters/painter.js`), imagem comum recorta pela máscara. Opção do mestre **"Jogadores podem desmembrar"**
  (`settings.gore.players`, padrão ligado = comportamento da V4): desligada, o servidor recusa `gore.limb` de jogador.
- **117 GLORY KILL / Poupar / Desmaiar — feito.** `gore/glory.js` + `server/mods/gore.js`. Golpe de arma que zeraria o
  PV (modo ação ou "Atacar este alvo") → `gore.glory.start` antes do dano: o alvo ganha `token.glory` e **não cai**
  (`scenes.isDead` ignora quem está em glory ou desmaiado); quem bateu vê 💀 GLORY KILL · 🏳️ Poupar · 💤 Desmaiar
  (teclas 1/2/3, barra do prazo). `gore.glory.choose` só de quem derrubou (ou do mestre). GLORY: o servidor escolhe a
  coreografia pelo **tamanho** (ficha "tamanho" ou altura do token — pequeno: pisão / chute para longe; médio:
  decapitação / braço + estocada / pernas e cabeça; grande: tendões e cabeça com salto / escalada e estocadas; enorme:
  estripar / golpe na coroa), avisa todos (`fx gore.glory`), arranca os membros nos instantes certos e no fim grava
  morto; todos os clientes tocam a mesma coreografia (investida, salto até a altura da vítima, ajoelhar, arremesso,
  jorros, impact frames, sons novos); câmera cinematográfica (trilho em volta) para quem escolheu (outros ligam em
  Ajustes). Poupar: PV 1 e foge pelo caminho calculado com as paredes. Desmaiar: PV 0, deitado, `ko` (sem sangue; mestre
  "🫁 Acordar"). Prazo esgotado: morte comum. Aba 💥 → "⚔️ Gore em combate": liga/desliga, só jogadores × todos,
  câmera, segundos para escolher (`room.state.settings.gore`, via `room.settings` — só mestre).
- Sons novos no registro do mestre (ns `gore`): jorro, osso quebrando, pisão, golpe de execução, corpo caindo, corpo
  deslizando (`gore/sounds.js`, `sounds/catalog.js`).
- Arquivos novos: `public/js/gore/{config,death,spray,dismember,glory,sounds}.js`, `public/js/mods/gore.js`,
  `public/js/characters/goreAnims.js`, `server/mods/gore.js`, `tools/qa/tests/v5r_{lib,death,spray,ragdoll,dismember,glory,perf}.mjs`,
  `tools/qa/v5/readme_gore.md`. Alterados (trechos pequenos): `actions/death.js` (móvel + deathStyle), `actions/poses.js`
  (3 linhas), `characters/anims.js` (2 linhas), `characters/dollMedia.js` e `characters/import/puppetMedia.js` (ramo morto +
  vista de bruços), `characters/painter.js` (mãos), `destruction/{blood,rules,wounds,ui}.js`, `engine/actionMode.js`
  (estilo no impacto + gancho do glory), `server/mods/destruction.js` (fusão, quantidade 0, limites), `sounds/catalog.js`.
- Testes (porta 3338, todos `pass`, sem erro de página no mestre nem na jogadora): `tests/v5r_death.mjs` (cadeira com
  boneco e imagem, motorista e carona no carro, golpe pelas costas/pela frente; jogadora que entra depois vê as mesmas
  animações), `v5r_spray.mjs` (golpe lateral de espada: rastro até a parede N passando pelo tampo da mesa; corte para a
  direita até a parede S; quantidade 3 > 1; quantidade 0 = nenhum decalque e servidor recusa; jogadora vê a mesma
  camada; malha instanciada = lista), `v5r_ragdoll.mjs` (rampa de 29°: desliza ~5 m, rastro na rampa, 3 poças com
  atraso; no plano ~0,8 m; jogadora vê na mesma posição ≤ 1 cm), `v5r_dismember.mjs` (menu do mestre + diálogo pelo
  botão; Orc com machado arranca braço e cabeça — morre; lobo sem arma arranca a mão com as garras; perna → deitado;
  jogadora recusada com a opção desligada, aceita ligada), `v5r_glory.mjs` (goblin pequeno e ogro grande com glory kill —
  membros arrancados, salto do atacante até 1,85 m —, poupar: 1 PV e fugiu 7 m, desmaiar pela tecla 3: ko, deitado,
  PV 0, sem sangue; prazo esgotado → morto; jogadora não grava `ko`), `v5r_perf.mjs`, `smoke.mjs` (pass).
  Prints em `out/v5r/`: `r-death-chair-side/front.png`, `r-death-car-side/front.png`, `r-death-floor.png`,
  `r-spray-top/wall/right.png`, `r-rag-ramp-1/2/3.png`, `r-dism-arm/head/after.png`, `r-glory-choice.png`,
  `r-glory-small-player/gm.png`, `r-glory-large.png`, `r-glory-end.png`.
- Desempenho (`v5r_perf.mjs`; máquina dividida com os testes de outros pacotes): **alta** — parado p50 7,0 / p95 7,9 ms;
  luta de 60 golpes com 3 mortes (ragdoll) p50 7,0 / p95 8,1 (máx. 30,9); depois 7,0 / 7,4; A/B na mesma execução sem
  sangue × com sangue 6,9/7,7 × 7,0/8,8 e 7,0/8,1 × 6,9/7,7 (ruído); **0 programas de shader** novos no 1º golpe e na
  luta. **Ultra** (máquina carregada: parado já com p95 27,9): sem sangue × com sangue 20,7/36,8 × 18,1/33,2 e
  11,7/23,2 × 16,7/29,1 — sem custo mensurável; 0 programas durante a luta. Camada cheia: 1600 manchas injetadas →
  1078–1117 (≈220 fundidas), nunca passa de 1400; refazer a camada inteira 0,05 ms e as manchas novas atualizam só as
  próprias instâncias (`destruction/decals.js`, incremental). Gotas do jato entram nos moldes recompilados (`warm.js`).
- README: rascunho em `tools/qa/v5/readme_gore.md`.
- Limitações: o rastro e a poça são decalques horizontais (numa rampa/telhado ficam parcialmente escondidos); o lado do
  corte lateral segue a animação (destro, direita → esquerda de quem bate) — a "direita" pedida aparece nas execuções/no
  desmembramento (corte explícito) e não há golpe de revés no modo ação; o ragdoll é um corpo só (sem membros soltos), e
  cada cliente simula o seu (a posição gravada por quem matou corrige no fim); mão perdida no personagem de PNG só
  ganha o toco (sem esconder a mão, que não tem peça própria no modelo); boneco pintado/PNG mantêm a altura do corpo da
  receita (o "ogro" grande é grande na coreografia, não no desenho); glory kill depois de uma troca de qualidade para
  "ultra" no meio do jogo: o 1º golpe compila ~21 programas de VFX/ambiente do núcleo (com a qualidade escolhida no
  carregamento: 0); fugir (poupar) não usa busca de caminho (linha reta desviando de paredes); sem glory kill para
  magias/explosivos (só armas que passam pelo `applyHit`).

## Q1 — Banheiro, necessidades fisiológicas, nojo e higiene (itens 70, 71, 72, 73, 74, 75, 76, 77, 86) — CONCLUÍDO
- **70 bexiga/intestino — feito.** Barras 💦 Bexiga e 💩 Intestino (`registerNeed` do N, `bathroom/model.js`). Beber/comer
  vira "pendente" (`api.needs.onConsume`) que escoa em tempo real para a barra (mais pendente = sobe mais rápido; 90 s
  reais ~63%, mestre muda) e também no relógio de jogo (`tick`). Slider por comida/bebida (✏️ Editar → 🍖 Nutrição:
  "Enche a bexiga/intestino", padrão pelo que sacia — `needs/nutrition.js fillOf`). ≥ 1%: T urinar / M evacuar
  (atalhos configuráveis), botões na HUD, botão direito no chão ("Urinar aqui": masculino para a meio metro e o jato
  vai até o ponto; feminino/nº 2 vai até o lugar e agacha) e no vaso (masculino em pé na frente, feminino e nº 2
  sentados; "os dois" alivia ambas). Poça amarela/pilha proporcional à % (1% pequena → 100% grande); no vaso fica na
  água (amarela/suja) até a descarga; vaso entupido transborda. ≥ 90%: animação "apertado" (pernas juntas com
  pulinhos + mãos segurando: códigos novos `X`/`P` em `conditionAnims`), ×0,6 em 3ª pessoa, chance de acidente por
  minuto → notificação SÓ para o dono (`bath.urge`): 😣 Segurar (+1%/min real; em 100% faz na roupa: poça embaixo +
  🦨 sujo) ou 💦 Fazer aqui; sem resposta segura; NPC segura sozinho. Fedor com raio proporcional (poças, pilhas,
  vômito, vaso sem descarga, gente imunda/suja) → 🤢 Nojo (mais rápido perto; o próprio não conta; máscara do
  inventário/do boneco anula; prompt "🤏 Tapar o nariz" no canto esquerdo — mão no nariz, ×0,25; Constituição/Vigor
  resistem) → 65% enjoado → 100% vomita (animação, poça verde) e TODOS os atributos −1 por 10 min reais (efeito
  `source: 'bath'` com `changes` na ficha; volta sozinho). Sexo da animação: base do boneco/ficha ou o mestre escolhe.
  Todo token (NPC também) nasce com as barras (desliga em Ajustes). Mestre controla tudo (Ajustes → 🚽, janela por
  token com sliders e ações na hora).
- **71/72 descarga e itens no vaso — feito.** Painel do vaso (duplo clique/E/botão direito): descarga, jogar item da
  mochila (servidor tira do inventário), tirar os itens (dá nojo); som e redemoinho.
- **73/74 tamanho entope — feito.** `itemSize`: padrão por tipo e por nome (papel/moeda ~0, chave/comida pequenos, livro
  0,55, espada/armadura/roupa grandes, ≥ 1 entope sozinho); o mestre muda por item (✏️ Editar → 📏 Tamanho) e por tipo
  (📏 Tamanho dos itens por tipo). Pequenos acumulam aos poucos (resíduo).
- **75 inundação — feito.** Entupido + descarga → `bath.leak` → a água cresce (m² por descarga) e se espalha pela grade
  de ar do pacote O (`temperature/space.js`: paredes e portas fechadas seguram) — células mais próximas pelo caminho
  primeiro; camada `filth.floods[vasoId]` (bits base64); 1 malha por vaso com alfa nos vértices (borda suave), material
  único aquecido; quem pisa fica molhado/respinga (`app.water.puddleAt` envolvido); seca sozinha (15 min) ou o mestre
  seca. Medido: porta fechada 4 → 12 m² só dentro do banheiro (cheio); porta aberta → 20 m² saindo pela porta.
- **76 desentupidor — feito.** Item na biblioteca (`data.plunger`); sem ele o servidor recusa; cada uso baixa 25–50% e
  "empurra" os itens (×0,6); animação de bombear.
- **77 vaso destruído — feito.** Qualquer `wreck` (dano/explosão do pacote de destruição) → jato contínuo para cima
  (partículas + loop "jato") e a água se espalha até o mestre **fechar o registro** ou **consertar** (`repairEntity`).
- **86 chuveiro/sujeira — feito.** 🧼 Sujeira sobe com o tempo, correndo, em combate e no calor (barra 🥵/temperatura
  sentida do O); ≥ 70% fede (nojo de quem está perto). Chuveiro/banheira: abrir/fechar a água, "🧼 Tomar banho" (entra no
  box), água caindo, animação de banho (esfrega cabeça/corpo, olhos fechados), limpa 12/s e tira o "sujo"; rio/lago/mar
  com profundidade: o cliente do dono avisa (`bath.wash`) e o servidor confere a área.
- Sons (8 ids no catálogo editável do H, categoria 🚽): descarga, entupido, desentupidor, plop, vômito, xixi (loop),
  chuveiro (loop), jato (loop) — sintetizados, prévias em `app.sfxPreviews`. Itens: desentupidor, papel higiênico,
  máscaras (cirúrgica, de gás, de pano 60%, de bico) com valores.
- Segurança: jogador não escreve `bath`/`needs`/camada `filth`/props (guarda + chaves do token); `bath.cfg/toilet/token/
  clean` e `needs.set` só mestre; ações do dono checam posse, morto, distância (vaso 1,6 m, chão 2,4 m) e ≥ 1%.
- Desempenho: tudo no servidor 1×/s; fedor com grade espacial (células 6 m) acima de 24 fontes — 100 tokens × 177
  fontes = 0,15 ms/tick sem grade; inundação recalcula só quando a área muda ≥ 0,5 m² ou portas/paredes mudam
  (≤ 1×/1,5 s). Cliente: 2 InstancedMesh (poças, pilhas) + 1 Points (partículas, atributos de cor/tamanho só sobem
  quando nasce partícula) + 1 malha por inundação; tudo criado e aquecido (`warmObject`) na instalação.
- Arquivos novos: public/js/bathroom/{model,render,ui,sounds}.js, public/js/mods/bathroom.js,
  public/js/characters/bathAnims.js, server/mods/bathroom.js, tools/qa/tests/v5q_{lib,bladder,disgust,toilet,ui,
  visual}.mjs, tools/qa/v5/readme_bathroom.md. Alterados (pequeno): needs/nutrition.js (`fillOf`, campos bladder/bowel),
  needs/ui.js (sliders no editor de nutrição), needs/states.js (squirm/crotch/nose), needs/client.js (1 condição: não
  toca ânsia por cima da ação), characters/conditionAnims.js (códigos X/P/N), characters/anims.js (import + chamada),
  sounds/catalog.js (categoria + 8 ids), items/library.js (6 itens), docs/ARCHITECTURE.md (linha V5).
- Testes (porta 3337, todos `pass`, sem erro de página): `v5q_bladder` (2 águas sobem 26 × 13 de 1 água em 2,6 s;
  menu do botão direito com clique real → poça 0,55 no ponto; 10% → 0,1 e 90% → 0,9; vaso: `pee_stand` masculino,
  feminina sentada, bacia com xixi/cocô, nenhuma poça no chão; descarga; 93% → `idle~X_P_` e ×0,70; notificação só na
  jogadora → Segurar → acidente na roupa; Fazer aqui → `poo_squat` e pilha 0,95; 12 tentativas pelo console recusadas),
  `v5q_disgust` (máscara 0 × 27 sem; prompt do nariz com clique → 1,35/s × 5,4/s; vômito → AGI/FOR/INT/PRE/VIG −1 e
  voltam; Vigor 4 × 1: 21 × 33; sujeira 97 → vizinho 11; correr suja; chuveiro 97 → 1,1 com `shower` e loop do
  chuveiro; lago 80 → 38; fora da água recusado), `v5q_toilet` (moeda passa; espada entope; água só no banheiro com a
  porta fechada e passa com ela aberta; desentupidor; tamanhos por tipo/item; jato do vaso destruído, registro, conserto,
  secar), `v5q_ui` (Ajustes digitando, tamanhos por tipo, menu do token → janela com sliders/sexo, slider de
  entupimento, editores de item/nutrição, biblioteca, sons), `v5q_visual` (prints das animações), `smoke.mjs` (pass,
  51 fps). Prints em `out/v5q/` (q-pee-*, q-toilet-*, q-urge-player, q-urgent, q-accident, q-poo-squat, q-pile,
  q-nose-*, q-vomit, q-shower, q-flood-closed/open/close, q-geyser, q-plunge, q-ui-*, q-v-*).
- Limitações: o fedor é um raio (não para em paredes); a inundação é uma lâmina rasa por células de 0,5 m (borda em
  degraus), só no andar do vaso; o banho em água grande depende do cliente do dono avisar (o servidor confere a área por
  alto); pendente e notificações em andamento ficam em memória (reinício do servidor zera); token de imagem comum só
  agacha/inclina (poses completas no boneco/PNG); sentado no vaso usa a pose de sentar do móvel; itens dentro do vaso
  não são desenhados (só listados; a água muda de cor/sobe quando entope); a mão de "tapar o nariz" cobre nariz e boca;
  visto de frente o jato do xixi aparece como um fio amarelo (estilizado, roupa no corpo).

## W — Criador de monstros de terror (item 115) — CONCLUÍDO
- **Feito.** Aba **🧟 Terror** (só mestre; `extraPanels gm`) + criador próprio `horror/creator.js` (separado do criador de
  personagens): prévia pintada no worker (os mesmos quadros do token), 8 lados, parado/andar/correr/grito/espasmo/ataque com
  som; abas Corpo, Partes, Arma, Pele, Movimento, Sons, Ficha, Presets; 🎲 aleatório (simples ↔ bizarro), 💾 salvar na
  mesa (`horror.save`), ✅ criar no mapa (vários) e 📍; arrastar do painel para o mapa (`application/x-vtt-horror`); menu do
  chão "🧟 Monstro de terror aqui…"; menu do monstro 😱 Gritar · 🌀 Espasmo · 🔄 Girar a cabeça · ✏️ Editar.
- Monstro = boneco 2,5D (`media 'doll'`, `recipe.horror` normalizado em `catalog.normalize`): mesmo material/shader dos
  tokens, quadros nos workers e **compartilhados por projeto**. Pintor `characters/paint/horror.js` (ganchos pequenos no
  `painter.js`): corpos sem pernas humanas (aracnídeo com 8 patas que andam, cauda de serpente que enrola e se divide por
  profundidade, massa de carne com olhos/bocas, mortalha de fantasma), 2/4/6 braços (cinemática do rig), garras,
  tentáculos, asas rasgadas/de osso, espinhos; cabeças (sem cabeça, elmo de sino e de cunha em poliedro 3D com ferrugem,
  gaiola, caixa, saco, cacho de olhos, 3 mandíbulas, duas cabeças, caveira, sem rosto, pescoço comprido); olhos (vazios
  escorrendo, demais, ciclope, costurados), bocas (rasgada orelha a orelha, mandíbula deslocada, costurada, na barriga);
  costelas expostas, costuras, avental, sangue; materiais por ladrilho (podre, queimada em brasa, retalhos, mofo, veias);
  arma gigante (cutelo, lâmina enorme, marreta, gancho) **arrastada com a ponta no chão**; correntes com ganchos. Pintado a
  88% do quadro (`HX_ZOOM`; a receita compensa a altura) — sobra espaço para elmo, patas e poses largas.
- Animações `characters/horrorAnims.js` (registradas em `anims.js`, trocadas no `dollMedia` por `horrorAnimFor`): espasmos,
  balanço, **cabeça girando 360°**, imóvel; andar quebrado (perna arrastando), pesado, **rastejar** e **aranha humana** (IK
  real das mãos/pés pelo `rig.solve`), corrida frenética, **de quatro** (galope), investida; corpos sem pernas (aranha,
  serpente, massa, flutuar); grito (de pé e de quatro), espasmo, bote, golpe esmagador. Expressões `hx_scream/hx_grin/hx_blank`.
- Sons `horror/sounds.js`: 19 sínteses renderizadas 1× (OfflineAudioContext/`playRendered`, cadeia 3D do motor),
  registradas no 🔊 Sons (`terror.*`, categoria nova); por monstro 6 espaços (passos, arrasto, rosnado, grito, respiração,
  ambiente): automático / nenhum / síntese / outro som do jogo / áudio da mesa / **arquivo importado**, volume e tom. No
  mapa (complemento de token): pisada + arrasto a cada passada, respiração/rosnado/ambiente parado, grito ao disparar a
  correr e no "Gritar". Fantasma: translucidez pelo uniform `tokGhost` (sem shader novo), tremulando.
- Servidor `server/mods/horror.js`: `horror.list/save/delete` (mestre), guarda de mensagens (jogador recusado em `horror.*`,
  `entity.create` com monstro, `entity.update`/`actor.update` que tragam `horror`), provedor de ficha (D&D: bloco de monstro
  pelo `monsterData` — CA, PV, ataques das partes, Presença Aterrorizante, Grito Horrendo; outros sistemas: criatura com
  ataques/traços nas notas; "Rolar de novo" pelo `monstroId 'terror:…'`). `horror` no `importRoom`.
- Arquivos novos: `public/js/horror/{spec,sounds,creator}.js`, `public/js/characters/paint/horror.js`,
  `public/js/characters/horrorAnims.js`, `public/js/mods/horror.js`, `server/mods/horror.js`,
  `tools/qa/tests/v5w_{lib,paint,ui,sound,perf}.mjs`, `tools/qa/v5/readme_horror.md`. Alterados (trechos pequenos):
  `characters/{catalog,rig,painter,anims,dollMedia}.js`, `characters/paint/head.js` (1 linha: `S.noFace`),
  `sounds/catalog.js` (categoria + 19 ids), `server/rooms.js` (1 palavra).
- Testes (porta 3342, todos `pass`, sem erro de página): `v5w_ui.mjs` (15 conferências: 3 monstros montados com cliques no
  criador — gigante de elmo de cunha/4 braços/cutelo/2 correntes/queimado, aracnídeo de olhos demais/presas/3 tentáculos,
  fantasma de órbitas vazias/mandíbula deslocada/cabelo no rosto —, andando com hx_heavy/hx_spider/hx_float, ficha D&D de
  monstro, Gritar, desmembrar braço+cabeça, 15 presets pintados, 🎲 aleatório, jogadora sem a aba e recusada em
  horror.save/list, criar token de monstro e trocar a mídia do próprio token), `v5w_sound.mjs` (19 sínteses com RMS > 0;
  espaços automáticos; WAV 1 kHz importado pelo 📁 do criador → ▶ e grito no mapa a 1002 Hz (antes 129 Hz); "outro som do
  jogo"; 🔊 Sons `terror.growl` → arquivo; Açougueiro andando: 5 pisadas + 5 correntes, parado 0), `v5w_perf.mjs` (10
  monstros: 0 programas de shader novos ao criar e correndo; pior quadro ao criar 28 ms; parado p50 6,9/p95 7,4 ms; 10
  andando/correndo p50 6,9–7,0 / p95 8,1–9,4 / máx 15–20 ms; 0 quadros pintados na thread principal; ~11–13 ms por quadro
  no worker), `v5w_paint.mjs` (grades presets × vistas × animações — olhadas), `smoke.mjs` (pass). Prints em `out/v5w/`:
  `w_panel`, `w_creator_1/_1_walk/_2/_3_scream`, `w_three_front/side/walking`, `w_ghost_scream`, `w_presets`,
  `w_dismembered`, `w_chain_drag`, `w_sounds_tab`, `w_perf_running`, `w_grid_*`.
- Limitações: é pintura 2,5D (billboard de 8 lados), não modelo 3D; as partes extras não têm colisão/alvo próprio
  (desmembrar arranca os membros principais; braços extras ficam); braços extras sempre atrás do tronco; o rastejante usa
  o corpo humano de quatro (não é quadrúpede de verdade); a aranha/serpente/massa escondem as pernas humanas (desmembrar
  perna não muda o desenho); a placa do nome fica ~10% mais alta (efeito do `HX_ZOOM`); arma do 🗡️ Arsenal equipada no
  monstro não acompanha o zoom; sons de passos são por passada estimada (não pelo quadro exato do pé); a translucidez do
  fantasma é pontilhada (uniform do token) e fica "granulada" de perto; o grito/rosnado tocam em cada cliente pela
  animação sincronizada, mas respiração/rosnado parado são aleatórios por cliente; ND automático é uma estimativa.

## S — Água com corpo, mundo aquático e natação (itens 11 — parte da água — e 12) — CONCLUÍDO
- 11 (água "ao redor" reta como a estrada): a opção "Mar" do gerador era um retângulo gigante → costa reta cortando o mapa.
  Agora a ilha tem a forma **orgânica** (shader + espelho JS em `engine/water.js`: "ovo" com meias-larguras por lado e
  baías/cabos pelo ângulo, só para fora do construído): "Mar (costa curva de um lado)" contorna os cantos do mapa,
  "Mar em volta (ilha, costa irregular)" e a nova "Lagoa clara em volta"; areia ao longo da costa achada por bisseção.
  Os rótulos/opção nova entram na lista `WATER_KINDS` do construtor em tempo de execução (mods/water.js; o arquivo do T1
  não foi editado). Janela da água: ilha "Orgânica".
- 11/12 (corpo, ver dentro, esticar, mundo aquático): **chão recortado** sob a água funda — `engine/waterHoles.js` +
  `water/holes.js` desenham o contorno de cada água (encolhido 12 cm) numa textura vista de cima (R recorte, G nível) e
  o terreno (blocos + avental + sombra com `customDepthMaterial`), o chão padrão, o mapa de fundo e a grade descartam o
  que está abaixo do nível ali (só uniform/textura; programa patchado na instalação). A bacia real (basin.js: fundo,
  paredes, plantas, troncos) passa a ser vista de cima e de lado; a superfície (`uSeeThrough`) não pinta mais o leito
  virtual opaco. Grama do terreno não nasce no recorte. **Corpo d'água** (`water/body.js`): paredes transparentes do
  nível até o "chão em volta" (`groundY`), topo seguindo as MESMAS ondas, menisco, absorção pela espessura (saída
  analítica caixa/elipse + profundidade da cena), fundo próprio se a água flutuar; uniforms da superfície compartilhados.
  **Alças do mestre**: água selecionada → caixa do volume + ▲ topo / ▼ fundo arrastáveis (grava `groundY`). Água
  rebaixada (nível abaixo do chão) ganha barranco. **Peixes** em cardumes (InstancedMesh, posição na CPU pelo relógio
  das ondas: iguais em todos; rabo no shader). Face de baixo da superfície vista de FORA (pela parede) translúcida
  (`uCamOut`). Ferramenta 🌊 da esquerda cria água com 1,6 m de fundo; botão direito → "🧊 Criar volume de água aqui".
  Água avançada: "Chão em volta", "Ver o fundo real", "Paredes d'água", "Peixes".
- 11 (plataforma/puxar a água para baixo): pincel 🖌️ → "🧱 Plataforma / fosso" (altura fixa, borda íngreme; Shift ou
  altura negativa cava); se a altura passa da faixa, `resampleTerrain` ganhou `maxHeight` (reescreve as alturas na
  faixa nova SEM mudar o relevo em metros) — testado 2 m → faixa 6 m: platô 2,00 → 2,01, fosso −0,60 → −0,61.
- 12 (natação, fôlego, perícia): `water/breath.js` (puro, cliente+servidor) registra a barra **🫁 Fôlego**
  (`registerNeed`, hud 'warn', limiares "Prendendo a respiração / Ficando sem ar / Afogando") e define `token.swim`
  (0..100, só mestre; sem valor = Atletismo da ficha no cliente, 50 no servidor) → velocidade 0,45×–1,55×, ar 15–120 s,
  quem nada mal afunda; `token.dive` (dono) = mergulho sincronizado. `server/mods/swim.js`: fôlego em TEMPO REAL 1×/s
  pela altura da cabeça vs. águas da cena (importa `waterInfo` do cliente), equipamento do inventário (cilindro, snorkel,
  máscara — itens prontos novos em items/catalog.js), afogamento pela regra da mesa (`water.swim.cfg`, requireGM:
  perde N PV a cada X s / cai a 0 / só avisa), `water.swim.set` (requireGM). Cliente: 3ª pessoa Ctrl/Espaço com perícia,
  posição gravada a cada 0,7 s também subindo/afundando, tabuleiro "🤿 Mergulhar 1 m / ⬆️ Subir", janela do mestre
  "🏊 Natação…", ⚙️ Ajustes → "Natação, fôlego e afogamento", máscara reduz a névoa submersa.
- Arquivos: novos `engine/waterHoles.js`, `water/{holes,body,breath,swimUI}.js`, `server/mods/swim.js`; alterados
  `engine/water.js`, `engine/terrain.js` (recorte, sombra, grama, pincel, maxHeight), `engine/entities/miscViews.js`
  (só WaterView), `engine/interaction.js` (1 linha: água da ferramenta 🌊), `water/{basin,swim,underwater,decorate,ui}.js`,
  `mods/water.js`, `items/catalog.js` (3 itens). Testes `tools/qa/tests/v5s_*.mjs` (+ `v5s_lib`, `v5s_probe`).
- Testes (porta 3340): v5s_body (chão padrão e terreno, alta e ultra: recorte, paredes, peixes, alças) `pass`;
  v5s_swim (mestre + jogadora: boiar, "não sabe nadar" afunda e perde fôlego 100→44–54 em 6 s × "nada bem" mergulhado
  100→94; sobe e volta a 100; fôlego 0 → −2 PV a cada 3 s; jogadora vê o nado; 3ª pessoa Ctrl desce 2 m, mestre vê
  `dive` e a posição, fôlego cai, Espaço sobe e recupera) `pass`; v5s_platform (platô, fosso, faixa ampliada mantendo
  o relevo, água na plataforma e no fosso, alça ▲ arrastada com o MOUSE: topo 1,5→2,65 m com o fundo parado) `pass`;
  v5s_base (gerador: mar/ilha/lagoa/rio, prints de cima e de lado) sem erros; smoke `pass` (1ª rodada estourou o prazo
  de geração com a máquina carregada; 2ª passou).
- Desempenho (A/B no mesmo trecho, alternando em blocos — "antes" = recursos do S desligados por uniform/visibilidade,
  não o código V4; lago 30×22 m numa vila): GPU alta cima 4,47→5,22 (+0,75 ms), de lado 8,14→9,11 (+0,97), submersa
  7,53→7,57; ultra 12,23→12,58 (+0,35), 20,86→22,65 (+1,79), 25,49→26,34 (+0,85); CPU ≤ +0,7 ms. Travadas
  (tests/v5s_perf.mjs, ONLYHITCH=1 só elas): entrar na água, mergulhar o token, câmera entra/sai d'água, criar volume,
  selecionar água → 0 programas novos em alta e ultra (as alças eram 1 programa na 1ª seleção em ultra: agora
  pré-compiladas desenhando 3 quadros minúsculas).
- Limitações: oceano infinito (mar/ilha/lagoa em volta) sem recorte do chão (fundo pelo shader; vida só debaixo
  d'água); espessura das paredes de lago redondo pela elipse; recorte é uma textura (até 2048 px: rio de 300 m ≈ 15 cm
  por pixel) e corta tudo que é chão abaixo do nível no contorno (pisos-objeto continuam); o cilindro não esvazia;
  perícia pela ficha só no cliente; terreno segue com 256 degraus de altura; penhascos do platô usam a textura de
  cima esticada. Observado em ultra com a máquina dividida: 1 pico de ~140 ms ao a câmera ENTRAR na água (sem
  programa novo; não reproduziu na 2ª rodada nem em alta — o efeito submerso é da V4). Para o coordenador: o
  `_hideUntilWarm` do T1 (sceneManager, camada 29) segura águas novas por até 12 s numa vila — o recorte do chão espera
  a água aparecer (senão mostraria o céu pelo buraco).

## V1 — Modo de edição universal do mestre (itens 48, 49, 22) — CONCLUÍDO
- **48/49 Modo Criativo (🛠️, F4 ou botão da barra; só mestre).** `mods/creative.js` (ferramenta `creative` com
  `selectGizmo`) + `server/mods/creative.js` (`creative.mode`: servidor confirma a entrada com requireGM e avisa os outros
  mestres; criar/alterar/apagar continuam recusados para jogadores pelo núcleo). Clique seleciona QUALQUER coisa
  (objetos, paredes/pisos/telhados/portas/janelas geradas, árvores e arbustos da floresta instanciada — são props com alvo
  de clique —, luzes, sons, zonas, emissores, água, tokens, veículos); clique no chão = terreno/grama; Shift soma;
  Ctrl+clique = construção inteira (groupId); arrastar no vazio = caixa. Arrastar com o botão esquerdo move (plano,
  encaixe de ½ célula, Shift livre, Alt = altura, "assentar" na superfície do lugar novo para ≤ 20 objetos apoiados;
  companheiros acompanham), alças das pontas de parede/porta/janela, gizmo G/R/B, `,` `.` giram, `[` `]` tamanho,
  PgUp/PgDn altura (parede: pontas/comprimento/base; token: facing/tamanho+colisor; luz: alvo/alcance; zonas/água:
  size), Del, Ctrl+D, Ctrl+C/X/V, Ctrl+Z/Y (arrasto de grupo e lote = 1 passo), H. Caixas amarelas da seleção numa só
  LineSegments (≤ 200). Barra de baixo estilo The Sims: ferramentas + catálogo 📦 Objetos · 🌳 Natureza · 🧱 Construção
  (ferramentas do núcleo e de módulos: parede, porta, janela, zona, reverb, água, rio, casa, sinal, spray, pincel; volta
  ao modo no Esc) · 💡 Luz/som/efeitos · 🎒 Itens (G) · 👹 Monstros D&D (U) · 🧟 Terror (W) · ♟️ Personagens, com busca e
  filtros; clicar-e-colocar (Shift: vários) ou arrastar para o mapa (mesmos MIME dos pacotes).
- **Editor (janela móvel)**: 1 selecionado = ações (duplicar, apagar, ocultar, travar, 🏠 construção, 🔁 iguais, focar)
  + ajustes ⟲⟳➖➕⬇⬆ + o formulário do inspetor (`buildInspector`, reaproveitado) + **🧬 Todos os dados** (gerado dos
  dados da entidade, o que os formulários não cobrem; JSON para listas/objetos pequenos). Vários = **edição em lote** dos
  campos em comum (parâmetros primeiro, "(vários)" quando difere), "Só:" por tipo, transformações em grupo. Sem
  seleção = atalhos + **camadas da cena** (terreno, sangue/marcas, spray, sujeira, fogo na vegetação, entulho):
  editar ou limpar (Ctrl+Z desfaz).
- **22 (configurações nos menus do mestre)**: janela 🗺️ Cena = Cena (formulário completo) · Luz e céu · Natureza e
  vento · Terreno e grama (densidade, altura, largura, variação, vento, flores, cor + pincel/área) · Painéis do mestre
  (atalhos para todas as abas de módulos e ⚙️ Ajustes) · Outros dados (todo o resto guardado na cena). Inspetor ganhou
  `app.inspectorFieldProviders` (`ui/creativeFields.js`): **parâmetros de toda primitiva** (espécie/estação/ciclo/frutas
  da árvore com listas, tipo do arbusto, animal da carroça, texto/cor/fonte do letreiro, bandeira, zona de vento…, com
  o padrão do registro), seções 🔥 Fogo (acender/apagar, cozinhar), 🚗 Veículo (PV), 🏠 Construção e terreno. Os selects
  "Interação"/"Forma" mostram o valor de módulo em vez de "Nenhuma/Caixa".
- Núcleo tocado (pequeno): `engine/interaction.js` (1 linha: `selectGizmo` em `_syncSelection`), `ui/inspector.js`
  (`buildInspector` separado de `openInspector`, provedores de campos, padrões/JSON na vista, opções de módulo),
  `ui/panels/scenePanel.js` (exporta `SCENE_FIELDS`). `engine/sceneManager.js` NÃO foi tocado.
- Desempenho: desligado = zero (nenhum gancho de quadro; ouvintes da cena só com o modo ligado — cidade: frameHooks 56,
  updaters 10, ouvintes cena 64 / store 210 iguais antes de entrar e depois de sair). Clique: esferas envolventes em
  cache (preenchidas em fatias ≤ 4 ms; tokens sempre candidatos; sem acerto → pick completo do núcleo) — cidade
  (3487 entidades): **1,07 ms × ~6 ms** do `scenes.pick`, mesmo resultado em 60/60 pontos; passada do mouse ≤ 11×/s;
  arrasto por plano (sem raycast por evento). Arrastar um prédio inteiro (284 peças) na cidade: quadro mediano 46,7 ms
  (p90 65) durante o arrasto × 31 ms parado, sem travada; desfazer volta tudo.
- Testes (porta 3343): `tests/v5v_creative.mjs` (mestre + jogadora, mouse de verdade) — `pass`, 27/27 passos, sem erro de página: entrar (F4); mover objeto, parede gerada, árvore e luz arrastando; Alt = altura; girar/redimensionar os quatro pelos botões do Editor e voltar com `.`/`[`; instância da árvore acompanha; alça da parede; arrastar "barril" do catálogo; clicar "tocha" e clicar no mapa; Del + Ctrl+Z; lote (110 árvores → outono) e desfazer em 1 passo; formulários de token, porta, veículo (+ todos os dados), fogueira, terreno (clique no chão) e cena; jogadora vê as mesmas posições; jogadora: F4/setTool não entram, sem botão, servidor recusa `creative.mode`, update, delete, create e scene.update; sair (Esc) deixa 0 ouvintes;
  `tests/v5v_perf.mjs` (MAP=city/village; informativo, números acima); `v5v_probe.mjs`/`v5v_dbg.mjs` diagnósticos;
  smoke.mjs `pass` (vila 703 entidades, 0 erros de console).
- Limitações: escala de props é uniforme pelos atalhos (eixos separados só pelo gizmo B sem "Proporcional" ou pelo
  formulário); girar/escalar parede mexe nas pontas (porta/janela hospedada não acompanha sozinha — selecione a
  construção ou a parede + vãos); durante o arrasto as janelas fechadas instanciadas (batcher) e as luzes companheiras
  só pulam para o lugar ao soltar; ajustes da CENA não entram no Ctrl+Z (o histórico do store é só de entidades);
  grama/terreno não são "objetos" (editados pelo painel e pelo pincel), folhas no chão/frutas pelo menu da árvore;
  telhado em modo "esconder" (só sombra) não recebe clique; mudar `maxHeight`/área do terreno pelo formulário estica o
  relevo (o 📐 Área reamostra certo).

## T1 — Cidades grandes, formatos e vilas de terror (itens 57, 58, 61) — CONCLUÍDO
- **57 cidade grande — feito.** `build/city.js` substitui o gerador 'city' (registerMapType): quadras com lotes de frente
  para a rua; toda cidade tem hospital, escola, biblioteca, açougue, mercado, shopping, supermercado e restaurante (+ lojas
  menores, farmácia, cafeteria, sorveteria, boate, igreja), casas pequenas, casas grandes, mansões (piscina, grade) e
  prédios; praças com terreno de grama, caminhos, árvores, canteiros, bancos, chafariz/estátua e lago com ponte de madeira
  (`water:bridge`); quintais (caminho, cerca, jardim, carro), estacionamentos, carros de verdade no meio-fio. Grande ≈ 300 m,
  ~40 construções, 4–5 praças (antes 117 m, 9 prédios). NPCs: vendedores dos estabelecimentos + cliente no balcão
  conversando com o vendedor (comprando), gente olhando prateleiras, clientes sentados às mesas (restaurante, praça de
  alimentação, cafeteria) conversando, alunos/professor, médico/pacientes, bibliotecária, fiéis, famílias nas casas
  (sofá, filhos, avós) conversando, gente nos bancos/praças/calçadas; conversas = `social.talk` do pacote K já gravado no
  token; assentos com `furniture` (pacote D); necessidades continuam desligadas. `npc/cityFolk.js` (`dressGenerated(app,
  ents)`) veste TODOS os NPCs gerados antes de criar com um elenco pequeno de receitas por época/sexo/idade (crianças
  baixas, idosos grisalhos, uniformes por papel) — mesma receita = mesmos quadros pintados (121 NPCs → 39 receitas).
- **58 formatos e quantidades — feito.** Cidade: quadriculada, praça central, avenida (canteiro arborizado), cortada por
  rio (orla, pontes nas ruas), em cruz, irregular, em L; quadras de tamanhos variados, vazias da borda saem. Vila
  (`genVillageV5`, substitui 'village'): encruzilhada, ao longo da estrada, em volta da praça, à beira do rio (ponte),
  espalhada, murada; praça com poço e feira (feirante + freguês conversando). Os mesmos estabelecimentos na versão
  medieval (casa de cura, escola do mosteiro, taverna, empório, mercado coberto, casarão), adaptados ao tamanho. Diálogo:
  "🏢 Quantas construções" (19 tipos na cidade, 13 na vila; vazio = automático, o sugerido aparece apagado; ↺ tudo
  automático), o mapa cresce para caber; a prévia mostra "colocadas/pedidas · NPCs".
- **61 terror — feito.** Tipos novos em 🩸 Terror: **🏚️ Vila assombrada** e **🌆 Cidade fantasma** (mesmos formatos e
  contadores): construções decadentes por destino (ruína com sujeira/destruição/sangue/monstro, abandonada, só escura —
  `horrorDecor.decorate`), igreja, cemitério (grade de ferro, lápides, covas, mausoléu com sarcófago e velas, árvores
  mortas, coveiro), catacumbas = masmorra inteira (genDungeon) cercada por muro; na vila também círculo ritual com
  encapuzados, árvore dos enforcados, vala comum, praça da tortura com carrasco, poço dos ossos; carros abandonados sem
  gasolina; noite, névoa rasteira, `mood`/`grade` de terror.
- **Desempenho (inclui os 2 pedidos do coordenador).** Antes (cidade grande antiga, 827 objetos, qualidade alta): criar
  12,1 s, pior quadro 1,4 s; quadro 35/25/22 ms (geral/meio/rua). Cidade grande nova (4.728 objetos, 196 NPCs) SEM as
  correções: criar 163 s, pior quadro 11–31 s (~13 ms por objeto, O(N²)). Correções no núcleo (`engine/sceneManager.js`):
  (1) `warmObject` não recompila pares material/variante já prontos (cache por estado de sombras/luzes) e `_shadowKinds`
  vale 250 ms; (2) compila contra uma "cena" só com as luzes (`_lightProxy`) — o compile do three varria a cena inteira a
  cada lote; (3) fila de compilação curta (`_compileGate`: 2 lotes por vez) — antes o 1º shader usado sem pré-aquecer
  (névoa, céu, sombra) esperava a fila INTEIRA; (4) `_hideUntilWarm`: paredes, portas, janelas, terreno, água, partículas,
  notas e malhas instanciadas novas (NÃO tokens, NÃO objetos — esses já esperavam o próprio aquecimento, NÃO luzes de
  verdade) ficam fora do desenho (camada) até o shader ficar pronto, passam na frente da fila e no máximo **2,5 s**
  (aparecem mesmo se o aquecimento falhar); o que já está compilado aparece no microtask seguinte; (5) `viewsOf`: a lista
  do tipo cresce no lugar (não é refeita a cada objeto criado). `engine/vision.js`: os 2 shaders da névoa compilam com um
  desenho real na abertura do app. `mods/power.js`: o ronco do gerador varria a cena uma vez por quadro de disjuntores
  (agora 1 passada). LOD novo (`mods/cityLod.js`): o interior de cada construção com telhado (móveis, pisos, paredes e
  portas internas, NPCs — que também param o tick via `view._lodSleep`) sai do grafo da cena (luzes/partículas/tokens só
  mudam de camada) com a câmera a > 26 m; objetos pequenos soltos somem a > 110 m; telhado oculto, token
  seguido/selecionado/de jogador dentro ou câmera perto mostram tudo; o raycaster ignora a camada 30.
  Depois (cidade grande nova, alta): criar 8,9–44,7 s (máquina dividida com os testes dos outros pacotes), pior quadro
  2,2–2,9 s, tudo visível ~23 s depois de criar (os objetos surgem aos poucos, sem tela parada); quadro geral 42,8 ms (LOD
  desligado × ligado no mesmo instante: 182,5 → 41,5 ms; desenhos 10.468 → 2.088; GPU 73 → 20 ms), meio 35,8 ms, rua
  38,5 ms; ultra 48,5/28,7/32,5 ms; tick dos 196 NPCs 0,9–1,1 ms/quadro. Geração (dados): 40–120 ms em Node, 90–350 ms
  no navegador. Entrada da jogadora numa vila pequena (`tests/joinprof.mjs`): antes 50–62 s (`onFirstUse` 29–48 s);
  depois 5,7 / 7,0 / 6,8 s (`onFirstUse` 1,1–3,8 s; `viewsOf` saiu do topo); uma rodada com a máquina sobrecarregada (GC
  7 s, getContext 6 s) deu 56 s. Vila pequena: tudo visível ~7 s depois de criada.
- Arquivos novos: `public/js/build/city.js`, `public/js/npc/cityFolk.js`, `public/js/mods/cityLod.js`,
  `tools/qa/v5/readme_cities.md`, `tools/qa/tests/v5t_*.mjs`. Alterados (pequeno): `build/establishments.js` (`o.place`
  → `assemblePlaced`: só a construção, já no lugar), `engine/generators.js` (`offsetEntities` leva `social.p/c` e
  `furniture.stand` — também conserta dançarinos da boate gerados "na cena atual"), `ui/generatorDialog.js` (import,
  contadores, prévia, NPCs vestidos antes de criar), `engine/sceneManager.js`, `engine/vision.js`, `mods/power.js`.
  APIs estáveis para o T2: `registerMapType`, exports de `build/city.js` (CITY_KINDS, planCounts, autoCounts, *_COUNTS,
  *_LAYOUTS, genCityV5, genVillageV5) e `dressGenerated(app, ents, opts)`.
- Testes (porta 3341, todos `pass`, sem erro de página): `v5t_city.mjs` (9 cidades: todos os pedidos, maior, praças/lagos/
  pontes, NPCs em todas as lojas e casas, conversas/compra/sentados, formatos, contadores na cidade e na vila, vila/cidade
  de terror completas; cidade média criada: 36/36 conversas reconhecidas pelo K, 45/45 assentos existem, 121 bonecos em 39
  receitas, LOD), `v5t_shapes.mjs` (plantas dos 4 tipos × 3 tamanhos × 3 sementes + todos os formatos: 3 formatos
  distintos por tamanho, colocadas = pedidas), `v5t_node.mjs` (Node: `validateMap` sem erros em 4 tipos × 3 tamanhos × 5
  sementes), `v5t_perf.mjs` (Q=alta/ultra), `v5t_popin.mjs`, `v5t_horror_shot.mjs`, `smoke.mjs` (pass) e `MAP=city`
  (pass), `joinprof.mjs`. Diagnósticos: v5t_prof, prof2, cpuprof, progs, stall, dolls, calls, camprof, shdiag, warmdiag,
  noshadow, joinprof2. Prints olhados: `out/v5t/t_city_{top,oblique,street}.png`, `t_shapes_{city,village,
  horror-village,horror-city}.png`, `t_horror_{overview,tomb,rit}.png`.
- Limitações: a cidade grande continua mais pesada que a antiga (5,7× mais objetos; ~43 × 35 ms na vista geral) e o 1º
  aparecimento leva segundos (os telhados/móveis surgem por último enquanto os shaders compilam); só funcionários mostram
  o nome; NPC sentado em conversa fica só com balões (regra do K); prédios de apartamentos usam a planta das casas; as
  catacumbas ficam na superfície cercadas por muro (o motor não tem andar negativo); o elenco de bonecos repete roupas
  de propósito (~1 receita por 3 NPCs); quadras sobrando na quadriculada viram estacionamento/terreno baldio. Ao aproximar
  a câmera pela 1ª vez ainda compilam alguns shaders (6–16 programas, < 1–4 s nas últimas medidas); numa rodada antiga
  (antes das correções 2–4) foram 56 programas de uma vez — não reapareceu.

## Q2 — Hidrantes e bombeiros, torneiras e recipientes, barro (itens 78, 79, 85) — CONCLUÍDO
- **79 torneiras e recipientes — feito.** Pias (cozinha, banheiro, inox) com torneira (`prop.tap.on`, servidor): abrir/fechar
  pelo botão direito, duplo clique ou E; fio d'água caindo na cuba + loop `agua.torneira`; "Beber da torneira" (um gole).
  Recipientes = item `kind 'vessel'` (`data.cap/water` em litros) ou item comum com nome de recipiente (copo, caneca,
  garrafa, cantil — inclusive o "Cantil" do D&D —, odre, jarra, regador, balde, bacia, panela, galão); 9 itens novos na
  biblioteca com preço. Enchem em torneira, chuveiro/banheira, poço, fonte, pia batismal, onsen, hidrante, tanque do
  caminhão e **qualquer água grande** (o servidor confere com `waterInfo`, a mesma conta do cliente). Beber (0,25 L por
  gole → sede/estômago/bexiga pelo N/Q1), jogar a água (até ~6 m: apaga fogo pequeno da grama e de objetos — a água
  acumula por objeto, maior pede mais litros: cadeira ~7,5 L —, molha tokens, que esfriam pela temperatura do O; rega
  mudas plantadas), esvaziar. Inventário: medidor, botões e nível da água no quadradinho; o mestre define capacidade/água
  no ✏️ Editar.
- **78 hidrantes e bombeiros — feito.** Hidrante (`pack:fire-hydrant`, já posto pelo gerador nas esquinas): registro aberto
  (qualquer um perto) jorra para o lado; quebrado (destruição) jorra para cima — a água **se espalha pela grade de
  inundação do Q1** (gancho `api.bathroom.leakers`; paredes/portas seguram), molha quem passa e apaga o fogo por onde
  corre; o mestre fecha o registro geral, conserta, seca. **Caminhão `veh:firetruck`**: chassi de `buildTruck('fire')` +
  carroceria própria (`firewater/firetruck.js`: portas de enrolar, painel da bomba, faixas, "BOMBEIROS", escada, carretel,
  estribo traseiro com 2 lugares em pé, barra de luzes e giroflexes vermelho/branco piscando com a sirene), sirene
  própria do catálogo (`meta.sirenSound = false`), tanque `prop.ftruck.water` (3000 L), compartimentos (inventário).
  **Mangueira** `token.nozzle {src, from, on, aim}`: pega no carretel (até 2 por caminhão) ou na mangueira acoplada no
  hidrante; **F7** abre/fecha o jato (sempre consome a tecla — no Edge o F7 sozinho pergunta da navegação por cursor),
  botão direito mira; o jato (2×/s no servidor) apaga as células do fogo da grama (`api.wildfire.quench`, novo: apaga e
  molha o combustível = aceiro) e os objetos em chamas no caminho, molha/lava quem estiver na linha e gasta o tanque;
  acoplada no hidrante = água sem fim; caminhão ligado ao hidrante enche o tanque (curva grossa entre os dois); passou
  de 40 m a mangueira escapa. Visual: mangueira = tubo dinâmico (fonte → mão, deitado no chão), jato = tubo translúcido
  na mesma parábola das gotas + respingos; aviso no canto com tanque e distância.
- **85 barro — feito.** Com chuva (chão ≥ 0,35 molhado, ~2 min) terra/grama viram barro: manchas de barro molhado no chão
  (1 InstancedMesh, ruído determinístico = iguais em todos, perto da câmera). O cliente do dono (e o anfitrião do mestre
  para NPCs) avisa `fw.mud` (andar/correr/deitado/caiu); o servidor confere a chuva (agora, `wetGround` ou nos últimos
  15 min; superfície 'mud' vale sempre) e grava `token.mud {f, b}` + 🧼 sujeira (`api.bathroom.addDirt`). Visual por
  uniform `uMud` remendado na mídia do token junto do molhado (pés/canelas com borda irregular e respingos; corpo com
  manchas até ~2/3; modelos 3D pela altura no mundo). Correr no barro respinga (gotas marrons, todos veem) e pode
  escorregar (tombo do B, corpo inteiro). Deitar/dormir/caído/desmaiado/morto no barro suja o corpo. Chuveiro/banheira,
  água funda e jato de mangueira/hidrante lavam; seco sai sozinho devagar (20/90 min, o mestre muda).
- Mestre: ⚙️ Ajustes → 🚒 Água, bombeiros e barro (17 opções); botão direito no token → 🟫 Barro; tanque do caminhão.
  Sons (categoria nova 🚒 no 🔊 Sons, 7 ids): torneira, enchendo, água jogada, jato, hidrante, sirene, engate.
- Segurança: a guarda recusa jogador escrevendo `nozzle/mud/tap/hydrant/ftruck` (update e create); `fw.cfg/truck/token/state`
  e registro geral/conserto/secar só mestre; ações do dono conferem posse, morto, veículo, distância (2,4 m; caminhão
  3,2 m) e a água.
- Desempenho: servidor com listas refeitas 1×/s (jatos 2×/s); o tanque só é gravado enquanto há jato/enchimento.
  Cliente: partículas pelo emissor do banheiro (sem material novo), 10 tubos de mangueira + 4 de jato + manchas criados e
  aquecidos na instalação; giroflex aceso pré-compilado dentro do caminhão. `v5q2_perf` (vila pequena): **0 programas
  novos e 0 quadros > 100 ms** ao pegar a mangueira, abrir o jato, ligar a sirene e abrir o hidrante (alta e ultra); o
  1º caminhão da sessão compila 9 programas em paralelo antes de aparecer (pior quadro 87 ms alta / 89 ms ultra).
- Arquivos novos: `public/js/firewater/{model,render,mud,ui,sounds,firetruck}.js`, `public/js/mods/firewater.js`,
  `server/mods/firewater.js`, `tools/qa/tests/v5q2_{lib,tap,fire,mud,perf}.mjs`, `tools/qa/v5/readme_firewater.md`.
  Alterados (trechos pequenos): `server/mods/wildfire.js` (`api.wildfire` quench/burningNear/quenchProp),
  `server/mods/bathroom.js` (vazamentos de outros objetos na grade, `api.bathroom.leakers/addDirt/dirtOf/dry/floodOf`),
  `server/mods/vehicles.js` (porta-malas do caminhão), `vehicles/trucks.js` (tipo 'fire' sem carroceria),
  `vehicles/catalog.js` (registro), `vehicles/manager.js` (`meta.sirenSound`), `sounds/catalog.js`, `items/library.js`,
  `docs/ARCHITECTURE.md` (linha V5). Geradores NÃO editados.
- Testes (porta 3344, todos `pass`, 0 erro de console): `v5q2_tap` (torneira aberta pela jogadora com fio + loop; cantil
  na pia 1 L; beber → sede 80→65 e cantil 0,75; balde no lago 10 L; copo comum no poço 0,3 L; cantil não apaga a cadeira
  em chamas, balde apaga; copo no NPC → molhado 0,24; 4 recusas; inventário com medidor; fecha), `v5q2_fire` (caminhão
  dirigido pela jogadora com W, 17 m; sirene + giroflex + loop; mangueira do carretel, jato varrendo um fogo novo: 50→8
  células acesas × 28 no fogo-controle sem água, 38 células apagadas, tanque 3000→2441 L; acoplada no hidrante: tanque
  parado; ligado ao hidrante: +160 L em 3,5 s; hidrante quebrado → 12,6 m² em 9 s, registro fechado para de crescer;
  mangueira esticada escapa; 3 recusas), `v5q2_mud` (sem chuva recusado; 81 manchas no chão; correr → pés 0,71, corpo
  0,08, 🧼 5→7,3, 80 gotas de respingo; NPC deitado → corpo 1; escorregar 100% → tombo, corpo 1 e emote; chuveiro e lago
  fundo limpam), `v5q2_perf` (alta e ultra), `smoke.mjs` (pass, 104 fps). Prints em `out/v5q2/` (q2-tap-on, q2-fill-*,
  q2-throw-fire, q2-truck-model/rear/siren, q2-jet-truck/player, q2-hydrant-hose/link/broken,
  q2-mud-ground/run/feet/lie/body/slip/clean).
- Limitações: o hidrante só vaza com o sistema de banheiro ligado (usa a grade dele); a água espalhada é uma lâmina por
  células de 0,5 m (no máx. 420 m² por hidrante, raio ~30 m); hidrante quebrado vira entulho da destruição e a água jorra
  do lugar; o jato segue o `facing` (ou o ponto mirado) — em 3ª pessoa não segue a inclinação da câmera; a mangueira não
  colide (atravessa objetos); o barro é detectado pelo cliente do dono/anfitrião (o servidor só confere a chuva); a faixa
  dos pés supõe os pés na base do quadro (bonecos e imagens comuns); as manchas de barro no chão são planas (em encostas
  fortes podem cortar no relevo); material de token compartilhado fica com o barro do primeiro (mesma limitação do
  molhado/tom de pele); fora do terreno o barro só vale com `environment.groundSurface` terra/grama; o carretel mostra a
  mangueira sempre enrolada. No headless, objetos novos levam ~15 s para aparecer (pré-aquecimento do núcleo).
- Para o gerador de cidades: já há `fire-hydrant` nas esquinas (`generators.js`); sugestão: quartel com `veh:firetruck`.

## X — Gerador de mapas personalizado e desenhável, estilo Dungeon Alchemist (item 7) — CONCLUÍDO
- **Prancheta "✏️ Desenhar mapa"** (aba 🏗️ → botões "✏️ Desenhar mapa" e "🖍️ Desenhar sobre o mapa atual"; só mestre):
  tela cheia, canvas 2D vista de cima do terreno escolhido (30–600 m; a cena 3D pausa enquanto está aberta), zoom na
  roda, vista no botão do meio/direito/Espaço. Ferramentas: 🖐️ selecionar/mover (painel edita tudo; Del, R), 🛣️ estrada
  (à mão suavizada ou clique a clique; terra, pedra ou rua — asfalto/calçamento em trechos de piso + postes; largura),
  🌊 água (rio com largura, lago/pântano arrastando, mar retângulo que gruda na borda e passa do mapa, com praia),
  🟩 zonas (retângulo/polígono/laço: casas [tipo e número ou "enche"], estabelecimento do tipo escolhido [os 14 da
  cidade/vila + os registrados por outros pacotes], praça arborizada ou da feira, floresta [rala/normal/densa/morta],
  campo/pasto, plantação, cemitério, acampamento de viajantes ou de monstros [T2, se registrado], área de terror,
  masmorra/catacumbas), 🏠 cômodos (grade de 0,75 m, todos os ROOM_TYPES; encostados = uma construção; recusa
  sobreposição; arrastar move a construção), 📍 pontos (NPC, monstro do bestiário, baú, fogueira, poço, ponte, árvore,
  poste, carroça/carro, barraca, estátua, barraca de feira, rochedo, chafariz; arrastar aponta), ⛰️ relevo
  (elevar/rebaixar, raio e altura em m), 🧽 borracha (clique/arraste), Ctrl+Z/Y; atalhos da mesa bloqueados com ela
  aberta. Barra de cima: nome, tamanho, estilo, terror, noite, semente, 📄 Novo, 💾 Salvar, 📂 Abrir, 🖍️ Do mapa atual.
  Painel: "Completar o que não desenhei" com os contadores do T1 (o desenhado conta), árvores soltas, grama, NPCs,
  mobília, luzes; 👁 Prévia (planta do resultado por cima + resumo) e ✨ Gerar (nova cena / cena atual).
- **Gerador** (`build/fromDrawing.js`, dados puros, determinístico): grade de ocupação de 1 m com somas acumuladas
  (retângulo livre em O(1)) e campo "estrada mais próxima" (BFS) para virar as fachadas para a rua; casas/estabelecimentos
  das zonas e do automático são os do T1 (`makeItem/buildItem/populate`, quintais, vitrines, moradores e vendedores);
  praças, cemitério, catacumbas e lugares macabros também do T1; estradas pintadas no terreno (traço = os pontos
  desenhados), ruas em pisos interrompidos sobre o rio, **pontes automáticas** estrada × rio; rio = água com caminho,
  lago/pântano = água redonda (`lake` do T1), mar = retângulo; relevo em passadas de elevar/rebaixar (altura em metros;
  `maxHeight` ajustado). **Cômodos**: contorno retangular → `buildFromPlan` (girado para a estrada: energia,
  interruptores, ar-condicionado); qualquer outro (L, T, U) → `buildDrawnBuilding`: paredes externas no contorno da união,
  internas nas divisas, `planDoors` (todo cômodo alcançável; isolado ganha porta para fora), entrada na fachada mais virada
  para a estrada, janelas, pisos, `furnishRoom` + `defaultLights` + `ensurePassable`, telhado por ala. "Sobre o mapa
  atual": `drawingFromScene` detecta estradas (traços do terreno e ruas), água, construções (zonas), florestas (aglomerados
  de árvores) e relevo, marcados `src:'scene'`; ao gerar, só o novo é criado, o resto vira obstáculo
  (`sceneObstacles`), o terreno é ampliado/pintado (`mergeGenerated`) e o que foi gerado passa a ser "da cena" (gerar de
  novo não duplica).
- **Salvar/abrir**: `server/mods/mapDraw.js` — `mapdraw.list/get/save/delete` com requireGM, `room.state.mapDrawings`
  (fora do estado enviado aos jogadores; até 60 por mesa, 2 MB cada; limpeza `normalizeDrawing` do cliente). Importar
  mesa leva os desenhos (`rooms.js`: chave na lista `keep`).
- **Arquivos novos**: `public/js/build/drawingData.js`, `public/js/build/fromDrawing.js`, `public/js/ui/mapDraw.js`,
  `public/js/mods/mapDraw.js`, `server/mods/mapDraw.js`, `tools/qa/tests/v5x_{draw,over,ui,node,perf}.mjs`,
  `tools/qa/v5/readme_draw.md`. **Alterados (pequeno)**: `build/city.js` (só uma linha de `export` das peças internas),
  `ui/generatorDialog.js` (2 botões + `export` em `dressNpcs`/`createInBatches`), `server/rooms.js` (`mapDrawings` no
  import). Não toquei em arquivos do T2/Q2 nem no núcleo (`sceneManager`, `app.js`, `handlers.js`, `app.css`).
- **Testes (porta 3346, todos `pass`, 0 erro de console)**: `v5x_draw.mjs` (mouse de verdade: estrada em curva, rio,
  lago, praça, 3 zonas de casa [uma em polígono], loja/taverna, floresta no laço, construção de 3 cômodos, fogueira,
  goblin, baú, morro; Ctrl+Z/Y; salvar; prévia; gerar em cena nova; conferido por código: 35/35 amostras da estrada pintadas
  de terra e 26/26 a 12 m do lado com grama, 22/22 amostras do rio dentro d'água e 0 fora, lago 5/5 dentro e 0/4 fora,
  ponte criada, todas as construções das zonas dentro do polígono, 3 cômodos → 6 paredes, 3 pisos, 2 portas internas nas
  divisas certas + entrada, mobília 4/7/7, telhado; morro 1,98 m para 2 m pedidos; recarregar a página e abrir o desenho =
  idêntico; jogadora: servidor recusa list/get/save/delete, sem botão, prancheta não abre, `mapDrawings` fora do estado),
  `v5x_over.mjs` (vila pequena gerada → 5 estradas, rio, 10 construções e 1 floresta detectados; zona de casas e estrada de
  pedra desenhadas com o mouse num espaço livre fora do mapa antigo; gerar na cena: casas dentro da zona, mesma água, um
  só terreno, estrada pintada 11/11, nada recriado; acampamento de monstros do T2 pela zona: 10 monstros),
  `v5x_ui.mjs` (seleciona zona e troca o tipo no painel, arrasta e gira ponto, Del, move construção na grade, recusa
  cômodo sobreposto, borracha + desfazer, Esc cancela polígono, zoom/vista, F4 não vaza), `v5x_node.mjs` (Node: desenho
  de teste medieval/moderno × 3 sementes e "todos os tipos" com terror/noite/mar/pântano/todas as zonas e pontos/cômodos em
  L — tudo colocado, `validateMap` sem erro nos mapas de teste; só sobra a sobreposição de 2 pontos que o próprio teste pôs
  a 3 m), `smoke.mjs` (pass). Prints olhados: `out/v5x/x_board.png`, `x_board_preview.png`, `x_result_top.png`,
  `x_result_rooms.png`, `x_board_reloaded.png`, `x_over_board.png`, `x_over_result.png`, `x_ui_select.png`.
- **Desempenho**: gerar os dados do desenho de teste (120 m, ~1.000 objetos) 9–16 ms no Node depois de aquecido (sem/com o
  automático) × vila média 9–12 ms; no navegador 14 × 9 ms (mediana de 5). Criar (v5x_perf, mesmo caminho do diálogo):
  com os shaders já compilados o desenho levou 1,4–2,0 s (934–1.140 objetos, pior quadro 250–420 ms) × vila média com rio
  2,0 s (1.356 objetos, 236 ms); como 1ª cena da sessão (compila os shaders) 13,6 s × vila 9,8 s na mesma posição — o
  desenho de teste tem mais tipos de objeto (lago + rio + monstro + baú + fogueira…), o custo é do aquecimento do núcleo.
  Quadro parado (vista de cima) 7–12 ms × vila 9–10 ms. Prancheta: só canvas 2D (redesenha sob demanda), cena 3D pausada;
  `mods/mapDraw.js` não carrega nada até a 1ª abertura (zero custo na entrada e por quadro).
- **Limitações**: cômodos só retangulares e de um andar (sem escada desenhada); construção de contorno não retangular não
  tem circuito de energia/interruptores (a retangular tem); água é rio (traço), lago/pântano (elipse) ou mar (retângulo) —
  sem polígono livre de água; o relevo bloqueia construções em cima (elas não acompanham o morro); zonas de casa "enchem"
  pelo espaço (empacotamento guloso: numa zona apertada podem caber menos que o máximo estimado — o resumo mostra quantas
  entraram); a detecção do mapa atual reconhece estradas pintadas compridas, ruas de asfalto, água, construções (como zona
  de casa/estabelecimento genérico) e florestas por aglomerado (contorno convexo), não pontos soltos; apagar um elemento
  "da cena" na prancheta não apaga nada da cena; gerar em "Nova cena" de novo cria outra cena (não substitui a anterior);
  o desenho aberto fica na memória até recarregar a página (salve na mesa para guardar).

## T2 — Acampamentos de monstros, masmorras com enigmas e cidade medieval (itens 66, 62, 67) — CONCLUÍDO
- **66 acampamentos de monstros — feito.** Tipo de mapa "👺 Acampamento de monstros" (`build/monsterCamp.js`,
  registrado com `registerEstablishment` → também na ferramenta 🏠; Formato = tribo: goblins, orcs, kobolds, gnolls,
  bugbears) + menu do chão do mestre "👺 Acampamento de monstros aqui…" (`mods/monsterCamps.js`, pinta terra batida no
  terreno da cena com `app.terrain.mergeGenerated`). Objetos novos (`build/campAssets.js`, "pack:*", 1 geometria por
  objeto): paliçada de estacas pontiagudas com crânios, barricada de estacas, tenda de peles, tenda do chefe, totem de
  crânios, torre de vigia de toras, monte de saque (contêiner com moedas/poções), espeto de assar, tambor, estandarte.
  Arrumação polar por discos (0 erro de validação em 9 combinações). Monstros = tokens `monster` do bestiário do U
  (`monsterToken`): ficha automática no servidor e as armas da ficha no inventário (`weaponItemsFor`); chefe com nome,
  arqueiro na torre, feras perto das jaulas, prisioneiro humano (vestido pelo `dressGenerated`).
- **62 masmorras com enigmas — feito.** Tipo de mapa "🧩 Masmorra de enigmas" (`build/dungeonPuzzles.js`): corrente
  de salas (entrada → 1 sala por enigma → cofre) em serpentina; cada sala termina numa grade selada (trancada,
  `noPick`, indestrutível) que o enigma abre; o último também acende o cofre e revela o baú. O mestre escolhe quais
  enigmas entram nos contadores do gerador (vazio = sorteio). 8 tipos: alavancas em sequência (ou combinação), placas de
  pressão (andando — `token.move` — ou E em cima; teleporte de longe não conta), estátuas giratórias, runas, balança e
  pesos, espelhos + feixe de luz (`traceBeam` na grade, feixe desenhado pela fonte), portas trancadas e chaves (pacote
  J), armadilha desarmável (painel de fios + zonas armadas; fio errado fere pelo `api.destruction.hurt`). Modelo: nota
  OCULTA com `puzzle` (a solução nunca vai aos jogadores) + peças `interact.type 'puzzle'`; `server/mods/puzzles.js`
  decide tudo (token do jogador perto e vivo), aplica os efeitos (porta/luz/revelar/parede/zona; prop com
  `interact.links` dispara a corrente da V4) com desfazer para o reset; mestre `puzzle.edit/reset/solve` (só mestre,
  `sanitizeEdit`); permissão: jogador nunca muda peça nem controlador. Cliente `mods/puzzles.js`: rótulos do E, ler a
  inscrição, escolher o fio, som/brilho ao resolver, janela "🧩 Enigma" (status, título, pista, solução por tipo, efeitos
  com "➕ Ligar os selecionados", travar, dano ao errar, 🔄 Resetar, ✅ Resolver agora) e "🧩 Enigma aqui…" (enigma
  avulso em qualquer mapa). Objetos em `build/puzzleAssets.js` (animados pelo estado só com visibilidade/transformação:
  nenhum shader trocado no meio do jogo).
- **67 cidade medieval — feito (subagente do T2).** "🏰 Cidade medieval" (`build/medieval.js`, Formato da muralha
  redonda/octogonal/quadrada): muralha de 7 m com torres, ameias e 4 portões; castelo com muralha interna, pátio
  (estábulo com cavalos montáveis, ferraria, campo de treino, jardim) e torreão de 2–3 andares feito com `buildFromPlan`
  + 11 tipos de cômodo (sala do trono, banquete, cozinha, arsenal, quartel, biblioteca, capela, guarda, aposentos reais,
  solar, servos, tesouro trancado com a chave no inventário do rei) e escada; rei/rainha sentados, cavaleiros do
  bestiário, guardas, nobres, servos etc.; cidade com mercado de tendas (lojas de verdade), igreja, 6–12
  estabelecimentos, até 38 casas com famílias, parque; fora: rio com `fish: 2` e ponte, fazendas, pasto, prados,
  floresta, fauna animada (`build/castleAssets.js`: vaca, ovelha, cervo, javali, coelho, galinha), lobos/urso/bandidos/
  troll e 1–3 acampamentos de monstros. `mods/medievalCity.js` (`app.medievalCity.generate`).
- Arquivos novos: `public/js/build/{campAssets,monsterCamp,puzzleDefs,puzzleAssets,dungeonPuzzles,castleAssets,medieval}.js`,
  `public/js/mods/{monsterCamps,puzzles,medievalCity}.js`, `server/mods/puzzles.js`, testes `tools/qa/tests/v5t2_*.mjs`,
  `tools/qa/v5/readme_medieval.md` (rascunho do README com as três partes). Alterado: `docs/ARCHITECTURE.md`
  (1 linha na tabela da V5). Nenhum arquivo do T1/X tocado.
- Testes (porta 3345, mesa D&D 5e, todos `pass`, sem erro de página): `v5t2_camp.mjs` (acampamento goblin: 27 lanços de
  paliçada, 6 tendas, 2 torres, jaula, saque; 16 monstros com 16 fichas do bestiário e armas no inventário; ferramenta 🏠
  sem terreno; orcs postos no meio de uma vila pelo menu do chão), `v5t2_puzzle.mjs` (jogadora: alavancas com a tecla E
  — errou 1×, voltou —, estátuas com cliques do mouse, balança com cliques nos pesos, placas andando; mestre editou as
  runas pela janela, a jogadora resolveu com a solução nova, o mestre resetou → grade trancada de novo; console da
  jogadora: entity.update, interact 'on', de longe, puzzle.solve/reset/edit, abrir a grade, mudar o controlador — tudo
  recusado; sementes 21 e 5), `v5t2_puzzle2.mjs` (espelhos por cliques → cristal aceso; fio errado feriu 11→8 PV e
  continuou armado, fio certo desarmou as 3 zonas; chaves: pegou com E e abriu as 3 portas com E, o reset tirou as chaves
  da mochila e devolveu; enigma avulso ligado a uma luz pelo editor; sementes 33 e 8), `v5t2_links.mjs` (efeito numa
  alavanca da V4 roda a corrente dela), `v5t2_ui.mjs` (cartões na aba 🏗️, Formato = tribo, ✨ Gerar só com
  alavancas+estátuas+espelhos), `v5t2_city.mjs` (cidade grande: 4.327 objetos, 201 NPCs vestidos — 30 no castelo, 57 em
  casas, 29 em lojas, 83 nas ruas —, 36 lanços + 46 torres + 4 portões, torreão de 3 andares/13 cômodos, 5 cavaleiros com
  ficha, 53 animais, rio com peixes, 3 acampamentos/45 inimigos, LOD do T1 escondendo 52 de 55 interiores, token SOBE a
  escada do torreão andando, jogadora carrega 4.326 entidades), `v5t2_node.mjs` (geração sem navegador, 0 erro de
  validação), `v5t2_perf.mjs` (informativo) e `smoke.mjs` + `MAP=city smoke.mjs` (pass). Prints em
  `tools/qa/out/v5t2/` (t2_camp_*, t2_pz_*, t2_ui_*) e `out/v5t2c3345/` (t2c_*).
- Desempenho (máquina dividida com os testes de outros pacotes): acampamento grande — geração 4 ms, criação 0,3–0,8 s,
  pior quadro 0,4–0,6 s (o "Acampamento" antigo: 0,4–0,7 s), 6,9 ms/quadro em alta e 9,3 em ultra (visão geral);
  masmorra com 8 enigmas — criação 0,55 s, pior quadro 0,17–0,22 s, 7 ms/quadro (alta e ultra), 7 programas novos.
  Cidade medieval grande — dados 0,15 s, criação 13–30 s em lotes, pior quadro 2–7 s (compilação de shaders do
  terreno/lago/textura da muralha no núcleo, medido no `v5t2_cityslow.mjs`); alta 36–60 ms/quadro (geral) e 29–56
  (rua), ultra 50/36–49; no mesmo navegador a cidade moderna grande do T1 deu 34,6/34,4 ms (medieval 35,7/30,4) e pior
  quadro de 40 s.
- Limitações: o rótulo dos contadores do gerador é "🏢 Quantas construções" e o "auto" mostra 0 (ver ganchos); as peças
  travam depois de resolvido (o mestre desmarca); o reset não desfaz o que uma corrente da V4 disparada pelo enigma mudou
  depois (só o próprio alvo); `token.move` de até 8 m ainda pisa na placa (o servidor não valida o caminho); as placas
  exigem parar em cima; a pista padrão é gerada da solução (o mestre reescreve); monstros dos acampamentos são billboards
  do bestiário (1 lado); animais da cidade são decorativos (não andam, sem ficha); casas da cidade em ângulo saem com 1
  andar; sem passeio no alto da muralha; a cidade grande pesa como a moderna do T1 (~1 M triângulos com sombras) e a
  criação ainda trava alguns segundos na compilação de shaders do núcleo.
- Ganchos sugeridos (não feitos — arquivos de outros pacotes): `ui/generatorDialog.js` — rótulo e "auto" dos contadores
  por tipo de mapa (`meta.countsLabel`, `meta.autoCounts`) em vez do `autoCounts` do `city.js`; `engine/sceneManager.js`
  — pular o pré-passe de profundidade da água quando toda a água visível está longe.
