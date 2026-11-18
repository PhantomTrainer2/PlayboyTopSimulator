# Guerra futurista: personagens e campo de guerra (item 45)

**O que mudou**
- **Personagens de guerra genérica.** Novo visual de soldado, sargento, atirador, pesado, médica de campo, oficial e inimigo bestial. Peças: armadura de placas, colete de campo, ombreiras grandes, capacete com viseira (com faixa de posto no oficial), mochila de energia com células de luz e capa. Tudo original, sem nomes, símbolos ou facções registrados.
- **Armas novas.** Fuzil de plasma, espada de energia e lança-granadas. Usam as poses de mira e de ataque que já existem.
- **Campo de guerra (tipo de mapa).** Aparece no gerador como "Campo de guerra", em três tamanhos (pequeno, médio, grande). Tem crateras, duas trincheiras com muretas de concreto, barricadas, cavalos de frisa, torres de vigia, tendas de comando e enfermaria, veículos parados, fogueiras com fumaça e tropas em guarda. Os inimigos bestiais estão do lado sul.

**Como usar**
- Gerador de mapas: escolha "Campo de guerra" e o tamanho.
- Criador de personagem: o sorteio aleatório aceita a época "Guerra futurista". Os conjuntos de guerra estão na lista de roupas.

**Tanque de guerra (Guerra 3)**
- Catálogo: `veh:war-tank` ("Tanque de guerra"). Dirige como carro (2 assentos: motorista e artilheiro), casco e torre em 2 malhas (624 triângulos). A torre gira só de forma cosmética (parada, varre devagar; em marcha, alinha com o casco).

**Armas de guerra (Guerra 3)**
- Fuzil de plasma, espada de energia e lança-granadas estão no arsenal de combate. Dano, munição e animação conferidos em `v7z_war_weapons`.
- Lança-granadas: tinha dano zero porque não havia entrada em `ORDNANCE` (`destruction/rules.js`); agora explode ao bater (raio 4,5 m, dano 36 no centro, cai com a distância).
- O Glory Kill reconhece as três: fuzil de plasma e lança-granadas como "arma longa", espada de energia como "espada".

**Limitações**
- Os soldados ficam em guarda. Não há animação de tiro em loop.
- Mecânica de tiro do fuzil de plasma: o rastro usa materiais compartilhados por cor (antes criava 2 materiais por tiro).
- Pico de compilação de shaders em cenas novas continua existindo (ver `hitch` em `agents.md`); não é específico da guerra.
