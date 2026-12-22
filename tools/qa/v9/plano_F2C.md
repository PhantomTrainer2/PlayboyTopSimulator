# Plano F2C — bloco 2.3 da Fase 2 (V9, "Caludio V6.txt" §2.3, linhas 70–80)

Arquiteto: Opus, investigação de 2026-12-21. Servidor de teste: http://localhost:3440. O código atual é o HEAD (public/ e
server/ sem mudança local), então "falha no código atual" = falha no HEAD.

**Correções de SERVIDOR e a prova "antes":** OLD=1 não serve (routeHead só troca JS do cliente). A prova "antes" está em
tools/qa/out/f2c_*_antes*.json. O implementador muda server/, REINICIA o PRÓPRIO servidor (nunca a 3000 nem a porta de outro
agente) e roda tudo de novo.

**Decisões do dono:** ele autorizou fazer tudo e revisar no final. Onde havia escolha, este plano usa o padrão mais sensato,
marcado como **[PADRÃO]** (lista no §4).

## 0. Resumo por item (ordem de implementação: menos risco e mais impacto primeiro)

| # | Item | Causa | Prova (falha hoje) | Correção | Arquivos | Risco |
|---|---|---|---|---|---|---|
| 1 | 2.3h "Peixe Bota" → "Peixe Bosta" | o ÚNICO "peixe-bota" do projeto é a piada mostrada quando se pesca lixo (water/fishing.js:319). O lixo em si chama "Bota velha" (fishData.js:42) | PROVADA: y9_f2c_fish → h=false (peixeBota=1) | trocar o texto | fishing.js | nenhum (nada em save, mapa ou teste usa o nome) |
| 2 | 2.3g tensão 0 → escapa na hora | reel() só conta linha frouxa com progresso > 5% e espera 3,2 s (fishing.js:427-428). Sem recolher, o progresso cai e o peixe NUNCA escapa | PROVADA: y9_f2c_fish A e B: tensão 0 por 8 s, pesca continua | escapar com tensão ≤ 0 + aviso "FROUXA" | fishing.js | pesca um pouco mais difícil (o aviso compensa) |
| 3 | 2.3d NPC morto vende/negocia | (a) NPC morto por JOGADOR (dano zera o PV da ficha automática) não ganha pose 'dead', porque só o dono ou o mestre gravam (actions/death.js:157-166). Se não for hostil, todos os clientes o veem VIVO (sceneManager.js:541-549). (b) a ação padrão (duplo clique/F) abre a loja sem olhar morte (mods/shops.js:352). (c) servidor: buyCore não olha se o VENDEDOR morreu (server/mods/shops.js:375); npc.sell usa isDeadToken, que não vê condição de morte (itemlib.js:178); money.pay não olha o destinatário (invlink.js:369) | PROVADA: y9_f2c_npcdead (morto pela jogadora: isDead=false no mestre e na jogadora, loja abre, compra ok; morto pelo mestre: loja abre, compra ok) e y9_f2c_srv_node d1/d2/d3 | servidor grava pose 'dead' no NPC morto pelo PV/condição (mod novo) + checagens em buyCore, npc.sell e money.pay + ação padrão da loja olha isDead | server/mods/deathState.js (NOVO), server/mods/shops.js, server/mods/itemlib.js, server/mods/invlink.js, public/js/mods/shops.js | baixo |
| 4 | 2.3d "parede dura" | corpo HUMANO não bloqueia (tokens não são segmentos de colisão). MONTARIA morta guarda a caixa de colisão do animal em pé (vehicles/manager.js:440-449) | corpo: NÃO reproduzido (frac=1,0). Montaria morta: PROVADA (frac 0,765) | montaria morta sem caixa | public/js/vehicles/manager.js | baixo |
| 5 | 2.3b morrer escalando | climb.js:452 só apaga o estado LOCAL na morte; persistDeath (actions/death.js:104-118) não limpa `climbing`; o servidor guarda `climbing`; depois do reviver dollMedia.js:295 volta a "climb_idle". Queda > 4 m: o ragdoll põe o corpo no chão local, o servidor recusa ("Longe demais", server/mods/gore.js:161) e o corpo fica no ar | PROVADA: y9_f2c_death 2ª rodada: B1 (2,65 m) e B2 (5,5 m) com climbing no servidor; depois do reviver anim = climb_idle no chão; B2: servidor y=5,506 até depois do reviver. srv_node b1/b2 | servidor limpa `climbing` na morte e libera a descida do ragdoll de quem morreu escalando | server/mods/deathState.js (NOVO), server/mods/gore.js (1 linha), public/js/mods/deathFall.js (NOVO) | baixo; NÃO mexe em climb.js (2.2) |
| 6 | 2.3c morrer montado | nada solta o morto da montaria: persistDeath não mexe em vehicleId; o ragdoll é pulado com vehicleId (gore/death.js:119); _placeRiders cola o corpo na sela; veh.sync leva o corpo junto (server/mods/vehicles.js:221-225) | PROVADA: y9_f2c_death C1/C2 (vehicleId fica, corpo na sela, anim dead_seat, y 1,547) e srv_node c1/c2/c3 (corpo anda 5 m com o cavalo; NPC com PV 0 segue montado) | servidor desmonta na morte (só mount:*) | server/mods/deathState.js (NOVO) | baixo; carro/caminhão NÃO muda (V5 82) |
| 7 | 2.3a morto se mexe | WASD/pulo/console já bloqueados (V6 24). Caminhos reais: corpo levado pela montaria (item 6) e corpo "no ar" no servidor depois de queda > 4 m (item 5) | WASD e pulo: NÃO reproduzidos (A1/A2: local = servidor; o deslocamento de ~1,8 m depois da morte é o deslize do ragdoll V5 83, de propósito). Montaria: PROVADA (srv_node c2) | itens 5 e 6; garçom morto andando: 1 linha (suspeita por leitura) | public/js/mods/npcWalkers.js | baixo |
| 8 | 2.3e interagir mirando desarmado / 3ª pessoa | (a) na mira (Y) com ponteiro travado, aim.js:163-167 engole TODO clique, e fire() (156-161) volta sem arma. (b) 3ª pessoa: clique num objeto que o PRÓPRIO personagem cobre na tela pega o próprio token (interaction.js:378, pick sem filtro) | PROVADA: y9_f2c_interact E1 (porta não abre) e E3c (pick = "Heroi"). F na mira (E2) e clique em ponto livre (E3) já funcionam | clique desarmado na mira = ação do F no que está na retícula; clique com ponteiro travado vale no centro; em 3ª pessoa o pick ignora o próprio token | public/js/mods/aim.js, public/js/engine/thirdPerson.js (1 linha), public/js/engine/interaction.js (~4 linhas) | médio-baixo (armado continua atacando) |
| 9 | 2.3f levantar/empurrar com Força | mecânica nova | ESPECIFICAÇÃO: y9_f2c_lift_node f1/f2 falham ("Mensagem desconhecida: lift.try") | ação 'lift' (Força) + server/mods/lift.js + public/js/mods/lift.js + tabela 'under' do loot | §2.9 | médio (novo); sem shader novo, sem luz |

