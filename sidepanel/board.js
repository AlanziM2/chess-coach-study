/* Small interactive board used in the panel (review, explorer, training). */
(function (root) {
  'use strict';
  const { sqName } = root.ChessCore;

  class MiniBoard {
    constructor(el, opts) {
      this.el = el;
      this.opts = Object.assign({ interactive: false, onMove: null, movable: null }, opts);
      this.pos = null;
      this.flipped = false;
      this.selected = null;
      this.lastMove = null;
      this.arrows = [];
      this.marks = {};
      el.classList.add('mb');
      el.addEventListener('click', (e) => this._click(e));
    }

    set(pos, o) {
      o = o || {};
      this.pos = pos;
      if (o.flipped !== undefined) this.flipped = o.flipped;
      this.lastMove = o.lastMove || null;
      this.arrows = o.arrows || [];
      this.marks = o.marks || {};
      this.selected = null;
      this.render();
    }

    setArrows(arrows) { this.arrows = arrows || []; this.render(); }

    _sqAt(i) {
      // i is the visual index 0..63 from the top-left.
      const r = Math.floor(i / 8), c = i % 8;
      return this.flipped ? r * 8 + (7 - c) : (7 - r) * 8 + c;
    }

    _center(sq) {
      let x = (sq & 7) * 12.5 + 6.25, y = (7 - (sq >> 3)) * 12.5 + 6.25;
      if (this.flipped) { x = 100 - x; y = 100 - y; }
      return [x, y];
    }

    render() {
      if (!this.pos) { this.el.innerHTML = ''; return; }
      const targets = new Set();
      if (this.selected !== null) for (const m of this.pos.legalMoves()) if (m.from === this.selected) targets.add(m.to);
      let html = '';
      for (let i = 0; i < 64; i++) {
        const sq = this._sqAt(i);
        const dark = ((sq & 7) + (sq >> 3)) % 2 === 0;
        const cls = ['sq', dark ? 'dk' : 'lt'];
        if (this.lastMove && (this.lastMove.from === sq || this.lastMove.to === sq)) cls.push('last');
        if (this.selected === sq) cls.push('sel');
        if (this.marks[sq]) cls.push('mark-' + this.marks[sq]);
        const p = this.pos.board[sq];
        let inner = p ? root.Pieces.pieceSVG(p) : '';
        if (targets.has(sq)) inner += `<span class="${p ? 'cap' : 'dot'}"></span>`;
        const r = Math.floor(i / 8), c = i % 8;
        if (c === 0) inner += `<span class="co co-r">${sqName(sq)[1]}</span>`;
        if (r === 7) inner += `<span class="co co-f">${sqName(sq)[0]}</span>`;
        html += `<div class="${cls.join(' ')}" data-sq="${sq}">${inner}</div>`;
      }
      html += this._arrowsSVG();
      this.el.innerHTML = html;
    }

    _arrowsSVG() {
      if (!this.arrows.length) return '';
      let s = '<svg class="mb-arrows" viewBox="0 0 100 100"><defs>';
      this.arrows.forEach((a, i) => {
        s += `<marker id="mbh-${i}" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="2.6" markerHeight="2.6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${a.color}"/></marker>`;
      });
      s += '</defs>';
      this.arrows.forEach((a, i) => {
        const [x1, y1] = this._center(a.from);
        let [x2, y2] = this._center(a.to);
        const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
        x2 -= (dx / len) * 3.2; y2 -= (dy / len) * 3.2;
        s += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${a.color}" stroke-width="${a.width || 2.2}" stroke-linecap="round" opacity="${a.opacity || 0.85}" marker-end="url(#mbh-${i})"/>`;
      });
      return s + '</svg>';
    }

    _click(e) {
      if (!this.opts.interactive || !this.pos) return;
      const cell = e.target.closest('[data-sq]');
      if (!cell) return;
      const sq = +cell.dataset.sq;
      const p = this.pos.board[sq];
      const canMove = (piece) => piece && (piece === piece.toUpperCase() ? 'w' : 'b') === this.pos.turn &&
        (!this.opts.movable || this.opts.movable === this.pos.turn);
      if (this.selected !== null) {
        const move = this.pos.legalMoves().find((m) => m.from === this.selected && m.to === sq && (!m.promo || m.promo === 'q'));
        if (move) {
          this.selected = null;
          if (this.opts.onMove) this.opts.onMove(move);
          return;
        }
      }
      this.selected = canMove(p) && this.selected !== sq ? sq : null;
      this.render();
    }
  }

  root.MiniBoard = MiniBoard;
})(typeof self !== 'undefined' ? self : globalThis);
