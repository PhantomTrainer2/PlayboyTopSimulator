# Mapa de teclas — V8 (pacote S2)

## ANTES (estado encontrado)

### Registro configuravel (`app.keys`)
| id | padrao | arquivo |
|---|---|---|
| move.forward/back/left/right | W/S/A/D + setas | engine/keys.js |
| move.run | ShiftLeft | engine/keys.js |
| move.jump | Space | engine/keys.js |
| move.crouch | ControlLeft, C | engine/keys.js |
| interact | E | engine/keys.js |
| undo | Z (so cadastro; o Ctrl+Z real e codigo fixo em interaction.js) | engine/keys.js |
| camera.mouseLook | Y | engine/thirdPerson.js |
| move.gait | O | actions/gait.js |
| act.exit | U | actions/exits.js |
| comms.phone | K | comms/phone.js |
| comms.radio | G | comms/radio.js |
| inventory.open | I | mods/inventory.js |
| (stow) | B | mods/stow.js |
| items.flashlight / items.nvg | L / N | mods/items.js |
| water.fish | P | water/fishing.js |
| creative.toggle | F4 | mods/creative.js |
| fw.jet | F7 | firewater/ui.js |
| bath.pee / bath.poo | F8 / F9 | bathroom/ui.js |
| bath.both / bath.nose / rules.flip | (sem tecla) | |
| class.slot1..9 | Digit1..Digit9 | classes/ui.js |
| veh.enter | E | vehicles/controls.js |
| veh.lights | L | |
| veh.horn | H | |
| veh.sigL / veh.sigR / veh.hazard | Z / X / V | |
| veh.siren | J | |
| veh.engine | K | |
| veh.handbrake / veh.up | Space / Space | |
| veh.down | ShiftLeft | |
| veh.tip | B | |
| veh.fire (laser elefante psiquico) | R | vehicles/psychic.js |

### FORA do registro (codigo fixo)
| tecla | funcao | arquivo |
|---|---|---|
| 1 2 3 4 (e.key) | camera orbital/iso/3a pessoa/livre (e dispara habilidade de classe 1-4 junto = BUG) | app.js:307 |
| F1 / F2 | esconder UI / minimizar sidebar | app.js:311 |
| Esc | solta camera presa do mestre; cancela desenho; ferramentas | app.js:313, interaction.js |
| Backquote (config. em Ajustes) | falar no microfone (PTT) | app.js applyPushToTalk |
| F / Q / R / Z / X | modo acao: alternar / sacar-guardar arma / recarregar / trocar estilo / detonar | engine/actionMode.js:640 |
| Q / E | gira camera (orbital/iso) | engine/cameras.js:268 |
| Space,E / C,Q | camera livre sobe / desce | engine/cameras.js:337 |
| W A S D / setas, Shift | pan de camera orbital/livre | engine/cameras.js |
| T | marcar alvo sob o mouse | engine/interaction.js:936 |
| V M X P | ferramentas selecionar/regua/area/ping | engine/interaction.js:13 (+ customTools) |
| G R B | gizmo mover/girar/escalar (mestre) | engine/interaction.js:937 |
| H | esconder selecao (mestre) | engine/interaction.js:941 |
| Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z | desfazer / refazer | engine/interaction.js:931 |
| Ctrl+D / Ctrl+C / Ctrl+X / Ctrl+V | duplicar / copiar / recortar / colar (mestre) | engine/interaction.js |
| Delete / Backspace | apagar selecao | engine/interaction.js |
| , . [ ] PgUp PgDn (+Shift) | modo criativo: girar / escalar / subir | mods/creative.js |
| Ctrl solto sem combinar | agachar (alternar) | actions/movement.js |
| Space durante pesca | prender/puxar anzol | water/fishing.js |

## DEPOIS (implementado — fonte unica: `DEFAULT_BINDS` em `public/js/engine/keys.js`)

Regras: um espaco de teclas so; tecla simples NAO dispara com Ctrl/Alt/Meta (Ctrl+Z nao e o Z da habilidade);
Shift e ignorado (e a tecla de correr); combinacoes com Ctrl/Alt exigem exatamente aqueles modificadores.
"alias" = a acao segue a tecla de outra (mesmo gesto em outro contexto), nao e regravavel e nao conta como duplicata.

