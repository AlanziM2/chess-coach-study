/* Hand-drawn chess pieces (100x100 viewBox). */
(function (root) {
  'use strict';
  const BASE = '<path d="M24 81 H76 Q79 81 79 84 V90 H21 V84 Q21 81 24 81 Z"/>';
  const SHAPES = {
    p: '<circle cx="50" cy="27" r="11"/>' +
       '<path d="M39 41 H61 L58 48 H42 Z"/>' +
       '<path d="M41 48 Q50 46 59 48 L67 81 H33 Z"/>' + BASE,
    r: '<path d="M28 15 H38 V23 H45 V15 H55 V23 H62 V15 H72 V33 L64 39 V70 L71 77 V81 H29 V77 L36 70 V39 L28 33 Z"/>' +
       '<path class="d" d="M36 39 H64 M36 70 H64" fill="none"/>' + BASE,
    n: '<path d="M33 81 C32 67 39 59 48 52 C43 52 38 54 34 58 C30 58 26 56 25 52 C28 42 37 33 43 28 L41 16 L50 23 C53 20 57 18 61 18 C73 22 79 38 77 56 C76 66 73 74 73 81 Z"/>' +
       '<circle class="d" cx="52" cy="32" r="2.6"/>' +
       '<path class="d" d="M63 24 C70 32 72 44 70 58" fill="none"/>' + BASE,
    b: '<circle cx="50" cy="14" r="5.5"/>' +
       '<path d="M50 20 C64 30 67 44 61 55 H39 C33 44 36 30 50 20 Z"/>' +
       '<path class="d" d="M55 31 L46 43" fill="none"/>' +
       '<path d="M38 55 H62 V61 H38 Z"/>' +
       '<path d="M40 61 Q50 64 60 61 L67 81 H33 Z"/>' + BASE,
    q: '<path d="M23 28 L31 47 L37 20 L44 43 L50 15 L56 43 L63 20 L69 47 L77 28 L67 64 H33 Z"/>' +
       '<circle cx="23" cy="26" r="4.5"/><circle cx="37" cy="18" r="4.5"/><circle cx="50" cy="12" r="4.5"/>' +
       '<circle cx="63" cy="18" r="4.5"/><circle cx="77" cy="26" r="4.5"/>' +
       '<path d="M33 64 H67 V70 H33 Z"/>' +
       '<path d="M35 70 L31 81 H69 L65 70 Z"/>' + BASE,
    k: '<path d="M46 5 H54 V11 H60 V18 H54 V26 H46 V18 H40 V11 H46 Z"/>' +
       '<path d="M50 27 C61 27 73 31 73 42 C73 52 65 58 63 64 H37 C35 58 27 52 27 42 C27 31 39 27 50 27 Z"/>' +
       '<path class="d" d="M50 30 V62" fill="none"/>' +
       '<path d="M35 64 H65 V70 H35 Z"/>' +
       '<path d="M36 70 L32 81 H68 L64 70 Z"/>' + BASE,
  };

  function pieceSVG(piece) {
    if (!piece) return '';
    const white = piece === piece.toUpperCase();
    const t = piece.toLowerCase();
    return `<svg class="pc ${white ? 'pc-w' : 'pc-b'}" viewBox="0 0 100 100" aria-hidden="true">${SHAPES[t]}</svg>`;
  }

  root.Pieces = { pieceSVG, SHAPES };
})(typeof self !== 'undefined' ? self : globalThis);
