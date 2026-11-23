// V7 (14): pulo/queda de verdade × andar em rampa, ponte, degrau e escada (bonecos pintados, personagens de PNG e o
// complemento de poses de todos os tokens). Antes, qualquer velocidade vertical > 1–1,2 m/s virava "pulo": subir a
// ponte arqueada correndo (rampa contínua) ou pisar na tábua da ponte (degrau de alguns cm num quadro só) tocava a
// animação de pulo/queda no lugar de andar/correr.
//  - escada: andar;
//  - token que ESTE cliente move no chão (3ª pessoa/arrasto, fora de um pulo da física): andar — o pulo dele é
//    conhecido (app.tokenAirborne, actions/movement.js);
//  - token de outro cliente: só conta subida/descida mais rápida que a rampa (0,55 × velocidade horizontal) e por
//    mais de 0,1 s (degrau é um pico de 1–2 quadros; um pulo sobe por ~0,4 s).
// Sem alocação por quadro: o resultado fica no próprio `mem` (objeto guardado por quem chama): mem.rising,
// mem.falling, mem.moving. up/down = limiares de quem sabe que está no ar; stairs = já calculado por quem chama.
export function airSignals(app, v, vy, speed, dt, mem, up = 1.0, down = 1.5, stairs = undefined) {
  mem.rising = false; mem.falling = false; mem.moving = false;
  if (v.fall) { mem.up = mem.down = 0; mem.falling = true; mem.moving = true; return mem; }
  const p = v.displayPos;
  const onSt = stairs !== undefined ? stairs : !!(p && app.levels?.onStairs?.(p.x, p.y, p.z));
  if (onSt) { mem.up = mem.down = 0; return mem; }
  const known = app.tokenAirborne ? app.tokenAirborne(v) : null;
  if (known === false) { mem.up = mem.down = 0; return mem; }
  // V8-W2 F: subida de rampa/ponte é um declive — vertical proporcional à velocidade horizontal (tan ~ 0,3–0,6). Um pulo
  // a andar sobe bem mais que isso (vy ≈ 3 m/s com ~2 m/s no chão), então o piso de 0,9 × velocidade não o esconde.
  const incline = speed > 0.5 ? 0.9 * speed : 0;
  const upLim = Math.max(known ? up : Math.max(up, 0.55 * speed), incline);
  const downLim = Math.max(known ? down : Math.max(down, 0.55 * speed + 0.5), incline);
  // histerese: um quadro de degrau (tábua) não zera o contador; ele só some devagar (sinal sustentado é que conta)
  mem.up = vy > upLim ? (mem.up || 0) + dt : Math.max(0, (mem.up || 0) - dt * 2);
  mem.down = vy < -downLim ? (mem.down || 0) + dt : Math.max(0, (mem.down || 0) - dt * 2);
  const need = known ? 0 : 0.1;
  mem.rising = mem.up > need;
  mem.falling = mem.down > need;
  mem.moving = Math.abs(vy) > (known ? 0.6 : Math.max(0.6, 0.55 * speed));
  return mem;
}
