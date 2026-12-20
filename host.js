/* ============================================================================
   host.js — the custom "host brain"
   ----------------------------------------------------------------------------
   Not a chess engine. It reads the game state (infection, corruption, ply) and
   decides what the enemy WANTS — a filter over Stockfish's candidate moves plus
   an optional infection target. Stockfish does the chess; this does the SPREAD.
   ========================================================================== */

const FILES = 'abcdefgh';
const neighborSquares = (sq) => {
  const f = FILES.indexOf(sq[0]);
  const r = parseInt(sq[1], 10);
  const out = [];
  for (let df = -1; df <= 1; df++) for (let dr = -1; dr <= 1; dr++) {
    if (!df && !dr) continue;
    const nf = f + df, nr = r + dr;
    if (nf >= 0 && nf < 8 && nr >= 1 && nr <= 8) out.push(FILES[nf] + nr);
  }
  return out;
};

function findKing(chess, color) {
  const b = chess.board();
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    const c = b[r][f];
    if (c && c.type === 'k' && c.color === color) return FILES[f] + (8 - r);
  }
  return null;
}

export function hostBrain(chess, persona, state) {
  const key = persona.key;
  const infectedSet = new Set(state.infected || []);

  // Default: never land on an infected square (the piece dies there).
  const avoidInfected = (m) => !infectedSet.has(m.to);

  if (key === 'nosoi' || key === 'martin_spread') {
    return {
      ability: 'spread',
      filter: avoidInfected,
      infectTarget(chess, infected) {
        // SPREAD hosts try to surround the player's king.
        const kingSq = findKing(chess, 'w');
        if (kingSq && Math.random() < 0.55) {
          const adj = neighborSquares(kingSq).filter((s) => !infected.has(s));
          if (adj.length) return adj[Math.floor(Math.random() * adj.length)];
        }
        // Otherwise expand from an existing infected square.
        const all = [...infected];
        if (all.length) {
          const adj = all.flatMap(neighborSquares).filter((s) => !infected.has(s));
          if (adj.length) return adj[Math.floor(Math.random() * adj.length)];
        }
        return null;
      },
    };
  }

  return { ability: null, filter: avoidInfected };
}
