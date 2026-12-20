/* ============================================================================
   cards.js — starter deck, dual-cast combos, and the deckbuilder hand UI
   ----------------------------------------------------------------------------
   Cards are SPENT when cast (the deckbuilder cost). Each card also carries a
   `corrupt` delta applied by main.js at cast time.

   ctx (built by main.js):
     ctx.fx                              effects namespace
     ctx.say(text, opts)                 fire-and-forget dialogue
     ctx.board.mark(squares, cls, ms, {stagger,label})
     ctx.board.arrow(from, to, cls, ms)
     ctx.analysis.bestMove()             async -> {from,to,san} | null
     ctx.analysis.bestMoves(n)           async -> [{from,to,san}, ...]
     ctx.analysis.enemyBest()            async -> {from,to,san} | null
     ctx.analysis.hanging()              sync -> [squares]
     ctx.analysis.threatened()           sync -> [squares]
     ctx.analysis.legalMoves()           sync -> [{from,to}, ...]
     ctx.analysis.controlled()           sync -> [squares]
     ctx.analysis.eval()                 sync -> number (pawns, + = player ahead)
     ctx.analysis.trades()               sync -> [dest squares]
     ctx.analysis.safest()               sync -> square | null
     ctx.analysis.lastBlunder()          async -> {from,to,san} | null
     ctx.undoLastPlayerMove()            sync -> bool
     ctx.killSquare(sq)                  sync -> bool
     ctx.drawCard()                      draws 1 card into hand
     ctx.purge(n)                        cleanses n infected squares
     ctx.corrupt(delta)                  nudge base corruption
   ========================================================================== */

const ART = { martin: 'wP', nelson: 'wR', drwolf: 'wB', levy: 'wN', hikaru: 'wQ', magnus: 'wK', mittens: 'bQ', king: 'bK' };

