# Relatórios da V6 ("Claudio4.txt")

## Coordenador — itens simples (1, 5, 9, 10, 14, 17, 24) — CONCLUÍDO
- 1: título "PlayboyTop Simulator" (aba do navegador, lobby, aba dentro da mesa, log do servidor, README/ARCHITECTURE,
  autor dos sistemas). `package.json` mantém o nome técnico `vtt-engine`; o exportador do Blender mantém o nome dele.
- 5: barra de frio SOBE 2× mais rápido (tempo real e relógio de jogo); descer/derreter e calor iguais
  (`COLD_RISE` em server/mods/temperature.js). v5o_cold pass.
- 9: mod novo `mods/browserGuard.js`. Causa provável: agachar = Ctrl e andar = W → Ctrl+W. Ctrl/⌘+letra/número fora de
  campo de texto não vai para o navegador (menos C/V/X/Z/Y e AltGr); F3/F6/F10 também. Ctrl+W/T/N o navegador não deixa
  bloquear numa aba comum → fechar/recarregar no meio da mesa pede "Sair do site?"; tela cheia do jogo (⛶ na barra ou F11)
  com Keyboard Lock (Chrome/Edge): aí até Ctrl+W vai para o jogo. Ajustes → "🛡️ Proteção da aba" liga/desliga.
  app.js: `leaving` no 🚪/recarga por papel/"Entrar novamente"; `rtc.closeAll` passou para `pagehide`.
  Harness: run.mjs/lib.mjs aceitam o diálogo beforeunload. Teste `tests/v6_guard.mjs` pass (recarga real com diálogo).
- 10: pulo padrão 0,95 → 1,15 m (+6 cm/ponto de Atletismo/Acrobacia como antes) e "agarrar a borda" no ar: bateu numa
  borda até 60 cm acima dos pés (sem nada alto atrás; parede/porta/janela não) → sobe nela (`ledgeTop` em actions/movement.js). Medido: cerca de
  1,2 m (topo 1,3 m) passa; teto do sedã (1,47 m) sobe; o pulo antigo bate nos dois. `tests/v6_jump.mjs` pass.
- 14: d10 sozinho mostra "10" (não "0"); o d10 das unidades do d100 virou o tipo `d10u` (0..9) e o das dezenas segue
  00..90. `tests/v6_d10.mjs` pass (atlas + rolagens d10/d100).
- 17: desfoque (DoF): raio cresce com s^1,5 e a mistura com a imagem de meia resolução sobe até 80% (antes 15% já
  trocava o fundo inteiro). Nitidez do fundo medida (1 = sem desfoque): antigo 15% = 0,21; novo 15% 0,94 · 25% 0,67 ·
  35% 0,45 · 45% (padrão) 0,27 · 60% 0,13 · 100% 0,09. `tests/v6_dof.mjs` pass.
- 24: morto não se mexe (só o mestre). Brecha: o dono mandava `{ pose: null }` (aceito) e o corpo "levantava" e andava.
  Servidor (server/mods/actions.js): token morto (pose de morte, PV zerado ou condição de morte) não muda pose (só para
  'dead') nem posição/virar/animação/expressão/sentar/montar/veículo/escalar/nadar/pescar (parar = null pode); arrasto do
  dono ignorado. Cliente: portão de movimento também barra PV zerado (igual ao servidor). Quem CARREGA o corpo continua
  levando (arrastar um aliado caído). `tests/v6_deadmove.mjs` pass; v5r_death, v5r_glory, v5d_falldialog pass.