## 1. Testes criados (tools/qa/tests/) e resultado no código atual

Comandos, a partir de tools\qa (navegador: um por vez, pela trava; nunca QA_NOLOCK):
```
node run.mjs http://localhost:<porta> tests/y9_f2c_fish.mjs     out/f2c_fish     > out/f2c_fish_depois.json
node run.mjs http://localhost:<porta> tests/y9_f2c_npcdead.mjs  out/f2c_npcdead  > out/f2c_npcdead_depois.json
node run.mjs http://localhost:<porta> tests/y9_f2c_death.mjs    out/f2c_death    > out/f2c_death_depois.json
node run.mjs http://localhost:<porta> tests/y9_f2c_interact.mjs out/f2c_interact > out/f2c_interact_depois.json
node tests/y9_f2c_srv_node.mjs  <porta>    (Node puro, sem trava; precisa do servidor com o código novo)
node tests/y9_f2c_lift_node.mjs <porta>    (Node puro; especificação do 2.3f)
```
Cada um imprime `pass` (por item) e `PASS`. Resultado hoje (HEAD), em tools/qa/out/:

- **f2c_fish_antes.json** — g_A, g_B e h = false.
  - Nos dois casos a tensão chega a 0 e a pesca continua 8 s sem aviso.
  - No caso B o progresso voltou a 0 antes dos 3,2 s, então o peixe nunca escapa.
- **f2c_npcdead_antes.json**:
  - V (morto pela jogadora com um golpe): PV -3, condição "inconsciente", pose null, isDead=false no mestre e na jogadora,
    a loja abre e shop.buy dá ok. npc.sell e social.talk já recusam no servidor, que conta PV ≤ 0 como morto.
  - V2 (morto pelo mestre, pose 'dead'): a loja abre e shop.buy dá ok.
  - Colisão: corpo humano frac=1,0 vivo e morto. Cavalo morto frac=0,765 (bloqueia).
  - O caso "M" do navegador não vale: a condição foi gravada no token, mas a ficha automática (server/mods/npcsheets.js)
    manda. O caso certo está no srv_node d3.
- **f2c_death_antes2.json** (2ª rodada, com o teste de Escalar forçado a passar como em v5d_climb):
  - B1 (2,65 m): servidor com climbing; corpo no chão só alguns segundos depois (pelo ragdoll); reviver → anim
    "climb_idle" no chão.
  - B2 (5,5 m): servidor com climbing e y=5,506 mesmo depois do reviver; local no chão em "climb_idle".
  - C1/C2: vehicleId fica, corpo na sela (y 1,547, "dead_seat").
  - A1/A2: ver item 7.
  - A 1ª rodada (f2c_death_antes.json) teve B1 inválido, porque o teste de Escalar falhou no dado.
- **f2c_death_antes3.json** (3ª rodada: critério do A1 corrigido, espera de 11 s nos casos B). pass:
  - B1_clear=false, B1_ground=true (2,6 m ≤ 4 m: o ragdoll assenta), B1_revive=false;
  - B2_ground=false (servidor em y=5,527 até depois do reviver), B2_revive=false;
  - C1_unmount, C1_stays e C2_unmount = false;
  - **A1_still=true**: de 5 s a 7 s depois da morte, com W apertado, deslocamento 0 e local = servidor. Confirma "não
    reproduzido";
  - A2_ground=true.
- **f2c_interact_antes2.json**: E1=false, E2=true, E3=true (clique num ponto livre da porta), E3c=false (pick devolveu "Heroi").
- **f2c_srv_antes.json** — falham b1, b2 ("Longe demais"), c1, c2 (corpo de x=8 para x=13 junto com o cavalo), c3, d1, d2 e
  d3. Só o controle d4 (vendedor vivo vende) passa.
- **f2c_lift_antes.json** — f1 e f2 falham. f3–f6 passam por acaso (mensagem desconhecida) e precisam continuar passando.

## 2. Correções (arquivo, linha, mudança exata)

Regras para todos:
- Comentário novo com prefixo "V9 (2.3x)".
- `node --check` em todo JS alterado.
- `node smoke.mjs` precisa continuar passando.
- Arquivos compartilhados: só Edits pequenos.

