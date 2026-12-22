// Meet server: static file hosting, plus relays for directions, ratings and
// Google's map, so keys stay on the server. There are no accounts: people's
// addresses, history and settings are saved on their own device. Zero runtime
// dependencies besides Leaflet, which is served to the browser from node_modules.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { Store } from './lib/store.js';
import { osrmRouteUrl, osrmTableUrl, transitUrl, transitReachUrl, normalizeOsrm, normalizeOsrmTable, normalizeTransit, reduceReach } from './public/js/directions.js';
import { simplify } from './public/js/geo.js';
import { createTripadvisor } from './lib/tripadvisor.js';
import { createGoogle, TILE_STYLES, normalizeGooglePlace } from './lib/google.js';
import { nameSimilarity } from './public/js/match.js';
import { haversine } from './public/js/geo.js';
import { calendarInvite } from './public/js/share.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data', 'db.json');
const MAX_BODY = 64 * 1024;
// Directions providers ask apps to identify themselves. Set MEET_CONTACT to a
// website or email address people can reach you at (Transitous requires it).
const CONTACT = (process.env.MEET_CONTACT || '').trim();
const USER_AGENT = `Meet/1.0${CONTACT ? ` (+${CONTACT})` : ''}`;
// Transitous is a volunteer service: stay well under ~720 journey searches a day.
const TRANSIT_DAILY_LIMIT = Number(process.env.TRANSIT_DAILY_LIMIT) || 600;

const store = new Store(DATA_FILE);

// Optional: ratings, photos and reviews from Tripadvisor (see README).
const NO_MATCH_DAYS = 30; // look a place up again after this long if it had no listing
const tripadvisor = createTripadvisor({
  apiKey: (process.env.TRIPADVISOR_API_KEY || '').trim(),
  dailyLimit: Number(process.env.TRIPADVISOR_DAILY_LIMIT) || 150,
  ids: {
    get(key) {
      const v = store.data.taIds[key];
      if (v === undefined) return undefined;
      if (typeof v === 'number') return v;
      return Date.now() - (v?.none || 0) < NO_MATCH_DAYS * 864e5 ? null : undefined;
    },
    set(key, id) {
      if (Object.keys(store.data.taIds).length > 50000) store.data.taIds = {};
      store.data.taIds[key] = id == null ? { none: Date.now() } : id;
    },
  },
  onIdsChanged: () => store.save(),
});

// Optional: Google directions and map (see README). Daily caps keep it inside
// Google's free monthly allowance unless raised.
const positive = (v) => (Number(v) > 0 ? Number(v) : undefined);
const googleLimits = Object.fromEntries(Object.entries({
  routes: positive(process.env.GOOGLE_DAILY_ROUTES), elements: positive(process.env.GOOGLE_DAILY_ELEMENTS), tiles: positive(process.env.GOOGLE_DAILY_TILES),
  places: positive(process.env.GOOGLE_DAILY_PLACES), photos: positive(process.env.GOOGLE_DAILY_PHOTOS),
  thumbs: positive(process.env.GOOGLE_DAILY_THUMBS),
}).filter(([, v]) => v));
const google = createGoogle({
  apiKey: process.env.GOOGLE_MAPS_API_KEY,
  limits: googleLimits,
  traffic: process.env.GOOGLE_TRAFFIC === '1',
  region: (process.env.GOOGLE_MAP_REGION || 'US').toUpperCase(),
});

const STATIC_ROOTS = [
  { prefix: '/vendor/leaflet/', dir: path.join(__dirname, 'node_modules', 'leaflet', 'dist') },
  { prefix: '/vendor/maplibre/', dir: path.join(__dirname, 'node_modules', 'maplibre-gl', 'dist') },
  { prefix: '/vendor/maplibre-leaflet/', dir: path.join(__dirname, 'node_modules', '@maplibre', 'maplibre-gl-leaflet') },
  { prefix: '/', dir: path.join(__dirname, 'public') },
];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.map': 'application/json',
};

// ---------------------------------------------------------------- helpers

class HttpError extends Error {
  constructor(status, message, reason) { super(message); this.status = status; this.reason = reason; }
}

/**
 * A text body, compressed if the browser takes it and it is worth it: routes
 * and timetable answers are tens of kilobytes of coordinates, a fraction of
 * that compressed (it matters on a phone). → { body, encoding }
 */
export function encodeBody(text, acceptEncoding = '') {
  if (text.length < 1024) return { body: text, encoding: null };
  if (/\bbr\b/.test(acceptEncoding)) return { body: zlib.brotliCompressSync(text, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } }), encoding: 'br' };
  if (/\bgzip\b/.test(acceptEncoding)) return { body: zlib.gzipSync(text, { level: 6 }), encoding: 'gzip' };
  return { body: text, encoding: null };
}

