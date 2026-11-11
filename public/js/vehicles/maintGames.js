// V7 (X3): minigames de manutenção do motor. Roda em DOM + canvas 2D (sem WebGL, sem material novo).
// runMinigame(game, { dur, difficulty, label }) → Promise<score 0..1>. Só o cliente joga; o servidor valida o resultado
// (veh.maint.done) e calcula o estado da peça. Esc cancela (score 0). Tipos:
//   bolt     — arrastar a chave ao parafuso e segurar (trocar peça, reparar)
//   gauge    — medidor com ponteiro: apertar no alvo (trocar óleo, ajustar freio); 3 rodadas
//   sequence — repetir a sequência de setas (recarregar bateria)
//   specks   — limpar as sujeiras do filtro com o clique
const W = 360, H = 220;
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Abre a janela do minigame. O jogo recebe { ctx, W, H, finish(score), dur, diff, rnd }. */
export function runMinigame(game, opts = {}) {
  const dur = clamp(Number(opts.dur) || 10, 4, 20);
  const diff = clamp(Number(opts.difficulty) || 1, 0.5, 2);
  return new Promise(resolve => {
    const ov = document.createElement('div');
    ov.className = 'mg-ov';
    ov.innerHTML = `<div class="mg-card" role="dialog" aria-label="${esc(opts.label || 'Manutenção')}">
      <div class="mg-head"><b>${esc(opts.label || 'Manutenção')}</b><span class="mg-part">${esc(opts.part || '')}</span><button type="button" class="mg-x" title="Cancelar (Esc)">✕</button></div>
      <div class="mg-time"><i></i></div>
      <canvas width="${W}" height="${H}"></canvas>
      <div class="mg-hint"></div>
      <div class="mg-pad" hidden></div>
    </div>`;
    const css = document.getElementById('mg-css') || Object.assign(document.head.appendChild(document.createElement('style')), { id: 'mg-css' });
    css.textContent = `.mg-ov{position:fixed;inset:0;z-index:70;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;font:13px/1.35 system-ui,sans-serif;color:#e8e8ea}
.mg-card{width:${W + 24}px;max-width:94vw;background:#16181e;border:1px solid #3a3d48;border-radius:10px;padding:10px 12px;box-shadow:0 10px 30px rgba(0,0,0,.5)}
.mg-head{display:flex;gap:8px;align-items:baseline}.mg-head b{flex:1}.mg-part{color:#9aa0ab;font-size:12px}.mg-x{background:none;border:0;color:#bbb;font-size:16px;cursor:pointer}
.mg-time{height:5px;background:#2c2f38;border-radius:3px;overflow:hidden;margin:6px 0}.mg-time i{display:block;height:100%;width:100%;background:#ffd34d}
.mg-card canvas{display:block;width:${W}px;max-width:100%;height:auto;background:#0e1014;border-radius:6px;touch-action:none;cursor:pointer}
.mg-hint{color:#9aa0ab;font-size:12px;margin-top:6px;min-height:16px}.mg-pad{display:flex;gap:6px;justify-content:center;margin-top:6px}
.mg-pad button{width:44px;height:36px;font-size:18px;background:#23262e;border:1px solid #3a3d48;color:#e8e8ea;border-radius:6px;cursor:pointer}`;
    document.body.appendChild(ov);
    const cv = ov.querySelector('canvas'), g = cv.getContext('2d'), hint = ov.querySelector('.mg-hint'), bar = ov.querySelector('.mg-time i'), pad = ov.querySelector('.mg-pad');
    const rnd = Math.random;
    let done = false, raf = 0, t0 = performance.now(), last = t0, timer = null;
    const cleanup = () => {
      done = true; cancelAnimationFrame(raf); clearTimeout(timer);
      window.removeEventListener('keydown', onKey, true);
      ov.remove();
    };
    const finish = score => { if (done) return; const s = clamp(Number(score) || 0, 0, 1); cleanup(); resolve(s); };
    let G = null;
    const onKey = ev => {
      if (ev.key === 'Escape') { ev.preventDefault(); finish(0); return; }
      G?.key?.(ev);
    };
    window.addEventListener('keydown', onKey, true);
    ov.querySelector('.mg-x').addEventListener('click', () => finish(0));
    const api = { ctx: g, W, H, dur, diff, rnd, hint: t => { hint.textContent = t; }, pad };
    G = GAMES[game]?.(api) || null;
    if (!G) { finish(0); return; }
    cv.addEventListener('pointerdown', ev => G.down?.(pt(ev)));
    cv.addEventListener('pointermove', ev => G.move?.(pt(ev)));
    window.addEventListener('pointerup', () => G.up?.(), true);
    const pt = ev => { const r = cv.getBoundingClientRect(); return { x: (ev.clientX - r.left) * (W / r.width), y: (ev.clientY - r.top) * (H / r.height) }; };
    // tempo: quando acaba, o jogo entrega o que tem (parcial conta)
    timer = setTimeout(() => finish(G.score()), dur * 1000);
    const loop = now => {
      if (done) return;
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      api.t = (now - t0) / 1000;
      bar.style.width = `${clamp(100 - (api.t / dur) * 100, 0, 100)}%`;
      g.clearRect(0, 0, W, H);
      G.frame(dt);
      if (G.over?.()) { finish(G.score()); return; }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
  });
}

const GAMES = {
  /** Parafusos: segure a chave sobre cada parafuso até apertar. Mais difícil = precisa segurar mais. */
  bolt({ ctx: g, W, H, dur, diff, rnd, hint }) {
    const N = 4, need = 0.9 * diff;
    const bolts = [];
    for (let i = 0; i < N; i++) {
      for (let tries = 0; tries < 40; tries++) {
        const x = 60 + rnd() * (W - 120), y = 50 + rnd() * (H - 90);
        if (bolts.every(b => Math.hypot(b.x - x, b.y - y) > 60)) { bolts.push({ x, y, p: 0 }); break; }
      }
    }
    let wr = { x: 40, y: H - 36, held: false, ox: 0, oy: 0 }, over = false;
    hint('Arraste a chave (🔧) até cada parafuso e segure até apertar.');
    const done = () => bolts.filter(b => b.p >= 1).length;
    return {
      down(p) { if (Math.hypot(p.x - wr.x, p.y - wr.y) < 22) { wr.held = true; wr.ox = p.x - wr.x; wr.oy = p.y - wr.y; } },
      move(p) { if (wr.held) { wr.x = clamp(p.x - wr.ox, 14, W - 14); wr.y = clamp(p.y - wr.oy, 14, H - 14); } },
      up() { wr.held = false; },
      frame(dt) {
        let on = null;
        for (const b of bolts) if (Math.hypot(b.x - wr.x, b.y - wr.y) < 22) on = b;
        for (const b of bolts) {
          if (b === on && wr.held) b.p = Math.min(1, b.p + dt / need);
          else if (b.p < 1) b.p = Math.max(0, b.p - dt * 0.5);
          g.fillStyle = b.p >= 1 ? '#3fae5a' : '#5b6170';
          g.beginPath(); g.arc(b.x, b.y, 16, 0, TAU); g.fill();
          g.strokeStyle = '#c9b27a'; g.lineWidth = 2;
          g.beginPath(); g.arc(b.x, b.y, 16, -Math.PI / 2, -Math.PI / 2 + TAU * b.p); g.stroke();
          g.fillStyle = '#e8e8ea'; g.font = '14px system-ui'; g.textAlign = 'center'; g.fillText(b.p >= 1 ? '✓' : '⬤', b.x, b.y + 5);
        }
        g.font = '22px system-ui'; g.textAlign = 'center'; g.fillText('🔧', wr.x, wr.y + 8);
        g.fillStyle = '#9aa0ab'; g.font = '12px system-ui'; g.textAlign = 'left'; g.fillText(`${done()} de ${N} apertados`, 8, 16);
        over = done() === N;
      },
      over: () => over,
      score: () => done() / N,
    };
  },
  /** Medidor: o ponteiro vai e vem; aperte (clique ou Espaço) quando estiver na faixa verde. 3 rodadas. */
  gauge({ ctx: g, W, H, dur, diff, rnd, hint }) {
    const R = 3, band = clamp(0.2 / diff, 0.06, 0.3); // faixa do alvo (fração da barra)
    let round = 0, pos = rnd(), dir = 1, speed = 0.55 * diff, acc = [], flash = 0, over = false;
    let center = 0.25 + rnd() * 0.5;
    hint('Aperte (clique ou Espaço) quando o ponteiro estiver na faixa verde.');
    const press = () => {
      if (over || round >= R) return;
      const d = Math.abs(pos - center);
      acc.push(clamp(1 - d / (band * 1.2), 0, 1)); flash = 0.35;
      round++;
      center = 0.2 + rnd() * 0.6; // nova faixa
      if (round >= R) over = true;
    };
    return {
      key(ev) { if (ev.code === 'Space' || ev.key === ' ') { ev.preventDefault(); press(); } },
      down() { press(); },
      frame(dt) {
        pos += dir * speed * dt;
        if (pos >= 1) { pos = 1; dir = -1; } else if (pos <= 0) { pos = 0; dir = 1; }
        const x0 = 40, bw = W - 80, y0 = 40, bh = 120;
        g.fillStyle = '#23262e'; g.fillRect(x0, y0, bw, bh);
        const cy = y0 + bh * (1 - center) - bh * band / 2;
        g.fillStyle = 'rgba(63,174,90,.65)'; g.fillRect(x0, cy, bw, bh * band);
        const py = y0 + bh * (1 - pos);
        g.fillStyle = flash > 0 ? '#ffd34d' : '#e8e8ea'; g.fillRect(x0 - 8, py - 2, bw + 16, 4);
        flash = Math.max(0, flash - dt);
        g.fillStyle = '#9aa0ab'; g.font = '12px system-ui'; g.textAlign = 'left';
        g.fillText(`Rodada ${Math.min(round + 1, R)} de ${R}`, x0, y0 + bh + 22);
        if (acc.length) g.fillText(`Última: ${Math.round(acc[acc.length - 1] * 100)}%`, x0 + 120, y0 + bh + 22);
      },
      over: () => over,
      score: () => (acc.length ? acc.reduce((s, v) => s + v, 0) / R : 0),
    };
  },
  /** Sequência: repita as setas que aparecem (5 setas). Pode usar o teclado ou os botões. */
  sequence({ ctx: g, W, H, dur, diff, rnd, hint, pad }) {
    const SYM = ['↑', '↓', '←', '→'], KEY = { ArrowUp: 0, ArrowDown: 1, ArrowLeft: 2, ArrowRight: 3 };
    const N = 5 + Math.round(diff - 1);
    const seq = Array.from({ length: N }, () => Math.floor(rnd() * 4));
    let i = 0, ok = 0, bad = 0, over = false, flash = 0, shown = 0;
    pad.hidden = false;
    pad.innerHTML = SYM.map((s, k) => `<button type="button" data-k="${k}">${s}</button>`).join('');
    hint('Repita a sequência de setas (teclado ou botões). Mostrando…');
    const input = k => {
      if (over || shown < N) return;
      if (k === seq[i]) { ok++; i++; flash = 0.2; } else { bad++; flash = -0.2; }
      if (i >= N) over = true;
    };
    pad.onclick = ev => { const b = ev.target.closest('button[data-k]'); if (b) input(+b.dataset.k); };
    return {
      key(ev) { if (ev.key in KEY) { ev.preventDefault(); input(KEY[ev.key]); } },
      frame(dt) {
        if (shown < N) { shown += dt / 0.7; } else if (!over) hint('Sua vez: repita a sequência.');
        const n = Math.min(N, Math.floor(shown));
        g.font = '64px system-ui'; g.textAlign = 'center';
        g.fillStyle = '#e8e8ea';
        const cx = W / 2, cy = H / 2 + 20;
        if (shown < N) g.fillText(SYM[seq[Math.min(n, N - 1)]], cx, cy);
        g.font = '20px system-ui';
        for (let k = 0; k < N; k++) {
          const x = W / 2 - (N * 26) / 2 + k * 26 + 13;
          g.fillStyle = k < i ? '#3fae5a' : k === i && flash < 0 ? '#c8452f' : '#5b6170';
          g.fillText(k < i ? '✓' : '•', x, 30);
        }
        if (flash) { g.fillStyle = flash > 0 ? 'rgba(63,174,90,.18)' : 'rgba(200,69,47,.18)'; g.fillRect(0, 0, W, H); flash = flash > 0 ? Math.max(0, flash - dt) : Math.min(0, flash + dt); }
        g.fillStyle = '#9aa0ab'; g.font = '12px system-ui'; g.textAlign = 'left';
        g.fillText(`Acertos ${ok} · Erros ${bad}`, 8, H - 10);
      },
      over: () => over,
      score: () => clamp(ok / N - bad * 0.05, 0, 1),
    };
  },
  /** Filtro: clique nas sujeiras para limpar. Todas limpas = 100%. */
  specks({ ctx: g, W, H, dur, diff, rnd, hint }) {
    const N = 14 + Math.round(4 * (diff - 1));
    const specks = [];
    for (let i = 0; i < N; i++) specks.push({ x: 24 + rnd() * (W - 48), y: 24 + rnd() * (H - 48), r: 6 + rnd() * 8, c: rnd() < 0.5 ? '#6b5a3a' : '#4a4f5a', off: false });
    hint('Clique nas sujeiras para limpar o filtro.');
    const cleaned = () => specks.filter(s => s.off).length;
    return {
      down(p) { for (const s of specks) if (!s.off && Math.hypot(p.x - s.x, p.y - s.y) < s.r + 4) { s.off = true; break; } },
      frame(dt) {
        g.fillStyle = '#c9b27a'; g.globalAlpha = 0.18; g.fillRect(0, 0, W, H); g.globalAlpha = 1;
        for (const s of specks) { if (s.off) continue; g.fillStyle = s.c; g.beginPath(); g.arc(s.x, s.y, s.r, 0, TAU); g.fill(); }
        g.fillStyle = '#9aa0ab'; g.font = '12px system-ui'; g.textAlign = 'left';
        g.fillText(`Limpas: ${cleaned()} de ${N}`, 8, H - 10);
      },
      over: () => cleaned() === N,
      score: () => cleaned() / N,
    };
  },
};
