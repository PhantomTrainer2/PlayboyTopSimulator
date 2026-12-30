// V9 (F7) P2 — Limpeza (classe T), em Node, sem navegador: quadrados coloridos, bonecos planos, vão da boate, fachada antiga
// e caixas das peças refeitas. "Antes": OLD=HEAD node tools/qa/tests/y9_f7_limpeza_node.mjs (tem que reprovar).
import { imp, THREE } from './y9_f3a_lib.mjs';

const PR = await imp('engine/primitives.js');
for (const f of ['build/assetsCyber.js', 'build/cyberAtmos.js', 'build/cyberTowers.js', 'build/cyberBlockAssets.js', 'places/assetsUC.js']) await imp(f);
const { PropView } = await imp('engine/entities/propView.js');

const checks = [];
const ok = (name, pass, info = '') => { checks.push({ name, pass: !!pass, info }); console.log(`${pass ? 'PASSOU' : 'FALHOU'}  ${name}${info ? '  — ' + info : ''}`); };
const make = (id, p) => { const r = PR.buildPrimitive(id, p || {}, {}); const o = r?.isObject3D ? r : r.object; o.updateMatrixWorld(true); return { o, tick: r.tick }; };
const meshesOf = o => { const l = []; o.traverse(m => { if (m.isMesh || m.isPoints || m.isLine) l.push(m); }); return l; };

// 1) nenhum ponto sem textura (o WebGL desenha quadrado) e air-flyers / air-swarm vazios
{
  const ids = PR.listPrimitives ? PR.listPrimitives().map(d => d.id || d) : [];
  const known = ['holo-big', 'led-wall', 'neon-span', 'air-swarm', 'air-blimp', 'air-flyers', 'horizon-glow', 'neon-flash', 'monorail', 'megatower', 'neon-anim', 'hologram', 'puddle', 'steam-vent', 'drone', 'arcade-cabinet', 'capsule-pod', 'ripper-chair', 'cyber-limbs', 'holo-jukebox', 'street-stall', 'cyber-tower', 'cyber-facade', 'cy-mega', 'neon-glow', 'cy-container', 'cy-hydro', 'cy-tank', 'cy-chimney', 'cy-pipes', 'cy-crane', 'cy-shack', 'cy-lona', 'cy-rubble', 'cy-shell', 'cy-antenna', 'cy-dish', 'cy-heli', 'cy-fire-escape', 'cy-floors', 'cy-walkway', 'cy-cat', 'cy-rat', 'cy-station', 'cy-blockfx', 'cy-puddles'];
  const all = [...new Set([...known.map(k => 'pack:' + k), ...ids.filter(i => /^pack:(cy|cyber|air|uc-cy)/.test(i))])].filter(id => PR.getPrimitive(id));
  const bad = [], broke = [];
  for (const id of all) {
    try { for (const m of meshesOf(make(id, id === 'pack:cy-floors' ? { r: [0, 0, 2, 2] } : {}).o)) if (m.isPoints && !m.material.map) bad.push(id); } catch (e) { broke.push(id + ': ' + e.message.slice(0, 60)); }
  }
  ok('0 THREE.Points sem textura nas primitivas cyber', !bad.length && !broke.length && all.length >= 45, `${all.length} primitivas; com ponto: ${bad.join(', ') || 'nenhuma'}${broke.length ? '; quebraram: ' + broke.join(' | ') : ''}`);
  for (const id of ['pack:air-flyers', 'pack:air-swarm']) {
    const r = make(id, { n: 18, r: 90, y: 34 });
    ok(`${id}: grupo vazio e sem tick`, meshesOf(r.o).length === 0 && !r.tick, `${meshesOf(r.o).length} objetos, tick ${!!r.tick}`);
  }
}

