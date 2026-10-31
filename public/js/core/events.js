// Emissor de eventos simples.
export class Emitter {
  constructor() { this._handlers = new Map(); }

  /** Registra um ouvinte; retorna função para cancelar. */
  on(evt, fn) {
    if (!this._handlers.has(evt)) this._handlers.set(evt, new Set());
    this._handlers.get(evt).add(fn);
    return () => this.off(evt, fn);
  }

  once(evt, fn) {
    const off = this.on(evt, (...a) => { off(); fn(...a); });
    return off;
  }

  off(evt, fn) {
    const set = this._handlers.get(evt);
    if (set) set.delete(fn);
  }

  emit(evt, ...args) {
    const set = this._handlers.get(evt);
    if (set) for (const fn of [...set]) {
      try { fn(...args); } catch (e) { console.error(`[evento ${evt}]`, e); }
    }
    const any = this._handlers.get('*');
    if (any) for (const fn of [...any]) {
      try { fn(evt, ...args); } catch (e) { console.error('[evento *]', e); }
    }
  }
}