export const CARDS = [
  /* ── MARTIN — the starter, the book ─────────────────────────────────── */
  {
    id: 'martin', name: 'MARTIN', title: 'The Book', circle: 'TUTORIAL',
    art: ART.martin, tag: 'beat', accent: '#8dffb0', corrupt: -0.04,
    text: 'Flips to the best line. Draws the move.',
    async cast(ctx, { quiet = false } = {}) {
      const { fx, board, analysis } = ctx;
      fx.layer('book', 1500);
      const best = await analysis.bestMove();
      if (best) {
        board.mark([best.from], 'mark-book', 2600);
        board.mark([best.to], 'mark-book', 2600, { stagger: 120 });
        board.arrow(best.from, best.to, 'arrow-book', 2600);
        if (!quiet) ctx.say(`Book says ${best.san}. Trust the book.`, { speaker: 'MARTIN' });
      } else if (!quiet) {
        ctx.say('The book has no pages left for this.', { speaker: 'MARTIN' });
      }
      await fx.impact({ dx: 1, dy: 0, power: 0.5, hitstop: 70 });
      await fx.sleep(450);
    },
  },

  /* ── NELSON — the defensive line ────────────────────────────────────── */
  {
    id: 'nelson', name: 'NELSON', title: 'The Defensive Line', circle: 'DEFENSIVE LINE',
    art: ART.nelson, tag: 'save', accent: '#7fd8ff', corrupt: -0.06,
    text: 'Pings everything the enemy attacks. Purges 1 infected square.',
    async cast(ctx, { quiet = false } = {}) {
      const { fx, board, analysis } = ctx;
      fx.layer('radar', 1400);
      const controlled = analysis.controlled();
      board.mark(controlled, 'mark-threat', 2400, { stagger: 60 });
      ctx.purge(1);
      if (!quiet) {
        ctx.say(controlled.length
          ? `Line held. ${controlled.length} squares in their sights.`
          : 'The line is quiet. For now.', { speaker: 'NELSON' });
      }
      await fx.impact({ dx: 0, dy: 1, power: 0.55, hitstop: 80 });
      await fx.sleep(450);
    },
  },

  /* ── DR. WOLF — the lesson ──────────────────────────────────────────── */
  {
    id: 'drwolf', name: 'DR. WOLF', title: 'The Lesson', circle: 'LESSON HALL',
    art: ART.drwolf, tag: 'save', accent: '#7fd8ff', corrupt: -0.05,
    text: 'Reads your last move. If it blundered, take it back. If it was right, show the next one.',
    async cast(ctx, { quiet = false } = {}) {
      const { fx, board, analysis } = ctx;
      fx.layer('lesson', 1500);
      const blunder = await analysis.lastBlunder();
      if (blunder && ctx.undoLastPlayerMove()) {
        board.mark([blunder.from], 'mark-purge', 2400, { stagger: 120 });
        board.mark([blunder.to], 'mark-purge', 2400, { stagger: 180 });
        if (!quiet) ctx.say('We do not move there. We annotate. We try again.',
          { speaker: 'DR. WOLF', mood: 'warn' });
      } else {
        const best = await analysis.bestMove();
        if (best) board.mark([best.to], 'mark-book', 2400, { label: 'BEST' });
        ctx.drawCard();
        if (!quiet) ctx.say('That was sound. Draw a card. Continue.',
          { speaker: 'DR. WOLF' });
      }
      await fx.impact({ dx: 0, dy: -1, power: 0.55, hitstop: 90, flash: 'rgba(127,216,255,.25)' });
      await fx.sleep(500);
    },
  },

  /* ── LEVY — the lazer ───────────────────────────────────────────────── */
  {
    id: 'levy', name: 'LEVY', title: 'Gotham Signal', circle: 'TACTICS FLOOR',
    art: ART.levy, tag: 'recruit', accent: '#ffd36b', corrupt: 0.02,
    text: 'Spotlights hanging pieces. FIRES THE LAZER at the worst one.',
    async cast(ctx, { quiet = false } = {}) {
      const { fx, board, analysis } = ctx;
      fx.layer('gotham', 1600);
      const hang = analysis.hanging();
      board.mark(hang, 'mark-blunder', 2600, { stagger: 120, label: 'BLUNDER' });
      let killed = null;
      if (hang.length) {
        // Most valuable hanging piece gets lazed.
        killed = hang[hang.length - 1];
        board.mark([killed], 'mark-lazer', 1800, { label: 'LAZER' });
        ctx.killSquare(killed);
        if (!quiet) ctx.say('OH NO. OH NO. THAT PIECE IS JUST... HANGING THERE.',
          { speaker: 'LEVY', mood: 'warn' });
      } else if (!quiet) {
        ctx.say('Nothing hanging. They actually defended everything. Rude.',
          { speaker: 'LEVY' });
      }
      await fx.impact({ dx: 0, dy: -1, power: 0.6, hitstop: 90, flash: 'rgba(255,211,107,.35)' });
      await fx.sleep(500);
    },
  },

  /* ── HIKARU — bullet mode ───────────────────────────────────────────── */
  {
    id: 'hikaru', name: 'HIKARU', title: 'Bullet Mode', circle: 'BULLET ARENA',
    art: ART.hikaru, tag: 'beat', accent: '#ff9bd2', corrupt: 0.04,
    text: 'Every legal move lights up in a wave. Draws a card.',
    async cast(ctx, { quiet = false } = {}) {
      const { fx, board, analysis } = ctx;
      fx.layer('bullet', 1100);
      const dests = [...new Set(analysis.legalMoves().map((m) => m.to))];
      board.mark(dests, 'mark-bullet', 1500, { stagger: 14 });
      if (!quiet) ctx.say('Premove. Premove. Premove. You are way too slow.',
        { speaker: 'HIKARU' });
      ctx.drawCard();
      await fx.impact({ dx: 1, dy: 0.2, power: 0.45, hitstop: 60 });
      await fx.sleep(380);
    },
  },

  /* ── MAGNUS — the endgame ───────────────────────────────────────────── */
  {
    id: 'magnus', name: 'MAGNUS', title: 'The Endgame', circle: 'ENDGAME STUDY',
    art: ART.magnus, tag: 'beat', accent: '#e8e8e8', corrupt: 0.03,
    text: 'If you are ahead: marks every simplifying trade. If not: marks the safest move.',
    async cast(ctx, { quiet = false } = {}) {
      const { fx, board, analysis } = ctx;
      fx.layer('endgame', 1500);
      const ev = analysis.eval();
      if (ev > 0) {
        const trades = analysis.trades();
        board.mark(trades, 'mark-endgame', 2400, { stagger: 90, label: 'TRADE' });
        if (!quiet) ctx.say('You are ahead. Trade. Every piece you remove is one they cannot use.',
          { speaker: 'MAGNUS' });
      } else {
        const safe = analysis.safest();
        if (safe) board.mark([safe], 'mark-endgame', 2400, { label: 'SAFE' });
        if (!quiet) ctx.say('You are not ahead. Do not trade. Wait for the mistake.',
          { speaker: 'MAGNUS' });
      }
      await fx.impact({ dx: -0.5, dy: 0.5, power: 0.65, hitstop: 90 });
      await fx.sleep(480);
    },
  },

  /* ── MITTENS — the oracle ───────────────────────────────────────────── */
  {
    id: 'mittens', name: 'MITTENS', title: 'The Oracle', circle: "CAT'S PERCH",
    art: ART.mittens, tag: 'beat', accent: '#c8a8ff', corrupt: 0.06,
    text: 'The cat already knows. Marks the enemy\'s best reply.',
    async cast(ctx, { quiet = false } = {}) {
      const { fx, board, analysis } = ctx;
      fx.layer('oracle', 1600);
      const reply = await analysis.enemyBest();
      if (reply) {
        board.mark([reply.from], 'mark-oracle', 2800, { stagger: 100 });
        board.mark([reply.to], 'mark-oracle', 2800, { stagger: 180 });
        board.arrow(reply.from, reply.to, 'arrow-oracle', 2800);
        if (!quiet) ctx.say('The cat already knows what you will play. It is not impressed.',
          { speaker: 'MITTENS', mood: 'warn' });
      } else if (!quiet) {
        ctx.say('The cat is asleep. For now.', { speaker: 'MITTENS' });
      }
      await fx.impact({ dx: 0, dy: -0.6, power: 0.7, hitstop: 100 });
      await fx.sleep(520);
    },
  },

  /* ── THE KING IN YELLOW — unbound ───────────────────────────────────── */
  {
    id: 'king', name: 'THE KING', title: 'In Yellow', circle: '???',
    art: ART.king, tag: null, accent: '#f2d200', unbound: true, corrupt: 0.2,
    text: 'Shows what the enemy sees. The signal bleeds.',
    async cast(ctx, { quiet = false } = {}) {
      const { fx, board, analysis } = ctx;
      fx.layer('yellow', 2000);
      fx.kingPulse(3200);
      board.mark(analysis.controlled(), 'mark-yellow', 3000, { stagger: 10 });
      fx.glitchBurst(0.9, 320);
      if (!quiet) ctx.say('H̷a̷s̷t̷u̷r̷ ... have you seen the Yellow Sign?',
        { speaker: 'THE KING', mood: 'king' });
      await fx.impact({ dx: 0, dy: 0, power: 1.1, hitstop: 160, ms: 420, flash: 'rgba(242,210,0,.5)' });
      await fx.sleep(650);
    },
  },
];