### 2.1 — 2.3h (fishing.js:319)
- `'Bom… pelo menos não é um peixe-bota.'` → `'Bom… pelo menos não é um peixe-bosta.'`
- **[PADRÃO]** O nome do item "Bota velha" (fishData.js:42, chave `bota`) não muda: o pedido fala do nome "peixe bota", e o
  único lugar com esse nome é a piada. Se o dono quiser trocar o item também, basta mudar o `name` da linha 42; a chave fica,
  então não quebra save.
- Aceite: y9_f2c_fish `pass.h` = true (0 "peixe-bota", ≥ 1 "peixe-bosta").

### 2.2 — 2.3g (fishing.js)
- Linhas 427-428: trocar as duas linhas por
  ```js
      // V9 (2.3g): linha frouxa (tensão zerada) = o peixe escapa NA HORA (antes: 3,2 s e só com progresso > 5%, ou seja, quase nunca)
      if (S.tension <= 0) { stop('🐟 A linha ficou frouxa e o peixe escapou.', 'info'); return; }
  ```
- Linha 235: tirar `slackT: 0,`.
- Linha 8 (cabeçalho): "linha frouxa demais por muito tempo = o peixe escapa" → "linha frouxa (tensão zerada) = o peixe
  escapa na hora".
- **[PADRÃO]** Aviso antes do zero, porque agora não há folga: na linha 445, `T > 0.86 ? 'SOLTE!' : T < 0.15 ? 'FROUXA —
  recolha!' : ...`; na linha 442, a cor `T < 0.15 ? '#5ab0ff' : ...`. Só texto e cor de DOM.
- Folga real (0,7/s com o botão solto):
  - da zona vermelha (0,86) até 0: 1,2 s;
  - logo depois de fisgar (tensão 0,3): só 0,43 s, que foi o medido no caso A. Quem "toca" ESPAÇO para fisgar e solta perderia
    o peixe quase sempre.
- **[PADRÃO]** Na linha 292 (`hook()`): `S.tension = 0.3` → `S.tension = 0.5`, com o comentário
  `// V9 (2.3g): começa mais esticada — ~0,7 s até zerar se soltar logo após fisgar`. Não é atraso depois do zero: o
  escape continua no mesmo quadro em que a tensão zera.
  - Custo: segurando um peixe forte na arrancada, chega a 1,0 cerca de 0,15 s antes; o "SOLTE!" continua em 0,86.
- O aviso "FROUXA" usa `T < 0.2`, não 0,15 (~0,29 s antes do zero).
- O servidor não muda: stop() já manda water.fish.lost (fishing.js:257).
- Aceite: y9_f2c_fish g_A e g_B = true, ou seja, sessão encerrada ≤ 300 ms depois de a tensão chegar a 0, com aviso "frouxa".

### 2.3 — 2.3d comércio/negociação com morto
1. **server/mods/shops.js**, em buyCore, logo depois da linha 376 (`const { e, shop } = shopOf(room, msg);`):
   ```js
       // V9 (2.3d): vendedor morto (pose 'dead', PV zerado ou condição de morte) não vende — vale também para a compra já aprovada (shop.decide)
       if (e.kind === 'token' && (api.isDeadTok || api.isDeadToken)?.(room, e)) throw new Error(`${e.name || 'O vendedor'} está morto — não vende nada.`);
   ```
   `api` está no escopo de register (o arquivo já usa api.shops/api.inventory).
2. **server/mods/itemlib.js:178**: `api.isDeadToken?.(room, npc)` → `(api.isDeadTok || api.isDeadToken)?.(room, npc)`.
3. **server/mods/invlink.js:369** (money.pay): a condição passa a ser
   `(to.hidden || (api.isDeadTok || api.isDeadToken)?.(room, from) || (api.isDeadTok || api.isDeadToken)?.(room, to))`.
   O mestre continua isento.
4. **public/js/mods/shops.js:352**: acrescentar `&& !app.scenes.isDead?.(e)` na condição do `app.defaultActions.push`.
   - O menu de contexto do jogador já é filtrado para o cadáver (mods/corpse.js).
   - O mestre segue com o menu completo e pode abrir a loja do morto para editar.
5. **Causa principal:** §2.5 (deathState.js) grava `pose: 'dead'` no NPC (token sem dono jogador, sem `glory` e sem `ko`)
   quando ele passa a estar morto pela ficha (PV ≤ 0 ou condição de morte). sceneManager.isDead, embrulhado por
   actions/death.js, fica verdadeiro em todos os clientes, e a loja, a conversa e os menus param sozinhos. A pose também faz
   o corpo continuar deitado depois de recarregar a página. Hoje ele volta de pé.

Não muda: saquear/revistar o cadáver (server/mods/inventory.js:152, mods/corpse.js), carregar o corpo, reviver
(death.js revive tira pose e condição e devolve 1 PV) e social.talk, que já recusa morto.

Aceite:
- y9_f2c_npcdead: V_deadForAll, V_noTrade e V2_noTrade = true. M_noTrade é só informativo.
- y9_f2c_srv_node: d1, d2 (pose 'dead' gravada + compra recusada) e d3 = true; d4 continua true.

### 2.4 — 2.3d "parede dura": montaria morta (public/js/vehicles/manager.js)
- Linha 443: `const key = (trunkOpen ? 'o' : 'c') + (view.e.collider === 'none' ? 'n' : '') + (mountDead(view.e) ? 'd' : '');`
- Linha 447: só preenche segActive se `view.e.collider !== 'none' && !mountDead(view.e)`.
- `mountDead` está no mesmo arquivo (linha 40). A montaria viva continua com a caixa.
- Aceite: y9_f2c_npcdead `deadHorseWalkThrough` = true (frac ≥ 0,95).
- **[PADRÃO]** O corpo humano continua atravessável, como já é hoje, porque não existe "parede dura" nele. A "lombada" (degrau
  visual de 10–20 cm ao passar por cima) NÃO entra: mudaria a altura do andar, que é do bloco 2.1.

