// The photo review's pure parts (model.js): a reason held to the GuessNYC server's rules (backend/lib/submissions.js
// reviewReason), a photo turned upright by its EXIF orientation, and the words its details read in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  REASON_MAX, REASONS, charCount, colourText, dayText, fileDateText, fileText, low, mapLink, reasonProblem, senderText, sizeText,
  tidyReason, timeText, upright, whereText, yearLong, yearText,
} from './model.js';

test("a reason: the server's rules, said before sending", () => {
  assert.equal(reasonProblem('Too dark to see the street.'), null);
  assert.equal(reasonProblem('  Too dark\nto see.  '), null);
  assert.equal(tidyReason('  Too dark\n\tto  see.  '), 'Too dark to see.');
  for (const empty of [undefined, null, '', '   ', '\n']) assert.match(reasonProblem(empty), /write a short reason/);
  assert.equal(reasonProblem('y'.repeat(REASON_MAX)), null, 'exactly 200 is fine');
  assert.match(reasonProblem('y'.repeat(REASON_MAX + 1)), /at most 200/);
  assert.equal(charCount('\u{1F319}\u00E9'), 2, 'counted as the server counts: code points');
  assert.equal(reasonProblem(`${'\u00E9'.repeat(REASON_MAX)}`), null, 'an accented letter is one character');
  for (const dash of ['\u2012', '\u2013', '\u2014', '\u2015', '\u2E3A', '\u2E3B']) assert.match(reasonProblem(`Too dark ${dash} sorry`), /dashes/);
  assert.equal(reasonProblem('A well-lit street, not a portrait.'), null, 'a hyphen is fine');
  assert.match(reasonProblem('Too dark \u{1F319}'), /emoji/);
  assert.match(reasonProblem('Too dark\u0007'), /control/);
  assert.match(reasonProblem('Too dark \u202Eyrros'), /control/);
  assert.match(reasonProblem('Too dark \uD800'), /cannot be shown/);
  for (const r of REASONS) assert.equal(reasonProblem(r), null, r);
});

test('a photo upright: the box takes the turned size, and the picture fills it once turned', () => {
  const plain = upright({ width: 4000, height: 3000, orientation: 1 });
  assert.deepEqual([plain.w, plain.h, plain.turned], [4000, 3000, false]);
  assert.deepEqual(plain.style, { width: '100%', height: '100%', transform: 'translate(-50%, -50%)' });
  assert.deepEqual(upright({ width: 4000, height: 3000, orientation: null }), plain, 'no orientation: as stored');
  assert.deepEqual(upright({ width: 4000, height: 3000, orientation: 9 }), plain, 'an orientation that is not one: as stored');
  // A phone's portrait photo, stored sideways with orientation 6: upright it is 3000 wide and 4000 tall, and the stored
  // picture, 4000 x 3000, is as wide as the box is tall before it turns.
  const phone = upright({ width: 4000, height: 3000, orientation: 6 });
  assert.deepEqual([phone.w, phone.h, phone.turned], [3000, 4000, true]);
  assert.equal(phone.style.transform, 'translate(-50%, -50%) rotate(90deg)');
  const pct = (s) => Number.parseFloat(s) / 100;
  // the stored picture's width in box widths times the box's width (w) is the box's height (h), and the other way round
  assert.ok(Math.abs(pct(phone.style.width) * phone.w - phone.h) < 1e-9);
  assert.ok(Math.abs(pct(phone.style.height) * phone.h - phone.w) < 1e-9);
  const turns = [1, 2, 3, 4, 5, 6, 7, 8].map((o) => upright({ width: 10, height: 20, orientation: o }).style.transform.replace('translate(-50%, -50%)', '').trim());
  assert.deepEqual(turns, ['', 'scaleX(-1)', 'rotate(180deg)', 'scaleY(-1)', 'rotate(90deg) scaleY(-1)', 'rotate(90deg)', 'rotate(90deg) scaleX(-1)', 'rotate(-90deg)']);
  for (const o of [5, 6, 7, 8]) assert.deepEqual([upright({ width: 10, height: 20, orientation: o }).w, upright({ width: 10, height: 20, orientation: o }).h], [20, 10], `orientation ${o} turns it`);
});

