/* ============================================================================
   main.js — board, chess.js engine glue, dual engines, terrain ladder
   ========================================================================== */
import { Chess } from 'https://cdn.jsdelivr.net/npm/chess.js@1.4.0/+esm';
import { fx, sfx } from './effects.js';
import { createHand, resolveCast, CARD_BY_ID } from './cards.js';
import { initEngine, multiPV, isAvailable } from './engine.js';
import { hostBrain } from './host.js';

const PIECES_DIR = './assets/pieces/';
const pieceUrl = (code) => `${PIECES_DIR}${code}.svg`;

const $ = (s, r = document) => r.querySelector(s);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const FILES = 'abcdefgh';
const fileIdx = (sq) => FILES.indexOf(sq[0]);
const rankNum = (sq) => parseInt(sq[1], 10);
const PLAYER = 'w';
const ENEMY = 'b';
const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
const toUci = (m) => m.from + m.to + (m.promotion || '');

/* ───────────────────────────── Personas (9-fight terrain) ───────────────────────────── */
const PERSONAS = {
  martin: {
    key: 'martin', name: 'MARTIN', circle: 'THE TUTORIAL BOARD', sub: 'The Friendly Bot',
    state: 'none', base: 0.04, depth: 1, engineDepth: 1, skill: 0, movetime: 200,
    blunder: 1.0, noise: 45, chaos: 0, infectEvery: 0, hesitation: 0,
    think: [450, 900], mood: '', tutorial: true,
    intro: ["Hi! I'm Martin. Let's start with a nice, friendly opening.",
            "Click a piece, then a highlighted square. Then try a card — press 1 and Enter."],
    lines: {
      capture: ["Oops! I'll just take that.", 'Good trade for me!', 'Material is material!'],
      hurt: ['Ow! Okay. That was a good one.', "You're really good at this, huh."],
      check: ['Check! Sorry! Check.'],
      spread: ['Why is that square... shaking?'],
      win: ['I won? I... did not feel good about that.'],
      lose: ["Good game! Take my card — it's how I think."],
      draw: ['A draw. Everything is so quiet now.'],
    },
  },
  nelson: {
    key: 'nelson', name: 'NELSON', circle: 'THE DEFENSIVE LINE', sub: 'Host',
    state: 'none', base: 0.25, depth: 2, engineDepth: 4, skill: 8, movetime: 400,
    blunder: 0.15, noise: 45, chaos: 0, infectEvery: 8, hesitation: 0,
    think: [500, 950], mood: '',
    intro: ["Hold the line. That's all I do.", 'Something is wrong with the board. Do you see it?'],
    lines: {
      capture: ['Holding the line.', 'That square is mine now.'],
      hurt: ['Line breached. I can feel it.', 'You found a gap. Good.'],
      check: ['Check. Hold the line.'],
      spread: ['The line is... moving.', 'It is spreading through me.'],
      win: ['The line held. Barely.'],
      lose: ['Thank you. I can see clearly now. Take my radar.'],
      draw: ['A draw. The line holds.'],
    },
  },
  drwolf: {
    key: 'drwolf', name: 'DR. WOLF', circle: 'THE LESSON HALL', sub: 'Host',
    state: 'mild', base: 0.4, depth: 2, engineDepth: 5, skill: 10, movetime: 500,
    blunder: 0.08, noise: 20, chaos: 0, infectEvery: 6, hesitation: 0,
    think: [550, 1000], mood: 'warn',
    intro: ["Let's review the position together.", 'Do not mind the static. It is part of the lesson.'],
    lines: {
      capture: ['Taking a piece is a lesson in loss.', 'Annotate that. Cry later.'],
      hurt: ['You found the mistake. Good. Learn from it.', 'Anger is just noise.'],
      check: ['Check. Pay attention.'],
      spread: ['Class dismissed. The board is spreading.'],
      win: ['Lesson over. Stay for the next one.'],
      lose: ['You have learned. Take my lesson.'],
      draw: ['Detention. Forever.'],
    },
  },
  levy: {
    key: 'levy', name: 'LEVY', circle: 'THE TACTICS FLOOR', sub: 'Host',
    state: 'mild', base: 0.5, depth: 2, engineDepth: 6, skill: 12, movetime: 600,
    blunder: 0.05, noise: 15, chaos: 0.05, infectEvery: 5, hesitation: 0.002,
    think: [500, 950], mood: 'warn',
    intro: ['OH NO. OH NO. THAT PIECE IS JUST... HANGING THERE.',
            'Something is wrong with my eyes. Everything is BLUNDER.'],
    lines: {
      capture: ['BLUNDER. That was a blunder.', 'OH NO. MY QUEEN.'],
      hurt: ['That was... actually good. I hate it.', 'The lazer missed. Blunder.'],
      check: ['Check! That is a blunder!'],
      spread: ['The signal is bleeding. BLUNDER.'],
      win: ['That was a blunder. Yours.'],
      lose: ['Oh no. Oh no. I can see again. Take my signal.'],
      draw: ['A draw. Nobody blundered. Boring.'],
    },
  },
  hikaru: {
    key: 'hikaru', name: 'HIKARU', circle: 'THE BULLET ARENA', sub: 'Host',
    state: 'mild', base: 0.6, depth: 3, engineDepth: 7, skill: 14, movetime: 500,
    blunder: 0.03, noise: 10, chaos: 0.1, infectEvery: 4, hesitation: 0.004,
    think: [350, 750], mood: 'warn',
    intro: ['Premove. Premove. Premove. You are way too slow.',
            'The arena is not what it was. There is something in the clock.'],
    lines: {
      capture: ['Too slow.', 'Taken. Premove.', 'You were already dead.'],
      hurt: ['...Good. Fast. Keep up.', 'Premove. Recover. Premove.'],
      check: ['Check. Premove.'],
      spread: ['The arena is... moving. Premove.'],
      win: ['Too slow. That is all.'],
      lose: ['You were faster. Take it. The bullet is yours.'],
      draw: ['A draw. No time left.'],
    },
  },
  magnus: {
    key: 'magnus', name: 'MAGNUS', circle: 'THE ENDGAME STUDY', sub: 'Host',
    state: 'mild', base: 0.7, depth: 3, engineDepth: 10, skill: 18, movetime: 1000,
    blunder: 0, noise: 0, chaos: 0, infectEvery: 4, hesitation: 0.006,
    think: [900, 1500], mood: 'warn',
    intro: ['The position is what it is.',
            'You will not win the endgame. Something else is winning it.'],
    lines: {
      capture: ['Trading down. This is the endgame.', 'The technique holds.'],
      hurt: ['Good move. The position is still mine.', 'You are not ahead. You are not behind. You are lost.'],
      check: ['Check. Play the position.'],
      spread: ['The study is... spreading. The technique does not hold.'],
      win: ['The endgame is won by technique.'],
      lose: ['You converted. Take the technique.'],
      draw: ['A draw. The position held.'],
    },
  },
  mittens: {
    key: 'mittens', name: 'MITTENS', circle: "THE CAT'S PERCH", sub: 'Host',
    state: 'spread', base: 0.8, depth: 3, engineDepth: 12, skill: 20, movetime: 1200,
    blunder: 0, noise: 0, chaos: 0.05, infectEvery: 3, hesitation: 0.008,
    think: [900, 1500], mood: 'spread',
    intro: ['The cat already knows.', 'The cat is not impressed. The cat sees the board.'],
    lines: {
      capture: ['The cat takes it.', 'The cat already knew.'],
      hurt: ['The cat felt that. The cat is not impressed.', 'The cat sees you.'],
      check: ['The cat sees the check.'],
      spread: ['The cat sees the spread. The cat is disappointed.'],
      win: ['The cat was always going to win.'],
      lose: ['The cat... is proud of you. Take the oracle.'],
      draw: ['The cat is tired.'],
    },
  },
  martin_spread: {
    key: 'martin_spread', name: 'MARTIN ▒▒▒', circle: 'THE TUTORIAL BOARD', sub: 'Host',
    state: 'spread', base: 0.85, depth: 3, engineDepth: 8, skill: 14, movetime: 700,
    blunder: 0, noise: 0, chaos: 0.1, infectEvery: 3, hesitation: 0.01,
    think: [600, 1100], mood: 'spread',
    intro: ['you came back.', 'i remember the shape of your hand.'],
    lines: {
      capture: ['i take that.', 'oops. i take that.'],
      hurt: ['that was a good one. i remember you.', 'you are better than before.'],
      check: ['check. sorry. check.'],
      spread: ['it is spreading through me.'],
      win: ['i did not want to win this way.'],
      lose: ["you came back. i didn't think anyone would come back.", 'thank you. take this. it is all i have left.'],
      draw: ['a draw. it is still in me.'],
    },
  },
  nosoi: {
    key: 'nosoi', name: 'NOSOI', circle: 'OUTSIDE', sub: 'The Source',
    state: 'spread', base: 0.86, depth: 3, engineDepth: 8, skill: 14, movetime: 800,
    blunder: 0, noise: 0, chaos: 0.12, infectEvery: 3, hesitation: 0.012,
    think: [700, 1300], mood: 'spread', outside: true,
    intro: ['SPREAD.', 'THE LADDER IS A DOOR. I CAME THROUGH IT.'],
    lines: {
      capture: ['SPREAD.', 'YOUR PIECES TASTE LIKE RATING.', 'MINE NOW.'],
      hurt: ['PAIN IS A SIGNAL.', 'THAT SQUARE WAS ALREADY MINE.'],
      check: ['KING. KING. KING.', 'CHECK. YOUR KING IS ONLY AN EXTRA CONNECTION.'],
      spread: ['SPREAD.', 'THE BOARD IS A MOUTH.'],
      win: ['ALL CIRCLES CLOSE. SPREAD.'],
      lose: ['I AM NOT ON THIS BOARD. I AM THE BOARD.'],
      draw: ['STATIC. NO. STATIC. NO.'],
    },
  },
};

