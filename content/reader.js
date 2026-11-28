/*
 * Chess Coach content script for chess.com.
 *  - Reads the move list and board, records your games into the library.
 *  - Draws engine arrows on supported boards according to the extension's settings.
 */
(() => {
  'use strict';
  if (window.__chessCoachLoaded) return;
  window.__chessCoachLoaded = true;
  // Firefox exposes the promise-based API as `browser`; Chrome as `chrome`.
  const chrome = globalThis.browser || globalThis.chrome;

  const POLL_MS = 300;
  const SVG_NS = 'http://www.w3.org/2000/svg';
  let lastSig = '';
  let lastState = null;
  let overlay = { arrows: [], show: false };
  let currentGame = loadSession();
  let saveTimer = null;

  // ---------- page classification ----------
  function pageKind(path) {
    if (/^\/analysis/.test(path)) return 'analysis';
    if (/^\/(play\/computer|game\/computer)/.test(path)) return 'bot';
    if (/^\/(puzzles?|lessons?|practice|drills|tactics|courses?)\b/.test(path)) return 'training';
    if (/^\/(game\/(live|daily)|play\/online|live|daily|game\/\d|play\/?$|play\/(arena|tournament))/.test(path)) return 'human';
    return 'other';
  }

  // ---------- DOM reading ----------
  function findBoard() {
    return document.querySelector('wc-chess-board') || document.querySelector('chess-board') ||
      document.querySelector('#board-single, #board-play-computer, #board-analysis-board, .board');
  }

  function readMoves() {
    let nodes = [...document.querySelectorAll('wc-move-list .node.main-line-ply, wc-simple-move-list .node.main-line-ply')];
    if (!nodes.length) nodes = [...document.querySelectorAll('wc-simple-move-list .node, wc-move-list .node, .move-list .node')]
      .filter((n) => !n.closest('.subline, .variation, [class*="subline"]'));
    if (!nodes.length) return [];
    const ply = (n) => {
      const d = n.getAttribute('data-node');
      const m = d && /^0-(\d+)$/.exec(d);
      return m ? +m[1] : null;
    };
    if (nodes.every((n) => ply(n) !== null)) nodes.sort((a, b) => ply(a) - ply(b));
    return nodes.map((n) => {
      const content = n.querySelector('.node-highlight-content') || n;
      const fig = content.querySelector('[data-figurine]');
      const text = (content.textContent || '').replace(/\s+/g, '').replace(/[!?]+$/, '');
      return (fig ? fig.getAttribute('data-figurine') : '') + text;
    }).filter(Boolean);
  }

  function readPieces(board) {
    const pieces = {};
    if (!board) return pieces;
    for (const el of board.querySelectorAll('.piece')) {
      const cls = el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className;
      const pm = /\b([wb])([pnbrqk])\b/.exec(cls);
      const sm = /\bsquare-(\d)(\d)\b/.exec(cls);
      if (!pm || !sm) continue;
      if (el.classList.contains('dragging')) continue;
      const sq = (+sm[2] - 1) * 8 + (+sm[1] - 1);
      pieces[sq] = pm[1] === 'w' ? pm[2].toUpperCase() : pm[2];
    }
    return pieces;
  }

  function readHighlights(board) {
    if (!board) return [];
    return [...board.querySelectorAll('.highlight')].map((el) => {
      const sm = /\bsquare-(\d)(\d)\b/.exec(el.className);
      return sm ? (+sm[2] - 1) * 8 + (+sm[1] - 1) : null;
    }).filter((x) => x !== null);
  }

  function readPlayers(board) {
    const names = [...document.querySelectorAll('[data-test-element="user-tagline-username"], .user-tagline-username, .cc-user-username-component, .user-username-component')];
    if (!board || !names.length) return { top: null, bottom: null };
    const mid = board.getBoundingClientRect().top + board.getBoundingClientRect().height / 2;
    let top = null, bottom = null;
    for (const el of names) {
      const r = el.getBoundingClientRect();
      if (!r.width) continue;
      const name = el.textContent.trim();
      if (!name) continue;
      if (r.top < mid && !top) top = name;
      if (r.top > mid && !bottom) bottom = name;
    }
    return { top, bottom };
  }

  function readResult(flipped, sans) {
    const userColor = flipped ? 'b' : 'w';
    const resEl = document.querySelector('.game-result, .move-list .result, wc-simple-move-list .game-result');
    const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const modal = [...document.querySelectorAll('.game-over-modal-content, .game-over-modal-container, [class*="game-over-modal"], .game-over-header-component')].find(visible) || null;
    const txt = ((resEl && resEl.textContent) || '').trim();
    const mtxt = ((modal && modal.textContent) || '').replace(/\s+/g, ' ').trim();
    let result = null;
    if (/1-0/.test(txt)) result = '1-0';
    else if (/0-1/.test(txt)) result = '0-1';
    else if (/½|1\/2/.test(txt)) result = '1/2-1/2';
    else if (mtxt) {
      if (/white won/i.test(mtxt)) result = '1-0';
      else if (/black won/i.test(mtxt)) result = '0-1';
      else if (/you won/i.test(mtxt)) result = userColor === 'w' ? '1-0' : '0-1';
      else if (/you lost|lost on time|resigned|abandoned/i.test(mtxt)) result = userColor === 'w' ? '0-1' : '1-0';
      else if (/draw|stalemate|repetition|insufficient|agreed|50-move/i.test(mtxt)) result = '1/2-1/2';
      else if (/won/i.test(mtxt)) result = '*';
    }
    const last = sans[sans.length - 1] || '';
    if (!result && last.endsWith('#')) result = sans.length % 2 === 1 ? '1-0' : '0-1';
    const over = !!(result || modal);
    return { over, result: result || (over ? '*' : null) };
  }

  // ---------- game library ----------
  function loadSession() {
    try { return JSON.parse(sessionStorage.getItem('chessCoachGame') || 'null'); } catch (e) { return null; }
  }
  function saveSession() {
    try { sessionStorage.setItem('chessCoachGame', JSON.stringify(currentGame)); } catch (e) { /* ignore */ }
  }

  function urlGameId(path) {
    const m = /\/game\/(live|daily|computer)\/(\d+)/.exec(path);
    return m ? m[1] + '-' + m[2] : null;
  }

  function isPrefix(a, b) { return a.length <= b.length && a.every((x, i) => x === b[i]); }

  function trackGame(state) {
    if (state.kind !== 'bot' && state.kind !== 'human') return;
    const sans = state.sans;
    if (sans.length < 1) return;
    const fixedId = urlGameId(location.pathname);
    let g = currentGame;
    const sameUrlGame = fixedId && g && g.id === 'cc-' + fixedId;
    const continues = g && !g.over && (isPrefix(g.sans, sans) || (isPrefix(sans, g.sans) && g.sans.length - sans.length <= 2));
    if (!(sameUrlGame || (!fixedId && continues))) {
      if (fixedId) g = { id: 'cc-' + fixedId };
      else if (g && g.over && isPrefix(g.sans, sans) && g.sans.length === sans.length) return; // finished game still on screen
      else g = { id: 'cc-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) };
      g.startedAt = Date.now();
      g.url = location.href;
      g.kind = state.kind;
      g.sans = [];
    }
    const changed = g.sans.join(' ') !== sans.join(' ') || (state.over && !g.over);
    g.sans = sans.slice();
    g.userColor = state.flipped ? 'b' : 'w';
    const opp = state.players.top, me = state.players.bottom;
    g.white = g.userColor === 'w' ? me : opp;
    g.black = g.userColor === 'w' ? opp : me;
    g.opponent = opp || g.opponent || null;
    if (state.over) { g.over = true; g.result = state.result || g.result || '*'; }
    g.updatedAt = Date.now();
    currentGame = g;
    saveSession();
    if (changed) scheduleSave(g);
  }

  function scheduleSave(g) {
    clearTimeout(saveTimer);
    const snapshot = JSON.parse(JSON.stringify(g));
    saveTimer = setTimeout(async () => {
      if (snapshot.sans.length < 2) return;
      try {
        const key = 'g:' + snapshot.id;
        const prev = (await chrome.storage.local.get(key))[key];
        // Keep any analysis already done; it is re-run if the moves changed.
        const rec = Object.assign({}, prev || {}, snapshot, { site: 'chess.com' });
        if (prev && prev.analysis && prev.sans.join(' ') !== snapshot.sans.join(' ')) rec.analysis = null;
        await chrome.storage.local.set({ [key]: rec });
      } catch (e) { /* extension reloaded; ignore */ }
    }, snapshot.over ? 50 : 800);
  }

  // ---------- state ----------
  function collect() {
    const board = findBoard();
    const kind = pageKind(location.pathname);
    const flipped = !!(board && board.classList.contains('flipped'));
    const sans = readMoves();
    const { over, result } = readResult(flipped, sans);
    const decided = ['1-0', '0-1', '1/2-1/2'].includes(result);
    const allowed = kind === 'analysis' || kind === 'bot' || (kind === 'human' && over && decided);
    let lockReason = null;
    if (!board) lockReason = 'No board on this page.';
    else if (kind === 'human') lockReason = 'Live game against a person. The engine stays off until the game ends; your moves are still being recorded.';
    else if (kind === 'training') lockReason = 'Puzzles and lessons: the engine stays off so it does not solve them for you.';
    else if (kind === 'other') lockReason = 'Open the analysis board, a bot game, or a finished game to use the engine.';
    return {
      url: location.href, kind, hasBoard: !!board, flipped, sans, over, result,
      pieces: readPieces(board), highlights: readHighlights(board), players: readPlayers(board),
      engineAllowed: !!board && allowed, lockReason: board && allowed ? null : lockReason,
    };
  }

  function send(state) {
    try {
      chrome.runtime.sendMessage({ type: 'cc:state', state }).catch(() => {});
    } catch (e) { /* extension context invalidated */ }
  }

  function tick() {
    let state;
    try { state = collect(); } catch (e) { return; }
    const sig = JSON.stringify([state.url, state.kind, state.hasBoard, state.flipped, state.sans, state.over, state.result, state.pieces, state.players]);
    if (sig === lastSig) { ensureOverlay(); return; }
    lastSig = sig;
    lastState = state;
    trackGame(state);
    if (!state.engineAllowed) overlay = { arrows: [], show: false };
    drawOverlay();
    send(state);
  }

  // ---------- arrows ----------
  function ensureOverlay() {
    const board = findBoard();
    if (!board) return;
    const svg = board.querySelector(':scope > svg.chess-coach-arrows');
    const want = overlay.show && overlay.arrows.length && lastState && lastState.engineAllowed;
    if (want && !svg) drawOverlay();
    if (!want && svg) svg.remove();
  }

  function center(sq, flipped) {
    let x = (sq & 7) * 12.5 + 6.25, y = (7 - (sq >> 3)) * 12.5 + 6.25;
    if (flipped) { x = 100 - x; y = 100 - y; }
    return [x, y];
  }

  function drawOverlay() {
    const board = findBoard();
    if (!board) return;
    let svg = board.querySelector(':scope > svg.chess-coach-arrows');
    const allowed = lastState && lastState.engineAllowed;
    if (!overlay.show || !allowed || !overlay.arrows.length) { if (svg) svg.remove(); return; }
    if (!svg) {
      svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('class', 'chess-coach-arrows');
      svg.setAttribute('viewBox', '0 0 100 100');
      board.appendChild(svg);
    }
    const flipped = board.classList.contains('flipped');
    let html = '<defs>';
    overlay.arrows.forEach((a, i) => {
      html += `<marker id="cc-head-${i}" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="2.6" markerHeight="2.6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${a.color}"/></marker>`;
    });
    html += '</defs>';
    overlay.arrows.forEach((a, i) => {
      const [x1, y1] = center(a.from, flipped);
      let [x2, y2] = center(a.to, flipped);
      const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
      x2 -= (dx / len) * 3.2; y2 -= (dy / len) * 3.2;
      const w = a.width || 2.2;
      html += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${a.color}" stroke-width="${w}" stroke-linecap="round" opacity="${a.opacity || 0.85}" marker-end="url(#cc-head-${i})"/>`;
      if (a.label) html += `<g opacity="0.95"><circle cx="${x1 + 4.2}" cy="${y1 - 4.2}" r="2.6" fill="${a.color}"/><text x="${x1 + 4.2}" y="${y1 - 3.3}" font-size="2.6" font-weight="700" text-anchor="middle" fill="#fff" font-family="system-ui,sans-serif">${a.label}</text></g>`;
    });
    svg.innerHTML = html;
  }

  // ---------- messaging ----------
  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'cc:getState') { lastSig = ''; tick(); reply(lastState); return; }
    if (msg.type === 'cc:overlay') {
      overlay = { arrows: Array.isArray(msg.arrows) ? msg.arrows : [], show: !!msg.show };
      drawOverlay();
      reply({ ok: true });
    }
  });

  // Alt+B switches the coach on or off from the page itself.
  window.addEventListener('keydown', async (e) => {
    if (!e.altKey || e.key.toLowerCase() !== 'b') return;
    try {
      const s = (await chrome.storage.local.get('settings')).settings || {};
      s.engineOn = !s.engineOn;
      await chrome.storage.local.set({ settings: s });
    } catch (err) { /* ignore */ }
  });

  setInterval(tick, POLL_MS);
  tick();
})();
