/* ============================================================================
   cards.js — starter deck, dual-cast combos, and the hand UI
   ----------------------------------------------------------------------------
   Cards are NON-DESTRUCTIVE: casting never removes a card from the hand. The
   only cost is a shared cooldown (counted in your own moves), handled in main.js.

   Every cast(ctx, opts) receives a context built by main.js:
     ctx.fx                      effects namespace (impact, layer, banner, ...)
     ctx.say(text, {speaker, mood})   fire-and-forget dialogue (don't await it)
     ctx.board.mark(squares, cls, ms, {stagger,label})
     ctx.board.arrow(from, to, cls, ms)
     ctx.analysis.bestMove()     -> {from,to,san} | null   (for the player)
     ctx.analysis.hanging()      -> squares of enemy pieces we could win for free
     ctx.analysis.threatened()   -> squares of enemy pieces we currently attack
     ctx.analysis.legalMoves()   -> [{from,to}, ...]
     ctx.analysis.controlled()   -> squares the enemy attacks
     ctx.corrupt(delta)          nudge base corruption (negative = purify)
     ctx.purge(n)                cleanse n infected squares
     ctx.refundCooldown()        reset the cast cooldown
   opts.quiet = true means "I'm part of a combo, skip my own dialogue/banner".
   ========================================================================== */

/** Which piece SVG each card uses as art (file codes in assets/pieces/). */
const ART = { martin: 'wP', nelson: 'wR', levy: 'wN', hikaru: 'wQ', king: 'bK' };

/* ───────────────────────────── The cards ───────────────────────────── */
export const CARDS = [
  {
    id: 'martin',
    name: 'MARTIN',
    title: 'The Opening Book',
    circle: 'CIRCLE I',
    art: ART.martin,
    tag: 'beat',            // purified → shows "Beat 'em"
    accent: '#8dffb0',
    text: 'Flips to the best line. Draws the move.',
    async cast(ctx, { quiet = false } = {}) {
      const { fx, board, analysis } = ctx;
      fx.layer('book', 1500);
      const best = analysis.bestMove();
      if (best) {
        board.mark([best.from], 'mark-book', 2600);
        board.mark([best.to], 'mark-book', 2600, { stagger: 120 });
        board.arrow(best.from, best.to, 'arrow-book', 2600);
        if (!quiet) ctx.say(`Book says ${best.san}. Trust the book. Trust me.`, { speaker: 'MARTIN' });
      } else if (!quiet) ctx.say('Hm. The book has no pages left for this.', { speaker: 'MARTIN' });
      await fx.impact({ dx: 1, dy: 0, power: 0.5, hitstop: 70 });
      await fx.sleep(500);
    },
  },
  {
    id: 'nelson',
    name: 'NELSON',
    title: 'Threat Radar',
    circle: 'CIRCLE III',
    art: ART.nelson,
    tag: 'save',            // "Save 'em"
    accent: '#7fd8ff',
    text: 'Pings everything you attack. Purges 1 infected square.',
    async cast(ctx, { quiet = false } = {}) {
      const { fx, board, analysis } = ctx;
      fx.layer('radar', 1400);
      const th = analysis.threatened();
      board.mark(th, 'mark-threat', 2400, { stagger: 90 });
      ctx.purge(1);
      if (!quiet) {
        ctx.say(th.length ? `Radar's lit. ${th.length} target${th.length > 1 ? 's' : ''} in range. Hold the line.`
                          : 'Quiet out there. Too quiet.', { speaker: 'NELSON' });
      }
      await fx.impact({ dx: 0, dy: 1, power: 0.55, hitstop: 80 });
      await fx.sleep(500);
    },
  },
  {
    id: 'levy',
    name: 'LEVY',
    title: 'Gotham Signal',
    circle: 'CIRCLE IV',
    art: ART.levy,
    tag: 'recruit',         // "Recruit 'em"
    accent: '#ffd36b',
    text: 'Spotlights hanging pieces. Free material.',
    async cast(ctx, { quiet = false } = {}) {
      const { fx, board, analysis } = ctx;
      fx.layer('gotham', 1600);
      const hang = analysis.hanging();
      board.mark(hang, 'mark-blunder', 2600, { stagger: 140, label: 'BLUNDER' });
      if (!quiet) {
        ctx.say(hang.length ? 'Oh no. Oh NO. That piece is just... hanging there.'
                            : 'Nothing hanging. They actually defended everything. Rude.', { speaker: 'LEVY' });
      }
      await fx.impact({ dx: 0, dy: -1, power: 0.6, hitstop: 90, flash: 'rgba(255,211,107,.35)' });
      await fx.sleep(550);
    },
  },
  {
    id: 'hikaru',
    name: 'HIKARU',
    title: 'Bullet Mode',
    circle: 'CIRCLE VII',
    art: ART.hikaru,
    tag: 'beat',
    accent: '#ff9bd2',
    text: 'Every legal move lights up in a wave. Refunds cooldown.',
    async cast(ctx, { quiet = false } = {}) {
      const { fx, board, analysis } = ctx;
      fx.layer('bullet', 1100);
      const dests = [...new Set(analysis.legalMoves().map((m) => m.to))];
      board.mark(dests, 'mark-bullet', 1500, { stagger: 14 });
      if (!quiet) ctx.say('Premove. Premove. Premove. You are way too slow.', { speaker: 'HIKARU' });
      ctx.refundCooldown();
      await fx.impact({ dx: 1, dy: 0.2, power: 0.45, hitstop: 60 });
      await fx.sleep(400);
    },
  },
  {
    id: 'king',
    name: 'THE KING',
    title: 'In Yellow',
    circle: '???',
    art: ART.king,
    tag: null,              // NOT purified — no tag, shows UNBOUND stamp
    accent: '#f2d200',
    unbound: true,
    text: 'Shows what the enemy sees. The signal bleeds. (+corruption)',
    async cast(ctx, { quiet = false } = {}) {
      const { fx, board, analysis } = ctx;
      fx.layer('yellow', 2000);
      fx.kingPulse(3200);
      board.mark(analysis.controlled(), 'mark-yellow', 3000, { stagger: 10 });
      ctx.corrupt(+0.2);
      fx.glitchBurst(0.9, 320);
      if (!quiet) ctx.say('H̷a̷s̷t̷u̷r̷ ... have you seen the Yellow Sign?', { speaker: 'THE KING', mood: 'king' });
      await fx.impact({ dx: 0, dy: 0, power: 1.1, hitstop: 160, ms: 420, flash: 'rgba(242,210,0,.5)' });
      await fx.sleep(700);
    },
  },
];

