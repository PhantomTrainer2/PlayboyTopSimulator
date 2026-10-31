# Estabelecimentos e objetos (V5, pacote P) — rascunho para o README

## 🥫 Produtos com paródias de marcas (pedido 91)
- 65 produtos com nomes e rótulos de paródia (nenhuma marca ou logotipo real): refrigerantes (Koka-Lola, Pepsei,
  Fantasma, Spraite, Guaraná Pinguim, Tubaína Bolinha), energéticos (Red Boi, Monstrão), água, sucos, cervejas
  (Brahmosa, Skool, Heinekão, Coroa Extra, Itaipeba), destilados (Smirnova, Johnny Talker, Jack Danúbio, Pinga 52,
  Jägermestre, Bacardão, Sangue de Boiada), salgadinhos e doces (Dorinhos, Rúfulos, Chitos, Pringuels, Kit Kot, Orelo,
  Trakinhas, Nutelinha), mercearia (Miojinho, Tio Joca, Kicalvo, Café Pilantra, Heinsz, Hellmão…), remédios (Dorflexo,
  Neosaudina, Tylenou, Engove, Benegripe, Xarope Vique, Sal de Enho), higiene e limpeza (Colgato, Pombo, Rexonha,
  Pumpers, Omô, Ipezinho, Bombrilho, Raide) e versões japonesas/cyberpunk (Pokari Suor, Kirim, Poky, Kap Nudo,
  Neo-Kola, Synth-Up).
- Rótulos desenhados no próprio navegador (um atlas de 2048 px): latas, garrafas long neck, PET, garrafas de destilado,
  caixinhas, pacotes, potes, tubos, cartelas de remédio.
- Onde aparecem: gôndolas dos mercados e konbinis, expositores refrigerados (portas de vidro que abrem), prateleiras de
  farmácia/armazém/conveniência, estante de bebidas dos bares e boates, e DENTRO de geladeiras, armários, gavetas,
  armários de remédio e freezers dos mapas gerados (viram itens de verdade).
- Como item: comida/bebida/remédio com preço (aba 🧺 Itens, valor/raridade), nutrição (fome, sede, cansaço, estômago) e
  quente/gelado; cervejas e destilados embriagam; remédios curam ou tiram a ressaca. Mercado, farmácia, lanchonete e
  armazém passam a vender os produtos.
- Objeto avulso "Produto (paródia)" (catálogo → Mercado): escolha o produto no inspetor (parâmetro id); dá para pegar,
  examinar e comer/beber.

## 🍦 Sorveterias (pedido 110) e ☕ Cafeterias (pedido 111)
- Aba 🏗️ → Estabelecimentos → **Sorveteria** / **Cafeteria**, com "Formato": loja de rua ou loja de shopping
  (gera o shopping com ela). Também aparecem sozinhas no sorteio das lojas do shopping e nas cidades grandes
  (9 quadras); a ferramenta 🏠 põe só a loja no mapa atual.
- Sorveteria: balcão refrigerado com 12 cubas de sabores atrás do vidro curvo, casquinhas e copinhos, bancada de
  coberturas, freezer de picolés, letreiro com casquinha gigante (texto editável), cardápio de parede, mesinhas
  bistrô, luminárias pendentes. Sorveteiro(a) vende casquinha, copinho, sundae, banana split, milkshake, açaí e picolé
  (cada sabor com a sua cor).
- Cafeteria: balcão com caixa, máquina de espresso (com vapor), moedor, vitrine de doces, cardápio, prateleira de
  cafés, sacas de café, cantinho do sofá, mesinhas. Barista vende espresso, coado, cappuccino (com desenho na espuma),
  latte, mocha, chocolate quente, chá, café gelado, croissant, pão de queijo, bolo e cookie.
- O pedido aparece no balcão/mesa e é consumível (E / duplo clique). Sorvetes e bebidas geladas vêm marcados como
  gelados (etiquetas "sorvete"/"gelado"), cafés e chás como quentes — a resistência ao calor/frio do pacote O usa isso.

## 🪩 Boates (pedido 102) e show de luzes (pedido 103)
- Aba 🏗️ → Estabelecimentos → **Boate** (Formato: Moderna ou Cyberpunk). A cidade moderna ganha uma boate num
  quarteirão e o mapa Cyberpunk pode sortear uma.
- Por dentro: entrada com bilheteria e dois seguranças, pista de LED, cabine do DJ (toca-discos girando, painel de
  LED), caixas de som com anel de luz, treliças com moving heads e estrobos, lasers em leque, globo espelhado, fitas
  de LED, bar com bartender e estante de bebidas, área VIP com sofás e corda, banheiros. Gente dançando na pista (as
  danças do pacote K).
- **Show de luzes** (só o mestre): botão direito no DJ, na pista, numa caixa/luz do show → "🪩 Show de luzes…".
  Ligar/desligar, modo (Balada pesada, Disco, Arco-íris, Lounge, Uma cor, Só estrobo), 4 cores, velocidade, BPM,
  intensidade, luz da casa, e liga/desliga estrobo, lasers, moving heads e globo. "Sincronizar com a música": as
  luzes seguem os graves da música tocada na aba Áudio (sem música, seguem o BPM). Todos veem o mesmo show.
- Leve: as luzes são materiais e cones aditivos animados (nenhum shader muda); as luzes de verdade são só as 2 do
  palco + a da casa, que o show muda de cor/brilho.

## ♨️ Fontes termais (pedido 88)
- Aba 🏗️ → Temas → **Fonte termal (onsen)** (Japão feudal ou moderno): casa de banho com recepção (toalha, yukata,
  leite com café gelado, chá), vestiários masculino e feminino (cestos, armários, estações de banho), e duas fontes de
  água quente ao ar livre com pedras, vapor, bica de bambu, lanternas de pedra e cerca de bambu. Banhistas já relaxando.
- Botão direito na fonte → "♨️ Entrar na fonte termal" (ou E / duplo clique): o token anda até a borda, pula para
  dentro, senta no banco submerso encostado nas pedras, rosto sereno. "Sair da fonte" (ou andar / U) volta para fora.
- De molho, o cansaço baixa bem mais rápido (necessidades), e a água quente aquece quem está perto (temperatura).
