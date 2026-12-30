# Status V9 ("Caludio V6.txt") — por item (IDs de items.txt)

Legenda: ✅ feito e testado · 🔧 feito, falta teste · ⏳ em andamento · ⚠️ parcial · ❌ não feito

## Fase 1 (iniciada 2026-12-16)
Pacotes: A trovão/áudio/energia (3400-3419) · B névoa/pegadas/AoE (3420-3439) · C janelas/compra (3440-3459) · D paredes/distância (3460-3479) · E NPCs borrados (3480-3499)

| ID | Situação | Notas |
|---|---|---|
| 1.2a | ✅ | Revisado. y9_thunder: antigo falha (5 a 11 programas no quadro do raio), novo passa (0). Anel das magias aquecido (app.js + forceSinglePass em vfx.js): ver out/y9thunder_new4.json. |
| 1.2b, 1.5c, 1.5d | ✅ | Revisado. y9_audio_range e y9_ac_power: antigo falha, novo passa. Fogo até ~14 m (incêndio grande até 36), ar-condicionado até 10 m. Cena antiga: ar sem circuito segue só o quadro geral. |
| 1.4a–1.4e | ✅ | Revisado. y9_fow_slope, y9_fow_third, y9_aoe_snow e y9_footprints: antigo falha, novo passa. x5_f_fow passa (agora espera o aquecimento de shaders; 180 programas antes e depois). |
| 1.5a, 1.5b | ✅ | Diff revisado pelo Opus em 2026-12-17. y9_windows e y9_shop_buy: antigo falha, novo passa. x5_s1_econ, x5_ua_buy, v7w1_shops e smoke passam. Avisar o dono: mochila cheia recusa compra; comida fora de restaurante vai para a mochila; baú antigo (chest.take/put) segue no caminho antigo. |
| 1.1a | ⚠️ | Parede externa e casca nunca saem do desenho; câmera em 3ª pessoa nunca fica dentro da parede (opção de parar nas paredes em Ajustes, desligada). Sweep: 0 perdas na vila, hospital, masmorra, shopping e cyberpunk; na cidade 2 de 801 paredes internas (~100 px) somem em uma pose, causa não achada. |
| 1.1b | ✅ | Grama 50/85/110/130, objetos 110 a 200 m, portas 80 a 150 m, árvore completa até 60 m; carros seguem em ~150 m. Custo em alta: vila ~+27% de tempo de quadro (tática 548→972 chamadas), cidade ~+13%. Acima da meta interna de 10%, aceito porque o pedido é ver mais longe e nunca esconder parede. |
| 1.1c | ⚠️ | Histerese de 10% e trocas em parcelas. Sem esmaecimento (dithered fade) nos objetos; o pisca no limite não foi remedido no código final. |
| 1.3 | ✅ | y9_npc_sharp: alta passa (24/24 em 1,5 s; antigo deixa 14 sem nitidez). Ultra/DPR 1,5 passa 3 de 3 com o preset já salvo (PRE=1). TROCAR para ultra no meio do jogo ainda reprova em "nuncaMostraBorrao": a tela congela ~1,5 s (2,5 s no código antigo) e ~3 NPCs próximos ficam borrados até ~2,7 s. |

PAUSA 2026-12-16 ~23:59 a pedido do dono. Nada commitado.

PAUSA 2, 2026-12-17 ~14:20, a pedido do dono. Nada commitado. Fechados: 1.2a, 1.2b, 1.5a a 1.5d. Pendencias: smoke falhando desde 13:48 (geracao do mapa), y9_footprints falha no codigo novo (14:08), planos D (1.1) e E (1.3) nao entregues.

FECHAMENTO DA FASE 1, 2026-12-17 ~18:15. Bateria final na árvore completa: smoke, tokenhitch, spawnhitch, v7s2_aim_perf, x5_pp_pick, w4_vis_anim_attacks, v5w_perf, x9_pc_first_ultra, x9_pc_ultra_alta, y9_fow_slope, y9_footprints, y9_npc_sharp (alta) e y9_walls_cam passam. v5d_mouselook falha igual com todo o public/js do commit anterior (falha antiga). Regressão completa não foi rodada.

## FASE 2 (2026-12-21). Código pronto, revisado e testado. Commitado em 2026-12-22.

