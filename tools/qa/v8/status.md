# Status V8 ("CLAUDE V5 - UPDATE.txt") — por item (IDs de items.txt)

Legenda: ✅ feito e testado · 🔧 feito, falta teste · ⏳ em andamento · ⚠️ parcial · ❌ não feito

## Fase 1 (iniciada 2026-12-01)
Pacotes: S1 fichas/permissões/economia (porta 3901), S2 atalhos/câmera/sidebar (3902), S3 áudio/camadas/paredes (3903); Opus direto: A2c, 1.2b, 1.6g, 1.6h.

| ID | Situação | Notas |
|---|---|---|
| A2c | ✅ | tokenView.js: anel 0,455–0,48 (2,5 cm), opacidade 0,22 parado / 0,55 sob o mouse / 0,85 selecionado; sombra de contato com gradiente radial (CanvasTexture compartilhada). mods/tokenHover.js liga o evento 'hover'. |
| 1.2b | ✅ | ui/dom.js: grupos do menu só abrem por clique (removido pointerenter 450 ms); ESC fecha de qualquer lugar; clique fora já fechava. |
| 1.6g | ✅ | `deco()` usa y como deslocamento e o 'store-sign' já tem o painel a 2,45 m → placas ficavam a ~4,75 m (acima do teto). Nova constante `SIGN_Y_WALL=-0.15` (generators.js) em establishments (shopping, academia, mapa, lojas), hospital (todas as placas) e superFloor (padaria, açougue, corredores 2,6 m, seções). |
| 1.6h | ✅ | city.js storefront: removido +PI (assento olhava a parede); establishments.js fachada: banco de frente para a rua; átrio do shopping: bancos dos dois lados olham o centro; generators.js cantos de quarteirão: banco de costas para o quarteirão (antes ângulo aleatório). Estação (themeCity) e wallMany já corretos. |
| 1.1a | ✅ | Causa: app.css (0,1,1) vencia .sh-input (0,1,0). Padrão novo ardósia #1e222a / texto #f0ede6 / rótulos #e5c07b; contraste ≥ 4,5:1 medido em 5 sistemas × 6 paletas. x5_s1_sheets. |
| 1.1b | ✅ | ui/sheetTheme.js: 9 cores, 5 presets pedidos, Restaurar, aviso de contraste, localStorage; botão 🎨 na ficha e nos Ajustes. |
| 1.1c | ✅ | Trava por ficha (servidor + cliente, 🔒). Condições só mestre/regras: edição livre do jogador recusada; tique de rodada do dono aceito (só combate ativo); habilidades de classe via rota 'classes.cond' (dono do lançador com classe, ≤60 m, rate-limit, só acrescenta). Opus: caído/inconsciente temporários aceitos se o catálogo tem habilidade que os aplica (rodadas ≤ catálogo: caído 1, inconsciente 3); morto nunca. x5_s1_perms. |
| 1.2d | ✅ | Mestre: filtro "Todos os Tokens da Campanha"; jogador: aba 🧍 Meus tokens. |
| 1.3a | ✅ | Menu só do mestre; servidor recusa token novo de jogador (exceto o da própria ficha, 1 por cena). Menus de importação ocultos (na correção). |
| 1.3b | ✅ | Aba Equipamento com preço só para o mestre. |
| 1.3d | ✅ | npc.sell → fila de aprovação do mestre; dar item a outro jogador → oferta/aceite (offline recusa). |
| 1.3e | ✅ | Carteira única no shop.buy; teste ida-e-volta ficha == token. x5_s1_econ. |
| 1.4a | ✅ | keys.js reescrito: tabela única DEFAULT_BINDS (antes/depois em v8/binds.md). Câmeras 1–4; classes Q E Z X C V; animal R; F interagir/entrar; Espaço pulo; Ctrl+Espaço ou Ctrl no ar = flip; Shift correr; Ctrl agacha; Ctrl+Z desfaz. Deslocados: modo ação 5, sacar Tab, recarregar 6, estilo 7, detonar 8; veículo setas 9/0, alerta -, motor =, caçamba \\; câmera giro Ctrl+←/→; ferramentas ; M ' /; gizmo Insert/Home/End. Rótulos no layout real (ABNT2) via getLayoutMap (Opus). Animal/flip = ganchos app.events para a Fase 2. |
| 1.4b | ✅ | validate/rebind recusam duplicado, tecla fixa da mesa e atalho do navegador (Ctrl+W/T/N/R, F5, F11, F12, Alt+F4…), alerta e não salva. x5_s2_binds_node + x5_s2_keys. |
| 1.3c | ✅ | setCameraMode('follow') só em token controlável; mestre livre. |
| 1.2a | ✅ | Trava de transição + 1 resize (antes 34–40 por rajada de 20 cliques) + gravação com debounce + reset na troca de cena; mestre e jogador. x5_s2_sidebar. |
| 1.6a | ✅ | resetInputState em blur/visibilitychange/pointercancel/lostpointercapture/troca de cena/entrar-sair de veículo (câmera, OrbitControls, arrasto, modo ação). x5_s2_input. |
| 1.6b | ✅ | Pitch ±1,5 rad com folga contra o chão; cabeça até 65° e o corpo gira pelo excedente. Rampa/colina não testadas. |
| 1.6e | ✅ | Sentado arrastado levanta (servidor libera o assento) antes de mover; cadeira fica livre. |
| 1.6f | ✅ | Laser do elefante psíquico: TTL por relógio, pool devolvido em blur/remoção, decal só no chão. |

