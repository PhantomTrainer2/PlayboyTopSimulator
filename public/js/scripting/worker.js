// Sandbox de scripts: roda em Web Worker isolado (sem DOM, sem rede). Toda ação passa pela
// ponte `vtt.*`, que o host valida e executa com as permissões do usuário.
'use strict';

// remove capacidades perigosas do escopo do worker
for (const k of ['fetch', 'XMLHttpRequest', 'WebSocket', 'importScripts', 'indexedDB', 'caches', 'EventSource', 'BroadcastChannel', 'Worker', 'SharedWorker']) {
  try { Object.defineProperty(self, k, { value: undefined, configurable: false, writable: false }); } catch { try { self[k] = undefined; } catch { } }
}

let callSeq = 0;
const pending = new Map();
const post = self.postMessage.bind(self);

function call(runId, method, args) {
  return new Promise((resolve, reject) => {
    const id = ++callSeq;
    pending.set(id, { resolve, reject });
    post({ type: 'call', runId, id, method, args: JSON.parse(JSON.stringify(args ?? [])) });
  });
}

const API_METHODS = [
  'roll', 'chat', 'notify', 'getActor', 'getToken', 'getTokens', 'targets', 'selected', 'speaker',
  'updateActor', 'updateToken', 'moveToken', 'damage', 'heal', 'spend', 'applyCondition', 'removeCondition',
  'playSound', 'vfx', 'setDoor', 'setLight', 'tokensInArea', 'tokensInTemplate', 'setTargets', 'getScene',
  'createEntity', 'deleteEntity', 'playAnimation', 'focusCamera', 'getEntity', 'interact', 'evaluate', 'distance',
  'find', 'findAll', 'setWeather', 'setSky', 'setTime', 'setFilter', 'impact', 'shake', 'floatText', 'lights',
  'wall', 'giveItem', 'spawnToken', 'cinematic', 'releaseCameras', 'damageFx', 'rollSave',
];

function makeApi(runId) {
  const api = {};
  for (const m of API_METHODS) api[m] = (...args) => call(runId, m, args);
  api.wait = ms => new Promise(r => setTimeout(r, Math.max(0, Math.min(60000, Number(ms) || 0))));
  api.log = (...a) => post({ type: 'log', runId, args: a.map(x => { try { return typeof x === 'string' ? x : JSON.stringify(x); } catch { return String(x); } }) });
  return Object.freeze(api);
}

self.onmessage = async ev => {
  const msg = ev.data;
  if (msg.type === 'result') {
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    msg.ok ? p.resolve(msg.value) : p.reject(new Error(msg.error));
    return;
  }
  if (msg.type === 'run') {
    const { runId, code, context } = msg;
    const vtt = makeApi(runId);
    try {
      // escopo restrito: apenas vtt, event, actor, token e utilitários matemáticos
      const fn = new Function('vtt', 'event', 'actor', 'token', 'args', 'Math', 'JSON', `"use strict"; return (async () => {\n${code}\n})();`);
      const value = await fn(vtt, Object.freeze(context.event || {}), context.actor || null, context.token || null, context.args || {}, Math, JSON);
      post({ type: 'done', runId, ok: true, value: value === undefined ? null : JSON.parse(JSON.stringify(value)) });
    } catch (e) {
      post({ type: 'done', runId, ok: false, error: e?.message || String(e), stack: String(e?.stack || '').split('\n').slice(0, 4).join('\n') });
    }
  }
};