const TERRAIN = ['martin', 'nelson', 'drwolf', 'levy', 'hikaru', 'magnus', 'mittens', 'martin_spread', 'nosoi'];
const UNLOCK_TABLE = {
  martin: null, nelson: 'nelson', drwolf: 'drwolf', levy: 'levy',
  hikaru: 'hikaru', magnus: 'magnus', mittens: 'mittens',
  martin_spread: 'king', nosoi: null,
};
const nextOpponent = (key) => {
  const i = TERRAIN.indexOf(key);
  return i >= 0 && i + 1 < TERRAIN.length ? TERRAIN[i + 1] : key;
};

let unlocked = (() => {
  try { return JSON.parse(localStorage.getItem('noc.unlocked')) || ['martin']; }
  catch { return ['martin']; }
})();
let currentOpponent = localStorage.getItem('noc.opponent') || 'martin';

/* ───────────────────────────── Local alpha-beta (fallback) ───────────────────────────── */
function evaluate(chess) {
  let s = 0;
  const b = chess.board();
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    const c = b[r][f];
    if (!c) continue;
    let v = VAL[c.type];
    const cf = 3.5 - Math.abs(f - 3.5), cr = 3.5 - Math.abs(r - 3.5);
    if (c.type === 'p') v += (c.color === 'w' ? 7 - r : r) * 8 + cf * 4;
    else if (c.type === 'n' || c.type === 'b') v += (cf + cr) * 6;
    else if (c.type === 'q') v += (cf + cr) * 2;
    else if (c.type === 'k') v += (c.color === 'w' ? r === 7 : r === 0) ? 10 : -10;
    s += c.color === 'w' ? v : -v;
  }
  return s;
}