function send(res, status, body, headers = {}) {
  const payload = body === undefined ? '' : JSON.stringify(body);
  const { body: out, encoding } = encodeBody(payload, res.acceptEncoding);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    Vary: res.getHeader('Vary') || 'Accept-Encoding',
    ...(encoding ? { 'Content-Encoding': encoding } : {}),
    ...headers,
  });
  res.end(out);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(new HttpError(413, 'Request too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(new HttpError(400, 'Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

// ---------------------------------------------------------------- routes

const routes = [];
const route = (method, pattern, handler) => {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, re, keys, handler });
};

// ---------------------------------------------------------------- directions

const upstreamCache = new Map(); // url -> { at, ttl, data }
let transitDay = '', transitCount = 0;
const visitors = new Map(); // visitor -> { start, n }
const everyone = { start: 0, n: 0 };
// One search is 20 to 40 requests (travel times for a grid of spots, a route
// each, times to the places in a list); opening a place adds one per person.
const VISITOR_LIMIT = Number(process.env.RATE_LIMIT) > 0 ? Number(process.env.RATE_LIMIT) : 600;
const TOTAL_LIMIT = VISITOR_LIMIT * 8; // everyone together, so the free services behind this are never flooded
const RATE_WINDOW_MS = 10 * 60 * 1000;

const PRIVATE_ADDRESS = /^(::1$|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|f[cd][0-9a-f]{2}:|fe[89ab][0-9a-f]:)/i;
/**
 * Who a request is from, for the request limits. On a host like Render every
 * request arrives from the host's own proxy, which reports the visitor in
 * X-Forwarded-For; counting by the proxy's address would make all visitors
 * share one allowance. The header is believed only when the request does come
 * from a proxy (a private address, or a host known to use one).
 */
export function clientOf(req) {
  const direct = String(req.socket?.remoteAddress || 'unknown').replace(/^::ffff:/i, '');
  const proxied = PRIVATE_ADDRESS.test(direct) || process.env.RENDER || process.env.TRUST_PROXY === '1';
  const reported = proxied ? String(req.headers?.['x-forwarded-for'] || '').split(',')[0].trim().slice(0, 64) : '';
  return reported || direct;
}

function rateLimit(req, max = VISITOR_LIMIT, windowMs = RATE_WINDOW_MS) {
  const now = Date.now();
  if (now - everyone.start > windowMs) { everyone.start = now; everyone.n = 0; }
  if (++everyone.n > TOTAL_LIMIT) throw new HttpError(429, 'Meet is busy. Try again in a few minutes.');
  const who = clientOf(req);
  const v = visitors.get(who);
  if (!v || now - v.start > windowMs) {
    // Forget visitors whose ten minutes are up, so the list stays small.
    if (visitors.size > 2000) for (const [k, x] of visitors) if (now - x.start > windowMs) visitors.delete(k);
    visitors.set(who, { start: now, n: 1 });
    return;
  }
  if (++v.n > max) throw new HttpError(429, 'Too many requests. Try again in a few minutes.');
}

/** GET JSON (20 seconds at most). → { res, data } */
async function fetchJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
  let data = null;
  try { data = await res.json(); } catch { /* not JSON */ }
  return { res, data };
}

/** One public transport request from today's budget (Transitous is a volunteer service). */
function spendTransit() {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== transitDay) { transitDay = today; transitCount = 0; }
  if (transitCount >= TRANSIT_DAILY_LIMIT) throw new HttpError(429, 'Public transport directions are paused until tomorrow. Walk, bike or drive for now.');
  transitCount++;
}

// The free routing server (FOSSGIS) takes one request a second: its usage
// policy says so, and it refuses more (429), which used to leave travel times
// as guesses whenever a search asked for several things at once. So requests
// to it take turns here, whoever they are for: one starts at most every
// ROUTING_GAP_MS, in the order they were asked, and none is sent twice.
const ROUTING_GAP_MS = process.env.ROUTING_GAP_MS && Number(process.env.ROUTING_GAP_MS) >= 0 ? Number(process.env.ROUTING_GAP_MS) : 1100;
const ROUTING_MAX_WAIT_MS = 20000;
let routingFreeAt = 0;
/** Wait for a turn with the routing server (refused at once if the queue is already 20 seconds long). */
function routingTurn() {
  const now = Date.now();
  const at = Math.max(now, routingFreeAt);
  if (at - now > ROUTING_MAX_WAIT_MS) throw new HttpError(503, 'Directions are busy. Try again in a moment.');
  routingFreeAt = at + ROUTING_GAP_MS;
  return new Promise((resolve) => setTimeout(resolve, at - now));
}

const inFlight = new Map(); // url → the request under way: the same question asked twice at once is sent once