### 2.5 — 2.3b + 2.3c (+ 2.3a e 2.3d): passagem para MORTO decidida no servidor
**NOVO server/mods/deathState.js** — o servidor carrega sozinho, em ordem alfabética depois de actions.js. Esboço fechado:
```js
// V9 (2.3a/b/c/d): estado de MORTE decidido no servidor — só na PASSAGEM vivo → morto (nunca desfaz o que o mestre fizer depois):
//  · escalando → limpa `climbing` e libera, por 20 s, o ragdoll a descer mais de 4 m (o corpo vai ao chão via gore.ragdoll);
//  · montado em ANIMAL (mount:*) → desmonta: vehicleId/seat/mountId null, corpo a 0,9 m do lado do animal, deitado de costas;
//    carro/caminhão NÃO (V5 82: morre sentado no veículo);
//  · NPC (sem dono jogador) que morre pela FICHA (PV ≤ 0 ou condição de morte; ex.: morto por jogador) → grava pose 'dead'.
// Gatilhos: (1) a pose 'dead' sendo gravada (persistDeath do dono/mestre, glory, horror); (2) a ficha passando de viva a morta.
// Mestre que depois levanta, monta ou pendura o corpo de propósito NÃO é desfeito (não há gatilho).
export function register(api) {
  const { entityChangeHooks, actorChangeHooks, applyEntityChanges, roomOpenHooks, scheduleSave } = api;
  const SYS = { user: { id: null, name: 'Sistema' }, cid: 'server' };
  const DEAD_IDS = new Set(['dead', 'morto', 'morta', 'morte', 'unconscious-dead']); // o mesmo de server/mods/actions.js:74
  const isMount = e => e?.kind === 'prop' && /^mount:/.test(e.primitive || '');
  const players = room => new Set(Object.values(room.state.users || {}).filter(u => u.role === 'player').map(u => u.id));
  const isNpc = (room, t) => { const pl = players(room), a = t.actorId && room.state.actors[t.actorId];
    return ![...(t.ownerIds || []), ...(a?.ownerIds || [])].some(u => pl.has(u)); };
  /** Ficha morta: PV ≤ 0 (mesma regra de isDeadToken, handlers.js:255-261) ou condição de morte. */
  function sheetDead(a) {
    if (!a) return false;
    const hp = a.data?.pv ?? a.data?.hp ?? a.data?.vida;
    const cur = hp && typeof hp === 'object' ? hp.value ?? hp.atual ?? hp.current : null;
    if (typeof cur === 'number' && cur <= 0 && (hp.max ?? hp.maximo ?? 1) > 0) return true;
    return (a.effects || []).some(f => DEAD_IDS.has(String(f?.conditionId || '').toLowerCase()));
  }
  const drops = new Map(); // `${roomId}|${tokenId}` → { t, y }
  const beside = (m, seat) => { const yaw = m.rotation?.[1] || 0, s = (seat ?? 0) % 2 ? -0.9 : 0.9;
    return [+(m.position[0] + Math.cos(yaw) * s).toFixed(3), m.position[1], +(m.position[2] - Math.sin(yaw) * s).toFixed(3)]; };
  function settle(room, sid, t, npcPose = false) {
    if (!t || t.kind !== 'token' || t.glory || t.ko) return; // finalização em curso / desmaiado: caminho próprio (gore.js)
    const sc = room.state.scenes[sid]; if (!sc) return;
    const ch = {};
    if (t.climbing) { ch.climbing = null; drops.set(room.state.id + '|' + t.id, { t: Date.now(), y: t.position?.[1] ?? 0 }); }
    const m = t.vehicleId ? sc.entities[t.vehicleId] : null;
    if (isMount(m) || (t.mountId && !t.vehicleId)) {
      Object.assign(ch, { vehicleId: null, seat: null, mountId: null, board: null, deathStyle: { k: 'back', v: 0 } });
      if (m) ch.position = beside(m, t.seat);
      if (m && (t.seat ?? 0) === 0 && m.vehicle?.driverCid) applyEntityChanges(SYS, room, sid, m, { 'vehicle.driverCid': null });
    }
    if (npcPose && t.pose !== 'dead' && isNpc(room, t)) { ch.pose = 'dead'; ch.expression = null; }
    if (Object.keys(ch).length) applyEntityChanges(SYS, room, sid, t, ch);
  }
  // (1) a morte sendo gravada (idempotente: na 2ª passada não sobra nada a limpar)
  entityChangeHooks.push((client, room, sid, e, changes) => { if (e?.kind === 'token' && changes.pose === 'dead') settle(room, sid, e); });
  // (2) a ficha passou de viva a morta (dano de jogador no NPC, condição de morte aplicada)
  actorChangeHooks.push((room, before, actor, changes) => {
    if (!Object.keys(changes).some(k => k === 'data' || k.startsWith('data.') || k.startsWith('effects'))) return;
    if (sheetDead(before) || !sheetDead(actor)) return;
    for (const [sid, t] of api.invLink?.tokensOf?.(room, actor.id) || []) settle(room, sid, t, true);
  });
  // saves antigos: morto que ficou com `climbing` (montaria antiga não: pode ser corpo posto no cavalo pelo mestre)
  roomOpenHooks.push(room => { let n = 0;
    for (const sc of Object.values(room.state.scenes || {})) for (const t of Object.values(sc.entities || {}))
      if (t.kind === 'token' && t.climbing && (t.pose === 'dead' || (api.isDeadTok || api.isDeadToken)?.(room, t))) { delete t.climbing; n++; }
    if (n) scheduleSave(room); });
  api.deathState = {
    /** gore.ragdoll: morreu escalando há ≤ 20 s → aceita descer até 80 m (nunca subir mais de 0,3 m). */
    dropOk(room, t, p) { const d = drops.get(room.state.id + '|' + t.id); return !!d && Date.now() - d.t < 20000 && p[1] <= d.y + 0.3 && p[1] >= d.y - 80; },
  };
}
```
**Notas para o implementador conferir:**
- (i) `roomOpenHooks`, `entityChangeHooks`, `actorChangeHooks` e `scheduleSave` estão no objeto api (handlers.js:1536).
- (ii) "Poupar" (gore.js:273-296) devolve 1 PV, "Desmaiar"/"ko" grava `ko: true` e "Desarmar" devolve 1 PV. Nenhum deles
  dispara a pose. A finalização em curso tem `glory` e é pulada.