Verificação do conjunto (Opus, 2026-12-01, porta 3904): node --check em todos os JS alterados; x5_s2_binds_node, smoke (0 erros, 98 FPS), x5_s1_perms, x5_s2_keys, x5_s3_camadas = pass.
Pendente para o regresso final: testes antigos que disparam KeyboardEvent só com `key` (sem `code`), ex. v5e_perms, precisam mandar `code`; v5d_mouselook falha por overlay "Preparando gráficos" (ambiental).
| 1.5a | ✅ (limite) | Um AudioContext; EC/NS/AGC + channelCount 1; resumeNow() após getUserMedia/statechange/visibilitychange; monitor "ouvir minha voz" desligado por padrão e forçado off ao parar mic; limitador master -1,5 dB/20:1; dica Windows "Comunicações → Não fazer nada" + Bluetooth no painel de voz. Teste x5_s3_mic 5 ciclos sem vazamento. Headless não reproduz ducking/HFP. |
| 1.5b | ✅ | clubMusic espacial (área r=24, inner 5) na caixa/pista mais próxima: 1,0 a 2 m, 0,46 a 15 m, 0 a 60 m. Trilha do mestre segue global (de propósito). x5_s3_musica. |
| 1.5c | ✅ | Oclusão fracionária: livre 20 kHz; porta/janela aberta ~10–14 kHz; 1 parede ~750 Hz −8 dB; 2 ~560; 3+ ~450; portais de portas abertas; rampa suave. x5_s3_oclusao. Limite: 2D (pisos entre andares não contam). |
| 1.2c | ✅ | sceneManager LAYERS + mods/layers.js (seletor na topbar do mestre, padrão Jogo, localStorage): Jogo = zonas ocultas e sem raycast; Áudio = só reverb/sinal/som; Cenário = tudo menos zonas de áudio. x5_s3_camadas. Ressalva: creative.js:240 tem picker próprio. |
| 1.6d | ⚠️ | Bug real corrigido: levels.js setShadowOnly + staticLots deixava parede invisível para sempre (19 paredes). Rede _repairWalls, folga na esfera do lote, andar do token seguido nunca cortado. Sintoma geral não reproduzido no headless (sem GPU). x5_s3_paredes. |
| 1.6c | ✅ (já existia) | books/examine.js + books/stage.js centralizam por Box3 (center/size). |

