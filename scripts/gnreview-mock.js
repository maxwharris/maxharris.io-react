// Dev only. `GNREVIEW_MOCK=1 npm run dev`: a stand-in for the catalog's sign-in, for the GuessNYC photo review
// (src/gnreview), so the window can be tried against a GuessNYC dev server without the real catalog or a passkey:
//
//   GET /catalog/api/auth/session   the catalog's session check: {signedIn} for the catalog_session cookie this stand-in
//                                   set. The GuessNYC dev server asks it: start that one with
//                                   REVIEW_SESSION_URL=http://127.0.0.1:<this port>/catalog/api/auth/session
//                                   (its backend/lib/config.js takes only an address on this machine, never on the box).
//   GET /catalog/ (and /catalog/signin)   a page to sign in and out, where the window's "sign in through the catalog"
//                                   goes; signing in sets catalog_session (HttpOnly, Path=/catalog), as the catalog does
//   /__gnreview-mock/signin, /__gnreview-mock/signout   the same, from a script (each answers the state as JSON)
//   /__gnreview-mock/state?catalog=down    the session check answers 500 (the review says the catalog did not answer);
//                                   catalog=slow waits 5 s (past the review's timeout); catalog=up is back to normal
//
// The review's own routes (/catalog/guessnyc-review/...) go to the GuessNYC dev server through vite.config.js's proxy
// (GUESSNYC_API). Every other /catalog/api route answers 404 here, so nothing reaches the live catalog, unless the radio's
// mocks are on too (RADIO_MOCK=1 or RADIO_ADMIN_MOCK=1), which answer those. vite.config.js loads this file only in the
// dev server with GNREVIEW_MOCK=1, so none of it can reach a build. The dev server listens on every interface by
// vite.config.js; `npm run dev -- --host 127.0.0.1` keeps this sign-in, and the dev photos behind it, on this machine.

import crypto from 'node:crypto';

const COOKIE = 'catalog_session';

function readCookie(req, name) {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

const page = (signedIn) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>catalog (stand-in)</title>
<style>
  body{margin:0;min-height:100vh;display:grid;place-items:center;background:#16181c;color:#e9e7e1;font:15px/1.5 ui-sans-serif,system-ui,sans-serif}
  main{max-width:420px;padding:32px;text-align:center}
  h1{font-size:22px;margin:0 0 6px}
  p{color:#b9b6ae;margin:0 0 20px}
  a{display:inline-block;padding:10px 18px;border-radius:99px;background:#e9e7e1;color:#16181c;text-decoration:none;font-weight:600;margin:4px}
  a.out{background:none;color:#e9e7e1;border:1px solid #55524c}
</style></head>
<body><main>
  <h1>catalog (stand-in)</h1>
  <p>development only: ${signedIn ? 'you are signed in. go back to the review and try again.' : 'you are signed out.'}</p>
  ${signedIn ? '<a class="out" href="/__gnreview-mock/signout?to=/catalog/">sign out</a>' : '<a href="/__gnreview-mock/signin?to=/catalog/">sign in</a>'}
</main></body></html>`;

/** others: the radio's mocks are on and answer the other /catalog/api routes. */
export function gnreviewMock({ others = false } = {}) {
  // a token of the catalog's own shape: 32 random bytes, base64url
  const token = crypto.randomBytes(32).toString('base64url');
  const state = { catalog: 'up' };

  return {
    name: 'gnreview-mock',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = new URL(req.url, 'http://localhost');
        const p = url.pathname;
        const json = (status, body, headers = {}) => {
          res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
          res.end(JSON.stringify(body));
        };
        const signedIn = () => readCookie(req, COOKIE) === token;
        const back = (to, cookie) => {
          const where = typeof to === 'string' && to.startsWith('/') && !to.startsWith('//') ? to : null;
          if (where) {
            res.writeHead(302, { Location: where, 'Set-Cookie': cookie, 'Cache-Control': 'no-store' });
            return res.end();
          }
          return json(200, { signedIn: !cookie.includes('Max-Age=0'), catalog: state.catalog }, { 'Set-Cookie': cookie });
        };

        if (p === '/catalog/api/auth/session') {
          if (state.catalog === 'down') return json(500, { error: 'Something went wrong on the server.' });
          const answer = () => json(200, { signedIn: signedIn(), setup: false, codes: false, ...(signedIn() ? { session: { id: 1, kind: 'device', method: 'passkey', label: 'stand-in', current: true } } : {}) });
          if (state.catalog === 'slow') return void setTimeout(answer, 5000);
          return answer();
        }
        if (p === '/__gnreview-mock/signin') return back(url.searchParams.get('to'), `${COOKIE}=${token}; Path=/catalog; HttpOnly; SameSite=Lax`);
        if (p === '/__gnreview-mock/signout') return back(url.searchParams.get('to'), `${COOKIE}=; Path=/catalog; HttpOnly; SameSite=Lax; Max-Age=0`);
        if (p === '/__gnreview-mock/state') {
          const c = url.searchParams.get('catalog');
          if (['up', 'down', 'slow'].includes(c)) state.catalog = c;
          return json(200, { signedIn: signedIn(), catalog: state.catalog });
        }
        if (p === '/catalog' || p === '/catalog/' || p === '/catalog/signin') {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
          return res.end(page(signedIn()));
        }
        if (!others && p.startsWith('/catalog/api/')) return json(404, { error: 'not in the stand-in catalog' });
        return next();
      });
    },
  };
}