- (iii) Jogador com PV ≤ 0 NÃO ganha pose pelo servidor **[PADRÃO]**: em Ordem Paranormal PV 0 é "morrendo", e o dono e o
  mestre já gravam a morte pelo death.js. Limpar escalada e desmontar vale para todos.
- (iv) Token SEM ficha com condição no próprio token: hoje quase não existe, porque o mestre cria e o token ganha ficha
  automática (server/mods/npcsheets.js). Fica fora; esse token só recebe a limpeza se a pose 'dead' for gravada.
- (v) Se o srv_node c3 continuar falhando depois da correção, conferir se o índice `invLink.tokensOf` está marcado como sujo
  no entity.create do núcleo (handlers.js) para o token recém-criado.
- (vi) `t.mountId` é legado (só é limpo, nunca gravado).

**server/mods/gore.js:161** — trocar a condição por:
```js
    if (d > maxD || (Math.abs(p[1] - t.position[1]) > (recOk ? 8 : 4) && !api.deathState?.dropOk?.(room, t, p))) throw new Error('Longe demais');
```

**NOVO public/js/mods/deathFall.js** (reserva para mesa com ragdoll desligado ou ragdoll que não chegou ao chão):
```js
// V9 (2.3b): morreu escalando e o servidor limpou `climbing`. Se em 9 s o corpo ainda estiver no ar no servidor (ragdoll desligado
// nos Ajustes ou queda interrompida), quem controla o corpo manda a posição do chão logo abaixo (gore.ragdoll aceita: deathState.dropOk).
export function install(app) {
  const st = app.store;
  app.scenes.on('entity.changed', (e, changes) => {
    if (!e || e.kind !== 'token' || !changes || !('climbing' in changes) || changes.climbing !== null || !app.scenes.isDead(e)) return;
    const users = st.state?.users || {};
    const playerOwned = (e.ownerIds || []).some(u => users[u]?.role === 'player' && users[u]?.online);
    if (!(st.isGM ? !playerOwned || st.ownsEntityStrict?.(e) : st.ownsEntityStrict?.(e))) return;
    setTimeout(() => {
      const x = st.entity(e.id);
      if (!x || !app.scenes.isDead(x) || x.climbing) return;
      const [px, py, pz] = x.position, g = app.scenes.surfaceHeightAt(px, pz, py + 0.3, x.id);
      if (!Number.isFinite(g) || py - g <= 0.3) return; // o ragdoll já assentou
      app.socket.request('gore.ragdoll', { sceneId: st.viewSceneId, tokenId: x.id, position: [px, +g.toFixed(3), pz], facing: x.facing || 0 }).catch(() => { });
    }, 9000);
  });
}
```
Conferir a assinatura de `app.scenes.on('entity.changed', (e, changes) => …)` em actions/exits.js:114 (mesmo padrão).

**NÃO mexer:** climb.js (2.2), movement.js (2.1/2.2), actions/death.js. O cliente já obedece o servidor:
- `climbing` null → exits.js:114 limpa a animação presa e dollMedia sai de "climb_idle";
- vehicleId null → manager._releaseRider devolve o corpo.

**Aceite:**
- y9_f2c_srv_node: b1, b2, c1, c2 e c3 = true.
- y9_f2c_death:
  - B1_clear, B1_ground, B1_revive, B2_ground, B2_revive, C1_unmount, C1_stays e C2_unmount = true; A2_ground continua true.
  - O teste já espera 11 s depois da morte nos casos B (ragdoll + reserva de 9 s do deathFall).
  - A1_still: o teste mede de 5 s a 7 s depois da morte, com W ainda apertado (o deslize do ragdoll já acabou): deslocamento
    ≤ 0,05 m e local = servidor. Já PASSA hoje (3ª rodada) e precisa continuar passando.

### 2.6 — 2.3a extra: garçom/barista morto andando (public/js/mods/npcWalkers.js:102)
- Acrescentar `|| app.scenes.isDead?.(e)` na lista de "não anda".
- Suspeita por leitura: a lista tem sit/lie/sleep/vehicle e NÃO tem morto. Não reproduzido em teste.
- Teste sugerido para o implementador: restaurante gerado, matar o garçom; `view._walk.walking` false em ≤ 2 s.

### 2.7 — (sem item; a numeração segue a do resumo)

### 2.8 — 2.3e interagir mirando desarmado / em 3ª pessoa
1. **public/js/engine/thirdPerson.js**, logo depois de `runDefault` (linha 52): expor a ação do F.
   ```js
     app.thirdPerson = { interact: (e, ev) => runDefault(e, ev), labelFor: e => labelFor(e), current: () => cur?.e || null }; // V9 (2.3e): a mira desarmada usa a mesma ação do F
   ```