export const CARD_BY_ID = Object.fromEntries(CARDS.map((c) => [c.id, c]));

/* ───────────────────────────── Dual-cast combos ───────────────────────────── */
export const comboKey = (a, b) => [a, b].sort().join('+');

const COMBOS = {
  [comboKey('levy', 'martin')]: {
    name: 'GOTHAM GAMBIT BOOK',
    sub: 'LEVY + MARTIN',
    line: ['LEVY', 'Martin, read the line. I will point at the blunder.'],
    async run(ctx) {
      const { fx } = ctx;
      fx.banner('GOTHAM GAMBIT BOOK', 'LEVY + MARTIN', 2000);
      await Promise.all([
        CARD_BY_ID.martin.cast(ctx, { quiet: true }),
        CARD_BY_ID.levy.cast(ctx, { quiet: true }),
      ]);
      ctx.corrupt(-0.12);
      ctx.purge(3);
      await fx.impact({ dx: 1, dy: -1, power: 1, hitstop: 130, ms: 360 });
    },
  },
  [comboKey('hikaru', 'nelson')]: {
    name: 'BULLET RADAR',
    sub: 'NELSON + HIKARU',
    line: ['NELSON', 'Hikaru, go fast. I will keep the sky clear.'],
    async run(ctx) {
      const { fx } = ctx;
      fx.banner('BULLET RADAR', 'NELSON + HIKARU', 2000);
      await Promise.all([
        CARD_BY_ID.nelson.cast(ctx, { quiet: true }),
        CARD_BY_ID.hikaru.cast(ctx, { quiet: true }),
      ]);
      ctx.corrupt(-0.08);
      ctx.purge(2);
      await fx.impact({ dx: 1, dy: 1, power: 1, hitstop: 110, ms: 340 });
    },
  },
  [comboKey('martin', 'martin')]: {
    name: 'THE BOOK, TWICE',
    sub: 'MARTIN + MARTIN',
    line: ['MARTIN', 'Two books. Read the whole line.'],
    async run(ctx) {
      const { fx, board, analysis } = ctx;
      fx.layer('book', 1500);
      fx.banner('THE BOOK, TWICE', 'MARTIN + MARTIN', 2000);
      const bests = await analysis.bestMoves(3);
      bests.forEach((b, i) => {
        board.mark([b.from], 'mark-book', 2800, { stagger: i * 120 });
        board.mark([b.to], 'mark-book', 2800, { stagger: i * 120 + 80 });
        board.arrow(b.from, b.to, 'arrow-book', 2800);
      });
      await fx.impact({ dx: 1, dy: 0, power: 0.8, hitstop: 100 });
    },
  },
  [comboKey('levy', 'levy')]: {
    name: 'DOUBLE LAZER',
    sub: 'LEVY + LEVY',
    line: ['LEVY', 'Two lazers. Two blunders. OH NO.'],
    async run(ctx) {
      const { fx, board, analysis } = ctx;
      fx.layer('gotham', 1600);
      fx.banner('DOUBLE LAZER', 'LEVY + LEVY', 2000);
      const hang = analysis.hanging();
      board.mark(hang, 'mark-blunder', 2600, { stagger: 100, label: 'BLUNDER' });
      // Laze up to two hanging pieces (most valuable first).
      const targets = hang.slice(-2).reverse();
      targets.forEach((sq, i) => {
        board.mark([sq], 'mark-lazer', 1800, { stagger: i * 180, label: 'LAZER' });
        ctx.killSquare(sq);
      });
      await fx.impact({ dx: 0, dy: -1, power: 1, hitstop: 140 });
    },
  },
};