/** An answer from a routing or timetable service: kept for `ttlMs`, asked for once however many want it. */
function upstream(url, ttlMs, opts) {
  const hit = upstreamCache.get(url);
  if (hit && Date.now() - hit.at < hit.ttl) return Promise.resolve(hit.data);
  let asking = inFlight.get(url);
  if (!asking) {
    asking = ask(url, ttlMs, opts).finally(() => inFlight.delete(url));
    inFlight.set(url, asking);
  }
  return asking;
}

async function ask(url, ttlMs, { transit = false } = {}) {
  // Transitous is a volunteer service with a daily budget; the routing server takes turns.
  if (transit) spendTransit();
  let res, data;
  for (let attempt = 0; ; attempt++) {
    if (!transit) await routingTurn();
    try {
      ({ res, data } = await fetchJson(url));
    } catch {
      throw new HttpError(502, 'Couldn’t reach the directions service. Try again in a moment.');
    }
    // Refused for asking too fast all the same (others share this server's address): once more, after a pause.
    if (res.status === 429 && !transit && attempt === 0) { routingFreeAt = Math.max(routingFreeAt, Date.now() + 2 * ROUTING_GAP_MS); continue; }
    break;
  }
  if (!res.ok && !data) throw new HttpError(502, `Directions failed (error ${res.status}). Try again in a moment.`);
  // A busy or failing service is not an answer: nothing is kept, so the next try asks again.
  if (res.status === 429 || res.status >= 500) throw new HttpError(502, 'Directions are busy. Try again in a moment.');
  if (upstreamCache.size > 800) upstreamCache.delete(upstreamCache.keys().next().value);
  // "No route between these points" is an answer (sent as an error status): kept, but only for a while.
  upstreamCache.set(url, { at: Date.now(), ttl: res.ok ? ttlMs : Math.min(ttlMs, 10 * 60 * 1000), data });
  return data;
}

function parsePoint(s) {
  const [lat, lon] = String(s || '').split(',').map(Number);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new HttpError(400, 'Invalid coordinates');
  return { lat, lon };
}
// Routes are simplified to about 2 m and rounded to ~1 m: same look, a fraction of the download.
const roundGeom = (pts) => simplify(pts, 2).map(([a, b]) => [Math.round(a * 1e5) / 1e5, Math.round(b * 1e5) / 1e5]);
const ROAD_MODES = ['walk', 'bike', 'drive'];

/**
 * Google directions, when the page is showing Google's map (g=1; Google's
 * terms allow its routes only on its own map) and today's cap allows.
 * Null when Google isn't used, so the free services answer instead.
 */
async function googleDirections(q, mode, from, to) {
  if (q.get('g') !== '1' || !google.available('routes') || ![...ROAD_MODES, 'transit'].includes(mode)) return null;
  const arriveBy = q.get('arriveBy') === '1';
  const time = q.get('time') || null;
  const key = `google|${mode}|${from.lat},${from.lon}|${to.lat},${to.lon}|${time ? String(time).slice(0, 16) : ''}|${arriveBy}`;
  const hit = upstreamCache.get(key);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.data;
  try {
    const out = await google.route(mode, from, to, { time, arriveBy });
    if (out.options) for (const o of out.options) for (const l of o.legs) l.geometry = roundGeom(l.geometry);
    out.geometry = roundGeom(out.geometry);
    if (upstreamCache.size > 800) upstreamCache.delete(upstreamCache.keys().next().value);
    upstreamCache.set(key, { at: Date.now(), ttl: 10 * 60 * 1000, data: out });
    return out;
  } catch (err) {
    if (err.status !== 404 && !err.limit) console.warn('Google directions:', err.message);
    return null; // no route, over the cap or unreachable: try the free services
  }
}

route('GET', '/api/directions', async (req, res) => {
  rateLimit(req);
  const q = new URL(req.url, 'http://x').searchParams;
  const mode = q.get('mode');
  const from = parsePoint(q.get('from'));
  const to = parsePoint(q.get('to'));
  let out = await googleDirections(q, mode, from, to);
  if (out) {
    // Google's answer.
  } else if (mode === 'transit') {
    const arriveBy = q.get('arriveBy') === '1';
    const time = q.get('time') ? new Date(q.get('time')) : new Date();
    if (Number.isNaN(time.getTime())) throw new HttpError(400, 'Invalid time');
    time.setSeconds(0, 0); // so nearby requests share a cache entry
    const data = await upstream(transitUrl(from, to, { time, arriveBy }), 5 * 60 * 1000, { transit: true });
    if (data?.error) throw new HttpError(502, String(data.error).slice(0, 200));
    try { out = normalizeTransit(data, { arriveBy }); } catch (err) { throw new HttpError(err.status || 502, err.message); }
    for (const o of out.options) for (const l of o.legs) l.geometry = roundGeom(l.geometry);
    out.geometry = roundGeom(out.geometry);
  } else if (ROAD_MODES.includes(mode)) {
    const via = q.get('via') ? parsePoint(q.get('via')) : null;
    const data = await upstream(osrmRouteUrl(mode, from, to, { alternatives: q.get('alt') === '1', via }), 24 * 3600 * 1000);
    try { out = normalizeOsrm(data, mode); } catch (err) { throw new HttpError(err.status || 502, err.message); }
    out.geometry = roundGeom(out.geometry);
    for (const a of out.alternatives) a.geometry = roundGeom(a.geometry);
  } else {
    throw new HttpError(400, 'mode must be transit, walk, bike or drive');
  }
  send(res, 200, out, { 'Cache-Control': 'private, max-age=60' });
});