2. **public/js/mods/aim.js** (já importa THREE, linha 14). Em fire() (linhas 156-161), trocar `if (!def) return;` por
   `if (!def) { interactAtReticle(v); return; } // V9 (2.3e): desarmado, o clique esquerdo na mira INTERAGE`
   e, antes de fire():
   ```js
     // V9 (2.3e): o que está na retícula (centro da tela), até 2,6 m do corpo e sem parede no meio — a mesma ação do F
     const _ctr = new THREE.Vector2(0, 0);
     function interactAtReticle(v) {
       const hit = app.scenes.pick(_ctr, e => e.id !== v.e.id);
       const e = hit?.entity, T = app.thirdPerson;
       if (!e || !T || !['door', 'window', 'prop', 'token'].includes(e.kind) || /^(veh|mount):/.test(e.primitive || '')) return; // veículo: o F cuida
       // só o que o F faria (rótulo do F): parede, chão, decoração e token sem ação padrão NÃO abrem menu nenhum
       if (e.kind === 'token' ? !app.interaction.defaultActionFor?.(e, null) : !T.labelFor(e)) return;
       const p = v.displayPos;
       if (Math.hypot(hit.point.x - p.x, hit.point.z - p.z) > 2.6 || Math.abs(hit.point.y - p.y) > 2.6) return;
       if (app.reach?.blocked?.(v.e, e)) return;
       T.interact(e);
     }
   ```
   Armado continua atacando, porque o ramo com `def` não muda, e o modo ação (actOn) também não.
3. **public/js/engine/interaction.js:67-70**, em `ndc(ev)`: com o ponteiro travado, o clique vale no centro (a retícula), e
   não onde o mouse estava ao travar (clientX/Y ficam congelados).
   ```js
     ndc(ev) {
       if (document.pointerLockElement === this.dom) return this.pointer.set(0, 0).clone(); // V9 (2.3e): câmera pelo mouse/mira
   ```
4. **public/js/engine/interaction.js:378**, em `_downSelect`: em 3ª pessoa o jogador clica "através" do próprio
   personagem (prova: E3c, o pick devolveu "Heroi"). O padrão usado é o mesmo da linha 518.
   ```js
       const fid = !this.store.isGM && this.cameras.mode === 'follow' ? this.cameras.followTarget?.e?.id : null; // V9 (2.3e)
       const hit = this.scenes.pick(ndc, fid ? (x => x.id !== fid) : null);
   ```
- Aceite:
  - y9_f2c_interact: E1, E2, E3 e E3c = true.
  - Acrescentar ao teste: clique desarmado na mira apontando para a PAREDE e para o CHÃO → nenhum menu de contexto aberto
    (`document.querySelector('.ctx-menu, .context-menu')` nulo; conferir a classe real do menu em app._contextMenu) e nada muda.
  - Regressão a acrescentar no teste: token com arma (`equipped.weaponId`); clique na mira → a porta NÃO muda e
    `app.arms.action.attackWith` é chamado.
- O teste simula o ponteiro travado (document.pointerLockElement devolve o canvas), porque o Edge sem janela não trava de
  verdade. Isso está escrito no próprio teste.

### 2.9 — 2.3f levantar/empurrar móvel pesado com teste de Força (mecânica nova)
**Regra:**
1. public/js/rules/config.js, depois da linha 21 (`flip`):
   `lift: { label: 'Levantar/empurrar (Força)', icon: '💪', key: 'strength', dc: 13, on: true }, // V9 (2.3f)`
2. server/mods/rules.js:9 (DEFAULT_ON): acrescentar `lift: true`.

**[PADRÃO] Atributo = Força** (o pedido diz "teste de Força da ficha"). Chave 'strength' de rules/systems.js (SYSTEM_MAP),
sem mudança:

| Sistema | Atributo | Rolagem |
|---|---|---|
| D&D 5e | `attr:for` | d20 + mod |
| Tormenta20 | `attr:FOR` | d20 + mod |
| Ordem Paranormal | `attr:FOR` | FOR d20, fica o maior |
| CoC 7 | `attr:FOR` | % |
| Genérico | `attr:FOR` | — |
| Sistema próprio | heurística for/str/forca/strength/fue/fuerza | — |

- Sem ficha, o teste é pulado (`skipped`) e o servidor aceita (requireCheck, server/mods/rules.js:43-47).
- O mestre é isento e troca a perícia ou a CD na tela de regras, como nas outras ações.

**CD pelo tamanho** (calculada no cliente, como destroy/climb/repair): volume da caixa local (actions/furniture.js
`localBox` × escala da raiz).
- < 0,15 m³ → CD 10
- < 0,6 m³ → CD 13
- < 1,5 m³ → CD 15
- < 3,5 m³ → CD 18
- maior → "Pesado demais" (não rola)
- `prop.liftDc` (mestre) vence o cálculo.
- Limitação conhecida, igual às ações atuais: o servidor confere `ok` do teste, não a CD.

**NOVO server/mods/lift.js** — `handlers['lift.try'] = (client, room, msg)` com `{ sceneId, tokenId, propId, rollId?, skipped? }`:
1. Token do cliente (ou do mestre); recusa se morto (api.isDeadTok), caído (api.isDownTok), em veículo (`vehicleId`),
   escalando, sentado em móvel (`furniture`) ou carregando alguém (`carry`).
