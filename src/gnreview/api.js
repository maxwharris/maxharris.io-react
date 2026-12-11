// The GuessNYC review routes (the guessnyc repo's docs/b17-review.md). They are on this site's own origin, under
// /catalog/, so the catalog's session cookie (catalog_session: HttpOnly, Path=/catalog) goes with every request and
// nothing here touches it: the GuessNYC server asks the catalog, for each request, whether Max is signed in. A change
// is a POST with its body as JSON, which the server requires (with this site's Origin). 401 {signin: true} when no one
// is signed in; 403 {passkey: true} when an authenticator code signed the catalog in, as the review needs a passkey's
// sign-in (a code can be phished).

export const API = '/catalog/guessnyc-review/api';
/** Where Max signs in: the catalog itself (this site's /catalog/), in a new tab. */
export const CATALOG_SIGNIN = '/catalog/';
/** The catalog's settings, where a code's sign-in is signed out (sign out of this device) before a passkey's. */
export const CATALOG_SETTINGS = '/catalog/settings';

export class ReviewError extends Error {
  /**
   * status: the HTTP status, 0 when the site could not be reached; signin: no one is signed in; passkey: signed in with
   * an authenticator code, and the review needs a passkey; kind: the server's.
   */
  constructor(status, message, { signin = false, passkey = false, kind = '' } = {}) {
    super(message);
    this.status = status;
    this.signin = signin;
    this.passkey = passkey;
    this.kind = kind;
  }
}

/** What a failed answer says, in the window's words when the server's own are not there to say it. */
function said(status, data) {
  // the GuessNYC server's 503 is the catalog not answering its session check
  if (status === 503 && data && data.error) return 'the catalog did not answer, so your sign-in could not be checked. try again in a minute.';
  if (data && typeof data.error === 'string' && data.error) return data.error;
  if (status === 502 || status === 503 || status === 504) return "the game's server did not answer. try again in a minute.";
  return `the review answered ${status}.`;
}

async function call(method, path, body, signal) {
  const init = { method, cache: 'no-store', credentials: 'same-origin', signal, headers: { Accept: 'application/json' } };
  if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(API + path, init);
  } catch (err) {
    if (err && err.name === 'AbortError') throw err;
    throw new ReviewError(0, 'could not reach the review. check the connection and try again.');
  }
  const data = await res.json().catch(() => null);
  if (res.status === 401) throw new ReviewError(401, 'sign in through the catalog first.', { signin: true });
  if (res.status === 403 && data && data.passkey === true) throw new ReviewError(403, 'the review needs a passkey sign-in.', { passkey: true });
  if (!res.ok) throw new ReviewError(res.status, said(res.status, data), { kind: (data && data.kind) || '' });
  // a page where the review's answer should be: the GuessNYC server (or the site's block for it) is not there yet
  if (!data || typeof data !== 'object') throw new ReviewError(res.status, 'the review is not answering here yet. try again later.');
  return data;
}

/** { waiting (oldest first), decided (the last 30 days, newest first), held (from hidden players) }. */
export const getQueue = (signal) => call('GET', '/queue', undefined, signal);
/** { photo, already } */
export const pick = (id) => call('POST', '/pick', { id });
/** { photo, already, file: { deleted, problem } } */
export const decline = (id, reason) => call('POST', '/decline', { id, reason });

/** The photo's stored file, for an <img> (same origin, so the cookie goes with it). */
export const imageUrl = (id) => `${API}/photos/${encodeURIComponent(id)}/image`;

/**
 * Why the photo's file did not load: 'signin', 'passkey' (signed in with a code), 'deleted', 'missing', 'catalog' (the
 * catalog did not answer), or 'failed'. Asks with HEAD, which sends no picture back (and no body, so a 403 on it is
 * the review's only one for reading: a code's sign-in).
 */
export async function whyNoImage(id) {
  try {
    const res = await fetch(imageUrl(id), { method: 'HEAD', cache: 'no-store', credentials: 'same-origin' });
    if (res.status === 401) return 'signin';
    if (res.status === 403) return 'passkey';
    if (res.status === 410) return 'deleted';
    if (res.status === 404) return 'missing';
    if (res.status === 503) return 'catalog';
    return 'failed';
  } catch {
    return 'failed';
  }
}
