# Banheiro, necessidades fisiológicas, nojo e higiene (V5 — pacote Q1)

Rascunho para a seção "Versão 5" do README. Tudo estilizado (só poses com a roupa no corpo, sem nudez).

## Bexiga e intestino
Duas barras novas na HUD de necessidades: **💦 Bexiga** e **💩 Intestino** (0–100). Começam vazias e sobem quando o
personagem **bebe** (bexiga) ou **come** (intestino): o que entra fica "a caminho" e escoa em tempo real — quanto mais
bebeu, mais rápido sobe (a água leva ~1,5 min para chegar quase toda; o mestre muda). Com o relógio de jogo correndo
também sobem devagar. Cada comida/bebida tem um **slider** de quanto enche cada barra (✏️ Editar → 🍖 Nutrição; padrão
pelo quanto sacia: água ~29, cerveja ~14, banquete enche o intestino ~50).

| Limiar | Efeito |
|---|---|
| 1% | já dá para urinar/evacuar |
| 60% | 🚻 vontade (aviso ao dono e balão) |
| 90% | 😖 **apertado**: pernas juntas e pulinhos, mãos segurando, anda mais devagar (×0,6), e chance de **acidente** |
| 100% | faz na roupa |

**Como fazer** (o personagem precisa estar vivo e fora de veículo):
- **Atalhos**: **F8** urinar aqui, **F9** evacuar aqui (⚙️ Ajustes → ⌨️ Atalhos; "os dois" e "tapar o nariz" também têm
  atalho configurável). Os botões 💦/💩 também aparecem na HUD. Apertar de novo para.
- **Botão direito no chão** → "💦 Urinar aqui / 💩 Evacuar aqui / 🚽 Os dois aqui": o personagem vai até o lugar.
  Masculino urina em pé e o jato vai até o ponto; feminino agacha em cima do lugar.
- **Vaso sanitário** (botão direito → "Urinar/Evacuar/Os dois no vaso", ou duplo clique/E → painel do vaso): sem limite,
  menos entupido; feminino senta, masculino urina em pé na frente; evacuar é sentado para os dois. Urinar e evacuar
  juntos alivia as duas barras.
- A sujeira fica no chão do tamanho da porcentagem (1% = poça/pilha pequena, 100% = grande). A poça de urina seca em
  20 min reais e o vômito em 40 (o mestre muda; 0 = nunca); fezes ficam até o mestre limpar.

**Acidente (≥ 90%)**: de vez em quando sobe uma notificação **só para o dono** do token: **😣 Segurar** (a barra sobe
1% por minuto real; em 100% acontece na roupa) ou **💦 Fazer aqui**. Sem resposta, segura. Feito na roupa: poça embaixo,
o personagem fica **🦨 sujo** (fede) até tomar banho. NPCs seguram sozinhos.

O **sexo da animação** vem do boneco pintado (base feminina/masculina) ou da ficha; o mestre escolhe no token.

## Fedor e nojo
Poças, pilhas, vômito, vaso sem descarga e gente imunda/suja de acidente têm um **raio de fedor** proporcional ao
tamanho. Dentro dele sobe a barra **🤢 Nojo** — mais rápido perto da origem (o próprio fedor não conta). Opções:
- **Máscara** (item da biblioteca: cirúrgica, de gás, de bico; ou a máscara do boneco pintado): anula o fedor. Coloque
  pelo inventário (😷 Pôr a máscara) ou pelo botão direito no token.
- **Tapar o nariz**: perto do fedor aparece o botão "🤏 Tapar o nariz" no canto esquerdo (não cobre os outros
  prompts); reduz o nojo para 25% e o personagem segura o nariz. Solta sozinho longe do fedor.
- **Constituição/Vigor** alto resiste (D&D CON, T20 CON, Ordem VIG, CoC CON).
- Longe do fedor o nojo cai. Com 65% o personagem fica enjoado (mão na barriga, ânsias); em **100% vomita** (poça
  verde, que também fede) e **todos os atributos da ficha caem 1** por 10 minutos reais (o mestre muda a penalidade e
  o tempo); depois voltam sozinhos.

