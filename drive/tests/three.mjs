// lets Node resolve the same "three" names the page's import map gives the browser
import { registerHooks } from 'node:module';
const V = new URL('../vendor/three.js', import.meta.url).href;
registerHooks({ resolve: (s, c, next) => /^three(\/addons\/|$)/.test(s) ? { url: V, format: 'module', shortCircuit: true } : next(s, c), load: (u, c, next) => next(u, u.startsWith(new URL('..', import.meta.url).href) ? { ...c, format: 'module' } : c) });