// 2) boate: vão da porta livre (raio a 1,2 m em 5 posições), nas larguras do lote e nas 2 larguras de porta
{
  const ray = new THREE.Raycaster(), hits = [], blocked = [];
  let shots = 0, maxOp = 0;
  for (const w of [13.5, 16.5, 19.5]) for (const doorW of [2.0, 2.4]) {
    const { o, tick } = make('pack:uc-club-front', { w, doorW, doorX: 0 });
    const half = doorW / 2 - 0.1;   // o gerador passa porta + 0,2
    for (const k of [-0.95, -0.5, 0, 0.5, 0.95]) {
      shots++;
      ray.set(new THREE.Vector3(k * half, 1.2, 4), new THREE.Vector3(0, 0, -1));
      const h = ray.intersectObject(o, true);
      if (h.length) blocked.push(`w=${w} porta=${doorW} x=${(k * half).toFixed(2)}`);
    }
    // verga e laterais continuam lá
    ray.set(new THREE.Vector3(doorW / 2 + 0.25, 1.2, 4), new THREE.Vector3(0, 0, -1)); if (ray.intersectObject(o, true).length) hits.push('lateral');
    ray.set(new THREE.Vector3(0, 2.75, 4), new THREE.Vector3(0, 0, -1)); if (ray.intersectObject(o, true).length) hits.push('verga');
    const planes = meshesOf(o).filter(m => m.material.blending === THREE.AdditiveBlending);
    for (let t = 0; t <= 4; t += 0.05) { tick(0.05, t); for (const p of planes) maxOp = Math.max(maxOp, p.material.opacity); }
    for (const p of planes) maxOp = Math.max(maxOp, p.material.opacity);
  }
  ok('vão da boate livre na malha', !blocked.length, `${shots - blocked.length}/${shots} raios livres${blocked.length ? '; 1º bloqueio: ' + blocked[0] : ''}`);
  ok('verga e laterais presentes', hits.length === 12, `${hits.length}/12`);
  ok('brilho pulsante sobre o vão com opacidade ≤ 0,25', maxOp > 0 && maxOp <= 0.2501, `máximo ${maxOp.toFixed(3)}`);
}

// 3) fachada cyberpunk de mapa salvo com collider 'box' não bloqueia
for (const id of ['cyber-facade', 'pack:cyber-facade']) {
  const { o } = make(id, { w: 10, h: 9, neon: '#ff2fb0' });
  const root = new THREE.Group(); root.add(o); root.updateMatrixWorld(true);
  const e = { id: 'f1', primitive: id, collider: 'box', params: {}, position: [0, 0, 0] };
  const segs = PropView.prototype.segments.call({ e, content: o, root, mixer: null, anim: 0, _segments: PropView.prototype._segments }, e);
  ok(`${id} com collider 'box': 0 segmentos`, segs.length === 0, `${segs.length} segmentos`);
}

// 4) peças refeitas: mesma caixa do HEAD (±2 cm, medida antes da reforma), poucos desenhos, params preservados
const HEAD_BOX = {
  'pack:street-stall': { min: [-1.2, 0, -0.75], max: [1.2, 2.4, 0.575], meshes: 3, tris: 5000 },
  'pack:cy-lona': { min: [-1.5, 0, -0.989], max: [1.5, 2.839, 0.989], meshes: 3, tris: 5000 },
};
for (const [id, h] of Object.entries(HEAD_BOX)) {
  const { o } = make(id);
  const b = new THREE.Box3().setFromObject(o), got = [...b.min.toArray(), ...b.max.toArray()], want = [...h.min, ...h.max];
  const dev = Math.max(...got.map((v, i) => Math.abs(v - want[i])));
  ok(`${id}: caixa igual à do HEAD (±2 cm)`, dev <= 0.02, `desvio máximo ${(dev * 100).toFixed(2)} cm`);
  let tris = 0; const ms = meshesOf(o); for (const m of ms) { const g = m.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3; }
  ok(`${id}: ≤ ${h.meshes} malhas e ≤ ${h.tris} triângulos`, ms.length <= h.meshes && tris <= h.tris, `${ms.length} malhas, ${tris} triângulos`);
  ok(`${id}: colisor continua 'box'/'none' como antes`, PR.getPrimitive(id).collider === (id.endsWith('lona') ? 'none' : 'box'), PR.getPrimitive(id).collider);
}
{ // a cor do parâmetro continua valendo
  const colors = (id, p) => { const s = new Set(); for (const m of meshesOf(make(id, p).o)) { const c = m.geometry.attributes.color, mc = m.material.color; if (m.material.emissive?.getHex?.()) s.add('e' + m.material.emissive.getHexString()); if (c) for (let i = 0; i < c.count; i += 3) s.add(new THREE.Color(c.getX(i), c.getY(i), c.getZ(i)).getHexString()); else if (mc) s.add(mc.getHexString()); } return s; };
  const a = colors('pack:street-stall', { color: '#ff2fb0' }), b = colors('pack:street-stall', { color: '#b6ff00' });
  ok('street-stall: params.color tinge o LED', a.has(new THREE.Color('#ff2fb0').getHexString()) || a.has('eff2fb0'), `rosa presente: ${a.has('ff2fb0') || a.has('eff2fb0')}`);
  ok('street-stall: trocar params.color muda a peça', [...a].sort().join() !== [...b].sort().join());
  ok('cy-lona: params.c tinge a lona', colors('pack:cy-lona', { c: '#2a7ad2' }).has('2a7ad2'));
}

