/*
 * Opening book: named lines (SAN), built into a position tree keyed by position key,
 * so transpositions land on the same node.
 */
(function (root) {
  'use strict';
  const Core = root.ChessCore || (typeof require !== 'undefined' ? require('./chess.js') : null);

  // [name, moves, idea?]  The idea text is shown when drilling or browsing.
  const LINES = [
    ["King's Pawn Opening", 'e4', 'Grab the centre and open lines for the queen and king bishop.'],
    ["Queen's Pawn Opening", 'd4', 'Take the centre with a pawn the queen already protects.'],
    ['English Opening', 'c4', 'Fight for d5 from the side and keep the centre flexible.'],
    ['Zukertort Opening', 'Nf3', 'Develop first and decide on the pawn centre later.'],
    ['Réti Opening', 'Nf3 d5 c4', 'Hit the d5 pawn from the flank instead of occupying the centre.'],
    ["King's Indian Attack", 'Nf3 d5 g3', 'Fianchetto, castle, then push e4 and attack on the kingside.'],
    ["Bird's Opening", 'f4', 'Control e5 and aim for a kingside attack.'],
    ["From's Gambit", 'f4 e5', 'Black sacrifices a pawn to exploit the weakened king diagonal.'],
    ["Larsen's Opening", 'b3', 'Fianchetto the queen bishop toward the long diagonal.'],
    ['Polish Opening', 'b4'],
    ['Grob Opening', 'g4'],

    ['Open Game', 'e4 e5'],
    ["King's Knight Opening", 'e4 e5 Nf3', 'Develop with tempo by attacking e5.'],
    ['Italian Game', 'e4 e5 Nf3 Nc6 Bc4', 'Bishop eyes f7, the weakest square near the black king.'],
    ['Italian Game: Giuoco Piano', 'e4 e5 Nf3 Nc6 Bc4 Bc5', 'Both bishops aim at the opponent king; White prepares c3 and d4.'],
    ['Italian Game: Giuoco Pianissimo', 'e4 e5 Nf3 Nc6 Bc4 Bc5 d3 Nf6 c3', 'Slow build-up: castle, put a rook on e1, push d4 later.'],
    ['Italian Game: Main Line c3-d4', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4 Bb4+', 'White gets a big centre; Black must hit it before it rolls forward.'],
    ['Italian Game: Hungarian Defense', 'e4 e5 Nf3 Nc6 Bc4 Be7', 'Solid and passive: Black avoids tactics around f7.'],
    ['Evans Gambit', 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4', 'Give a pawn to gain time for c3 and d4.'],
    ['Two Knights Defense', 'e4 e5 Nf3 Nc6 Bc4 Nf6', 'Black counterattacks e4 instead of guarding f7.'],
    ['Two Knights: Modern d3', 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3', 'Quiet: protect e4 and keep the tension.'],
    ['Two Knights: Knight Attack', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5', 'White hits f7 twice. Answer with the d-pawn to d5, and when White takes, move your knight to a5.'],
    ['Two Knights: Fried Liver Attack', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7', 'A knight sacrifice on f7 drags the black king out. As Black, avoid it: when White takes on d5, move your knight to a5 instead of taking back.'],
    ['Two Knights: Main Line Na5', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6 dxc6 bxc6 Be2 h6', 'Black gives a pawn for fast development and kicks the knight.'],
    ['Two Knights: Traxler Counterattack', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 Bc5', 'Black ignores the f7 threat and counterattacks f2.'],
    ['Scholar\'s Mate Attack', 'e4 e5 Bc4 Nc6 Qh5', 'Queen and bishop both hit f7. Block with the g-pawn or the queen. Never the knight to f6.'],
    ['Wayward Queen Attack', 'e4 e5 Qh5', 'Early queen hits e5 and f7. Develop with tempo against her.'],
    ['Wayward Queen: Main Defense', 'e4 e5 Qh5 Nc6 Bc4 g6 Qf3 Nf6', 'Block the f7 threat, then develop while kicking the queen.'],
    ['Ruy Lopez', 'e4 e5 Nf3 Nc6 Bb5', 'Pressure the knight that defends e5.'],
    ['Ruy Lopez: Morphy Defense', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4', 'Black asks the bishop; White keeps the pin on the long diagonal.'],
    ['Ruy Lopez: Closed', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O', 'A long, slow game. White plays h3 and d4 and brings the knight around to the kingside.'],
    ['Ruy Lopez: Open Variation', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Nxe4', 'Black grabs e4 and gets active pieces in return for a looser position.'],
    ['Ruy Lopez: Marshall Attack', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O c3 d5', 'Black sacrifices a pawn for a strong kingside attack.'],
    ['Ruy Lopez: Exchange Variation', 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6', 'White damages Black\'s pawns and aims for a better endgame.'],
    ['Ruy Lopez: Berlin Defense', 'e4 e5 Nf3 Nc6 Bb5 Nf6', 'Counterattack e4 immediately.'],
    ['Ruy Lopez: Berlin Endgame', 'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6 Bxc6 dxc6 dxe5 Nf5 Qxd8+ Kxd8', 'Queens off early; Black has the bishop pair, White the kingside majority.'],
    ['Ruy Lopez: Steinitz Defense', 'e4 e5 Nf3 Nc6 Bb5 d6', 'Hold e5 with a pawn; solid but cramped.'],
    ['Ruy Lopez: Schliemann Gambit', 'e4 e5 Nf3 Nc6 Bb5 f5', 'Sharp counter-gambit against e4.'],
    ['Scotch Game', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4', 'Open the centre at once and free your pieces.'],
    ['Scotch Game: Classical', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5', 'Black develops with pressure on the d4 knight.'],
    ['Scotch Game: Schmidt Variation', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5', 'White gains space and kicks the knight.'],
    ['Scotch Gambit', 'e4 e5 Nf3 Nc6 d4 exd4 Bc4', 'Develop first and win the pawn back later, or attack.'],
    ['Göring Gambit', 'e4 e5 Nf3 Nc6 d4 exd4 c3', 'Offer a pawn for quick development.'],
    ['Four Knights Game', 'e4 e5 Nf3 Nc6 Nc3 Nf6', 'Symmetrical and solid development.'],
    ['Four Knights: Spanish Variation', 'e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5'],
    ['Halloween Gambit', 'e4 e5 Nf3 Nc6 Nc3 Nf6 Nxe5', 'Knight for a pawn and a big centre. Unsound but tricky.'],
    ['Ponziani Opening', 'e4 e5 Nf3 Nc6 c3', 'Prepare d4 with a pawn instead of a piece.'],
    ["Petrov's Defense", 'e4 e5 Nf3 Nf6', 'Answer the attack on e5 with an attack on e4.'],
    ["Petrov's Defense: Classical", 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4', 'Kick the knight away before taking the e4 pawn. Grabbing e4 at once is a mistake.'],
    ['Stafford Gambit', 'e4 e5 Nf3 Nf6 Nxe5 Nc6', 'A trappy pawn sacrifice. Against it, play quietly: take the knight on c6, then pawn to d3 and bishop to e2.'],
    ['Philidor Defense', 'e4 e5 Nf3 d6', 'Solid pawn support for e5; somewhat passive.'],
    ['Philidor Defense: Main Line', 'e4 e5 Nf3 d6 d4 Nf6 Nc3 Nbd7', 'Black keeps the e5 strongpoint.'],
    ['Elephant Gambit', 'e4 e5 Nf3 d5'],
    ['Latvian Gambit', 'e4 e5 Nf3 f5'],
    ['Damiano Defense', 'e4 e5 Nf3 f6', 'Weakens the king. Punish with Nxe5.'],
    ["King's Gambit", 'e4 e5 f4', 'Offer the f-pawn to open the f-file and take the centre.'],
    ["King's Gambit Accepted", 'e4 e5 f4 exf4'],
    ["King's Gambit Declined: Classical", 'e4 e5 f4 Bc5', 'The bishop stops White castling kingside easily.'],
    ['Falkbeer Countergambit', 'e4 e5 f4 d5'],
    ['Vienna Game', 'e4 e5 Nc3', 'Knight first, keeping f4 ideas available.'],
    ['Vienna Gambit', 'e4 e5 Nc3 Nf6 f4'],
    ["Bishop's Opening", 'e4 e5 Bc4'],
    ['Center Game', 'e4 e5 d4 exd4 Qxd4', 'The queen comes out early and gets chased by the black knight.'],
    ['Danish Gambit', 'e4 e5 d4 exd4 c3', 'Give pawns for development and two bishops raking the board.'],

    ['Sicilian Defense', 'e4 c5', 'Fight for d4 from the side; unbalanced, counterattacking play.'],
    ['Sicilian: Old Sicilian', 'e4 c5 Nf3 Nc6'],
    ['Sicilian: Modern Variations', 'e4 c5 Nf3 d6'],
    ['Sicilian: French Variation', 'e4 c5 Nf3 e6'],
    ['Sicilian: Open', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3', 'White trades the d-pawn for development; Black gets the half-open c-file.'],
    ['Sicilian: Najdorf', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6', 'The a-pawn move keeps the white pieces off b5 and prepares e5 or b5.'],
    ['Sicilian: Najdorf, English Attack', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3', 'Opposite castling and pawn storms.'],
    ['Sicilian: Dragon', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6', 'The g7 bishop breathes fire down the long diagonal.'],
    ['Sicilian: Dragon, Yugoslav Attack', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O Qd2 Nc6', 'White castles queenside and pushes the h-pawn. Trade off the strong black bishop with the bishop to h6.'],
    ['Sicilian: Classical', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 Nc6'],
    ['Sicilian: Scheveningen', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 e6', 'Small centre (d6 and e6), very solid.'],
    ['Sicilian: Sveshnikov', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6', 'Black accepts a hole on d5 for active pieces.'],
    ['Sicilian: Accelerated Dragon', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6'],
    ['Sicilian: Taimanov', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6'],
    ['Sicilian: Kan', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 a6'],
    ['Sicilian: Rossolimo', 'e4 c5 Nf3 Nc6 Bb5', 'Pin and possibly double the c-pawns.'],
    ['Sicilian: Moscow Variation', 'e4 c5 Nf3 d6 Bb5+'],
    ['Sicilian: Alapin', 'e4 c5 c3', 'Prepare d4 so that a pawn can recapture.'],
    ['Sicilian: Alapin Main Line', 'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3'],
    ['Sicilian: Closed', 'e4 c5 Nc3'],
    ['Sicilian: Grand Prix Attack', 'e4 c5 Nc3 Nc6 f4', 'Kingside attack by pushing the f-pawn.'],
    ['Sicilian: Smith-Morra Gambit', 'e4 c5 d4 cxd4 c3', 'A pawn for fast development and open files.'],

    ['French Defense', 'e4 e6', 'Solid chain d5-e6; the light-squared bishop is the problem piece.'],
    ['French: Paulsen Variation', 'e4 e6 d4 d5 Nc3'],
    ['French: Advance Variation', 'e4 e6 d4 d5 e5', 'White gains space. Black hits the pawn chain with c5 and f6.'],
    ['French: Advance, Main Line', 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3', 'Black piles up on d4, often with the queen on b6.'],
    ['French: Exchange Variation', 'e4 e6 d4 d5 exd5 exd5', 'Symmetrical and calm.'],
    ['French: Tarrasch', 'e4 e6 d4 d5 Nd2', 'The knight on d2 avoids the bishop pin from b4.'],
    ['French: Winawer', 'e4 e6 d4 d5 Nc3 Bb4', 'Pin and trade on c3 to damage White\'s pawns.'],
    ['French: Classical', 'e4 e6 d4 d5 Nc3 Nf6'],
    ['French: Rubinstein', 'e4 e6 d4 d5 Nc3 dxe4', 'Release the tension for solid, simple development.'],

    ['Caro-Kann Defense', 'e4 c6', 'Support d5 with a pawn and keep the light bishop free.'],
    ['Caro-Kann: Advance Variation', 'e4 c6 d4 d5 e5 Bf5', 'Get the bishop out before playing e6, then strike with c5.'],
    ['Caro-Kann: Classical', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5', 'Bishop comes out with tempo on the knight.'],
    ['Caro-Kann: Exchange Variation', 'e4 c6 d4 d5 exd5 cxd5'],
    ['Caro-Kann: Panov Attack', 'e4 c6 d4 d5 exd5 cxd5 c4', 'White accepts an isolated pawn for active play.'],
    ['Caro-Kann: Two Knights', 'e4 c6 Nc3 d5 Nf3'],

    ['Scandinavian Defense', 'e4 d5', 'Challenge e4 at once.'],
    ['Scandinavian: Main Line Qa5', 'e4 d5 exd5 Qxd5 Nc3 Qa5', 'Queen steps aside but keeps an eye on the e1-a5 diagonal.'],
    ['Scandinavian: Qd6 Variation', 'e4 d5 exd5 Qxd5 Nc3 Qd6'],
    ['Scandinavian: Modern Variation', 'e4 d5 exd5 Nf6', 'Recapture with the knight instead of the queen.'],
    ['Pirc Defense', 'e4 d6 d4 Nf6 Nc3 g6', 'Let White build a centre, then attack it with pieces.'],
    ['Pirc Defense: Austrian Attack', 'e4 d6 d4 Nf6 Nc3 g6 f4', 'Big pawn centre aimed at e5.'],
    ['Modern Defense', 'e4 g6'],
    ["Alekhine's Defense", 'e4 Nf6', 'Provoke the pawns forward, then undermine them.'],
    ["Alekhine's: Four Pawns Attack", 'e4 Nf6 e5 Nd5 d4 d6 c4 Nb6 f4'],
    ["Alekhine's: Modern Variation", 'e4 Nf6 e5 Nd5 d4 d6 Nf3'],
    ["Owen's Defense", 'e4 b6'],
    ['Nimzowitsch Defense', 'e4 Nc6'],

    ['Queen\'s Pawn Game: Symmetrical', 'd4 d5'],
    ['Englund Gambit', 'd4 e5', 'A dubious gambit. Keep the extra pawn and watch for queen tricks.'],
    ["Queen's Gambit", 'd4 d5 c4', 'Offer the c-pawn to pull Black\'s d-pawn from the centre.'],
    ["Queen's Gambit Declined", 'd4 d5 c4 e6', 'Hold d5 solidly; the light bishop is the long-term worry.'],
    ['QGD: Orthodox', 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3'],
    ['QGD: Exchange Variation', 'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5', 'White plans to push the b-pawn and attack the black queenside.'],
    ["Queen's Gambit Accepted", 'd4 d5 c4 dxc4', 'Take the pawn, give it back later for free development.'],
    ['QGA: Main Line', 'd4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5'],
    ['Slav Defense', 'd4 d5 c4 c6', 'Support d5 with the c-pawn and keep the light bishop free.'],
    ['Slav: Main Line', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5'],
    ['Semi-Slav Defense', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 e6'],
    ['Albin Countergambit', 'd4 d5 c4 e5'],
    ['Chigorin Defense', 'd4 d5 c4 Nc6'],
    ['London System', 'd4 d5 Bf4', 'Same setup against almost everything: bishop to f4, pawns to e3 and c3, knights to f3 and d2, bishop to d3.'],
    ['London System: Main Setup', 'd4 d5 Bf4 Nf6 e3 e6 Nf3 c5 c3 Nc6 Nbd2'],
    ['London System vs Indian', 'd4 Nf6 Bf4'],
    ['Jobava London', 'd4 d5 Nc3 Nf6 Bf4'],
    ['Colle System', 'd4 d5 Nf3 Nf6 e3 e6 Bd3 c5 c3', 'Quiet setup aiming for e4 later.'],
    ['Stonewall Attack', 'd4 d5 e3 Nf6 Bd3 e6 f4', 'Pawns on d4, e3 and f4; knight to e5 and attack.'],
    ['Indian Defense', 'd4 Nf6', 'Control e4 with a piece and keep options open.'],
    ['Trompowsky Attack', 'd4 Nf6 Bg5'],
    ['Nimzo-Indian Defense', 'd4 Nf6 c4 e6 Nc3 Bb4', 'Pin the c3 knight to fight for e4.'],
    ['Nimzo-Indian: Rubinstein', 'd4 Nf6 c4 e6 Nc3 Bb4 e3'],
    ['Nimzo-Indian: Classical', 'd4 Nf6 c4 e6 Nc3 Bb4 Qc2', 'Recapture on c3 with the queen to avoid doubled pawns.'],
    ["Queen's Indian Defense", 'd4 Nf6 c4 e6 Nf3 b6', 'Fianchetto the queen bishop to control e4.'],
    ['Bogo-Indian Defense', 'd4 Nf6 c4 e6 Nf3 Bb4+'],
    ['Catalan Opening', 'd4 Nf6 c4 e6 g3 d5 Bg2', 'The g2 bishop presses down the long diagonal toward b7.'],
    ["King's Indian Defense", 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6', 'Let White take the centre, then hit it with e5 or c5.'],
    ["King's Indian: Classical", 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5'],
    ["King's Indian: Sämisch", 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f3'],
    ["King's Indian: Four Pawns Attack", 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f4'],
    ['Grünfeld Defense', 'd4 Nf6 c4 g6 Nc3 d5', 'Allow a big White centre, then attack it with pieces and the c-pawn.'],
    ['Grünfeld: Exchange Variation', 'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7'],
    ['Benoni Defense', 'd4 Nf6 c4 c5 d5'],
    ['Modern Benoni', 'd4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6', 'Queenside majority and a dark-square bishop for Black.'],
    ['Benko Gambit', 'd4 Nf6 c4 c5 d5 b5', 'A pawn for long-term pressure on the a- and b-files.'],
    ['Old Indian Defense', 'd4 Nf6 c4 d6'],
    ['Budapest Gambit', 'd4 Nf6 c4 e5'],
    ['Dutch Defense', 'd4 f5', 'Grab e4 with a pawn; kingside play for Black.'],
    ['Dutch: Leningrad', 'd4 f5 g3 Nf6 Bg2 g6'],
    ['Dutch: Stonewall', 'd4 f5 g3 Nf6 Bg2 e6 Nf3 d5'],
    ['Staunton Gambit', 'd4 f5 e4'],

    ['English: Symmetrical', 'c4 c5'],
    ['English: Reversed Sicilian', 'c4 e5', 'A Sicilian with an extra tempo for White.'],
    ['English: Anglo-Indian', 'c4 Nf6'],
  ];

  /*
   * Beginner-friendly lessons. Each step is "SAN|note" (note optional).
   * side: which colour you play in this opening.
   */
  const LESSONS = [
    { id: 'italian', title: 'Italian Game', side: 'w', level: 'Beginner', blurb: 'Quick development and a bishop aimed at the black king.', steps: [
      'e4|Take the centre and open lines for your bishop and queen.', 'e5|Black takes the centre too.',
      'Nf3|Bring out a knight and attack the pawn on e5.', 'Nc6|Black defends the pawn with a knight.',
      'Bc4|The bishop aims at f7, the weakest square next to the black king.', 'Bc5|Black copies the idea and aims at f2.',
      'c3|Prepare to push d4 and build a big centre.', 'Nf6|Black develops and attacks your e4 pawn.',
      'd3|Protect e4. Next: castle and keep bringing pieces out.'] },
    { id: 'scotch', title: 'Scotch Game', side: 'w', level: 'Beginner', blurb: 'Open the centre straight away and get active pieces.', steps: [
      'e4', 'e5', 'Nf3|Attack e5.', 'Nc6|Black defends.', 'd4|Strike the centre right away.',
      'exd4|Black takes.', 'Nxd4|Take back with the knight. It sits proudly in the middle of the board.'] },
    { id: 'london', title: 'London System', side: 'w', level: 'Beginner', blurb: 'The same calm setup against almost anything. Easy to remember.', steps: [
      'd4|Take the centre with the queen\'s pawn.', 'd5', 'Bf4|Get this bishop out before you play e3, or it gets stuck.',
      'Nf6', 'e3|Make a solid pawn chain.', 'e6', 'Nf3|Develop the knight.', 'c5', 'c3|Your pawns on c3, d4 and e3 form a strong triangle.',
      'Nc6', 'Nbd2|The other knight supports the centre. Next: Bd3 and castle.'] },
    { id: 'ruy', title: 'Ruy Lopez', side: 'w', level: 'Intermediate', blurb: 'A classic that puts slow, steady pressure on e5.', steps: [
      'e4', 'e5', 'Nf3', 'Nc6', 'Bb5|Pressure the knight that defends e5.', 'a6|Black asks the bishop what it wants.',
      'Ba4|Keep the bishop and keep the pressure.', 'Nf6', 'O-O|Castle early: king safe, rook ready.', 'Be7|Black gets ready to castle too.'] },
    { id: 'qg', title: "Queen's Gambit", side: 'w', level: 'Intermediate', blurb: 'Offer a pawn to pull Black away from the centre.', steps: [
      'd4', 'd5', 'c4|Offer a pawn so Black\'s d5 pawn is tempted away from the centre.', 'e6|Black says no thanks and holds d5.',
      'Nc3|Add pressure on d5.', 'Nf6', 'Bg5|Pin the knight that defends d5.', 'Be7|Black breaks the pin.'] },

    { id: 'mate4', title: 'Stop the 4-move checkmate', side: 'b', level: 'Beginner', blurb: 'Bots love this trick. Learn the safe way to block it.', steps: [
      'e4', 'e5', 'Bc4|The bishop aims at f7.', 'Nc6',
      'Qh5|Queen and bishop both attack f7. Checkmate is threatened on f7!', 'g6|Block the queen and attack it at the same time.',
      'Qf3|The queen tries f7 again.', 'Nf6|Block with the knight. Now keep developing and chase the queen.'] },
    { id: 'friedliver', title: 'Defend the Fried Liver', side: 'b', level: 'Beginner', blurb: 'The safe answer when White jumps the knight to g5.', steps: [
      'e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6|Counterattack the e4 pawn.', 'Ng5|White attacks f7 twice.',
      'd5|Block the bishop\'s path to f7.', 'exd5|White takes.', 'Na5|Don\'t take back with the knight! Hit the bishop instead.',
      'Bb5+|White checks.', 'c6|Block and attack the bishop. You will get your pawn back soon.'] },
    { id: 'caro', title: 'Caro-Kann Defense', side: 'b', level: 'Beginner', blurb: 'Solid and safe against 1.e4. Hard to fall into traps.', steps: [
      'e4', 'c6|Prepare d5 with support.', 'd4', 'd5|Challenge White\'s centre.', 'Nc3', 'dxe4|Trade a pawn in the middle.',
      'Nxe4', 'Bf5|The bishop comes out with a threat, before e6 locks it in.'] },
    { id: 'scandi', title: 'Scandinavian Defense', side: 'b', level: 'Beginner', blurb: 'Hit e4 on move one. Simple plans, easy to learn.', steps: [
      'e4', 'd5|Challenge the e4 pawn right away.', 'exd5', 'Qxd5|Take back with the queen.',
      'Nc3|The knight attacks your queen.', 'Qa5|Step aside to a safe square where the queen stays active.'] },
    { id: 'sicilian', title: 'Sicilian Defense', side: 'b', level: 'Intermediate', blurb: 'Fight for the centre from the side. Sharp and exciting.', steps: [
      'e4', 'c5|Control d4 from the side instead of copying White.', 'Nf3', 'd6', 'd4', 'cxd4|Trade a side pawn for a centre pawn.',
      'Nxd4', 'Nf6|Develop and attack e4.', 'Nc3|White defends.'] },
    { id: 'french', title: 'French Defense', side: 'b', level: 'Intermediate', blurb: 'A solid pawn wall, then counterattack the centre.', steps: [
      'e4', 'e6|Prepare d5.', 'd4', 'd5|Challenge e4.', 'e5|White pushes past.', 'c5|Hit the base of White\'s pawn chain.'] },
    { id: 'qgd', title: "Queen's Gambit Declined", side: 'b', level: 'Beginner', blurb: 'The safe, solid answer to 1.d4 and 2.c4.', steps: [
      'd4', 'd5|Take the centre too.', 'c4', 'e6|Support d5 and keep a firm grip on the centre.', 'Nc3', 'Nf6|Develop and defend d5.'] },
    { id: 'kid', title: "King's Indian Defense", side: 'b', level: 'Intermediate', blurb: 'Let White build a centre, then attack it later.', steps: [
      'd4', 'Nf6', 'c4', 'g6|Prepare to put the bishop on g7.', 'Nc3', 'Bg7|The bishop looks down the long diagonal.',
      'e4', 'd6', 'Nf3', 'O-O|Castle, then strike the centre with e5.'] },
  ];

  function lessonMoves(lesson) { return lesson.steps.map((s) => s.split('|')[0]); }
  function lessonNotes(lesson) { return lesson.steps.map((s) => s.split('|')[1] || ''); }

  /* Find a drillable line by lesson title or book line name. */
  function findLine(name) {
    const l = LESSONS.find((x) => x.title === name);
    if (l) return { name: l.title, moves: lessonMoves(l), notes: lessonNotes(l), idea: l.blurb, side: l.side, lesson: l };
    const b = LINES.find((x) => x[0] === name);
    return b ? { name: b[0], moves: b[1].split(/\s+/), notes: [], idea: b[2] || '', side: null } : null;
  }

  let BOOK = null;

  function build() {
    if (BOOK) return BOOK;
    const nodes = new Map();
    const getNode = (key) => {
      let n = nodes.get(key);
      if (!n) { n = { key, name: null, idea: null, children: new Map(), lines: [] }; nodes.set(key, n); }
      return n;
    };
    const errors = [];
    for (const [name, moves, idea] of LINES) {
      const sans = moves.split(/\s+/);
      const r = Core.replay(sans);
      if (r.error) { errors.push(name + ': illegal ' + r.error.san + ' at ply ' + r.error.ply); continue; }
      let node = getNode(r.positions[0].key());
      node.lines.push(name);
      for (let i = 0; i < r.moves.length; i++) {
        const child = getNode(r.positions[i + 1].key());
        if (!node.children.has(r.moves[i].san)) node.children.set(r.moves[i].san, { key: child.key, uci: r.moves[i].uci });
        child.lines.push(name);
        node = child;
      }
      node.name = name;
      if (idea) node.idea = idea;
    }
    BOOK = { nodes, errors, lines: LINES.map(([name, moves, idea]) => ({ name, moves: moves.split(/\s+/), idea: idea || '' })) };
    return BOOK;
  }

  /* Name shown for a book node: its own, or the shortest named line passing through it. */
  function labelFor(key) {
    const book = build();
    const node = book.nodes.get(key);
    if (!node) return null;
    if (node.name) return node.name;
    let best = null;
    for (const ln of node.lines) {
      const l = book.lines.find((x) => x.name === ln);
      if (!best || l.moves.length < best.moves.length) best = l;
    }
    return best ? best.name : null;
  }

  function inBook(key) { return build().nodes.has(key); }

  /* Book continuations from a position: [{san, uci, label}] */
  function bookMoves(key) {
    const node = build().nodes.get(key);
    if (!node) return [];
    return [...node.children.entries()].map(([san, c]) => ({ san, uci: c.uci, label: labelFor(c.key) }));
  }

  /*
   * Walk a game's positions. Returns the opening name, idea, how many plies stayed in book,
   * and where the game left book (who moved, which move, what the book offered).
   */
  function identify(positions, moves) {
    const book = build();
    let name = null, idea = null, bookPly = 0, exit = null;
    for (let i = 0; i < positions.length; i++) {
      const node = book.nodes.get(positions[i].key());
      if (!node) {
        const prevNode = i > 0 ? book.nodes.get(positions[i - 1].key()) : null;
        // A line that simply ran out of book moves is not a deviation.
        if (i > 0 && !exit && prevNode && prevNode.children.size) {
          const prev = positions[i - 1];
          exit = {
            ply: i - 1,
            mover: prev.turn,
            played: moves[i - 1] ? moves[i - 1].san : null,
            bookMoves: bookMoves(prev.key()),
            fen: prev.toFEN(),
          };
        }
        break;
      }
      bookPly = i;
      if (node.name) { name = node.name; idea = node.idea || idea; }
      else if (node.idea) idea = node.idea;
    }
    return { name: name || (positions.length > 1 ? 'Uncommon opening' : null), idea, bookPly, exit };
  }

  const api = { LINES, LESSONS, lessonMoves, lessonNotes, findLine, build, labelFor, inBook, bookMoves, identify };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Openings = api;
})(typeof self !== 'undefined' ? self : globalThis);