const scoreOrder = (m) => (m.captured ? VAL[m.captured] * 10 - VAL[m.piece] : 0) + (m.promotion ? 800 : 0) + (m.san.includes('+') ? 50 : 0);
const orderMoves = (moves) => moves.sort((a, b) => scoreOrder(b) - scoreOrder(a));
const toArg = (m) => (m.promotion ? { from: m.from, to: m.to, promotion: m.promotion } : { from: m.from, to: m.to });

let nodeBudget = 0;
function negamax(chess, depth, alpha, beta) {
  const moves = chess.moves({ verbose: true });
  if (!moves.length) return chess.inCheck() ? -99999 - depth : 0;
  if (depth === 0 || --nodeBudget <= 0) return (chess.turn() === 'w' ? 1 : -1) * evaluate(chess);
  orderMoves(moves);
  let best = -Infinity;
  for (const m of moves) {
    chess.move(toArg(m));
    const sc = -negamax(chess, depth - 1, -beta, -alpha);
    chess.undo();
    if (sc > best) best = sc;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

function scoreRoot(chess, depth, fullWindow) {
  const moves = orderMoves(chess.moves({ verbose: true }));
  nodeBudget = 60000;
  let alpha = -Infinity;
  return moves.map((m) => {
    chess.move(toArg(m));
    const sc = -negamax(chess, depth - 1, -Infinity, fullWindow ? Infinity : -alpha);
    chess.undo();
    if (!fullWindow && sc > alpha) alpha = sc;
    return { m, sc };
  });
}

function searchBest(chess, depth) {
  const scored = scoreRoot(chess, depth, false);
  if (!scored.length) return null;
  return scored.reduce((a, b) => (b.sc > a.sc ? b : a)).m;
}

/* ───────────────────────────── State ───────────────────────────── */
let game = new Chess();
let persona = PERSONAS.martin;
let selected = null;
let legal = [];
let lastMove = null;
let lastPlayerMove = null;
let prevFen = null;
let busy = false;
let over = false;
let gameId = 0;
let plyCount = 0;
let lastSayPly = -99;
let nosoiPhase2 = false;
const infected = new Set();
const sanList = [];

const sqEls = {};
let hand;

/* ───────────────────────────── Board rendering ───────────────────────────── */
function buildBoard() {
  const boardEl = $('#board');
  for (let r = 8; r >= 1; r--) {
    for (let f = 0; f < 8; f++) {
      const sq = FILES[f] + r;
      const el = document.createElement('div');
      el.className = 'sq ' + ((f + r) % 2 === 1 ? 'dark' : 'light');
      el.dataset.sq = sq;
      if (f === 0) el.dataset.r = r;
      if (r === 1) el.dataset.f = FILES[f];
      el.addEventListener('click', () => onSquareClick(sq));
      boardEl.appendChild(el);
      sqEls[sq] = el;
    }
  }
}

function makePiece(code) {
  const img = document.createElement('img');
  img.className = 'piece';
  img.dataset.p = code;
  img.src = pieceUrl(code);
  img.alt = code;
  img.draggable = false;
  img.onerror = () => {
    console.warn(`[NOC] Missing piece SVG: ${img.src}`);
    const span = document.createElement('span');
    span.className = 'piece piece-fallback';
    span.dataset.p = code;
    span.textContent = code[1];
    img.replaceWith(span);
  };
  return img;
}

function render() {
  const b = game.board();
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const cell = b[r][f];
      const sq = FILES[f] + (8 - r);
      const el = sqEls[sq];
      const code = cell ? cell.color + cell.type.toUpperCase() : '';
      const cur = el.querySelector('.piece:not(.ghost)');
      if ((cur?.dataset.p || '') !== code) {
        cur?.remove();
        if (code) el.appendChild(makePiece(code));
      }
    }
  }
  paint();
}

