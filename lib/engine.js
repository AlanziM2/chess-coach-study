/*
 * Stockfish (WASM, UCI) wrapper. One instance = one worker. Jobs run one at a time;
 * starting a new job with { preempt: true } stops the current one first.
 * Scores returned from White's point of view.
 */
(function (root) {
  'use strict';

  const DEFAULT_URL = '../engine/stockfish-18-lite-single.js';

  class Engine {
    constructor(url, opts) {
      this.url = url || DEFAULT_URL;
      this.opts = Object.assign({ hash: 32 }, opts);
      this.worker = null;
      this.listeners = [];
      this.queue = [];
      this.current = null;
      this.multipv = 1;
      this.ready = null;
      this.name = 'Stockfish';
    }

    start() {
      if (this.ready) return this.ready;
      this.worker = new Worker(this.url);
      this.worker.onmessage = (e) => this._line(String(e.data));
      this.worker.onerror = (e) => console.error('[engine]', e.message || e);
      this.ready = (async () => {
        this._send('uci');
        await this._waitFor((l) => l === 'uciok', (l) => { if (l.startsWith('id name')) this.name = l.slice(8); });
        this._send('setoption name Hash value ' + this.opts.hash);
        this._send('setoption name MultiPV value 1');
        this._send('isready');
        await this._waitFor((l) => l === 'readyok');
      })();
      return this.ready;
    }

    _send(cmd) { this.worker.postMessage(cmd); }

    _waitFor(pred, onOther) {
      return new Promise((resolve) => {
        const fn = (l) => {
          if (pred(l)) { this.listeners = this.listeners.filter((x) => x !== fn); resolve(l); }
          else if (onOther) onOther(l);
        };
        this.listeners.push(fn);
      });
    }

    _line(line) {
      for (const fn of this.listeners.slice()) fn(line);
      const job = this.current;
      if (!job) return;
      if (line.startsWith('info ') && line.includes(' pv ')) {
        const info = parseInfo(line, job.turn);
        if (!info) return;
        job.lines[info.multipv - 1] = info;
        job.depth = Math.max(job.depth, info.depth);
        if (job.onInfo) job.onInfo(job.snapshot());
      } else if (line.startsWith('bestmove')) {
        const best = line.split(/\s+/)[1];
        this.current = null;
        job.resolve(Object.assign(job.snapshot(), { bestmove: best && best !== '(none)' ? best : null, stopped: job.stopped }));
        this._next();
      }
    }

    /*
     * fen: position to search. opts: { depth, movetime, multipv, preempt, onInfo }
     * Resolves with { lines: [{multipv, depth, score:{cp|mate}, pv:[uci]}], bestmove, depth }.
     */
    analyze(fen, opts) {
      opts = opts || {};
      return new Promise((resolve) => {
        const turn = (fen.split(' ')[1] || 'w');
        const job = {
          fen, turn, opts, resolve, lines: [], depth: 0, multipv: opts.multipv || 1, onInfo: opts.onInfo, stopped: false,
          snapshot() { return { fen: this.fen, depth: this.depth, lines: this.lines.filter(Boolean).slice(0, this.multipv) }; },
        };
        if (opts.preempt) {
          for (const q of this.queue) q.resolve({ fen: q.fen, depth: 0, lines: [], bestmove: null, stopped: true, cancelled: true });
          this.queue = [];
          if (this.current) { this.current.stopped = true; this._send('stop'); }
        }
        this.queue.push(job);
        if (!this.current) this._next();
      });
    }

    stop() {
      for (const q of this.queue) q.resolve({ fen: q.fen, depth: 0, lines: [], bestmove: null, stopped: true, cancelled: true });
      this.queue = [];
      if (this.current) { this.current.stopped = true; this._send('stop'); }
    }

    async _next() {
      if (this.current || !this.queue.length) return;
      const job = this.queue.shift();
      this.current = job;
      await this.start();
      if (job.multipv !== this.multipv) {
        this._send('setoption name MultiPV value ' + job.multipv);
        this.multipv = job.multipv;
      }
      this._send('position fen ' + job.fen);
      const parts = ['go'];
      if (job.opts.depth) parts.push('depth', job.opts.depth);
      if (job.opts.movetime) parts.push('movetime', job.opts.movetime);
      if (!job.opts.depth && !job.opts.movetime) parts.push('infinite');
      this._send(parts.join(' '));
    }

    newGame() { if (this.worker) { this._send('ucinewgame'); } }

    terminate() { if (this.worker) this.worker.terminate(); this.worker = null; this.ready = null; }
  }

  function parseInfo(line, turn) {
    const t = line.split(/\s+/);
    const get = (k) => { const i = t.indexOf(k); return i >= 0 ? t[i + 1] : undefined; };
    if (t.includes('lowerbound') || t.includes('upperbound')) return null;
    const depth = +get('depth');
    const multipv = +(get('multipv') || 1);
    const si = t.indexOf('score');
    if (si < 0) return null;
    const sign = turn === 'w' ? 1 : -1;
    const kind = t[si + 1], val = +t[si + 2];
    let score;
    if (kind === 'mate') score = val === 0 ? { mate: turn === 'w' ? -1 : 1, over: true } : { mate: sign * val };
    else score = { cp: sign * val };
    const pv = t.slice(t.indexOf('pv') + 1);
    return { depth, multipv, score, pv, nodes: +(get('nodes') || 0), nps: +(get('nps') || 0) };
  }

  const api = { Engine, parseInfo };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.EngineLib = api;
})(typeof self !== 'undefined' ? self : globalThis);
