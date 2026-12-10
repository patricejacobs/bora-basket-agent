/**
 * Who hands the parcel over, at a place the shop has printed a code for.
 *
 * A sticker on a wall says WHERE a parcel is, and `noteParcelUplift` writes
 * that down. `nameForLandmark` can say what the place is CALLED. Neither can
 * say who to ask for at the gate or what number to ring there, and the
 * landmark book never will: `npm run streets` writes it from OpenStreetMap,
 * which holds buildings and not people.
 *
 * `sender_name` and `sender_phone` are both REQUIRED fields of
 * `create_parcel_job`, so everything this book does not hold stays a question
 * asked of somebody standing at the counter with the parcel in their hand.
 *
 * KEPT BY HAND, in data/uplift-contacts.csv, for the same reason
 * data/landmarks-by-hand.csv is: it is the shop's own knowledge of its own
 * stickers and no import can produce it. Changing it needs a push, which is
 * the right cost for a fact that changes when somebody moves a sticker.
 */
import { readFileSync } from 'node:fs';
import { plain, zones } from './zones.ts';
import { nameForLandmark } from './landmark-memory.ts';

export type UpliftContact = {
  /** The place as the shop's own books spell it, which is what a code carries. */
  place: string;
  /** The name an associate asks for at the gate. It becomes the sender. */
  who: string;
  /** Digits only, carrying a country code. */
  phone: string;
};

let book = new Map<string, UpliftContact>();
let refused: string[] = [];
let read = false;

/**
 * The shop's own country code, in front of a number written the local way.
 *
 * Nobody here writes 592 before their own number, and a row in that CSV is
 * written the way somebody says it out loud. But two card lines print a `+`
 * in front of whatever they are given — the job details and the desk's own
 * copy both say `+${contactPhone}` — so seven digits kept raw would print as
 * "+6497570", which is not a number anybody can ring.
 *
 * ONLY ON SEVEN, which is the whole of a Guyanese number. Anything longer is
 * taken as already carrying a code, and anything shorter is not a telephone
 * number at all. `sameNumber` in `dispatch.ts` compares two numbers by their
 * ending, so a customer who later types the seven digits still matches a row
 * stored this way.
 */
const COUNTRY_CODE = '592';

export function asDialable(written: string): string {
  const digits = String(written ?? '').replace(/[^0-9]/g, '');
  return digits.length === 7 ? `${COUNTRY_CODE}${digits}` : digits;
}

/**
 * Whether the books hold this place under this exact spelling.
 *
 * Exact, because the place is how a row is FOUND: a code carries the
 * spelling the books hold, and a row filed under anything else is a row that
 * never applies. `findZone` would say yes to "Stabrek Market" by matching
 * Stabroek inside it, which is the kind of yes that hides a typo instead of
 * reporting it.
 */
function booksHold(place: string): boolean {
  return nameForLandmark(place) === place || zones().some((z) => z.place === place);
}

/**
 * Reads the book from the text of the CSV. Replaces whatever was loaded.
 *
 * Commas separate the three columns and nothing quotes them, which is the
 * same shape data/landmarks.csv is read in. No name in this file may hold
 * one.
 *
 * A row naming a place no book holds is REFUSED AND COUNTED rather than
 * skipped quietly. The failure it prevents is silent: the sticker goes on
 * asking a customer for a name the shop was told, and nothing anywhere says
 * the row was ignored.
 */
export function loadUpliftContacts(text: string): number {
  const next = new Map<string, UpliftContact>();
  refused = [];

  for (const line of String(text ?? '').split(/\r?\n/)) {
    const row = line.trim();
    if (row === '' || row.startsWith('#') || row.startsWith('place,')) continue;
    const [said, who, phone] = row.split(',');
    const place = (said ?? '').trim();
    const name = (who ?? '').trim();
    const number = asDialable(phone ?? '');
    if (!place) continue;

    // A row with neither a name nor a number says nothing. Not refused,
    // because it is not wrong — somebody has started a row and not finished
    // it, and there is nothing to apply either way.
    if (!name && !number) continue;

    if (!booksHold(place)) {
      refused.push(place);
      continue;
    }

    next.set(plain(place), { place, who: name, phone: number });
  }

  read = true;
  book = next;
  return book.size;
}

export function loadUpliftContactsFromDisk(file = './data/uplift-contacts.csv'): number {
  let text = '';
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    // No file is the ordinary state of a shop that has not written one. The
    // sticker then names the business and the model asks for the number, as
    // it did before this book existed.
    read = true;
    book = new Map();
    refused = [];
    return 0;
  }
  const n = loadUpliftContacts(text);
  if (n > 0) console.log(`[uplift] ${n} place(s) with somebody to ask for`);
  if (refused.length > 0) {
    console.log(
      `[uplift] ${refused.length} row(s) refused — no book holds that place under that ` +
        `spelling, so the row would never have applied: ${refused.slice(0, 4).join(', ')}` +
        (refused.length > 4 ? ', ...' : ''),
    );
  }
  return n;
}

function ensureBook(): void {
  if (!read) loadUpliftContactsFromDisk();
}

/** The rows the last load threw away, for anything that has to report them. */
export function refusedUpliftRows(): string[] {
  ensureBook();
  return [...refused];
}

/**
 * Who to ask for at a place, or null where the shop has never said.
 *
 * EXACT ONLY, after the same folding the rest of the books use, and for the
 * reason `nameForLandmark` is exact only: this fills in a name and a number
 * somebody will read as a fact, and a soundalike would put a stranger on the
 * card and ring their telephone.
 */
export function contactAtUplift(place: string): UpliftContact | null {
  ensureBook();
  const key = plain(String(place ?? ''));
  if (!key) return null;
  return book.get(key) ?? null;
}
