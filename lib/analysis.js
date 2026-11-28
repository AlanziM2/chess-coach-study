/*
 * Turns raw engine output for a game into graded moves, mistake themes, and library-wide stats.
 * Evaluations are stored from White's point of view: {cp} or {mate} (mate > 0 = White mates).
 */
(function (root) {
  'use strict';
  const Core = root.ChessCore || (typeof require !== 'undefined' ? require('./chess.js') : null);
  const Openings = root.Openings || (typeof require !== 'undefined' ? require('./openings.js') : null);

  // Best to worst. "book" sits apart: a known opening move.
  const CLASSES = ['brilliant', 'great', 'best', 'good', 'okay', 'book', 'inaccuracy', 'mistake', 'blunder'];
  const BAD = ['inaccuracy', 'mistake', 'blunder'];
  const LABELS = {
    brilliant: 'Brilliant', great: 'Great', best: 'Best', good: 'Good', okay: 'Okay', book: 'Book',
    inaccuracy: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder',
  };

  const THEMES = {
    'hung-piece': { label: 'Hung a piece', tip: 'Before you move, check what can attack the new square.' },
    'lost-material': { label: 'Walked into a tactic', tip: 'After your move, look at their checks and captures.' },
    'missed-win': { label: 'Missed free material', tip: 'Look for undefended enemy pieces first.' },
    'missed-mate': { label: 'Missed a checkmate', tip: 'When their king is open, try every check.' },
    'allowed-mate': { label: 'Allowed a mating attack', tip: 'Keep defenders near your king.' },
    'opening-slip': { label: 'Opening slip', tip: 'Practise this opening in Train.' },
    'endgame-slip': { label: 'Endgame slip', tip: 'Use your king and push passed pawns.' },
    'positional': { label: 'Weaker plan', tip: 'Not a blunder, just a less useful move.' },
    'early-queen': { label: 'Queen out too early', tip: 'Knights and bishops first, queen later.' },
    'late-castle': { label: 'Castled late', tip: 'Try to castle in the first 10 moves.' },
  };

  function scoreToCp(s) {
    if (!s) return 0;
    if (s.mate !== undefined && s.mate !== null) return s.mate > 0 ? 10000 - s.mate * 10 : -10000 - s.mate * 10;
    return s.cp;
  }

  /* Winning chances in [-1, 1] for White. Same curve lichess uses. */
  function winChance(s) {
    if (s && s.mate !== undefined && s.mate !== null) return s.mate > 0 ? 1 : -1;
    const cp = Math.max(-1000, Math.min(1000, s ? s.cp : 0));
    return 2 / (1 + Math.exp(-0.00368208 * cp)) - 1;
  }

  /* Accuracy of a single move from the drop in win percentage (0..100 scale). */
  function moveAccuracy(dropWinPct) {
    const a = 103.1668 * Math.exp(-0.04354 * Math.max(0, dropWinPct)) - 3.1669;
    return Math.max(0, Math.min(100, a));
  }

  /*
   * loss: drop in winning chances for the mover, [-1, 1] scale.
   * extra (optional): { sacrifice, onlyMove, wcBefore, wcAfter } from the mover's point of view.
   */
  function classify(loss, played, best, isBook, extra) {
    if (isBook) return 'book';
    if (loss >= 0.3) return 'blunder';
    if (loss >= 0.2) return 'mistake';
    if (loss >= 0.1) return 'inaccuracy';
    if (loss >= 0.05) return 'okay';
    const top = (played && best && played === best) || loss <= 0.02;
    if (!top) return 'good';
    if (extra) {
      // A sound sacrifice that keeps the game going your way, and you weren't already winning easily.
      if (extra.sacrifice && extra.wcAfter > -0.1 && extra.wcBefore < 0.85) return 'brilliant';
      if (extra.onlyMove) return 'great';
    }
    return 'best';
  }

  /*
   * Grade one move. Inputs are engine results; scores are White's point of view.
   *  pos/next: positions before and after; move: the played move object
   *  before: score before, bestUci: engine best, second: score of the engine's 2nd choice (optional)
   *  after: score after, replyPv: engine line from `next`, prevMove: the move before (to spot recaptures)
   */
  function gradeMove(o) {
    const mover = o.pos.turn, sign = mover === 'w' ? 1 : -1;
    const wcBefore = sign * winChance(o.before), wcAfter = sign * winChance(o.after);
    const loss = Math.max(0, wcBefore - wcAfter);
    const uci = o.pos.uci(o.move);
    const recapture = !!(o.prevMove && o.prevMove.captured && o.move.to === o.prevMove.to);
    const extra = { wcBefore, wcAfter, sacrifice: false, onlyMove: false };
    if (!recapture) {
      const balBefore = materialAfter(o.pos, [], 0, mover).end;
      const balLater = materialAfter(o.next, o.replyPv || [], 3, mover).end;
      extra.sacrifice = balBefore - balLater >= 2;
      if (o.second && o.bestUci === uci && o.pos.legalMoves().length > 1) {
        const gap = wcBefore - sign * winChance(o.second);
        extra.onlyMove = gap >= 0.25 && wcAfter > -0.5;
      }
    }
    const isBook = !!o.inBook && loss < 0.1;
    return { cls: classify(loss, uci, o.bestUci, isBook, extra), loss, wcBefore, wcAfter };
  }

  function countClasses(moves, mover) {
    const c = {};
    for (const k of CLASSES) c[k] = 0;
    for (const m of moves) if (m.cls && (!mover || m.mover === mover)) c[m.cls]++;
    return c;
  }

  function phaseOf(pos, ply) {
    const pm = pos.pieceMaterial();
    if (pm <= 20) return 'endgame';
    if (ply < 20 && pm >= 50) return 'opening';
    return 'middlegame';
  }

  /* Material balance for `color` after walking a UCI line from pos. */
  function materialAfter(pos, uciLine, plies, color) {
    let p = pos;
    const bal = (q) => { const m = q.material(); return color === 'w' ? m.w - m.b : m.b - m.w; };
    let last = bal(p);
    for (const u of (uciLine || []).slice(0, plies)) {
      const m = p.parseUCI(u);
      if (!m) break;
      p = p._apply(m);
      last = bal(p);
    }
    return { end: last };
  }

  /*
   * Grade every move of a game.
   * evals[i], best[i], pv[i] describe position i (before move i). positions has length n+1.
   */
  function gradeGame(positions, moves, evals, best, pv, userColor, second) {
    const opening = Openings.identify(positions, moves);
    const out = [];
    for (let i = 0; i < moves.length; i++) {
      const pos = positions[i], next = positions[i + 1];
      const mover = pos.turn;
      const before = evals[i], after = evals[i + 1];
      if (!before || !after) { out.push({ ply: i, san: moves[i].san, cls: null }); continue; }
      const move = moves[i].move || pos.parseUCI(moves[i].uci);
      const prevMove = i > 0 ? (moves[i - 1].move || positions[i - 1].parseUCI(moves[i - 1].uci)) : null;
      // Book lines include traps and dubious gambits, so gradeMove still grades a book move Stockfish dislikes.
      const { cls, loss } = gradeMove({
        pos, next, move, prevMove, before, after, bestUci: best[i], second: second ? second[i] : null,
        replyPv: pv[i + 1], inBook: i < opening.bookPly,
      });
      const entry = {
        ply: i, san: moves[i].san, uci: moves[i].uci, mover, cls, loss: +loss.toFixed(3),
        accuracy: +moveAccuracy(loss * 50).toFixed(1), // win% = 50 + 50 * chance, so the win% drop is loss * 50
        bestUci: best[i] || null,
        bestSan: best[i] ? (Core.pvToSan(pos, [best[i]])[0] || null) : null,
        bestLine: pv[i] ? Core.pvToSan(pos, pv[i], 6) : [],
        replyLine: pv[i + 1] ? Core.pvToSan(next, pv[i + 1], 6) : [],
        phase: phaseOf(pos, i),
        themes: [],
      };
      if (BAD.includes(cls)) entry.themes = themesFor(entry, pos, next, before, after, pv[i], pv[i + 1], opening, i);
      out.push(entry);
    }
    const habits = userColor ? habitsFor(positions, moves, userColor) : [];
    const acc = (c) => {
      const xs = out.filter((m) => m.mover === c && m.cls);
      return xs.length ? +(xs.reduce((s, m) => s + m.accuracy, 0) / xs.length).toFixed(1) : null;
    };
    return { moves: out, opening, habits, accuracy: { w: acc('w'), b: acc('b') } };
  }

  function themesFor(entry, pos, next, before, after, bestPv, replyPv, opening, ply) {
    const t = [];
    const mover = pos.turn;
    const sign = mover === 'w' ? 1 : -1;
    const bestMate = before.mate !== undefined && before.mate !== null && sign * before.mate > 0;
    const afterMate = after.mate !== undefined && after.mate !== null;
    if (bestMate && !(afterMate && sign * after.mate > 0)) t.push('missed-mate');
    if (afterMate && sign * after.mate < 0) t.push('allowed-mate');

    if (!t.length) {
      const now = materialAfter(next, [], 0, mover).end;
      const afterReply = materialAfter(next, replyPv, 4, mover);
      const lost = now - afterReply.end;
      const reply = replyPv && replyPv[0] ? next.parseUCI(replyPv[0]) : null;
      if (lost >= 2) {
        if (reply && reply.captured && Core.sqName(reply.to) === entry.uci.slice(2, 4)) t.push('hung-piece');
        else t.push('lost-material');
      }
      const start = materialAfter(pos, [], 0, mover).end;
      // Lines are cut so they end after the opponent's recapture (best line) or our recapture (reply line).
      const viaBest = materialAfter(pos, bestPv, 4, mover).end;
      const viaPlayed = materialAfter(next, replyPv, 4, mover).end;
      if (viaBest - start >= 2 && viaBest - viaPlayed >= 2 && !t.includes('lost-material') && !t.includes('hung-piece')) t.push('missed-win');
    }
    if (entry.phase === 'opening' && (ply <= opening.bookPly + 4)) t.push('opening-slip');
    if (entry.phase === 'endgame' && !t.length) t.push('endgame-slip');
    if (!t.length) t.push('positional');
    return t;
  }

  function habitsFor(positions, moves, color) {
    const habits = [];
    let castledAt = null, queenAt = null, ownMoves = 0;
    for (let i = 0; i < moves.length; i++) {
      if (positions[i].turn !== color) continue;
      ownMoves++;
      const m = moves[i].move || positions[i].parseUCI(moves[i].uci);
      if (!m) continue;
      if (m.castle && castledAt === null) castledAt = ownMoves;
      if (Core.typeOf(m.piece) === 'q' && queenAt === null) queenAt = ownMoves;
    }
    if (queenAt !== null && queenAt <= 4) habits.push('early-queen');
    if (ownMoves >= 14 && (castledAt === null || castledAt > 12)) {
      const k = positions[positions.length - 1].kingSquare(color);
      const homeRank = color === 'w' ? 0 : 7;
      if (castledAt !== null || (k >> 3) === homeRank) habits.push('late-castle');
    }
    return habits;
  }

  /* User's result from the game record. */
  function userResult(g) {
    if (!g.result || g.result === '*') return null;
    if (g.result === '1/2-1/2') return 'draw';
    const whiteWon = g.result === '1-0';
    return (whiteWon === (g.userColor === 'w')) ? 'win' : 'loss';
  }

  /* Library-wide statistics over analysed games. */
  function aggregate(games) {
    const analysed = games.filter((g) => g.analysis && g.analysis.moves);
    const mistakes = [];
    const themeCount = {}, phaseCount = { opening: 0, middlegame: 0, endgame: 0 }, clsCount = { inaccuracy: 0, mistake: 0, blunder: 0 };
    const habitCount = {};
    const openings = new Map();
    const responses = new Map();
    let accSum = 0, accN = 0;

    for (const g of analysed) {
      const a = g.analysis;
      const uc = g.userColor;
      const r = Core.replay(g.sans);
      const acc = a.accuracy && a.accuracy[uc];
      if (acc !== null && acc !== undefined) { accSum += acc; accN++; }
      for (const h of a.habits || []) habitCount[h] = (habitCount[h] || 0) + 1;

      const oname = (a.opening && a.opening.name) || 'Unknown';
      const okey = oname + '|' + uc;
      if (!openings.has(okey)) openings.set(okey, { name: oname, color: uc, games: 0, win: 0, draw: 0, loss: 0, bookPlySum: 0, accSum: 0, accN: 0, exits: new Map(), gameIds: [] });
      const o = openings.get(okey);
      o.games++; o.gameIds.push(g.id);
      const res = userResult(g);
      if (res) o[res]++;
      o.bookPlySum += (a.opening && a.opening.bookPly) || 0;
      if (acc !== null && acc !== undefined) { o.accSum += acc; o.accN++; }
      const ex = a.opening && a.opening.exit;
      if (ex && ex.mover === uc && ex.played) {
        const k = ex.ply + ':' + ex.played;
        const e = o.exits.get(k) || { ply: ex.ply, played: ex.played, book: ex.bookMoves.map((b) => b.san), fen: ex.fen, count: 0 };
        e.count++;
        o.exits.set(k, e);
      }

      for (const m of a.moves) {
        if (m.mover !== uc) {
          // Opponent move: record how the user answered it.
          const replyIdx = m.ply + 1;
          const reply = a.moves[replyIdx];
          if (!reply || replyIdx > 30) continue;
          const keyBefore = r.positions[m.ply] ? r.positions[m.ply].key() : null;
          if (!keyBefore) continue;
          const rk = keyBefore + '|' + m.san;
          const ent = responses.get(rk) || {
            fenBefore: r.positions[m.ply].toFEN(), theirMove: m.san, ply: m.ply, color: uc,
            fenAfter: r.positions[replyIdx].toFEN(), opening: oname, count: 0, replies: new Map(),
            book: Openings.bookMoves(r.positions[replyIdx].key()).map((b) => b.san), engine: reply.bestSan,
          };
          ent.count++;
          if (!ent.engine && reply.bestSan) ent.engine = reply.bestSan;
          const rr = ent.replies.get(reply.san) || { san: reply.san, count: 0, bad: 0, cls: {} };
          rr.count++;
          if (BAD.includes(reply.cls)) rr.bad++;
          rr.cls[reply.cls] = (rr.cls[reply.cls] || 0) + 1;
          ent.replies.set(reply.san, rr);
          responses.set(rk, ent);
          continue;
        }
        if (!BAD.includes(m.cls)) continue;
        clsCount[m.cls]++;
        phaseCount[m.phase] = (phaseCount[m.phase] || 0) + 1;
        for (const t of m.themes) themeCount[t] = (themeCount[t] || 0) + 1;
        const pos = r.positions[m.ply];
        mistakes.push({
          gameId: g.id, date: g.startedAt, ply: m.ply, moveNo: Math.floor(m.ply / 2) + 1, color: uc,
          fen: pos.toFEN(), key: pos.key(), san: m.san, bestSan: m.bestSan, bestUci: m.bestUci,
          bestLine: m.bestLine, replyLine: m.replyLine, cls: m.cls, loss: m.loss, themes: m.themes,
          phase: m.phase, opening: oname,
        });
      }
    }

    const byKey = new Map();
    for (const m of mistakes) {
      const e = byKey.get(m.key) || { key: m.key, fen: m.fen, items: [] };
      e.items.push(m);
      byKey.set(m.key, e);
    }
    const repeats = [...byKey.values()].filter((e) => e.items.length > 1).sort((a, b) => b.items.length - a.items.length);

    const openingList = [...openings.values()].map((o) => ({
      name: o.name, color: o.color, games: o.games, win: o.win, draw: o.draw, loss: o.loss,
      avgBookPly: o.games ? o.bookPlySum / o.games : 0,
      accuracy: o.accN ? o.accSum / o.accN : null,
      exits: [...o.exits.values()].sort((a, b) => b.count - a.count),
      gameIds: o.gameIds,
    })).sort((a, b) => b.games - a.games);

    const responseList = [...responses.values()].map((e) => {
      const replies = [...e.replies.values()].sort((a, b) => b.count - a.count);
      return Object.assign({}, e, { replies, usual: replies[0] });
    }).sort((a, b) => b.count - a.count || a.ply - b.ply);

    const themes = Object.entries(themeCount).map(([id, count]) => ({ id, count, label: THEMES[id].label, tip: THEMES[id].tip }))
      .concat(Object.entries(habitCount).map(([id, count]) => ({ id, count, habit: true, label: THEMES[id].label, tip: THEMES[id].tip })))
      .sort((a, b) => b.count - a.count);

    return {
      games: analysed.length,
      accuracy: accN ? accSum / accN : null,
      cls: clsCount, phases: phaseCount, themes, mistakes: mistakes.sort((a, b) => (b.date || 0) - (a.date || 0) || b.loss - a.loss),
      repeats, openings: openingList, responses: responseList,
    };
  }

  const api = { CLASSES, BAD, LABELS, THEMES, scoreToCp, winChance, moveAccuracy, classify, gradeMove, countClasses, phaseOf, gradeGame, aggregate, userResult };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Analysis = api;
})(typeof self !== 'undefined' ? self : globalThis);
