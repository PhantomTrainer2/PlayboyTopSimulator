# Animações sociais e de postura (V5 — pacote K)

Rascunho para a seção "Versão 5" do README.

Tudo funciona no **boneco pintado**, no **personagem de PNG** (quadros próprios, 8 lados) e no **token comum**
(imagem/spritesheet/modelo: balanço, pulos e inclinação procedurais + balões de emoji). O estado fica no token e
aparece igual para todos; só o dono do token (ou o mestre) pode mudar — o servidor confere.

## Onde fica
Botão direito no seu token → seção **💃 Social e posturas**:

| Item | O que faz |
|---|---|
| **Dançar…** | 8 danças: Gingado, Disco, Samba, Robô, Balada (pulando), Balé, Coreografia, Dança lenta. Em loop, todos no mesmo ritmo. Andar para a dança. |
| **Encostar na parede…** | Só aparece com uma parede (ou objeto alto de lado reto) perto. O token vai até ela, fica de costas e encosta: "braços e pernas cruzados" ou "pé na parede". |
| **Árvore: encostar ou descansar…** | Perto de uma árvore: em pé encostado no tronco, sentado descansando (braço no joelho) ou mãos atrás da cabeça com as pernas esticadas. |
| **Estilo de andar…** | Normal, Delicado, Feminino (passarela), Rebolando, Bruto, Desengonçado, Elegante, Com postura (militar), Cansado, Gingado (malandro). Vale para andar e correr; fica salvo no token. |
| **Jeito de sentar no chão…** | Como no Ragnarok: cada classe senta de um jeito (monge medita em lótus, samurai em seiza, ladino/ninja de cócoras, paladino ajoelhado num joelho, bárbaro esparramado…). O jogador pode escolher outro para o próprio token (fica salvo). "Sentar no chão" (Poses e ações) usa esse jeito. |
| **Postura nos assentos…** | Automático (poltrona/sofá com braços abertos, cadeira com mãos nas coxas), reto, pernas cruzadas, esparramado, inclinado (cotovelos nos joelhos), braço no encosto. Vale em qualquer cadeira/sofá/banco. |
| **Conversar com quem está perto…** / **Conversar com Fulano…** | Escolha o tipo: 😊 Agradável, 😬 Tensa, 😠 Desagradável. Os participantes se viram uns para os outros; a cada ~3,6 s um fala e os outros reagem (acenar com a cabeça, rir, pensar, cruzar os braços, dar de ombros, coçar a cabeça, mãos na cintura, balançar a cabeça, apontar, mão na testa…), sempre reações diferentes entre si e de acordo com o tipo. Com vários tokens selecionados: "Conversar (N selecionados)". |

Também: botão direito numa **parede** ("Encostado…") ou numa **árvore** (encostar/descansar) encosta o token que age.

## Como para
Andar (arrastar, setas, 3ª pessoa), pular, sentar, deitar, agachar, entrar em veículo, escalar ou morrer encerra
dança/encosto/conversa. Também: **U** ("Sair da ação") e "Destravar". Na conversa, quem sai deixa os outros
conversando; quando sobra um, acaba.

## Regras
- Morto não dança, não encosta e não conversa; caído de bêbado também não (cliente e servidor).
- Jogador puxa conversa com os próprios tokens e com NPCs (sem dono jogador) a até 6 m. Token de **outro jogador**
  recebe um **convite** (janela "Entrar na conversa / Agora não") e só entra se o dono aceitar.
- O mestre pode pôr qualquer token para dançar/conversar (selecione vários e use o menu).

## Para módulos
`app.social` = { `dance(ids, estilo)`, `lean(id, estilo, { targetId, near })`, `stop(ids)`, `talk(ids, tipo)`,
`join(g, tokenId)`, `setWalkStyle/setSitStyle/setSeatStyle(ids, id)`, `reaction(tokenId)`, `animFor(view, e)`,
`findWall(pos)`, `findTree(pos)` e as listas `DANCES`, `WALK_STYLES`, `FLOOR_SITS`, `SEAT_STYLES`, `LEAN_STYLES`,
`TALK_MOODS`, `CLASS_FLOOR_SIT` }. Estado: `token.social = { k: 'dance'|'lean'|'talk', s, t, p, id?, g?, m?, n?, N?, c? }`,
`token.walkStyle`, `token.sitStyle`, `token.seatStyle`. Mensagens do servidor: `social.talk`, `social.join`,
`social.leave` (e `social.invite` para o convidado). Spritesheet/modelo com animação `dance_<estilo>`, `dance` ou
`talk` usa a própria.
