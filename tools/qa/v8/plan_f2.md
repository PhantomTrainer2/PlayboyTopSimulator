# Plano da Fase 2 (V8) — pacotes, decisões e arquivos

Leia também `tools/qa/v8/brief.md` (regras) e o texto da Fase 2 em `CLAUDE V5 - UPDATE.txt` (linhas 157-205).
Itens numerados em `tools/qa/v8/items.txt`. Ondas de até 3 agentes ao mesmo tempo, arquivos disjuntos.

Onda 1: A1 (regras de combate), B1 (cadáveres + veículos), C1 (containers, itens no chão, drag-and-drop).
Onda 2: A2 (stamina, flip, animais, conversa, carregar, subir em carros), B2 (caminhão de bombeiros), C2 (vasos, cozinha, olho mágico/batidas).
Onda 3: C3 (lago fundo) + verificação do Opus.

Compartilhados (só Edit pequeno, relendo antes): public/js/app.js, server/handlers.js, engine/sceneManager.js,
engine/interaction.js, public/css/app.css, server/mods/destruction.js (api.destruction).

## Decisões fechadas (não reabrir)
- Mestre isento de 2.1b (economia de ações) como já é no combatGate; 2.1a vale para todos quando há token atacante e token alvo.
- 2.1a: mensagem exata "Longe demais para realizar esta ação". Alcance conhecido = def.range da arma (engine/weapons.js), ab.range da
  habilidade, item.range; alcance desconhecido não bloqueia. Melee fora do alcance fora de combate: continua aproximando (não rola antes
  de chegar); se não puder aproximar (combate ativo com restrição, opts.approach false, caminho bloqueado) → bloqueia com a mensagem.
  Espelho no servidor para classes.effect/classes.cond (alcance + 1,5 m de folga).
- 2.1b: 1 ação + 1 bônus por turno (cb.acted / cb.bonus zerados em resetTurnMovement). Rota nova 'combat.spend' {tokenId, kind}
  só do dono do combatente da vez. Arma automática: um gatilho pressionado = 1 ação. Ajuste do mestre settings.combat.attacksPerAction
  (padrão 1). Toast "Ação já usada neste turno".
- 2.1c: room.settings.freeAction (padrão true = comportamento atual liberado). Desligado: fora do combate tático, o modo ação não causa
  dano em ninguém nem no cenário (toast "Modo de Ação Livre desligado pelo mestre"). Ligado: cada golpe/tiro em ação livre rola
  d20+bônus de ataque visível (chat compacto) contra CA do alvo (props: CA 10, ou acerto automático em estruturas); se acertar, rola o
  dano e aplica. fireShot: o d20 substitui o Math.random (penalidade de distância vira modificador no d20). Toggle do mestre nos Ajustes
  de regras (rules/panel.js) + servidor só aceita do mestre.
- 2.1d: novo predicado app.scenes.isDown(e) = isDead(e) || condição caido/caído/prone. Trocar isDead→isDown SÓ nos pontos que bloqueiam
  ação (moveGate, canJump, crouch, gait, deadGate, actionMode, combat.js, classes cast, menus de ação). Visual de morte NÃO muda.
  Toast "🛌 Caído — peça ajuda para levantar". Levantar: mestre (já pode) ou ação "Ajudar a levantar" de outro token a ≤ 2 m
  (rota de servidor nova, remove só caido/prone). Servidor: isDownTok ao lado de deadTok nos guards de ação.
- 2.1e: campos existentes stamina/staminaMax (actions/climb.js). staminaMax padrão vem de Constituição/Vigor
  (app.rules.skill(id,'constitution') normalizado; 0,6–1,8). Correr (Shift 3ª pessoa e arrasto em corrida) gasta; fator de velocidade
  0,55 + 0,45·min(1, st/0,4); em 0 → exaustão 5 s parado com anim ofegante (mãos nos joelhos, nova A.pant em characters/anims.js
  copiando a pose de bathAnims.js), depois só caminha até st ≥ 0,3. Atacar escalando gasta 0,25 por golpe; em 0 solta da parede
  (letGo hurt:'stamina'). room.settings.stamina {tokens:true, monsters:false} + override por token e.staminaOn (diálogo do mestre
  staminaDialog). Sync no máximo 1×/s e só com variação > 0,05.
- 2.1f: ouvir app.events 'move.flip': congela ~0,35 s, app.rules.check(id,'acrobatics',{action:'flip', force:true, dc:12});
  sucesso = anim de flip (A.flip nos bonecos; fx 'spin' em PNG/modelo) visível para todos (app.playFx); falha = queda de mau jeito +
  2 de dano fixos (rota falls com cause 'flip', fixed 2, validada). Adicionar 'flip' em ACTIONS (rules/config.js) ligado.
- 2.1g: ouvir 'animal.attack': montarias (vehicles/mounts.js rig): cavalo/burro/camelo = coice traseiro, lobo = mordida,
  urso = patada, elefante/mamute = tromba/pisada (mamute psíquico mantém o laser). Monstros 2D (e.monster): anim do tokenAnimator +
  som. Som sintetizado novo por espécie. Dano com arco meleeTarget a partir do animal: cavalo 1d8+2, burro 1d6, camelo 1d6, lobo 2d4+2,
  urso 2d6+4, elefante/mamute 3d8. Respeita 2.1a/2.1b/2.1c/2.1d. Visível para todos (fx).
