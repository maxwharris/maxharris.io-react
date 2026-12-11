// The photo review's words and shapes, without React (Review.jsx lays them out; tested in model.test.js): a reason's
// rules (the GuessNYC server's own, backend/lib/submissions.js reviewReason, so the window says what is wrong before it
// sends), which way up a photo goes, and how its details read. Everything the window writes is lowercase; what a
// player typed (the place, the note, the credit) is shown as they typed it.

export const REASON_MAX = 200;

// em and en dashes and their kin, as the server refuses them; emoji; control characters and the marks that turn text
// around (the sender reads the reason in their own list)
const DASHES = /[\u2012-\u2015\u2E3A\u2E3B]/;
const PICTURE = /\p{Extended_Pictographic}/u;
const CONTROL = /[\p{Cc}\u202A-\u202E\u2066-\u2069]/u;

/** A reason as the server keeps it: NFC, runs of white space one space, trimmed. */
export const tidyReason = (raw) => String(raw ?? '').normalize('NFC').replace(/\s+/gu, ' ').trim();

/** Characters, as the server counts them (code points, not UTF-16 units). */
export const charCount = (s) => [...String(s ?? '')].length;

/** What is wrong with a reason, in the window's words, or null when the server will take it. */
export function reasonProblem(raw) {
  if (typeof raw === 'string' && typeof raw.isWellFormed === 'function' && !raw.isWellFormed()) {
    return 'that has a character that cannot be shown. take it out.';
  }
  const r = tidyReason(raw);
  if (!r) return 'write a short reason the sender reads.';
  if (charCount(r) > REASON_MAX) return `at most ${REASON_MAX} characters.`;
  if (DASHES.test(r)) return 'no em or en dashes: the sender reads plain words.';
  if (PICTURE.test(r)) return 'no emoji: plain words only.';
  if (CONTROL.test(r)) return 'take out the control characters.';
  return null;
}

/** Reasons to start from, in the reviewer's guide's terms (GuessNYC docs/b13-submissions.md); each can be edited. */
export const REASONS = [
  'We look for street scenes of the city.',
  'A photo with a person as its subject is not one we can use.',
  'The year did not fit what we could see.',
  'Too dark or blurry to play.',
];

// The CSS that turns a picture stored as the camera wrote it upright, for each EXIF orientation (1 to 8). The server
// takes the file's metadata out and keeps only this number, so the browser cannot do it by itself.
const TURNS = {
  1: '',
  2: 'scaleX(-1)',
  3: 'rotate(180deg)',
  4: 'scaleY(-1)',
  5: 'rotate(90deg) scaleY(-1)',
  6: 'rotate(90deg)',
  7: 'rotate(90deg) scaleX(-1)',
  8: 'rotate(-90deg)',
};

/**
 * A photo upright: { w, h } its size once turned, and the stored picture's style inside a box of that shape (centred,
 * sized so that once turned it fills the box). orientation: 1 to 8, or null (as stored).
 */
export function upright({ width, height, orientation }) {
  const o = Number.isInteger(orientation) && TURNS[orientation] !== undefined ? orientation : 1;
  const turned = o >= 5;
  const w = turned ? height : width;
  const h = turned ? width : height;
  const style = {
    width: turned ? `${(h / w) * 100}%` : '100%',
    height: turned ? `${(w / h) * 100}%` : '100%',
    transform: `translate(-50%, -50%)${TURNS[o] ? ` ${TURNS[o]}` : ''}`,
  };
  return { w, h, turned, style };
}

/** The pin on a map, in a new tab. */
export const mapLink = (lat, lng) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`;

export const yearText = (p) => (p.exact ? String(p.year) : `about ${p.year}`);
export const yearLong = (p) => (p.exact ? `${p.year}, exact` : `about ${p.year} (within a few years)`);
export const whereText = (p) => [p.hood, p.borough].filter(Boolean).join(', ');

export function sizeText(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} mb`;
  return `${Math.max(1, Math.round(n / 1024))} kb`;
}

const KIND = { jpeg: 'jpeg', png: 'png', webp: 'webp' };
export const fileText = (p) => `${p.width} x ${p.height} · ${KIND[p.type] || p.type} · ${sizeText(p.bytes)}`;

/** The colour space the photo's numbers are in (from the profile its file had), and what curate does with it. */
export function colourText(space) {
  if (!space) return 'no profile, so srgb';
  if (space === 'srgb') return 'srgb';
  if (space === 'display-p3') return "display p3, a phone's: it looks a little flat here, and curate turns it into srgb";
  if (space === 'adobe-rgb') return 'adobe rgb: curate turns it into srgb';
  return 'another profile: curate says so, look at it there';
}

const MONTH = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** "dec 11" (with the year when it is not this one), in this device's time. */
export function dayText(iso, now = new Date()) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const day = `${MONTH[d.getMonth()]} ${d.getDate()}`;
  return d.getFullYear() === now.getFullYear() ? day : `${day}, ${d.getFullYear()}`;
}

/** "dec 11, 9:42 pm", in this device's time. */
export function timeText(iso, now = new Date()) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const h = d.getHours();
  return `${dayText(iso, now)}, ${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

/** A date with no time, as the file said it ("2019-07-04"): "jul 4, 2019". */
export function fileDateText(day) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day || ''));
  if (!m) return 'none';
  return `${MONTH[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}`;
}

export const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Who sent it: "player 12 · sent 3 · 1 picked". */
export function senderText(player) {
  const bits = [`player ${player.id}`, `sent ${player.sent}`];
  if (player.picked) bits.push(`${player.picked} picked`);
  if (player.gone) bits.push('no longer in the database');
  return bits.join(' · ');
}

/** Sentences from the server, in the window's voice: each one's first letter lowercase. */
export const low = (s) => String(s || '').replace(/(^|[.!?:]\s+)([A-Z])(?=[a-z\s])/g, (m, before, letter) => before + letter.toLowerCase());
