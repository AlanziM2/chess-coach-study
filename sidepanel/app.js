/* Chess Coach side panel. */
(() => {
  'use strict';
  // Firefox exposes the promise-based API as `browser`; Chrome as `chrome`.
  const chrome = globalThis.browser || globalThis.chrome;
  const IS_FIREFOX = !!globalThis.browser && !!globalThis.browser.sidebarAction;
  const CHESS_ORIGIN = 'https://www.chess.com/*';
  const { Position, replay, pvToSan, sqIndex } = ChessCore;
  const A = Analysis;
  const ANALYSIS_VERSION = 5;
  const ENGINE_URL = '../engine/stockfish-18-lite-single.js';

  // ---------- helpers ----------
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = (s) => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const throttle = (fn, ms) => {
    let last = 0, timer = null, args = null;
    return (...a) => {
      args = a;
      const now = Date.now();
      if (now - last >= ms) { last = now; fn(...args); }
      else if (!timer) timer = setTimeout(() => { timer = null; last = Date.now(); fn(...args); }, ms - (now - last));
    };
  };
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

  const ICONS = {
    live: '<circle cx="12" cy="12" r="3"/><path d="M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7"/>',
    games: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 9h16M4 14h16M9 4v16M14 4v16"/>',
    mistakes: '<path d="M12 3 2.5 20h19z"/><path d="M12 10v4M12 17.5v.01"/>',
    openings: '<path d="M4 5.5C6.5 4 9.5 4 12 6c2.5-2 5.5-2 8-.5V19c-2.5-1.5-5.5-1.5-8 .5-2.5-2-5.5-2-8-.5z"/><path d="M12 6v13.5"/>',
    train: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r=".6"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    first: '<path d="M18 6l-6 6 6 6M7 6v12"/>', prev: '<path d="M15 6l-6 6 6 6"/>', next: '<path d="M9 6l6 6-6 6"/>', last: '<path d="M6 6l6 6-6 6M17 6v12"/>',
    play: '<path d="M8 5v14l11-7z"/>', pause: '<path d="M8 5v14M16 5v14"/>',
    back: '<path d="M15 6l-6 6 6 6"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>',
    target: '<circle cx="12" cy="12" r="8"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>', check: '<path d="M5 12.5 10 17 19 7"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>',
    bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
  };
  const icon = (n) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;

  // Grade badges: a coloured circle with a symbol (drawn, not emoji).
  const STAR = '<svg viewBox="0 0 24 24"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z" fill="#fff"/></svg>';
  const TICK = '<svg viewBox="0 0 24 24"><path d="M5 12.5 10 17 19 7" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const BOOKI = '<svg viewBox="0 0 24 24"><path d="M4 6c2.5-1.5 5.5-1.5 8 .5 2.5-2 5.5-2 8-.5v12c-2.5-1.5-5.5-1.5-8 .5-2.5-2-5.5-2-8-.5z" fill="#fff"/></svg>';
  const GRADE = {
    brilliant: { glyph: '!!', say: 'Brilliant!' }, great: { glyph: '!', say: 'Great move!' }, best: { svg: STAR, say: 'Best move' },
    good: { svg: TICK, say: 'Good move' }, okay: { glyph: '~', say: 'Okay' }, book: { svg: BOOKI, say: 'Book move' },
    inaccuracy: { glyph: '?!', say: 'Inaccuracy' }, mistake: { glyph: '?', say: 'Mistake' }, blunder: { glyph: '??', say: 'Blunder' },
  };
  const badge = (cls, size) => {
    const g = GRADE[cls];
    if (!g) return '';
    return `<span class="gb g-${cls}" style="--s:${size || 18}px" title="${A.LABELS[cls]}">${g.svg || g.glyph}</span>`;
  };

  const DEFAULTS = {
    engineOn: false,
    show: { best: true, eval: true, lines: false, grades: true, opening: true },
    arrowCount: 1, lines: 3, depth: 20, analysisMs: 600,
  };
  const SHOW_LABELS = [['best', 'Best move'], ['eval', 'Who\'s winning'], ['lines', 'Top lines'], ['grades', 'Move grades'], ['opening', 'Opening']];

  function fmtScore(s) {
    if (!s) return '…';
    if (s.mate !== undefined && s.mate !== null) {
      if (s.over) return s.mate > 0 ? '1-0' : '0-1';
      return (s.mate > 0 ? '+M' : '-M') + Math.abs(s.mate);
    }
    const v = s.cp / 100;
    return (v > 0 ? '+' : '') + v.toFixed(1);
  }
  const whitePct = (s) => 50 + 50 * A.winChance(s);
  const moveNo = (ply) => Math.floor(ply / 2) + 1;
  const fmtDate = (t) => (t ? new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '');
  const arrowFor = (uci, color, extra) => Object.assign({ from: sqIndex(uci.slice(0, 2)), to: sqIndex(uci.slice(2, 4)), color }, extra || {});

  /* Small static board picture (for cards and lists). */
  function thumb(fen, flipped, arrows, size) {
    const pos = typeof fen === 'string' ? Position.fromFEN(fen) : fen;
    let s = `<svg class="thumb" viewBox="0 0 80 80" style="width:${size || 76}px;height:${size || 76}px">`;
    for (let sq = 0; sq < 64; sq++) {
      let x = (sq & 7) * 10, y = (7 - (sq >> 3)) * 10;
      if (flipped) { x = 70 - x; y = 70 - y; }
      const dark = ((sq & 7) + (sq >> 3)) % 2 === 0;
      s += `<rect x="${x}" y="${y}" width="10" height="10" fill="var(${dark ? '--sq-dark' : '--sq-light'})"/>`;
      const p = pos.board[sq];
      if (p) {
        const w = p === p.toUpperCase();
        s += `<svg x="${x + 0.6}" y="${y + 0.6}" width="8.8" height="8.8" viewBox="0 0 100 100" class="pc ${w ? 'pc-w' : 'pc-b'}">${Pieces.SHAPES[p.toLowerCase()]}</svg>`;
      }
    }
    (arrows || []).forEach((a, i) => {
      const c = (sq) => { let x = (sq & 7) * 10 + 5, y = (7 - (sq >> 3)) * 10 + 5; if (flipped) { x = 80 - x; y = 80 - y; } return [x, y]; };
      const [x1, y1] = c(a.from); let [x2, y2] = c(a.to);
      const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
      x2 -= (dx / len) * 2.6; y2 -= (dy / len) * 2.6;
      s += `<defs><marker id="th${i}${a.color.slice(1)}" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="2.4" markerHeight="2.4" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="${a.color}"/></marker></defs>
        <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${a.color}" stroke-width="2" stroke-linecap="round" opacity="0.9" marker-end="url(#th${i}${a.color.slice(1)})"/>`;
    });
    return s + '</svg>';
  }

  // ---------- state ----------
  const S = {
    settings: JSON.parse(JSON.stringify(DEFAULTS)),
    games: new Map(),
    agg: null,
    tab: 'live',
    tabId: null,
    hostOk: undefined,
    live: { state: null, positions: [], moves: [], pos: null, ply: -1, result: null, fen: null, hint: null },
    review: null,
    queue: { running: false, gameId: null, progress: 0 },
    train: { mode: 'mistakes', idx: 0, item: null, feedback: null, drill: null, opening: null, color: 'w', drillMode: 'line', theme: null },
    op: { side: null, view: null, playing: false },
    trainStats: {},
    drills: {},
  };
  const liveCache = new Map();
  const engines = {};
  const eng = (name) => engines[name] || (engines[name] = new EngineLib.Engine(ENGINE_URL, { hash: name === 'batch' ? 32 : 16 }));
  const humanLock = () => { const st = S.live.state; return !!(st && st.hasBoard && st.kind === 'human' && !st.engineAllowed); };

  // ---------- storage ----------
  function applySettings(raw) {
    const s = Object.assign({}, DEFAULTS, raw || {});
    s.show = Object.assign({}, DEFAULTS.show, (raw && raw.show) || {});
    delete s.blur;
    S.settings = s;
  }
  async function loadAll() {
    const all = await chrome.storage.local.get(null);
    applySettings(all.settings);
    S.trainStats = all.trainStats || {};
    S.drills = all.drills || {};
    for (const [k, v] of Object.entries(all)) if (k.startsWith('g:') && v && v.id) S.games.set(v.id, v);
    recomputeAgg();
  }
  const saveSettings = () => chrome.storage.local.set({ settings: S.settings });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    let gamesChanged = false;
    for (const [k, ch] of Object.entries(changes)) {
      if (k === 'settings') {
        const wasOn = S.settings.engineOn;
        applySettings(ch.newValue);
        if (wasOn !== S.settings.engineOn) { S.live.fen = null; analyzeLive(); renderLive(); }
      } else if (k.startsWith('g:')) {
        gamesChanged = true;
        if (ch.newValue) S.games.set(ch.newValue.id, ch.newValue); else S.games.delete(k.slice(2));
      } else if (k === 'trainStats') S.trainStats = ch.newValue || {};
      else if (k === 'drills') S.drills = ch.newValue || {};
    }
    if (gamesChanged) onGamesChanged();
  });

  const onGamesChanged = debounce(() => {
    recomputeAgg();
    renderBadges();
    if (S.tab === 'games' && !S.review) renderGames();
    if (S.tab === 'mistakes') renderMistakes();
    if (S.tab === 'openings' && !S.op.view) renderOpenings();
    runQueue();
  }, 250);

  function recomputeAgg() {
    try { S.agg = A.aggregate([...S.games.values()]); } catch (e) { console.error(e); S.agg = null; }
  }

  // ---------- connection to the chess.com tab ----------
  async function bindActiveTab() {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      S.tabId = tab ? tab.id : null;
      if (!tab || !/^https:\/\/www\.chess\.com\//.test(tab.url || 'https://www.chess.com/')) { onState(null); return; }
      const state = await chrome.tabs.sendMessage(tab.id, { type: 'cc:getState' });
      onState(state || null);
    } catch (e) { onState(null); }
  }
  chrome.tabs.onActivated.addListener(() => bindActiveTab());
  chrome.tabs.onUpdated.addListener((id, info) => { if (id === S.tabId && info.status === 'complete') bindActiveTab(); });
  chrome.runtime.onMessage.addListener((msg, sender) => {
    if (msg && msg.type === 'cc:state' && sender.tab && sender.tab.id === S.tabId) onState(msg.state);
  });

  function guessTurn(state) {
    for (const sq of state.highlights || []) {
      const p = state.pieces[sq];
      if (p) return p === p.toUpperCase() ? 'b' : 'w';
    }
    return 'w';
  }

  function onState(state) {
    const wasLocked = humanLock();
    S.live.state = state;
    if (!state) { S.live.pos = null; analyzeLive(); renderLive(); return; }
    const r = replay(state.sans || []);
    S.live.positions = r.positions; S.live.moves = r.moves;
    let idx = -1, pos = null;
    if (Object.keys(state.pieces || {}).length) {
      const boardFen = Position.fromPieces(state.pieces, 'w').boardFEN();
      for (let i = r.positions.length - 1; i >= 0; i--) if (r.positions[i].boardFEN() === boardFen) { idx = i; break; }
      pos = idx >= 0 ? r.positions[idx] : Position.fromPieces(state.pieces, guessTurn(state));
    }
    S.live.ply = idx; S.live.pos = pos;
    S.live.userColor = state.flipped ? 'b' : 'w';
    if (S.live.hint && (!pos || S.live.hint.fen !== pos.toFEN())) S.live.hint = null;
    analyzeLive();
    renderLive();
    if (wasLocked && !humanLock()) runQueue();
    if (humanLock() && engines.train) engines.train.stop();
  }

  // ---------- live engine ----------
  const needsEngine = () => S.settings.engineOn && ['best', 'eval', 'lines', 'grades'].some((k) => S.settings.show[k]);
  let liveToken = 0;
  function analyzeLive() {
    const st = S.live.state, pos = S.live.pos;
    const token = ++liveToken;
    if (!st || !st.engineAllowed || !pos || !needsEngine()) {
      if (engines.live) engines.live.stop();
      S.live.result = null; S.live.fen = null;
      sendOverlay();
      return;
    }
    if (!pos.legalMoves().length) { S.live.result = { terminal: true, lines: [] }; S.live.fen = null; sendOverlay(); return; }
    const fen = pos.toFEN();
    if (S.live.fen === fen && S.live.result) { sendOverlay(); return; }
    S.live.fen = fen;
    const key = pos.key();
    const multipv = Math.max(2, S.settings.show.lines ? S.settings.lines : 1);
    const cached = liveCache.get(key);
    S.live.result = cached || null;
    sendOverlay();
    if (cached && !cached.partial && cached.depth >= S.settings.depth && cached.lines.length >= Math.min(multipv, pos.legalMoves().length)) return;
    const onInfo = throttle((res) => {
      if (token !== liveToken || res.depth < 6 || !res.lines.length) return;
      if (S.live.result && !S.live.result.partial && S.live.result.depth >= res.depth) return;
      S.live.result = Object.assign({}, res, { partial: true });
      if (res.depth >= 10) storeLive(key, S.live.result);
      renderLiveEngine(); sendOverlay();
    }, 250);
    eng('live').analyze(fen, { depth: S.settings.depth, multipv, preempt: true, onInfo }).then((res) => {
      if (res.cancelled || !res.lines.length) return;
      const final = Object.assign({}, res, { partial: !!res.stopped });
      storeLive(key, final);
      if (token !== liveToken) return;
      S.live.result = final;
      renderLive(); sendOverlay();
    });
  }
  function storeLive(key, res) {
    const prev = liveCache.get(key);
    if (!prev || res.depth >= prev.depth) liveCache.set(key, res);
    if (liveCache.size > 400) liveCache.delete(liveCache.keys().next().value);
  }

  function askHint() {
    const st = S.live.state, pos = S.live.pos;
    if (!st || !st.engineAllowed || !pos || !pos.legalMoves().length) return;
    const fen = pos.toFEN();
    S.live.hint = { fen, result: null };
    renderLive();
    eng('live').analyze(fen, { depth: 16, multipv: 1, preempt: true }).then((res) => {
      if (!S.live.hint || S.live.hint.fen !== fen || !res.lines.length) return;
      S.live.hint.result = res;
      renderLive(); sendOverlay();
    });
  }

  function sendOverlay() {
    if (S.tabId === null || !chrome.tabs || !chrome.tabs.sendMessage) return;
    const st = S.live.state, sh = S.settings.show;
    const arrows = [];
    const allowed = st && st.engineAllowed;
    const res = S.live.result;
    if (allowed && S.settings.engineOn && sh.best && res && res.lines) {
      res.lines.slice(0, S.settings.arrowCount).forEach((l, i) => {
        if (l.pv[0]) arrows.push(arrowFor(l.pv[0], i === 0 ? '#2f8f5f' : '#3b78b8', { opacity: i === 0 ? 0.9 : 0.6, width: i === 0 ? 2.4 : 1.8, label: S.settings.arrowCount > 1 ? String(i + 1) : '' }));
      });
    }
    const hint = S.live.hint;
    if (allowed && hint && hint.result && hint.result.lines[0] && S.live.pos && hint.fen === S.live.pos.toFEN()) {
      arrows.push(arrowFor(hint.result.lines[0].pv[0], '#2f8f5f', { opacity: 0.9, width: 2.4 }));
    }
    if (allowed && S.settings.engineOn && sh.opening && S.live.pos) {
      for (const b of Openings.bookMoves(S.live.pos.key()).slice(0, 4)) {
        const a = arrowFor(b.uci, '#9a7b52', { opacity: 0.55, width: 1.5 });
        if (!arrows.some((x) => x.from === a.from && x.to === a.to)) arrows.push(a);
      }
    }
    try { chrome.tabs.sendMessage(S.tabId, { type: 'cc:overlay', arrows, show: arrows.length > 0 }).catch(() => {}); } catch (e) { /* no tab */ }
  }

  // ---------- shell ----------
  const TABS = [['live', 'Live'], ['games', 'Games'], ['mistakes', 'Mistakes'], ['openings', 'Openings'], ['train', 'Train']];
  function renderShell() {
    $('#tabs').innerHTML = TABS.map(([id, label]) =>
      `<button role="tab" data-act="tab" data-tab="${id}" aria-selected="${S.tab === id}">${icon(id)}<span>${label}</span><span class="badge" id="badge-${id}" hidden></span></button>`).join('');
    for (const [id] of TABS) $('#view-' + id).hidden = S.tab !== id;
    renderBadges();
  }
  function renderBadges() {
    const pending = [...S.games.values()].filter(needsAnalysis).length;
    const b = $('#badge-games');
    if (b) { b.hidden = !pending && !S.queue.running; b.textContent = S.queue.running ? Math.round(S.queue.progress * 100) + '%' : pending; }
    $('#engine-name').textContent = 'Stockfish 18';
  }
  function setTab(t) {
    stopAutoplay();
    S.tab = t;
    renderShell();
    ({ live: renderLive, games: renderGames, mistakes: renderMistakes, openings: renderOpenings, train: renderTrain })[t]();
  }

  // ---------- LIVE ----------
  function renderLive() {
    if (S.tab !== 'live') return;
    const el = $('#view-live');
    const st = S.live.state, s = S.settings;
    let html = '';
    if (S.hostOk === false) {
      html += `<div class="notice lock">${icon('lock')}<div><b>Chess Coach can't see chess.com yet</b>
        <div class="small">Allow it, then reload the chess.com tab.</div>
        <button class="btn primary" style="margin-top:6px" data-act="grant">Allow on chess.com</button></div></div>`;
    }
    if (st && !st.engineAllowed && st.lockReason) {
      html += `<div class="notice lock">${icon('lock')}<div class="small">${esc(st.lockReason)}</div></div>`;
    } else if (!st) {
      html += `<div class="notice small">${icon('live')}<div>Open chess.com: a bot game, the analysis board, or a finished game.</div></div>`;
    }
    html += `<div class="card">
      <div class="row"><b class="big">Coach</b><span class="sp"></span>
        <button class="switch" role="switch" aria-checked="${s.engineOn}" data-act="engine-toggle" title="Alt+B on chess.com"><span></span></button></div>`;
    if (!s.engineOn) {
      html += `<div class="small muted" style="margin-top:4px">Off. Your games are still saved.</div>`;
      if (st && st.engineAllowed) html += `<button class="btn" style="margin-top:8px" data-act="hint">${icon('bulb')}Show me the best move</button>`;
    } else {
      html += `<div class="tchips">${SHOW_LABELS.map(([k, l]) => `<button class="tchip" aria-pressed="${!!s.show[k]}" data-act="show" data-k="${k}">${l}</button>`).join('')}</div>`;
    }
    html += '</div><div id="live-engine"></div><div id="live-verdict"></div><div id="live-opening"></div>';
    html += settingsHTML();
    el.innerHTML = html;
    renderLiveEngine();
    renderLiveExtras();
  }

  function theirLastMove() {
    const { ply, positions, moves, pos, userColor } = S.live;
    if (ply < 1 || !pos || pos.turn !== userColor || !moves[ply - 1]) return null;
    return { pos: positions[ply - 1], move: moves[ply - 1].move };
  }

  function renderLiveEngine() {
    const box = $('#live-engine');
    if (!box) return;
    const st = S.live.state, pos = S.live.pos, s = S.settings, sh = s.show;
    if (!st || !st.engineAllowed || !pos) { box.innerHTML = ''; return; }
    const hint = S.live.hint && S.live.hint.fen === pos.toFEN() ? S.live.hint : null;
    if (!s.engineOn && !hint) { box.innerHTML = ''; return; }
    const res = s.engineOn ? S.live.result : hint.result;
    let h = '<div class="card">';
    if (res && res.terminal) { box.innerHTML = `<div class="card"><b class="big">${pos.isCheckmate() ? 'Checkmate' : 'Stalemate'}</b></div>`; return; }
    const their = theirLastMove();
    if (their) h += `<div class="small muted">They played <b>${esc(Words.short(their.pos, their.move))}</b></div>`;
    if (!res || !res.lines.length) { box.innerHTML = h + '<div class="muted">Thinking…</div></div>'; return; }
    const top = res.lines[0];
    if (s.engineOn && sh.eval) {
      // Shown from your side: the bar fills with your share and the number is + when you are better.
      const pct = whitePct(top.score);
      const white = S.live.userColor === 'w';
      const mine = white ? pct : 100 - pct;
      const sc = top.score;
      const myScore = white ? sc : (sc.mate !== undefined && sc.mate !== null ? Object.assign({}, sc, { mate: -sc.mate }) : { cp: -sc.cp });
      const verdict = mine > 75 ? 'You are winning' : mine > 58 ? 'You are better' : mine < 25 ? 'They are winning' : mine < 42 ? 'They are better' : 'About equal';
      h += `<div class="row small" style="margin-top:6px"><b>${verdict}</b><span class="sp"></span><span class="muted">${fmtScore(myScore)}</span></div>
        <div class="hbar"><div class="hw" style="width:${mine}%"></div></div>`;
    }
    if (hint || sh.best) {
      const m = pos.parseUCI(top.pv[0]);
      const yours = pos.turn === S.live.userColor;
      h += `<div class="bestmove ${yours ? '' : 'theirs'}"><span class="gb g-best" style="--s:22px">${STAR}</span><div><div class="small muted">${yours ? 'Your best move' : 'Their best move'}</div>
        <div class="big">${esc(cap(Words.short(pos, m)))}</div><div class="small muted">${esc(pos.san(m))}</div></div></div>`;
    }
    if (s.engineOn && sh.lines) {
      h += `<div class="lines">${res.lines.slice(0, s.lines).map((l) => {
        const sans = pvToSan(pos, l.pv, 6);
        return `<div class="pvline"><span class="sc">${fmtScore(l.score)}</span><span class="mv"><b>${esc(sans[0] || '')}</b> ${esc(sans.slice(1).join(' '))}</span></div>`;
      }).join('')}</div>`;
    }
    box.innerHTML = h + '</div>';
  }

  function lastMoveVerdict() {
    const { ply, positions, moves } = S.live;
    if (ply < 1 || !moves[ply - 1]) return null;
    const pos = positions[ply - 1], next = positions[ply];
    const before = liveCache.get(pos.key()), after = liveCache.get(next.key());
    let afterScore = after && after.lines[0] && after.lines[0].score;
    if (!afterScore && next.isCheckmate()) afterScore = { mate: next.turn === 'w' ? -1 : 1, over: true };
    if (!before || !before.lines[0] || !afterScore || before.depth < 10 || (after && after.depth < 10)) return null;
    const id = Openings.identify(positions.slice(0, ply + 1), moves.slice(0, ply));
    const bestUci = before.bestmove || before.lines[0].pv[0];
    const g = A.gradeMove({
      pos, next, move: moves[ply - 1].move, prevMove: ply > 1 ? moves[ply - 2].move : null,
      before: before.lines[0].score, after: afterScore, bestUci, second: before.lines[1] ? before.lines[1].score : null,
      replyPv: after && after.lines[0] ? after.lines[0].pv : [], inBook: ply - 1 < id.bookPly,
    });
    return { cls: g.cls, pos, move: moves[ply - 1].move, mover: pos.turn, bestUci };
  }

  function renderLiveExtras() {
    const vBox = $('#live-verdict'), oBox = $('#live-opening');
    if (!vBox) return;
    vBox.innerHTML = oBox.innerHTML = '';
    const st = S.live.state, pos = S.live.pos, s = S.settings;
    if (!st || !pos || !st.engineAllowed || !s.engineOn) return;
    const uc = S.live.userColor;

    if (s.show.grades) {
      const v = lastMoveVerdict();
      if (v) {
        const mine = v.mover === uc;
        const better = A.BAD.includes(v.cls) && v.bestUci ? `<div class="small">Better: <b>${esc(Words.short(v.pos, v.bestUci))}</b></div>` : '';
        vBox.innerHTML = `<div class="card verdict">${badge(v.cls, 28)}<div><div><b>${GRADE[v.cls].say}</b></div>
          <div class="small muted">${mine ? 'You' : 'They'}: ${esc(Words.short(v.pos, v.move))}</div>${better}</div></div>`;
      }
    }
    if (s.show.opening) {
      const positions = S.live.ply >= 0 ? S.live.positions.slice(0, S.live.ply + 1) : [];
      const id = positions.length > 1 ? Openings.identify(positions, S.live.moves) : null;
      const book = Openings.bookMoves(pos.key());
      if (!id || !id.name) return;
      let h = `<div class="card"><div class="row">${icon('openings')}<b>${esc(id.name)}</b></div>`;
      if (id.idea) h += `<div class="small muted" style="margin-top:3px">${esc(id.idea)}</div>`;
      if (book.length) h += `<div class="movechips" style="margin-top:6px">${book.slice(0, 4).map((b) => `<span class="chip" title="${esc(b.label || '')}">${esc(Words.short(pos, b.uci))}</span>`).join('')}</div>`;
      oBox.innerHTML = h + '</div>';
    }
  }

  function settingsHTML() {
    const s = S.settings;
    const opt = (vals, cur) => vals.map((v) => `<option value="${v}" ${+cur === v ? 'selected' : ''}>${v}</option>`).join('');
    return `<details class="card"><summary class="row" style="cursor:pointer">${icon('gear')}<span>More settings</span></summary>
      <div style="margin-top:8px;display:grid;gap:6px">
        <label class="row">Arrows on the board <span class="sp"></span><select data-set="arrowCount">${opt([0, 1, 2, 3], s.arrowCount)}</select></label>
        <label class="row">Top lines <span class="sp"></span><select data-set="lines">${opt([2, 3, 4, 5], s.lines)}</select></label>
        <label class="row">Engine strength (depth) <span class="sp"></span><select data-set="depth">${opt([14, 16, 18, 20, 22], s.depth)}</select></label>
        <label class="row">Game review speed (ms per move) <span class="sp"></span><select data-set="analysisMs">${opt([300, 600, 1000, 2000], s.analysisMs)}</select></label>
      </div></details>`;
  }

  // ---------- analysis queue ----------
  function needsAnalysis(g) {
    if (!g || !g.sans || g.sans.length < 6) return false;
    if (g.analysis && (g.analysis.v === ANALYSIS_VERSION || g.analysis.error)) return false;
    if (g.kind === 'human') return !!g.over && ['1-0', '0-1', '1/2-1/2'].includes(g.result);
    return !!g.over || Date.now() - (g.updatedAt || 0) > 10 * 60 * 1000;
  }

  async function runQueue() {
    if (S.queue.running || humanLock()) return;
    S.queue.running = true;
    const tried = new Set();
    try {
      for (;;) {
        if (humanLock()) break;
        const next = [...S.games.values()].filter((g) => needsAnalysis(g) && !tried.has(g.id))
          .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
        if (!next) break;
        tried.add(next.id);
        await analyzeGame(next);
        await new Promise((r) => setTimeout(r, 0));
      }
    } finally {
      S.queue.running = false; S.queue.gameId = null;
      renderBadges();
      if (S.tab === 'games' && !S.review) renderGames();
    }
  }

  const renderQueue = throttle(() => {
    renderBadges();
    const el = $('#queue-status');
    if (el) el.innerHTML = queueStatusHTML();
  }, 300);

  function queueStatusHTML() {
    if (!S.queue.running) return '';
    return `<div class="card small">Reviewing a game…<div class="prog" style="margin-top:4px"><span style="width:${Math.round(S.queue.progress * 100)}%"></span></div></div>`;
  }

  async function analyzeGame(g) {
    S.queue.gameId = g.id; S.queue.progress = 0; renderQueue();
    const key = 'g:' + g.id;
    const store = async (analysis) => {
      const cur = (await chrome.storage.local.get(key))[key];
      if (!cur || cur.sans.join(' ') !== g.sans.join(' ')) return;
      cur.analysis = analysis;
      S.games.set(cur.id, cur);
      await chrome.storage.local.set({ [key]: cur });
    };
    try {
      const r = replay(g.sans);
      const positions = r.positions, moves = r.moves;
      const old = g.analysis;
      if (old && old.evals && old.second && old.evals.length === positions.length && !old.error) {
        // Grading rules changed but the engine data is still valid: re-grade without re-running Stockfish.
        const graded = A.gradeGame(positions, moves, old.evals, old.best, old.pv, g.userColor, old.second);
        return store(Object.assign({}, old, { v: ANALYSIS_VERSION, moves: graded.moves, opening: graded.opening, habits: graded.habits, accuracy: graded.accuracy }));
      }
      const e = eng('batch');
      await e.start();
      e.newGame();
      const evals = [], best = [], pv = [], second = [];
      for (let i = 0; i < positions.length; i++) {
        if (humanLock()) { e.stop(); return; }
        const pos = positions[i];
        if (!pos.legalMoves().length) {
          evals[i] = pos.inCheck() ? { mate: pos.turn === 'w' ? -1 : 1, over: true } : { cp: 0 };
          best[i] = null; pv[i] = []; second[i] = null;
        } else {
          const res = await e.analyze(pos.toFEN(), { depth: 20, movetime: S.settings.analysisMs, multipv: 2 });
          const l = res.lines[0];
          evals[i] = l ? l.score : { cp: 0 };
          best[i] = res.bestmove || (l && l.pv[0]) || null;
          pv[i] = l ? l.pv.slice(0, 8) : [];
          second[i] = res.lines[1] ? res.lines[1].score : null;
        }
        S.queue.progress = (i + 1) / positions.length;
        renderQueue();
      }
      const graded = A.gradeGame(positions, moves, evals, best, pv, g.userColor, second);
      await store({ v: ANALYSIS_VERSION, at: Date.now(), evals, best, pv, second, moves: graded.moves, opening: graded.opening, habits: graded.habits, accuracy: graded.accuracy, partial: !!r.error });
    } catch (err) {
      console.error('analysis failed', err);
      await store({ v: ANALYSIS_VERSION, error: String(err) });
    }
  }

  // ---------- GAMES ----------
  const HIGHLIGHT = ['brilliant', 'great', 'mistake', 'blunder'];
  function renderGames() {
    if (S.tab !== 'games') return;
    if (S.review) return renderReview();
    const el = $('#view-games');
    const list = [...S.games.values()].sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0));
    let html = `<div id="queue-status">${queueStatusHTML()}</div>`;
    if (!list.length) html += '<div class="empty">No games yet. Play a bot on chess.com and it shows up here.</div>';
    html += '<div class="glist">' + list.map((g) => {
      const a = g.analysis && g.analysis.moves ? g.analysis : null;
      const res = A.userResult(g);
      const letter = { win: 'W', loss: 'L', draw: 'D' }[res] || '·';
      const counts = a ? A.countClasses(a.moves, g.userColor) : null;
      const acc = a && a.accuracy ? a.accuracy[g.userColor] : null;
      const sub = a && a.opening ? a.opening.name : (g.kind === 'human' && !g.over ? 'In progress' : needsAnalysis(g) ? 'Waiting for review' : '');
      return `<div class="gitem" data-act="open-game" data-id="${esc(g.id)}">
        <div class="res ${res || 'none'}">${letter}</div>
        <div style="min-width:0"><div class="t">vs ${esc(g.opponent || 'Unknown')}</div><div class="s">${esc(sub)} · ${fmtDate(g.startedAt)}</div></div>
        <div class="gright">${acc !== null && acc !== undefined ? `<div class="acc">${Math.round(acc)}<span>%</span></div>` : ''}
          ${counts ? `<div class="mini">${HIGHLIGHT.filter((k) => counts[k]).map((k) => `<span>${badge(k, 14)}${counts[k]}</span>`).join('')}</div>` : ''}</div>
      </div>`;
    }).join('') + '</div>';
    el.innerHTML = html;
  }

  function openGame(id, ply) {
    if (!S.games.get(id)) return;
    S.review = { id, ply: ply === undefined ? 0 : ply };
    if (S.tab !== 'games') setTab('games'); else renderReview();
  }

  function moveComment(cls, mine) {
    if (cls === 'brilliant') return 'A clever sacrifice that works.';
    if (cls === 'great') return mine ? 'The only good move here, and you found it.' : 'The only good move here.';
    return '';
  }

  function renderReview() {
    const el = $('#view-games');
    const g = S.games.get(S.review.id);
    if (!g) { S.review = null; return renderGames(); }
    const r = replay(g.sans);
    const n = r.moves.length;
    const ply = Math.max(0, Math.min(n, S.review.ply));
    S.review.ply = ply;
    const a = g.analysis && g.analysis.moves ? g.analysis : null;
    const pos = r.positions[ply];
    const lastM = ply > 0 ? r.moves[ply - 1].move : null;
    const gm = a && ply > 0 ? a.moves[ply - 1] : null;
    const arrows = gm && A.BAD.includes(gm.cls) && gm.bestUci ? [arrowFor(gm.bestUci, '#2f8f5f', { opacity: 0.85 })] : [];
    const res = A.userResult(g);

    let html = `<div class="row" style="margin-bottom:8px"><button class="btn" data-act="close-review">${icon('back')}Games</button><span class="sp"></span>
      <button class="btn icon" title="Copy PGN" data-act="copy-pgn">${icon('copy')}</button>
      <button class="btn icon" title="Review again" data-act="reanalyze">${icon('refresh')}</button>
      <button class="btn icon" title="Delete game" data-act="delete-game">${icon('trash')}</button></div>
      <div class="card"><div class="row" style="margin-bottom:6px"><b>vs ${esc(g.opponent || 'Unknown')}</b><span class="sp"></span>
        <span class="res ${res || 'none'} sm">${{ win: 'W', loss: 'L', draw: 'D' }[res] || '·'}</span></div>
      <div id="rv-board"></div>
      <div class="navbar"><button class="btn icon" data-act="rv" data-to="0">${icon('first')}</button><button class="btn icon" data-act="rv" data-to="${ply - 1}">${icon('prev')}</button>
      <span class="muted small" style="align-self:center;min-width:60px;text-align:center">${ply ? 'Move ' + moveNo(ply - 1) : 'Start'}</span>
      <button class="btn icon" data-act="rv" data-to="${ply + 1}">${icon('next')}</button><button class="btn icon" data-act="rv" data-to="${n}">${icon('last')}</button></div>
      ${a && a.evals ? graphSVG(a.evals, ply) : `<div class="muted small">${g.kind === 'human' && !g.over ? 'Review unlocks when the game ends.' : 'Waiting for review…'}</div>`}</div>`;

    if (gm && gm.cls) {
      const mine = gm.mover === g.userColor;
      const mpos = r.positions[ply - 1];
      html += `<div class="card coach">${badge(gm.cls, 30)}<div style="min-width:0">
        <div class="big">${GRADE[gm.cls].say}</div>
        <div class="small">${esc(Words.sentence(mpos, r.moves[ply - 1].move, mine ? 'You' : 'They'))}</div>`;
      if (moveComment(gm.cls, mine)) html += `<div class="small muted">${moveComment(gm.cls, mine)}</div>`;
      if (A.BAD.includes(gm.cls)) {
        html += `<div class="small" style="margin-top:4px">Better: <b class="c-best">${esc(Words.short(mpos, gm.bestUci))}</b></div>`;
        const th = gm.themes && gm.themes[0] && A.THEMES[gm.themes[0]];
        if (th) html += `<div class="small muted">${esc(th.label)}. ${esc(th.tip)}</div>`;
        if (mine) html += `<button class="btn primary" style="margin-top:6px" data-act="drill-mistake" data-id="${esc(g.id)}" data-ply="${gm.ply}">${icon('target')}Practise</button>`;
      }
      html += '</div></div>';
    }

    if (a) {
      const mineC = A.countClasses(a.moves, g.userColor);
      const theirC = A.countClasses(a.moves, g.userColor === 'w' ? 'b' : 'w');
      html += `<div class="card"><div class="report"><span></span><b class="small">You</b><b class="small muted">Them</b>
        <span class="small">Accuracy</span><b>${a.accuracy[g.userColor] !== null ? Math.round(a.accuracy[g.userColor]) + '%' : '-'}</b><span class="muted">${a.accuracy[g.userColor === 'w' ? 'b' : 'w'] !== null ? Math.round(a.accuracy[g.userColor === 'w' ? 'b' : 'w']) + '%' : '-'}</span>
        ${A.CLASSES.filter((k) => mineC[k] || theirC[k]).map((k) => `<span class="row small">${badge(k, 16)}${A.LABELS[k]}</span><b>${mineC[k]}</b><span class="muted">${theirC[k]}</span>`).join('')}</div></div>`;
    }

    html += `<div class="card"><div class="movelist">`;
    for (let i = 0; i < n; i += 2) {
      html += `<span class="n">${i / 2 + 1}.</span>`;
      for (const j of [i, i + 1]) {
        if (j >= n) { html += '<span></span>'; continue; }
        const mm = a ? a.moves[j] : null;
        const show = mm && mm.cls && ['brilliant', 'great', 'inaccuracy', 'mistake', 'blunder'].includes(mm.cls);
        html += `<span class="m ${ply === j + 1 ? 'cur' : ''}" data-act="rv" data-to="${j + 1}">${show ? badge(mm.cls, 14) : ''}${esc(r.moves[j].san)}</span>`;
      }
    }
    html += '</div></div>';
    el.innerHTML = html;
    new MiniBoard($('#rv-board')).set(pos, { flipped: g.userColor === 'b', lastMove: lastM, arrows });
    const cur = el.querySelector('.movelist .cur');
    if (cur) cur.scrollIntoView({ block: 'nearest' });
  }

  function graphSVG(evals, ply) {
    const n = evals.length;
    if (n < 2) return '';
    const W = 300, H = 56;
    const ys = evals.map((s) => H - (whitePct(s || { cp: 0 }) / 100) * H);
    const step = W / (n - 1);
    let d = `M0 ${H} `;
    ys.forEach((y, i) => { d += `L${(i * step).toFixed(1)} ${y.toFixed(1)} `; });
    d += `L${W} ${H} Z`;
    const x = (ply * step).toFixed(1);
    return `<svg class="graph" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" data-act="graph" data-n="${n}">
      <path d="${d}" fill="var(--eval-white)"/><line x1="0" y1="${H / 2}" x2="${W}" y2="${H / 2}" stroke="#888" stroke-width="0.6" stroke-dasharray="3 3"/>
      <line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="var(--accent)" stroke-width="2"/></svg>`;
  }

  function toPGN(g) {
    const head = [['Event', 'chess.com ' + (g.kind === 'bot' ? 'bot game' : 'game')], ['Site', g.url || 'chess.com'],
      ['Date', g.startedAt ? new Date(g.startedAt).toISOString().slice(0, 10).replace(/-/g, '.') : '????.??.??'],
      ['White', g.white || '?'], ['Black', g.black || '?'], ['Result', g.result && g.result !== '*' ? g.result : '*']];
    let body = '';
    g.sans.forEach((s, i) => { body += (i % 2 === 0 ? (i / 2 + 1) + '. ' : '') + s + ' '; });
    return head.map(([k, v]) => `[${k} "${String(v).replace(/"/g, "'")}"]`).join('\n') + '\n\n' + body + (g.result || '*');
  }

  // ---------- MISTAKES ----------
  function mistakeCard(m) {
    const pos = Position.fromFEN(m.fen);
    const arrows = [arrowFor(pos.uci(pos.parseSAN(m.san)), '#d23f3f')];
    if (m.bestUci) arrows.push(arrowFor(m.bestUci, '#2f8f5f'));
    return `<div class="mcard">${thumb(pos, m.color === 'b', arrows, 72)}<div style="min-width:0">
      <div class="row">${badge(m.cls, 16)}<b class="small">Move ${moveNo(m.ply)}</b><span class="sp"></span><span class="muted small">${fmtDate(m.date)}</span></div>
      <div class="small">You: <span class="c-blunder">${esc(Words.short(pos, m.san))}</span></div>
      <div class="small">Better: <span class="c-best">${esc(Words.short(pos, m.bestUci || ''))}</span></div>
      <div class="row" style="margin-top:4px"><button class="btn sm" data-act="open-game" data-id="${esc(m.gameId)}" data-ply="${m.ply + 1}">View</button>
      <button class="btn sm" data-act="drill-mistake" data-id="${esc(m.gameId)}" data-ply="${m.ply}">${icon('target')}Practise</button></div></div></div>`;
  }

  function renderMistakes() {
    if (S.tab !== 'mistakes') return;
    const el = $('#view-mistakes');
    const ag = S.agg;
    if (!ag || !ag.games) { el.innerHTML = '<div class="empty">Play a few games first. Your most common mistakes will show up here.</div>'; return; }
    let html = `<div class="tiles three">
      <div class="tile"><div class="v">${ag.accuracy !== null ? Math.round(ag.accuracy) + '%' : '-'}</div><div class="l">Accuracy</div></div>
      <div class="tile"><div class="v c-blunder">${(ag.cls.blunder / ag.games).toFixed(1)}</div><div class="l">Blunders / game</div></div>
      <div class="tile"><div class="v">${ag.games}</div><div class="l">Games</div></div></div>`;

    const top = ag.themes.filter((t) => t.id !== 'positional').slice(0, 3);
    if (top.length) {
      html += `<div class="card"><h2>Your biggest problems</h2>${top.map((t, i) => `
        <div class="problem"><div class="rank">${i + 1}</div><div style="min-width:0"><b>${esc(t.label)}</b> <span class="muted small">${t.count}×</span>
        <div class="small muted">${esc(t.tip)}</div></div>
        ${t.habit ? '' : `<button class="btn sm" data-act="train-theme" data-theme="${t.id}">${icon('target')}Practise</button>`}</div>`).join('')}</div>`;
    }
    if (ag.repeats.length) {
      html += `<div class="card"><h2>Same mistake, more than once</h2>${ag.repeats.slice(0, 3).map((rp) => mistakeCard(rp.items[0])).join('')}</div>`;
    }
    const n = S.mShowAll ? 30 : 5;
    html += `<div class="card"><h2>Recent mistakes</h2>${ag.mistakes.slice(0, n).map(mistakeCard).join('') || '<div class="muted small">None. Nice.</div>'}
      ${ag.mistakes.length > n ? '<button class="btn" data-act="m-more">Show more</button>' : ''}</div>`;
    el.innerHTML = html;
  }

  // ---------- OPENINGS ----------
  function defaultSide() {
    const g = [...S.games.values()];
    const w = g.filter((x) => x.userColor === 'w').length;
    return g.length && w < g.length / 2 ? 'b' : 'w';
  }

  function renderOpenings() {
    if (S.tab !== 'openings') return;
    if (S.op.view) return renderLesson();
    const el = $('#view-openings');
    if (!S.op.side) S.op.side = defaultSide();
    const side = S.op.side;
    let html = `<div class="seg wide" style="margin-bottom:10px">
      <button data-act="op-side" data-side="w" aria-pressed="${side === 'w'}"><span class="side w"></span>I play White</button>
      <button data-act="op-side" data-side="b" aria-pressed="${side === 'b'}"><span class="side b"></span>I play Black</button></div>`;

    const lessons = Openings.LESSONS.filter((l) => l.side === side);
    html += `<div class="lgrid">${lessons.map((l) => {
      const r = replay(Openings.lessonMoves(l));
      const drill = S.drills[l.title + '|' + l.side];
      return `<div class="lcard" data-act="open-lesson" data-name="${esc(l.title)}">${thumb(r.positions[r.positions.length - 1], side === 'b', [], 120)}
        <div class="lt">${esc(l.title)}</div><div class="row"><span class="pill ${l.level === 'Beginner' ? 'easy' : ''}">${l.level}</span>
        ${drill && drill.perfect ? `<span class="pill done">${icon('check')}Learned</span>` : ''}</div></div>`;
    }).join('')}</div>`;

    const ag = S.agg;
    const mine = ag ? ag.openings.filter((o) => o.color === side) : [];
    if (mine.length) {
      html += `<div class="card"><h2>In your games</h2>${mine.slice(0, 6).map((o) => {
        const line = Openings.findLine(o.name);
        return `<div class="orow ${line ? 'click' : ''}" ${line ? `data-act="open-lesson" data-name="${esc(o.name)}"` : ''}>
          <div style="min-width:0"><b class="small">${esc(o.name)}</b><div class="small muted">${o.games} game${o.games > 1 ? 's' : ''}</div></div><span class="sp"></span>
          <div class="wdl" title="${o.win} won, ${o.draw} drawn, ${o.loss} lost">${o.win ? `<span class="w" style="flex:${o.win}"></span>` : ''}${o.draw ? `<span class="d" style="flex:${o.draw}"></span>` : ''}${o.loss ? `<span class="l" style="flex:${o.loss}"></span>` : ''}</div></div>`;
      }).join('')}</div>`;
    }

    const resp = ag ? ag.responses.filter((r) => r.color === side && r.engine && r.ply < 20)
      .sort((a, b) => b.usual.bad - a.usual.bad || b.count - a.count).slice(0, 4) : [];
    if (resp.length) {
      html += `<div class="card"><h2>When they play…</h2>${resp.map((r, i) => {
        const before = Position.fromFEN(r.fenBefore), after = Position.fromFEN(r.fenAfter);
        const best = after.parseSAN(r.engine);
        const usual = after.parseSAN(r.usual.san);
        const arrows = [];
        if (usual && r.usual.bad && (!best || after.uci(usual) !== after.uci(best))) arrows.push(arrowFor(after.uci(usual), '#d23f3f'));
        if (best) arrows.push(arrowFor(after.uci(best), '#2f8f5f'));
        return `<div class="mcard click" data-act="open-resp" data-i="${i}">${thumb(after, side === 'b', arrows, 72)}<div style="min-width:0">
          <div class="small">They: <b>${esc(Words.short(before, r.theirMove))}</b></div>
          <div class="small">Best answer: <b class="c-best">${esc(best ? Words.short(after, best) : r.engine)}</b></div>
          ${r.usual.bad ? `<div class="small c-mistake">You played ${esc(Words.short(after, r.usual.san))}</div>` : ''}</div></div>`;
      }).join('')}</div>`;
      S.op.resp = resp;
    }
    el.innerHTML = html;
  }

  // Lesson viewer: plays an opening move by move with plain-English notes.
  let autoplayTimer = null;
  function stopAutoplay() { if (autoplayTimer) { clearInterval(autoplayTimer); autoplayTimer = null; } S.op.playing = false; }

  function openLesson(name) {
    const line = Openings.findLine(name);
    if (!line) return;
    const side = line.side || S.op.side || 'w';
    S.op.view = { type: 'lesson', name: line.name, moves: line.moves, notes: line.notes, idea: line.idea, side, ply: 0, level: line.lesson ? line.lesson.level : null };
    renderLesson();
    startAutoplay();
  }

  function startAutoplay() {
    stopAutoplay();
    const v = S.op.view;
    if (!v || v.type !== 'lesson') return;
    if (v.ply >= v.moves.length) v.ply = 0;
    S.op.playing = true;
    autoplayTimer = setInterval(() => {
      const cur = S.op.view;
      if (!cur || cur.type !== 'lesson' || S.tab !== 'openings') return stopAutoplay();
      if (cur.ply >= cur.moves.length) { stopAutoplay(); renderLesson(); return; }
      cur.ply++;
      if (cur.ply >= cur.moves.length) stopAutoplay();
      renderLesson();
    }, 2200);
    renderLesson();
  }

  function renderLesson() {
    const el = $('#view-openings');
    const v = S.op.view;
    let html = `<div class="row" style="margin-bottom:8px"><button class="btn" data-act="op-back">${icon('back')}Openings</button></div>`;
    if (v.type === 'position') {
      html += `<div class="card"><div id="ls-board"></div><div class="coachline" style="margin-top:8px">${v.html}</div></div>`;
      el.innerHTML = html;
      new MiniBoard($('#ls-board')).set(Position.fromFEN(v.fen), { flipped: v.side === 'b', arrows: v.arrows, lastMove: v.lastMove });
      return;
    }
    const r = replay(v.moves);
    const ply = v.ply, n = v.moves.length;
    const pos = r.positions[ply];
    html += `<div class="card"><div class="row"><b class="big">${esc(v.name)}</b><span class="sp"></span>${v.level ? `<span class="pill ${v.level === 'Beginner' ? 'easy' : ''}">${v.level}</span>` : ''}</div>
      <div class="small muted" style="margin:2px 0 8px">${esc(v.idea)}</div>
      <div id="ls-board"></div>
      <div class="navbar"><button class="btn icon" data-act="ls" data-to="0">${icon('first')}</button><button class="btn icon" data-act="ls" data-to="${ply - 1}">${icon('prev')}</button>
        <button class="btn icon primary" data-act="ls-play">${icon(S.op.playing ? 'pause' : 'play')}</button>
        <button class="btn icon" data-act="ls" data-to="${ply + 1}">${icon('next')}</button><button class="btn icon" data-act="ls" data-to="${n}">${icon('last')}</button></div>
      <div class="dots">${v.moves.map((_, i) => `<span class="${i < ply ? 'on' : ''}" data-act="ls" data-to="${i + 1}"></span>`).join('')}</div>`;
    if (ply === 0) {
      html += `<div class="coachline"><div>You play <b>${v.side === 'w' ? 'White' : 'Black'}</b>. Press play or use the arrows.</div></div>`;
    } else {
      const mpos = r.positions[ply - 1];
      const mover = mpos.turn;
      const who = mover === v.side ? 'You' : 'They';
      html += `<div class="coachline"><span class="side ${mover}"></span><div><div><b>${esc(Words.sentence(mpos, r.moves[ply - 1].move, who))}</b></div>
        ${v.notes[ply - 1] ? `<div class="small" style="margin-top:3px">${esc(v.notes[ply - 1])}</div>` : ''}</div></div>`;
    }
    if (ply === n) {
      html += `<div class="row" style="margin-top:10px"><button class="btn primary" data-act="drill-opening" data-name="${esc(v.name)}" data-color="${v.side}">${icon('target')}Practise it</button>
        <button class="btn" data-act="ls" data-to="0">${icon('refresh')}Watch again</button></div>`;
    }
    html += '</div>';
    el.innerHTML = html;
    const last = ply > 0 ? r.moves[ply - 1].move : null;
    new MiniBoard($('#ls-board')).set(pos, { flipped: v.side === 'b', lastMove: last });
  }

  // ---------- TRAIN ----------
  function mistakeDeck() {
    const ag = S.agg;
    if (!ag) return [];
    const seen = new Set(), deck = [];
    const push = (m) => { const id = m.key + '|' + m.san; if (seen.has(id)) return; seen.add(id); deck.push(m); };
    const theme = S.train.theme;
    const ok = (m) => !theme || m.themes.includes(theme);
    for (const rp of ag.repeats) if (ok(rp.items[0])) push(rp.items[0]);
    ag.mistakes.filter(ok).sort((a, b) => {
      const sa = S.trainStats[a.key + '|' + a.san], sb = S.trainStats[b.key + '|' + b.san];
      return ((sa && sa.solved) ? 1 : 0) - ((sb && sb.solved) ? 1 : 0) || b.loss - a.loss;
    }).forEach(push);
    return deck;
  }

  function findMistake(gameId, ply) {
    return S.agg ? S.agg.mistakes.find((m) => m.gameId === gameId && m.ply === ply) || null : null;
  }

  function renderTrain() {
    if (S.tab !== 'train') return;
    const el = $('#view-train');
    const t = S.train;
    let html = `<div class="seg wide" style="margin-bottom:10px">
      <button data-act="train-mode" data-mode="mistakes" aria-pressed="${t.mode === 'mistakes'}">Fix my mistakes</button>
      <button data-act="train-mode" data-mode="openings" aria-pressed="${t.mode === 'openings'}">Openings</button></div>`;
    if (humanLock() && t.mode === 'mistakes') {
      el.innerHTML = html + `<div class="notice lock">${icon('lock')}<div class="small">Paused while a live game against a person is open.</div></div>`;
      return;
    }
    html += t.mode === 'mistakes' ? trainMistakesHTML() : trainOpeningsHTML();
    el.innerHTML = html;
    if (t.mode === 'mistakes') mountTrainMistake(); else mountDrill();
  }

  function trainMistakesHTML() {
    const t = S.train;
    const deck = mistakeDeck();
    if (!t.item) t.item = deck[t.idx % Math.max(1, deck.length)] || null;
    const m = t.item;
    let html = '';
    if (t.theme) html += `<div class="row" style="margin-bottom:8px"><span class="chip">${esc(A.THEMES[t.theme].label)}</span><button class="btn sm" data-act="train-theme" data-theme="">${icon('x')}All</button></div>`;
    if (!m) return html + '<div class="empty">Nothing to practise yet. Play and review a few games first.</div>';
    const pos = Position.fromFEN(m.fen);
    html += `<div class="card"><div class="row"><b class="big">Find a better move</b><span class="sp"></span><span class="muted small">${(deck.indexOf(m) + 1) || '–'} / ${deck.length}</span></div>
      <div class="small muted" style="margin:2px 0 8px">You played ${esc(Words.short(pos, m.san))}. ${m.color === 'w' ? 'White' : 'Black'} to move.</div>
      <div id="tr-board"></div>`;
    if (t.feedback) html += `<div class="feedback ${t.feedback.ok ? 'ok' : 'bad'}">${t.feedback.html}</div>`;
    html += `<div class="row" style="margin-top:8px">
      <button class="btn" data-act="tr-retry">${icon('refresh')}Retry</button>
      <button class="btn" data-act="tr-show">${icon('bulb')}Answer</button><span class="sp"></span>
      <button class="btn primary" data-act="tr-next">Next ${icon('next')}</button></div></div>`;
    return html;
  }

  function mountTrainMistake() {
    const t = S.train, m = t.item;
    const host = $('#tr-board');
    if (!m || !host) return;
    const pos = Position.fromFEN(m.fen);
    const arrows = t.showAnswer && m.bestUci ? [arrowFor(m.bestUci, '#2f8f5f')] : [];
    const b = new MiniBoard(host, { interactive: !t.after, movable: m.color, onMove: (mv) => onTrainMove(pos, mv) });
    host.classList.toggle('interactive', !t.after);
    b.set(t.after || pos, { flipped: m.color === 'b', lastMove: t.afterMove || null, arrows });
  }

  async function onTrainMove(pos, mv) {
    const t = S.train, m = t.item;
    const uci = pos.uci(mv);
    t.after = pos.play(mv); t.afterMove = mv;
    const id = m.key + '|' + m.san;
    const st = S.trainStats[id] || { attempts: 0, solved: 0 };
    st.attempts++;
    const save = () => { S.trainStats[id] = st; chrome.storage.local.set({ trainStats: S.trainStats }); };
    if (uci === m.bestUci) {
      st.solved++; st.last = Date.now(); save();
      t.feedback = { ok: true, html: `${badge('best', 18)} <b>Correct!</b> ${esc(cap(Words.short(pos, mv)))} is the best move.` };
      return renderTrain();
    }
    t.feedback = { ok: false, html: '<span class="muted">Checking…</span>' };
    renderTrain();
    const e = eng('train');
    const before = await e.analyze(pos.toFEN(), { depth: 14 });
    const after = await e.analyze(t.after.toFEN(), { depth: 14 });
    if (S.train.item !== m) return;
    const sign = pos.turn === 'w' ? 1 : -1;
    const bs = before.lines[0] ? before.lines[0].score : { cp: 0 };
    let as = after.lines[0] ? after.lines[0].score : null;
    if (!as) as = t.after.isCheckmate() ? { mate: t.after.turn === 'w' ? -1 : 1, over: true } : { cp: 0 };
    const loss = Math.max(0, sign * A.winChance(bs) - sign * A.winChance(as));
    if (loss < 0.08) {
      st.solved++; st.last = Date.now();
      t.feedback = { ok: true, html: `${badge('good', 18)} <b>That works too!</b> The engine liked ${esc(Words.short(pos, m.bestUci))} a little more.` };
    } else {
      const reply = after.lines[0] ? Words.short(t.after, after.lines[0].pv[0]) : '';
      t.feedback = { ok: false, html: `${badge('mistake', 18)} <b>Not quite.</b> ${reply ? `They answer ${esc(reply)}.` : ''} Try again.` };
    }
    save();
    renderTrain();
  }

  function trainOpeningsHTML() {
    const t = S.train;
    const lessons = Openings.LESSONS;
    const mine = S.agg ? [...new Set(S.agg.openings.map((o) => o.name))].filter((n) => !lessons.some((l) => l.title === n) && Openings.findLine(n)) : [];
    if (!t.opening) { const f = lessons.find((l) => l.side === (S.op.side || 'w')) || lessons[0]; t.opening = f.title; t.color = f.side; }
    const line = Openings.findLine(t.opening);
    const rec = S.drills[t.opening + '|' + t.color];
    const opt = (n) => `<option ${n === t.opening ? 'selected' : ''}>${esc(n)}</option>`;
    let html = `<div class="card">
      <select data-act="drill-pick" style="width:100%">
        <optgroup label="Lessons for White">${lessons.filter((l) => l.side === 'w').map((l) => opt(l.title)).join('')}</optgroup>
        <optgroup label="Lessons for Black">${lessons.filter((l) => l.side === 'b').map((l) => opt(l.title)).join('')}</optgroup>
        ${mine.length ? `<optgroup label="From your games">${mine.map(opt).join('')}</optgroup>` : ''}</select>
      <div class="row wrap" style="margin-top:8px">
        <div class="seg"><button data-act="drill-color" data-color="w" aria-pressed="${t.color === 'w'}">White</button><button data-act="drill-color" data-color="b" aria-pressed="${t.color === 'b'}">Black</button></div>
        <div class="seg"><button data-act="drill-mode" data-mode="line" aria-pressed="${t.drillMode === 'line'}">Exact line</button><button data-act="drill-mode" data-mode="roam" aria-pressed="${t.drillMode === 'roam'}">Free play</button></div></div>
      ${rec ? `<div class="small muted" style="margin-top:8px">Best: ${rec.best} of ${rec.len} moves${rec.perfect ? ` · ${rec.perfect} perfect` : ''}</div><div class="prog"><span style="width:${Math.min(100, (rec.best / Math.max(1, rec.len)) * 100)}%"></span></div>` : ''}
      <div id="dr-board" style="margin-top:10px"></div>`;
    const d = t.drill;
    if (d && d.feedback) html += `<div class="feedback ${d.feedback.ok ? 'ok' : 'bad'}">${d.feedback.html}</div>`;
    else if (!d && line && line.idea) html += `<div class="small muted" style="margin-top:8px">${esc(line.idea)}</div>`;
    html += `<div class="row" style="margin-top:8px"><button class="btn primary" data-act="drill-start">${d ? 'Restart' : 'Start'}</button></div></div>`;
    return html;
  }

  function mountDrill() {
    const host = $('#dr-board');
    if (!host) return;
    const t = S.train, d = t.drill;
    const pos = d ? d.pos : Position.start();
    const b = new MiniBoard(host, { interactive: !!d && !d.done && pos.turn === t.color, movable: t.color, onMove: (mv) => onDrillMove(mv) });
    host.classList.toggle('interactive', !!d && !d.done);
    b.set(pos, { flipped: t.color === 'b', lastMove: d ? d.lastMove : null, arrows: d && d.hint ? d.hint : [] });
  }

  function startDrill() {
    const t = S.train;
    const line = Openings.findLine(t.opening);
    t.drill = { line: line ? line.moves : [], ply: 0, pos: Position.start(), errors: 0, cleanPly: 0, done: false, feedback: null, hint: null, lastMove: null, wrongHere: false };
    renderTrain();
    drillOpponent();
  }

  function drillExpected(d, pos) {
    if (S.train.drillMode === 'line') { const san = d.line[d.ply]; return san ? [san] : []; }
    return Openings.bookMoves(pos.key()).map((b) => b.san);
  }

  function drillOpponent() {
    const t = S.train, d = t.drill;
    if (!d || d.done || d.pos.turn === t.color) return;
    const options = drillExpected(d, d.pos);
    if (!options.length) return finishDrill();
    const san = options[Math.floor(Math.random() * options.length)];
    setTimeout(() => {
      if (S.train.drill !== d) return;
      const mv = d.pos.parseSAN(san);
      const before = d.pos;
      d.pos = d.pos.play(mv); d.lastMove = mv; d.ply++;
      d.feedback = { ok: true, html: `They play <b>${esc(Words.short(before, mv))}</b>. Your move.` };
      if (!drillExpected(d, d.pos).length) return finishDrill();
      renderTrain();
    }, 450);
  }

  function onDrillMove(mv) {
    const t = S.train, d = t.drill;
    const san = d.pos.san(mv);
    const expected = drillExpected(d, d.pos);
    if (!expected.length) return finishDrill();
    if (expected.includes(san)) {
      d.pos = d.pos.play(mv); d.lastMove = mv; d.ply++;
      if (!d.wrongHere && d.errors === 0) d.cleanPly = d.ply;
      d.wrongHere = false; d.hint = null;
      d.feedback = { ok: true, html: `${badge('best', 16)} Right!` };
      if (!drillExpected(d, d.pos).length) return finishDrill();
      renderTrain();
      drillOpponent();
    } else {
      d.errors++; d.wrongHere = true;
      d.hint = expected.slice(0, 3).map((s) => { const m = d.pos.parseSAN(s); return { from: m.from, to: m.to, color: '#2f8f5f' }; });
      d.feedback = { ok: false, html: `${badge('mistake', 16)} Not this one. Try ${expected.slice(0, 3).map((s) => '<b>' + esc(Words.short(d.pos, s)) + '</b>').join(' or ')} (green arrow).` };
      renderTrain();
    }
  }

  function finishDrill() {
    const t = S.train, d = t.drill;
    d.done = true;
    const myMoves = Math.ceil(d.ply / 2), cleanMoves = Math.ceil(d.cleanPly / 2);
    const key = t.opening + '|' + t.color;
    const rec = S.drills[key] || { best: 0, runs: 0, perfect: 0, len: 0 };
    rec.runs++;
    rec.len = t.drillMode === 'line' ? Math.ceil(d.line.length / 2) : Math.max(rec.len, myMoves);
    if (d.errors === 0) rec.perfect++;
    rec.best = Math.max(rec.best, d.errors === 0 ? myMoves : cleanMoves);
    S.drills[key] = rec;
    chrome.storage.local.set({ drills: S.drills });
    d.feedback = { ok: d.errors === 0, html: d.errors === 0 ? `${badge('brilliant', 18)} <b>Perfect!</b> No mistakes.` : `<b>Done.</b> ${d.errors} mistake${d.errors > 1 ? 's' : ''}. Try again for a perfect run.` };
    renderTrain();
  }

  // ---------- events ----------
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    const act = a.dataset.act;
    switch (act) {
      case 'tab': setTab(a.dataset.tab); break;
      case 'grant':
        chrome.permissions.request({ origins: [CHESS_ORIGIN] }).then((ok) => { S.hostOk = ok; renderLive(); bindActiveTab(); });
        break;
      case 'engine-toggle': S.settings.engineOn = !S.settings.engineOn; S.live.fen = null; saveSettings(); analyzeLive(); renderLive(); break;
      case 'show': S.settings.show[a.dataset.k] = !S.settings.show[a.dataset.k]; S.live.fen = null; saveSettings(); analyzeLive(); renderLive(); break;
      case 'hint': askHint(); break;
      case 'open-game': openGame(a.dataset.id, a.dataset.ply !== undefined ? +a.dataset.ply : undefined); break;
      case 'close-review': S.review = null; renderGames(); break;
      case 'rv': S.review.ply = +a.dataset.to; renderReview(); break;
      case 'graph': {
        const rect = a.getBoundingClientRect();
        S.review.ply = Math.round(((e.clientX - rect.left) / rect.width) * (+a.dataset.n - 1));
        renderReview();
        break;
      }
      case 'copy-pgn': navigator.clipboard.writeText(toPGN(S.games.get(S.review.id))).then(() => { a.innerHTML = icon('check'); }); break;
      case 'reanalyze': {
        const g = S.games.get(S.review.id);
        if (!g || (g.kind === 'human' && !(g.over && ['1-0', '0-1', '1/2-1/2'].includes(g.result)))) break;
        g.analysis = null; g.over = g.over || g.kind === 'bot';
        chrome.storage.local.set({ ['g:' + g.id]: g });
        break;
      }
      case 'delete-game': {
        // confirm() is not available in Firefox sidebars, so ask with a second click instead.
        if (a.dataset.armed !== '1') {
          a.dataset.armed = '1'; a.innerHTML = icon('trash') + 'Delete?'; a.classList.add('primary');
          setTimeout(() => { if (a.isConnected) { a.dataset.armed = ''; a.innerHTML = icon('trash'); a.classList.remove('primary'); } }, 3000);
          break;
        }
        const id = S.review.id;
        S.review = null;
        chrome.storage.local.remove('g:' + id);
        S.games.delete(id);
        recomputeAgg();
        renderGames();
        break;
      }
      case 'm-more': S.mShowAll = true; renderMistakes(); break;
      case 'train-theme': Object.assign(S.train, { mode: 'mistakes', theme: a.dataset.theme || null, item: null, idx: 0, feedback: null, after: null, afterMove: null, showAnswer: false }); setTab('train'); break;
      case 'drill-mistake': {
        const m = findMistake(a.dataset.id, +a.dataset.ply);
        if (!m) break;
        Object.assign(S.train, { mode: 'mistakes', theme: null, item: m, feedback: null, after: null, afterMove: null, showAnswer: false });
        S.train.idx = Math.max(0, mistakeDeck().indexOf(m));
        setTab('train');
        break;
      }
      case 'train-mode': S.train.mode = a.dataset.mode; renderTrain(); break;
      case 'tr-retry': Object.assign(S.train, { feedback: null, after: null, afterMove: null }); renderTrain(); break;
      case 'tr-show': {
        const m = S.train.item;
        const pos = Position.fromFEN(m.fen);
        Object.assign(S.train, { showAnswer: true, after: null, afterMove: null, feedback: { ok: false, html: `${badge('best', 16)} Best: <b class="c-best">${esc(Words.short(pos, m.bestUci))}</b>` } });
        renderTrain();
        break;
      }
      case 'tr-next': {
        const deck = mistakeDeck();
        const cur = deck.indexOf(S.train.item);
        S.train.idx = cur >= 0 ? cur + 1 : S.train.idx + 1;
        Object.assign(S.train, { item: deck[S.train.idx % Math.max(1, deck.length)] || null, feedback: null, after: null, afterMove: null, showAnswer: false });
        renderTrain();
        break;
      }
      case 'drill-color': S.train.color = a.dataset.color; S.train.drill = null; renderTrain(); break;
      case 'drill-mode': S.train.drillMode = a.dataset.mode; S.train.drill = null; renderTrain(); break;
      case 'drill-start': startDrill(); break;
      case 'drill-opening': stopAutoplay(); S.op.view = null; Object.assign(S.train, { mode: 'openings', opening: a.dataset.name, color: a.dataset.color, drill: null, drillMode: 'line' }); setTab('train'); break;
      case 'op-side': S.op.side = a.dataset.side; renderOpenings(); break;
      case 'open-lesson': openLesson(a.dataset.name); break;
      case 'op-back': stopAutoplay(); S.op.view = null; renderOpenings(); break;
      case 'ls': stopAutoplay(); S.op.view.ply = Math.max(0, Math.min(S.op.view.moves.length, +a.dataset.to)); renderLesson(); break;
      case 'ls-play': if (S.op.playing) { stopAutoplay(); renderLesson(); } else startAutoplay(); break;
      case 'open-resp': {
        const r = S.op.resp && S.op.resp[+a.dataset.i];
        if (!r) break;
        const before = Position.fromFEN(r.fenBefore), after = Position.fromFEN(r.fenAfter);
        const best = after.parseSAN(r.engine), their = before.parseSAN(r.theirMove);
        const arrows = best ? [arrowFor(after.uci(best), '#2f8f5f')] : [];
        S.op.view = { type: 'position', fen: r.fenAfter, side: r.color, arrows, lastMove: their,
          html: `<div><div>They play <b>${esc(Words.short(before, r.theirMove))}</b>.</div>
            <div style="margin-top:4px">${badge('best', 16)} Best answer: <b class="c-best">${esc(best ? Words.short(after, best) : r.engine)}</b> (green arrow).</div>
            ${r.book.length ? `<div class="small muted" style="margin-top:4px">Also fine: ${r.book.filter((b) => b !== r.engine).slice(0, 2).map((b) => esc(Words.short(after, b))).join(', ') || '-'}</div>` : ''}</div>` };
        renderLesson();
        break;
      }
      default: break;
    }
  });

  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.set) {
      S.settings[t.dataset.set] = +t.value;
      saveSettings();
      if (['lines', 'depth'].includes(t.dataset.set)) { S.live.fen = null; liveCache.clear(); analyzeLive(); }
      renderLive(); sendOverlay();
    }
    if (t.dataset.act === 'drill-pick') {
      S.train.opening = t.value; S.train.drill = null;
      const l = Openings.findLine(t.value);
      if (l && l.side) S.train.color = l.side;
      renderTrain();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (/input|select|textarea/i.test(e.target.tagName)) return;
    const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (!step) return;
    if (S.tab === 'games' && S.review) { S.review.ply += step; renderReview(); e.preventDefault(); }
    if (S.tab === 'openings' && S.op.view && S.op.view.type === 'lesson') {
      stopAutoplay(); S.op.view.ply = Math.max(0, Math.min(S.op.view.moves.length, S.op.view.ply + step)); renderLesson(); e.preventDefault();
    }
  });

  // ---------- boot ----------
  (async () => {
    renderShell();
    if (IS_FIREFOX && chrome.permissions) {
      try { S.hostOk = await chrome.permissions.contains({ origins: [CHESS_ORIGIN] }); } catch (e) { S.hostOk = true; }
    }
    await loadAll();
    setTab('live');
    await bindActiveTab();
    runQueue();
    setInterval(() => { if (!S.queue.running) runQueue(); }, 60 * 1000);
  })();

  window.__cc = S; // for debugging in devtools
})();