## A — Água e terreno (itens 3, 4, 6, 7) — CONCLUÍDO
- 7 (ponte): causa achada medindo o chão ao longo da ponte: o raio do `surfaceHeightAt` passava pelas FRESTAS de 2,4 cm
  entre as tábuas em ~10% dos pontos (81/801) → o token caía no rio no meio da ponte, nadava e voltava ("atravessa e
  quica"); parado numa fresta, o anfitrião do mestre o jogava na água. Conserto em `water/decorate.js` (`water:bridge`):
  faixa contínua INVISÍVEL que segue o tabuleiro é o chão (tábuas só enfeite) + corrimãos que bloqueiam (primitiva com
  `segments(e, root)`, por trechos com a altura do tabuleiro; por baixo da ponte quem nada passa). Núcleo (pequeno):
  `propView.segments` aceita `segments` da primitiva (vale com collider 'none'; os mapas salvos não mudam) e, quando o
  conteúdo entra depois do pré-aquecimento, marca os segmentos (antes os colisores de um objeto novo só valiam quando
  outra coisa mudava). `water/world.js rawFloor`: o raio parte da altura do token (nadando por baixo, o tabuleiro acima da
  cabeça não é chão). `miscViews WaterView.containsPoint`: pés acima do nível (ponte/píer) ou água congelada não soam como
  água. Cidade medieval (`build/medieval.js`): a ponte de pedra estava GIRADA 90° (deitada ao longo do rio, a estrada
  entrava na água) → agora atravessa no cruzamento estrada × rio. Testado: ponte à mão, cidade (rio + lago da praça),
  cidade medieval, Japão feudal (ponte arqueada, já estava certa): andar, correr, pular, voltar, andar de lado (corrimão
  segura), nadar por baixo. `tests/v6a_bridge.mjs` (SCN=manual|city|medieval|japan) pass; fendas 0.
- 4 (grama na água): máscara vista de cima de TODA água (`water/cover.js` → `COVER_CPU`/`waterCoverAt` em
  engine/waterHoles.js): mar com a costa da ilha (contorno por raios), rio, lago, piscina, pântano, rasa, volume e poça
  do mestre; refeita só quando água/terreno/área mudam. Grama/flores do terreno (`terrain._fillChunk`) e gramado animado
  (`grass-patch`, refiltra só quando a máscara muda) não nascem onde o chão fica abaixo do nível. Antes só a água funda
  com recorte tirava a grama. Medido (vila com mar + rasa/lago/pântano/piscina/poça): lâminas do terreno dentro d'água
  29 → 0; gramado metade na água 556/2560 → 0; prints da costa e da água rasa antes/depois. `tests/v6a_grass.mjs` pass.
- 3 (mar por cima da terra / vida marinha embaixo da terra): o oceano (grade de 64.800 triângulos que segue a câmera)
  agora anda em passos de 8 m e a cada passo tira do índice os quadrados que ficam inteiros em terra (ilha: limites do
  ruído + 1 conta de ruído por bloco 4×4; terreno acima do nível: `water/landcut.js` → `WaterSurface.setCoverTest`, que
  também recorta retângulos/rios embaixo de morro). Leito do oceano: triângulos todos em terra fora do índice. Corais,
  algas, pedras, troncos e cardumes não nascem onde o terreno fica acima da água (`BASIN_HOOKS.buried`). Sem shader novo
  (só índice/drawRange). Medido (alta): triângulos da água do mar 64.800 → 37.410 (vista de cima), 39.210 (costa),
  45.604 (rasante); ilha: 34.590/41.140/46.952; GPU −0,1 a −0,6 ms (A/B no mesmo quadro-a-quadro; ruído desta máquina
  ~±0,4 ms); refazer o índice custa 1,3–2 ms de CPU a cada 8 m de câmera; leito 15.488 → ~10.100 triângulos;
  decoração embaixo de um morro no mar 10 → 0. `tests/v6a_sea.mjs` (W=sea|island) pass.
- 6 (água congelada): `water/iceModel.js` (regras puras) + `server/mods/ice.js` (autoritativo: a cada 2 s confere o alvo;
  grava `scene.water.ice = {from,to,at,dur}`; mestre: `water.freeze {mode:'auto'|'on'|'off'}` conferido no servidor) +
  `water/ice.js` (cliente). Automático: neve (clima principal ou camada) ≥ 0,95 → congela em 40 s (derrete em 60 s);
  forçado pelo mestre: 6 s. Visual por uniform (`uIce`, `uIceSnow` no shader da água: branco-azulado com veios, sem
  ondas, neve por cima; visto de baixo vira teto leitoso) — 0 programas novos ao congelar (alta e ultra). Gelo ≥ 60%:
  gancho de altura do núcleo faz da superfície o chão (andar, pular, soltar token, carros); quem nadava sobe para o gelo;
  ondas zeradas também nas boias/barcos (`world.wave`, `buoyancy`); passos = piso duro (ou neve). 3ª pessoa no gelo:
  inércia (arranca devagar, desliza ~3 m ao soltar) e chance de escorregar e cair (`app.actions.trip`), maior correndo e
  virando de repente (Acrobacia/Atletismo da ficha reduz). Descongelou: volta a ser água (cai e nada). Mestre: ⚙️ Ajustes →
  🌊 Água ("Água congelada") e botão direito em qualquer água. `tests/v6a_ice.mjs` pass (também com Q=ultra): jogadora
  recusada pelo servidor, automático começa com a neve no máximo, nadador vai para cima do gelo, patinadora não nada,
  desliza 3 m, cai ao virar correndo, lancha sem erro, descongelar → nada de novo.
- Arquivos: water/{decorate,world,basin,ui}.js, engine/{water,waterHoles,terrain,nature}.js,
  engine/entities/{propView,miscViews}.js, build/medieval.js, mods/water.js; novos water/{cover,landcut,ice,iceModel}.js,
  server/mods/ice.js; testes tests/v6a_{bridge,grass,sea,ice}.mjs.
- Limitações: as paredes transparentes do "volume de água" e as poças não congelam (só a superfície); barco parado no
  gelo continua podendo andar como na água; o gelo vale para toda a água da cena (não por lago); dentro do mar o recorte
  deixa uma faixa de ~3 m de malha sobre a terra na costa (mais seguro que abrir buraco); o ganho de GPU do recorte é
  pequeno nesta máquina (o descarte por pixel na terra já era barato) — o ganho maior é em vértices/triângulos.

## C — Mestre e interação (itens 11, 20, 23, 27, 28) — CONCLUÍDO (23: causa provável, ver limitação)
- 11 (guardar na mochila): mod novo `mods/stow.js` + `server/mods/stow.js`. Tecla **B** (registrada no `app.keys`,
  configurável; só "pega" quando há algo a fazer, então B do gizmo/veículo continua): com algo na mão guarda; sem nada,
  pega o objeto pequeno à frente (3ª pessoa) ou sob o mouse e põe DIRETO na mochila (`inv.pickStow`, tudo ou nada:
  dono, vivo, objeto pegável, ≤ 3,2 m, cabe — senão o objeto fica no chão). "E — Pegar — vela · B guarda na mochila";
  botão direito "🎒 Guardar direto na mochila (B)" no objeto e "Guardar na mochila" no token com algo na mão; etiqueta
  "✋ Na mão" na tela (Guardar / Largar / abrir mochila) que se ARRASTA para a mochila aberta; bloco "✋ Na mão" dentro
  da janela da mochila (arrasta ou botão). Aviso antes de tentar quando não cabe (espaço/peso, com os números) e toast de
  confirmação com os espaços que sobraram. Peso estimado pelo volume do objeto (`propWeight`, actions/items.js, vai no
  `actions.pickUp` e no `inv.stow`). Saquinho largado entra item por item.
- 20 (através das paredes): `shared/reach.js` (puro, cliente+servidor): linha da mão do token (pés + 1 m) ao ponto de
  toque do objeto; parede (na altura em que a linha passa; vão de porta/janela da própria parede decide), porta fechada,
  janela fechada bloqueiam; objeto encostado do MEU lado continua alcançável (toque entra 15 cm). Servidor
  (`server/mods/reach.js`, messageGuard): os tokens do jogador a até 4,2 m do alvo precisam de linha livre — interact
  (porta/janela/baú/armário/geladeira/alavanca/veículo), chest.*, actions.pickUp/carry, food.*, power.fuse/takeFuse,
  temp.device (menos controle remoto), bath.*, fw.*, nature.*, water.rod.take, inv.steal, npc.sell, cook.make,
  inv.pickStow e sentar/deitar/esconder (`entity.update` com `furniture`); inventário (`nearTokens`, server/mods/
  inventory.js) idem com aviso próprio. Cliente (`mods/reach.js`): sem "E" através da parede (thirdPerson.js), duplo
  clique/E/interactWith avisam, botão direito mostra só "Tem uma parede no caminho"; `actions/furniture.js approach`
  agora anda com colisão e confere a parede antes de sentar (antes "teleportava" até o assento); `inventory/api.js`
  mostra o motivo. Mestre livre (o "E" do token que ele controla respeita a parede).
- 23 (mouse lento depois do criativo): não reproduzi um vazamento do criativo (medido: giro da câmera por pixel, estado
  do OrbitControls/gizmo/ponteiro/captura, frames, objetos visíveis — iguais antes e depois de F4/Esc, em "alta" e
  "ultra"). Achado: fora do criativo, CADA pointermove fazia `scenes.pick` na cena inteira (cidade pequena 1,5–4,3 ms por
  evento; maior em cidades grandes), inclusive girando a câmera com o botão direito; o criativo já limitava o dele (90 ms
  + esferas) — por isso dentro dele o mouse era leve e, ao sair, pesado. `engine/interaction.js _onMove`: hover só com o
  mouse solto, no máximo ~16/s e um último 70 ms depois que o mouse para (`_hoverPick`). Medido na cidade: ouvintes de
  pointermove 0,03–0,12 ms (era o pick inteiro) e 0,01 ms girando.
- 27/28 (áreas do mestre): entidade `gmarea` (`shared/gmAreas.js`), `mods/gmAreas.js`, `server/mods/gmAreas.js`.
  Ferramenta 🚧 (retângulo arrastando / polígono com cliques, duplo clique/Enter fecha, Backspace, Esc) + botão direito no
  chão cria 6×6; desenho só para o mestre (helper); propriedades (nome, ligada, tipo; ATP: destino entre TODAS as ATPs de
  todas as cenas, quem usa, o que acontece em outra cena; travada: tokens dentro com Liberar/Prender) e lista geral.
  Travada: jogador recebe só a geometria (para a colisão; não desenha), desliza na borda (`physics.constrain` com as
  bordas como segmentos) e o cliente não manda posição para fora; servidor recusa token.move/entity.update/drag/veh.sync
  para fora de quem está dentro (posição gravada ou vista ao vivo) e entrar em veículo/montaria lá dentro; mestre livre,
  `free` libera um token. ATP: `room.state.gmAreaSeq` (nunca reaproveita; cena criada/duplicada renumera), jogador não
  recebe as ATPs; servidor teleporta após token.move/entity.update e pela posição ao vivo (`gmarea.at`, 3/s, só em cenas
  com `scene.gmAreasN > 0`); mesma cena: reposiciona (mensagem com `tp`, o cliente encaixa sem deslizar e cancela o
  "commit" velho; servidor ignora posição velha por 1,5 s); outra cena: move o(s) token(s) entre cenas no servidor e
  troca a cena da mesa (opções: grupo inteiro / só quem entrou / só o token); câmera de quem estava seguindo segue de
  novo. Sem ping-pong: chegou numa ATP com destino, só dispara depois de sair e entrar.
- Arquivos novos: public/js/shared/{reach,gmAreas}.js, public/js/mods/{reach,stow,gmAreas}.js,
  server/mods/{reach,stow,gmAreas}.js. Alterados (pequeno): engine/thirdPerson.js, engine/interaction.js (hover),
  actions/furniture.js (approach), actions/items.js (propWeight + peso no pegar), inventory/api.js (motivo da parede),
  server/mods/inventory.js (nearTokens com parede; inv.stow com peso).
- Testes (porta 3363): `tests/v6c_reach.mjs` pass, `tests/v6c_stow.mjs` pass (arrasto com mouse de verdade),
  `tests/v6c_areas.mjs` pass (desenho com mouse, WASD preso, console da jogadora, teleporte mesma cena/ao vivo/outra
  cena), `tests/v6c_mouse.mjs` pass (MAP=city), `tests/smoke.mjs` pass. Prints em tools/qa/out/v6c/.
- Limitações: (20) o servidor ainda não confere colisão de parede no token.move em geral (quem trapaceia pelo console
  pode se teleportar e então interagir); a regra só vale para tokens até 4,2 m (ação de longe fica com o módulo). (23) a
  lentidão exata do relato não reproduziu no Edge sem janela; o conserto é a causa mais provável medida. (27) jogadores
  recebem a geometria das áreas travadas (não aparecem na tela); dentro delas não dá para entrar em veículo. (28) a mesa
  tem uma cena ativa para todos: atravessar para outra cena troca a cena de todos (ou, na opção "só o token", o jogador
  fica sem ver o personagem até o mestre trocar); por padrão só o jogador andando com o próprio token dispara a ATP
  (o mestre arrastando não, a não ser com "Qualquer token").

## B — Personagens e animações (itens 8, 13, 15, 18, 21, 22) — CONCLUÍDO
- 8 (token 2D de lado/¾): billboard de 2/4 lados conferido em 8 ângulos (frente/costas/perfil espelhado certos — não era
  ele). O quebrado era o **personagem de PNG** (reconstrução 3D): `characters/import/model.js` — (a) cabeça 2× mais funda
  que alta quando pele e cabelo têm cor parecida (faceW media o cabelo) → profundidade limitada pela altura da cabeça e
  fatias estreitas do alto rasas (fecha o topo; acabou a "taça" no perfil e a placa de cabelo no ¾); pescoço com cabelo
  não vira "gola" funda; ponta de cima do tubo segue o eixo pescoço→topo com comprimento limitado; (b) tronco/coxa
  engordavam até a área escondida atrás do braço com volume cheio e "engoliam" o braço → volume pela largura PRÓPRIA e a
  área escondida vira aba fina (`r.fin`/`foL`/`foR`), recolhida pelo motor (`engine.js`, `mesh.fin`) nas vistas ¾/perfil;
  (c) o braço "pegava" a calça entre punho e quadril → repasse que devolve ao corpo/perna os pixels do braço longe do eixo,
  do lado de dentro e com cor diferente da manga; (d) largura dos tubos de braço/perna não atravessa vãos grandes. Frente
  continua pixel a pixel. Testes: `v6b_token2d` pass (mapeamento de lados e direções), `v6b_puppet`/`v6b_pupframes`
  (folhas de 12 ângulos × 4 imagens, antes/depois olhadas).
- 13 (conversa sentado): animação composta `"<sentado>~T<reação>"` (socialAnims.js `seatTalkAnim/ensureSeatTalk`,
  criada sob demanda no `resolveAnim`, também no worker): pernas/quadril/encaixe da pose sentada (cadeira, sofá, banco,
  chão, com postura/jeito do token) + tronco/cabeça/braços/rosto da reação da conversa. `actions/social.js`:
  `socialActive` aceita conversa com pose sit/sit_floor; `seatAnim` (app.social.seatAnim) usado por dollMedia/puppetMedia
  nos casos sit/sit_floor. Servidor (`server/mods/social.js`): conversa não acaba por estar sentado (editar o token
  sentado encerrava). Os grupos sentados dos geradores (bar, restaurante, banco de praça, refeitório, quartel…) já tinham
  `social` e agora animam. `v6b_sittalk` pass (cadeiras frente a frente com boneco + PNG, banco, chão; 18/18 quadros
  com a composta certa; editar não encerra; andar encerra; cidade gerada com 8 sentados conversando).
- 15 (finalizações): `gore/config.js` `FINISH_CHOICES`/`FINISH` (ko, kill, disarm, dismember, decap; coreografias por
  tamanho; passos novos `drop` e `ko`); `gore/glory.js` (5 botões, teclas 1–5 só com a escolha aberta, a escolha reaparece
  para quem pode escolher depois de recarregar, rendido = `surrender` via app.social.animFor, fx `gore.disarm`);
  `server/mods/gore.js`: `glory.gm` = atacante sem dono jogador → só MESTRE escolhe; ataque de jogador → só aquele
  usuário (o mestre não escolhe por ele); fim aplicado pelo servidor: kill/decap morto; ko PV 0 + `ko` deitado; dismember
  membro arrancado + PV 0 + `ko` (vivo em choque); disarm `equipped: null` + saquinho no chão com a arma (item
  `kind:'weapon'`, `data.weaponId`), PV 1 e `token.yielded {t,p}` (ajoelhado de mãos para o alto até andar — `token.move`
  limpa). Prazo esgotado: morte comum (como antes). Nomes antigos `glory/spare/faint` seguem na API. Padrão
  `gloryWho` = 'all' (o interruptor geral continua desligado por padrão). Animação nova `surrender` (goreAnims.js).
  `v6b_finish` pass (5 escolhas por botão/tecla, NPC → mestre, jogadora recusada pelo console, mestre recusado na escolha
  da jogadora, prazo); `v5r_glory` atualizado para os botões novos e pass.
- 18 (banheira): `bath_tub` (bathAnims.js; seat 'floor', reclinado, braço na borda, a outra mão esfrega o braço, troca no
  meio) usado quando a água ligada é banheira (`bathroom/ui.js bathAnimFor`); `takeShower` põe o quadril perto da
  cabeceira (+x local) olhando para a torneira — certo também com a banheira girada. Chuveiro igual. `v6b_bath` pass
  (banheira 45°, banheira 0° com PNG, chuveiro).
- 21 (cavalo): `vehicles/mounts.js` — coxa de trás: a ponta de cima ia do quadril para a frente e a coxa voltava na
  soldra; a curva fechada dobrava o tubo grosso e uma placa solta saía da coxa → ponta de cima na linha jarrete→soldra.
  Crina: 13 plaquinhas inclinadas (dentes pretos de lado) → faixa contínua (loft) com borda ondulada, mesmos ossos.
  `v6b_horse` pass (parado/passo/trote/galope × 6 ângulos + montado; mula e camelo conferidos); `v5l_mounts` pass.
- 22 (terror translúcido): as linhas pretas eram o pontilhado da translucidez (`uTokGhost`): a matriz 4×4 apagava uma
  linha INTEIRA de cada bloco e cada buraco virava borda de profundidade → contorno do pós-processamento/GTAO desenhava
  uma grade preta (alta e ultra). Agora monstro de terror com `ghost` nasce com mistura de verdade (tokenView
  `_makePlane`: `transparent`, sem escrever profundidade, `forceSinglePass` em todo token com mistura) e o mod de terror
  tremula a OPACIDADE (uniform). Pré-aquecimento: token-modelo com mistura fora da cena (mesmo caminho dos remendos de
  molhado/neve) aquecido 4 s depois de carregar e ao trocar gráficos — sem isso o 1º fantasma compilava 2–3 programas
  (3–4 s parado). Hidden do mestre continua com o pontilhado. `v6b_horror` pass (linhas escuras no miolo: 20–77 → 1–5,
  alta e ultra, dia e noite); `v6b_horrorall` (15 prontos + 5 aleatórios em ultra, olhados); `v5w_ui` pass.
- Travadas (`v6b_hitch`, alta/ultra): 1º fantasma 13/25 ms e 0 programas (antes da correção do aquecimento: 3,3–4,4 s);
  2º fantasma 16/20 ms; cavalo 157/149 ms com 6 programas (material igual ao da V5 — pré-existente); 1º monstro comum
  ~600 ms (pré-existente, V5). Personagem de PNG 620 ms no quadro em que o próprio teste roda a análise da imagem na
  thread principal (como o assistente faz), 0 programas.
- Regressão na porta 3362: smoke pass; v5k_talk, v5k_sit, v5q_visual, v5d_hands, v5r_glory (atualizado), v5l_mounts,
  v5w_ui pass.
- Arquivos: characters/import/{model,engine,puppetMedia}.js, characters/{socialAnims,anims,bathAnims,goreAnims,dollMedia}.js,
  actions/social.js, mods/{social,gore,horror}.js, gore/{config,glory}.js, bathroom/ui.js, vehicles/mounts.js,
  engine/entities/tokenView.js (edição pequena: mistura do fantasma + passada única), server/mods/{social,gore}.js;
  testes tests/v6b_{lib,token2d,puppet,pupframes,sittalk,bath,animsheet,finish,horse,horror,horrorall,hitch}.mjs;
  tests/v5r_glory.mjs (botões novos).
- Limitações: (8) lados e ¾ do PNG continuam reconstruídos de uma imagem só (braço de trás pode mostrar a lateral da
  manga clareada; imagem de lado no assistente melhora) — de perfil o tronco segue fino; (13) a composição troca os
  braços da pose sentada pelos da reação (quem estava com os cotovelos nos joelhos passa a gesticular); (15) o desarme
  tira a arma EQUIPADA (`equipped`), não mexe no inventário do alvo; a arma no chão é um saquinho com a arma dentro; o
  interruptor geral das finalizações continua desligado por padrão (o mestre liga em 💥); (21) o cavaleiro 2,5D não
  mostra as pernas de lado (ficam dentro do cavalo); no galope o alto da perna da frente ainda aparece facetado no peito;
  (22) o fantasma não escreve profundidade: não aparece no SSR nem no contorno; a sombra dele continua sólida.

## D — Geradores e polígonos (itens 2, 12, 16, 19) — CONCLUÍDO
- 2 (duplicados): teste novo `tests/v6d_dups.mjs` (todos os tipos de mapa, P/M, 2 sementes): exatas (portas/janelas
  pela parede a/b/base — era o falso positivo), mesma primitiva+parâmetros+rotação a < 30 cm, luzes a < 30 cm, pisos na
  mesma altura (±3 mm) com área real sobreposta, e "modelo já traz isso" (computador na escrivaninha, comida em mesa
  com louça, TV no rack, abajur no criado-mudo, vela no candelabro, livro em estante). Os "pisos duplicados" da cidade
  eram a FAIXA amarela no centro da rua (mesmo centro, 1,5 cm acima do asfalto) — camada de propósito, sem z-fighting.
  Consertos: mesas cujo modelo já tem louça/comida (restaurant-table: pratos+vela; round-table: 3 tigelas no
  giratório; low-table: bule/copos/bandejas; table-long: canecas) ganham `params.set:false` quando o gerador serve
  comida nelas (`TABLEWARE` + `Furnisher.tableSet`; mesa sem comida e catálogo seguem iguais); luz de emergência do
  terror (build/horror.js) estava 13 cm abaixo da luz do teto no centro do cômodo → alto da parede do fundo; dentro dos
  assets: cafe-counter tinha 4 xícaras no MESMO lugar ×3 (434 triângulos), lámen com uma rodela repetida, mesa de
  tortura com os 4 "raios" sendo a mesma barra girada no próprio eixo (virou roda com raios de verdade). Resultado:
  0 exatas, 0 próximas, 0 luzes duplicadas, 0 pisos sobrepostos, 0 "já incluso" (STRICT=1 pass). Sobra 1 par de
  `andon` a 25 cm no Japão feudal (mapa temático, outro pacote).
- 12 (lockers da escola): causa no núcleo (`buildFromPlan → roomOpenings`): fronteira ABERTA entre dois cômodos (pátio ×
  corredor) entrava com largura zero (t0 = t1) e a regra "a abertura é a fronteira inteira" era pulada → só 0,5 m do vão
  ficava livre e `wallSpot` encostava armário/estante na "parede" que não existe. Agora a fronteira aberta reserva o vão
  inteiro (vale para casas, hospital, shopping…). `tests/v6d_school.mjs`: 30 sementes × P/M/G + 6 cidades, 678 lockers:
  costas a ≤ 15 cm de parede de verdade e fora da passagem das portas → 0 problemas (antes: 1 a cada ~3 escolas no
  meio do vão; ORIG=1 reproduz). Prints antes/depois de cima: out/v6d/v6d_school_{before,after}_top.png.
- 16 (tochas flutuando): o modelo `torch-wall` já tem o suporte a 1,55–2 m da origem, mas TODOS os geradores punham a
  origem a 1,6–1,9 m → tocha a 3,2–3,9 m (enfiada no teto, acima da parede, ou solta no ar). Origem no chão (encostada na
  face) em generators.js (cômodos/masmorra/taverna), establishments.js, church.js, medieval.js (castelo/portões),
  monsterCamp.js, dungeonPuzzles.js. Praças medievais/terror (city.js `buildPark`) e lampião do mapa desenhado
  (fromDrawing.js) usavam a tocha de PAREDE no meio do gramado → asset novo `pack:lantern-post` (poste de madeira com
  lampião, 180 triângulos, categoria Medieval), luz no lampião; a luz do poste moderno da praça foi para a cúpula. A tocha
  ganhou chama fixa (os geradores não criam partículas). `defaultLights` só põe tocha onde há parede atrás
  (`wallBehind`) — caía num vão aberto. Lustres medievais (`hallLights`): cada luz "Lustre" ganhou o seu lustre (antes
  luz no ar e lustres em xadrez noutros pontos). `tests/v6d_torches.mjs` (12 tipos × P/M/G × 5 sementes + 16 tipos):
  5.329 tochas, 0 sem parede na altura, 0 luzes de chama sem fonte (antes: 39–73 por vila). Prints: out/v6d/
  v6d_park_after_day_0.png, v6d_vtorch_*.png, v6d_camp_torch_0.png.
- 19 (polígonos): `tests/v6d_assets.mjs` constrói os 391 `pack:*` como o jogo (build + mergeStatic): triângulos, draw
  calls, triângulos repetidos (mesmo lado = duplicado; lados opostos = faces coladas) e peças pesadas para o tamanho;
  e soma instâncias × triângulos nas cidades/vilas geradas. Consertos (prints antes/depois em out/v6d/gal/, mesma
  aparência): miolo da chama (escondido dentro da chama) saiu de `flame()`; livros em pé sem fundo/costas
  (bookshelf-modern/old, library-shelf); caixas de produto na prateleira sem fundo/costas; aros de barril/barril de
  chope só com a parte de fora do tubo (a de dentro ficava enterrada), segmentos = os do corpo; haste das flores sem
  tampas; lâmpada do pendente 10×8 → 8×6; folha do vaso 10 → 6 segmentos em volta (folha de 2,5 cm de espessura); grãos
  de café 144 → 36; almofadas (sofá/poltrona/camas/cadeira) chanfro 3 → 2 faixas. Tabela (triângulos por objeto):
  sacas de café 4956→1836 · estante biblioteca 4680→3324 · sofá 2648→2008 · barril 1448→936 · balcão café 1106→674 ·
  poltrona 1700→1300 · barril de chope 1208→824 · vaso de planta 1144→784 · estante antiga 1284→928 · estante moderna
  1164→840 · velas rituais 1404→1080 · cama casal 1336→1016 · lustre 1984→1696 · cama medieval/solteiro 1020→780 ·
  flores 1872→1664 · maca 1360→1200 · cadeira escritório 1224→1064 · trono 1088→928 · candelabro 876→768 · altar
  372→300 · pendente 284→224 · vela 204→168 · gôndola 7206→6954 · lámen 2092→2068 · (tocha 284→364: ganhou a chama).
  Na cena (objetos, cidade/vila médias, sementes 1 e 2): cidade 1,50 M → 1,36 M (−9,7%/−9,9%), vila 401 k → 350 k
  (−12,6%/−12,5%). `tests/v6d_perf.mjs` (alta, só cenário, ids fixos): triângulos dos objetos 1.560.066 → 1.417.182
  (cidade) e 402.704 → 352.244 (vila); desenhados por quadro nas vistas de fora quase iguais (−1%: o que mudou é
  mobília de dentro), ms por quadro dentro do ruído desta máquina.
- Arquivos: engine/{generators,assetPack,assetPack2}.js, build/{kit3d,foodAssets,establishments,city,fromDrawing,church,
  medieval,monsterCamp,dungeonPuzzles,horror}.js, places/assets.js. Testes novos: tests/v6d_{lib,dups,school,torches,
  assets,gallery,perf,shots,dbg,hitchab}.mjs (`routeSwap` em v6d_lib serve a versão do último commit para A/B).
- Testes (porta 3364): v6d_dups STRICT pass, v6d_school pass, v6d_torches pass (2 varreduras), v6d_assets/gallery/perf
  ok; smoke pass, v5f_gen pass, v5t_city pass, v5c_village pass, v5p_validate pass (0 erros), hitch pass (0 programas
  novos), spawnhitch sem trava (1º carro 32–51 programas conforme o que compilou antes, igual com os arquivos antigos).
- Limitações: gôndola de mercado continua o objeto mais pesado (latas/garrafas de 8–10 lados; reduzir mudaria o
  contorno de perto); faces coladas internas sobram em assets do acampamento de monstros (torre de toras 294, paliçada
  91…) e alguns doces — pouco uso; assets dos mapas temáticos (assetsAsia/Cyber) não mexidos; o conserto do vão aberto
  muda a mobília (sorteio) de toda construção com passagem aberta; a chama da tocha é emissiva (aparece no bloom).

## E — Mapas temáticos e NPCs easter egg (itens 25, 26) — CONCLUÍDO
- 25 (mapas temáticos no padrão): comparei antes (prints/medidas em `out/v6e/e_antes_*`) — médios, semente 4: Japão feudal
  294 objetos/6 construções/**1 NPC**; Tóquio 688/7/**6 NPCs**; cyberpunk 439/6/**10 NPCs** × cidade 3.380/28/121 e vila
  1.333/18/66. Novo `build/themeCity.js` (registra os mesmos ids por cima de `themes.js`; carregado por
  `ui/generatorDialog.js`, que o `modules.js` importa no início):
  - **Tóquio** e **cyberpunk** = `genCityV5` (quadras, ruas, calçadas, postes, estabelecimentos mobiliados com vendedores
    e clientes, casas/prédios com famílias, praças, carros, gente conversando, LOD de interiores) com tipos próprios via
    `EXTRA_BUILDINGS`/`CITY_KINDS` (`K.dims`): konbini/izakaya/sushi/fliperama/hotel-cápsula **com apartamentos em cima**
    (`mixedShop`: loja no térreo + andares com escada no núcleo), lámen, **estação de metrô** (cômodo novo
    `station-hall`: bilheteria com atendente, máquinas de bilhete, bancos, armários); cyber: bar neon, ripperdoc,
    cápsulas, fliperama, noodles, konbini 24/7, boate, megablocos. Ganchos novos na cidade (`o.hooks` = `park`, `vacant`,
    `street`): Tóquio = faixa de pedestres em TODOS os braços de cada cruzamento, postes com transformador + fios,
    letreiro vertical e luminoso por fachada, máquinas de bebidas (loja), lanternas nos izakaya, yatai com vendedor e
    clientes sentados conversando, praça com santuário (torii, lanternas, cerejeiras), telhas kawara; cyber = neon em
    toda fachada, hologramas nas esquinas, poças, vapor, drones, fios atravessando, barracas na calçada (vendedor +
    freguês), **mercado noturno** no lugar das praças, **arranha-céu** nas quadras vazias, skyline, postes de luz neon,
    chuva/neblina. Nomes japoneses/cyber (`o.names` no Folk). Formato e contadores no gerador (`AUTO_TABLES` em
    city.js para o diálogo mostrar os automáticos); Tóquio ganhou "Horário" (dia/noite).
  - **Japão feudal** = vila nova (`build/themeFeudal.js`): santuário + caminho de torii com lanternas acesas, pagode,
    jardim zen (monge, miko, fiéis); machiya com a **família sentada no tatame** (`sit_floor`) em volta da mesa baixa
    conversando; casa de chá (cômodo `chaya`), ryokan (`ryokan-lobby`), ferreiro (`jp-forge`: bigorna-loja, forja com
    fogo), loja de saquê (`sakaya`), dojo (sensei + alunos nos bonecos), feira no cruzamento (poço, barracas, fregueses),
    lago de carpas com ponte arqueada e pescador, onsen do pacote P (médio/grande), **arrozais** (asset novo `rice-paddy`,
    geometria fundida) com lavradores de chapéu de palha e espantalho, bambuzais/cerejeiras/pinheiros, carroças,
    aldeões, crianças, samurai e rōnin. Roupas por papel (lavrador, monge, miko, samurai) com poucas receitas.
  - Telha japonesa: superfície nova `roof-kawara` em `engine/proceduralTextures.js` (mesmo desenho da telha, cinza).
  - Otimização: faixa de pedestres virou 1 geometria (antes 1 malha por listra), as 2 faces do letreiro vertical
    numa geometria; andares de cima com 1 apartamento e `detail: 'light'`; ≤ 3 bicicletas por mapa.
  - Validação (node, `build/validate.js`): 0 sobreposições/duplicatas, todos os cômodos alcançáveis, 0 NPC em parede ou
    dentro de móvel (Tóquio/cyber/feudal, várias sementes e tamanhos).
  - Medido em "alta" (médio, semente 4, 25 s para a cidade terminar de aparecer; ruído desta máquina ±3–5 ms):
    **noite** cidade 23,5/19,5/25,4 ms (cima/meia altura/rua) × Tóquio 22,1/23,6/25,7 × cyberpunk 19,6/19,0/24,5;
    **dia** cidade 39,3/35,2/45,2 (outra rodada: 23–32) × Tóquio 26,5/26,2/31,0; vila 10,7/15,3/14,1 × Japão feudal
    15,7/12,7/16,0 (GPU 10,1/10,7/9,5 × 7,5/7,6/5,5; draw calls 1.210/1.269/1.069 × 764/985/281). Antes da otimização
    Tóquio ficava 4–8 ms acima da cidade. Pior quadro na criação ≈ o da cidade (2,5–5 s, preparando gráficos).
    Contagens depois: Tóquio 3.470 objetos/28 construções (até 6 andares)/~100 NPCs; cyber 2.970/21 + torres/~100;
    feudal 1.070/16 + santuário e onsen/~70 NPCs, 84 árvores.
- 26 (NPCs easter egg): `npc/eggCatalog.js` (puro: 5 séries, 22 personagens — nome, ocupação, descrição, atributos em
  destaque, aparência como remendo da receita do boneco; épocas), `npc/easterEggs.js` (**ponto central**
  `applyEasterEggs`/`eggsForGenerated`), chamado ANTES de vestir/criar em `ui/generatorDialog.js` (todo mapa gerado e a
  construção avulsa 🏠) e `ui/mapDraw.js` (mapa desenhado). Acampamento de monstros/bestiário/terror não passam.
  Elegíveis: NPC humano gerado sem loja e sem papel fixo (vendedor, caixa, guarda, padre, cultista, ferreiro…), não
  hostil. Grupos = família (residentes/crianças da mesma casa) e conversas (`social.g`). Grupo sorteado vira o elenco
  INTEIRO (ganha gente ao lado — lugar livre sem cruzar parede — ou perde os que sobram; quem estava longe vem para perto;
  todos numa conversa nova). Isolado: 1 em `solo` por NPC adulto (crianças não), com afinidade da equipe do House em
  hospital. Máx. 1 de cada por mapa (conta a cena de destino + o sorteio). Moderno/cyberpunk → séries modernas;
  medieval/feudal/fantasia → Assassin's Creed. Ajustes: `room.state.settings.easterEggs = { on, solo, group, series }`
  via `room.settings` (já exige mestre) + `server/mods/easterEggs.js` limpa os valores; ⚙️ Ajustes → "🎭 NPCs especiais"
  (`mods/easterEggs.js`, `app.easterEggs`). Ficha: provedor em `api.autoSheetProviders` (rola 16 fichas e fica com a
  que destaca os atributos do personagem; ocupação e descrição nas notas).
- Testes (porta 3365): `v6e_eggs` pass (jogadora recusada "Apenas o mestre…"; limpeza no servidor; UI grava 1 em 50;
  forçado 1/1 isolado: cidade 15 personagens modernos sem repetir, vila 7 só AC; grupo 1/1: Mentalist 5, House 6,
  Sherlock 2, Lucifer 2 — elenco completo, 1 conversa cada; vila → AC 7; cena já com Jane/House não repete; desligado 0;
  séries desligadas respeitadas; criado na cena: 15 bonecos + 15 fichas com descrição; 2ª geração na mesma cena: 0
  novos; **chance normal: 180 mapas, 9.911 adultos elegíveis → 97 isolados = 0,98%; 29/2.394 grupos = 1,21%; 1,14
  personagem por mapa**), `v6e_lineup` pass (fila dos 22), `v6e_feudal` pass (família/chaya/dojo por dentro),
  `v6e_themes` pass (antes/depois, prints e medidas), `v6e_calls` (diagnóstico de malhas/triângulos por tipo).
  Regressão: `smoke` (vila) pass, `smoke MAP=city` pass, `v5t_city` pass, `v5p_places` pass (konbini/onsen/boate),
  `v6a_bridge SCN=japan` pass (ponte arqueada do novo feudal: 0 fendas, sem nadar/quicar).
- Arquivos novos: build/themeCity.js, build/themeFeudal.js, npc/eggCatalog.js, npc/easterEggs.js, mods/easterEggs.js,
  server/mods/easterEggs.js, tests v6e_{themes,eggs,lineup,feudal,calls}.mjs. Alterados (pequeno): build/city.js
  (`K.dims`, `o.auto`, `o.road`, `o.hooks`, `o.names`/`F.kid()`, era feudal, `AUTO_TABLES`), build/themes.js (exporta
  peças), build/assetsAsia.js (`rice-paddy`; faixa e letreiro fundidos), build/themeFootprints.js,
  engine/proceduralTextures.js (`roof-kawara`), ui/generatorDialog.js (import + 2 chamadas + horário de Tóquio),
  ui/mapDraw.js (1 chamada).
- Limitações: (25) prédios de Tóquio/cyber são caixas de concreto com janelas (sem varandas/fachadas detalhadas); não há
  trilhos/trem (a estação é o saguão); os arranha-céus do cyberpunk são fachadas sem interior; no feudal as casas são de
  1 andar; medidas com ruído alto nesta máquina (Tóquio à noite ficou ~4 ms acima da cidade na vista de meia altura e
  igual/abaixo nas outras). (26) a bengala do House não aparece (o boneco a desenharia como lança; fica na descrição);
  personagens só nascem em NPCs GERADOS daqui em diante (mapas já criados não mudam); numa família espalhada pela casa,
  quem está sentado longe continua no lugar, fora da conversa do elenco.

## F — Montarias (modelos 3D) — CONCLUÍDO
Diagnóstico (folhas de 8 ângulos × parado/passo/trote/galope/montado/morto, antes em `out/v6f/antes/`, depois em
`out/v6f/depois/`): em TODAS o tronco era um tubo de anéis quase circulares com o pescoço como peça separada (emenda e
crina sobrando), o alto das pernas saía do corpo como uma "placa" (de lado e no galope, facetado), as pernas eram redondas
e abertas demais (cavalo com as patas a 40 cm uma da outra), os arreios eram cilindros (manta "tambor", capa de guerra =
dois cilindros, cilha em toro) e a animação dobrava errado (antebraço ia para trás e o jarrete do cavalo ABRIA no
balanço: perna de pau). Por espécie:
- Cavalo/mula: corpo contínuo garupa→cernelha→pescoço (`BODY`: estações de perfil com cima/baixo, largura, quadratura e
  afinamento; espádua, ponta do ombro, anca, coxa, vazio e sulco da garupa em relevo), pele do ombro/coxa acompanha a
  perna (pesos no osso da perna), pernas elípticas com cotovelo/joelho/soldra/jarrete/boleto (`LEGS`), casco inclinado,
  ganacha, crina que encosta no pescoço, cauda de crina com volume (antes 9 fios), patas mais juntas (`legX`).
  Coalheira da carruagem/carroça agora abraça o pescoço novo (`R.collar`, models.js).
- Camelo: corcova faz parte da silhueta (antes era somada ao tubo e escondida pela manta-tambor), pescoço em "U" contínuo
  até a cabeça, sela assentada na corcova.
- Lobo: peito fundo e cintura fina, pescoço mais fino, cabeça maior (head 1,18).
- Urso: o cavaleiro flutuava ~43 cm acima das costas (`S.hump = 'shoulder'` era tratado como corcova de camelo na sela)
  → sela na superfície; corcova do ombro; capa de guerra com barra que acompanha a barriga.
- Elefante ("corpo 2D, só um círculo"): as pernas tinham raio 0,54 m (mais largas que o próprio tronco) e cobriam o corpo
  como placas; a orelha era um disco chato; o dorso ficava 40 cm abaixo da altura do animal. Agora tronco alto e fundo
  (dorso ~2,79 m, barriga a 1,16 m, ombros/coxas/coluna em relevo, rugas por cor), colunas de 0,21–0,29 m de raio com
  unhas, orelha com espessura/lóbulo/concha, tromba lisa com anéis por cor (−~800 triângulos), manta conformada, liteira
  assentada; o condutor vai no PESCOÇO (assento 0 "Cornaca (pescoço)"), os outros 3 assentos ficam no piso da liteira.
- Mamute: migrado para o construtor novo (mantém malha de longe, olhos/laser e o que `psychic.js` usa: `J.eyes`,
  `J.third`, `J.neck2`, `R.by`; psychic.js não mudou). Antes: pernas invertidas (cotovelo abaixo do joelho) em
  "abajures" de cone, 220 cones de pelo + 70 fios espetados. Agora colunas, mantos de pelo com franja dos dois lados,
  corcova, domo da cabeça mais baixo, plataforma igual (assoalho em `R.by`).
- Presas (elefante e mamute, ajuste pedido pelo coordenador): antes 3–4 cilindros retos com dobra seca, abertos em "V"
  (no ¾ pareciam 4 varetas saindo da boca). Agora cada presa é um tubo liso ao longo de uma Catmull-Rom (`tusk`: anéis
  perpendiculares à curva, 16×9 de perto, 6×5 de longe), afinando até a ponta arredondada, marfim mais escuro na base;
  saem ao lado da base da tromba, descem, vão para a frente e sobem um pouco para dentro. Elefante: ~1 m visível;
  mamute: espiral (abre para fora, sobe e volta para dentro), pontas a ~0,5 m uma da outra, folga para a tromba
  balançando, ponto mais baixo a ~1,4 m do chão (≈0,5 m galopando de cabeça baixa). Conferidas em ¾, lado, frente, de
  cima e com a tromba animada (passo/galope).
- Animação (`animateRig`): perna dobra logo depois de sair do chão e estica antes de pousar; cotovelo/joelho/soldra/
  jarrete/boleto com os sentidos certos; coxa de trás balança 75%. Morte deita na largura real (`R.halfW`).
- Cavaleiro 2,5D (manager.js `_placeRiders`): numa montaria com pose "ride" a mídia do token vai para o flanco do lado da
  câmera na proporção de quanto a câmera está de lado (de perfil as pernas aparecem por cima do flanco; de frente/trás
  fica no meio). Só a mídia (`tv.body`) anda — posição do token, câmera de seguir e servidor iguais; desmontar volta aos
  poucos. Assento com âncora que não é a sela (cornaca do mamute) não desloca; o do elefante usa a largura do pescoço.
- Desempenho (mesmo material `animal`, 1 malha visível por montaria, cache por espécie+parâmetros e malha de longe como
  antes; `Skin.add` sem cópias por vértice). Triângulos perto / longe, antes → depois:
  | montaria | perto | longe |
  |---|---|---|
  | cavalo (medieval) | 5.414 → 5.820 (+7,5%) | 2.338 → 2.036 |
  | cavalo de guerra | 5.982 → 6.244 (+4,4%) | 2.522 → 2.248 |
  | cavalo moderno/malhado | 5.486 → 5.892 (+7,4%) | 2.388 → 2.086 |
  | cavalo de tração (sem arreio) | 4.278 → 4.836 (+13%) | 1.842 → 1.644 |
  | mula | 4.964 → 5.504 (+10,9%) | 2.188 → 1.936 |
  | camelo | 4.980 → 5.984 (+20,2%) | 2.096 → 1.912 |
  | lobo | 4.972 → 5.068 (+1,9%) | 2.044 → 1.596 |
  | urso de guerra | 5.416 → 5.216 (−3,7%) | 2.242 → 1.762 |
  | elefante | 6.692 → 7.152 (+6,9%) | 1.670 → 1.660 |
  | mamute (só o animal) | 5.067 → 6.465 (+27,6%) | 2.244 → 2.141 |

  Trava ao surgir (`v6f_perf`, A/B com ORIG=1, pior quadro): 1º cavalo da sessão 93/97 → 98/112/107 ms ("alta"),
  95 → 93 ms (ultra), mesmos programas (6 / 15–17); demais espécies 11–28 ms antes e depois, 0 programas (mamute 1,
  igual). Montagem da malha na página (cache frio): cavalo 12–13 → 17–22 ms (código novo frio), demais 5–9 → 6–16 ms,
  mamute 12–13 → 8–14 ms.
- Arquivos: public/js/vehicles/mounts.js (construtor novo `buildMeshV6`/`makeBody`/`limb`/`shell`, tabelas `BODY`/
  `LEGS`, `legX`/`neckY`, animação, sela/assentos; saiu o construtor antigo do mamute), public/js/vehicles/manager.js
  (cavaleiro no flanco: `_placeRiders`, `_placeBoarding`, `_restoreToken`), public/js/vehicles/models.js (coalheira).
  Novos: tools/qa/tests/v6f_{lib,sheet,close,perf,geo,team}.mjs; tools/qa/v6/f_orig/ (cópia "antes" para A/B; ORIG=1).
- Testes (porta 3366): v6f_sheet pass (antes/depois, 12 folhas), v6f_close, v6f_team pass, v6f_perf pass, v6f_geo (node:
  0 NaN, pesos somam 1); v6b_horse pass, v5l_mounts pass (andaduras quadro a quadro olhadas), smoke pass, spawnhitch sem
  trava (1º carro 59–66 ms/8 programas, como antes), v5j_mammoth pass — é intermitente: em ~1 de 3 rodadas a câmera de
  seguir fica virada e os alvos do laser caem fora da tela; com os arquivos ANTES (ORIG=1) falhou igual em 2 de 3.
  Depois das presas: v6f_sheet pass (12 folhas), smoke pass, v5j_mammoth pass (falhou 2 de 3 rodadas só nos 2 tiros de
  laser, com o mesmo padrão de câmera virada; os outros 10 itens sempre pass).
- Limitações: o cavaleiro continua um plano — de lado/¾ as duas pernas aparecem por cima do flanco (a de longe também) e
  a sombra dele anda junto com o deslocamento (até ~30 cm); a cabeça ainda é peça separada do pescoço (emenda na nuca);
  andaduras continuam senoidais (sem IK: o casco pode deslizar um pouco no chão); pelagem do mamute é um manto com franja
  (não fios) e a do lobo/urso só cor; mamute +27,6% de triângulos (perto do teto de 30%); o 1º cavalo da sessão monta a
  malha ~5–10 ms mais devagar (dentro do ruído da trava, que é a compilação do material); no elefante quem estava no
  assento 1 ("Garupa") de uma mesa salva passa a ir sentado na liteira.
