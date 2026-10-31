// Pacote J — Classes e magias (pedidos 86 e 87).
// Estilos de jogo (D&D 5e Medieval, Cyberpunk, Ronin/Samurai/Ninja, Agente Secreto, Terror Moderno), 25 classes
// com habilidades/magias próprias e recursos (espaços de magia, fúria, ki, RAM, munição…), escolha da classe ao
// criar a ficha e pelo botão "🎭" da ficha (ligada ao token: token.class), uso pelo botão direito, pela barra de
// ações e pelos atalhos 1–9, seleção de alvos/área no mapa, rolagens pelo sistema da ficha (app.rules quando
// existe) e ANIMAÇÃO própria sincronizada para todas (fx 'class.fx'), com sliders do mestre por magia.
// Efeitos de classe persistentes: Fúria do bárbaro (aura vermelha estilo Dragon Ball, grito, vapor da respiração,
// peito arfando, tremor de câmera, expressão/animação "rage" do pacote A), ki, bênçãos, escudos, áreas, invocações.
// Expõe app.classes (ver classes/service.js).
import { ClassFX } from '../classes/fxcore.js';
import { playRecipe } from '../classes/recipes.js';
import { installPersistent } from '../classes/persistent.js';
import { createService } from '../classes/service.js';
import { installUI } from '../classes/ui.js';
import { registerTokenAddon } from '../engine/entities/tokenView.js';

export function install(app) {
  const S = new ClassFX(app);
  const svc = createService(app, S);
  app.classes = svc;
  svc.fx = S;
  svc.fxLocal = fx => { try { playRecipe(S, fx); } catch (err) { console.warn('[classes] fx', err); } };
  // efeito sincronizado: quem lança chama app.playFx({ type: 'class.fx', … }) e todos tocam a mesma receita
  app.registerFx('class.fx', fx => svc.fxLocal(fx));
  svc.persist = installPersistent(app, S);
  Object.assign(svc, installUI(app, svc));

  // qualidade das partículas acompanha o ajuste gráfico do jogador
  let qT = 0;
  app.frameHooks.push(dt => {
    if ((qT += dt) > 2) { qT = 0; const g = app.engine?.settings || {}; S.quality = Math.max(0.25, Math.min(1.5, g.particles ?? 1)); }
    S.update(dt);
  });

  // token novo de uma ficha que já tem classe herda a classe
  registerTokenAddon({ create(view) { setTimeout(() => svc.inherit(view.e), 50); } });
  app.store.on('actor.updated', a => {
    if (!a?.vttClass) return;
    for (const e of Object.values(app.store.scene?.entities || {})) if (e.kind === 'token' && e.actorId === a.id && !e.class) svc.inherit(e);
  });

  // ajustes do mestre
  app.store.on('load', () => svc.loadCfg());
  app.socket.on?.('welcome', () => svc.loadCfg());

  // pré-compilação: logo depois que a cena carrega e sempre que o nº de luzes/sombras do shader muda (qualidade
  // gráfica, luzes pontuais visíveis): cada mudança invalida os programas — recompila os moldes do pacote.
  let lastSig = '', wt = 0, pending = 1.5;
  const sig = () => {
    let p = 0, s = 0, sh = 0;
    for (const l of app.scenes?.lights || []) {
      if (!l.visible) continue;
      let on = true;
      for (let q = l.parent; q; q = q.parent) if (!q.visible) { on = false; break; }
      if (!on) continue;
      if (l.isSpotLight) s++; else if (l.isPointLight) p++;
      if (l.castShadow) sh++;
    }
    const g = app.engine.settings || {};
    return `${p}|${s}|${sh}|${g.shadows}|${g.maxLights}|${g.maxShadowLights}|${g.ssr}|${g.ssao}|${g.msaa}|${g.shadowRes}`;
  };
  app.scenes.on?.('loaded', () => { pending = 1.5; });
  app.store.on('view.scene', () => { pending = 1.5; });
  app.frameHooks.push(dt => {
    if (!app.store.state) return;
    if (pending > 0) { pending -= dt; if (pending <= 0) { lastSig = sig(); try { S.warm(); } catch (err) { console.warn('[classes] warm', err); } } return; }
    if ((wt += dt) < 1.5) return;
    wt = 0;
    const s = sig();
    if (s !== lastSig) { lastSig = s; pending = 0.6; }
  });
}