Fechamento (P1, 2026-12-01): x5_opus_p1 19/19 — 403 placas internas em 24 mapas (pior 2,62 m, limite 2,9), 140 bancos sem frente para parede (mutação 180° reprova), menu não abre no hover e ESC fecha, anel 0,22/0,55/0,85 + screenshot conferido. Bancos de praça desenhada (fromDrawing) olham o centro. Dicas de tecla do app passam a vir do registro (app.keys.label); Guia de uso.txt e README atualizados. creative.js respeita a camada do mestre.

## Fase 2 (iniciada 2026-12-01; dono: "Continue, só pare no limite de créditos ou no fim de tudo")
Triagem: 3 agentes de leitura (2.1 / 2.2–2.3 / 2.4).

| ID | Situação | Notas |
|---|---|---|
| 2.1a | ✅ | A1: engine/combatRules.js + app.rangeGate; ficha (alcance pela arma/texto "9 m"/"30 ft"/toque), attackTarget, actionMode, cast() e servidor classes.* (+1,5 m). Teste: alvo a 20 m + linha corpo a corpo = nenhum dado. x5_a1_rules. |
| 2.1b | ✅ | A1: combat.spend (servidor) + app.combatSpend; 1 ação + 1 bônus/turno (attacksPerAction em Regras do combate); arma automática = 1 ação/gatilho; chip Ação/Bônus na barra; mestre isento. |
| 2.1c | ✅ | A1: settings.freeAction (padrão ligado) no painel de regras; desligado = sem dano fora de combate; ligado = d20+bônus vs CA no chat, dano só se acerta. Ressalva: ficha oculta ao jogador → CA 10. |
| 2.1d | ✅ | A1: scenes.isDown; Caído bloqueia mover/atacar/itens (cliente+servidor), não bloqueia fim de turno/chat/ficha/câmera; "Ajudar a levantar" ≤ 2 m; cura de 0→>0 limpa; sem visual de morte. Mestre isento. |
| 2.2a | ✅ | B1: mods/corpse.js — jogador vê só Revistar/Inventário/Carregar/Examinar (painel só leitura)/Decapitar/Mutilar (permissão 'mutilate' ou gore.players); rota gore.corpse ≤ 2,5 m. Ponto de extensão app.corpseMenu (Arrastar = A2). x5_b1_corpse 20/20. |
| 2.2c | ✅ | B1: morto fora da colisão do veículo; solavanco visual determinístico (só veículos com rodas). |
| 2.3a | ✅ | B1: subpassos ≤ 0,25 m (40 m/s não atravessa, lotes estáticos ok); dano à estrutura (parede ≤ 34% PV/batida); poste/semáforo/placa/cerca tombam (wreck 'toppled', persiste ao recarregar). x5_b1_veh 25/25. |
| 2.3b | ✅ | B1: settings.vehicles.throwMul 0–5 (slider do mestre em Ajustes › Veículos); rota veh.runover validada pela velocidade do veh.sync; ragdoll de vivo que levanta; 0 → 0 m, 1 → 3,5 m, 3 → 28 m. |
| 2.3c | ✅ | B1: PV 0 → vehicle.doom com pavio do mestre (faixa "explode em N s" + bipe); sair desvincula na hora; detonação ejeta quem ficou e fere só o raio no instante; detonação única. |
| 2.4a | ✅ | C1: pack:chest novo + caixão/sarcófago ocos com tampa animada e conteúdo 3D (12 + pilha); "Conteúdo" do mestre (container.fill, 11 categorias); refém/vampiro/mímico viram token ao abrir; armadilha 2d6 uma vez; lixeiras guardam; sacola de lixo (6 espaços) nas mãos. Pendente: baú legado do propView ainda sem conteúdo visível (ver onda 3). |
| 2.4b | ✅ | C1: vista do pack:sack mostra o modelo real com 1 item; 2+ = saco; inv.drop junta a ≤ 0,4 m; pré-carregamento no ócio. spawnhitch sem programas novos. |
| 2.4c | ✅ | C1: dropTargets — chave (mochila/mão/mestra) destranca e é consumida; tábuas barricam no lado do personagem (3/lado, 15 PV); fusível→gerador; controle→ar-condicionado sem consumir. Ressalva: fusível/controle só da mochila. |
| 2.3e | ✅ | B2: mira livre yaw+pitch com prévia local (~6 msg/s), arco balístico; canhão do teto com assento de operador; jato derruba e faz tremer (token.hosed, levanta ~1,8 s; mestre desliga jetKnock); molhado local 16 pontos (uniform no remendo de superfície, sem programa novo: 158→158) + poças; jato para em parede. Entrar em veículo em chamas/destruído recusado. x5_b2_hose/aim, v5q2_fire, hitch pass. |
| 2.1e | ✅ | A2: fôlego por CON/Vigor (0,6–1,8), corrida 4,8→3,3 m/s com fôlego baixo, exaustão 5 s com pose ofegante sincronizada, só anda até recuperar; monstros sem por padrão, toggles 🫁; atacar escalando gasta 25% e solta em 0. Nota: OP padrão (VIG 1 = +3) dá 1,56 de fôlego. x5_a2_stamina. |
| 2.1f | ✅ | A2: Ctrl no ar/Ctrl+Espaço → congela, Acrobacia CD 12; sucesso gira; falha cai e −2 PV pelo servidor (falls cause 'flip'). Sem frames de spritesheet (boneco 3D). x5_a2_flip. |
| 2.1g | ✅ | A2: R — cavalo/burro coice, lobo mordida, urso patada, elefante tromba; anim + som + dano com alcance/economia/ação livre; monstro 2D animal. x5_a2_animals. |
| 2.1h | ✅ | A2: quem escuta vira a cabeça para quem fala (±70°, suave), bonecos; ramo GLB sem teste. x5_a2_talk. |
| 2.2b | ✅ | A2: carregar/arrastar cadáver sem teste; velocidade pela Força; estilo 'drag' (só em morto) no menu de cadáver. x5_a2_carry. |
| 2.3d | ✅ | A2: caixas escalonadas (capô/cabine/caçamba) em carros, caminhões e bombeiros; ledgeTop sobe; plataforma móvel (anda junto). Opus: manager.js não trata quem está em cima como pedestre (antes era atropelado). x5_a2_cars/movelimit; x5_a2_carride pass (acompanha, não é atropelado). |
| 2.4d | ✅ | C2: vaso/pia quebrados deixam cacos e toco de cano persistentes; jato sai da ponta do cano; jogador conserta com ferramenta (caixa/chave inglesa) + teste 'repair' verificado no servidor; mestre "🔧 Consertar (mestre)" único (leak.fix, inclui hidrante). x5_c2_leaks. |
| 2.4e | ✅ | C2: cozinhar não comestível → explosão cômica (som, partículas, fuligem), settings.cooking {boom, damage, radius, quiet}; 0 = só cômico. x5_c2_cook. |
| 2.4g | ✅ | C2: olho mágico (madeira/velha/metal, portas de parede) com PeepholePass próprio (fisheye, reflexo, vinheta circular), ±35°, ESC/botão direito saem; batidas fortes do mestre/monstro ≤ 2 m (3×, loop) com som posicional, tremor e poeira. Ressalvas: pular/agachar não bloqueados ao espiar; porta-objeto sem olho mágico. x5_c2_peephole/knock. |
| 2.4f | ✅ | C3: escavação real do heightfield (op 'carve', botão "⛏ Escavar leito", automático ao criar lago/pântano/rio; mapas antigos iguais até escavar); tokens nadam/mergulham até o leito real; madeira boia, metal afunda (posição pelo servidor, server/mods/buoy.js); carro afunda ~3 s e o motor morre; respingos. Baú legado usa a vista do pack:chest. Ressalvas: encolher lago deixa o buraco; degraus de ~8 cm no fundo (8 bits). x5_c3_*. |