export const CARD_BY_ID = Object.fromEntries(CARDS.map((c) => [c.id, c]));

/* ───────────────────────────── Dual-cast combos ───────────────────────────── */
export const comboKey = (a, b) => [a, b].sort().join('+');

/** Hand-authored combos. Anything not listed falls back to RESONANCE (both run). */
const COMBOS = {
  [comboKey('levy', 'martin')]: {
    name: 'GOTHAM GAMBIT BOOK',
    sub: 'LEVY + MARTIN',
    line: ['LEVY', 'Martin, read the line. I will point at the blunder.'],
    async run(ctx) {
      const { fx } = ctx;
      fx.banner('GOTHAM GAMBIT BOOK', 'LEVY + MARTIN', 2000);
      await Promise.all([CARD_BY_ID.martin.cast(ctx, { quiet: true }), CARD_BY_ID.levy.cast(ctx, { quiet: true })]);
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
      await Promise.all([CARD_BY_ID.nelson.cast(ctx, { quiet: true }), CARD_BY_ID.hikaru.cast(ctx, { quiet: true })]);
      ctx.corrupt(-0.08);
      ctx.purge(2);
      await fx.impact({ dx: 1, dy: 1, power: 1, hitstop: 110, ms: 340 });
    },
  },
};

/** The King in Yellow pairs with anything — and anything gets worse for it. */
function palliMask(otherId) {
  return {
    name: 'PALLID MASK',
    sub: `THE KING + ${CARD_BY_ID[otherId].name}`,
    line: ['THE KING', 'Take the mask. Take the move. Take the signal.'],
    async run(ctx) {
      const { fx } = ctx;
      fx.banner('PALLID MASK', `THE KING + ${CARD_BY_ID[otherId].name}`, 2200, 'king');
      await Promise.all([CARD_BY_ID.king.cast(ctx, { quiet: true }), CARD_BY_ID[otherId].cast(ctx, { quiet: true })]);
      ctx.corrupt(+0.1);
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
      await Promise.all([CARD_BY_ID[a].cast(ctx, { quiet: true }), CARD_BY_ID[b].cast(ctx, { quiet: true })]);
      ctx.corrupt(-0.04);
      await fx.impact({ dx: 1, dy: -0.5, power: 0.8, hitstop: 100 });
    },
  };
}

