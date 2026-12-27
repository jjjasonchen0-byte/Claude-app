// lets Node resolve the same "three" names the page's import map gives the browser
import { registerHooks } from 'node:module';
const V = new URL('../vendor/', import.meta.url).href;
registerHooks({ resolve: (s, c, next) => s === 'three' ? { url: V + 'three.module.js', format: 'module', shortCircuit: true } : s.startsWith('three/addons/') ? { url: V + 'addons/' + s.slice(13), format: 'module', shortCircuit: true } : next(s, c), load: (u, c, next) => next(u, u.startsWith(new URL('..', import.meta.url).href) ? { ...c, format: 'module' } : c) });
