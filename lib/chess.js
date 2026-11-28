/*
 * Chess rules core: FEN, legal moves, SAN/UCI parsing and printing.
 * Squares are 0..63 with a1 = 0, h1 = 7, a8 = 56. Pieces are FEN letters
 * (uppercase white, lowercase black). Positions are immutable: play() returns a new one.
 */
(function (root) {
  'use strict';

  const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const FILES = 'abcdefgh';
  const KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
  const KING = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  const ROOK_DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const BISHOP_DIRS = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  const FIGURINES = { '♔': 'K', '♕': 'Q', '♖': 'R', '♗': 'B', '♘': 'N', '♙': '',
                      '♚': 'K', '♛': 'Q', '♜': 'R', '♝': 'B', '♞': 'N', '♟': '' };

  const sqName = (s) => FILES[s & 7] + ((s >> 3) + 1);
  const sqIndex = (n) => (n.charCodeAt(1) - 49) * 8 + (n.charCodeAt(0) - 97);
  const colorOf = (p) => (p ? (p === p.toUpperCase() ? 'w' : 'b') : null);
  const typeOf = (p) => (p ? p.toLowerCase() : null);
  const onBoard = (f, r) => f >= 0 && f < 8 && r >= 0 && r < 8;

  class Position {
    constructor() {
      this.board = new Array(64).fill(null);
      this.turn = 'w';
      this.castling = { K: false, Q: false, k: false, q: false };
      this.ep = -1;
      this.halfmove = 0;
      this.fullmove = 1;
    }

    static start() { return Position.fromFEN(START_FEN); }

    static fromFEN(fen) {
      const parts = String(fen).trim().split(/\s+/);
      if (parts.length < 2) throw new Error('Bad FEN: ' + fen);
      const pos = new Position();
      const rows = parts[0].split('/');
      if (rows.length !== 8) throw new Error('Bad FEN board: ' + fen);
      for (let i = 0; i < 8; i++) {
        const rank = 7 - i;
        let file = 0;
        for (const ch of rows[i]) {
          if (/[1-8]/.test(ch)) file += +ch;
          else if (/[pnbrqkPNBRQK]/.test(ch)) { pos.board[rank * 8 + file] = ch; file++; }
          else throw new Error('Bad FEN char: ' + ch);
        }
        if (file !== 8) throw new Error('Bad FEN row: ' + rows[i]);
      }
      pos.turn = parts[1] === 'b' ? 'b' : 'w';
      const c = parts[2] || '-';
      pos.castling = { K: c.includes('K'), Q: c.includes('Q'), k: c.includes('k'), q: c.includes('q') };
      pos.ep = parts[3] && parts[3] !== '-' ? sqIndex(parts[3]) : -1;
      pos.halfmove = parseInt(parts[4] || '0', 10) || 0;
      pos.fullmove = parseInt(parts[5] || '1', 10) || 1;
      pos._sanitizeCastling();
      return pos;
    }

    /* Build a position from a bare piece map (e.g. read off a web board). */
    static fromPieces(pieces, turn) {
      const pos = new Position();
      for (const [sq, p] of Object.entries(pieces)) pos.board[+sq] = p;
      pos.turn = turn || 'w';
      pos.castling = { K: true, Q: true, k: true, q: true };
      pos._sanitizeCastling();
      return pos;
    }

    _sanitizeCastling() {
      const b = this.board;
      if (b[4] !== 'K') { this.castling.K = false; this.castling.Q = false; }
      if (b[60] !== 'k') { this.castling.k = false; this.castling.q = false; }
      if (b[7] !== 'R') this.castling.K = false;
      if (b[0] !== 'R') this.castling.Q = false;
      if (b[63] !== 'r') this.castling.k = false;
      if (b[56] !== 'r') this.castling.q = false;
    }

    clone() {
      const p = new Position();
      p.board = this.board.slice();
      p.turn = this.turn;
      p.castling = Object.assign({}, this.castling);
      p.ep = this.ep;
      p.halfmove = this.halfmove;
      p.fullmove = this.fullmove;
      return p;
    }

    boardFEN() {
      let out = '';
      for (let rank = 7; rank >= 0; rank--) {
        let empty = 0;
        for (let file = 0; file < 8; file++) {
          const p = this.board[rank * 8 + file];
          if (!p) { empty++; continue; }
          if (empty) { out += empty; empty = 0; }
          out += p;
        }
        if (empty) out += empty;
        if (rank) out += '/';
      }
      return out;
    }

    castlingString() {
      const c = this.castling;
      const s = (c.K ? 'K' : '') + (c.Q ? 'Q' : '') + (c.k ? 'k' : '') + (c.q ? 'q' : '');
      return s || '-';
    }

    /* En passant square only if a legal en passant capture exists (keeps keys canonical). */
    _realEp() {
      if (this.ep < 0) return -1;
      return this.legalMoves().some((m) => m.ep) ? this.ep : -1;
    }

    toFEN() {
      const ep = this._realEp();
      return [this.boardFEN(), this.turn, this.castlingString(), ep >= 0 ? sqName(ep) : '-',
        this.halfmove, this.fullmove].join(' ');
    }

    /* Position identity without move counters: same key = same position. */
    key() {
      const ep = this._realEp();
      return [this.boardFEN(), this.turn, this.castlingString(), ep >= 0 ? sqName(ep) : '-'].join(' ');
    }

    kingSquare(color) {
      const k = color === 'w' ? 'K' : 'k';
      return this.board.indexOf(k);
    }

    isAttacked(sq, by) {
      const b = this.board;
      const f = sq & 7, r = sq >> 3;
      // Pawns
      const pr = by === 'w' ? r - 1 : r + 1;
      const pawn = by === 'w' ? 'P' : 'p';
      for (const df of [-1, 1]) {
        if (onBoard(f + df, pr) && b[pr * 8 + f + df] === pawn) return true;
      }
      const knight = by === 'w' ? 'N' : 'n';
      for (const [df, dr] of KNIGHT) {
        if (onBoard(f + df, r + dr) && b[(r + dr) * 8 + f + df] === knight) return true;
      }
      const king = by === 'w' ? 'K' : 'k';
      for (const [df, dr] of KING) {
        if (onBoard(f + df, r + dr) && b[(r + dr) * 8 + f + df] === king) return true;
      }
      const slide = (dirs, kinds) => {
        for (const [df, dr] of dirs) {
          let nf = f + df, nr = r + dr;
          while (onBoard(nf, nr)) {
            const p = b[nr * 8 + nf];
            if (p) {
              if (colorOf(p) === by && kinds.includes(typeOf(p))) return true;
              break;
            }
            nf += df; nr += dr;
          }
        }
        return false;
      };
      return slide(ROOK_DIRS, 'rq') || slide(BISHOP_DIRS, 'bq');
    }

    inCheck(color) {
      const c = color || this.turn;
      const k = this.kingSquare(c);
      return k >= 0 && this.isAttacked(k, c === 'w' ? 'b' : 'w');
    }

    pseudoMoves() {
      const moves = [];
      const b = this.board, us = this.turn, them = us === 'w' ? 'b' : 'w';
      const add = (from, to, extra) => {
        const m = { from, to, piece: b[from], captured: b[to] || null };
        if (extra) Object.assign(m, extra);
        moves.push(m);
      };
      for (let from = 0; from < 64; from++) {
        const p = b[from];
        if (!p || colorOf(p) !== us) continue;
        const t = typeOf(p), f = from & 7, r = from >> 3;
        if (t === 'p') {
          const dir = us === 'w' ? 1 : -1;
          const startRank = us === 'w' ? 1 : 6, lastRank = us === 'w' ? 7 : 0;
          const pushPawn = (to, extra) => {
            if ((to >> 3) === lastRank) {
              for (const promo of ['q', 'r', 'b', 'n']) add(from, to, Object.assign({ promo }, extra));
            } else add(from, to, extra);
          };
          const one = from + dir * 8;
          if (onBoard(f, r + dir) && !b[one]) {
            pushPawn(one);
            const two = from + dir * 16;
            if (r === startRank && !b[two]) add(from, two, { double: true });
          }
          for (const df of [-1, 1]) {
            if (!onBoard(f + df, r + dir)) continue;
            const to = (r + dir) * 8 + f + df;
            if (b[to] && colorOf(b[to]) === them) pushPawn(to);
            else if (to === this.ep) add(from, to, { ep: true, captured: us === 'w' ? 'p' : 'P' });
          }
        } else if (t === 'n' || t === 'k') {
          for (const [df, dr] of (t === 'n' ? KNIGHT : KING)) {
            if (!onBoard(f + df, r + dr)) continue;
            const to = (r + dr) * 8 + f + df;
            if (!b[to] || colorOf(b[to]) === them) add(from, to);
          }
          if (t === 'k') this._castleMoves(add);
        } else {
          const dirs = t === 'r' ? ROOK_DIRS : t === 'b' ? BISHOP_DIRS : ROOK_DIRS.concat(BISHOP_DIRS);
          for (const [df, dr] of dirs) {
            let nf = f + df, nr = r + dr;
            while (onBoard(nf, nr)) {
              const to = nr * 8 + nf;
              if (b[to]) { if (colorOf(b[to]) === them) add(from, to); break; }
              add(from, to);
              nf += df; nr += dr;
            }
          }
        }
      }
      return moves;
    }

    _castleMoves(add) {
      const b = this.board, us = this.turn, them = us === 'w' ? 'b' : 'w';
      const home = us === 'w' ? 4 : 60;
      if (b[home] !== (us === 'w' ? 'K' : 'k') || this.isAttacked(home, them)) return;
      const kSide = us === 'w' ? this.castling.K : this.castling.k;
      const qSide = us === 'w' ? this.castling.Q : this.castling.q;
      if (kSide && !b[home + 1] && !b[home + 2] &&
          !this.isAttacked(home + 1, them) && !this.isAttacked(home + 2, them)) {
        add(home, home + 2, { castle: 'K' });
      }
      if (qSide && !b[home - 1] && !b[home - 2] && !b[home - 3] &&
          !this.isAttacked(home - 1, them) && !this.isAttacked(home - 2, them)) {
        add(home, home - 2, { castle: 'Q' });
      }
    }

    legalMoves() {
      if (this._legal) return this._legal;
      const us = this.turn;
      this._legal = this.pseudoMoves().filter((m) => !this._apply(m).inCheck(us));
      return this._legal;
    }

    _apply(m) {
      const n = this.clone();
      const b = n.board, us = this.turn;
      b[m.to] = m.promo ? (us === 'w' ? m.promo.toUpperCase() : m.promo) : b[m.from];
      b[m.from] = null;
      if (m.ep) b[m.to + (us === 'w' ? -8 : 8)] = null;
      if (m.castle) {
        const rookFrom = m.castle === 'K' ? m.from + 3 : m.from - 4;
        const rookTo = m.castle === 'K' ? m.from + 1 : m.from - 1;
        b[rookTo] = b[rookFrom];
        b[rookFrom] = null;
      }
      n.ep = m.double ? (m.from + m.to) / 2 : -1;
      n.halfmove = (typeOf(m.piece) === 'p' || m.captured) ? 0 : this.halfmove + 1;
      if (us === 'b') n.fullmove = this.fullmove + 1;
      n.turn = us === 'w' ? 'b' : 'w';
      n._sanitizeCastling();
      delete n._legal;
      return n;
    }

    play(move) {
      const m = typeof move === 'string' ? (this.parseSAN(move) || this.parseUCI(move)) : move;
      if (!m) throw new Error('Illegal move ' + move + ' in ' + this.toFEN());
      return this._apply(m);
    }

    isCheckmate() { return this.legalMoves().length === 0 && this.inCheck(); }
    isStalemate() { return this.legalMoves().length === 0 && !this.inCheck(); }

    san(m) {
      let s;
      if (m.castle) s = m.castle === 'K' ? 'O-O' : 'O-O-O';
      else {
        const t = typeOf(m.piece);
        if (t === 'p') {
          s = m.captured ? FILES[m.from & 7] + 'x' + sqName(m.to) : sqName(m.to);
          if (m.promo) s += '=' + m.promo.toUpperCase();
        } else {
          const rivals = this.legalMoves().filter((o) => o.to === m.to && o.from !== m.from && o.piece === m.piece);
          let dis = '';
          if (rivals.length) {
            const sameFile = rivals.some((o) => (o.from & 7) === (m.from & 7));
            const sameRank = rivals.some((o) => (o.from >> 3) === (m.from >> 3));
            if (!sameFile) dis = FILES[m.from & 7];
            else if (!sameRank) dis = String((m.from >> 3) + 1);
            else dis = sqName(m.from);
          }
          s = t.toUpperCase() + dis + (m.captured ? 'x' : '') + sqName(m.to);
        }
      }
      const next = this._apply(m);
      if (next.inCheck()) s += next.isCheckmate() ? '#' : '+';
      return s;
    }

    uci(m) { return sqName(m.from) + sqName(m.to) + (m.promo || ''); }

    parseUCI(str) {
      if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(str || '')) return null;
      const from = sqIndex(str.slice(0, 2).toLowerCase()), to = sqIndex(str.slice(2, 4).toLowerCase());
      const promo = str[4] ? str[4].toLowerCase() : undefined;
      return this.legalMoves().find((m) => m.from === from && m.to === to && (m.promo || undefined) === promo) || null;
    }

    parseSAN(str) {
      const norm = Position.normalizeSAN(str);
      if (!norm) return null;
      const moves = this.legalMoves();
      const loose = (s) => s.replace(/[+#x=]/g, '');
      const target = loose(norm);
      let hit = moves.find((m) => loose(this.san(m)) === target);
      if (hit) return hit;
      // Tolerate over-disambiguation like "Ngf3" when only one knight can go there.
      const mm = /^([NBRQK])([a-h]?[1-8]?)([a-h][1-8])$/.exec(target);
      if (mm) {
        const cands = moves.filter((m) => typeOf(m.piece) === mm[1].toLowerCase() && sqName(m.to) === mm[3] &&
          sqName(m.from).includes(mm[2]));
        if (cands.length === 1) return cands[0];
      }
      // Promotion written without "=" or pawn capture without "x".
      const pm = /^([a-h])([a-h])?([1-8])([QRBN])?$/.exec(target);
      if (pm) {
        const cands = moves.filter((m) => typeOf(m.piece) === 'p' && sqName(m.to)[1] === pm[3] &&
          (pm[2] ? (FILES[m.from & 7] === pm[1] && sqName(m.to)[0] === pm[2]) : sqName(m.to)[0] === pm[1] && !m.captured) &&
          (pm[4] ? m.promo === pm[4].toLowerCase() : !m.promo || m.promo === 'q'));
        if (cands.length === 1) return cands[0];
      }
      return null;
    }

    static normalizeSAN(str) {
      if (!str) return '';
      let s = String(str).trim();
      for (const [g, l] of Object.entries(FIGURINES)) s = s.split(g).join(l);
      s = s.replace(/^\d+\.(\.\.)?\s*/, '').replace(/[!?]+$/, '').replace(/\s+/g, '');
      s = s.replace(/0-0-0/g, 'O-O-O').replace(/0-0/g, 'O-O').replace(/e\.p\.?$/, '');
      return s;
    }

    /* Total material per side in pawn units (kings excluded). */
    material() {
      let w = 0, bl = 0;
      for (const p of this.board) {
        if (!p) continue;
        if (colorOf(p) === 'w') w += VALUE[typeOf(p)]; else bl += VALUE[typeOf(p)];
      }
      return { w, b: bl };
    }

    /* Non-pawn material, used for game-phase detection. */
    pieceMaterial() {
      let total = 0;
      for (const p of this.board) if (p && !'pPkK'.includes(p)) total += VALUE[typeOf(p)];
      return total;
    }
  }

  /* Replay a list of SAN moves from a start FEN. Stops at the first illegal move. */
  function replay(sans, startFen) {
    let pos = startFen ? Position.fromFEN(startFen) : Position.start();
    const positions = [pos], moves = [];
    for (const raw of sans) {
      const m = pos.parseSAN(raw);
      if (!m) return { positions, moves, error: { ply: moves.length, san: raw } };
      moves.push({ san: pos.san(m), uci: pos.uci(m), move: m });
      pos = pos._apply(m);
      positions.push(pos);
    }
    return { positions, moves, error: null };
  }

  /* Turn a UCI principal variation into SAN strings from a position. */
  function pvToSan(pos, uciList, max) {
    const out = [];
    let p = pos;
    for (const u of uciList.slice(0, max || uciList.length)) {
      const m = p.parseUCI(u);
      if (!m) break;
      out.push(p.san(m));
      p = p._apply(m);
    }
    return out;
  }

  const api = { Position, START_FEN, sqName, sqIndex, colorOf, typeOf, replay, pvToSan, VALUE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ChessCore = api;
})(typeof self !== 'undefined' ? self : globalThis);
