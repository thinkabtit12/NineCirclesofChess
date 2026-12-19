/* ============================================================================
   effects.js — juice layer for "Nine Circles of Chess"
   ----------------------------------------------------------------------------
   • Game clock      : timers that FREEZE during hitstop (fx.sleep / fx.after)
   • Hitstop         : pauses every running animation + the game clock + input
   • Directional shake (Web Animations API on #stage)
   • Corruption      : CSS-class states + a continuous --corrupt variable
   • Square marks, board FX layers, banners, screen flashes, glitch bursts
   • Typewriter dialogue strip (Undertale-style)
   • sfx stub        : silent for now, so hooks never crash
   ========================================================================== */

/** Silent audio stub. Swap for a real manager later; call sites stay the same. */
export const sfx = { play(_name, _opts) {} };

const $ = (s, r = document) => r.querySelector(s);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const rand = (a, b) => a + Math.random() * (b - a);
const REDUCED = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

let crt, stage, boardWrap, warpTurb, warpMap, chromaR, chromaB, bannerEl;

/* ───────────────────────────── Game clock ───────────────────────────── */
const clock = { t: 0, last: 0, tasks: [] };

/** Run fn after `ms` of *unfrozen* game time. */
export function after(ms, fn) {
  clock.tasks.push({ at: clock.t + ms, fn });
}
/** Promise version of after(). Freezes during hitstop. */
export function sleep(ms) {
  return new Promise((res) => after(ms, res));
}

/* ───────────────────────────── Hitstop ───────────────────────────── */
let frozen = false;
let frozenUntil = 0;
let pausedAnims = [];
let hitWaiters = [];

export const isFrozen = () => frozen;

/**
 * Real hitstop: for `ms` real milliseconds the game clock stops, every running
 * CSS/WAAPI animation is paused, input is refused (check fx.isFrozen()), and the
 * whole screen gets a `.hitstop` class (contrast pop). Calls stack by extending.
 */
export function hitstop(ms) {
  ms = REDUCED ? ms * 0.5 : ms;
  if (ms <= 0) return Promise.resolve();
  const end = performance.now() + ms;
  if (end > frozenUntil) frozenUntil = end;
  if (!frozen) {
    frozen = true;
    crt?.classList.add('hitstop');
    pausedAnims = document.getAnimations().filter((a) => a.playState === 'running');
    pausedAnims.forEach((a) => a.pause());
  }
  return new Promise((res) => hitWaiters.push(res));
}

function releaseHitstop() {
  frozen = false;
  crt?.classList.remove('hitstop');
  pausedAnims.forEach((a) => {
    try { a.play(); } catch { /* animation was cancelled meanwhile */ }
  });
  pausedAnims = [];
  const w = hitWaiters;
  hitWaiters = [];
  w.forEach((r) => r());
}

/* ───────────────────────────── Directional shake ───────────────────────────── */
let shakeAnim = null;

/**
 * Shake #stage along a direction vector (dx, dy in screen space). Amplitude
 * decays, alternating sign, with a hint of rotation. power ≈ 0..1.5
 */
export function shake({ dx = 0, dy = 0, power = 1, ms = 280 } = {}) {
  if (!stage) return;
  let len = Math.hypot(dx, dy);
  if (len < 0.001) {
    const a = rand(0, Math.PI * 2);
    dx = Math.cos(a); dy = Math.sin(a); len = 1;
  }
  const ux = dx / len, uy = dy / len;
  const amp = (REDUCED ? 0.3 : 1) * (3 + power * 9);
  const steps = 10;
  const frames = [];
  for (let i = 0; i <= steps; i++) {
    const decay = Math.pow(1 - i / steps, 1.7);
    const sign = i % 2 === 0 ? 1 : -0.65;
    const k = amp * decay * sign;
    frames.push({
      offset: i / steps,
      transform: `translate(${(ux * k).toFixed(2)}px, ${(uy * k).toFixed(2)}px) rotate(${(uy * k * 0.04).toFixed(3)}deg)`,
    });
  }
  frames[steps].transform = 'translate(0,0) rotate(0deg)';
  shakeAnim?.cancel();
  shakeAnim = stage.animate(frames, { duration: ms, easing: 'linear' });
}

/** Hitstop first (freeze-frame), then the shake releases on resume. */
export async function impact({ dx = 0, dy = 0, power = 0.6, hitstop: hs = 0, ms = 280, flash: f = null } = {}) {
  if (f) flash(f, 160);
  if (hs > 0) await hitstop(hs);
  shake({ dx, dy, power, ms });
}

/* ───────────────────────────── Corruption ───────────────────────────── */
// state: 'none' | 'mild' | 'spread'   (+ independent king-in-yellow overlay)
const corr = { base: 0, heat: 0, state: 'none', eff: 0, king: false, kingLocked: false, kingToken: 0, appliedKey: '', appliedVar: -1 };

