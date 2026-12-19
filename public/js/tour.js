// A short tour of the app, the first time it is opened: one thing at a time
// is picked out (everything else blurred and dimmed behind it), with a bubble
// beside it saying what it is for. Skip ends it at any step; once finished or
// skipped, it isn't shown again on this device.

const KEY = 'meet-tour';
let remembered = null; // (when the browser's storage can't be used: for this visit)

/** How far through the tour this device is: '' (not started), 'main' (the start screen's step seen) or 'done'. */
export function tourSeen() {
  if (remembered !== null) return remembered;
  try { return localStorage.getItem(KEY) || ''; } catch { return ''; }
}
export function setTourSeen(v) {
  remembered = v;
  try { localStorage.setItem(KEY, v); } catch { /* remembered for this visit */ }
}

let open = null; // the tour showing, if any
export const touring = () => !!open;

/**
 * Show `steps` one at a time. A step: { target() → element or null (none: the
 * bubble in the middle of the screen) or area() → part of the screen
 * ({ left, top, right, bottom, radius }), title, text, before() (run first, may
 * return a promise: to bring the target into sight), pad, next (the button's
 * word) }. `onEnd(finished)` once it's over: finished, or skipped.
 */
export function runTour(steps, { onEnd = () => {}, skipLabel = 'Skip' } = {}) {
  if (open) open.close(false);
  const reduce = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const root = document.createElement('div');
  root.className = 'tour';
  root.innerHTML = `
    <div class="tour-veil"></div>
    <div class="tour-ring" aria-hidden="true"></div>
    <div class="tour-bubble" role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-text">
      <svg class="tour-tail" width="24" height="12" viewBox="0 0 24 12" aria-hidden="true"><path d="M0 12C6 12 9 1 12 1s6 11 12 11z"/></svg>
      <div class="tour-content">
        <h3 class="tour-title" id="tour-title"></h3>
        <p class="tour-text" id="tour-text"></p>
      </div>
      <div class="tour-actions">
        <button class="tour-skip" type="button"></button>
        <span class="tour-dots" aria-hidden="true"></span>
        <button class="btn btn-primary tour-next" type="button"></button>
      </div>
    </div>`;
  document.body.append(root);
  const q = (s) => root.querySelector(s);
  const veil = q('.tour-veil'), ring = q('.tour-ring'), bubble = q('.tour-bubble'), tail = q('.tour-tail');
  const content = q('.tour-content'), skip = q('.tour-skip'), next = q('.tour-next'), dots = q('.tour-dots');
  skip.textContent = skipLabel;
  dots.innerHTML = steps.length > 1 ? steps.map(() => '<i></i>').join('') : '';

  const edges = () => {
    const cs = getComputedStyle(root);
    return { top: parseFloat(cs.paddingTop) || 0, bottom: parseFloat(cs.paddingBottom) || 0 };
  };
  let i = -1, hole = null, shown = null, placed = null, frame = 0, busy = false, closed = false;
  // What's picked out: { target (an element, or null: nothing, the bubble in the middle), area (or a part of
  // the screen: () → { left, top, right, bottom, radius }), clips (what the target is inside that cuts it off,
  // as a list that scrolls does: only the part in sight is picked out), pad }; and the step before's.
  let aimAt = { target: null, area: null, clips: [], pad: 8 }, aimWas = null;
  // The hole, as it glides from one thing to the next: how far it still is from where it's going, and how fast that's closing.
  const ZERO = { x: 0, y: 0, w: 0, h: 0, r: 0 };
  let off = { ...ZERO }, speed = { ...ZERO }, from = '', parked = null, lastFrame = 0;
  const clipsOf = (el) => {
    const out = [];
    for (let n = el?.parentElement; n && n !== document.body; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') out.push(n);
    }
    return out;
  };

  /** Where a thing picked out is on the screen now, with room round it; null when it's out of sight. */
  const rectOf = (a) => {
    if (!a) return null;
    const { target, area, clips, pad } = a;
    if (area) { const z = area(); return z ? { x: z.left - pad, y: z.top - pad, w: z.right - z.left + pad * 2, h: z.bottom - z.top + pad * 2, r: z.radius + pad } : null; }
    if (!target?.isConnected) return null;
    const b = target.getBoundingClientRect();
    let [l, t, r, btm] = [b.left, b.top, b.right, b.bottom];
    for (const c of clips) {
      const k = c.getBoundingClientRect();
      [l, t, r, btm] = [Math.max(l, k.left), Math.max(t, k.top), Math.min(r, k.right), Math.min(btm, k.bottom)];
    }
    if (r - l < 1 || btm - t < 1) return null;
    const own = parseFloat(getComputedStyle(target).borderTopLeftRadius) || 0;
    const w = r - l + pad * 2, h = btm - t + pad * 2;
    return { x: l - pad, y: t - pad, w, h, r: Math.min(own + pad, w / 2, h / 2) };
  };
  /**
   * Where the hole goes, and what it's round: nothing (in the middle of the screen); this step's thing; while
   * that's still being brought into sight, the step before's for as long as it's in sight; or, neither in
   * sight, nowhere (the hole closes up where it is, until there's something to open round).
   */
  const holeFor = () => {
    if (!aimAt.target && !aimAt.area) return { to: { x: window.innerWidth / 2, y: window.innerHeight / 2, w: 0, h: 0, r: 0 }, src: 'mid' };
    let to = rectOf(aimAt);
    if (to) return { to, src: 'now' };
    to = rectOf(aimWas);
    return to ? { to, src: 'was' } : { to: null, src: 'none' };
  };
  const pathFor = ({ x, y, w, h, r }) => {
    r = Math.max(0, Math.min(r, w / 2, h / 2)); // (never inside out, part way through a glide)
    const W = window.innerWidth + 2, H = window.innerHeight + 2;
    const f = (n) => Math.round(n * 10) / 10;
    const outer = `M-1 -1H${W}V${H}H-1Z`;
    if (w < 1 || h < 1) return `path(evenodd, '${outer}')`;
    return `path(evenodd, '${outer}M${f(x + r)} ${f(y)}H${f(x + w - r)}A${f(r)} ${f(r)} 0 0 1 ${f(x + w)} ${f(y + r)}V${f(y + h - r)}A${f(r)} ${f(r)} 0 0 1 ${f(x + w - r)} ${f(y + h)}H${f(x + r)}A${f(r)} ${f(r)} 0 0 1 ${f(x)} ${f(y + h - r)}V${f(y + r)}A${f(r)} ${f(r)} 0 0 1 ${f(x + r)} ${f(y)}Z')`;
  };

  /**
   * Each frame: the hole goes where the thing picked out is, riding along with it as it moves (as the sheet
   * slides, or the list scrolls), and from one thing to the next it glides across, easing off from where it
   * was and easing in to a stop (a spring that doesn't go past); the bubble goes beside it.
   */
  const tick = (now) => {
    frame = requestAnimationFrame(tick);
    const dt = Math.min(0.05, lastFrame ? (now - lastFrame) / 1000 : 1 / 60);
    lastFrame = now;
    const { to: want, src } = holeFor();
    if (want) parked = null;
    else parked ||= hole ? { x: hole.x + hole.w / 2, y: hole.y + hole.h / 2, w: 0, h: 0, r: 0 } : { x: window.innerWidth / 2, y: window.innerHeight / 2, w: 0, h: 0, r: 0 };
    const to = want || parked;
    if (!hole || reduce) { hole = { ...to }; off = { ...ZERO }; speed = { ...ZERO }; }
    else {
      if (src !== from) for (const k in off) off[k] = hole[k] - to[k]; // (something else to go round: from where the hole is now)
      const w = 10; // (how quickly: a gentle glide of about half a second)
      for (const k in off) {
        speed[k] += (-w * w * off[k] - 2 * w * speed[k]) * dt;
        off[k] += speed[k] * dt;
        hole[k] = to[k] + off[k];
      }
    }
    from = src;
    const key = ['x', 'y', 'w', 'h', 'r'].map((k) => Math.round(hole[k] * 4)).join(',') + `|${window.innerWidth}x${window.innerHeight}`;
    if (key !== shown) {
      shown = key;
      veil.style.clipPath = pathFor(hole);
      Object.assign(ring.style, { transform: `translate(${hole.x}px, ${hole.y}px)`, width: `${hole.w}px`, height: `${hole.h}px`, borderRadius: `${hole.r}px`, opacity: hole.w > 1 ? '' : '0' });
    }
    place(want || hole);
  };

  /** The bubble below the target if it fits there, else above it (decided where the target ends up), in from the screen's sides. */
  const place = (to) => {
    const vw = window.innerWidth, vh = window.innerHeight, m = 16, gap = 14;
    const bw = bubble.offsetWidth, bh = bubble.offsetHeight, e = edges();
    let side, top;
    if (to.w < 1) { side = 'mid'; top = (vh - bh) / 2; }
    else {
      const below = vh - e.bottom - (to.y + to.h), above = to.y - e.top;
      side = below >= bh + gap + m ? 'below' : above >= bh + gap + m ? 'above' : below >= above ? 'over-below' : 'over-above';
      const h = hole;
      if (side === 'below') top = h.y + h.h + gap;
      else if (side === 'above') top = h.y - gap - bh;
      else top = side === 'over-below' ? vh - e.bottom - m - bh : e.top + m; // (no room either side: over the target's far end)
    }
    const cx = to.w < 1 ? vw / 2 : hole.x + hole.w / 2;
    const left = Math.max(m, Math.min(vw - m - bw, cx - bw / 2));
    const key = `${side}|${Math.round(left)}|${Math.round(top)}|${Math.round(cx)}`;
    if (key === placed) return;
    placed = key;
    bubble.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
    bubble.dataset.side = side;
    const tx = Math.max(26, Math.min(bw - 26, cx - left));
    tail.style.left = `${Math.round(tx - 12)}px`;
    bubble.style.transformOrigin = `${Math.round(tx)}px ${side === 'above' ? '100%' : '0'}`;
  };

  /** Is the hole round this step's thing (or as good as)? Waited for a moment at most. */
  const arrived = () => new Promise((done) => {
    const t0 = performance.now();
    const look = () => {
      const there = from === holeFor().src && ['x', 'y', 'w', 'h'].every((k) => Math.abs(off[k]) < 5);
      if (closed || there || performance.now() - t0 > 600) done();
      else requestAnimationFrame(look);
    };
    look();
  });

  /**
   * A step. From one to the next nothing jumps: the bubble fades away, the hole glides on to the next thing
   * (waiting for it while it's brought into sight), and the bubble, already in its new place with its new
   * words, fades back in beside it.
   */
  const show = async (n) => {
    if (busy || closed) return;
    busy = true;
    const step = steps[n];
    const first = i < 0;
    root.classList.add('changing');
    if (!first && !reduce) await wait(200);
    i = n;
    const aim = () => {
      const target = step.target?.() || null;
      aimAt = { target, area: step.area || null, clips: clipsOf(target), pad: step.pad ?? 8 };
      from = ''; // (the hole goes on from where it is)
    };
    aimWas = aimAt;
    aim();
    try { await step.before?.(); } catch { /* the step shows anyway */ }
    if (closed) return;
    aim(); // (found again: the list may have been drawn again meanwhile)
    q('.tour-title').textContent = step.title;
    q('.tour-text').textContent = step.text;
    const last = n === steps.length - 1;
    next.textContent = step.next || (last ? 'Done' : 'Next');
    skip.hidden = last && steps.length > 1;
    root.classList.toggle('single', steps.length === 1);
    dots.querySelectorAll('i').forEach((d, k) => d.classList.toggle('on', k === n));
    placed = null;
    if (!first && !reduce) await arrived();
    if (closed) return;
    root.classList.remove('changing');
    busy = false;
    next.focus({ preventScroll: true });
  };

  const close = (finished) => {
    if (closed) return;
    closed = true;
    open = null;
    document.removeEventListener('keydown', onKey, true);
    root.classList.add('leaving');
    setTimeout(() => { cancelAnimationFrame(frame); root.remove(); }, reduce ? 0 : 260);
    onEnd(finished);
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(false); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); forward(); }
    else if (e.key === 'ArrowLeft' && i > 0) { e.preventDefault(); show(i - 1); }
    else if (e.key === 'Tab') { e.preventDefault(); (document.activeElement === next && !skip.hidden ? skip : next).focus(); }
  };
  const forward = () => { if (i >= steps.length - 1) close(true); else show(i + 1); };
  next.addEventListener('click', forward);
  skip.addEventListener('click', () => close(false));
  // Taps anywhere else are kept from what's underneath (the tour is read, not tapped through).
  root.addEventListener('pointerdown', (e) => { if (!e.target.closest('.tour-bubble')) e.preventDefault(); });
  root.addEventListener('click', (e) => { if (!e.target.closest('.tour-bubble')) e.stopPropagation(); });
  document.addEventListener('keydown', onKey, true);

  open = { close };
  frame = requestAnimationFrame(tick);
  requestAnimationFrame(() => root.classList.add('on'));
  show(0);
  return open;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
