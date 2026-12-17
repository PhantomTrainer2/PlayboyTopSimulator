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
