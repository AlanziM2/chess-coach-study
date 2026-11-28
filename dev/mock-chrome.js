/* Minimal chrome.* stand-in so the side panel can run as a normal web page for development. */
(function () {
  const KEY = 'cc-mock-store';
  let store = {};
  try { store = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { store = {}; }
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* ignore */ } };
  const changeListeners = [], msgListeners = [];
  const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));

  function fire(changes) { setTimeout(() => changeListeners.forEach((fn) => fn(changes, 'local')), 0); }

  window.__mockState = null;
  window.__overlay = null;

  window.chrome = {
    storage: {
      local: {
        async get(keys) {
          if (keys === null || keys === undefined) return clone(store);
          const list = typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
          const out = {};
          for (const k of list) if (k in store) out[k] = clone(store[k]);
          return out;
        },
        async set(obj) {
          const changes = {};
          for (const [k, v] of Object.entries(obj)) { changes[k] = { oldValue: clone(store[k]), newValue: clone(v) }; store[k] = clone(v); }
          persist(); fire(changes);
        },
        async remove(keys) {
          const changes = {};
          for (const k of [].concat(keys)) { changes[k] = { oldValue: clone(store[k]) }; delete store[k]; }
          persist(); fire(changes);
        },
        async clear() { store = {}; persist(); },
      },
      onChanged: { addListener: (fn) => changeListeners.push(fn) },
    },
    runtime: { onMessage: { addListener: (fn) => msgListeners.push(fn) }, sendMessage: async () => {} },
    tabs: {
      async query() { return [{ id: 1, url: 'https://www.chess.com/play/computer' }]; },
      async sendMessage(id, msg) {
        if (msg.type === 'cc:getState') return clone(window.__mockState);
        if (msg.type === 'cc:overlay') { window.__overlay = msg; return { ok: true }; }
        return null;
      },
      onActivated: { addListener() {} },
      onUpdated: { addListener() {} },
    },
  };

  /* Simulate the content script: build a state from a SAN list. */
  window.__emit = function (sans, opts) {
    opts = opts || {};
    const r = ChessCore.replay(sans);
    const view = opts.viewPly !== undefined ? opts.viewPly : r.positions.length - 1;
    const pos = r.positions[view];
    const pieces = {};
    pos.board.forEach((p, i) => { if (p) pieces[i] = p; });
    const last = view > 0 ? r.moves[view - 1].move : null;
    const kind = opts.kind || 'bot';
    const over = !!opts.over;
    const state = {
      url: 'https://www.chess.com/' + (kind === 'human' ? 'game/live/1' : 'play/computer'), kind, hasBoard: true,
      flipped: !!opts.flipped, sans, over, result: opts.result || null, pieces, highlights: last ? [last.from, last.to] : [],
      players: { top: opts.opponent || 'Bot', bottom: 'me' },
      engineAllowed: kind === 'bot' || kind === 'analysis' || (over && !!opts.result),
      lockReason: kind === 'human' && !over ? 'Live game against a person. The engine stays off until the game ends; your moves are still being recorded.' : null,
    };
    window.__mockState = state;
    msgListeners.forEach((fn) => fn({ type: 'cc:state', state: clone(state) }, { tab: { id: 1 } }));
    return state;
  };

  window.__seed = async function () {
    const games = [
      { opp: 'Martin', color: 'b', res: '1-0', sans: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+ Ke6 Nc3 Nb4 O-O c6 d4 Kd7 Bf4 exf4 Qxf4 Bd6' },
      { opp: 'Elani', color: 'b', res: '1-0', sans: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+ Ke6 Nc3 Ncb4 a3 Nxc2+ Kd1 Nxa1 Nxd5 Kd6 d4 c6' },
      { opp: 'Nelson', color: 'w', res: '0-1', sans: 'e4 e5 Qh5 Nc6 Bc4 g6 Qf3 Nf6 Ne2 Nd4 Nxd4 exd4 d3 d5 exd5 Bg4 Qf4 Bd6 Qxd4 O-O O-O Re8' },
      { opp: 'Antonio', color: 'w', res: '1-0', sans: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4 Bb4+ Bd2 Bxd2+ Nbxd2 d5 exd5 Nxd5 Qb3 Nce7 O-O O-O Rfe1 c6' },
      { opp: 'Isabel', color: 'b', res: '1/2-1/2', sans: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3 Be7 Qd2 O-O O-O-O Nbd7 g4 b5 g5 b4 Ne2 Ne8' },
    ];
    const now = Date.now();
    const out = {};
    games.forEach((g, i) => {
      const sans = g.sans.split(' ');
      const r = ChessCore.replay(sans);
      if (r.error) console.warn('seed game', i, 'illegal at', r.error);
      const legal = r.moves.map((m) => m.san);
      const id = 'cc-seed' + i;
      out['g:' + id] = { id, kind: 'bot', site: 'chess.com', url: 'https://www.chess.com/play/computer', sans: legal, userColor: g.color, opponent: g.opp,
        white: g.color === 'w' ? 'me' : g.opp, black: g.color === 'b' ? 'me' : g.opp, over: true, result: g.res, startedAt: now - (i + 1) * 3600e3, updatedAt: now - (i + 1) * 3600e3 };
    });
    await window.chrome.storage.local.set(out);
    return Object.keys(out).length;
  };
})();
