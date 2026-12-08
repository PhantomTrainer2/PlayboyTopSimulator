// V8 (3.3b) — Grade inteligente. A grade fica quase invisível (opacidade 0,05) enquanto se joga e volta à opacidade da cena:
//   - em construção (qualquer ferramenta que não seja selecionar/régua/área/ping: paredes, pincel de terreno, modo criativo…);
//   - em combate ativo (state.combat.active);
//   - num raio de ~6 m sob o cursor e ~4 m ao redor dos tokens selecionados (borda suave), mesmo fora desses modos.
// O mestre liga/desliga por cena em ⚙️ Ajustes → Grade inteligente (grid.smart; padrão ligado). Só uniforms: nenhuma variante de shader muda.
//
// CONTRATO (lido por engine/terrain.js — pacote V — para desenhar a grade DENTRO do terreno):
//   app.smartGrid = {
//     enabled: boolean,          // false = grade comum (base 1, sem focos)
//     base: number,              // fator 0..1 aplicado à opacidade da cena (0,05 / opacidade da cena; 1 = cheia) — já suavizado no tempo
//     boost: boolean,            // construção/combate: grade cheia em toda parte (base = 1)
//     focus: [{ x, z, r }, …],   // até 4 focos (mundo; r em metros): ali a grade volta à opacidade CHEIA (opacidade / base) com borda suave
//   }
//   Como o shader da grade do mundo faz (engine/sceneManager.js, GridShader): f = max_i(1 - smoothstep(r * 0.5, r, dist(xz, foco_i)));
//   a = linha * opacidade(já × base) * mix(1, 1 / base, f), limitado a 1. O objeto e o array `focus` são reaproveitados (sem alocação por quadro);
//   nunca guarde a referência dos itens de `focus` entre quadros, copie x/z/r.
import { h } from '../ui/dom.js';

const BASE_OPACITY = 0.05;
const CURSOR_R = 6, TOKEN_R = 4;
const PASSIVE = new Set(['select', 'measure', 'template', 'ping']); // ferramentas que NÃO são construção
const CURSOR_HOLD = 3.5, CURSOR_FADE = 1; // s: o foco do cursor some quando o mouse fica parado/fora

export function install(app) {
  const st = app.store;
  const sg = app.smartGrid = { enabled: true, base: 1, boost: false, focus: [] };
  const pool = [{ x: 0, z: 0, r: 0 }, { x: 0, z: 0, r: 0 }, { x: 0, z: 0, r: 0 }, { x: 0, z: 0, r: 0 }];
  let cursorX = 0, cursorZ = 0, cursorOk = false, idle = 99, lastNx = NaN, lastNy = NaN, lastCalc = 0, calcPending = false;

  app.frameHooks.push(dt => {
    const sc = st.scene, gu = app.scenes.gridMat?.uniforms;
    if (!sc || !gu || !gu.uFocus) return;
    const it = app.interaction;
    const op = sc.grid?.opacity ?? 0.22;
    // V8 (D3a/A6): `grid.baseOpacity` por cena (mapa da vila medieval = 0): a grade some fora de construção/combate (piso 0,002 p/ o shader não dividir por zero)
    const bo = sc.grid?.baseOpacity != null ? Math.max(0.002, Number(sc.grid.baseOpacity) || 0) : BASE_OPACITY, noFocus = bo < 0.01;
    const on = sc.grid?.smart !== false && op > bo + 0.005;
    const boost = !!it && (!PASSIVE.has(it.tool) || !!st.state?.combat?.active);
    sg.enabled = on; sg.boost = boost;
    const target = !on || boost ? 1 : bo / op;
    sg.base += (target - sg.base) * (1 - Math.exp(-Math.min(dt, 0.1) * 9));
    if (Math.abs(sg.base - target) < 0.002) sg.base = target;

    sg.focus.length = 0;
    if (on && !boost && it && !noFocus) {
      // cursor: a posição no chão é recalculada no máx. ~10×/s e só quando o ponteiro andou (groundPoint faz raycast)
      const n = it._lastNdc;
      if (n) {
        idle += dt;
        if (n.x !== lastNx || n.y !== lastNy) { lastNx = n.x; lastNy = n.y; idle = 0; calcPending = true; }
        const now = performance.now();
        if (calcPending && now - lastCalc > 100) {
          calcPending = false; lastCalc = now;
          try { const g = app.scenes.groundPoint(n); if (g) { cursorX = g.point.x; cursorZ = g.point.z; cursorOk = true; } } catch { cursorOk = false; }
        }
        if (cursorOk && idle < CURSOR_HOLD + CURSOR_FADE) {
          const f = pool[0];
          f.x = cursorX; f.z = cursorZ; f.r = CURSOR_R * Math.min(1, (CURSOR_HOLD + CURSOR_FADE - idle) / CURSOR_FADE);
          sg.focus.push(f);
        }
      }
      // tokens selecionados (até 4 focos no total)
      if (it.selected?.size) {
        for (const id of it.selected) {
          if (sg.focus.length >= 4) break;
          const v = app.scenes.view(id);
          if (!v || v.e?.kind !== 'token' || !v.displayPos) continue;
          const f = pool[sg.focus.length];
          f.x = v.displayPos.x; f.z = v.displayPos.z; f.r = TOKEN_R;
          sg.focus.push(f);
        }
      }
    }
    gu.uBase.value = sg.base;
    gu.uFocusN.value = sg.focus.length;
    const arr = gu.uFocus.value;
    for (let i = 0; i < sg.focus.length; i++) arr[i].set(sg.focus[i].x, sg.focus[i].z, sg.focus[i].r);
  });

  // ajuste do mestre (por cena): ⚙️ Ajustes → Grade inteligente
  app.settingsSections?.push({
    title: '🔲 Grade inteligente', gm: true,
    render(el) {
      const sc = st.scene;
      el.append(
        h('div.hint', 'A grade fica quase invisível enquanto se joga e aparece nítida perto do cursor, ao redor dos tokens selecionados, em combate e ao construir. Vale para a cena atual.'),
        h('label.check-row', h('input', { type: 'checkbox', checked: sc?.grid?.smart !== false, onchange: ev => st.updateScene(st.viewSceneId, { 'grid.smart': ev.target.checked }).catch(err => app.toast(err?.message || String(err), 'error')) }), 'Grade inteligente nesta cena'),
      );
    },
  });
}
