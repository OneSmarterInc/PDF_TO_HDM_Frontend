/** @param {string | undefined} configured */
export function normalizeApiBase(configured) {
 const base=(configured?.trim() || '/api').replace(/\/+$/, '');
 if (/^\/(?:[\w-]+\/)*api$/u.test(base)) return base;
 const url=URL.canParse(base) ? new URL(base) : null;
 if (url?.protocol==='https:'&&!url.username&&!url.password&&!url.search&&!url.hash&&
     /^\/(?:[\w-]+\/)*api$/u.test(url.pathname)&&base===url.origin+url.pathname) return base;
 throw Error('VITE_API_BASE_URL must be a same-origin path or an HTTPS URL ending in /api.');
}

/** @param {string} route @param {string} base */
export function resolveApiUrl(route, base) {
 if (!/^\/api(?:[/?#]|$)/u.test(route)) throw Error('Expected an application API route.');
 return base+route.slice('/api'.length);
}