## Fase 3 (iniciada 2026-12-02) — plano em tools/qa/v8/plan_f3.md
| ID | Situação | Notas |
|---|---|---|
| 3.2 | ✅ | F: ui/panels/fowPanel.js (botão 🌫️⚙ no topo do mestre + seção Visão): sliders com número, cor + 4 presets, densidade, brilho explorado, raio global (limita escuro/térmica/detecção), alcance por token, área, 3 estilos por uniform (tático, volumétrico animado, desfoque com pass pré-compilado); envio só ao soltar. 0 programas novos ao alternar. x5_f_fow 23/23. Ressalva: bordas por parede continuam duras (só o raio é suave). |
| 3.3b | ✅ | F: mods/smartGrid.js — 0,05 parada, cheia em construção/combate, focos sob o cursor (6 m) e tokens selecionados (4 m); toggle "Grade inteligente". Grade no terreno: pacote V1. x5_f_grid 17/17. |
| 3.1a | ✅ | S: engine/vistaRing.js — anel de horizonte 1 draw call (montanhas, colinas, floresta, skyline com janelas à noite, nenhum), funde com o horizonte/névoa; environment.vista 'auto' pelo nome da cena + seletor "Horizonte". x5_s_vista. |
| 3.1b | ✅ | S: 3 camadas de nuvens (cirros, cúmulos com base sombreada, fiapos) sempre em movimento; cloudCover/skyColor do mestre; painel 🌤️ de 1 clique (Alvorada, Dia, Golden Hour, Crepúsculo, Noite; cobertura; cor; Limpo/Neblina/Chuva/Neve). x5_s_sky 20/20. |
| A4.1–A4.4 | ✅ | V1: engine/floraRing.js (anel instanciado em volta da câmera, 13 desenhos para toda a flora; antes 34–80), build/floraArchetypes.js (4 camadas, 16 espécies, 5 arquétipos de flor, zonas cromáticas com fusão), material único vtt-flora-1 (gradiente, translucidez, ondas + brilho de vento, pisoteio uTramplePositions[16]), pólen/sementes (mods/floraFx.js), máscaras estrada/piso/água, campo do mestre no mesmo anel. 0 programas novos; GPU igual ou melhor. Ressalvas: teste antigo v6a_grass depende de gch[].mesh (quebra); flower-field/grass-patch legados seguem no sistema antigo. A4.3: pétalas/momiji já vinham de grass.fall. |
| 3.3c | ✅ | (revisão GPU: uniform uTerrQ pelo preset — baixa 1 leitura, média 2ª leitura ≤32 m, alta/ultra microrelevo com fade 34/46 m; 0 programas ao trocar preset; cidade +5–14% GPU, floresta empata; spawnhitch igual ao ORIG — ambos falham 1× no pico do caminhão, preexistente.) |
| 3.3c (detalhe) | ✅ | V2: chão PBR com altura/normal/rugosidade, 2ª leitura rotacionada (sem repetição), bordas por height-blend, microrelevo (sulcos/pedras/raízes), faixa de terra 0,4 m no pé das paredes (até 48 por uniforms), meio-fio (build/curbs.js + mods/curbs.js, 1 malha, só cidade gerada; cyberpunk sem). 0 programas novos pintando/criando parede. Risco: custo de GPU em mapas grandes → V2 pondo atrás de uniform de qualidade + fade por distância. |
| 3.4 | ✅ | V2: brotos na junção parede/chão; hera engine/ivy.js + mods/ivy.js (1 desenho, auto/on/off por cena, por parede, vento, fora de portas/janelas); árvores orgânicas (tubo retorcido contínuo, casca em relevo, copas assimétricas; espécies momiji e matsu); fogo/frutos/pétalas mantidos (v5j_trees pass). Ressalva: hera "auto" depende do nome da cena (gerar dentro de cena existente → usar "Sempre ligada"). |
| A3a | ✅ (parcial nos outros mapas) | V2: Japão feudal 37 pack:* de árvore → gerador orgânico (sakura/matsu/momiji). Ainda há pack:sakura/momiji/niwaki/ginkgo/sugi/matsu em themes.js, places/gen.js e onsen → Fase 7 (apelidar para primitive 'tree'). |
| grade no terreno (3.3b) | ✅ | V1: uGridFocus/uGridBase copiados do GridShader do mundo (contrato app.smartGrid). |
| 3.3a | ✅ (desvios) | S: sol ≤ 45° por padrão (ajustável), sombra do sol 1024/2048/4096/4096 por preset sem programa novo, bias −0,0005, hemisfério #7da2cc/#4a3f35. Desvios intencionais: PCFShadowMap mantido (regra do projeto; no r186 PCFSoft = PCF) e névoa continua no pós-processo (FogExp2 recompilaria tudo). Presets ganharam grassDensity/grassRadius. |