function palliMask(otherId) {
  return {
    name: 'PALLID MASK',
    sub: `THE KING + ${CARD_BY_ID[otherId].name}`,
    line: ['THE KING', 'Take the mask. Take the move. Take the signal.'],
    async run(ctx) {
      const { fx } = ctx;
      fx.banner('PALLID MASK', `THE KING + ${CARD_BY_ID[otherId].name}`, 2200, 'king');
      await Promise.all([
        CARD_BY_ID.king.cast(ctx, { quiet: true }),
        CARD_BY_ID[otherId].cast(ctx, { quiet: true }),
      ]);
      ctx.corrupt(0.1);
      fx.bumpHeat(0.5);
      await fx.impact({ dx: -1, dy: 0.4, power: 1.3, hitstop: 200, ms: 480, flash: 'rgba(242,210,0,.55)' });
    },
  };
}

function resonance(a, b) {
  return {
    name: 'RESONANCE',
    sub: `${CARD_BY_ID[a].name} + ${CARD_BY_ID[b].name}`,
    line: [CARD_BY_ID[a].name, 'Our signals overlap. Do you feel that?'],
    async run(ctx) {
      const { fx } = ctx;
      fx.banner('RESONANCE', `${CARD_BY_ID[a].name} + ${CARD_BY_ID[b].name}`, 1800);
      await Promise.all([
        CARD_BY_ID[a].cast(ctx, { quiet: true }),
        CARD_BY_ID[b].cast(ctx, { quiet: true }),
      ]);
      ctx.corrupt(-0.04);
      await fx.impact({ dx: 1, dy: -0.5, power: 0.8, hitstop: 100 });
    },
  };
}

export function resolveCast(ids) {
  if (ids.length === 1) {
    const c = CARD_BY_ID[ids[0]];
    return { label: c.name, sub: c.title, run: (ctx) => c.cast(ctx) };
  }
  const [a, b] = ids;
  let combo;
  if (a === 'king' || b === 'king') combo = palliMask(a === 'king' ? b : a);
  else combo = COMBOS[comboKey(a, b)] ?? resonance(a, b);
  return {
    label: combo.name,
    sub: combo.sub,
    run: async (ctx) => {
      ctx.say(combo.line[1], { speaker: combo.line[0], mood: combo.name === 'PALLID MASK' ? 'king' : '' });
      await combo.run(ctx);
    },
  };
}

export function previewCast(ids) {
  if (!ids.length) return { label: '— select 1 or 2 cards —', sub: '' };
  if (ids.length === 1) return { label: CARD_BY_ID[ids[0]].name, sub: CARD_BY_ID[ids[0]].title };
  const r = resolveCast(ids);
  return { label: `COMBO: ${r.label}`, sub: r.sub };
}

/* ───────────────────────────── Deckbuilder hand UI ───────────────────────────── */
const TAG_TEXT = { beat: "BEAT 'EM", save: "SAVE 'EM", recruit: "RECRUIT 'EM" };
const HAND_CAP = 7;

