// Consultas de água para o jogo (nado, boias, umidade, passos): espelham o shader de engine/water.js.
// Tudo é calculado localmente a partir das entidades e do relógio do servidor (igual em todos os clientes).
import { waterInfo, waveAt, waterTime } from '../engine/water.js';
import { ICE_STATE } from './iceModel.js';

/** Altura do chão padrão da cena (plano em y ≈ 0): sob água com leito, ele é substituído pelo leito virtual. */
export const GROUND_Y = 0;
const GROUND_EPS = 0.05;
const _w = {};

export class WaterWorld {
  constructor(app) {
    this.app = app;
    this._list = null;
    const dirty = () => { this._list = null; };
    const sc = app.scenes;
    sc.on('entity.added', e => { if (e?.kind === 'water') dirty(); });
    sc.on('entity.removed', (id, kind) => { if (kind === 'water') dirty(); });
    sc.on('entity.changed', e => { if (e?.kind === 'water') dirty(); });
    sc.on('loaded', dirty);
  }

  /** Entidades de água que valem para o jogo (as ocultas pelo mestre não contam). */
  get waters() {
    if (!this._list) this._list = this.app.scenes.viewsOf('water').map(v => v.e).filter(e => e && !e.hidden);
    return this._list;
  }

  /**
   * Água em (x, z): a de nível mais alto (ou a mais adequada à altura y, se dada).
   * @returns {null | { e, info: { level, bed, edge, flow, shape } }}
   */
  query(x, z, y = null) {
    let best = null;
    for (const e of this.waters) {
      const info = waterInfo(e, x, z);
      if (!info) continue;
      if (y !== null && (y > info.level + 1.0 || y < info.level - Math.max(info.bed, 1) - 3)) continue;
      if (!best || info.level > best.info.level) best = { e, info };
    }
    return best;
  }

  /** Onda (deslocamento vertical + normal) da água `e` em (x, z) agora. */
  // V6 (item 6): o gelo apaga as ondas (igual ao shader: uWaveHeight × (1 − gelo))
  wave(e, x, z, t = waterTime()) { return waveAt(x, z, t, (e.waveHeight ?? 0.08) * (1 - ICE_STATE.amount), e.waveSpeed ?? 1, _w); }

  /**
   * Superfície da água em (x, z) — para boias, navios, nado.
   * @param {{ y?:number, floorY?:number, t?:number }} [opts] y = altura de referência (águas empilhadas)
   * @returns {null | { y, level, depth, entityId, flow:[vx,vz], normal:[x,y,z], edge, shape }}
   */
  surfaceAt(x, z, opts = {}) {
    const q = this.query(x, z, opts.y ?? null);
    if (!q) return null;
    const { e, info } = q;
    const w = this.wave(e, x, z, opts.t ?? waterTime());
    const depth = info.bed > 0 ? info.bed : Math.max(0, info.level - (opts.floorY ?? GROUND_Y));
    return { y: info.level + w.y, level: info.level, depth, entityId: e.id, flow: info.flow, normal: [w.nx, w.ny, w.nz], edge: info.edge, shape: info.shape };
  }

  /** Chão efetivo sob a água: o leito virtual substitui o plano padrão da cena. */
  floorAt(rawY, info) {
    if (info.bed > 0 && Math.abs(rawY - GROUND_Y) < GROUND_EPS) return Math.min(info.level - info.bed, rawY);
    return rawY;
  }

  /** Chão real (raycast nas superfícies) sem contar a água; ref = altura do token. */
  rawFloor(x, z, level, refY, excludeId) {
    // V6 (item 7): o raio parte da altura do token (+0,9 m), não do chão padrão — nadando por baixo de uma ponte, o
    // tabuleiro acima da cabeça não é "chão" (antes o nadador "subia" na ponte e travava no corrimão)
    const from = Math.min(level + 1.5, refY + 0.9);
    const y = this.app.scenes.surfaceHeightAt(x, z, from, excludeId);
    // V7 (15): a superfície achada fica bem ACIMA dos pés (tabuleiro de uma ponte baixa sobre quem está dentro do rio):
    // é teto, não chão — procura de novo logo acima dos pés. Antes o token na água embaixo da ponte "estava em cima de
    // algo": não nadava, ficava de pé no fundo com o tronco submerso e alternava nada/não-nada andando.
    if (y > refY + 0.35) return this.app.scenes.surfaceHeightAt(x, z, refY + 0.3, excludeId);
    return y;
  }

  /** Altura visual do token (m). */
  static heightOf(e) { return Math.max(0.4, e?.size?.[1] ?? 1.6); }

  /**
   * Estado de água de um token num ponto: profundidade, se nada, altura de flutuação.
   * @returns {null | { e, info, level, floorY, depth, swim:boolean, floatY, wade:number, h }}
   */
  tokenWater(e, x, z, refY, rawY = null) {
    const q = this.query(x, z, refY);
    if (!q) return null;
    const { info } = q;
    const h = WaterWorld.heightOf(e);
    const raw = rawY ?? this.rawFloor(x, z, info.level, refY, e.id);
    if (raw > info.level - 0.02) return null; // em cima de algo (ponte, barco, margem alta)
    const floorY = this.floorAt(raw, info);
    const depth = info.level - floorY;
    const swim = depth >= h * 0.62;
    return { e: q.e, info, level: info.level, floorY, depth, swim, floatY: info.level - h * 0.74, wade: Math.min(1, depth / h), h };
  }
}