route('GET', '/api/traveltimes', async (req, res) => {
  rateLimit(req);
  const q = new URL(req.url, 'http://x').searchParams;
  const mode = q.get('mode');
  if (!ROAD_MODES.includes(mode)) throw new HttpError(400, 'Travel times are available for walk, bike or drive');
  const sources = String(q.get('from') || '').split(';').filter(Boolean).map(parsePoint);
  const destinations = String(q.get('to') || '').split(';').filter(Boolean).map(parsePoint);
  if (!sources.length || !destinations.length) throw new HttpError(400, 'from and to are required');
  if (sources.length > 12 || destinations.length > 80) throw new HttpError(400, 'Too many points');
  const data = await upstream(osrmTableUrl(mode, sources, destinations), 24 * 3600 * 1000);
  try { send(res, 200, normalizeOsrmTable(data), { 'Cache-Control': 'private, max-age=300' }); }
  catch (err) { throw new HttpError(err.status || 502, err.message); }
});

// Public transport: real travel times from one person to every stop in an
// area (Transitous "one to all"), for picking the meeting point. The answer
// is large (every stop within reach, about 1 MB), so only the stops in the
// group's area are kept, about 100 m apart, and only that is cached.
const reachCache = new Map();
route('GET', '/api/transit/reach', async (req, res) => {
  rateLimit(req);
  const q = new URL(req.url, 'http://x').searchParams;
  const from = parsePoint(q.get('from'));
  const max = Math.round(Number(q.get('max')) || 60);
  if (max < 10 || max > 120) throw new HttpError(400, 'max must be 10 to 120 minutes');
  const [s0, w0, n0, e0] = String(q.get('box') || '').split(',').map(Number);
  const box = { s: s0, w: w0, n: n0, e: e0 };
  if (![s0, w0, n0, e0].every(Number.isFinite) || n0 - s0 > 1.5 || e0 - w0 > 1.5 || n0 <= s0 || e0 <= w0) throw new HttpError(400, 'Invalid area');
  const time = q.get('time') ? new Date(q.get('time')) : new Date();
  if (Number.isNaN(time.getTime())) throw new HttpError(400, 'Invalid time');
  time.setSeconds(0, 0);
  const url = transitReachUrl(from, { time, max });
  const key = `${url}|${[s0, w0, n0, e0].map((v) => v.toFixed(3)).join(',')}`;
  const hit = reachCache.get(key);
  if (hit && Date.now() - hit.at < 5 * 60 * 1000) return send(res, 200, hit.data, { 'Cache-Control': 'private, max-age=300' });
  spendTransit();
  let data;
  try {
    const { res: r, data: json } = await fetchJson(url);
    if (!r.ok || !json) throw new Error(`status ${r.status}`);
    data = reduceReach(json, box);
  } catch {
    throw new HttpError(502, 'Public transport times didn’t load. Try again in a moment.');
  }
  if (reachCache.size > 100) reachCache.delete(reachCache.keys().next().value);
  reachCache.set(key, { at: Date.now(), data });
  send(res, 200, data, { 'Cache-Control': 'private, max-age=300' });
});

// Real travel times from Google for a few spots (the best candidates for a
// meeting point), for everyone travelling one way: sources × destinations.
route('GET', '/api/checktimes', async (req, res) => {
  rateLimit(req);
  const q = new URL(req.url, 'http://x').searchParams;
  if (q.get('g') !== '1' || !google.enabled) throw new HttpError(404, 'Travel time checks are not set up on this server');
  const mode = q.get('mode');
  if (![...ROAD_MODES, 'transit'].includes(mode)) throw new HttpError(400, 'mode must be transit, walk, bike or drive');
  const sources = String(q.get('from') || '').split(';').filter(Boolean).map(parsePoint);
  const destinations = String(q.get('to') || '').split(';').filter(Boolean).map(parsePoint);
  if (!sources.length || !destinations.length) throw new HttpError(400, 'from and to are required');
  if (sources.length > 12 || destinations.length > 4) throw new HttpError(400, 'Too many points');
  try {
    send(res, 200, await google.matrix(mode, sources, destinations, { time: q.get('time') }), { 'Cache-Control': 'private, max-age=300' });
  } catch (err) {
    throw new HttpError(err.limit ? 429 : err.status || 502, err.limit ? 'Travel time checks are paused until tomorrow' : 'Travel times didn’t load. Try again in a moment.');
  }
});

