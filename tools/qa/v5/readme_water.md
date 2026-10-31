### 🌊 Água com corpo, mundo aquático e natação (pacote S — itens 11 e 12)

- **Água de verdade, vista de lado:** a água funda agora RECORTA o chão/terreno embaixo dela — a bacia real (fundo
  de areia, pedras, cascalho ou azulejo, plantas, troncos, peixes nadando em cardumes, itens que afundaram e tokens
  mergulhados) aparece pela água transparente, de cima e de lado. A parte da água ACIMA do chão em volta ganha
  **paredes d'água** transparentes que acompanham as ondas: olhando na horizontal, a água tem corpo (não é mais um
  tapete fino). Água rebaixada (nível abaixo do chão) ganha um barranco de terra até a superfície.
- **Volume de água que estica:** selecione uma água (ferramenta Selecionar) → aparece a caixa do volume com duas
  alças: **▲ topo** (sobe/desce a superfície, o fundo fica) e **▼ fundo** (profundidade, inclusive abaixo do chão).
  Botão direito no chão → **🧊 Criar volume de água aqui** (caixa d'água clara 1,5 m acima do chão). A ferramenta
  🌊 Água da lista da esquerda já cria água com 1,6 m de fundo.
- **Água avançada** (botão direito na água): "Chão em volta (m)", "Ver o fundo real", "Paredes d'água", "Peixes"
  (0 a 3), transparência (turva ↔ cristalina — em água clara dá para procurar itens no fundo).
- **Plataforma e fosso no terreno:** pincel 🖌️ → **🧱 Plataforma / fosso**: arraste para erguer um platô na altura
  escolhida (borda íngreme) ou cavar (altura negativa ou Shift). Se a altura passar da faixa do terreno, ela é
  ampliada sozinha mantendo o relevo já feito. Ponha a água em cima da plataforma ou dentro do fosso.
- **Gerador — água em volta do mapa:** "Mar (costa curva de um lado)" agora contorna os cantos do mapa com baías e
  cabos (não é mais uma faixa reta); "Mar em volta (ilha, costa irregular)" e a nova **"Lagoa clara em volta"**.
  A ilha ganhou a forma "Orgânica" também na janela da água.
- **Natação:** quem entra em água funda nada (animação de nado vista por todos). Em 3ª pessoa: **Ctrl mergulha,
  Espaço sobe**; parado, quem nada bem fica na profundidade e quem nada mal afunda. No tabuleiro: botão direito no
  token → **🤿 Mergulhar 1 m / ⬆️ Subir**.
- **Quão bem nada:** botão direito no token (mestre) → **🏊 Natação…**: slider de 0 (não sabe nadar) a 100
  (excelente). Afeta a velocidade de nado (0,45× a 1,55×), quanto tempo segura o ar (15 s a 120 s) e a flutuação
  (quem não sabe nadar fica com a cabeça debaixo d'água). Sem valor, usa o Atletismo da ficha.
- **Fôlego (🫁):** barra que só aparece debaixo d'água; esvazia com a cabeça submersa e enche na superfície. Sem
  fôlego, a regra do mestre (⚙️ Ajustes → Natação): perde PV aos poucos (padrão 2 PV a cada 3 s), cai a 0 PV, ou
  só avisa. **Equipamento de mergulho** (itens prontos em "Equipamento"): cilindro de mergulho (não perde fôlego),
  snorkel (respira logo abaixo da superfície) e máscara de mergulho (enxerga mais longe e perde fôlego mais devagar).

Limitações: o oceano infinito (mar/ilha/lagoa em volta) continua com o fundo desenhado pelo shader (sem recorte do
chão) — peixes e plantas dele só aparecem debaixo d'água; as paredes d'água de lagos arredondados usam a elipse
(não a costa irregular) para calcular a espessura; o cilindro de mergulho não esvazia; a velocidade pela ficha só
vale no cliente (o fôlego no servidor usa o valor do mestre, ou 50); o relevo do terreno continua com 256 degraus
de altura (plataformas muito altas ficam em degraus de alguns centímetros).