## Sujeira, suor e banho
**🧼 Sujeira** sobe com o tempo de jogo, correndo, em combate e no calor (barra 🥵 do pacote O / temperatura sentida).
Com 70% o personagem **fede** (afeta o nojo de quem está perto). Só **chuveiro**, **banheira** ou banho em **rio/lago/
mar** limpam: botão direito no chuveiro → "🧼 Tomar banho" (entra no box e abre a água) ou "Abrir/Fechar a água";
a água cai do chuveirinho, o personagem esfrega a cabeça e o corpo e fica molhado. Na água grande, basta entrar.

## Vaso sanitário
Painel do vaso (botão direito → "🚽 Vaso sanitário…" ou duplo clique/E): estado, entupimento, itens dentro, sentar,
urinar/evacuar, **🌊 Dar descarga**, **🗑️ Jogar item no vaso…** (da mochila), **🪠 Desentupir** (precisa de um
desentupidor na mochila), **🧤 Tirar os itens** (dá nojo).
- Cada item tem um **tamanho** (1 = entope sozinho): papel e moedas quase nada; chaves, comida pequenos; livro médio;
  espadas, armaduras, roupas e botas grandes. O mestre muda por item (✏️ Editar → 🚽 Tamanho) e por tipo (Ajustes →
  🚽 → 📏 Tamanho dos itens por tipo). Itens pequenos acumulam aos poucos.
- **Entupido + descarga**: a água transborda e **se espalha pelo chão do cômodo respeitando paredes e portas** (porta
  fechada segura a água no banheiro; aberta, passa). Quem pisa fica molhado e faz respingos. Seca sozinha (15 min
  reais) ou pelo mestre.
- **Desentupidor**: cada uso baixa o entupimento e empurra os itens; desentupido, a próxima descarga leva tudo.
- **Vaso destruído** (qualquer dano/explosão/fogo): **jorra água para cima** sem parar e a água se espalha, até o mestre
  **fechar o registro** ou **consertar**.

## Mestre
- Ajustes → **🚽 Banheiro e higiene**: liga/desliga o sistema e cada parte (acidentes, fedor/nojo, vômito, sujeira,
  inundação, jato), NPCs também, velocidades, chance de acidente, % por minuto segurando, tempo para responder, raio do
  fedor, Constituição, penalidade do vômito e duração, chuveiro, inundação (m² por descarga, por segundo, máximo,
  secagem), tamanhos por tipo, limpar toda a sujeira da cena. As barras também ligam/desligam e têm taxa em Ajustes →
  🍖 Necessidades.
- Botão direito num token → **🚽 Banheiro e higiene…**: sliders de bexiga, intestino, nojo e sujeira; sexo da
  animação; nariz tapado, máscara, sujo, segurando; na hora: urinar, evacuar, os dois, acidente, vomitar, parar, banho
  instantâneo, tirar a penalidade; simulação deste token sempre ligada/desligada.
- Painel do vaso: slider de **entupimento**, tirar itens, limpar, fechar/abrir o registro, consertar, secar a água.
- Botão direito no chão: "🧽 Limpar a sujeira aqui".
- Todo token gerado já vem com o sistema (NPCs também, a menos que o mestre desligue).
- Sons no catálogo editável (🔊 Sons → 🚽 Banheiro): descarga, entupido, desentupidor, plop, vômito, xixi, chuveiro,
  jato do vaso quebrado.

## Limitações
- O fedor não é bloqueado por paredes (é um raio). A inundação é rasa (uma lâmina por célula de 0,5 m) e só no andar
  do vaso; não sobe escadas nem sai por janelas.
- O "banho" em água grande é avisado pelo cliente do dono quando o personagem está dentro de um rio/lago/mar com
  profundidade (o servidor confere a área da água por alto).
- O personagem de imagem comum (sem boneco/PNG) só agacha/inclina; as poses completas são do boneco pintado e do PNG.
