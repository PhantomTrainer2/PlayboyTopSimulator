# Cadáveres e veículos — o que mudou

## Corpos (botão direito num personagem morto)
- Para os **jogadores**, o menu de um corpo agora só traz o que faz sentido com um cadáver:
  **Revistar / pegar itens**, **Examinar**, **Carregar o corpo** (nos braços ou no ombro) e **Decapitar / Mutilar**.
  Sumiram "conversar", "vender", "furtar", "marcar como alvo", câmera nas costas, entrar no combate etc.
- **Examinar** abre um painel só de leitura: nome, retrato, estado (morto), ferimentos, membros perdidos, condições e a causa
  provável (deduzida dos ferimentos). Não abre a ficha editável.
- **Decapitar / Mutilar (arrancar um braço ou uma perna)** exige estar a até 2,5 m do corpo e vale só se o mestre permitir:
  o ajuste "Jogadores podem desmembrar" (aba Ajustes → Gore) ou a liberação "Decapitar/mutilar cadáveres" por jogador
  (Ajustes → permissões dos jogadores). O interruptor geral de gore desliga tudo.
- O **mestre** continua vendo o menu completo.
- Cadáveres de cenas de terror (sem ficha) também contam como corpo.

## Carros e cadáveres: lombada
- O carro **não bate mais** num cadáver: passa por cima como num calombo de estrada. As rodas sobem um pouquinho, a carroceria
  balança e o corpo não machuca o carro. Quem está de fora também vê o balanço.

## Colisões e destruição
- O carro **nunca mais atravessa paredes**, nem a 40 m/s ou com o jogo travando por um instante.
- Bater numa estrutura machuca a estrutura **e** o carro. Parede leva só uma parte do PV por batida (um choque não derruba o
  prédio); portas, janelas e objetos levam o dano inteiro.
- **Postes, semáforos, placas e cercas** que perdem todo o PV por uma batida (ou golpe pesado, explosão) **tombam de verdade**:
  caem para o lado da pancada (a cerca cai para um dos lados), com som e poeira, e ficam deitados no chão — sem colisão e
  mesmo depois de recarregar a página. O mestre pode "Restaurar objeto" para levantar de novo.

## Atropelamento com ragdoll
- Atropelar um personagem vivo ou NPC causa dano proporcional à velocidade e **arremessa a vítima** na direção do carro; ela
  cai deitada e, se sobreviver, **levanta sozinha** depois de uns 2 segundos. Se morrer, vira cadáver onde parou.
- O mestre tem um **controle de arremesso** em Ajustes → 🚗 Veículos: de **0** (só passa por cima, sem arremessar) a **5**
  (cômico). O padrão é 1. Ali também liga/desliga "Atropelar causa dano". Vale para a mesa toda e funciona mesmo sem o mestre
  online.
- O tráfego de carros da cidade cyberpunk arremessa do mesmo jeito (quando o mestre está online).

## Veículo prestes a explodir
- Quando o PV do veículo chega a 0 ele **não explode na hora**: pega fogo e entra em contagem (padrão 7 s; o mestre ajusta o
  "pavio" do explosivo no diálogo de destruição). Aparece um aviso com a contagem na tela e um bipe que acelera.
- Quem **sai do veículo** durante a contagem é **desvinculado na hora**, sem animação de desembarque.
- Na explosão, só leva dano quem está **dentro do raio definido pelo mestre naquele instante**. Quem ainda estava dentro é
  ejetado deitado e fica no raio. A explosão acontece uma vez só.
