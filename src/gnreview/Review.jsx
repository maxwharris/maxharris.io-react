// The GuessNYC photo review (Max, 12/11/26: "build the review page on maxharris.io, accessible via the insite terminal
// 'review' (hidden command)"), in a maxOS window, signed in through the catalog. The photos players send to GuessNYC
// wait, oldest first, beside the ones decided lately (picked, or not picked with the reason the sender reads); one
// photo shows big, upright, with its details: the year, the place, the pin (and a map to check it on), the note, the
// credit, its size, the date its file said, its colours and who sent it. Pick it, or decline it with a short reason;
// declining deletes its file at once. Both run the GuessNYC server's own code (the lead's script's), and the lead then
// adds a picked photo to the game. Side by side in a wide window, one at a time in a narrow one and on a phone.
//
// api.js talks to the GuessNYC server under /catalog/guessnyc-review; model.js has the words and the turns; this lays
// it out. Everything it writes is lowercase; what a player typed shows as they typed it.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useOS } from '../os/store';
import { Icon, Disc } from '../os/icons';
import * as api from './api.js';
import {
  REASON_MAX, REASONS, charCount, colourText, count, dayText, fileDateText, fileText, low, mapLink, reasonProblem, senderText,
  tidyReason, timeText, upright, whereText, yearLong, yearText,
} from './model.js';
import './review.css';

const POLL_MS = 60000;
const WIDE = 640; // a window at least this wide shows the list and the photo side by side (beside the terminal it gets about 700)

// drawn icons, 24 px lines like the desktop's
const GLYPHS = {
  check: '<path d="m5.5 12.6 4.1 4.1 8.9-9.4"/>',
  alert: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.6v5.3"/><path d="M12 16.3v.3"/>',
  photo: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="m4.5 17.5 5-5 3.5 3.5 2.5-2.5 4 4"/>',
  gone: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><path d="M4.5 4.5 19.5 19.5"/>',
  refresh: '<path d="M18.6 9A7 7 0 1 0 19 13.5"/><path d="M19.2 4.6v4.6h-4.6"/>',
  pin: '<path d="M12 20.5s6-5.4 6-10.2a6 6 0 0 0-12 0c0 4.8 6 10.2 6 10.2z"/><circle cx="12" cy="10.3" r="2.2"/>',
  cross: '<circle cx="12" cy="12" r="8.2"/><path d="m9.2 9.2 5.6 5.6M14.8 9.2l-5.6 5.6"/>',
  no: '<path d="m7.8 7.8 8.4 8.4M16.2 7.8l-8.4 8.4"/>',
};
function Ic({ name }) {
  return <svg viewBox="0 0 24 24" className="ic" aria-hidden="true" dangerouslySetInnerHTML={{ __html: GLYPHS[name] }} />;
}

const PILL = { waiting: 'wait', picked: 'yes', 'not picked': 'no' };
function Pill({ status }) {
  return <span className={`gr-pill ${PILL[status] || 'wait'}`}>{status}</span>;
}

function Head({ sub, onRefresh, busy }) {
  return (
    <header className="wh">
      <Disc tint="scenes" glyph="eye" />
      <div><h2>photo review</h2><p className="sub">{sub}</p></div>
      <span className="sp" />
      {onRefresh && (
        <button type="button" className={`gr-ib g${busy ? ' spin' : ''}`} aria-label="look for new photos" title="look for new photos" onClick={onRefresh}>
          <Ic name="refresh" />
        </button>
      )}
    </header>
  );
}

function Gate({ icon, title, children }) {
  return (
    <div className="gr-gate">
      <span className="gr-gi">{icon}</span>
      <h3>{title}</h3>
      {children}
    </div>
  );
}