// ---------------------------------------------------------------- Google's map (tiles and their credits)

const TILE_STYLE = new Set(TILE_STYLES);
route('GET', '/api/gmap/:style/:z/:x/:y', async (req, res, { style, z, x, y }) => {
  if (!google.enabled) throw new HttpError(404, 'Not found');
  const [Z, X, Y] = [z, x, y].map(Number);
  if (!TILE_STYLE.has(style) || ![Z, X, Y].every(Number.isInteger) || Z < 0 || Z > 22 || X < 0 || Y < 0 || X >= 2 ** Z || Y >= 2 ** Z) throw new HttpError(400, 'Invalid tile');
  let t;
  try { t = await google.tile(style, Z, X, Y); } catch (err) { throw new HttpError(err.limit ? 429 : 502, 'Map tile unavailable'); }
  res.writeHead(t.status, {
    'Content-Type': t.type, 'Content-Length': t.body.length,
    // As Google sends them (it asks apps to respect its caching headers, and to store nothing else).
    ...(t.cacheControl ? { 'Cache-Control': t.cacheControl } : {}),
    ...(t.etag ? { ETag: t.etag } : {}),
  });
  res.end(t.body);
});

route('GET', '/api/gmap/:style/viewport', async (req, res, { style }) => {
  if (!google.enabled) throw new HttpError(404, 'Not found');
  if (!TILE_STYLE.has(style)) throw new HttpError(400, 'Invalid style');
  const q = new URL(req.url, 'http://x').searchParams;
  const area = {};
  for (const k of ['zoom', 'north', 'south', 'east', 'west']) {
    const v = Number(q.get(k));
    if (!Number.isFinite(v)) throw new HttpError(400, `Invalid ${k}`);
    area[k] = k === 'zoom' ? Math.max(0, Math.min(22, Math.round(v))) : Math.round(v * 1e4) / 1e4;
  }
  try { send(res, 200, await google.viewport(style, area), { 'Cache-Control': 'private, max-age=600' }); }
  catch { throw new HttpError(502, 'Map credits unavailable'); }
});

// ---------------------------------------------------------------- Google: a place's photos and reviews

const warned = new Set();
/** Log a message once (a setting that is wrong stays wrong: once is enough to find it in the log). */
function warnOnce(message) {
  if (warned.has(message) || warned.size > 50) return;
  warned.add(message);
  console.warn(message);
}

const notOnGoogle = (v) => !!v && typeof v === 'object' && Date.now() - (v.none || 0) < NO_MATCH_DAYS * 864e5;
const finding = new Map(); // a place's key → its Google ID being looked for
/** Keep a place's Google ID (null: it isn't on Google; asked again after a while). */
function keepGoogleId(key, id) {
  if (store.data.gIds[key] === id) return;
  if (Object.keys(store.data.gIds).length > 50000) store.data.gIds = {};
  store.data.gIds[key] = id || { none: Date.now() };
  store.save();
}
/** Google's ID for a place (null when it isn't there): the one kept, or found by name near its position (free). */
function googleId(key, name, at) {
  const known = store.data.gIds[key];
  if (typeof known === 'string') return Promise.resolve(known);
  if (notOnGoogle(known)) return Promise.resolve(null);
  if (!finding.has(key)) {
    finding.set(key, google.findPlace(name, at.lat, at.lon)
      .then(([id = null]) => { keepGoogleId(key, id); return id; })
      .finally(() => finding.delete(key)));
  }
  return finding.get(key);
}

/**
 * Rating, reviews and photos from Google for a place from OpenStreetMap,
 * when the page shows Google's map (g=1). The place is found by name near
 * its position (free), its details are fetched once per visit (billed), and
 * they are used only if the name and position agree. Only the Google ID is
 * kept (Google allows nothing else to be stored).
 */
route('GET', '/api/gplaces/details', async (req, res) => {
  rateLimit(req);
  const q = new URL(req.url, 'http://x').searchParams;
  if (q.get('g') !== '1' || !google.enabled) throw new HttpError(404, 'Not set up on this server');
  const key = String(q.get('key') || '').slice(0, 80);
  const name = String(q.get('name') || '').trim().slice(0, 120);
  const at = parsePoint(q.get('at'));
  if (!key || !name) throw new HttpError(400, 'key and name are required');
  if (!google.available('places')) throw new HttpError(429, 'Google place details are paused until tomorrow');
  let place;
  try {
    const id = await googleId(key, name, at);
    if (!id) throw new HttpError(404, 'Not on Google');
    const json = await google.place(id);
    const near = json.location ? haversine(at.lat, at.lon, json.location.latitude, json.location.longitude) : Infinity;
    if (near > 250 || nameSimilarity(name, json.displayName?.text || '') < 0.6) { keepGoogleId(key, null); throw new HttpError(404, 'Not on Google'); }
    place = normalizeGooglePlace(json, { photoUrl: (n, w) => `/api/gplaces/photo?${new URLSearchParams({ name: n, w })}`, maxPhotos: Math.min(6, google.left('photos')) });
  } catch (err) {
    if (err instanceof HttpError) throw err;
    if (err.limit) throw new HttpError(429, 'Google place details are paused until tomorrow');
    // Usually a setting: "Places API (New)" not switched on for the project, or not allowed for this key.
    warnOnce(`Google place details: ${err.message}`);
    throw new HttpError(err.google === 403 || err.google === 400 ? 503 : 502, 'Google place details unavailable', err.reason);
  }
  send(res, 200, { place }, { 'Cache-Control': 'private, max-age=600' });
});

