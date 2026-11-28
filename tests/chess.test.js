const test = require('node:test');
const assert = require('node:assert');
const { Position, replay, pvToSan } = require('../lib/chess.js');

function perft(pos, depth) {
  if (depth === 0) return 1;
  const moves = pos.legalMoves();
  if (depth === 1) return moves.length;
  let n = 0;
  for (const m of moves) n += perft(pos.play(m), depth - 1);
  return n;
}

const PERFT = [
  ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', [20, 400, 8902]],
  ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]],
  ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238]],
  ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]],
  ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379]],
];

for (const [fen, counts] of PERFT) {
  test('perft ' + fen.split(' ')[0], () => {
    const pos = Position.fromFEN(fen);
    counts.forEach((c, i) => assert.strictEqual(perft(pos, i + 1), c, 'depth ' + (i + 1)));
  });
}

test('SAN round trip and replay of a real game', () => {
  const sans = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'O-O', 'Nxe4', 'd4', 'd5', 'dxe5', 'dxc4', 'e6', 'Bxe6', 'Qxd8+', 'Rxd8'];
  const r = replay(sans);
  assert.strictEqual(r.error, null);
  assert.deepStrictEqual(r.moves.map((m) => m.san), sans);
});

test('parses figurines, check marks, annotations and 0-0', () => {
  const r = replay(['e4', 'e5', '♘f3', 'Nc6!', 'Bc4?!', 'Bc5', '0-0']);
  assert.strictEqual(r.error, null);
  assert.strictEqual(r.moves[6].san, 'O-O');
});

test('disambiguation and promotion', () => {
  const pos = Position.fromFEN('4k3/1P6/8/8/8/5N2/8/1N2K3 w - - 0 1');
  const sans = pos.legalMoves().map((m) => pos.san(m));
  assert.ok(sans.includes('Nbd2') && sans.includes('Nfd2'));
  assert.ok(sans.includes('b8=Q+'));
  assert.ok(pos.parseSAN('b8Q'));
  assert.ok(pos.parseSAN('b8=N'));
});

test('checkmate detection and SAN #', () => {
  const r = replay(['f3', 'e5', 'g4', 'Qh4#']);
  assert.strictEqual(r.moves[3].san, 'Qh4#');
  assert.ok(r.positions[4].isCheckmate());
});

test('en passant only appears in key when capturable', () => {
  const a = replay(['e4']).positions[1];
  assert.ok(a.key().endsWith(' -'));
  const b = replay(['e4', 'a6', 'e5', 'd5']).positions[4];
  assert.ok(b.key().endsWith(' d6'));
});

test('pv conversion', () => {
  const pos = Position.start();
  assert.deepStrictEqual(pvToSan(pos, ['e2e4', 'e7e5', 'g1f3']), ['e4', 'e5', 'Nf3']);
});

test('illegal move reports ply', () => {
  const r = replay(['e4', 'e5', 'Ke3']);
  assert.deepStrictEqual(r.error, { ply: 2, san: 'Ke3' });
});
