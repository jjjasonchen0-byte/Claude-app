// Grows map tiles away from the main thread, so driving never waits for a suburb to be built. See region.js for what is asked and tile.js for what comes back.
import { T, buffers, growTile, openBlock, readTile } from './tile.js';
const blocks = new Map(); let core = null, base = '';
const block = (n) => { let b = blocks.get(n); if (b) blocks.delete(n); else b = fetch(base + n + '.bin').then((r) => { if (!r.ok) throw new Error(n + ': ' + r.status); return r.arrayBuffer(); }).then(openBlock); blocks.set(n, b); b.catch(() => blocks.delete(n)); if (blocks.size > 12) blocks.delete(blocks.keys().next().value); return b; };
// the rim of the old map, as the values along its four sides: every place outside takes those of the nearest one on the rim
export const coreOf = ({ box, h, rd }) => { const [x0, z0, x1, z1] = box, at = (s) => (x, z) => { x = Math.min(x1, Math.max(x0, x)); z = Math.min(z1, Math.max(z0, z)); const d = [z - z0, z1 - z, x - x0, x1 - x], k = d.indexOf(Math.min(...d)), a = s[k], v = (k < 2 ? x - x0 : z - z0) / 2, i = Math.min(a.length - 2, v | 0); return a[i] + (a[i + 1] - a[i]) * (v - i); }; return { box, h: at(h), rd: at(rd) }; };
export async function grow({ tx, tz }) { const b = await block((tx >> 3) + '_' + (tz >> 3)), t = await readTile(b, (tz & 7) * 8 + (tx & 7)); return t && growTile(t, tx * T, tz * T, core); }
export const setup = (m) => { core = m.core && coreOf(m.core); base = m.base; };
if (typeof WorkerGlobalScope !== 'undefined') onmessage = async ({ data }) => { if (data.base) { setup(data); return; } try { const o = await grow(data); postMessage({ id: data.id, tile: o }, o ? buffers(o) : []); } catch (e) { postMessage({ id: data.id, error: String(e) }); } };