export default function Review({ win }) {
  const { phone } = useOS();
  const root = useRef(null);
  const [wide, setWide] = useState(false);
  const [snap, setSnap] = useState({ phase: 'loading', queue: null, error: '', stale: false });
  const [loading, setLoading] = useState(false);
  const [selId, setSelId] = useState(null);
  const [showPhoto, setShowPhoto] = useState(false); // narrow: the photo is open over the list
  const [busy, setBusy] = useState(''); // 'pick' or 'decline' while one is on its way
  const [done, setDone] = useState(null); // { id, text, ok }: what the last pick or decline did
  const [live, setLive] = useState('');
  const seq = useRef(0);
  const lastLoad = useRef(0);
  const busyRef = useRef('');

  useLayoutEffect(() => {
    const el = root.current;
    if (!el || typeof ResizeObserver !== 'function') return undefined;
    const ro = new ResizeObserver(([e]) => setWide(!phone && e.contentRect.width >= WIDE));
    ro.observe(el);
    return () => ro.disconnect();
  }, [phone]);

  // the photos give way to what to do first: 'signedout' (sign in through the catalog) or 'passkey' (signed in there
  // with an authenticator code, and the review needs a passkey)
  const gate = useCallback((phase) => {
    seq.current += 1;
    setSnap({ phase, queue: null, error: '', stale: false });
  }, []);

  const load = useCallback(async ({ quiet = false } = {}) => {
    const my = ++seq.current;
    lastLoad.current = Date.now();
    setLoading(true);
    try {
      const queue = await api.getQueue();
      if (my !== seq.current) return;
      setSnap({ phase: 'ready', queue, error: '', stale: false });
    } catch (err) {
      if (my !== seq.current) return;
      if (err.signin || err.passkey) setSnap({ phase: err.passkey ? 'passkey' : 'signedout', queue: null, error: '', stale: false });
      // a quiet look that fails keeps what the window has, and says it is not up to date
      else setSnap((s) => (quiet && s.queue ? { ...s, stale: true } : { phase: 'error', queue: null, error: low(err.message), status: err.status, stale: false }));
    } finally {
      if (my === seq.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // A look every minute while the window is open and the page in view, and whenever Max comes back to the page (from
  // signing in at the catalog in another tab, say).
  useEffect(() => {
    if (win.min) return undefined;
    const again = () => {
      if (document.visibilityState === 'visible' && !busyRef.current && Date.now() - lastLoad.current > 4000) load({ quiet: true });
    };
    const timer = setInterval(again, POLL_MS);
    window.addEventListener('focus', again);
    document.addEventListener('visibilitychange', again);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', again);
      document.removeEventListener('visibilitychange', again);
    };
  }, [load, win.min]);

  const toTop = () => {
    const body = root.current && root.current.closest('.body');
    if (body) body.scrollTop = 0;
  };

  const queue = snap.queue;
  const all = queue ? [...queue.waiting, ...queue.decided] : [];
  const chosen = all.find((p) => p.id === selId) || null;
  // a wide window always shows a photo: the one chosen, or the oldest waiting
  const sel = chosen || (wide && queue ? queue.waiting[0] || queue.decided[0] || null : null);
  const open = (p) => {
    setSelId(p.id);
    if (!done || done.id !== p.id) setDone(null);
    if (!wide) {
      setShowPhoto(true);
      requestAnimationFrame(toTop);
    }
  };
  const back = () => {
    setShowPhoto(false);
    requestAnimationFrame(() => {
      const row = root.current && sel && root.current.querySelector(`[data-photo="${sel.id}"]`);
      if (row) row.focus({ preventScroll: false });
    });
  };

  async function act(kind, p, reason) {
    busyRef.current = kind;
    setBusy(kind);
    setSelId(p.id);
    try {
      if (kind === 'pick') {
        const r = await api.pick(p.id);
        const text = r.already
          ? `photo ${p.id} was picked already.`
          : `picked. player ${p.player.id} sees picked. the lead adds it to the game: export, curate/submission.py, then import (docs/b13-submissions.md).`;
        setDone({ id: p.id, text, ok: true });
        setLive(`photo ${p.id} picked.`);
      } else {
        const r = await api.decline(p.id, reason);
        const file = r.file && !r.file.deleted ? `its file could not be deleted (${r.file.problem}): the lead deletes it by hand.` : 'its file is deleted.';
        const text = r.already ? `photo ${p.id} was not picked already.` : `not picked. ${file} the sender reads: "${r.photo.reason}"`;
        setDone({ id: p.id, text, ok: true });
        setLive(`photo ${p.id} not picked.`);
      }
      await load({ quiet: true });
      return true;
    } catch (err) {
      if (err.signin || err.passkey) {
        gate(err.passkey ? 'passkey' : 'signedout');
        return false;
      }
      setDone({ id: p.id, text: low(err.message), ok: false });
      setLive(low(err.message));
      return false;
    } finally {
      busyRef.current = '';
      setBusy('');
    }
  }

  // ---------------------------------------------------------------- signed out, a code's sign-in, offline, loading

  if (snap.phase === 'passkey') {
    return (
      <div className="gr" ref={root}>
        <Head sub="needs your passkey" />
        <Gate icon={<Icon name="lock" />} title="this needs your passkey">
          <p>you signed in to the catalog with an authenticator code. the photos players send stay behind a passkey: review from a device that has yours, or sign out at the catalog (settings, in a new tab) and sign in again with your passkey.</p>
          <div className="row">
            <a className="btn acc g" href={api.CATALOG_SETTINGS} target="_blank" rel="noopener noreferrer"><Icon name="out" />open the catalog&apos;s settings</a>
            <button type="button" className="btn g" onClick={() => load()}>try again</button>
          </div>
        </Gate>
      </div>
    );
  }
  if (snap.phase === 'signedout') {
    return (
      <div className="gr" ref={root}>
        <Head sub="signed out" />
        <Gate icon={<Icon name="lock" />} title="sign in to review photos">
          <p>the review uses your catalog sign-in. sign in there (it opens in a new tab), then come back here.</p>
          <div className="row">
            <a className="btn acc g" href={api.CATALOG_SIGNIN} target="_blank" rel="noopener noreferrer"><Icon name="out" />sign in through the catalog</a>
            <button type="button" className="btn g" onClick={() => load()}>try again</button>
          </div>
        </Gate>
      </div>
    );
  }
  if (snap.phase === 'error') {
    return (
      <div className="gr" ref={root}>
        <Head sub="offline" />
        <Gate icon={<Ic name="alert" />} title="could not load the photos">
          <p>{snap.error || 'something went wrong.'}</p>
          <div className="row"><button type="button" className="btn g" disabled={loading} onClick={() => load()}>{loading ? 'trying' : 'try again'}</button></div>
        </Gate>
      </div>
    );
  }
  if (!queue) {
    return (
      <div className="gr" ref={root} aria-busy="true">
        <Head sub="loading" />
        <div className="gr-skel" aria-hidden="true"><i /><i /><i /><i /></div>
      </div>
    );
  }

  // ---------------------------------------------------------------- the queue

  const waitingN = queue.waiting.length;
  const sub = `guessnyc · ${waitingN ? `${waitingN} waiting` : 'nothing waiting'}${snap.stale ? ' · not up to date' : ''}`;
  const nextUp = sel ? queue.waiting.find((p) => p.id !== sel.id) || null : null;
  const listShown = wide || !showPhoto || !sel;
  const photoShown = wide || (showPhoto && sel);

  return (
    <div className={`gr${wide ? ' wide' : ''}`} ref={root}>
      <Head sub={sub} busy={loading} onRefresh={() => load({ quiet: true })} />
      <div className="gr-main">
        {listShown && (
          <nav className="gr-list" aria-label="photos sent">
            <section aria-labelledby="gr-wait-h">
              <h3 className="gr-h" id="gr-wait-h"><span>waiting</span>{waitingN > 0 && <span>{waitingN}, oldest first</span>}</h3>
              {waitingN ? (
                <ul>{queue.waiting.map((p) => <Row key={p.id} p={p} on={sel && sel.id === p.id} onOpen={open} />)}</ul>
              ) : (
                <p className="gr-none">nothing waiting. every photo sent so far has had a look.</p>
              )}
              {queue.held > 0 && <p className="gr-held">{count(queue.held, 'more photo', 'more photos')} from players hidden by moderation {queue.held === 1 ? 'stays' : 'stay'} with the lead&apos;s script.</p>}
            </section>
            {queue.decided.length > 0 && (
              <section aria-labelledby="gr-done-h">
                <h3 className="gr-h" id="gr-done-h"><span>decided lately</span><span>30 days</span></h3>
                <ul>{queue.decided.map((p) => <Row key={p.id} p={p} on={sel && sel.id === p.id} onOpen={open} />)}</ul>
              </section>
            )}
          </nav>
        )}
        {photoShown && (
          sel ? (
            <Photo
              key={sel.id}
              p={sel}
              wide={wide}
              busy={busy}
              done={done && done.id === sel.id ? done : null}
              nextUp={nextUp}
              onBack={back}
              onOpen={open}
              onPick={() => act('pick', sel)}
              onDecline={(reason) => act('decline', sel, reason)}
              onGate={gate}
            />
          ) : (
            <div className="gr-empty">
              <span className="gr-gi"><Ic name="photo" /></span>
              <h3>nothing to look at</h3>
              <p>new photos turn up here as players send them.</p>
            </div>
          )
        )}
      </div>
      <p className="vh" aria-live="polite">{live}</p>
    </div>
  );
}

// ---------------------------------------------------------------- a row of the list

function Row({ p, on, onOpen }) {
  const title = [yearText(p), p.borough].filter(Boolean).join(' · ');
  const line = p.status === 'waiting' ? [dayText(p.sent), p.place || p.hood].filter(Boolean).join(' · ')
    : p.status === 'not picked' ? `not picked: ${p.reason}`
      : ['picked', p.place || p.hood].filter(Boolean).join(' · ');
  return (
    <li>
      <button type="button" className="gr-row" data-photo={p.id} aria-current={on || undefined} onClick={() => onOpen(p)}>
        <span className="gr-num">{p.id}</span>
        <span className="gr-rt">
          <b>{title}</b>
          <small>{line}</small>
        </span>
        {p.status !== 'waiting' && (
          <span className={`gr-mark ${p.status === 'picked' ? 'yes' : 'no'}`} aria-hidden="true"><Ic name={p.status === 'picked' ? 'check' : 'no'} /></span>
        )}
      </button>
    </li>
  );
}

// ---------------------------------------------------------------- one photo

function Photo({ p, wide, busy, done, nextUp, onBack, onOpen, onPick, onDecline, onGate }) {
  const [why, setWhy] = useState(null); // the reason being written, or null
  const [tried, setTried] = useState(false);
  const area = useRef(null);
  const problem = why === null ? null : reasonProblem(why);
  const canDecline = (p.status === 'waiting' || p.status === 'picked') && !p.inGame;

  const send = async (e) => {
    e.preventDefault();
    setTried(true);
    if (problem) return;
    if (await onDecline(tidyReason(why))) {
      setWhy(null);
      setTried(false);
    }
  };

  return (
    <article className="gr-photo" aria-labelledby="gr-ph-h">
      {!wide && (
        <button type="button" className="gr-back g" onClick={onBack}><Icon name="back" />all photos</button>
      )}
      <Picture key={p.file} p={p} onGate={onGate} />
      <header className="gr-ph">
        <h3 id="gr-ph-h">photo {p.id}</h3>
        <Pill status={p.status} />
        <span className="gr-sent">sent {timeText(p.sent)}</span>
      </header>

      {done && (
        <p className={`gr-done${done.ok ? '' : ' bad'}`} role={done.ok ? 'status' : 'alert'}>
          <Ic name={done.ok ? 'check' : 'alert'} /><span>{done.text}</span>
        </p>
      )}

      {why === null && (
        <div className="gr-acts">
          {p.status === 'waiting' && p.file === 'kept' && (
            <button type="button" className="btn acc g" disabled={!!busy} onClick={onPick}><Ic name="check" />{busy === 'pick' ? 'picking' : 'pick'}</button>
          )}
          {canDecline && (
            <button type="button" className="btn g" disabled={!!busy} onClick={() => setWhy('')}><Ic name="cross" />decline</button>
          )}
          {nextUp && p.status !== 'waiting' && (
            <button type="button" className="btn g" onClick={() => onOpen(nextUp)}>next waiting<Icon name="next" /></button>
          )}
        </div>
      )}
      {why === null && p.status === 'picked' && !done && (
        <p className="gr-note">{p.inGame
          ? `in the game as photo ${p.inGame}. taking it out is the lead's, by hand.`
          : 'picked: the lead adds it to the game (export, curate/submission.py, then import: docs/b13-submissions.md).'}</p>
      )}
      {why === null && p.status === 'waiting' && p.file === 'missing' && !done && (
        <p className="gr-note">without its file it cannot be picked: the game needs the photo itself. decline it, or ask the lead to look.</p>
      )}
      {p.status === 'not picked' && !done && (
        <p className="gr-note">not picked {dayText(p.decided)}. the sender reads: &quot;{p.reason}&quot;</p>
      )}

      {why !== null && (
        <form className="gr-why" onSubmit={send} noValidate>
          <label htmlFor="gr-reason">why not? the sender reads this beside &quot;not picked&quot;, and the photo&apos;s file is deleted at once.</label>
          <div className="gr-chips" role="group" aria-label="reasons to start from">
            {REASONS.map((r) => (
              <button key={r} type="button" onClick={() => { setWhy(r); if (area.current) area.current.focus(); }}>{r}</button>
            ))}
          </div>
          <textarea
            id="gr-reason"
            ref={area}
            autoFocus
            rows={3}
            value={why}
            disabled={!!busy}
            aria-invalid={tried && !!problem}
            aria-describedby="gr-reason-n gr-reason-e"
            onChange={(e) => setWhy(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setWhy(null); setTried(false); } }}
          />
          <div className="gr-wf">
            <span id="gr-reason-e" className="gr-err" aria-live="polite">{tried && problem ? problem : ''}</span>
            <span id="gr-reason-n" className={charCount(tidyReason(why)) > REASON_MAX ? 'over' : ''}>{charCount(tidyReason(why))} / {REASON_MAX}</span>
          </div>
          <div className="row">
            <button type="submit" className="btn acc g" disabled={!!busy}><Ic name="cross" />{busy === 'decline' ? 'declining' : 'decline'}</button>
            <button type="button" className="btn g" disabled={!!busy} onClick={() => { setWhy(null); setTried(false); }}>cancel</button>
          </div>
        </form>
      )}

      <dl className="gr-dl">
        <div><dt>year</dt><dd>{yearLong(p)}</dd></div>
        <div><dt>place</dt><dd>{p.place || <span className="gr-q">none given</span>}</dd></div>
        <div><dt>neighborhood</dt><dd>{whereText(p)}</dd></div>
        <div>
          <dt>pin</dt>
          <dd>
            <span className="gr-pin">{p.lat.toFixed(5)}, {p.lng.toFixed(5)}</span>
            <a className="lnk g" href={mapLink(p.lat, p.lng)} target="_blank" rel="noopener noreferrer"><Ic name="pin" />see it on a map<Icon name="out" /></a>
          </dd>
        </div>
        <div><dt>note</dt><dd>{p.note || <span className="gr-q">none</span>}</dd></div>
        <div><dt>credit</dt><dd>{p.credit || <span className="gr-q">none, so the game says &quot;{p.creditInGame}&quot;</span>}</dd></div>
        <div><dt>size</dt><dd>{fileText(p)}</dd></div>
        <div><dt>file date</dt><dd>{fileDateText(p.fileDate)}</dd></div>
        <div><dt>colours</dt><dd>{colourText(p.colourSpace)}</dd></div>
        <div><dt>sent by</dt><dd>{senderText(p.player)}</dd></div>
        {p.status !== 'waiting' && p.decided && (
          <div><dt>{p.status}</dt><dd>{timeText(p.decided)}{p.reason ? `: "${p.reason}"` : ''}</dd></div>
        )}
      </dl>
    </article>
  );
}

// ---------------------------------------------------------------- the photo itself, upright

const GONE_WORDS = {
  deleted: 'its file was deleted when it was not picked.',
  missing: 'its file is not on the server. the lead can look in the submissions folder.',
  catalog: 'the catalog did not answer, so the photo could not load.',
  failed: 'the photo did not load.',
};

function Picture({ p, onGate }) {
  const [state, setState] = useState(p.file === 'kept' ? 'loading' : p.file);
  const [tries, setTries] = useState(0);
  const u = upright(p);

  const failed = async () => {
    const why = await api.whyNoImage(p.id);
    if (why === 'signin' || why === 'passkey') onGate(why === 'passkey' ? 'passkey' : 'signedout');
    else setState(why);
  };

  if (GONE_WORDS[state]) {
    return (
      <div className="gr-gone" role="img" aria-label={GONE_WORDS[state]}>
        <Ic name={state === 'deleted' || state === 'missing' ? 'gone' : 'alert'} />
        <p>{GONE_WORDS[state]}</p>
        {(state === 'failed' || state === 'catalog') && (
          <button type="button" className="btn g" onClick={() => { setTries((n) => n + 1); setState('loading'); }}>try again</button>
        )}
      </div>
    );
  }
  return (
    <div className={`gr-pic${state === 'loading' ? ' busy' : ''}`} style={{ '--ar': String(u.w / u.h) }}>
      <img
        key={tries}
        src={api.imageUrl(p.id)}
        alt={`the photo player ${p.player.id} sent${p.place ? `, of ${p.place}` : ''}`}
        style={u.style}
        decoding="async"
        onLoad={() => setState('shown')}
        onError={failed}
      />
    </div>
  );
}