/** Resolve a selection of 1–2 card ids to { label, sub, run(ctx), cooldown }. */
export function resolveCast(ids) {
  if (ids.length === 1) {
    const c = CARD_BY_ID[ids[0]];
    return {
      label: c.name, sub: c.title, cooldown: 2,
      run: (ctx) => c.cast(ctx),
    };
  }
  const [a, b] = ids;
  let combo;
  if (a === 'king' || b === 'king') combo = palliMask(a === 'king' ? b : a);
  else combo = COMBOS[comboKey(a, b)] ?? resonance(a, b);
  return {
    label: combo.name, sub: combo.sub, cooldown: 3,
    run: async (ctx) => {
      ctx.say(combo.line[1], { speaker: combo.line[0], mood: combo.name === 'PALLID MASK' ? 'king' : '' });
      await combo.run(ctx);
    },
  };
}

/** Preview label for the cast bar (no side effects). */
export function previewCast(ids) {
  if (!ids.length) return { label: '— select 1 or 2 cards —', sub: '' };
  if (ids.length === 1) return { label: CARD_BY_ID[ids[0]].name, sub: CARD_BY_ID[ids[0]].title };
  const r = resolveCast(ids);
  return { label: `COMBO: ${r.label}`, sub: r.sub };
}

/* ───────────────────────────── Hand UI ───────────────────────────── */
const TAG_TEXT = { beat: "BEAT 'EM", save: "SAVE 'EM", recruit: "RECRUIT 'EM" };

/**
 * Builds the card hand. `artUrl(code)` maps 'wP' → URL (main.js owns PIECES_DIR).
 * Returns a small controller; selection is local, casting is delegated to onCast.
 */
export function createHand({ root, castBtn, clearBtn, previewEl, artUrl, onCast }) {
  let selected = [];
  let cooldown = 0;
  let locked = false;

  const total = CARDS.length;
  const els = new Map();

  CARDS.forEach((card, i) => {
    const mid = (total - 1) / 2;
    const fan = (i - mid) * 5;                         // degrees
    const drop = Math.abs(i - mid) ** 2 * 5;           // px, arcs the hand
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'card' + (card.unbound ? ' unbound' : '');
    el.dataset.id = card.id;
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
    // 3D tilt: pointer position → CSS vars (consumed by styles.css)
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
    el.addEventListener('click', () => toggle(card.id));
    root.appendChild(el);
    els.set(card.id, el);
  });

  function toggle(id) {
    if (locked) return;
    if (selected.includes(id)) selected = selected.filter((x) => x !== id);
    else {
      selected.push(id);
      if (selected.length > 2) selected.shift();      // max 2: replace the oldest
    }
    render();
  }

  function render() {
    els.forEach((el, id) => {
      const idx = selected.indexOf(id);
      el.classList.toggle('selected', idx >= 0);
      el.querySelector('.card-order').textContent = idx >= 0 ? ['I', 'II'][idx] : '';
    });
    const p = previewCast(selected);
    previewEl.innerHTML = `<b>${p.label}</b><i>${p.sub}</i>`;
    previewEl.classList.toggle('combo', selected.length === 2);
    castBtn.disabled = !selected.length || cooldown > 0 || locked;
    castBtn.textContent = cooldown > 0 ? `RECHARGING ${cooldown}` : selected.length === 2 ? 'DUAL CAST' : 'CAST';
    clearBtn.disabled = !selected.length || locked;
    root.classList.toggle('recharging', cooldown > 0);
  }

  castBtn.addEventListener('click', () => {
    if (castBtn.disabled) return;
    const ids = [...selected];
    selected = [];                // non-destructive: cards stay, only the selection clears
    render();
    onCast(ids);
  });
  clearBtn.addEventListener('click', () => { selected = []; render(); });

  window.addEventListener('keydown', (e) => {
    if (e.shiftKey || e.ctrlKey || e.metaKey) return;
    const n = parseInt(e.key, 10);
    if (n >= 1 && n <= total) toggle(CARDS[n - 1].id);
    else if (e.key === 'Enter') castBtn.click();
    else if (e.key === 'Escape') clearBtn.click();
  });

  render();
  return {
    setCooldown(n) { cooldown = Math.max(0, n); render(); },
    getCooldown: () => cooldown,
    setLocked(v) { locked = v; render(); },
    clear() { selected = []; render(); },
    pulse(id) { const el = els.get(id); el?.classList.remove('cast-pulse'); void el?.offsetWidth; el?.classList.add('cast-pulse'); },
  };
}
