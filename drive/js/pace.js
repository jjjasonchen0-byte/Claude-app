// Keeps the game at 60 frames a second. It watches the time between frames, how long the script needs and, where the browser tells, how long the graphics card needs.
// First the resolution follows; when that is not enough, `ease` asks for less scenery. Pure logic, tested in tests/pace.test.mjs.
const GOAL = 18.4, CARD = 12.5, SPAN = 40;
export class Pace {
  constructor(min = .6) { this.min = min; this.scale = 1; this.rest = 0; this.wait = 2; this.late = 0; this.zero(); }
  zero() { this.n = this.gap = this.js = this.gpu = this.g = 0; }
  // the card's time for one frame, whenever it is known
  card(ms) { this.gpu += ms; this.g++; }
  // one frame: ms since the last, ms the script took. Returns null, or { scale, ease } after every SPAN frames
  frame(gap, js) {
    this.gap += gap; this.js += js; if (++this.n < SPAN) return null; const m = this.gap / this.n, j = this.js / this.n, g = this.g ? this.gpu / this.g : 0, was = this.scale; let ease = false; this.zero(); this.last = { fps: 1000 / m, js: j, gpu: g };
    if (m > GOAL) {
      const card = g ? g > CARD : j < m * .6; this.calm = 0;
      if (card && this.scale > this.min) { this.scale = Math.max(this.min, this.scale * Math.max(.75, Math.min(.95, Math.sqrt((g ? CARD : 16) / (g || m))))); this.late = 0; if (this.tried) { this.tried = 0; this.wait = Math.min(64, this.wait * 2); } }
      else if ((card || j > 9) && ++this.late > 2) { ease = true; this.late = 0; }      // neither the card nor the script is slow: the screen itself runs at 30, nothing would help
    } else { this.late = 0; if (this.scale < 1) { const next = Math.min(1, this.scale + .06), room = g ? g * (next / this.scale) ** 2 < CARD * .9 : (this.calm = (this.calm || 0) + 1) >= this.wait; if (room) { this.scale = next; this.calm = 0; this.tried = 1; } } }
    return { scale: this.scale, moved: Math.abs(this.scale - was) > .005, ease };
  }
}
// Which level a card can be expected to manage, by its name: 1 for one inside the processor or in a phone, 3 for a fast gaming card, 2 for the rest
export const level = (name) => /RTX (?!20[56]0|30[56]0 L|[2345]050)[2345]0[5-9]0|RX (6[789]|7[789]|90)\d\d|Apple M\d+ (Max|Ultra)/i.test(name) ? 3 : /Intel(?!.*Arc)|Iris|UHD|Mali|Adreno|PowerVR|Vega \d+ |Radeon(\(TM\))? (\d{3}M )?Graphics|SwiftShader|llvmpipe|Basic Render/i.test(name) ? 1 : 2;
// Times the drawing on the card itself. One question at a time, answered some frames later; without the extension it says nothing
export function stopwatch(gl, tell) {
  const X = gl.getExtension('EXT_disjoint_timer_query_webgl2'); let q = null, open = false; if (!X) return { start() {}, stop() {} };
  return { start() { if (q) { if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) return; const ns = gl.getQueryParameter(q, gl.QUERY_RESULT); if (!gl.getParameter(X.GPU_DISJOINT_EXT) && ns > 0) tell(ns / 1e6); gl.deleteQuery(q); q = null; } q = gl.createQuery(); gl.beginQuery(X.TIME_ELAPSED_EXT, q); open = true; }, stop() { if (open) { gl.endQuery(X.TIME_ELAPSED_EXT); open = false; } } };
}