/** Where a point of the stored picture lands once the CSS turns it, about the centre (y down, as on a screen). */
function land(transform, [x, y]) {
  let p = [x, y];
  // CSS applies the functions right to left to the point
  for (const fn of transform.replace('translate(-50%, -50%)', '').split(' ').filter(Boolean).reverse()) {
    if (fn === 'scaleX(-1)') p = [-p[0], p[1]];
    else if (fn === 'scaleY(-1)') p = [p[0], -p[1]];
    else if (fn === 'rotate(180deg)') p = [-p[0], -p[1]];
    else if (fn === 'rotate(90deg)') p = [-p[1], p[0]];
    else if (fn === 'rotate(-90deg)') p = [p[1], -p[0]];
    else throw new Error(fn);
  }
  return p;
}

test('each orientation puts the picture\'s first row where EXIF says it belongs', () => {
  // EXIF: where the stored picture's top-left corner (its 0th row and column) is seen. Top-left of a w x h picture,
  // about its centre: (-1, -1) in units of half its size.
  const corner = [-1, -1];
  const seen = { 1: [-1, -1], 2: [1, -1], 3: [1, 1], 4: [-1, 1], 5: [-1, -1], 6: [1, -1], 7: [1, 1], 8: [-1, 1] };
  for (let o = 1; o <= 8; o += 1) {
    const { style } = upright({ width: 10, height: 20, orientation: o });
    assert.deepEqual(land(style.transform, corner).map((v) => v + 0), seen[o], `orientation ${o}`);
  }
  // and its first row runs along the top (orientations 1 to 4) or down the left or right side (5 to 8)
  const along = (o) => {
    const { style } = upright({ width: 10, height: 20, orientation: o });
    const a = land(style.transform, [-1, -1]);
    const b = land(style.transform, [1, -1]);
    return a[0] === b[0] ? 'side' : 'top or bottom';
  };
  for (const o of [1, 2, 3, 4]) assert.equal(along(o), 'top or bottom');
  for (const o of [5, 6, 7, 8]) assert.equal(along(o), 'side');
});

test('the details in words', () => {
  const p = { year: 1987, exact: true, hood: 'Flatiron', borough: 'Manhattan', width: 4032, height: 3024, type: 'jpeg', bytes: 3355443 };
  assert.equal(yearText(p), '1987');
  assert.equal(yearText({ ...p, exact: false }), 'about 1987');
  assert.equal(yearLong(p), '1987, exact');
  assert.equal(yearLong({ ...p, exact: false }), 'about 1987 (within a few years)');
  assert.equal(whereText(p), 'Flatiron, Manhattan');
  assert.equal(whereText({ ...p, hood: null }), 'Manhattan');
  assert.equal(fileText(p), '4032 x 3024 · jpeg · 3.2 mb');
  assert.equal(sizeText(860160), '840 kb');
  assert.equal(sizeText(10), '1 kb');
  assert.equal(colourText(null), 'no profile, so srgb');
  assert.match(colourText('display-p3'), /curate turns it into srgb/);
  assert.match(colourText('other'), /another profile/);
  assert.equal(fileDateText('2019-07-04'), 'jul 4, 2019');
  assert.equal(fileDateText(null), 'none');
  const now = new Date(2026, 11, 11, 12);
  assert.equal(dayText(new Date(2026, 11, 11, 21, 42).toISOString(), now), 'dec 11');
  assert.equal(dayText(new Date(2025, 0, 2, 9, 5).toISOString(), now), 'jan 2, 2025');
  assert.equal(timeText(new Date(2026, 11, 11, 21, 42).toISOString(), now), 'dec 11, 9:42 pm');
  assert.equal(timeText(new Date(2026, 11, 11, 0, 5).toISOString(), now), 'dec 11, 12:05 am');
  assert.equal(senderText({ id: 12, sent: 3, picked: 1, gone: false }), 'player 12 · sent 3 · 1 picked');
  assert.equal(senderText({ id: 12, sent: 1, picked: 0, gone: true }), 'player 12 · sent 1 · no longer in the database');
  assert.equal(mapLink(40.7359, -73.9911), 'https://www.google.com/maps/search/?api=1&query=40.7359%2C-73.9911');
  assert.equal(low('Photo 3 is in the pool.'), 'photo 3 is in the pool.');
  assert.equal(low('The catalog did not answer. Try again in a minute.'), 'the catalog did not answer. try again in a minute.');
  assert.equal(low('Sent to GuessNYC. NYC is fine.'), 'sent to GuessNYC. NYC is fine.', 'a name in capitals stays');
  assert.equal(low(''), '');
  for (const words of [colourText('display-p3'), colourText('other'), yearLong({ ...p, exact: false }), ...REASONS]) {
    assert.ok(!/[\u2012-\u2015\u2E3A\u2E3B]/.test(words), `no dashes: ${words}`);
  }
});