## Fase 4 (iniciada 2026-12-02) — plano em tools/qa/v8/plan_f4.md
| ID | Situação | Notas |
|---|---|---|
| A2a | ✅ | P-FACE: causa = featureFrame normalizava HC.ax (~0 no perfil) → olho/íris/cílios colapsavam; novo eixo HC.axn/axs; fv2 também tinha recorte que cortava o olho. 0 falhas em 170 casos (antes 64). x5_pf_eyes. |
| A1 | 🔧 (falta emenda) | P-FACE: desvios dos presets a 30%, hw/fh salvos presos 0,93–1,07, razão do crânio 0,76–0,94 (384 combinações), orelhas/pescoço seguem a maxila. Emenda pescoço-ombro = contorno do tronco (body.js) → P-BODY. x5_pf_ratio/presets. |
| A1 emenda | ✅ | P-BODY: drawTorsoSkin sem aresta de cima (torsoOpenPath); sem linha na base do pescoço nas 8 direções (x5_pb_s2). → A1 completo. |
| A2b | ✅ | P-BODY: glúteos com pelvisCurve G1 (smoothSeg, sideToHip/FromHip); pior quebra de ângulo 53,5° → 25,7° (x5_pb_glute), masc/fem, nu/calça/saia. |
| 4.1c | ✅ | P-BODY: toon 5,50 cabeças (fem 5,44); ombro/cintura 1,62, cintura/quadril fem 0,64; polegar legível, pés em perspectiva (footProj); sliders hw/fh 0,93–1,07; gear.js usa HC.axs. Ressalva: todos os sprites toon mudam de proporção (cache em memória se renova). |
| 4.1b | ✅ (enquadramento → P-PIPE) | P-BODY: paint/centaur.js — barril de 7 seções, 4 patas IK (joelho/curvilhão, boleto, quartela, casco), cauda com balanço, ordem de profundidade em 8 direções, humano cortado na cintura; passo lateral de 4 tempos andando, galope de 4 batidas correndo. Crina (opcional) não feita. Correr/atacar tocam a borda do quadro → auto-enquadramento do P-PIPE. x5_pb_cent 2272 quadros 0 erros. |
| 4.2 | ✅ (ressalvas) |
| 4.1a | ✅ (deitado/morto iguais ao antigo — x5_pp_lying; clique/menu de contexto certos, vazio do quadro não seleciona nem rouba clique — x5_pp_pick) | P-PIPE: characters/framing.js — quadro por receita/animação medido nas 8 direções (humano comum: quadro fixo, custo 0); quadros cortados na borda 1814–2012 por receita → 0 (humano, centauro, Vanguarda, Sucata, Renegados); humano +0,2–2,3% de altura aparente (≤3%). Memória +41% num conjunto misto (humano +7%, centauro +53%, Vanguarda +65%), LRU mantido. Bestiário doll compensa escala/base. Criaturas de terror mantêm quadro antigo. Interruptor PP / __ppOff. |
| 4.1d | ✅ | P-PIPE: contorno #181412 ~3 px em H=768 (1 px em 128), linha interna 40% mais escura, 3 tons (base, sombra fria, rim), sombra de contato elíptica nas folhas/prévias (desligada no token em cena: virava mancha com alphaTest). Custo total ×1,10 (limite 1,25). Corrigidos: retângulo claro na costeleta (hair/hairV3), faixa pálida no cotovelo dobrado (body.js paintTube), ombreiras largas da Vanguarda e escudo-torre na cor da Ordem. |