// A photo for a place's row in a list, for the phone app (on the website the page asks Google itself, with
// the browser key, which answers only on the website's own address). The place is found by name near its
// position (free; its Google ID kept, as for its details), checked to be within 250 m, and its first photo
// handed over as Google's short-lived picture address. Only when the page shows Google's map (g=1).
route('GET', '/api/gplaces/thumb', async (req, res) => {
  rateLimit(req);
  const q = new URL(req.url, 'http://x').searchParams;
  if (q.get('g') !== '1' || !google.enabled) throw new HttpError(404, 'Not set up on this server');
  const key = String(q.get('key') || '').slice(0, 80);
  const name = String(q.get('name') || '').trim().slice(0, 120);
  const at = parsePoint(q.get('at'));
  const w = Math.round(Number(q.get('w')) || 240);
  if (!key || !name) throw new HttpError(400, 'key and name are required');
  if (w < 100 || w > 800) throw new HttpError(400, 'Invalid size');
  if (!google.available('thumbs')) throw new HttpError(429, 'Photos for lists are paused until tomorrow');
  let t;
  try {
    const id = await googleId(key, name, at);
    if (!id) throw new HttpError(404, 'Not on Google');
    t = await google.thumb(id, w);
    const near = t.location ? haversine(at.lat, at.lon, t.location.latitude, t.location.longitude) : Infinity;
    if (near > 250) { keepGoogleId(key, null); throw new HttpError(404, 'Not on Google'); }
  } catch (err) {
    if (err instanceof HttpError) throw err;
    if (err.limit) throw new HttpError(429, 'Photos for lists are paused until tomorrow');
    warnOnce(`Google list photos: ${err.message}`);
    throw new HttpError(err.google === 403 || err.google === 400 ? 503 : 502, 'Photo unavailable', err.reason);
  }
  send(res, 200, { url: t.uri, by: t.by, types: t.types }, { 'Cache-Control': 'private, max-age=1800' });
});

// Places the phone app is about to list, looked for on Google ahead (free, and only their IDs are kept, which
// Google allows), so their photos have one thing less to wait for. A few at a time; what fails is looked for again
// with the photo itself.
route('POST', '/api/gplaces/ids', async (req, res) => {
  rateLimit(req);
  const body = await readBody(req);
  if (body.g !== 1 || !google.enabled) throw new HttpError(404, 'Not set up on this server');
  const todo = (Array.isArray(body.items) ? body.items.slice(0, 40) : []).map((it) => ({
    key: String(it?.key || '').slice(0, 80), name: String(it?.name || '').trim().slice(0, 120), at: parsePoint(it?.at),
  })).filter((it) => it.key && it.name);
  let found = 0;
  const some = async () => { for (let it; (it = todo.shift());) if (await googleId(it.key, it.name, it.at)) found++; };
  try { await Promise.all(Array.from({ length: 8 }, some)); } catch (err) {
    todo.length = 0; // (Google won't have it: no use asking for the rest)
    warnOnce(`Google places: ${err.message}`);
    throw new HttpError(err.google === 403 || err.google === 400 ? 503 : 502, 'Google places unavailable', err.reason);
  }
  send(res, 200, { found });
});

// A place's photo: sends the browser on to Google's short-lived picture address.
route('GET', '/api/gplaces/photo', async (req, res) => {
  if (!google.enabled) throw new HttpError(404, 'Not found');
  const q = new URL(req.url, 'http://x').searchParams;
  const name = String(q.get('name') || '');
  const w = Math.round(Number(q.get('w')) || 1200);
  if (!/^places\/[A-Za-z0-9_-]+\/photos\/[A-Za-z0-9_-]+$/.test(name) || w < 100 || w > 1600) throw new HttpError(400, 'Invalid photo');
  let uri;
  try { uri = await google.photo(name, w); } catch (err) { throw new HttpError(err.limit ? 429 : 502, 'Photo unavailable'); }
  // The browser keeps the redirect for an hour, so a photo seen twice is fetched (and billed) once.
  res.writeHead(302, { Location: uri, 'Cache-Control': 'private, max-age=3600' });
  res.end();
});