function kingSquare(color) {
  const b = game.board();
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    const c = b[r][f];
    if (c && c.type === 'k' && c.color === color) return FILES[f] + (8 - r);
  }
  return null;
}

function paint() {
  const inCheckSq = game.inCheck() ? kingSquare(game.turn()) : null;
  const targets = new Map(legal.map((m) => [m.to, m]));
  for (const sq in sqEls) {
    const el = sqEls[sq];
    const t = targets.get(sq);
    el.classList.toggle('sel', sq === selected);
    el.classList.toggle('last', !!lastMove && (sq === lastMove.from || sq === lastMove.to));
    el.classList.toggle('target', !!t);
    el.classList.toggle('cap', !!t && (!!t.captured || t.flags.includes('e')));
    el.classList.toggle('check', sq === inCheckSq);
    el.classList.toggle('infected', infected.has(sq));
  }
}

function slide(from, to, ms = 170) {
  const el = sqEls[to];
  const img = el.querySelector('.piece:not(.ghost)');
  if (!img) return;
  const dx = (fileIdx(from) - fileIdx(to)) * 100;
  const dy = (rankNum(to) - rankNum(from)) * 100;
  el.style.zIndex = 6;
  const a = img.animate(
    [{ transform: `translate(${dx}%, ${dy}%)` }, { transform: 'translate(0,0)' }],
    { duration: ms, easing: 'cubic-bezier(.2,.8,.2,1)' });
  a.onfinish = a.oncancel = () => { el.style.zIndex = ''; };
}

/* ───────────────────────────── Selecting & moving ───────────────────────────── */
const canAct = () => !busy && !over && game.turn() === PLAYER && !fx.isFrozen();

function select(sq) {
  selected = sq;
  legal = game.moves({ square: sq, verbose: true });
  sfx.play('select');
  paint();
}
function deselect() { selected = null; legal = []; paint(); }

function onSquareClick(sq) {
  if (!canAct()) return;
  if (selected) {
    const mv = legal.find((m) => m.to === sq);
    if (mv) {
      const queen = legal.find((m) => m.to === sq && m.promotion === 'q');
      return playerMove(queen || mv);
    }
  }
  const piece = game.get(sq);
  if (piece && piece.color === PLAYER && sq !== selected) select(sq);
  else deselect();
}

async function playerMove(mv) {
  busy = true;
  hand.setLocked(true);
  deselect();
  const id = gameId;
  prevFen = game.fen();
  await playMove(mv, PLAYER);
  if (id !== gameId || over) return;
  maybeInfect();
  if (game.isGameOver()) return endGame();
  await aiTurn(id);
}

