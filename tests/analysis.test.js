const test = require('node:test');
const assert = require('node:assert');
const Core = require('../lib/chess.js');
globalThis.ChessCore = Core;
const Openings = require('../lib/openings.js');
globalThis.Openings = Openings;
const Analysis = require('../lib/analysis.js');

test('every book line is legal', () => {
  const book = Openings.build();
  assert.deepStrictEqual(book.errors, []);
  assert.ok(book.lines.length > 100);
});

test('identifies the Fried Liver and where the game left book', () => {
  const sans = 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+'.split(' ');
  const r = Core.replay(sans);
  const id = Openings.identify(r.positions, r.moves);
  assert.strictEqual(id.name, 'Two Knights: Fried Liver Attack');
  assert.strictEqual(id.bookPly, 11);
  assert.strictEqual(id.exit, null, 'running off the end of a line is not a deviation');
});

test('reports a real deviation from the book', () => {
  const r = Core.replay('e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 h6'.split(' '));
  const id = Openings.identify(r.positions, r.moves);
  assert.strictEqual(id.exit.ply, 7);
  assert.strictEqual(id.exit.played, 'h6');
  assert.strictEqual(id.exit.mover, 'b');
  assert.deepStrictEqual(id.exit.bookMoves.map((b) => b.san).sort(), ['Bc5', 'd5']);
});

test('transpositions reach the same book node', () => {
  const a = Core.replay('d4 Nf6 c4 e6 Nc3 Bb4'.split(' ')).positions.at(-1).key();
  const b = Core.replay('c4 e6 Nc3 Nf6 d4 Bb4'.split(' ')).positions.at(-1).key();
  assert.strictEqual(a, b);
  assert.strictEqual(Openings.labelFor(a), 'Nimzo-Indian Defense');
});

test('book replies list includes named continuations', () => {
  const key = Core.replay(['e4']).positions[1].key();
  const sans = Openings.bookMoves(key).map((m) => m.san);
  for (const s of ['e5', 'c5', 'e6', 'c6', 'd5']) assert.ok(sans.includes(s), s);
});

test('grades a hung queen as a blunder with the hung-piece theme', () => {
  const sans = ['e4', 'd5', 'Qg4', 'Bxg4'];
  const r = Core.replay(sans);
  const evals = [{ cp: 30 }, { cp: 60 }, { cp: 20 }, { cp: -950 }, { cp: -940 }];
  const best = ['e2e4', 'e4d5', 'e4d5', 'c8g4', null];
  const pv = [['e2e4'], ['e4d5'], ['e4d5', 'd8d5'], ['c8g4', 'g1f3'], []];
  const g = Analysis.gradeGame(r.positions, r.moves, evals, best, pv, 'w');
  const q = g.moves[2];
  assert.strictEqual(q.cls, 'blunder');
  assert.ok(q.themes.includes('hung-piece'), q.themes.join());
  assert.strictEqual(q.bestSan, 'exd5');
  assert.ok(g.accuracy.w < g.accuracy.b);
});

test('missed free material is tagged missed-win', () => {
  // White can take a loose rook on a8 with the bishop; plays h3 instead.
  const fen = 'r3k3/8/8/8/8/8/6BP/4K3 w - - 0 1';
  const pos = Core.Position.fromFEN(fen);
  const r = Core.replay(['h3'], fen);
  const evals = [{ cp: 900 }, { cp: 300 }];
  const g = Analysis.gradeGame(r.positions, r.moves, evals, ['g2a8', null], [['g2a8', 'e8d7'], ['a8a2']], 'w');
  assert.ok(pos);
  assert.strictEqual(g.moves[0].cls, 'blunder');
  assert.ok(g.moves[0].themes.includes('missed-win'), g.moves[0].themes.join());
});

test('mate themes', () => {
  const r = Core.replay(['f3', 'e5', 'g4']);
  const evals = [{ cp: 20 }, { cp: -40 }, { cp: -60 }, { mate: -1 }];
  const g = Analysis.gradeGame(r.positions, r.moves, evals, ['e2e4', 'e7e5', 'e2e4', 'd8h4'], [[], [], [], ['d8h4']], 'w');
  assert.ok(g.moves[2].themes.includes('allowed-mate'));
});

test('aggregate counts themes, openings and responses', () => {
  const sans = ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#'];
  const r = Core.replay(sans);
  const evals = [{ cp: 30 }, { cp: 30 }, { cp: 30 }, { cp: 30 }, { cp: 30 }, { cp: 40 }, { mate: 1 }, { mate: 0 }];
  // Black is the user here and blunders with ...Nf6.
  evals[6] = { mate: 1 }; evals[5] = { cp: 40 };
  const best = ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g7g6', 'h5f7', null];
  const pv = [[], [], [], [], [], ['g7g6'], ['h5f7'], []];
  const graded = Analysis.gradeGame(r.positions, r.moves, evals, best, pv, 'b');
  const game = { id: 'g1', sans, userColor: 'b', result: '1-0', startedAt: 1, analysis: graded };
  const agg = Analysis.aggregate([game, Object.assign({}, game, { id: 'g2', startedAt: 2 })]);
  assert.strictEqual(agg.games, 2);
  assert.strictEqual(agg.cls.blunder, 2);
  assert.ok(agg.themes.find((t) => t.id === 'allowed-mate').count === 2);
  assert.strictEqual(agg.repeats.length, 1);
  assert.strictEqual(agg.openings[0].loss, 2);
  const resp = agg.responses.find((x) => x.theirMove === 'Bc4');
  assert.strictEqual(resp.usual.san, 'Nf6');
  assert.strictEqual(resp.usual.bad, 2);
  assert.strictEqual(resp.engine, 'g6');
});