// ---------------------------------------------------------------- places: ratings, photos, reviews

route('GET', '/api/config', async (req, res) => {
  send(res, 200, {
    ratings: tripadvisor.enabled ? 'tripadvisor' : null,
    // Google's map (and with it Google directions) while today's map tiles last.
    google: google.available('tiles'),
    // Which code is running (Render sets RENDER_GIT_COMMIT), shown in the menu.
    version: String(process.env.RENDER_GIT_COMMIT || '').slice(0, 7),
    // A browser key for Google's place card (Places UI Kit). It is public by
    // nature: restrict it to this site and to the Maps JavaScript and Places APIs.
    placesKit: (process.env.GOOGLE_MAPS_BROWSER_KEY || '').trim() || null,
    // Who to contact about privacy and the terms (shown on /privacy): MEET_CONTACT.
    contact: CONTACT || null,
  }, { 'Cache-Control': 'private, max-age=300' });
});

// ---------------------------------------------------------------- calendar (for the phone app)

// "Add to calendar" in the phone app: a page can't save a file there, so the
// app opens this address and the phone offers to add the event.
route('GET', '/api/calendar', async (req, res) => {
  const q = new URL(req.url, 'http://x').searchParams;
  const lat = Number(q.get('lat')), lon = Number(q.get('lon'));
  const start = new Date(q.get('start') || '');
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180) || Number.isNaN(start.getTime())) throw new HttpError(400, 'Invalid event');
  const minutes = Math.min(Math.max(Number(q.get('minutes')) || 120, 15), 24 * 60);
  const text = (k, n) => String(q.get(k) || '').slice(0, n);
  const place = { name: text('name', 120), address: text('address', 300), lat, lon, googleId: text('gid', 300) || undefined };
  res.writeHead(200, {
    'Content-Type': 'text/calendar; charset=utf-8',
    'Content-Disposition': 'inline; filename="meet.ics"',
    'Cache-Control': 'no-store',
  });
  res.end(calendarInvite(place, start, minutes));
});

function requireRatings() {
  if (!tripadvisor.enabled) throw new HttpError(404, 'Ratings are not set up on this server');
}
const TA_CATEGORIES = ['RESTAURANT', 'ATTRACTION'];
const taId = (s) => {
  if (!/^\d{1,12}$/.test(String(s || ''))) throw new HttpError(400, 'Invalid place');
  return Number(s);
};

route('POST', '/api/places/ratings', async (req, res) => {
  requireRatings();
  rateLimit(req);
  const body = await readBody(req);
  const items = Array.isArray(body.items) ? body.items.slice(0, 12) : [];
  const clean = items.map((it) => {
    const lat = Number(it.lat), lon = Number(it.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new HttpError(400, 'Invalid coordinates');
    const key = String(it.key || '').slice(0, 40);
    if (!key) throw new HttpError(400, 'Each place needs a key');
    return { key, name: String(it.name || '').slice(0, 120), lat, lon, category: TA_CATEGORIES.includes(it.category) ? it.category : undefined };
  });
  send(res, 200, { ratings: clean.length ? await tripadvisor.ratings(clean) : {}, source: 'tripadvisor' });
});

route('GET', '/api/places/photo/:id', async (req, res, { id }) => {
  requireRatings();
  rateLimit(req);
  send(res, 200, { photo: await tripadvisor.photo(taId(id)) });
});

route('GET', '/api/places/details/:id', async (req, res, { id }) => {
  requireRatings();
  rateLimit(req);
  send(res, 200, { place: await tripadvisor.place(taId(id)), source: 'tripadvisor' });
});

// ---------------------------------------------------------------- static

// Text files are sent compressed (the map library is ~1 MB raw, ~300 KB as Brotli).
const COMPRESSIBLE = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.webmanifest', '.map']);
const compressed = new Map(); // file -> { mtimeMs, br, gzip }
function compressedBody(file, stat, encoding) {
  let c = compressed.get(file);
  if (!c || c.mtimeMs !== stat.mtimeMs) {
    c = { mtimeMs: stat.mtimeMs };
    compressed.set(file, c);
  }
  if (!c[encoding]) {
    const raw = fs.readFileSync(file);
    c[encoding] = encoding === 'br'
      ? zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length } })
      : zlib.gzipSync(raw, { level: 9 });
  }
  return c[encoding];
}