| Item | Estado | Notas |
|---|---|---|
| 2.1a | ✅ | Borda = área da cena + terrenos + fundo (shared/mapEdge.js; servidor posGuard.js). Mestre livre; quem já está fora pode voltar ou deslizar. NPC/trânsito/montaria movidos pelo servidor não passam pela borda. |
| 2.1b, 2.1d | ✅ | groundGuard.js: altura nunca abaixo do relevo + volta à última posição válida. Porão/caverna preservados. |
| 2.1c | ⚠️ | Ninguém afunda em ladeira íngreme. NÃO há limite/suavização de inclinação caminhável. Fresta de escada não reproduzida em 36 tipos de prédio. |
| 2.1e | ✅ | sweepCircle (varredura contínua com deslize). Fuzz com 5 sementes: 0 atravessamentos. |
| 2.1f | ✅ | Encosta sempre do lado do personagem, a raio + 3 cm da face. |
| 2.1g | ✅ | losGate no corpo a corpo, tiro, ficha e habilidades. Janela fechada barra corpo a corpo; tiro passa e quebra o vidro. Conferido no cliente; o servidor não confere. |
| 2.1h | ✅ | freeStand: ponto de levantar livre (taverna: 42 de 80 ruins antes, 0 agora). flushMove grava a posição antes de sentar/encostar. |
| 2.2a | ✅ | Escalar só com F; vence a ação mais perto à frente. |
| 2.2b | ✅ | Espaço pousa em cima de mesa, mureta, carro e borda de chafariz (colisor em anel nos 3 chafarizes). Correndo, passa por cima. |
| 2.2c | ✅ | Teto fantasma: vila 39 → 0; cidade 0. |
| 2.2d | ✅ | 1d6 a cada 3 m, 3 m seguros, máx. 20d6, ligado por padrão. Água funda (≥ 1 m) não machuca. |
| 2.2e | ✅ | Rola em ladeira ≥ 20°, 1d4 a cada 3 m; soma com a queda se terminar em borda. Morrer no meio do rolamento pode voltar o corpo ao ponto de partida (não medido). |
| 2.2f | ✅ | Margem até 0,35 m andando, até 1,3 m com Espaço. Morto, Caído ou fora do turno não sai. |
| 2.3a–2.3c | ✅ | deathState.js no servidor: limpa escalada, desmonta, deita. |
| 2.3d | ✅ | NPC morto não vende/compra/recebe; montaria morta não bloqueia. Corpo humano atravessável, sem "lombada". |
| 2.3e | ✅ | Clique desarmado na mira = ação do F. aim.js: cada botão tratado em separado (direito + esquerdo). |
| 2.3f | ✅ | lift: teste de Força, inclinação de até 18°, item escondido (45% ou lista do mestre). "Empurrar" inclina, não desloca. Objeto escalável: Levantar só no menu. |
| 2.3g | ✅ | Tensão 0 = peixe escapa na hora. |
| 2.3h | ✅ | Só existia na piada do lixo; o item é "Bota velha". |
| extra | ✅ | water/ice.js: acima de ~109 FPS ninguém entrava no gelo (defeito antigo). y9_f2_ice_node: antigo 0 m, novo 4 m. |

| extra | ✅ | net/socket.js: com a tela presa (mapa novo preparando shaders) o prazo de 15 s vencia com a resposta já entregue ("Tempo esgotado", mapa pela metade). Defeito antigo; y9_f2_timeout_node: antigo falha, novo passa. |

BATERIA FINAL (out/y9f2fim, repetições em out/y9f2rep, comparação com o último commit em out/y9f2cmp): Node 12 de 12. Navegador: 41 rodadas, 34 passaram direto.
- rolledge, water (2 mapas) e fkey: os testes mediam antes de o cenário carregar, ou punham o boneco dentro de uma mesa; testes corrigidos, passam.
- smoke: era o prazo de 15 s (acima); passa 3 de 3 depois da correção.
- v5p_shop: falha igual no último commit (teste não escolhe quem recebe o item, exigido desde a Fase 1).
- v5w_perf: oscila igual nas duas versões (1ª rodada falha, 2ª passa; p50 7 ms nas duas).
- y9_f2c_npcdead dá PASS=false só por M_noTrade, caso informativo que o plano exclui (condição gravada no token é apagada pela ficha automática).
Não medido: dois clientes reais ao mesmo tempo em combate, Ultra, ponteiro travado de verdade na mira, custo do bloqueio de ataque em cidade grande.

AJUSTES DEPOIS DA BATERIA (última revisão; repetidos no navegador: repro, climb, ontop, v5k_sit, w4_vis_anim_attacks, todos passam):
- 2.1g: ataque de animal (tecla R) também respeita parede (mods/animalAttack.js).
- 2.1h: o ASSENTO também avança (até 0,3 m) quando a cadeira está encostada na parede (furniture.js clearBack; y9_f2_seat_node 8/8; checagem H3b nova no y9_f2a_repro).
- physics.near devolvia a mesma lista para todos: o gancho da mureta agora usa lista própria (podia trocar a lista de quem estivesse no meio de outra consulta).
- README: escalada pelo F, objetos baixos, queda, sair da água, levantar móvel.
- Node repetido depois dos ajustes: 12/12.
- 2.1h: banco de dois lados colado na parede: senta de costas para ela (H3b pegou 2 de 72 lugares; agora 0).
FPS da vila (y9_f2_vila_custo, 3 ângulos, 2 rodadas por versão alternadas): último commit 32 a 46, versão nova 37 a 54; desenhos iguais (~550/1130/740), JS por quadro um pouco menor na nova. Sem perda. Triângulos ~8% a mais na nova (4,8 a 5,0 mi contra 4,3 a 4,6 mi; o antigo também varia ~6% entre rodadas): causa não investigada.
"Tempo esgotado" ao gerar a vila: a corrida existe no código antigo, mas só apareceu em cargas da versão nova.

## Pausa 30/12 (~14:45): o que foi ao GitHub SEM prova completa no navegador
Tudo passa em Node; smoke no navegador ok (74 fps, 0 erros). Falta no navegador:
- F4: `v9/f4_nav.sh` inteiro, `y9_f4_pecas2_p5c_folha`; defeito aberto: "Ctrl+Y refaz" no painel Flora (desfazer funciona).
- F5: P0 (`y9_f5_espiral`, `y9_f3a_torre`, `w4_torres_subida`, `v7y3_tower`), P7 (`y9_f5_cozinha`), P8 (`y9_f5_masmorra`, `v7y_cave`, `v8y_cavewalk`), `y9_f3p_boxes`.
- F7: P1 (`y9_f7_spinner`), P2 (`y9_f7_boate` PART=moderna/cyber/fotos/salvo e OLD=1). A 1ª rodada de `y9_f7_boate` PART=moderna parou com TypeError dentro do próprio teste: consertar o teste antes de concluir algo sobre a porta.
- F3: `v9/f3_final.sh nav 3691`.