/** Persona default: pick the CSS state + base corruption (0..1). */
export function setCorruption(base, state = 'none') {
  corr.base = clamp(base);
  corr.state = state;
}
export const setBase = (v) => { corr.base = clamp(v); };
export const getBase = () => corr.base;
export const getCorruption = () => corr.eff;
/** Fight intensity: captures/checks add heat which decays; heat raises corruption. */
export const bumpHeat = (x) => { corr.heat = clamp(corr.heat + x, 0, 1.2); };

export function setKing(on, lock = false) {
  corr.king = on;
  if (lock) corr.kingLocked = on;
  crt?.classList.toggle('king-in-yellow', on);
}
/** Temporary Yellow Sign takeover. */
export function kingPulse(ms = 2500) {
  const token = ++corr.kingToken;
  setKing(true);
  after(ms, () => { if (token === corr.kingToken && !corr.kingLocked) setKing(false); });
}
export const isKing = () => corr.king;

function resolveState() {
  let s = corr.state;
  const e = corr.eff;
  // Dynamic escalation: as the fight heats up, corruption crawls up a tier.
  if (s === 'none' && e > 0.28) s = 'mild';
  if (s === 'mild' && e > 0.62) s = 'spread';
  return s;
}

function applyCorruption() {
  corr.eff = clamp(corr.base + corr.heat * 0.4);
  const state = resolveState();
  const key = state;
  if (crt && key !== corr.appliedKey) {
    crt.classList.remove('corrupt-none', 'corrupt-mild', 'corrupt-spread');
    crt.classList.add('corrupt-' + state);
    corr.appliedKey = key;
  }
  if (crt && Math.abs(corr.eff - corr.appliedVar) > 0.004) {
    crt.style.setProperty('--corrupt', corr.eff.toFixed(3));
    corr.appliedVar = corr.eff;
  }
}

/** Short warped/chromatic tear on the board. Used by timers, infections, hits. */
export function glitchBurst(power = 0.5, ms = null) {
  if (!boardWrap || !warpTurb) return;
  const dur = ms ?? rand(90, 210) + power * 140;
  warpTurb.setAttribute('baseFrequency', `${rand(0.002, 0.02).toFixed(4)} ${rand(0.08, 0.5).toFixed(3)}`);
  warpTurb.setAttribute('seed', String(Math.floor(rand(1, 99))));
  warpMap.setAttribute('scale', String(Math.round(8 + power * 40)));
  const d = 2 + power * 8;
  chromaR.setAttribute('dx', String(-d));
  chromaB.setAttribute('dx', String(d));
  stage?.style.setProperty('--skew', `${rand(-1, 1) * power * 1.4}deg`);
  boardWrap.classList.add('glitch-burst');
  stage?.classList.add('glitch-skew');
  after(dur, () => {
    boardWrap.classList.remove('glitch-burst');
    stage?.classList.remove('glitch-skew');
  });
}

/* ───────────────────────────── Marks, layers, banners ───────────────────────────── */
/**
 * Add a CSS class to board squares for `ms`. Squares persist between renders,
 * so marks survive board updates. opts.stagger staggers animation-delay (ms).
 */
export function markSquares(squares, cls, ms = 1600, { stagger = 0, label = null } = {}) {
  squares.forEach((sq, i) => {
    const el = $(`#board [data-sq="${sq}"]`);
    if (!el) return;
    el._marks = el._marks || {};
    const token = (el._marks[cls] = (el._marks[cls] || 0) + 1);
    el.style.setProperty('--d', `${i * stagger}ms`);
    if (label) el.dataset.label = label;
    el.classList.add(cls);
    after(ms + i * stagger, () => {
      if (el._marks[cls] !== token) return;
      el.classList.remove(cls);
      if (label) delete el.dataset.label;
    });
  });
}

/** Full-board visual layer (.fx-layer.fx-<name>) — CSS decides what it looks like. */
export function layer(name, ms = 1200) {
  if (!boardWrap) return null;
  const el = document.createElement('div');
  el.className = `fx-layer fx-${name}`;
  boardWrap.appendChild(el);
  after(ms, () => el.remove());
  return el;
}

/** Screen-space colour flash. */
export function flash(color = '#fff', ms = 200) {
  if (!crt) return;
  const el = document.createElement('div');
  el.className = 'flash';
  el.style.setProperty('--flash', color);
  el.style.setProperty('--flash-ms', `${ms}ms`);
  crt.appendChild(el);
  after(ms + 60, () => el.remove());
}

/** Big combo/spread callout over the board. */
export function banner(title, sub = '', ms = 1900, kind = '') {
  if (!bannerEl) return;
  bannerEl.className = '';
  void bannerEl.offsetWidth; // restart animation
  bannerEl.innerHTML = `<b data-text="${title}">${title}</b><i>${sub}</i>`;
  bannerEl.className = `show ${kind}`;
  after(ms, () => bannerEl.classList.remove('show'));
}

/* ───────────────────────────── Dialogue (typewriter) ───────────────────────────── */
const GLITCH_GLYPHS = '▓▒░█▌▐#@%&?/\\<>01';
const dlg = { queue: [], pumping: false, cur: null, box: null, name: null, text: null, next: null };

