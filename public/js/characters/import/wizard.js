// Assistente "Personagem a partir de PNG" (pacote P, pedido 47): carrega a imagem de corpo inteiro, remove o
// fundo (automático + varinha/borracha/restaurar/pincel), lê o esqueleto e deixa arrastar as juntas, mostra o
// boneco 3D animado com as MESMAS animações dos personagens nos 8 lados, ajustes de cor e volume, costas
// geradas ou enviadas pelo jogador, acessórios do catálogo do criador e aplica no token (mídia 'puppet').
import { h, clear, openWindow, closeWindow } from '../../ui/dom.js';
import { createEntity } from '../../shared/entities.js';
import { ANIMS, frameData, defaultD } from '../anims.js';
import { puppetService } from './service.js';
import { JOINTS, BONES as SK_BONES, wandErase, contentBox } from './analyze.js';
import { SHAPE_DEFAULTS } from './model.js';
import { puppetTokenSize, FRAME } from './puppetMedia.js';
import { accessoryUI, cleanAcc } from './accessories.js';
import { armedKind } from '../painter.js';

const WIN = 'char-import';
const DIRS = [['Frente', 0], ['¾ esq.', 45], ['Esquerda', 90], ['Costas ¾', 135], ['Costas', 180], ['Costas ¾', -135], ['Direita', -90], ['¾ dir.', -45]];
const PART_COLORS = [[200, 200, 200], [230, 70, 70], [70, 110, 235], [70, 200, 90], [225, 200, 50]];
const PART_IDS = ['body', 'armL', 'armR', 'legL', 'legR'];
const MAX_SIDE = 1600;
let _seq = 0;

const CSS = `
.pi { display: flex; gap: 12px; height: 100%; min-height: 0; padding: 10px; box-sizing: border-box; }
.pi-left { flex: 1.1; min-width: 0; display: flex; flex-direction: column; gap: 6px; min-height: 0; }
.pi-stage { position: relative; flex: 1; min-height: 360px; border: 1px solid var(--border); border-radius: 12px; overflow: hidden;
  background: radial-gradient(ellipse at 50% 30%, #4a4458 0%, #1e1b26 62%, #0f0e14 100%); user-select: none; }
.pi-stage canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
.pi-stage .pi-hint { position: absolute; left: 10px; top: 8px; font-size: 11px; opacity: .75; pointer-events: none; max-width: 80%; }
.pi-stage .pi-busy { position: absolute; right: 10px; top: 8px; font-size: 12px; background: rgba(0,0,0,.5); padding: 2px 8px; border-radius: 99px; }
.pi-strip { display: grid; grid-template-columns: repeat(8, 1fr); gap: 4px; }
.pi-strip canvas { width: 100%; aspect-ratio: .72; background: rgba(255,255,255,.04); border-radius: 6px; cursor: pointer; }
.pi-right { width: 400px; flex: none; display: flex; flex-direction: column; min-height: 0; }
.pi-tabs { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 6px; }
.pi-tabs button.active { background: var(--accent); border-color: var(--accent); color: #fff; }
.pi-body { flex: 1; overflow-y: auto; padding: 4px 6px; min-height: 0; }
.pi-row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; margin: 5px 0; }
.pi-row > select, .pi-row > input[type=text] { flex: 1; min-width: 0; }
.pi-h { font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; opacity: .55; margin: 12px 0 6px; border-bottom: 1px solid var(--border); padding-bottom: 3px; }
.pi-note { font-size: 12px; opacity: .8; line-height: 1.4; }
.pi-warn { font-size: 12px; background: rgba(255,200,80,.12); border: 1px solid rgba(255,200,80,.35); border-radius: 8px; padding: 6px 8px; margin: 6px 0; }
.pi-range { display: grid; grid-template-columns: 130px 1fr 46px; gap: 6px; align-items: center; font-size: 12px; margin: 4px 0; }
.pi-range span:last-child { text-align: right; opacity: .8; }
.pi .chip.active { background: var(--accent); border-color: var(--accent); color: #fff; }
.pi-actions { display: flex; gap: 6px; margin-top: 6px; }
.pi-actions button { flex: 1; }
.pi-actions .primary { background: var(--accent); border-color: var(--accent); color: #fff; }
.pi-drop { border: 2px dashed var(--border); border-radius: 10px; padding: 18px; text-align: center; font-size: 13px; opacity: .85; }
`;
function ensureCss() { if (!document.getElementById('pi-style')) document.head.appendChild(h('style#pi-style', CSS)); }

const clone = o => JSON.parse(JSON.stringify(o));
const toBlob = c => new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('Falha ao gerar PNG'))), 'image/png'));
const slug = s => (s || 'personagem').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'personagem';
const mk = (w, hh) => { const c = document.createElement('canvas'); c.width = w; c.height = hh; return c; };

async function imageToData(src) {
  // src: File | Blob | url → ImageData (lado maior ≤ MAX_SIDE)
  let bmp;
  if (typeof src === 'string') { const r = await fetch(src); if (!r.ok) throw new Error('imagem não encontrada'); bmp = await createImageBitmap(await r.blob()); }
  else bmp = await createImageBitmap(src);
  const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * k)), hh = Math.max(1, Math.round(bmp.height * k));
  const c = mk(w, hh);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, 0, 0, w, hh);
  bmp.close?.();
  const d = g.getImageData(0, 0, w, hh);
  return { w, h: hh, data: d.data };
}

/**
 * Abre o assistente. opts: { tokenId?, actorId?, position?, media? (edita uma mídia 'puppet' existente), onDone? }
 */
