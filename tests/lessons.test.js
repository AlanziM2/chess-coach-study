const test = require('node:test');
const assert = require('node:assert');
const Core = require('../lib/chess.js');
globalThis.ChessCore = Core;
const Openings = require('../lib/openings.js');
globalThis.Openings = Openings;
const Analysis = require('../lib/analysis.js');
const Words = require('../lib/words.js');

test('every lesson is legal and ends in a sensible place', () => {
  for (const l of Openings.LESSONS) {
    const r = Core.replay(Openings.lessonMoves(l));
    assert.strictEqual(r.error, null, l.title + ' ' + JSON.stringify(r.error));
    assert.ok(['w', 'b'].includes(l.side), l.title);
    assert.ok(Openings.findLine(l.title).moves.length > 3);
  }
});

test('plain English moves', () => {
  const p = Core.Position.start();
  assert.strictEqual(Words.short(p, 'Nf3'), 'knight to f3');
  assert.strictEqual(Words.sentence(p, 'e4'), "White's e-pawn moves two squares to e4.");
  const r = Core.replay('e4 d5'.split(' '));
  assert.strictEqual(Words.short(r.positions[2], 'exd5'), 'pawn takes pawn on d5');
  assert.strictEqual(Words.sentence(r.positions[2], 'exd5', 'You'), 'Your pawn takes the pawn on d5.');
  const c = Core.replay('e4 e5 Nf3 Nc6 Bc4 Bc5'.split(' ')).positions[6];
  assert.strictEqual(Words.sentence(c, 'O-O', 'You'), 'You castle kingside: the king gets safe and the rook joins in.');
  const m = Core.replay('f3 e5 g4'.split(' ')).positions[3];
  assert.strictEqual(Words.short(m, 'Qh4#'), 'queen to h4, checkmate');
});

test('grades: okay, good, best, great, brilliant', () => {
  assert.strictEqual(Analysis.classify(0.07, 'a', 'b', false), 'okay');
  assert.strictEqual(Analysis.classify(0.03, 'a', 'b', false), 'good');
  assert.strictEqual(Analysis.classify(0.0, 'a', 'a', false), 'best');
  assert.strictEqual(Analysis.classify(0.0, 'a', 'a', false, { onlyMove: true, wcBefore: 0, wcAfter: 0 }), 'great');
  assert.strictEqual(Analysis.classify(0.0, 'a', 'a', false, { sacrifice: true, wcBefore: 0.2, wcAfter: 0.3 }), 'brilliant');
  // A "sacrifice" when already completely winning is just best.
  assert.strictEqual(Analysis.classify(0.0, 'a', 'a', false, { sacrifice: true, wcBefore: 0.95, wcAfter: 0.95 }), 'best');
});

test('gradeMove spots a sound queen sacrifice as brilliant', () => {
  // Legal's mate pattern: 1.e4 e5 2.Nf3 d6 3.Bc4 Bg4 4.Nc3 g6 5.Nxe5! Bxd1 6.Bxf7+ Ke7 7.Nd5#
  const r = Core.replay('e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6'.split(' '));
  const pos = r.positions[8];
  const move = pos.parseSAN('Nxe5');
  const next = pos.play(move);
  const g = Analysis.gradeMove({
    pos, next, move, prevMove: r.moves[7].move, before: { cp: 150 }, after: { cp: 160 },
    bestUci: 'f3e5', second: { cp: 40 }, replyPv: ['g4d1', 'c4f7', 'e8e7'], inBook: false,
  });
  assert.strictEqual(g.cls, 'brilliant');
});

test('gradeMove: only move is great, but a plain recapture is not', () => {
  const r = Core.replay('e4 d5 exd5 Qxd5'.split(' '));
  const pos = r.positions[3];
  const move = pos.parseSAN('Qxd5');
  const g = Analysis.gradeMove({ pos, next: pos.play(move), move, prevMove: r.moves[2].move,
    before: { cp: -30 }, after: { cp: -30 }, bestUci: 'd8d5', second: { cp: -400 }, replyPv: [] });
  assert.strictEqual(g.cls, 'best');
});
