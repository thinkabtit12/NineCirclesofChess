/* ============================================================================
   engine.js — Stockfish WASM wrapper (client-side, no server)
   ----------------------------------------------------------------------------
   Expected files: ./assets/engine/stockfish.js (+ .wasm beside it).
   If they are missing, every call returns null and main.js falls back to its
   own alpha-beta search. Nothing breaks when the WASM isn't there.
   ========================================================================== */

let worker = null;
let available = false;
let initPromise = null;

export function initEngine() {
  if (initPromise) return initPromise;
  initPromise = new Promise((resolve) => {
    try {
      worker = new Worker('./assets/engine/stockfish.js');
      worker.onmessage = (e) => {
        const data = typeof e.data === 'string' ? e.data : (e.data && e.data.data) || '';
        if (data.includes('uciok')) { available = true; resolve(true); }
      };
      worker.onerror = () => { available = false; resolve(false); };
      worker.postMessage('uci');
      setTimeout(() => { if (!available) resolve(false); }, 2000);
    } catch {
      available = false;
      resolve(false);
    }
  });
  return initPromise;
}

export const isAvailable = () => available;

/**
 * Return the top-N moves for a FEN. Resolves to [{ move: 'e2e4', score }] or
 * null if Stockfish isn't available.
 */
export function multiPV(fen, { depth = 10, skill = 20, movetime = 0, multipv = 5 } = {}) {
  if (!available || !worker) return Promise.resolve(null);
  return new Promise((resolve) => {
    worker.postMessage(`setoption name Skill Level value ${skill}`);
    worker.postMessage(`setoption name MultiPV value ${multipv}`);
    worker.postMessage(`position fen ${fen}`);
    if (movetime) worker.postMessage(`go movetime ${movetime}`);
    else worker.postMessage(`go depth ${depth}`);

    const results = [];
    const handler = (e) => {
      const line = typeof e.data === 'string' ? e.data : (e.data && e.data.data) || '';
      if (line.startsWith('info') && line.includes('multipv')) {
        const mpv = /multipv (\d+)/.exec(line);
        const pv = / pv (\S+)/.exec(line);
        const cp = /score cp (-?\d+)/.exec(line);
        if (mpv && pv) results[+mpv[1] - 1] = { move: pv[1], score: cp ? +cp[1] : 0 };
      }
      if (line.startsWith('bestmove')) {
        worker.removeEventListener('message', handler);
        resolve(results.filter(Boolean));
      }
    };
    worker.addEventListener('message', handler);
  });
}