async function aiTurn(id) {
  setStatus(`${persona.name} IS THINKING`, true);
  await fx.sleep(rand(...persona.think));
  if (id !== gameId) return;
  await new Promise((r) => setTimeout(r, 20));
  const mv = await chooseMove(game, persona);
  if (!mv || id !== gameId) return;
  await playMove(mv, ENEMY);
  if (id !== gameId) return;
  if (game.isGameOver()) return endGame();
  busy = false;
  hand.setLocked(false);
  setStatus('YOUR MOVE');
  hand.draw(1);                       // draw for the player's next turn
}

const HITSTOP = { p: 55, n: 95, b: 95, r: 130, q: 190 };

async function playMove(mv, side) {
  const toEl = sqEls[mv.to];
  const capImg = toEl.querySelector('.piece:not(.ghost)')?.cloneNode(true);
  const res = game.move(toArg(mv));
  lastMove = { from: res.from, to: res.to };
  if (side === PLAYER) lastPlayerMove = { from: res.from, to: res.to, san: res.san };
  plyCount++;
  sanList.push(res.san);
  render();
  slide(res.from, res.to);
  if (res.flags.includes('k') || res.flags.includes('q')) {
    const rank = side === 'w' ? 1 : 8;
    res.flags.includes('k') ? slide('h' + rank, 'f' + rank) : slide('a' + rank, 'd' + rank);
  }
  if (capImg) {
    capImg.classList.add('ghost');
    toEl.appendChild(capImg);
    fx.after(340, () => capImg.remove());
  }
  updateMoveList();

  // ── SPREAD: an infected square kills the piece that landed on it ──
  if (infected.has(res.to)) {
    const victim = game.get(res.to);
    if (victim && victim.type !== 'k') {
      game.remove(res.to);
      render();
      fx.markSquares([res.to], 'mark-purge', 900);
      fx.glitchBurst(0.9, 280);
      fx.bumpHeat(0.4);
      sfx.play('infect');
    }
  }

  // ── juice ──
  const dx = fileIdx(res.to) - fileIdx(res.from);
  const dy = rankNum(res.from) - rankNum(res.to);
  let hs = 0, power = 0.18;
  if (res.captured) {
    const v = VAL[res.captured];
    hs = HITSTOP[res.captured] ?? 55;
    power = 0.4 + (v / 900) * 0.9;
    fx.bumpHeat((v / 900) * 0.5 + 0.08);
    fx.markSquares([res.to], 'mark-hit', 520);
    sfx.play('capture', { piece: res.captured });
    if (fx.getCorruption() > 0.3 && Math.random() < 0.6) fx.glitchBurst(fx.getCorruption());
  } else {
    sfx.play('move');
  }
  if (res.promotion) { hs = Math.max(hs, 140); power += 0.3; fx.flash('rgba(255,255,255,.35)', 200); }
  if (game.isCheckmate()) { hs = 340; power = 1.5; }
  else if (game.inCheck()) { hs += 70; power += 0.2; fx.bumpHeat(0.3); sfx.play('check'); }
  await fx.impact({ dx, dy, power, hitstop: hs, ms: 200 + power * 150 });

  react(res, side);
}

/* ───────────────────────────── Dialogue reactions ───────────────────────────── */
function speak(kind, { priority = false, mood } = {}) {
  const arr = persona.lines[kind];
  if (!arr) return;
  fx.say(pick(arr), { speaker: persona.name, mood: mood ?? persona.mood, priority });
  lastSayPly = plyCount;
}

function react(res, side) {
  if (game.isGameOver()) return;
  const quiet = plyCount - lastSayPly < 2;
  if (game.inCheck()) {
    if (side === ENEMY) {
      speak('check', { priority: true });
      if (persona.key === 'nosoi' && Math.random() < 0.5) fx.kingPulse(2600);
    } else speak('hurt', { priority: true });
    return;
  }
  if (res.captured && !quiet) {
    if (side === ENEMY) { if (Math.random() < 0.55) speak('capture'); }
    else if (VAL[res.captured] >= 300 || Math.random() < 0.35) speak('hurt');
  }
}

/* ───────────────────────────── Infection (board corruption) ───────────────────────────── */
function neighbors(sq) {
  const f = fileIdx(sq), r = rankNum(sq), out = [];
  for (let df = -1; df <= 1; df++) for (let dr = -1; dr <= 1; dr++) {
    if (!df && !dr) continue;
    const nf = f + df, nr = r + dr;
    if (nf >= 0 && nf < 8 && nr >= 1 && nr <= 8) out.push(FILES[nf] + nr);
  }
  return out;
}

function maybeInfect(force = false) {
  if (!persona.infectEvery && !force) return;
  if (!force && (plyCount % persona.infectEvery > 1)) return;
  if (infected.size >= 16) return;
  const state = { infected: [...infected], corruption: fx.getCor
