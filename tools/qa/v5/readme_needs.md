# Necessidades, cansaço e estados com animação (V5 — pacote N)

Rascunho para a seção "Versão 5" do README.

## Fome, sede, cansaço e estômago
Cada personagem tem barras de 0 a 100 que andam com o **tempo de JOGO** (a hora da cena ativa + o dia do
calendário): quando a hora corre, quando o mestre adianta a hora ou quando vira a meia-noite. Parar o relógio para
tudo. Mudar a data pelo calendário (◀ dia ▶, "definir data") não conta como tempo passado.

| Barra | Padrão | Diminui com |
|---|---|---|
| 🍖 Fome | +4 por hora (metade dormindo) | comer |
| 💧 Sede | +6 por hora (metade dormindo) | beber (água do rio também) |
| 😴 Cansaço | +4 por hora acordado | dormir (−12,8/h) e descansar sentado/deitado (−2/h); café e energético tiram um pouco |
| 🫃 Estômago | −20 por hora (digere) | — comida e bebida **ocupam** o estômago |

**Limite para comer:** com o estômago cheio o personagem não come nem bebe mais (o servidor recusa: "🫃 Estômago
cheio — não cabe mais nada agora"). Comendo algo grande na mão, ele come mordida por mordida e para quando enche
(o resto fica na mão). Poções de cura não são barradas.

**Limiares** (avisam o dono e mostram um balão): Com fome (50), Faminto (75: anda curvado com a mão na barriga, mais
devagar), Inanição (100: perde 1 PV por hora). Com sede / Desidratado / Desidratação grave (perde 2 PV/h, a tela
escurece para o dono). Cansado (boceja), Muito cansado (curvado, mais devagar), Exausto (cambaleia). Empanturrado.
Nos limiares fortes entram as **condições do sistema da mesa** (Tormenta20: fraco, fatigado, exausto; Ordem:
debilitado, fatigado; D&D: exaustão) — saem sozinhas quando a barra baixa.

**HUD** (canto superior direito): o dono vê as barras do seu token (o da 3ª pessoa, o selecionado ou o primeiro dele),
os estados e o descanso em andamento; botões **💤 Dormir** e **☕ Descansar**. O mestre vê a do token selecionado
(⚙ abre a janela do token). Clique no título encolhe; ✕ esconde (Ajustes → 🍖 Necessidades mostra de novo). Move com
"🧩 Organizar a tela".

## Dormir e descansar
Botão direito no seu token (ou a HUD): **💤 Dormir** (deita e dorme) ou **☕ Descansar** (senta). Também vale deitar
numa cama ou sentar numa cadeira. Com o tempo de jogo passando:
- **8 h dormindo = descanso longo**; **1 h sentado/deitado = descanso curto** (o mestre muda as horas). Acordar antes
  das 8 h (com pelo menos 1 h) dá o curto.
- As regras são as do **sistema da mesa**:
  - **D&D 5e** — longo: PV cheios e todos os espaços de magia · curto: 1 dado de vida + mod. de Constituição.
  - **Tormenta20** — longo: PV e PM + nível (dobro numa cama) · curto: o sistema não tem (só o cansaço baixa).
  - **Ordem Paranormal** — longo ("Dormir"): PV e PE + limite de PE (dobro numa cama) · curto ("Relaxar"): SAN + limite de PE.
  - **Chamado de Cthulhu** — longo: +1 PV e PM cheios · curto: +1 PM por hora.
  - **Genérico / outros** — longo: recursos cheios · curto: PV +25%, os outros +50%.
  - Recursos de **classe** do token (espaços, fúria, ki…) também voltam (longo: todos; curto: os de descanso curto).
  - Estados que melhoram com descanso (resfriado, debilitado, tonto…) baixam.
- O chat mostra o que voltou: "🌙 completou um descanso longo: +7 PV · +7 PE".

## Estados com animação (só o mestre)
Botão direito no token → **🤒 Aplicar estado ▸** (rápido) ou **🍖 Necessidades e estados…**; também na janela
**✚ Condições…** (seção "Estados com animação") e no botão **🤒 Estados** da ficha. Jogadores só veem.

| Estado | Animação | Efeitos padrão |
|---|---|---|
| 🤧 Resfriado | treme um pouco, espirra e tosse | −5% velocidade; **quentes aliviam** |
| 🤒 Febre | treme, curvado, tosse | −15%; tela mais pálida para o dono |
| 🥵 Com calor | abana o rosto, enxuga a testa | **gelados aliviam** |
| 🥶 Com frio | abraça o corpo e treme | −10%; **quentes aliviam** |
| 😩 Debilitado | curvado, sem força | −20%; condição do sistema (Ordem: debilitado; T20: fraco) |
| 🩸 Sangrando | aperta o ferimento, pinga sangue | perde 3 PV/h de jogo; condição "sangrando" |
| 🦯 Mancando | manca (por cima do estilo de andar) | −35% |
| 🦵 Perna ferida | arrasta a perna, braço abre para equilibrar | −50%; T20/Ordem: lento |
| 💪 Braço ferido | segura o braço junto ao corpo | — |
| 😵‍💫 Tonto | cambaleia, mão na testa | −20%; a tela gira um pouco para o dono |
| 🤢 Enjoado | mão na barriga, ânsia de vômito | −10%; T20: enjoado |

Cada estado tem **intensidade** (slider), e por token o mestre liga/desliga **🔥 quentes diminuem** e **🧊 gelados
diminuem**. Em **Ajustes → 🍖 Necessidades → 🤒 Estados da mesa…** o mestre muda, para a mesa toda, a animação
(perna, braços, curvado, tremendo, rosto, animação de vez em quando), a velocidade, quanto quentes/gelados/descanso
aliviam, se passa sozinho com o tempo, PV perdidos por hora, gotas de sangue e a condição do sistema — e cria
**estados novos** ("➕ Novo estado").

Funciona no **boneco pintado** e no **personagem de PNG** (quadros próprios; mancar e tremer compõem com o estilo de
andar do pacote K) e no **token comum** (balança, afunda o passo, treme — por transformação, sem trocar shader).

## Comida e bebida
Cada comida/bebida sacia fome/sede e ocupa o estômago por tipo (água, suco, café — que tira cansaço —, cerveja,
destilado — que dá sede —, sopa, refeição, banquete, pão, fruta, doce, sorvete…) e sabe se é **quente** ou **gelada**
pelo nome. O mestre muda no item (**✏️ Editar → 🍖 Nutrição**) ou no prato do mapa (botão direito → **🍖 Nutrição
deste prato…**). Os detalhes do item mostram "🍖 −35 · 💧 −0 · 🫃 30% · 🔥 quente".

## Mestre: Ajustes → 🍖 Necessidades e cansaço
Liga/desliga a mesa; **NPCs também** (desligado: só personagens de jogadores); avisos; condições do sistema; cada barra
(liga e multiplicador da taxa); velocidade geral; horas do descanso longo/curto; recuperação ×; **⏩ Passar o tempo**
(+1/+4/+8/+24 h). Por token (janela do token): valores ao vivo, **🥴 Exausto agora** (cansaço imediato), +25 cansaço,
+25 fome e sede, zerar, "neste token: padrão / sempre ligado / desligado", **☕ Descanso curto agora**, **🌙 Descanso
longo agora**, mandar dormir, acordar e os estados.