2. Alvo "levantável":
   - `prop.liftable === true/false` (mestre) vence.
   - Senão: `primitive`/`name` bate
     /table|mesa|desk|crate|caixote|caixa|box|barrel|barril|rock|pedra|stone|boulder|rocha|shelf|estante|bookcase|cabinet|arm[aá]rio|chest|ba[uú]|sof[aá]|bench|banco|trunk/i
   - E NÃO é: floor/roof/stairs, `mount:`/`veh:`, cama (conflita com "esconder embaixo"/`concealed`), `interact.locked`,
     `gmOnly`, nem móvel com alguém sentado ou escondido (`furniture.id === prop.id` em algum token).
3. Distância chata ≤ 2,2 m e |dy| ≤ 1,5 m. Sem parede no meio: `api.reach.check(client, room, sceneId, propId, tokenId)`
   (devolve a mensagem ou null).
4. Intervalo de 3 s por token.
5. `api.rulesCheck.requireCheck(client, room, msg, 'lift', tok)` lança erro com teste falho, expirado ou ausente.
6. Achado **[PADRÃO]**:
   - `prop.lifted` já existe → `{ ok: true, found: [] }` (a 2ª vez só inclina: "Nada embaixo").
   - Senão, sorteia UMA vez e grava `prop.lifted = { at, by }`:
     - (a) `prop.under` (lista do mestre) vence;
     - (b) senão, rng com semente `prop.id`: 55% de nada; nos outros 45%, 1 item de
       `fillLoot('under', { theme, seed: prop.id, id: prop.id })[0]`.
   - Tema: `scene.lootTheme` (se o mestre puser) || pelo sistema da mesa (dnd5e/tormenta20 → 'medieval';
     coc7/ordem-paranormal → 'horror') || 'modern'.
   - Importa `fillLoot` de '../../public/js/build/loot.js' (dados puros; server/mods/places.js já importa esse arquivo).
7. Entrega **[PADRÃO]**:
   - Saquinho no chão (todos veem, qualquer um pega), no mesmo formato de inv.drop (server/mods/inventory.js:470-478):
     `createEntity('prop', { name, primitive: 'pack:sack', position, rotation: [0, r, 0], scale: [0.5, 0.5, 0.5], collider: 'none', inventory: { slots: 4, items, dropped: true } })`.
   - Posição: borda do móvel do lado do token, ≤ 1,2 m do centro.
   - Broadcast de `entity.created`, igual a inventory.js:476.
8. Efeito para todos (mesmo `fx()` de broadcast que gore.js usa): `{ type: 'prop.lift', id, dir: [x, z] (do token para o
   móvel), ok: true }`.
   Devolve `{ ok: true, found: [nomes] }`.

**public/js/build/loot.js** — tabela nova `under` em T, antes da linha 67, no mesmo formato `gen(...)/I(...)`:
- modern: Moeda perdida, Chave pequena, Bilhete dobrado, Brinco, Isqueiro, Pilha, Foto antiga
- medieval: Moedas de cobre, Chave enferrujada, Anel de latão, Dado de osso, Pergaminho dobrado
- horror: Dente, Chave pequena, Foto rasgada, Bilhete manchado, Boneca sem olhos
- japan: Moeda mon, Omamori, Grampo de cabelo
- cyber: Chip de memória, Créditos escondidos, Cartão de acesso

Em SLOTS: `under: 4`.

**NOVO public/js/mods/lift.js** — cliente:
- Menu de contexto (`app.contextMenuProviders.push`, padrão de mods/actions.js:360): "💪 Levantar / olhar embaixo (Força)"
  para prop levantável a ≤ 2,2 m do token que age (`app.inventory?.actingToken?.()`).
- F: `app.interactLabelProviders` devolve "Levantar (Força)" e `app.defaultActions.push` faz a ação SÓ quando o prop não tem
  outra ação padrão (sem `interact.type` real e `furnitureSpec` null). Não rouba o F de abrir baú, armário, loja ou sentar.
- Fluxo:
  ```js
  const r = await app.rules.check(tokId, 'strength', { action: 'lift', dc, label: 'Levantar' });
  ```
  - `r.ok === false` → toca o efeito de falha localmente (balança 5° por 0,4 s) e avisa "Pesado demais para você".
  - Senão: `socket.request('lift.try', { sceneId, tokenId, propId, rollId: r.rollId, skipped: !!r.skipped })` e o aviso
    "Achou: …" ou "Nada embaixo".
- **Inclinação sem geometria nova:** `app.registerFx('prop.lift', fx => …)` gira `view.content`.
  - Eixo horizontal perpendicular a `dir`, com a mesma conta de `_applyTopple` (engine/entities/propView.js:297-308):
    sobe 18° em 0,35 s, segura 0,6 s, volta em 0,35 s.
  - `c.position.y` sobe 0,03 m no pico.
  - Durante a animação: `view._instOff = true` (sai do agrupamento por instâncias, como o poste tombado do V8).
  - No fim: quaternion identidade, `position.y` original, `content.updateMatrix()` (o conteúdo tem matrixAutoUpdate=false,
    propView.js:277) e `_instOff = false`.
  - Roda em `app.frameHooks` com uma lista própria; quaternion e vetores criados uma vez (nada alocado por quadro).
  - Som: `app.audio?.playOneShot('wood-hit', { position, volume: 0.5 })` (o som já existe, destruction/fx.js:304).
  - Sem material novo, sem luz → 0 programas de shader no quadro.
- **[PADRÃO] "Empurrar"** = a mesma ação (inclinar/arrastar um pouco para olhar embaixo), sem mudar o móvel de lugar. Mover
  de verdade mudaria colisão e rotas (bloco 2.1) e fica para depois, se o dono pedir.