// 5) pedestres planos e moradores de janela não desenham mais nada; ajuste salvo 'walk' é ignorado sem erro
{
  const hooks = [], added = [];
  const app = {
    frameHooks: hooks, scenes: { on() { }, warmObject(o) { added.push(o); } }, engine: { scene: { add: o => added.push(o) }, camera: { position: new THREE.Vector3() } },
    store: { viewSceneId: 's1', state: { settings: { cyberAtmos: { walk: true, walk_int: 1 } } }, scene: { environment: { cyberAtmos: {} }, traffic: { walks: [[0, 0, 40, 40]] }, entities: { w1: { id: 'w1', kind: 'window', lit: true, level: 1, a: [0, 0], b: [2, 0], groupId: 'g' }, p1: { id: 'p1', kind: 'wall', groupId: 'g', a: [0, 0], b: [8, 0] } } } },
    physics: {},
  };
  let err = null;
  try {
    (await imp('mods/cyberPedestrians.js')).install(app); (await imp('mods/cyberResidents.js')).install(app);
    for (let i = 0; i < 40; i++) for (const f of hooks) f(0.1);
  } catch (e) { err = e; }
  ok('pedestres e moradores: instalam sem erro, sem laço e sem objeto na cena', !err && !hooks.length && !added.length, err ? String(err.message).slice(0, 80) : `${hooks.length} laços, ${added.length} objetos`);
  ok('estatísticas zeradas (testes e medições antigos não quebram)', app.cyberPedestrians?.stats.count === 0 && app.moradoresCyber?.stats.active === 0);
}

// 6) categoria "air" cuida só do dirigível
{
  const mk = (id, prim) => ({ e: { id, kind: 'prop', primitive: prim }, content: new THREE.Group(), root: new THREE.Group() });
  const views = new Map([['a', mk('a', 'pack:air-blimp')], ['b', mk('b', 'pack:air-flyers')], ['c', mk('c', 'pack:air-swarm')]]);
  const app = { scenes: { views }, store: { state: { settings: { cyberAtmos: { air: false, sound: false } } }, scene: { environment: {} } }, engine: { preRender: [] }, settingsSections: [] };
  (await imp('mods/cyberAtmos.js')).install(app);
  app.cyberAtmos.refresh();
  const v = [...views.values()].map(x => x.content.visible);
  ok('ajuste "air" desligado esconde só o dirigível', v[0] === false && v[1] === true && v[2] === true, v.join(' '));
}

const pass = checks.every(c => c.pass);
console.log(JSON.stringify({ pass, total: checks.length, falhas: checks.filter(c => !c.pass).map(c => c.name) }));
process.exit(pass ? 0 : 1);
