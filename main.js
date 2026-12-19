/* ============================================================================
   main.js — board, chess.js engine glue, AI, personas, card-cast context
   ----------------------------------------------------------------------------
   You play White (bottom). Click a piece, then a highlighted square.
   Debug panel (backtick ` toggles it): jump between Martin / Coach / Nosoi,
   toggle the King in Yellow, drag the corruption slider, fire test juice.
   ========================================================================== */
// chess.js as an ES module from the CDN (pinned). Swap for a local copy if you go offline.
import { Chess } from 'https://cdn.jsdelivr.net/npm/chess.js@1.4.0/+esm';
import { fx, sfx } from './effects.js';
import { createHand, resolveCast } from './cards.js';

/* ───────────────────────────── Asset paths ─────────────────────────────
   Piece SVGs are Lichess-style: wK.svg … wP.svg, bK.svg … bP.svg.
   This path is resolved relative to index.html (NOT this file).
   Change PIECES_DIR if your repo keeps them elsewhere.                     */
const PIECES_DIR = './assets/pieces/';
const pieceUrl = (code) => `${PIECES_DIR}${code}.svg`; // code like 'wK', 'bP'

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

/* ───────────────────────────── Personas ─────────────────────────────
   state: CSS corruption tier ('none' | 'mild' | 'spread'); base: 0..1
   depth: search depth; blunder: chance of a random move; noise: eval fuzz (cp)
   chaos: chance of a "corrupted" violent move; infectEvery: plies between
   board infections (0 = never).  Circle numbers are placeholders — adjust.  */