**Testes:**
- y9_f2c_lift_node: tudo true.
- Navegador **y9_f2c_lift.mjs** (o implementador escreve):
  - caixote com `under` + jogadora com ficha D&D, com o resultado do teste forçado como em v5d_climb;
  - pico da inclinação entre 15° e 20°;
  - saquinho a ≤ 1,2 m;
  - `renderer.info.programs.length` igual antes e depois;
  - falha forçada → sem saquinho e balanço ≤ 6°;
  - token morto → recusado.

## 3. Arquivos que este plano altera (coordenação com 2.1 e 2.2)

**Novos:**
- server/mods/deathState.js
- server/mods/lift.js
- public/js/mods/deathFall.js
- public/js/mods/lift.js

**Edits pequenos:**

| Arquivo | Linhas |
|---|---|
| public/js/water/fishing.js | 8, 235, 292, 319, 427-428, 442, 445 |
| server/mods/shops.js | depois de 376 |
| server/mods/itemlib.js | 178 |
| server/mods/invlink.js | 369 |
| public/js/mods/shops.js | 352 |
| public/js/vehicles/manager.js | 443, 447 |
| server/mods/gore.js | 161 |
| public/js/mods/npcWalkers.js | 102 |
| public/js/mods/aim.js | 156-161 + função nova |
| public/js/engine/thirdPerson.js | depois de 52 |
| public/js/engine/interaction.js | 67-70 e 378 |
| public/js/rules/config.js | depois de 21 |
| server/mods/rules.js | 9 |
| public/js/build/loot.js | tabela `under` + SLOTS |

**Não toca:** actions/climb.js, actions/movement.js, actions/death.js, engine/physics.js, engine/sceneManager.js,
server/mods/actions.js, swim/water.

**Pontos de contato:**
- **interaction.js** (2.1 pode mexer no clique ou no sentar): são 3–4 linhas, aplicar com Edit pequeno.
- **Contrato com o 2.2:** o campo `climbing` do token (`{ id, side, h, hang }`). Este plano só o ZERA na morte, pelo servidor.
  Se o 2.2 mudar o nome ou criar estado de queda no servidor, avisar.
- **gore.js:161:** a regra de distância do ragdoll. Se o 2.2 mexer em dano de queda/ragdoll, juntar as duas mudanças.

**Ordem dos passos:**
1. 2.3h
2. 2.3g
3. 2.3d servidor (shops/itemlib/invlink) e cliente (shops.js)
4. deathState.js + gore.js:161 + deathFall.js (2.3b/c/a e a pose do NPC do 2.3d)
5. manager.js (montaria morta)
6. npcWalkers.js
7. 2.3e
8. 2.3f

Depois de cada passo: `node --check` e o teste do passo. No fim: `node smoke.mjs` e os 6 testes do §1.

## 4. Decisões do dono — padrões escolhidos (ele autorizou; revisar no final)
1. 2.3h: troca só a piada para "peixe-bosta"; o item segue "Bota velha".
2. 2.3g: escape imediato com tensão 0; fisgar começa com tensão 0,5 (era 0,3); aviso "FROUXA — recolha!" no HUD com T < 0,2.
3. 2.3d: corpo humano segue atravessável (não havia parede); sem "lombada"/degrau (seria mudança no andar, bloco 2.1).
   Montaria morta deixa de bloquear.
4. 2.3d: o servidor grava pose 'dead' só em NPC morto pela ficha. Personagem de jogador com PV 0 segue o fluxo atual
   (em OP, PV 0 = "morrendo").
5. 2.3f:
   - atributo Força (tabela por sistema no §2.9);
   - achado: lista do mestre (`under`) primeiro; senão 45% de chance de 1 item da tabela nova `under` pelo tema (sistema da
     mesa ou `scene.lootTheme`), uma vez por móvel;
   - entrega num saquinho no chão;
   - "empurrar" = a mesma inclinação, sem mudar o móvel de lugar;
   - cama fora (tem "esconder embaixo").

## 5. Não reproduzido / não verificado / riscos
- **2.3a, morto andando com WASD/W apertado/pulo: NÃO reproduzido.**
  - A1: a posição local fica igual à do servidor. O ~1,8 m depois da morte é o deslize do ragdoll (V5 83, de propósito,
    aceito pelo servidor até 8 m).
  - A2: no pulo, o corpo cai no chão.
  - 3ª rodada: com o critério corrigido, A1_still=true (W apertado de 5 s a 7 s depois da morte: 0 m). O bloqueio de W em
    morto também é coberto por tests/v6_deadmove.mjs.
  - Os caminhos reais de "morto se mexendo" são a montaria (provado) e o corpo no ar (provado).
- **2.3d "parede dura" de corpo humano: NÃO reproduzido** (physics.constrain frac=1,0). Só a montaria morta bloqueia.
- **Garçom morto andando: só por leitura** (npcWalkers.js:102).
- **2.3e com ponteiro travado DE VERDADE: não verificado.** O teste simula o travamento.
- **2.3f:**
  - o caminho do agrupamento por instâncias (`_instOff`) foi visto só por leitura, mesmo caminho do poste tombado do V8;
  - a CD vem do cliente (mesma limitação das ações atuais).
- **Riscos:**
  - (a) deathState grava pose 'dead' no NPC na passagem para PV ≤ 0. Esse NPC agora deita para todos; antes, nos clientes,
    ficava de pé se não fosse hostil. Mestre que levanta ou reposiciona o corpo depois não é desfeito: só a passagem dispara.
  - (b) A folga da pesca some, e o aviso no HUD compensa.
  - (c) O clique com ponteiro travado passa a valer no centro também na câmera livre do mestre. É o comportamento
    esperado de mira, mas vale conferir na revisão.