function serveStatic(req, res, pathname) {
  for (const { prefix, dir } of STATIC_ROOTS) {
    if (!pathname.startsWith(prefix)) continue;
    const rel = pathname.slice(prefix.length) || 'index.html';
    const file = path.join(dir, rel);
    if (file !== dir && !file.startsWith(dir + path.sep)) break; // path traversal guard
    let stat;
    try { stat = fs.statSync(file); } catch { stat = null; }
    if (stat?.isFile()) {
      const ext = path.extname(file).toLowerCase();
      const vendor = prefix.startsWith('/vendor/'); // pinned versions: safe to keep a day
      // The app's own files are checked with the server every time (a quick
      // "not changed" when they are the same), so a new version is used at
      // once and whole: never yesterday's code with today's page.
      const etag = `W/"${stat.size.toString(36)}-${Math.round(stat.mtimeMs).toString(36)}"`;
      const headers = {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': vendor ? 'public, max-age=86400' : 'no-cache',
        ETag: etag,
        Vary: 'Accept-Encoding',
      };
      if (String(req.headers['if-none-match'] || '').split(',').some((t) => t.trim() === etag)) {
        res.writeHead(304, headers);
        return res.end();
      }
      const accept = String(req.headers['accept-encoding'] || '');
      const encoding = COMPRESSIBLE.has(ext) && stat.size > 1024 ? (/\bbr\b/.test(accept) ? 'br' : /\bgzip\b/.test(accept) ? 'gzip' : null) : null;
      if (encoding) {
        const body = compressedBody(file, stat, encoding);
        res.writeHead(200, { ...headers, 'Content-Encoding': encoding, 'Content-Length': body.length });
        return res.end(req.method === 'HEAD' ? undefined : body);
      }
      res.writeHead(200, { ...headers, 'Content-Length': stat.size });
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
      return;
    }
    // A page of its own without its ending (/privacy is privacy.html); any other unknown page gets the app.
    if (prefix === '/' && !path.extname(rel) && pathname !== '/index.html') {
      if (/^\/[a-z-]+$/.test(pathname) && fs.existsSync(`${file}.html`)) return serveStatic(req, res, `${pathname}.html`);
      return serveStatic(req, res, '/index.html');
    }
    break;
  }
  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('Not found');
}

// ---------------------------------------------------------------- server

// Where the phone app's pages come from: the iPhone app, and the Android app.
const APP_ORIGINS = new Set(['capacitor://localhost', 'https://localhost']);

async function handle(req, res) {
  res.acceptEncoding = String(req.headers['accept-encoding'] || '');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  let pathname;
  try { pathname = new URL(req.url, 'http://x').pathname; }
  catch { throw new HttpError(400, 'Bad request'); }
  if (pathname.startsWith('/api/')) {
    // The phone app's pages come from inside the app (their own origin), and ask this server.
    const origin = req.headers.origin;
    if (APP_ORIGINS.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin, Accept-Encoding');
      if (req.method === 'OPTIONS') {
        res.writeHead(204, { 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' });
        return res.end();
      }
    }
    for (const r of routes) {
      if (r.method !== req.method) continue;
      const m = pathname.match(r.re);
      if (!m) continue;
      let params;
      try { params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])); }
      catch { throw new HttpError(400, 'Bad request'); }
      await r.handler(req, res, params);
      return;
    }
    throw new HttpError(404, 'Not found');
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method not allowed');
  try { pathname = decodeURIComponent(pathname); }
  catch { throw new HttpError(400, 'Bad request'); }
  // The terms are the second half of the privacy page.
  if (pathname === '/terms') {
    res.writeHead(301, { Location: '/privacy#terms' });
    return res.end();
  }
  serveStatic(req, res, pathname);
}

// Nothing a request does may take the server down: whatever goes wrong, it
// gets an answer (a 500 at worst) and the next request is served as usual.
export const server = http.createServer((req, res) => {
  handle(req, res).catch((err) => {
    const status = err.status || 500;
    if (status === 500) console.error(err);
    if (res.headersSent) { res.destroy(); return; }
    // (reason: why Google turned the server down, in its own word, so a wrong setting can be told from here)
    send(res, status, { error: status === 500 ? 'Something went wrong on our side. Try again.' : err.message, ...(err instanceof HttpError && err.reason ? { reason: err.reason } : {}) });
  });
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  server.listen(PORT, HOST, () => {
    console.log(`Meet running at http://localhost:${PORT}`);
    if (!CONTACT) console.warn('Tip: set MEET_CONTACT to a website or email so the directions services can reach you (Transitous asks every app for this).');
    console.log(tripadvisor.enabled ? 'Ratings, photos and reviews: Tripadvisor' : 'Ratings: off (set TRIPADVISOR_API_KEY to show Tripadvisor ratings, photos and reviews)');
    console.log(google.enabled ? `Map and directions: Google (daily caps: ${JSON.stringify(google.usage().caps)})` : 'Map and directions: OpenFreeMap, OSRM and Transitous (set GOOGLE_MAPS_API_KEY for Google)');
  });
  // A mistake somewhere in the background is logged, not fatal.
  process.on('unhandledRejection', (err) => console.error('Unhandled:', err));
  const shutdown = () => { store.flush(); process.exit(0); };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