| acao (id) | tecla padrao | antes |
|---|---|---|
| Andar (move.forward/back/left/right) | W/S/A/D e setas | igual |
| Correr (move.run) | Shift | igual |
| Pular (move.jump) | Espaco | igual |
| Flip (move.flip, NOVO) | Ctrl+Espaco (= Ctrl no ar depois do pulo) | - |
| Agachar (move.crouch) | Ctrl (no chao; solto sem combinar) | Ctrl e C |
| Interagir (interact) | F | E |
| Camera tatica / isometrica / 3a pessoa / livre | 1 / 2 / 3 / 4 | 1-4 fixos (disparavam a habilidade 1-4 juntas) |
| Girar camera tatica/iso (camera.rotL/rotR) | Ctrl+Seta esq. / Ctrl+Seta dir. | Q / E |
| Camera livre sobe / desce (alias) | Espaco (= Pular) / Ctrl (= Agachar) | Espaco,E / C,Q |
| Camera de mira (camera.mouseLook) | Y | igual |
| Habilidades de classe 1..6 (class.slot1..6) | Q E Z X C V | 1..6 |
| Habilidades 7..9 | sem tecla padrao (regravaveis) | 7..9 |
| Ataque de animal (animal.attack, NOVO) | R | (R era laser/recarregar) |
| Laser do elefante psiquico (veh.fire, alias) | R (= ataque de animal) | R |
| Modo acao: ligar/desligar (act.mode) | 5 | F |
| Modo acao: sacar/guardar arma (act.draw) | Tab | Q |
| Modo acao: recarregar (act.reload) | 6 | R |
| Modo acao: trocar estilo (act.style) | 7 | Z |
| Modo acao: detonar cargas (act.detonate) | 8 | X |
| Entrar/sair de veiculo ou montaria (veh.enter, alias) | F (= Interagir) | E |
| Farois (veh.lights, alias) | L (= Lanterna) | L (duplicado) |
| Buzina (veh.horn) | H | H |
| Seta esquerda / direita / pisca-alerta | 9 / 0 / - | Z / X / V |
| Sirene (veh.siren) | J | J |
| Motor (veh.engine) | = | K (duplicado com celular) |
| Bascular cacamba (veh.tip) | \ | B (duplicado com mochila) |
| Freio de mao / subir (alias) | Espaco (= Pular) | Espaco (duplicado) |
| Descer (alias) | Shift (= Correr) | Shift (duplicado) |
| Celular / Radio (PTT) / Inventario / Guardar na mochila | K / G / I / B | igual |
| Lanterna / Visao noturna / Pescar | L / N / P | igual |
| Marcar alvo (target.toggle) | T | T fixo |
| Ferramentas: selecionar / regua / area / ping | ; / M / ' / / | V / M / X / P |
| Gizmo mover / girar / escalar (mestre) | Insert / Home / End | G / R / B |
| Esconder selecao (mestre) | Num . (NumpadDecimal) | H |
| Desfazer / Refazer | Ctrl+Z / Ctrl+Shift+Z ou Ctrl+Y | Ctrl+Z / Ctrl+Y (fixo) |
| Duplicar / copiar / recortar / colar (mestre) | Ctrl+D / Ctrl+C / Ctrl+X / Ctrl+V | fixos |
| Modo Criativo | F4 | igual |
| Jato da mangueira / banheiro | F7 / F8, F9 | igual |

Teclas FIXAS da mesa (reservadas, nao regravaveis): Esc, F1, F2, Delete/Backspace, Enter, Backquote (PTT), e as do
Modo Criativo (virgula, ponto, colchetes, PgUp, PgDn). Atalhos do NAVEGADOR recusados: Ctrl+W/T/N/R/Tab/PgUp/PgDn,
Ctrl+digito, todo Ctrl+letra que a mesa nao usa, Ctrl+Shift+I/J/C/T/N/W/R, Alt+Tab/F4/Setas/Home, F3/F5/F6/F10/F11/F12, Meta (Win).