const PERSONAS = {
  martin: {
    key: 'martin', name: 'MARTIN', circle: 'CIRCLE I', sub: 'The Friendly Bot',
    state: 'none', base: 0.04, depth: 1, blunder: 0.22, noise: 45, chaos: 0, infectEvery: 0,
    think: [450, 900], mood: '',
    intro: ["Hi! I'm Martin. Welcome to the ladder. Let's start with a nice, friendly opening.", '...Is it just me, or is the board humming?'],
    lines: {
      capture: ["Oops! I'll just take that.", 'Good trade for me!', 'Material is material!'],
      hurt: ['Ow! Okay. That was a good one.', "You're really good at this, huh."],
      check: ['Check! Sorry! Check.'],
      spread: ['Why is that square... shaking?'],
      win: ['I won? I... did not feel good about that.'],
      lose: ['Good game! Please, be careful out there.'],
      draw: ['A draw. Everything is so quiet now.'],
    },
  },
  coach: {
    key: 'coach', name: 'COACH ▒▒▒▒', circle: 'CIRCLE V', sub: 'Mid-Spread Instructor',
    state: 'mild', base: 0.45, depth: 2, blunder: 0.05, noise: 10, chaos: 0.08, infectEvery: 6,
    think: [600, 1100], mood: 'warn',
    intro: ['Welcome back, st▒dent. Today\'s lesson: resignation.', "Don't mind the static. It's part of the cur▒iculum now."],
    lines: {
      capture: ['Taking pieces is a lesson in loss.', 'Annotate that. Cry later.', 'Another ▒ for the notebook.'],
      hurt: ['Careful. Anger is just... noise.', 'You hit me. Why does it feel like relief?'],
      check: ['Check. Pay attention.'],
      spread: ['Class dismissed. The board is ▒▒ spreading.', 'Do you hear it? Between the moves?'],
      win: ['Lesson over. Stay for the next one.'],
      lose: ['Student... surpasses... ▒ ▒ please keep going.'],
      draw: ['Detention. Forever.'],
    },
  },
  nosoi: {
    key: 'nosoi', name: 'NOSOI', circle: 'CIRCLE IX', sub: 'SPREAD.',
    state: 'spread', base: 0.86, depth: 3, blunder: 0, noise: 0, chaos: 0.12, infectEvery: 3,
    think: [700, 1300], mood: 'spread',
    intro: ['SPREAD.', 'I WAS IN THE LADDER BEFORE THE LADDER.'],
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

/* ───────────────────────────── Engine (tiny alpha-beta) ───────────────────────────── */
function evaluate(chess) {
  let s = 0;
  const b = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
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
  }
  return s;
}

const orderMoves = (moves) =>
  moves.sort((a, b) => scoreOrder(b) - scoreOrder(a));
const scoreOrder = (m) =>
  (m.captured ? VAL[m.captured] * 10 - VAL[m.piece] : 0) + (m.promotion ? 800 : 0) + (m.san.includes('+') ? 50 : 0);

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

/** Score every root move (noise>0 → full window so scores are comparable). */
function scoreRoot(chess, depth, fullWindow) {
  const moves = orderMoves(chess.moves({ verbose: true }));
  nodeBudget = 60000; // safety net so Nosoi never hangs the tab
  let alpha = -Infinity;
  return moves.map((m) => {
    chess.move(toArg(m));
    const sc = -negamax(chess, depth - 1, fullWindow ? -Infinity : -Infinity, fullWindow ? Infinity : -alpha);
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

function chooseMove(chess, p) {
  const moves = chess.moves({ verbose: true });
  if (!moves.length) return null;
  if (Math.random() < p.blunder) return pick(moves);
  if (Math.random() < p.chaos) {
    // "Corrupted" move: violence first — captures/checks, else anything.
    const spicy = moves.filter((m) => m.captured || m.san.includes('+'));
    return pick(spicy.length ? spicy : moves);
  }
  const scored = scoreRoot(chess, p.depth, p.noise > 0);
  scored.sort((a, b) => b.sc - a.sc);
  const top = scored[0].sc;
  const pool = scored.filter((x) => top - x.sc <= p.noise);
  return pick(pool).m;
}

/* ───────────────────────────── State ───────────────────────────── */
let game = new Chess();
let persona = PERSONAS.martin;
let selected = null;
let legal = [];
let lastMove = null;
let busy = false;
let over = false;
let gameId = 0;
let plyCount = 0;
let lastSayPly = -99;
let cooldown = 0;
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
      if (f === 0) el.dataset.r = r;       // rank label (left column)
      if (r === 1) el.dataset.f = FILES[f]; // file label (bottom row)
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
    // Path wrong? Fail soft with a letter and tell the console where we looked.
    console.warn(`[NOC] Missing piece SVG: ${img.src} — adjust PIECES_DIR in js/main.js`);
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
      // Promotion: auto-queen (4 verbose moves share from/to; we take the queen one).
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
  await playMove(mv, PLAYER);
  if (id !== gameId || over) return;
  if (cooldown > 0) { cooldown--; hand.setCooldown(cooldown); }
  maybeInfect();
  if (game.isGameOver()) return endGame();
  await aiTurn(id);
}

async function aiTurn(id) {
  setStatus(`${persona.name} IS THINKING`, true);
  await fx.sleep(rand(...persona.think));
  if (id !== gameId) return;
  await new Promise((r) => setTimeout(r, 20)); // let the browser paint before the search
  const mv = chooseMove(game, persona);
  if (!mv || id !== gameId) return;
  await playMove(mv, ENEMY);
  if (id !== gameId) return;
  if (game.isGameOver()) return endGame();
  busy = false;
  hand.setLocked(false);
  setStatus('YOUR MOVE');
}

const HITSTOP = { p: 55, n: 95, b: 95, r: 130, q: 190 };

async function playMove(mv, side) {
  const toEl = sqEls[mv.to];
  const capImg = toEl.querySelector('.piece:not(.ghost)')?.cloneNode(true);
  const res = game.move(toArg(mv));
  lastMove = { from: res.from, to: res.to };
  plyCount++;
  sanList.push(res.san);
  render();
  slide(res.from, res.to);
  if (res.flags.includes('k') || res.flags.includes('q')) {            // castling rook
    const rank = side === 'w' ? 1 : 8;
    res.flags.includes('k') ? slide('h' + rank, 'f' + rank) : slide('a' + rank, 'd' + rank);
  }
  if (capImg) {                                                          // dying ghost
    capImg.classList.add('ghost');
    toEl.appendChild(capImg);
    fx.after(340, () => capImg.remove());
  }
  updateMoveList();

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
  if (game.isGameOver()) return;             // endGame() speaks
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

/** Visual only for now: infected squares crawl, flicker, and tint pieces.
 *  Hook for later: make them affect movement, hide pieces, etc. */
function maybeInfect() {
  if (!persona.infectEvery || plyCount % persona.infectEvery > 1 || infected.size >= 16) return;
  const pool = infected.size && Math.random() < 0.7
    ? [...infected].flatMap(neighbors).filter((s) => !infected.has(s))
    : Object.keys(sqEls).filter((s) => !infected.has(s));
  if (!pool.length) return;
  const sq = pick(pool);
  infected.add(sq);
  paint();
  fx.glitchBurst(0.8, 240);
  fx.bumpHeat(0.15);
  sfx.play('infect');
  if (infected.size === 1) fx.banner('SPREAD.', `SIGNAL BLEED AT ${sq.toUpperCase()}`, 1800, 'spread');
  if (plyCount - lastSayPly >= 3) speak('spread', { mood: 'spread' });
  updateInfectedUI();
}

function purge(n = 1) {
  const list = [...infected];
  for (let i = 0; i < n && list.length; i++) {
    const sq = list.splice(Math.floor(Math.random() * list.length), 1)[0];
    infected.delete(sq);
    fx.markSquares([sq], 'mark-purge', 800);
  }
  paint();
  updateInfectedUI();
}

/* ───────────────────────────── Card context ───────────────────────────── */
function attackers(sq, color) {
  try { return game.attackers(sq, color); } catch { return []; }
}

function enemyPieces() {
  const out = [];
  game.board().forEach((row, r) => row.forEach((c, f) => {
    if (c && c.color === ENEMY && c.type !== 'k') out.push({ sq: FILES[f] + (8 - r), type: c.type });
  }));
  return out;
}

const analysis = {
  bestMove() {
    if (game.turn() !== PLAYER) return null;
    const m = searchBest(game, 2);
    return m && { from: m.from, to: m.to, san: m.san };
  },
  threatened: () => enemyPieces().filter((p) => attackers(p.sq, PLAYER).length).map((p) => p.sq),
  hanging() {
    return enemyPieces().filter((p) => {
      const atk = attackers(p.sq, PLAYER);
      if (!atk.length) return false;
      if (!attackers(p.sq, ENEMY).length) return true;          // undefended
      const cheapest = Math.min(...atk.map((s) => VAL[game.get(s).type]));
      return cheapest < VAL[p.type];                              // trade up
    }).map((p) => p.sq);
  },
  legalMoves: () => (game.turn() === PLAYER ? game.moves({ verbose: true }) : []),
  controlled: () => Object.keys(sqEls).filter((s) => attackers(s, ENEMY).length),
};

const SVG_NS = 'http://www.w3.org/2000/svg';
function arrow(from, to, cls = '', ms = 2400) {
  const layer = $('#arrows');
  const c = (sq) => ({ x: fileIdx(sq) + 0.5, y: 8 - rankNum(sq) + 0.5 });
  const a = c(from), b = c(to);
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const ux = (b.x - a.x) / len, uy = (b.y - a.y) / len;
  const head = 0.42, wid = 0.2;
  const bx = b.x - ux * head, by = b.y - uy * head;
  const g = document.createElementNS(SVG_NS, 'g');
  g.setAttribute('class', `arrow ${cls}`);
  const line = document.createElementNS(SVG_NS, 'line');
  line.setAttribute('x1', a.x + ux * 0.2); line.setAttribute('y1', a.y + uy * 0.2);
  line.setAttribute('x2', bx); line.setAttribute('y2', by);
  const tri = document.createElementNS(SVG_NS, 'polygon');
  tri.setAttribute('points',
    `${b.x - ux * 0.1},${b.y - uy * 0.1} ${bx - uy * wid},${by + ux * wid} ${bx + uy * wid},${by - ux * wid}`);
  g.append(line, tri);
  layer.appendChild(g);
  fx.after(ms, () => g.remove());
}

function makeCtx() {
  return {
    fx,
    persona,
    say: (text, opts = {}) => { void fx.say(text, { speed: 22, priority: true, ...opts }); },
    board: { mark: fx.markSquares, arrow },
    analysis,
    corrupt: (d) => fx.setBase(clamp(fx.getBase() + d)),
    purge,
    refundCooldown: () => { cooldown = Math.max(0, cooldown - 1); hand.setCooldown(cooldown); },
  };
}

async function onCast(ids) {
  if (!canAct()) return;
  busy = true;
  hand.setLocked(true);
  deselect();
  const spec = resolveCast(ids);
  cooldown = spec.cooldown;               // set BEFORE run so refunds can reduce it
  hand.setCooldown(cooldown);
  ids.forEach((id) => hand.pulse(id));
  sfx.play('cast', { ids });
  const id = gameId;
  try { await spec.run(makeCtx()); } catch (e) { console.error(e); }
  if (id !== gameId) return;
  busy = false;                            // casting does NOT consume your turn
  hand.setLocked(false);
}

/* ───────────────────────────── UI helpers ───────────────────────────── */
function setStatus(text, thinking = false) {
  $('#status').textContent = text;
  $('#status').classList.toggle('thinking', thinking);
}

function updateMoveList() {
  const rows = [];
  for (let i = 0; i < sanList.length; i += 2) {
    rows.push(`<li><span>${i / 2 + 1}.</span> ${sanList[i]} <em>${sanList[i + 1] ?? ''}</em></li>`);
  }
  const ol = $('#moves');
  ol.innerHTML = rows.join('');
  ol.scrollTop = ol.scrollHeight;
}

function updateInfectedUI() { $('#infect-count').textContent = String(infected.size).padStart(2, '0'); }

function updatePlate() {
  $('#opp-name').textContent = persona.name;
  $('#opp-name').dataset.text = persona.name;
  $('#opp-circle').textContent = persona.circle;
  $('#opp-sub').textContent = persona.sub;
  document.querySelectorAll('[data-persona]').forEach((b) =>
    b.classList.toggle('on', b.dataset.persona === persona.key));
}

/* ───────────────────────────── Game flow ───────────────────────────── */
function endGame() {
  over = true;
  busy = true;
  let title, sub, kind;
  if (game.isCheckmate()) {
    const playerWon = game.turn() !== PLAYER;
    title = playerWon ? 'THE LADDER HOLDS' : 'SIGNAL LOST';
    sub = playerWon ? `${persona.name} IS PURGED` : `${persona.name} SPREADS`;
    kind = playerWon ? 'win' : 'lose';
    speak(playerWon ? 'lose' : 'win', { priority: true });
    if (!playerWon && persona.key === 'nosoi') fx.setKing(true, true);
  } else {
    title = 'STATIC'; sub = 'DRAW'; kind = 'draw';
    speak('draw', { priority: true });
  }
  fx.glitchBurst(1, 400);
  setStatus(title);
  fx.after(900, () => {
    const box = $('#result');
    box.className = `show ${kind}`;
    $('#result-title').textContent = title;
    $('#result-title').dataset.text = title;
    $('#result-sub').textContent = sub;
  });
}

function newGame(key = persona.key) {
  gameId++;
  persona = PERSONAS[key];
  game = new Chess();
  selected = null; legal = []; lastMove = null;
  busy = false; over = false; plyCount = 0; lastSayPly = -99; cooldown = 0;
  infected.clear(); sanList.length = 0;
  hand.setCooldown(0); hand.setLocked(false); hand.clear();
  fx.setCorruption(persona.base, persona.state);
  fx.bumpHeat(-2);                          // reset heat
  fx.setKing(false, true);                  // clears king class + debug lock
  $('#result').className = '';
  $('#arrows').innerHTML = '';
  document.querySelectorAll('.fx-layer').forEach((n) => n.remove());
  document.querySelectorAll('#board .sq').forEach((el) => {
    [...el.querySelectorAll('.piece')].forEach((p) => p.remove());
  });
  $('#corrupt-slider').value = Math.round(persona.base * 100);
  updatePlate(); updateMoveList(); updateInfectedUI(); setStatus('YOUR MOVE');
  render();
  fx.glitchBurst(0.6, 220);
  if (persona.key === 'nosoi') fx.banner('SPREAD.', 'NOSOI HAS ENTERED THE LADDER', 2200, 'spread');
  fx.say(persona.intro[0], { speaker: persona.name, mood: persona.mood, priority: true });
  persona.intro.slice(1).forEach((l) => fx.say(l, { speaker: persona.name, mood: persona.mood }));
}

/* ───────────────────────────── Debug panel ───────────────────────────── */
function bindDebug() {
  document.querySelectorAll('[data-persona]').forEach((b) =>
    b.addEventListener('click', () => newGame(b.dataset.persona)));
  $('#dbg-new').addEventListener('click', () => newGame());
  $('#dbg-king').addEventListener('click', () => {
    fx.setKing(!fx.isKing(), true);
    if (fx.isKing()) fx.say('H̷a̷s̷t̷u̷r̷.', { speaker: 'THE KING', mood: 'king', priority: true });
  });
  $('#corrupt-slider').addEventListener('input', (e) => fx.setBase(e.target.value / 100));
  $('#dbg-heat').addEventListener('click', () => fx.bumpHeat(0.5));
  $('#dbg-glitch').addEventListener('click', () => fx.glitchBurst(1, 300));
  $('#dbg-hit').addEventListener('click', () => fx.impact({ dx: 1, dy: -0.4, power: 1, hitstop: 190 }));
  $('#result-retry').addEventListener('click', () => newGame());
  window.addEventListener('keydown', (e) => {
    if (e.key === '`') $('#debug').classList.toggle('hidden');
    if (e.shiftKey && e.code === 'Digit1') newGame('martin');
    if (e.shiftKey && e.code === 'Digit2') newGame('coach');
    if (e.shiftKey && e.code === 'Digit3') newGame('nosoi');
  });
}

/* ───────────────────────────── Boot ───────────────────────────── */
fx.init();
buildBoard();
hand = createHand({
  root: $('#hand'),
  castBtn: $('#cast'),
  clearBtn: $('#clear'),
  previewEl: $('#cast-preview'),
  artUrl: pieceUrl,
  onCast,
});
bindDebug();
setInterval(() => {                         // corruption meter readout
  const e = fx.getCorruption();
  $('#meter-fill').style.width = `${(e * 100).toFixed(0)}%`;
  $('#meter-num').textContent = `${(e * 100).toFixed(0)}%`;
}, 120);
newGame('martin');

// Handy for poking around in the console.
window.noc = { fx, newGame, get game() { return game; }, PERSONAS };