export function createHand({ root, castBtn, clearBtn, previewEl, artUrl, onCast }) {
  const state = {
    deck: [], hand: [], discard: [],
    selected: [], locked: false, uidSeq: 0,
  };
  const els = new Map();

  const shuffle = (arr) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  const buildCardEl = (instance, i, total) => {
    const card = CARD_BY_ID[instance.id];
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'card' + (card.unbound ? ' unbound' : '');
    el.dataset.id = card.id;
    el.dataset.uid = instance.uid;
    const mid = (total - 1) / 2;
    const fan = (i - mid) * (total > 5 ? 40 / total : 5);
    const drop = Math.abs(i - mid) ** 2 * 5;
    el.style.setProperty('--fan', `${fan}deg`);
    el.style.setProperty('--drop', `${drop}px`);
    el.style.setProperty('--accent', card.accent);
    el.style.setProperty('--i', i);
    el.innerHTML = `
      <span class="card-inner">
        <span class="card-circle">${card.circle}</span>
        ${card.tag ? `<span class="card-tag tag-${card.tag}">${TAG_TEXT[card.tag]}</span>`
                   : `<span class="card-tag tag-unbound">UNPURIFIED</span>`}
        <span class="card-art"><img src="${artUrl(card.art)}" alt="" draggable="false"></span>
        <span class="card-name" data-text="${card.name}">${card.name}</span>
        <span class="card-title">${card.title}</span>
        <span class="card-text">${card.text}</span>
        <span class="card-sheen"></span>
        <span class="card-order"></span>
        <span class="card-key">${i + 1}</span>
      </span>`;
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width;
      const py = (e.clientY - r.top) / r.height;
      el.style.setProperty('--ry', `${((px - 0.5) * 26).toFixed(2)}deg`);
      el.style.setProperty('--rx', `${((0.5 - py) * 22).toFixed(2)}deg`);
      el.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`);
      el.style.setProperty('--my', `${(py * 100).toFixed(1)}%`);
    });
    el.addEventListener('pointerleave', () => {
      el.style.setProperty('--rx', '0deg');
      el.style.setProperty('--ry', '0deg');
    });
    el.addEventListener('click', () => toggle(instance.uid));
    return el;
  };

  const rebuild = () => {
    root.innerHTML = '';
    els.clear();
    state.hand.forEach((inst, i) => {
      const el = buildCardEl(inst, i, state.hand.length);
      root.appendChild(el);
      els.set(inst.uid, el);
    });
    render();
  };

  const render = () => {
    els.forEach((el, uid) => {
      const idx = state.selected.indexOf(uid);
      el.classList.toggle('selected', idx >= 0);
      el.querySelector('.card-order').textContent = idx >= 0 ? ['I', 'II'][idx] : '';
    });
    const ids = state.selected
      .map((u) => state.hand.find((c) => c.uid === u)?.id)
      .filter(Boolean);
    const p = previewCast(ids);
    previewEl.innerHTML = `<b>${p.label}</b><i>${p.sub}</i>`;
    previewEl.classList.toggle('combo', ids.length === 2);
    castBtn.disabled = !state.selected.length || state.locked;
    castBtn.textContent = state.selected.length === 2 ? 'DUAL CAST' : 'CAST';
    clearBtn.disabled = !state.selected.length || state.locked;
    root.classList.toggle('recharging', state.locked);
  };

  const toggle = (uid) => {
    if (state.locked) return;
    if (state.selected.includes(uid)) state.selected = state.selected.filter((u) => u !== uid);
    else {
      state.selected.push(uid);
      if (state.selected.length > 2) state.selected.shift();
    }
    render();
  };

  castBtn.addEventListener('click', async () => {
    if (castBtn.disabled) return;
    const uids = [...state.selected];
    const ids = uids.map((u) => state.hand.find((c) => c.uid === u)?.id).filter(Boolean);
    state.selected = [];
    render();
    const ok = await onCast(ids);
    if (ok) spend(uids);
  });
  clearBtn.addEventListener('click', () => { state.selected = []; render(); });

  window.addEventListener('keydown', (e) => {
    if (e.shiftKey || e.ctrlKey || e.metaKey) return;
    const n = parseInt(e.key, 10);
    if (n >= 1 && n <= state.hand.length) toggle(state.hand[n - 1].uid);
    else if (e.key === 'Enter') castBtn.click();
    else if (e.key === 'Escape') clearBtn.click();
  });

  function spend(uids) {
    const set = new Set(uids);
    const spent = [];
    state.hand = state.hand.filter((c) => {
      if (set.has(c.uid)) { spent.push(c.id); return false; }
      return true;
    });
    state.discard.push(...spent);
    state.selected = state.selected.filter((u) => !set.has(u));
    rebuild();
  }

  function draw(n = 1) {
    for (let i = 0; i < n; i++) {
      if (state.hand.length >= HAND_CAP) break;
      if (!state.deck.length) {
        if (!state.discard.length) break;
        state.deck = shuffle([...state.discar
