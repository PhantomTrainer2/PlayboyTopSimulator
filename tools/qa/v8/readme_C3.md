# Lagos com profundidade de verdade (rascunho de README)

## Escavar o leito
- O mestre pode **escavar o fundo do lago**: o chão do mapa desce de verdade dentro do contorno da água, com uma margem em rampa suave (areia perto da borda) até a profundidade do lago.
  O fundo deixa de ser só uma ilusão: você enxerga o terreno real por baixo da água e todo mundo na mesa vê o mesmo fundo.
- **Como escavar**: botão **"⛏ Escavar leito"** na janela da água, ou botão direito na água › **"Escavar leito (baixa o terreno de verdade)"**.
  Ao **criar** um lago, um pântano ou um rio pelos modelos prontos (ou ao mudar o modelo de uma água), o leito é escavado sozinho.
  No painel de ajustes da água há a opção **"Mestre: escavar o terreno sozinho ao criar lago/rio fundo"** para desligar isso.
- A água precisa estar **inteira sobre um terreno**. Se parte dela estiver fora, aparece um aviso: amplie o terreno ou mova a água e escave de novo.
- Se o lago for **fundo demais** para a altura máxima do terreno, o terreno ganha altura máxima extra automaticamente. O relevo que você já tinha não muda em metros.
- **Mapas antigos não mudam** até o mestre escavar. Depois de escavar, se você **mover ou redimensionar** a água, o leito é escavado de novo sozinho.
  O buraco antigo continua no chão (para desfazê-lo, use o pincel de terreno).
- Não escavam: **oceano infinito**, **piscinas** (têm bacia própria de azulejo), água rasa (profundidade 0) e águas com "Ver o fundo real" desligado.

## Entrar na água
- **Personagens** entram, afundam, nadam e mergulham até o fundo escavado. Quem sabe nadar boia na superfície e pode mergulhar; quem não sabe afunda e perde o fôlego.
  Quem está na margem rasa anda com os pés no fundo real.
- Cada entrada faz **respingo e ondas** proporcionais ao tamanho e à velocidade de quem caiu (muitas quedas seguidas não travam a tela).
- **Objetos pequenos** reagem sozinhos:
  - **Boiam**: barril, caixote de madeira, tronco, fardo de feno, caixão, sacola, pallet e outros itens leves. Balançam com as ondas e ficam na superfície.
  - **Afundam** até o fundo: bigorna, cofre, caixa de metal, pedras, moedas, armas e itens soltos.
  - **Baú**: vazio, boia; com itens dentro, afunda.
  - Móveis, paredes, pontes, cais, árvores e construções **não se mexem**.
  - Objetos que não se encaixam em nenhuma regra ficam como estavam (só o efeito visual antigo).
- Todo mundo vê o objeto parado no mesmo lugar (a posição final é gravada pelo servidor, em até cerca de 1 segundo); só o balanço das ondas é efeito visual.
- **Carros, motos, vans e caminhões** que entram na água **afundam em poucos segundos** até o fundo. Quando a água passa de cerca de **1 m**, o **motor morre** (aparece um aviso) e os ocupantes
  passam a nadar. **Barcos** e veículos aquáticos continuam como antes. Um carro estacionado dentro d'água, sem motorista, também afunda e apaga o motor sozinho.

## Baú antigo
- Os **baús antigos dos mapas salvos** agora têm a mesma aparência do baú novo: caixa oca com tampa de cúpula que **mostra os itens em 3D** quando está aberto. Os dados do baú não mudam.