## Fase 6 (iniciada 2026-12-07) — plano em tools/qa/v8/plan_f6.md
| ID | Situação | Notas |
|---|---|---|
| 6.1 tetos/fachadas + 3 camadas | ✅ | U-B: build/rooftops.js + rooftopKit.js (platibanda, HVAC com duto, caixa d'água, mastro/antena, claraboia, casa de máquinas, exaustor), vidro roughness 0,1 com recuo (todas as janelas), marquises (facades.js); sujeira 0,4 m (engine/buildingDirt.js, malha global, vale p/ mapas antigos); interiores falsos (engine/fakeInterior.js, 1 material, atlas em cache, parte acesa à noite; só prédios regenerados); emissivos (build/glowKit.js). Cidade média: desenhos +4–8%, GPU igual, 0 programas novos em jogo. Cyber/horror/medieval sem teto/interior falso. |
| 6.2 hospital, escola, igreja, mercadinho, supermercado, açougue, restaurante | ✅ | U-B: conforme o texto (lista em agents.md). Escola: stripSchoolWeapons — 0 armas em 17 083 entidades (3 estilos×3 tamanhos×3 sementes; antes havia revólver/faca/pistola nas receitas dos NPCs). Placas de seção do supermercado ≤ 2,85 m (forro 3,0). Estacionamento/doca do supermercado, fonte da biblioteca e jardim da igreja só na versão avulsa (lote da cidade → U-A). |
| 6.2 biblioteca, shopping | ✅ parcial | U-B: biblioteca neoclássica completa, mas escadaria rasa (porta no nível do piso); shopping com pele de vidro curva, ACM, letreiro 3D, domo, telões, palmeiras — falta luz própria no chafariz (asset em assetPack2.js). |

## Fase 5 (iniciada 2026-12-04) — plano em tools/qa/v8/plan_f5.md
| ID | Situação | Notas |
|---|---|---|
| 5.1a | ✅ | D1: teto real (abóbadas "Abóbada (teto)" sólidas p/ climb.js) + paredes climb:false + perímetro fechado nas 4 masmorras ('dungeon' antiga via build/dungeonShell.js re-registrada, catacumbas, enigmas, modular). x5_d1_escape 100%. Enigmas: gate E/OU, requires, timerSec, iscas, fragmentos de pista, dificuldade fácil/médio/difícil; validação no servidor. x5_d1_chain 20/20. Ressalva: masmorra antiga com teto 340→471 desenhos (GPU igual). |
| 5.2a | ✅ (desvio) | D2: build/tavern.js + tavernAssets.js + mods/tavern.js — 14×18 m, soco de pedra 3,2 m, enxaimel com balanço 0,4 m, porta dupla, balcão 5 m, lareira 2,5 m, 5 mesas comunais + 2 redondas, 3 lustres de roda, mezanino com escada e 4 quartos (quarto 2 com baú), loja/estalajadeiro; 6 PointLight (antes 12). Token vai da rua ao quarto 2. Desvio: telhado de duas águas a 45,5° com cumeeira 9,6 m (uma água a 45–50° em 14 m daria 12,6 m). Decoração fundida sem colisão. |
| 5.2b | ✅ | D2: build/roundTower.js (castelo/portões/muralha/mapa torre): relevo 3D, talude, seteiras, escada em caracol caminhável (cada lance = entidade stairs helicoidal → menu Subir/Descer, duplo clique), ameias como entidade roof, telhado cônico opcional, porta a 1,5 m do eixo. levels.js ganhou stairPath/hélice; cityLod lodKeep. Seletor Forma/Telhado cônico no diálogo (tipo torre). Determinismo: 0 diferenças fora das torres (18 casos). Testes: x5_d2_tower, v7y3_tower, w4_torres_subida 34/34, v8w2_C_towers 30/30, w3_torres_bau, smoke ✅. Limitação: espiral não dispara animação onStairs; v5t_stall large estourou 900 s (cidade moderna, sem torres — rever na regressão). |
| 5.2c | ✅ | D2: build/stallGoods3d.js — 17 mercadorias 3D (geometria compartilhada, 3 malhas por barraca como antes), toldo desbotado com franjas em barracas medievais/fantasia; japonesas/modernas iguais. Nenhum balcão vazio. v7w2c_stalls, v8w2_C_market, w3_feira pass. |
| 5.1b | ✅ | D1: mods/puzzleBuilder.js + server/mods/puzzleBuilder.js — paleta (sala, porta, chave, placa, alavanca, alçapão com dano, gatilho, tocha, baú, parede secreta, inscrição, condição), setas causa→efeito, testar/resetar, modelos. Rotas pb.* só do mestre. x5_d1_builder 20/20. |
| 5.1c | ✅ | D1: 'dungeon-modular' — 4 zonas (guarda+escada, celas, interrogatório/alquimia, cripta/poço), abóbadas com arcos, pilares, canaletas com grade, 20 props novos, luz azul fria + tochas (≤3 luzes por sala, ≤1 com sombra), ratos, gotejar. 173 desenhos (0,51× a antiga). Ressalva: escada do posto é cenário. Testes v5t2_puzzle/puzzle2 ajustados (câmeras ficavam fora das paredes de 4,5 m). | P-WAR: 5 facções (Vanguarda do Bastion 2,4 m com 5 Ordens e 5 armas; Horda da Sucata; Renegados do Abismo; Enxame Quitinoso e Legião do Sepulcro como criaturas), 6 estátuas 3D (0 programas novos), mapas de guerra com "Facções em conflito", seletores no criador de personagem e de monstros; 'dusk'→'afternoon'. Ressalvas: ombreiras menos largas de frente, escudo-torre sem cor da Ordem, Enxame 2D bípede, 1ª geração "todas" 6,4 s (compilação?). x5_pw_*. |

## Fase 7 (Japão) — plano em plan_f7.md (2026-12-08)
Fila (máx. ~3 agentes): D3b (cidade medieval monumental) → J-A (feudal: pagode, terreno A3b, neblina, inverno, outono) → J-B (onsen + vegetação, depois do U-C) → J-C (Tóquio + cyberpunk A5, depois do U-A) → Fase 8.
| item | estado | nota |
|---|---|---|
| A3b terreno / ishigaki / fosso | ⏳ | J-A |
| 7 pagodes 3-5 andares | ⏳ | J-A |
| 7 Torre de Tóquio | ⏳ | J-C |
| 7 vegetação japonesa + alias pack:* | ⏳ | J-B |
| 7.1 feudal primavera/outono | ⏳ | J-A |
| 7.2 onsen | ⏳ | J-B |
| 7.3 manhã com neblina | ⏳ | J-A |
| 7.4 inverno | ⏳ | J-A |
| 7.5 Tóquio | ⏳ | J-C |
| 7.6 cyberpunk + A5 bloom/janelas | ⏳ | J-C |
