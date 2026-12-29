// The settings, laid out as in the big driving games: kinds of settings at the left, their rows in a list that scrolls at the right, and a line at the foot that says what the
// chosen row does. Up and down move, left and right change, the wheel runs through the list, and the mouse picks what it points at.
//   kinds: [{ name, rows }] or [{ name, node }] (a text of its own); a row: { name, hint, get(), set(v) } with list: [[text, value], …] or bar: [least, most, step] and text(v); { name, hint, go() }; or { name, say: [text, …] }
export const step = (row, d) => {          // the value `d` steps on from the one a row has now: a list goes round, a bar stops at its ends
  const v = row.get(); if (row.list) { const n = row.list.length, i = row.list.findIndex(([, x]) => x === v); return row.list[((i < 0 ? 0 : i + d) % n + n) % n][1]; }
  const [a, b, s] = row.bar; return Math.min(b, Math.max(a, +(Math.round((v - a) / s + d) * s + a).toFixed(4)));
};
const make = (tag, cls, ...kids) => { const e = document.createElement(tag); if (tag === 'button') e.type = 'button'; e.className = cls; e.append(...kids); return e; };
export class Settings {
  constructor(kinds, $) {
    Object.assign(this, { kinds, list: $('s-rows'), hint: $('s-hint'), more: $('s-more'), at: 0, on: 0, wheel: 0 }); this.tabs = kinds.map((k, i) => { const b = make('button', '', k.name); b.setAttribute('role', 'tab'); b.setAttribute('aria-controls', 's-rows'); b.onclick = () => this.kind(i); b.onpointermove = (e) => { if (e.movementX || e.movementY) b.focus({ preventScroll: true }); }; return b; }); $('s-kinds').append(...this.tabs);
    this.list.onwheel = (e) => { if (this.kinds[this.at].node) return; e.preventDefault(); this.wheel += e.deltaY * (e.deltaMode ? 30 : 1); const n = Math.trunc(this.wheel / 60); if (n) { this.wheel -= n * 60; this.pick(this.on + n, true); } }; this.list.onscroll = () => this.ends(); this.kind(0);
  }
  kind(i) {
    this.at = i; this.on = 0; this.tabs.forEach((b, k) => { b.setAttribute('aria-selected', k === i); b.tabIndex = k === i ? 0 : -1; }); const { rows, node } = this.kinds[i]; this.rows = rows || []; this.els = this.rows.map((r, k) => this.build(r, k)); this.list.replaceChildren(...node ? [node] : this.els); if (node) node.hidden = false; this.list.scrollTop = 0; this.hint.textContent = node ? '' : this.kinds[i].hint || ''; this.ends();
  }
  build(r, i) {
    const e = make('button', 's-row', make('span', 's-name', r.name)), side = make('span', 's-val'); e.append(side); e.tabIndex = -1; e.onfocus = () => { this.on = i; this.tell(); }; e.onpointermove = (p) => { if (p.movementX || p.movementY) this.pick(i, true); };
    if (r.say) side.append(...r.say.map((t) => make('kbd', '', t))); else if (r.list) { side.append(make('i', '', '‹'), make('b', ''), make('i', '', '›')); e.setAttribute('role', 'spinbutton'); e.onclick = (p) => { if (!p.detail || p.target === side.lastChild || p.target === side.children[1]) this.turn(1); else if (p.target === side.firstChild) this.turn(-1); }; }
    else if (r.bar) { const track = make('span', 's-bar', make('span', '')); side.append(make('b', ''), track); e.setAttribute('role', 'slider'); e.setAttribute('aria-valuemin', r.bar[0]); e.setAttribute('aria-valuemax', r.bar[1]); const drag = (p) => { const q = track.getBoundingClientRect(), [a, b, s] = r.bar, v = a + Math.min(1, Math.max(0, (p.clientX - q.left) / q.width)) * (b - a); this.put(i, +(Math.round((v - a) / s) * s + a).toFixed(4)); }; track.onpointerdown = (p) => { track.setPointerCapture(p.pointerId); drag(p); }; track.onpointermove = (p) => { if (p.buttons) drag(p); }; }
    else e.onclick = () => r.go(); if (r.off) e.classList.toggle('off', r.off()); this.show(e, r); return e;
  }
  show(e, r) {
    if (!r.list && !r.bar) return; const v = r.get(), text = r.list ? (r.list.find(([, x]) => x === v) || r.list[0])[0] : r.text(v); e.querySelector('b').textContent = text; e.setAttribute('aria-valuetext', text); if (r.bar) { e.setAttribute('aria-valuenow', v); e.querySelector('.s-bar span').style.width = (v - r.bar[0]) / (r.bar[1] - r.bar[0]) * 100 + '%'; }
  }
  tell() { const r = this.rows[this.on]; this.hint.textContent = !r ? '' : typeof r.hint === 'function' ? r.hint() : r.hint || ''; }
  ends() { const l = this.list, up = l.scrollTop > 2, down = l.scrollTop < l.scrollHeight - l.clientHeight - 2; this.more.className = (up ? 'up ' : '') + (down ? 'down' : ''); this.more.lastChild.textContent = this.rows.length ? `${this.on + 1} / ${this.rows.length}` : ''; }
  // the row to stand on; stop: do not run round from the last to the first
  pick(i, stop) { const n = this.rows.length; if (!n) return; i = stop ? Math.min(n - 1, Math.max(0, i)) : (i + n) % n; const e = this.els[i]; e.focus({ preventScroll: true, focusVisible: true }); e.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); this.ends(); }
  put(i, v) { const r = this.rows[i]; if (v !== r.get()) { r.set(v); this.refresh(); } this.on = i; this.tell(); }
  turn(d) { const r = this.rows[this.on]; if (r?.list || r?.bar) this.put(this.on, step(r, d)); }
  refresh() { this.els.forEach((e, i) => { const r = this.rows[i]; this.show(e, r); if (r.off) e.classList.toggle('off', r.off()); }); this.tell(); }
  // arrow keys and gamepad: true when they were meant for this list
  key(dx, dy) {
    const now = document.activeElement, t = this.tabs.indexOf(now); if (this.list.contains(now)) { if (dy) { if (this.rows.length) this.pick(this.on + dy); else this.list.scrollBy({ top: dy * 140, behavior: 'smooth' }); } else this.turn(dx); return true; }
    if (t < 0) { if (dy <= 0) return false; this.tabs[this.at].focus({ focusVisible: true }); return true; } if (dy) { if (t + dy < 0) return false; const i = (t + dy) % this.tabs.length; this.kind(i); this.tabs[i].focus({ focusVisible: true }); } else if (dx > 0) this.into(); return true;
  }
  into() { if (this.rows.length) this.pick(this.on); else { this.list.tabIndex = -1; this.list.focus(); } }
  // one step back, from the rows to their kinds; false when already there
  back() { if (!this.list.contains(document.activeElement)) return false; this.tabs[this.at].focus({ focusVisible: true }); return true; }
}
