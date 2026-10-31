# Temperatura: frio, calor, roupas, fogueiras, ar-condicionado e aquecedor (V5 — pacote O)

Rascunho para a seção "Versão 5" do README.

## Frio e calor
Cada personagem tem duas barras novas na HUD de necessidades (aparecem quando passam de 25): **🥶 Frio** e **🥵 Calor**.
Elas seguem a **temperatura sentida** pelo token e andam em tempo real (cerca de 2,5 min para chegar quase lá, o
mestre muda) e também com o relógio de jogo. A HUD mostra a temperatura sentida (🌡️ −6 °C · ar −2 °C) e um 🏠 quando
o personagem está dentro de casa; clicar abre "de onde vem" o frio/calor.

| Limiar | Frio | Calor |
|---|---|---|
| 25 | 🥶 Com frio — abraça o corpo, treme, pele perde a cor | 🥵 Com calor — abana o rosto, enxuga o suor, pele corada |
| 60 | 🧊 Congelando — mais lento (T20/Ordem: lento) | 🌡️ Muito calor — fatigado |
| 85 | 💀 Hipotermia — perde 2 PV por hora de jogo, tela escurece | 💀 Insolação — cambaleia, perde 2 PV por hora de jogo |

As animações usam os estados "com frio"/"com calor" do pacote N, que entram e saem **sozinhos** pela barra (o mestre
continua podendo aplicá-los à mão; os dele não são mexidos). Tremor e pele azulada/pálida valem para boneco pintado,
personagem de PNG, imagem e modelo 3D.

## De onde vem a temperatura
- **Clima da cena** (botão direito no chão → "🌡️ Clima / temperatura da cena…", ou Ajustes → 🌡️): automático por
  clima (temperado, subtropical, tropical, deserto com noites frias, frio, polar) + estação (a da natureza da cena ou
  escolhida) + hora do dia; ou **fixo** (o mestre digita os °C). Ajuste ±°C, temperatura de dentro de casa e isolamento.
- **Ao ar livre**: chuva esfria (−2 a −5 °C), nevando o ar fica abaixo de zero, vento esfria.
- **Dentro de casa**: sem vento nem chuva e mais perto da temperatura de dentro. O servidor sabe onde é "dentro" pelo
  telhado das construções geradas e pelas paredes (cômodo fechado; porta aberta deixa entrar o ar de fora). Cena com
  o céu desligado = masmorra/interior (12 °C no automático).
- **Fogueiras e lareiras acesas**, objetos pegando fogo e efeitos de fogo do mestre aquecem; **aquecedores** e
  **ar-condicionado** aquecem/esfriam até a temperatura escolhida. O calor **contorna paredes**: porta fechada segura
  no cômodo; porta aberta e o raio passa do cômodo → vaza para o lado de lá. Perto do fogo o frio "derrete" mais rápido.
- **Roupas**: casacos, agasalhos, capas, luvas, gorros, botas… vestidos pelo inventário (🧥 Vestir / 👕 Tirar) e a
  roupa do boneco pintado (casaco, sobretudo, capa, luvas). Casaco pesado esquenta no deserto; chapéu de palha e
  roupas leves protegem do calor.
- **Molhado** (chuva, rio) sente mais frio.
- **Comidas e bebidas quentes/geladas** (abaixo).

## Roupas quentes e fontes de calor (mestre)
- Ajustes → 🌡️ → **🧥 Roupas quentes…**: tabela de regras (palavras do nome do item ou da peça do boneco → quanto
  aquece no frio e quanto protege do calor). Cada item também pode ter o seu valor (✏️ Editar → "🧥 Roupa quente").
- Ajustes → 🌡️ → **🔥 Fontes de calor…**: força (°C), raio (m) e "derrete o frio ×" por tipo (lareira de pedra,
  lareira moderna, fogueira, braseiro, objeto pegando fogo, ar-condicionado, aquecedor…).
- Botão direito em qualquer objeto → **🌡️ Fonte de calor…**: raio/força só daquela lareira, ou transforma qualquer
  objeto em fonte de calor (forno) ou de frio (bloco de gelo, câmara fria: força negativa). **👁 Mostrar alcance**
  pinta no chão até onde ela chega (respeitando paredes e portas).
- Botão direito num token → **🌡️ Temperatura…**: tudo o que está somando (ar, lugar, cada fonte com a distância,
  roupas, resistências, molhado), resistência natural ao frio/calor, "não sente frio nem calor" (morto-vivo, robô),
  dar/tirar resistência.

## Ar-condicionado e aquecedor
Catálogo → categoria **Climatização**: ar-condicionado split (parede, só com controle remoto), ar-condicionado
portátil, aquecedor a óleo e aquecedor elétrico (as resistências acendem). Casas e estabelecimentos **modernos**
gerados já vêm com ar-condicionado na parede dos cômodos (desligado), com o **controle numa gaveta/armário** do cômodo.
- Ligar/desligar: E, duplo clique ou botão direito; **🎛️ Ajustar temperatura…** abre o painel (16–30 °C, resfriar,
  aquecer, ventilar).
- **Controle remoto** (item 🎛️, aba 🧺 Itens → Luz e eletrônicos, ou "🎛️ Dar controle remoto…" no aparelho): funciona
  até 15 m **apontado para o aparelho** (parede ou porta fechada no caminho bloqueia). Pode ser universal ou só de
  aparelhos escolhidos.
- Mestre: **⚙️ Configurar aparelho** — raio, força, "só com controle remoto", mostrar alcance.
- Sons de ligar, desligar, bipe e funcionando (loop) — editáveis na aba 🔊 Sons → "❄️ Ar-condicionado e aquecedor".

## Gelados e quentes (estilo Breath of the Wild)
Bebidas geladas, sorvetes, picolés, açaí, milkshake… dão **resistência ao calor**; chocolate quente, café, chá, sopa,
ensopado, quentão… dão **resistência ao frio**, por alguns **minutos reais**, e aliviam a barra na hora. Valores
naturais por tipo (sorvete +8 °C por 6 min; refrigerante gelado +5 °C por 4 min; sopa +9 °C por 8 min; café +5 °C por
5 min); o mestre muda com os sliders no ✏️ Editar do item ("🛡️ Resistência"). Aparece na HUD com o tempo que falta.
Na aba 🧺 Itens há as categorias **🧊 Gelados** e **♨️ Quentes** e as roupas de frio (casaco de inverno, de peles, parka,
agasalho, manto de lã, luvas, gorro, cachecol, botas de neve…).

## Configuração da mesa (Ajustes → 🌡️ Temperatura e clima, mestre)
Liga/desliga a simulação; animação automática; pele perdendo a cor; jogadores veem a temperatura; roupa do boneco
conta; velocidade (segundos reais e horas de jogo); faixa de conforto; frio/calor máximos; quanto o molhado esfria.
As barras 🥶/🥵 também podem ser ligadas/desligadas em Ajustes → 🍖 Necessidades (e só valem para os personagens que as
necessidades acompanham: jogadores, ou NPCs com "NPCs também").

## Segurança
Jogadores não mudam temperatura, resistências, roupas vestidas de outros, nem configuram aparelhos pelo console: o
servidor recusa (`thermo`, `tbuff`, `worn`, `thermal`, `heat`, `interact` do aparelho, `temp.cfg`, `temp.token`,
`temp.device { cfg }`, clima da cena).