/**
 * Queue a line. Returns a promise that resolves when it is dismissed/finished.
 * opts: { speaker, mood: ''|'warn'|'spread'|'king', speed(ms/char), hold(ms), priority }
 */
export function say(text, { speaker = '', mood = '', speed = 26, hold = null, priority = false } = {}) {
  return new Promise((resolve) => {
    const item = { text, speaker, mood, speed, hold, resolve, skip: false, advance: false, cancel: false };
    if (priority) {
      dlg.queue.splice(0).forEach((q) => q.resolve());
      if (dlg.cur) dlg.cur.cancel = true;
    } else if (dlg.queue.length >= 3) {
      dlg.queue.shift().resolve(); // drop oldest to avoid backlog during fast play
    }
    dlg.queue.push(item);
    pump();
  });
}

async function pump() {
  if (dlg.pumping) return;
  dlg.pumping = true;
  while (dlg.queue.length) {
    const it = dlg.queue.shift();
    await play(it);
    it.resolve();
  }
  dlg.pumping = false;
}

const charDelay = (ch, speed) => (/[.!?]/.test(ch) ? speed * 8 : /[,;:—]/.test(ch) ? speed * 4 : speed);

async function play(it) {
  dlg.cur = it;
  const { box, name, text, next } = dlg;
  box.dataset.mood = it.mood;
  box.classList.add('active');
  box.classList.remove('done');
  name.textContent = it.speaker;
  name.hidden = !it.speaker;
  text.textContent = '';
  const chars = [...it.text];
  let shown = '';
  for (let i = 0; i < chars.length; i++) {
    if (it.skip || it.cancel) break;
    const ch = chars[i];
    shown += ch;
    // Corrupted moods flicker a stray glyph at the typing head.
    const stray = (it.mood === 'spread' || it.mood === 'king') && Math.random() < 0.18
      ? GLITCH_GLYPHS[Math.floor(Math.random() * GLITCH_GLYPHS.length)] : '';
    text.textContent = shown + stray;
    if (ch.trim()) sfx.play('blip', { speaker: it.speaker, mood: it.mood });
    await sleep(charDelay(ch, it.speed));
  }
  text.textContent = it.text;
  text.dataset.text = it.text; // CSS glitch layers read this
  box.classList.add('done');
  if (!it.cancel) {
    const hold = it.hold ?? 1800 + it.text.length * 32;
    for (let t = 0; t < hold && !it.advance && !it.cancel; t += 50) await sleep(50);
  }
  dlg.cur = null;
  if (!dlg.queue.length) {
    box.classList.remove('active');
    next.hidden = true;
  }
}

function bindDialogueInput() {
  const poke = () => {
    const c = dlg.cur;
    if (!c) return;
    if (!dlg.box.classList.contains('done')) c.skip = true; // finish typing
    else c.advance = true;                                    // dismiss
  };
  dlg.box.addEventListener('pointerdown', poke);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'z' || e.key === 'Z') poke();
  });
}

/* ───────────────────────────── Frame loop / init ───────────────────────────── */
let burstIn = 2000;

function frame(now) {
  const real = now - (clock.last || now);
  clock.last = now;
  const dt = Math.min(real, 100);

  if (frozen && now >= frozenUntil) releaseHitstop();

  if (!frozen) {
    clock.t += dt;
    if (clock.tasks.length) {
      const due = clock.tasks.filter((k) => k.at <= clock.t);
      if (due.length) {
        clock.tasks = clock.tasks.filter((k) => k.at > clock.t);
        due.sort((a, b) => a.at - b.at).forEach((k) => {
          try { k.fn(); } catch (err) { console.error(err); }
        });
      }
    }
    corr.heat = Math.max(0, corr.heat - (dt / 1000) * 0.12);
    applyCorruption();

    burstIn -= dt;
    if (burstIn <= 0) {
      const e = corr.eff;
      burstIn = rand(1800, 4200) * (1.5 - e);
      if (e > 0.15 && Math.random() < 0.35 + e * 0.6) glitchBurst(e);
    }
  }
  requestAnimationFrame(frame);
}

export function initEffects() {
  crt = $('#crt');
  stage = $('#stage');
  boardWrap = $('#board-wrap');
  bannerEl = $('#banner');
  warpTurb = $('#warp-turb');
  warpMap = $('#warp-map');
  chromaR = $('#chroma-r');
  chromaB = $('#chroma-b');
  dlg.box = $('#dialogue');
  dlg.name = $('#dlg-name');
  dlg.text = $('#dlg-text');
  dlg.next = $('#dlg-next');
  bindDialogueInput();
  applyCorruption();
  requestAnimationFrame(frame);
}

/** Single namespace for convenience: `import { fx } from './effects.js'`. */
export const fx = {
  init: initEffects, after, sleep, hitstop, isFrozen, shake, impact,
  setCorruption, setBase, getBase, getCorruption, bumpHeat,
  setKing, kingPulse, isKing, glitchBurst,
  markSquares, layer, flash, banner, say,
};