- 2.1h: cabeça gira suave para o interlocutor (talkReaction de actions/social.js decide quem fala); bonecos e GLB; limite ±70°.
- 2.2a: menu de cadáver (filtro global embrulhando app._contextMenu num mod novo): jogador vê só Revistar/Pegar itens, Examinar
  (painel só leitura: nome, ferimentos, condições, causa), Carregar (braços/ombro) e Arrastar (novo estilo 'drag', puxando pelo chão),
  Decapitar/Mutilar (se settings.gore.players ou permissão de jogador). Mestre mantém tudo. Servidor 'gore.corpse' valida morto, ≤ 2,5 m.
- 2.2b: carregar/arrastar cadáver sem teste (garantir); velocidade por Força em gait.js (fator 0,5–0,9; arrastar ×0,85 do carregar).
- 2.2c: veículo ignora cadáver na colisão e faz "lombada" (impulso vertical/pitch curto na suspensão); a pé já passa por cima.
- 2.3a: dano à estrutura atingida (res.id) e ao veículo; postes/cercas tombam fisicamente (novo estado de wreck 'toppled' animado até o
  chão, sem colisor, persistente); anti-atravessar: subpassos para deslocamento ≤ 0,25 m por subpasso; conferir segmentos de lotes
  estáticos/cityLod.
- 2.3b: ragdoll também em vivos (derrubado, depois levanta); arremesso ∝ velocidade × settings.vehicles.throwMul (mestre, 0–5,
  padrão 1; 0 = só passa por cima). Dano proporcional. Rota de servidor validada pela velocidade do veh.sync.
- 2.3c: PV do veículo a 0 → estado "prestes a explodir" (queimando, fuse do explosive do mestre, alarme/aviso). Sair = desvincula na
  hora (sem animação de embarque bloqueando). Na detonação: dano só a quem está no raio (posição atual) naquele instante.
- 2.3d: caixas de colisão escalonadas (capô, teto, porta-malas) nos carros/caminhões; ledgeTop aceita veículo; token em cima do veículo
  anda junto (plataforma móvel) sem ser expulso.
- 2.3e: mangueira montada no caminhão com mira livre pelo mouse (app.aim.dirOf, yaw+pitch, prévia local); jato derruba e mantém
  tokens caídos tremendo enquanto atingidos; molhado local: lista de até 16 pontos (uniform array no patch de superfície existente de
  groundCover — o uniform entra no shader desde o carregamento, nunca troca variante no meio do jogo) + poças brilhantes no chão.
- 2.4*: ver triagem; decisões no prompt de cada pacote.

## Ajustes pós-revisão (advisor)
- Arrastar cadáver (estilo 'drag' em actions/carry.js + server/mods/actions.js actions.carry) vai para A2 (onda 2), junto com 2.2b.
  B1 só põe "Carregar" no menu de cadáver; A2 acrescenta "Arrastar" depois.
- 2.3d inteiro (caixas escalonadas de carros, caminhões E firetruck.js, plataforma móvel em manager.js) é do A2; B2 não toca em
  firewater/firetruck.js meta.boxes nem em vehicles/manager.js além do necessário para a torreta (combinar no prompt).
- 2.1a: rolagens da ficha (_sheetCtx → rollFormula) são o caminho principal: o portão roda ANTES dos dados contra myTargets()[0],
  com alcance derivado (nome da arma → engine/weapons.js; item.range; linha corpo a corpo → 1,9 m; texto de magia "9 m"/"30 ft"/
  "toque" → parse). Teste obrigatório: alvo marcado a 20 m + linha corpo a corpo → nenhum dado rolado.
- 2.1d: isDown NÃO bloqueia encerrar turno, chat, voz, abrir ficha, câmera. Cura que sobe PV limpa caido/prone no servidor.
  Caído de 1 rodada (Investida/Voz de Comando) continua expirando em _tickEffects.
- 2.1e: 'exhausted' é campo sincronizado do token (dono pode escrever no próprio; fora de DEAD_FROZEN).
- 2.4b: servidor continua criando pack:sack (pickup depende disso); só a VISTA do saco mostra o modelo real quando
  inventory.dropped && items.length===1; pilha/saco quando >1; inv.drop junta quedas a ≤ 0,4 m. warmObject + spawnhitch.
- 2.3e: o remendo de superfície (mods/nature.js installMaterialPatch, PATCH.on=true desde o carregamento) já está em todos os
  materiais → um uniform array de pontos molhados dentro de patchSurfaceShader é seguro (ligado por uniform).
- Cada pacote grava rascunho de README em tools/qa/v8/readme_<pacote>.md e o resumo em tools/qa/v8/agents.md.
- Fases 3, 4 e 7 seguem pelo texto do documento (imagens do adendo não vieram).