export function openImportWizard(app, opts = {}) {
  ensureCss();
  const st = app.store;
  const svc = puppetService();
  const token = opts.tokenId ? st.entity(opts.tokenId) : null;
  if (token && app.perms?.canCustomize && !app.perms.canCustomize(token)) { app.toast?.('🔒 O mestre travou a aparência deste token.', 'error'); return null; }
  const actorId = opts.actorId || token?.actorId || (!st.isGM ? st.myActor?.()?.id : null) || null;
  const startMedia = opts.media || (token?.media?.type === 'puppet' ? token.media : null);
  const S = {
    tab: 'img', orig: null, img: null, joints: null, hem: null, det: null,
    shape: { ...SHAPE_DEFAULTS, ...(startMedia?.shape || {}) },
    adjust: { brightness: 0, contrast: 1, saturation: 1, hue: 0, tint: '#ffffff', tintAmount: 0, ...(startMedia?.adjust || {}) },
    height: startMedia?.height || 1.75,
    name: startMedia?.name || token?.name || (actorId ? st.actor(actorId)?.name : '') || 'Personagem',
    back: null, backUrl: startMedia?.back || null, backFlip: startMedia?.backFlip ?? true,
    side: null, sideUrl: startMedia?.side || null, sideFlip: !!startMedia?.sideFlip,
    acc: clone(startMedia?.acc || []),
    tool: 'move', toolSize: 18, toolColor: '#c03030', wandTol: 0.1, cutTol: null,
    anim: 'idle', dir: 0, auto: true, t0: performance.now(),
    model: null, modelInfo: null, building: false, ver: 0, builtVer: -1, labels: null, showParts: false,
    drag: null, busy: '', undo: [],
    partBrush: null, partSize: 14, strokes: [],
  };
  const changedModel = () => { S.ver++; scheduleBuild(); };

  // ------------------------------------------------ palco
  const canvas = mk(10, 10);
  const hint = h('div.pi-hint');
  const busy = h('div.pi-busy', { style: { display: 'none' } });
  const stage = h('div.pi-stage', canvas, hint, busy);
  const strip = h('div.pi-strip', DIRS.map(([l, deg], i) => { const c = mk(72, 100); c.title = l; c.onclick = () => { S.dir = i; S.auto = false; setTab('prev'); }; return c; }));
  const setBusy = t => { S.busy = t; busy.textContent = t; busy.style.display = t ? '' : 'none'; };
  let view = { s: 1, ox: 0, oy: 0 };
  const resize = () => { const r = stage.getBoundingClientRect(); const dpr = Math.min(2, devicePixelRatio || 1); const W = Math.max(10, Math.round(r.width * dpr)), H = Math.max(10, Math.round(r.height * dpr)); if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; } };
  const fit = () => {
    if (!S.img) return;
    const W = canvas.width, H = canvas.height;
    const s = Math.min(W / S.img.w, H / S.img.h) * 0.94;
    view = { s, ox: (W - S.img.w * s) / 2, oy: (H - S.img.h * s) / 2 };
  };
  const toImg = ev => { const r = canvas.getBoundingClientRect(); const k = canvas.width / r.width; return [((ev.clientX - r.left) * k - view.ox) / view.s, ((ev.clientY - r.top) * k - view.oy) / view.s]; };
  let imgCanvas = null, imgDirty = true;
  const drawEdit = () => {
    resize(); fit();
    const g = canvas.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    if (!S.img) return;
    // xadrez (transparência)
    const { s, ox, oy } = view;
    g.save();
    g.beginPath(); g.rect(ox, oy, S.img.w * s, S.img.h * s); g.clip();
    const cs = 12;
    for (let y = 0; y < S.img.h * s; y += cs) for (let x = 0; x < S.img.w * s; x += cs) { g.fillStyle = ((x / cs + y / cs) & 1) ? '#3a3a44' : '#2e2e36'; g.fillRect(ox + x, oy + y, cs, cs); }
    g.restore();
    if (imgDirty || !imgCanvas) { imgCanvas = mk(S.img.w, S.img.h); imgCanvas.getContext('2d').putImageData(new ImageData(S.img.data, S.img.w, S.img.h), 0, 0); imgDirty = false; }
    g.imageSmoothingQuality = 'high';
    g.drawImage(imgCanvas, ox, oy, S.img.w * s, S.img.h * s);
    // partes (segmentação do boneco montado)
    if (S.showParts && S.labels && S.tab === 'skel') {
      const L = S.labels;
      if (!S.partsCanvas || S.partsCanvas._v !== S.builtVer) {
        const c = mk(L.w, L.h), d = c.getContext('2d').createImageData(L.w, L.h);
        for (let p = 0; p < L.w * L.h; p++) { const l = L.L[p]; if (l < 0) continue; const col = PART_COLORS[l]; d.data[p * 4] = col[0]; d.data[p * 4 + 1] = col[1]; d.data[p * 4 + 2] = col[2]; d.data[p * 4 + 3] = 120; }
        c.getContext('2d').putImageData(d, 0, 0); c._v = S.builtVer; S.partsCanvas = c;
      }
      g.drawImage(S.partsCanvas, ox, oy, S.img.w * s, S.img.h * s);
    }
    if (S.tab === 'skel' && S.strokes.length) {
      // traços do pincel de partes (ainda não remontados aparecem por cima)
      for (const st of S.strokes) {
        const col = PART_COLORS[PART_IDS.indexOf(st.part)] || [255, 255, 255];
        g.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${st.pending ? 0.75 : 0.35})`;
        g.lineWidth = st.r * 2 * s; g.lineCap = 'round'; g.lineJoin = 'round';
        g.beginPath(); st.pts.forEach((q, i) => (i ? g.lineTo(ox + q[0] * s, oy + q[1] * s) : g.moveTo(ox + q[0] * s, oy + q[1] * s))); if (st.pts.length === 1) g.lineTo(ox + st.pts[0][0] * s + 0.1, oy + st.pts[0][1] * s); g.stroke();
      }
    }
    if (S.tab === 'skel' && S.joints && !S.partBrush) {
      const P = n => [ox + S.joints[n][0] * s, oy + S.joints[n][1] * s];
      g.lineWidth = 3; g.strokeStyle = 'rgba(255,230,90,.85)';
      for (const [a, b] of SK_BONES) { const A = P(a), Bq = P(b); g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(Bq[0], Bq[1]); g.stroke(); }
      if (S.hem != null) { g.setLineDash([8, 6]); g.strokeStyle = 'rgba(120,220,255,.9)'; g.beginPath(); g.moveTo(ox, oy + S.hem * s); g.lineTo(ox + S.img.w * s, oy + S.hem * s); g.stroke(); g.setLineDash([]); g.fillStyle = '#7cf'; g.font = `${12 * (devicePixelRatio || 1)}px sans-serif`; g.fillText('barra da saia/manto (arraste)', ox + 6, oy + S.hem * s - 6); }
      for (const [n, label] of JOINTS) {
        const p = P(n);
        const left = n.endsWith('L');
        g.fillStyle = S.drag?.name === n ? '#fff' : left ? '#ff5d8f' : n.endsWith('R') ? '#4fd1ff' : '#ffd84d';
        g.beginPath(); g.arc(p[0], p[1], 7 * (devicePixelRatio || 1), 0, Math.PI * 2); g.fill();
        g.lineWidth = 2; g.strokeStyle = '#111'; g.stroke();
        if (S.hover === n || S.drag?.name === n) { g.fillStyle = '#fff'; g.font = `${13 * (devicePixelRatio || 1)}px sans-serif`; g.fillText(label, p[0] + 10, p[1] - 8); }
      }
    }
    if (S.tab === 'img' && S.cursor && ['erase', 'restore', 'paint'].includes(S.tool)) { g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.arc(ox + S.cursor[0] * s, oy + S.cursor[1] * s, S.toolSize * s, 0, Math.PI * 2); g.stroke(); }
  };

  // ------------------------------------------------ prévia 3D (quadros do worker)
  let raf = 0, frameBusy = false;
  const D = () => S.D || defaultD();
  const armedOf = () => { const w = (S.acc || []).find(a => a.slot === 'weapon' && a.id !== 'none' && (a.mount || 'hand') === 'hand'); return w ? armedKind({ weapons: [{ type: w.id, mount: 'hand' }] }) : null; };
  const poseAt = (anim, frame) => frameData(anim, frame, { D: D(), armed: armedOf() }).pose;
  const animFrame = () => {
    const def = ANIMS[S.anim] || ANIMS.idle;
    const t = (performance.now() - S.t0) / 1000;
    if (def.loop) return Math.floor(t * def.fps) % def.frames;
    const dur = def.frames / def.fps;
    const tt = t % (dur + 1.2);
    return Math.min(def.frames - 1, Math.floor(tt * def.fps));
  };
  const drawPreview = async () => {
    if (frameBusy || !S.model) return;
    frameBusy = true;
    try {
      resize();
      const H = canvas.height, W = canvas.width;
      const fh = Math.round(H * 0.98), fw = Math.round(fh * (S.aspect || 0.72));
      const theta = S.auto ? ((performance.now() - S.t0) / 1000 * 0.6) % (Math.PI * 2) : DIRS[S.dir][1] * Math.PI / 180;
      const bmp = await svc.frameOnce(S.model, { theta, pose: poseAt(S.anim, animFrame()), W: fw, H: fh, adjust: S.adjust, acc: cleanAcc(S.acc) });
      if (bmp && (S.tab === 'prev' || S.tab === 'look' || S.tab === 'back' || S.tab === 'acc')) {
        const g = canvas.getContext('2d');
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.clearRect(0, 0, W, H);
        // chão
        const gy = (H - fh) / 2 + fh - FRAME.ground / FRAME.units * fh;
        g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(W / 2, gy, fh * 0.16, fh * 0.035, 0, 0, Math.PI * 2); g.fill();
        g.drawImage(bmp, (W - fw) / 2, (H - fh) / 2);
      }
      bmp?.close?.();
    } catch (err) { console.warn('[png→personagem] prévia', err); }
    frameBusy = false;
  };
  const drawStrip = async () => {
    if (!S.model) return;
    const cs = strip.querySelectorAll('canvas');
    for (let i = 0; i < 8; i++) {
      const c = cs[i];
      const H = 200, W = Math.round(H * (S.aspect || 0.72));
      c.width = W; c.height = H;
      const bmp = await svc.frameOnce(S.model, { theta: DIRS[i][1] * Math.PI / 180, pose: poseAt('idle', 0), W, H, adjust: S.adjust, acc: cleanAcc(S.acc) }).catch(() => null);
      if (!bmp) continue;
      c.getContext('2d').drawImage(bmp, 0, 0);
      bmp.close?.();
    }
  };
  const loop = () => {
    if (!document.body.contains(stage)) return;
    if (['prev', 'look', 'back', 'acc'].includes(S.tab)) drawPreview();
    raf = requestAnimationFrame(loop);
  };

  // ------------------------------------------------ montagem do boneco (no worker)
  let buildTimer = 0;
  const scheduleBuild = () => { clearTimeout(buildTimer); buildTimer = setTimeout(build, 450); };
  async function build() {
    if (!S.img || !S.joints) return;
    if (S.building) { scheduleBuild(); return; }
    S.building = true;
    const ver = S.ver;
    setBusy('⏳ montando o boneco…');
    try {
      const bmp = await createImageBitmap(new ImageData(new Uint8ClampedArray(S.img.data), S.img.w, S.img.h));
      const J = {};
      for (const [n] of JOINTS) J[n] = [S.joints[n][0] / S.img.w, S.joints[n][1] / S.img.h];
      let back = null, side = null;
      if (S.back) back = await createImageBitmap(S.back);
      else if (S.backUrl) back = S.backUrl;
      if (S.side) side = await createImageBitmap(S.side);
      else if (S.sideUrl) side = S.sideUrl;
      const key = 'wiz' + (++_seq);
      const strokes = S.strokes.map(st => ({ part: st.part, r: st.r / S.img.h, pts: st.pts.map(q => [q[0] / S.img.w, q[1] / S.img.h]) }));
      const r = await svc.loadPreview(key, { src: bmp, joints: J, hem: S.hem != null ? S.hem / S.img.h : null, shape: S.shape, back, backFlip: S.backFlip, side, sideFlip: S.sideFlip, maxBodyPx: 760, keepLabels: true, strokes });
      if (S.model) svc.dropPreview(S.model);
      S.model = key; S.modelInfo = r.info; S.rig = r.rig; S.labels = r.labels; S.builtVer = ver;
      S.D = dFromRigPreview(r.rig);
      S.aspect = aspectFor(r.info);
      drawStrip();
      if (S.tab === 'skel') drawEdit();
    } catch (err) {
      console.warn('[png→personagem] montagem', err);
      app.toast?.('Não consegui montar o boneco: ' + (err.message || err), 'error', 6000);
    }
    S.building = false;
    setBusy('');
  }

  // ------------------------------------------------ carregar imagem
  async function loadImage(src, { already = false } = {}) {
    setBusy('⏳ lendo a imagem…');
    try {
      const img = await imageToData(src);
      S.orig = { w: img.w, h: img.h, data: new Uint8ClampedArray(img.data) };
      const r = await svc.cutout(img, { tolerance: null, remove: !already });
      S.img = r.img; S.hadAlpha = r.hadAlpha; S.smart = !!r.smart; S.vignette = !!r.vignette;
      if (r.tol != null) S.cutTol = +r.tol.toFixed(3);
      if (!S.img.data.length) throw new Error('imagem vazia');
      S.det = r.det;
      if (!r.det) throw new Error('não encontrei o personagem na imagem');
      if (!S.joints || !already) { S.joints = r.det.joints; S.hem = r.det.info.hem ?? null; }
      S.undo = [];
      imgDirty = true;
      S.ver++;
      await build();
      setTab(already ? 'prev' : 'skel');
    } catch (err) {
      app.toast?.('Imagem: ' + (err.message || err), 'error', 6000);
    }
    setBusy('');
  }
  /** Costas/lado enviados: recorta o fundo igual à frente e guarda como PNG. */
  async function loadExtra(kind, file) {
    setBusy('⏳ recortando…');
    try {
      const img = await imageToData(file);
      const r = await svc.cutout(img, { tolerance: null });
      const c = mk(r.img.w, r.img.h);
      c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(r.img.data), r.img.w, r.img.h), 0, 0);
      S[kind] = await toBlob(c);
      S[kind + 'Url'] = null;
      changedModel();
    } catch (err) { app.toast?.('Imagem: ' + (err.message || err), 'error'); }
    setBusy('');
    renderTab();
  }
  const pushUndo = () => { S.undo.push(new Uint8ClampedArray(S.img.data)); if (S.undo.length > 12) S.undo.shift(); };

  // ------------------------------------------------ mouse no palco
  canvas.addEventListener('pointerdown', ev => {
    if (!S.img) return;
    const p = toImg(ev);
    if (S.tab === 'skel' && S.partBrush) {
      const st = { part: S.partBrush, r: S.partSize, pts: [p], pending: true };
      S.strokes.push(st);
      S.drag = { stroke: st };
      canvas.setPointerCapture(ev.pointerId);
      drawEdit();
      return;
    }
    if (S.tab === 'skel' && S.joints) {
      let best = null, bd = 14 / view.s * (devicePixelRatio || 1);
      for (const [n] of JOINTS) { const q = S.joints[n]; const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < bd) { bd = d; best = n; } }
      if (best) S.drag = { name: best };
      else if (S.hem != null && Math.abs(p[1] - S.hem) < 10 / view.s) S.drag = { name: '__hem' };
      if (S.drag) canvas.setPointerCapture(ev.pointerId);
      drawEdit();
      return;
    }
    if (S.tab === 'img') {
      if (S.tool === 'wand') { pushUndo(); wandErase(S.img, p[0], p[1], S.wandTol); imgDirty = true; drawEdit(); changedModel(); return; }
      if (S.tool === 'pick') { const x = Math.round(p[0]), y = Math.round(p[1]); if (x >= 0 && y >= 0 && x < S.img.w && y < S.img.h) { const i = (y * S.img.w + x) * 4; S.toolColor = '#' + [0, 1, 2].map(k => S.img.data[i + k].toString(16).padStart(2, '0')).join(''); renderTab(); } return; }
      if (['erase', 'restore', 'paint'].includes(S.tool)) { pushUndo(); S.drag = { brush: true, last: p }; canvas.setPointerCapture(ev.pointerId); brushAt(p, p); }
    }
  });
  canvas.addEventListener('pointermove', ev => {
    if (!S.img) return;
    const p = toImg(ev);
    S.cursor = p;
    if (S.drag?.stroke) { const st = S.drag.stroke, l = st.pts[st.pts.length - 1]; if (Math.hypot(p[0] - l[0], p[1] - l[1]) > st.r * 0.35) { st.pts.push(p); drawEdit(); } return; }
    if (S.drag?.name === '__hem') { S.hem = Math.max(0, Math.min(S.img.h, p[1])); drawEdit(); return; }
    if (S.drag?.name) { S.joints[S.drag.name] = [p[0], p[1]]; drawEdit(); return; }
    if (S.drag?.brush) { brushAt(S.drag.last, p); S.drag.last = p; return; }
    if (S.tab === 'skel' && S.joints) { let best = null, bd = 14 / view.s * (devicePixelRatio || 1); for (const [n] of JOINTS) { const q = S.joints[n]; const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < bd) { bd = d; best = n; } } if (best !== S.hover) { S.hover = best; drawEdit(); } }
    if (S.tab === 'img' && ['erase', 'restore', 'paint'].includes(S.tool)) drawEdit();
  });
  const endDrag = () => { if (!S.drag) return; const was = S.drag; S.drag = null; if (was.stroke) { was.stroke.pending = false; S.showParts = true; } if (was.name || was.brush || was.stroke) changedModel(); drawEdit(); };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  stage.addEventListener('dragover', e => e.preventDefault());
  stage.addEventListener('drop', e => { e.preventDefault(); const f = [...(e.dataTransfer?.files || [])].find(x => /^image\//.test(x.type)); if (f) loadImage(f); });

  function brushAt(a, b) {
    const { w, h: H, data } = S.img;
    const r = S.toolSize;
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (r * 0.4)));
    const col = parseInt(S.toolColor.slice(1), 16);
    const cr = col >> 16 & 255, cg = col >> 8 & 255, cb = col & 255;
    // original na mesma escala (o recorte tem o mesmo tamanho do original)
    const O = S.orig && S.orig.w === w && S.orig.h === H ? S.orig.data : null;
    for (let k = 0; k <= steps; k++) {
      const cx = a[0] + (b[0] - a[0]) * k / steps, cy = a[1] + (b[1] - a[1]) * k / steps;
      for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(H - 1, Math.ceil(cy + r)); y++) for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(w - 1, Math.ceil(cx + r)); x++) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        if (d > r) continue;
        const soft = Math.min(1, (r - d) / Math.max(1, r * 0.25));
        const i = (y * w + x) * 4;
        if (S.tool === 'erase') data[i + 3] = Math.min(data[i + 3], Math.round(255 * (1 - soft)));
        else if (S.tool === 'restore' && O) { for (let c = 0; c < 3; c++) data[i + c] = O[i + c]; data[i + 3] = Math.max(data[i + 3], Math.round(O[i + 3] * soft)); }
        else if (S.tool === 'paint') { const a0 = data[i + 3] / 255, s0 = soft * 0.9; data[i] = data[i] * (1 - s0) + cr * s0; data[i + 1] = data[i + 1] * (1 - s0) + cg * s0; data[i + 2] = data[i + 2] * (1 - s0) + cb * s0; data[i + 3] = Math.max(data[i + 3], Math.round(255 * Math.min(1, a0 + soft))); }
      }
    }
    imgDirty = true;
    drawEdit();
  }

  // ------------------------------------------------ abas
  const body = h('div.pi-body');
  const put = (...a) => body.append(...a.flat().filter(x => x != null && x !== false));
  const tabsBar = h('div.pi-tabs');
  const TABS = [['img', '📥 Imagem'], ['skel', '🦴 Esqueleto'], ['prev', '🎬 Prévia'], ['look', '🎨 Ajustes'], ['back', '🔄 Costas'], ['acc', '🎩 Acessórios']];
  function setTab(id) {
    S.tab = id;
    for (const b of tabsBar.children) b.classList.toggle('active', b.dataset.id === id);
    renderTab();
    if (['img', 'skel'].includes(id)) drawEdit();
    hint.textContent = {
      img: S.img ? 'Ferramentas: varinha (clique tira a região parecida), borracha, restaurar, pincel. Arraste uma imagem para cá para trocar.' : 'Arraste um PNG de corpo inteiro (de frente) para cá, ou use “Escolher imagem”.',
      skel: 'Arraste as juntas para o lugar certo. Rosa = lado ESQUERDO do personagem (à direita na imagem); azul = direito.',
      prev: 'Prévia com as mesmas animações dos personagens do criador. Clique numa miniatura para ver aquele lado.',
      look: 'Ajustes não destrutivos de cor e de volume (perfil).', back: 'Costas: geradas da frente ou a sua imagem.', acc: 'Itens do catálogo do criador presos aos ossos.',
    }[id] || '';
  }
  for (const [id, label] of TABS) tabsBar.append(h('button', { dataset: { id }, onclick: () => setTab(id) }, label));

  const range = (label, get, set, min, max, step, fmt = v => v.toFixed(2), after = changedModel) => {
    const val = h('span', fmt(get()));
    const inp = h('input', { type: 'range', min, max, step, value: get(), oninput: e => { set(+e.target.value); val.textContent = fmt(+e.target.value); }, onchange: () => after() });
    return h('div.pi-range', h('span', label), inp, val);
  };
  const toolBtn = (id, label) => h('button.chip' + (S.tool === id ? '.active' : ''), { onclick: () => { S.tool = id; renderTab(); } }, label);

  function renderTab() {
    clear(body);
    if (S.tab === 'img') {
      const file = h('input', { type: 'file', accept: 'image/*', style: { display: 'none' }, onchange: e => { const f = e.target.files?.[0]; if (f) loadImage(f); } });
      put(file,
        h('div.pi-drop', h('div', 'PNG de corpo inteiro, de frente, de preferência com fundo transparente.'), h('div.pi-row', { style: { justifyContent: 'center' } },
          h('button', { onclick: () => file.click() }, '📂 Escolher imagem…'),
          app.pickAsset ? h('button', { onclick: async () => { const a = await app.pickAsset('image'); const url = a?.url || a; if (typeof url === 'string') loadImage(url); } }, '📚 Da biblioteca') : null)));
      if (!S.img) { put(h('div.pi-note', { style: { marginTop: '10px' } }, 'Funciona melhor com: personagem inteiro de frente, braços um pouco afastados do corpo, pernas visíveis, sem objetos grandes na frente do corpo. Fundo liso ou transparente.')); return; }
      put(h('div.pi-h', 'Fundo'),
        h('div.pi-note', S.smart ? (S.vignette ? '✔ A imagem tinha uma moldura transparente com a foto dentro: o fundo da foto foi separado do personagem pelo recorte inteligente (cores do personagem × cores do fundo).' : '✔ Fundo difícil (foto, degradê ou desenho atrás): usei o recorte inteligente (cores do personagem × cores do fundo, contornos). Confira as bordas; a borracha/restaurar corrigem o resto.') : S.hadAlpha ? '✔ A imagem já tinha fundo transparente.' : '✔ Fundo removido automaticamente (cor das bordas, tolerância calculada pelo ruído do fundo). Se sobrou fundo, aumente; se comeu parte do personagem (pele clara em fundo claro), diminua e clique em “Remover o fundo de novo”.'),
        range('Tolerância do fundo', () => S.cutTol ?? 0.12, v => { S.cutTol = v; }, 0.02, 0.4, 0.005, v => v.toFixed(3), () => { }),
        h('div.pi-row', h('button', { onclick: async () => { if (!S.orig) return; setBusy('⏳ removendo o fundo…'); pushUndo(); const r = await svc.cutout({ w: S.orig.w, h: S.orig.h, data: new Uint8ClampedArray(S.orig.data) }, { tolerance: S.cutTol, force: true }); S.img = r.img; imgDirty = true; setBusy(''); drawEdit(); changedModel(); } }, '🧹 Remover o fundo de novo'),
          h('button', { onclick: () => { if (!S.orig) return; pushUndo(); S.img = { w: S.orig.w, h: S.orig.h, data: new Uint8ClampedArray(S.orig.data) }; imgDirty = true; drawEdit(); changedModel(); } }, '↩ Imagem original')),
        // V7: recorte por cor do personagem × cor do fundo (fundo de foto, degradê, desenho atrás, moldura oval)
        h('div.pi-row', h('button', { title: 'Para fundos que não são lisos: foto, degradê, cenário desenhado, moldura oval', onclick: async () => { if (!S.orig) return; setBusy('⏳ recorte inteligente…'); pushUndo(); const r = await svc.cutout({ w: S.orig.w, h: S.orig.h, data: new Uint8ClampedArray(S.orig.data) }, { smart: true }); S.img = r.img; S.smart = !!r.smart; if (r.det) { S.det = r.det; S.joints = r.det.joints; S.hem = r.det.info.hem ?? null; } imgDirty = true; setBusy(''); drawEdit(); changedModel(); renderTab(); } }, '✂️ Recorte inteligente (fundo difícil)')),
        h('div.pi-h', 'Ferramentas (clique/arraste na imagem)'),
        h('div.pi-row', toolBtn('wand', '🪄 Varinha'), toolBtn('erase', '🧽 Borracha'), toolBtn('restore', '🩹 Restaurar'), toolBtn('paint', '🖌️ Pincel'), toolBtn('pick', '💧 Conta-gotas')),
        S.tool === 'wand' ? range('Tolerância da varinha', () => S.wandTol, v => { S.wandTol = v; }, 0.02, 0.4, 0.01, v => v.toFixed(2), () => { }) : null,
        ['erase', 'restore', 'paint'].includes(S.tool) ? range('Tamanho do pincel', () => S.toolSize, v => { S.toolSize = v; }, 2, 80, 1, v => v + ' px', () => { }) : null,
        ['paint', 'pick'].includes(S.tool) ? h('div.pi-row', h('span', 'Cor'), h('input', { type: 'color', value: S.toolColor, oninput: e => { S.toolColor = e.target.value; } })) : null,
        h('div.pi-row', h('button', { disabled: !S.undo.length, onclick: () => { const d = S.undo.pop(); if (d) { S.img.data = d; imgDirty = true; drawEdit(); changedModel(); renderTab(); } } }, '↶ Desfazer'),
          h('button', { onclick: () => { pushUndo(); mirrorImage(); } }, '⇋ Espelhar')),
      );
    } else if (S.tab === 'skel') {
      if (!S.joints) { put(h('div.pi-note', 'Carregue uma imagem primeiro.')); return; }
      const c = S.det?.info?.confidence || {};
      const low = Object.entries({ head: 'cabeça/pescoço', armL: 'braço esquerdo', armR: 'braço direito', legs: 'pernas' }).filter(([k]) => (c[k] ?? 1) < 0.7).map(([, v]) => v);
      put(h('div.pi-note', 'Leitura automática do esqueleto. Confira cada junta: cotovelos, punhos, joelhos e tornozelos fazem as dobras; a ponta da mão orienta a mão e as armas.'),
        low.length ? h('div.pi-warn', '⚠ Confira com atenção: ' + low.join(', ') + ' (a leitura teve pouca certeza).') : null,
        h('div.pi-row', h('button', { onclick: async () => { setBusy('⏳ lendo o esqueleto…'); const det = await svc.detect({ w: S.img.w, h: S.img.h, data: new Uint8ClampedArray(S.img.data) }); setBusy(''); if (det) { S.det = det; S.joints = det.joints; S.hem = det.info.hem ?? null; drawEdit(); changedModel(); renderTab(); } } }, '🔍 Detectar de novo'),
          h('button', { onclick: () => { swapSides(); drawEdit(); changedModel(); } }, '⇄ Trocar esquerda/direita')),
        h('label.pi-row', h('input', { type: 'checkbox', checked: S.showParts, onchange: e => { S.showParts = e.target.checked; drawEdit(); } }), h('span', { style: { flex: '1' } }, 'Mostrar as partes (corpo, braços, pernas)')),
        h('label.pi-row', h('input', { type: 'checkbox', checked: S.hem != null, onchange: e => { S.hem = e.target.checked ? Math.round(lerpN(S.joints.kneeL[1], S.joints.ankleL[1], 0.6)) : null; drawEdit(); changedModel(); } }), h('span', { style: { flex: '1' } }, 'Saia, vestido ou manto longo (o pano acompanha as duas pernas)')),
        h('div.pi-h', 'Pincel de partes (corrige o que pertence a cada parte)'),
        h('div.pi-note', 'Pinte por cima da imagem para dizer de quem é aquele pedaço (ex.: o pano do manto embaixo da mão é do CORPO, não do braço). Com o pincel ligado as juntas não se mexem.'),
        h('div.pi-row', ...[[null, 'Desligado'], ['body', 'Corpo'], ['armL', 'Braço esq.'], ['armR', 'Braço dir.'], ['legL', 'Perna esq.'], ['legR', 'Perna dir.']].map(([id, l]) => h('button.chip' + (S.partBrush === id ? '.active' : ''), { onclick: () => { S.partBrush = id; if (id) S.showParts = true; renderTab(); drawEdit(); } }, l))),
        S.partBrush ? range('Tamanho do pincel', () => S.partSize, v => { S.partSize = v; }, 3, 80, 1, v => v + ' px', () => { }) : null,
        h('div.pi-row', h('button', { disabled: !S.strokes.length, onclick: () => { S.strokes.pop(); drawEdit(); changedModel(); renderTab(); } }, '↶ Desfazer traço'), h('button', { disabled: !S.strokes.length, onclick: () => { S.strokes = []; drawEdit(); changedModel(); renderTab(); } }, '✖ Limpar traços')),
        h('div.pi-h', 'Juntas'),
        h('div.pi-note', JOINTS.map(([, l]) => l).join(' · ')),
      );
    } else if (S.tab === 'prev') {
      const names = Object.keys(ANIMS);
      put(
        h('div.pi-row', h('span', 'Animação'), h('select', { onchange: e => { S.anim = e.target.value; S.t0 = performance.now(); } }, names.map(n => h('option', { value: n, selected: n === S.anim }, n)))),
        h('div.pi-row', ...DIRS.map(([l], i) => h('button.chip' + (!S.auto && S.dir === i ? '.active' : ''), { onclick: () => { S.dir = i; S.auto = false; renderTab(); } }, l)), h('button.chip' + (S.auto ? '.active' : ''), { onclick: () => { S.auto = !S.auto; renderTab(); } }, '⟳ Girar')),
        h('div.pi-row', ...['idle', 'walk', 'run', 'sneak', 'crouch', 'jump', 'sit', 'lie', 'attack_slash', 'punch', 'cast', 'wave', 'dead'].filter(n => ANIMS[n]).map(n => h('button.chip' + (S.anim === n ? '.active' : ''), { onclick: () => { S.anim = n; S.t0 = performance.now(); renderTab(); } }, n))),
        h('div.pi-note', { style: { marginTop: '8px' } }, 'Frente = a imagem original. Lados e costas são reconstruídos: o volume vem de cilindros em volta dos ossos (largura medida na imagem, profundidade estimada); as costas trocam o rosto pelo cabelo pela cor amostrada. Ajuste o volume em 🎨 Ajustes ou envie as suas costas em 🔄 Costas.'),
      );
    } else if (S.tab === 'look') {
      const A = S.adjust, P = S.shape;
      const re = () => { };
      put(h('div.pi-h', 'Cor (não destrutivo)'),
        range('Brilho', () => A.brightness, v => { A.brightness = v; }, -0.4, 0.4, 0.01, v => v.toFixed(2), re),
        range('Contraste', () => A.contrast, v => { A.contrast = v; }, 0.5, 1.6, 0.01, v => v.toFixed(2), re),
        range('Saturação', () => A.saturation, v => { A.saturation = v; }, 0, 2, 0.01, v => v.toFixed(2), re),
        range('Matiz', () => A.hue, v => { A.hue = v; }, -180, 180, 1, v => v + '°', re),
        h('div.pi-row', h('span', 'Tingir'), h('input', { type: 'color', value: A.tint, oninput: e => { A.tint = e.target.value; } })),
        range('Força do tingimento', () => A.tintAmount, v => { A.tintAmount = v; }, 0, 1, 0.01, v => Math.round(v * 100) + '%', re),
        h('div.pi-h', 'Volume (lados e costas)'),
        range('Espessura do tronco', () => P.torso, v => { P.torso = v; }, 0.3, 1.1, 0.01),
        range('Profundidade da cabeça', () => P.head, v => { P.head = v; }, 0.6, 1.5, 0.01),
        range('Espessura dos membros', () => P.limbs, v => { P.limbs = v; }, 0.5, 1.5, 0.01),
        range('Nariz/perfil', () => P.nose, v => { P.nose = v; }, 0, 1, 0.01),
        range('Formato (redondo → quadrado)', () => P.boxy, v => { P.boxy = v; }, 2, 4, 0.05),
        range('Manter a pose da imagem', () => P.keep, v => { P.keep = v; }, 0, 1, 0.01, v => Math.round(v * 100) + '%'),
        h('div.pi-note', '“Manter a pose” = quanto os braços/pernas ficam na abertura da imagem durante as animações (0% = postura padrão dos personagens).'),
        h('div.pi-h', 'Tamanho'),
        range('Altura (m)', () => S.height, v => { S.height = v; }, 0.5, 3.5, 0.01, v => v.toFixed(2) + ' m', () => { }),
      );
    } else if (S.tab === 'back') {
      const file = h('input', { type: 'file', accept: 'image/*', style: { display: 'none' }, onchange: e => { const f = e.target.files?.[0]; if (f) loadExtra('back', f); } });
      const sfile = h('input', { type: 'file', accept: 'image/*', style: { display: 'none' }, onchange: e => { const f = e.target.files?.[0]; if (f) loadExtra('side', f); } });
      put(file, sfile,
        h('div.pi-h', 'Costas'),
        h('div.pi-note', S.back || S.backUrl ? '✔ Usando a SUA imagem de costas (alinhada pela altura do personagem).' : 'As costas são geradas da frente: roupas com os detalhes suavizados, o rosto vira cabelo (cor amostrada no alto da cabeça) e o cabelo comprido cobre as costas.'),
        h('div.pi-row', h('button', { onclick: () => file.click() }, '📂 Enviar imagem de costas…'),
          (S.back || S.backUrl) ? h('button', { onclick: () => { S.back = null; S.backUrl = null; changedModel(); renderTab(); } }, '✖ Voltar às geradas') : null),
        (S.back || S.backUrl) ? h('label.pi-row', h('input', { type: 'checkbox', checked: S.backFlip, onchange: e => { S.backFlip = e.target.checked; changedModel(); } }), h('span', { style: { flex: '1' } }, 'Espelhar (a imagem de costas foi desenhada vista por trás)')) : null,
        h('div.pi-h', 'Lado (perfil)'),
        h('div.pi-note', S.side || S.sideUrl ? '✔ Usando a SUA imagem de lado: ela pinta as laterais (os dois lados) e dá a profundidade do tronco e da cabeça.' : 'Sem imagem de lado, os lados (perfil e ¾) saem do volume do boneco: a frente e as costas se encontram nas laterais. Envie um perfil (personagem olhando para a ESQUERDA da imagem) para lados fiéis.'),
        h('div.pi-row', h('button', { onclick: () => sfile.click() }, '📂 Enviar imagem de lado…'),
          (S.side || S.sideUrl) ? h('button', { onclick: () => { S.side = null; S.sideUrl = null; changedModel(); renderTab(); } }, '✖ Sem imagem de lado') : null),
        (S.side || S.sideUrl) ? h('label.pi-row', h('input', { type: 'checkbox', checked: S.sideFlip, onchange: e => { S.sideFlip = e.target.checked; changedModel(); } }), h('span', { style: { flex: '1' } }, 'O personagem olha para a DIREITA na imagem (espelhar)')) : null,
        h('div.pi-note', { style: { marginTop: '8px' } }, 'Confira nas miniaturas “Esquerda/Direita” e “Costas” abaixo da prévia.'),
        h('div.pi-row', ...[2, 3, 4, 5, 6].map(i => h('button.chip', { onclick: () => { S.dir = i; S.auto = false; } }, DIRS[i][0]))),
      );
    } else if (S.tab === 'acc') {
      put(accessoryUI(app, S, () => { renderTab(); clearTimeout(S.stripT); S.stripT = setTimeout(drawStrip, 300); }));
    }
  }

  function mirrorImage() {
    const { w, h: H, data } = S.img;
    for (let y = 0; y < H; y++) for (let x = 0; x < w / 2; x++) { const a = (y * w + x) * 4, b = (y * w + (w - 1 - x)) * 4; for (let c = 0; c < 4; c++) { const t = data[a + c]; data[a + c] = data[b + c]; data[b + c] = t; } }
    if (S.orig) { const o = S.orig; for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w / 2; x++) { const a = (y * o.w + x) * 4, b = (y * o.w + (o.w - 1 - x)) * 4; for (let c = 0; c < 4; c++) { const t = o.data[a + c]; o.data[a + c] = o.data[b + c]; o.data[b + c] = t; } } }
    for (const st of S.strokes) st.pts = st.pts.map(q => [w - q[0], q[1]]);
    if (S.joints) { for (const k of Object.keys(S.joints)) S.joints[k] = [w - S.joints[k][0], S.joints[k][1]]; swapSides(); }
    imgDirty = true; drawEdit(); changedModel();
  }
  function swapSides() {
    const J = S.joints;
    for (const base of ['shoulder', 'elbow', 'wrist', 'hand', 'hip', 'knee', 'ankle']) { const t = J[base + 'L']; J[base + 'L'] = J[base + 'R']; J[base + 'R'] = t; }
    const sw = { armL: 'armR', armR: 'armL', legL: 'legR', legR: 'legL' };
    for (const st of S.strokes) st.part = sw[st.part] || st.part;
  }

  // ------------------------------------------------ aplicar
  const nameInput = h('input', { type: 'text', value: S.name, placeholder: 'Nome', oninput: e => { S.name = e.target.value; } });
  const canApply = !token || !app.perms?.canCustomize || app.perms.canCustomize(token);
  const applyBtn = h('button.primary', { disabled: !canApply, onclick: () => apply() }, token ? '✅ Aplicar ao token' : '✅ Criar token');
  async function apply() {
    if (!S.img || !S.joints) { app.toast('Carregue uma imagem primeiro.', 'error'); return; }
    if (token && app.perms?.canCustomize && !app.perms.canCustomize(st.entity(token.id) || token)) { app.toast('🔒 Aparência travada pelo mestre.', 'error'); return; }
    applyBtn.disabled = true; const label = applyBtn.textContent; applyBtn.textContent = '⏳ Enviando…';
    try {
      if (S.building || S.builtVer !== S.ver) await build();
      const media = await buildMedia(app, S);
      const size = puppetTokenSize(media);
      const aId = actorId && (st.ownsActor ? st.ownsActor(st.actor(actorId)) : st.isGM) ? actorId : null;
      if (aId) await st.updateActor(aId, { ...(media.url ? { img: media.url } : {}), tokenMedia: media, tokenSize: size }).catch(() => { });
      const collider = { radius: 0.25, height: +S.height.toFixed(2) };
      if (token) {
        const changes = { media, size, collider: { ...(token.collider || {}), ...collider } };
        if (st.isGM && !token.actorId) changes.name = S.name;
        await st.updateEntity(token.id, changes);
      } else {
        if (!st.isGM && !aId) throw new Error('Crie sua ficha primeiro (aba Fichas) para colocar seu personagem.');
        const position = opts.position || app.cameras?.target?.toArray?.() || [0, 0, 0];
        const ent = createEntity('token', { name: aId ? st.actor(aId).name : S.name, actorId: aId, media, size, position, collider, disposition: st.isGM && !aId ? 'hostile' : 'friendly', vision: { enabled: true, range: 40, mode: 'normal' } });
        const r = await st.createEntity(ent);
        if (r?.ids) app.interaction?.select?.(r.ids);
      }
      app.toast('🖼️ Personagem aplicado!', 'ok');
      opts.onDone?.(media);
      closeWindow(WIN);
    } catch (e) { app.toast(e.message || String(e), 'error', 6000); }
    applyBtn.disabled = false; applyBtn.textContent = label;
  }

  const left = h('div.pi-left', stage, strip);
  const right = h('div.pi-right', tabsBar, body, h('div.pi-row', h('span', 'Nome'), nameInput), h('div.pi-actions', applyBtn, h('button', { onclick: () => closeWindow(WIN) }, 'Cancelar')));
  openWindow(WIN, {
    title: token ? `🖼️ Personagem a partir de PNG — ${token.name || 'token'}` : '🖼️ Personagem a partir de PNG',
    content: h('div.pi', left, right), width: 1120, height: 800,
    onClose: () => { cancelAnimationFrame(raf); clearTimeout(buildTimer); if (S.model) svc.dropPreview(S.model); ro?.disconnect(); },
  });
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { if (['img', 'skel'].includes(S.tab)) drawEdit(); }) : null;
  ro?.observe(stage);
  setTab('img');
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(loop);
  // edição de um personagem já importado
  if (startMedia?.src) {
    (async () => {
      setBusy('⏳ abrindo…');
      try {
        const img = await imageToData(startMedia.src);
        S.orig = { w: img.w, h: img.h, data: new Uint8ClampedArray(img.data) };
        S.img = img; S.hadAlpha = true;
        S.joints = {};
        for (const [n] of JOINTS) { const v = startMedia.joints[n]; S.joints[n] = [v[0] * img.w, v[1] * img.h]; }
        S.hem = startMedia.hem != null ? startMedia.hem * img.h : null;
        S.strokes = (startMedia.strokes || []).map(st => ({ part: st.part, r: st.r * img.h, pts: st.pts.map(q => [q[0] * img.w, q[1] * img.h]) }));
        imgDirty = true; S.ver++;
        await build();
        setTab('prev');
      } catch (err) { app.toast('Não consegui abrir: ' + (err.message || err), 'error'); }
      setBusy('');
    })();
  } else if (opts.file) loadImage(opts.file);
  return { state: S, loadImage, setTab, apply, build, get model() { return S.model; } };
}

const lerpN = (a, b, t) => a + (b - a) * t;

/** Medidas p/ o IK das pernas (mesma lógica da mídia). */
function dFromRigPreview(rig) {
  const base = defaultD();
  if (!rig) return base;
  const L = rig.lens, P = rig.restPos;
  return { ...base, thigh: (L.thighL + L.thighR) / 2, shin: (L.shinL + L.shinR) / 2, hipY: P.pelvis[1] + 0.018, hipJX: Math.max(0.02, (Math.abs(P.thighL[0] - P.pelvis[0]) + Math.abs(P.thighR[0] - P.pelvis[0])) / 2), ankleH: ((rig.ankleH?.L ?? 0.04) + (rig.ankleH?.R ?? 0.04)) / 2, footL: rig.footL || base.footL };
}
/** Largura do quadro: cabe o personagem (armas largas, asas) e as poses. */
function aspectFor(info) { const half = Math.max(0.42, (info?.maxX || 0.3) + 0.06); return Math.min(1.6, Math.max(0.72, +(2 * half / FRAME.units).toFixed(3))); }

/** Recorta, envia os arquivos (imagem, costas, retrato) e monta a mídia 'puppet'. */
export async function buildMedia(app, S) {
  const box = contentBox(S.img, 8) || { x0: 0, y0: 0, x1: S.img.w - 1, y1: S.img.h - 1 };
  const m = 4;
  const x0 = Math.max(0, box.x0 - m), y0 = Math.max(0, box.y0 - m), x1 = Math.min(S.img.w - 1, box.x1 + m), y1 = Math.min(S.img.h - 1, box.y1 + m);
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
  const full = mk(S.img.w, S.img.h);
  full.getContext('2d').putImageData(new ImageData(S.img.data, S.img.w, S.img.h), 0, 0);
  const crop = mk(cw, ch);
  crop.getContext('2d').drawImage(full, x0, y0, cw, ch, 0, 0, cw, ch);
  const base = `${slug(S.name)}-${Date.now().toString(36)}`;
  const up = async (canvasOrBlob, name) => {
    const blob = canvasOrBlob instanceof Blob ? canvasOrBlob : await toBlob(canvasOrBlob);
    const r = await app.uploadFile(new File([blob], name, { type: blob.type || 'image/png' }));
    if (!r?.url) throw new Error('falha no envio');
    return r.url;
  };
  const src = await up(crop, `${base}-png-personagem.png`);
  const joints = {};
  for (const [n] of JOINTS) joints[n] = [+((S.joints[n][0] - x0) / cw).toFixed(5), +((S.joints[n][1] - y0) / ch).toFixed(5)];
  let back = S.backUrl || null;
  if (S.back) back = await up(S.back, `${base}-costas.png`);
  let side = S.sideUrl || null;
  if (S.side) side = await up(S.side, `${base}-lado.png`);
  // retrato: cabeça e ombros
  let portrait = null;
  try {
    const top = S.joints.headTop, nk = S.joints.neck;
    const hh = Math.max(8, nk[1] - top[1]);
    const size = hh * 2.1, cx = (top[0] + nk[0]) / 2, cy = top[1] + hh * 0.85;
    const pc = mk(256, 256);
    pc.getContext('2d').drawImage(full, cx - size / 2, cy - size / 2, size, size, 0, 0, 256, 256);
    portrait = await up(pc, `${base}-retrato.png`);
  } catch (err) { console.warn('[png→personagem] retrato', err); }
  const media = {
    type: 'puppet', v: 1, src, joints, hem: S.hem != null ? +((S.hem - y0) / ch).toFixed(5) : null,
    shape: { ...S.shape }, adjust: { ...S.adjust }, back, backFlip: S.backFlip, side, sideFlip: !!S.sideFlip,
    height: +S.height.toFixed(2), aspect: aspectFor(S.modelInfo), name: S.name,
    strokes: S.strokes.length ? S.strokes.map(st => ({ part: st.part, r: +(st.r / ch).toFixed(4), pts: st.pts.map(q => [+((q[0] - x0) / cw).toFixed(4), +((q[1] - y0) / ch).toFixed(4)]) })) : null,
    acc: cleanAcc(S.acc),
  };
  const w = media.acc.find(a => a.slot === 'weapon' && (a.mount || 'hand') === 'hand');
  if (w) media.armed = armedKind({ weapons: [{ type: w.id, mount: 'hand' }] });
  if (portrait) { media.url = portrait; media.portraitUrl = portrait; }
  return media;
}
