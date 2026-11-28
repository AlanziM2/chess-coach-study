/* Plain-English descriptions of chess moves, for players who don't read notation yet. */
(function (root) {
  'use strict';
  const Core = root.ChessCore || (typeof require !== 'undefined' ? require('./chess.js') : null);
  const NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
  const VERB = { p: 'moves to', n: 'jumps to', b: 'slides to', r: 'moves to', q: 'moves to', k: 'steps to' };

  function suffix(pos, m) {
    const next = pos.play(m);
    if (next.isCheckmate()) return ', checkmate';
    if (next.inCheck()) return ', check';
    return '';
  }

  /* Short form: "knight to f3", "pawn takes knight on d5", "castle kingside". */
  function short(pos, m) {
    if (typeof m === 'string') m = pos.parseSAN(m) || pos.parseUCI(m);
    if (!m) return '';
    let s;
    const t = Core.typeOf(m.piece), sq = Core.sqName(m.to);
    if (m.castle) s = m.castle === 'K' ? 'castle kingside' : 'castle queenside';
    else if (m.captured) s = `${NAME[t]} takes ${NAME[Core.typeOf(m.captured)]} on ${sq}`;
    else s = `${NAME[t]} to ${sq}`;
    if (m.promo) s += `, becomes a ${NAME[m.promo]}`;
    return s + suffix(pos, m);
  }

  /*
   * Full sentence. who: 'White' | 'Black' | 'You' | 'They'.
   *   "White's knight jumps to f3."  "You castle kingside: your king is safe."
   */
  function sentence(pos, m, who) {
    if (typeof m === 'string') m = pos.parseSAN(m) || pos.parseUCI(m);
    if (!m) return '';
    who = who || (pos.turn === 'w' ? 'White' : 'Black');
    const plural = who === 'You' || who === 'They';
    const poss = who === 'You' ? 'Your' : who === 'They' ? 'Their' : who + "'s";
    const t = Core.typeOf(m.piece), sq = Core.sqName(m.to);
    let s;
    if (m.castle) {
      s = `${who} castle${plural ? '' : 's'} ${m.castle === 'K' ? 'kingside' : 'queenside'}: the king gets safe and the rook joins in`;
    } else if (m.captured) {
      s = `${poss} ${NAME[t]} takes the ${NAME[Core.typeOf(m.captured)]} on ${sq}`;
    } else if (t === 'p' && Math.abs(m.to - m.from) === 16) {
      s = `${poss} ${Core.sqName(m.from)[0]}-pawn moves two squares to ${sq}`;
    } else {
      s = `${poss} ${NAME[t]} ${VERB[t]} ${sq}`;
    }
    if (m.promo) s += ` and becomes a ${NAME[m.promo]}`;
    const sfx = suffix(pos, m);
    return s + (sfx === ', checkmate' ? '. Checkmate!' : sfx === ', check' ? '. Check!' : '.');
  }

  const api = { short, sentence, NAME };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Words = api;
})(typeof self !== 'undefined' ? self : globalThis);
