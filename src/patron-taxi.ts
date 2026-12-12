/**
 * The code a patron scans when they are ready to leave.
 *
 * Asked for: "patrons at a restaurant must only be able to scan a code to get
 * a taxi when ready to leave. Built into the QR Code must be the coordinates
 * and name of the restaurant or location. When the customer scans the code,
 * the message that is sent must be I am at xyz location, I require a taxi
 * please."
 *
 * ONE JOB AND NO QUESTION. `/r/HERE/<place>` asks which service, because a
 * hotel desk cannot know whether the person holding the phone wants a car or
 * wants lunch. A table in a restaurant is not a hotel desk: a diner who has
 * finished eating wants a car, and the Delivery tap beside it was a door into
 * the kitchen's own booking form - where whoever types the line sets the
 * MEAL price. A patron code that offers one service offers no way in.
 *
 * WHAT WAS MEASURED FIRST, over the one restaurant on file.
 *
 *   - `/r/TAXI/a-taste-of-guyana-roti-shop-and-bakery` is printable today and
 *     writes "Taxi from A Taste of Guyana Roti Shop & Bakery, please." It IS
 *     recognised as a printed code's words - and the pickup prices NOWHERE:
 *     `resolveEnd` returns `unknown` for that name, and `quoteTrip` to Kitty,
 *     to Beterverwagting and to Diamond all came back `unknown`. A patron
 *     standing inside the restaurant was asked which area they were in.
 *
 *   - The sentence asked for above was not recognised as a scan AT ALL, so it
 *     met "Please select your language" - the screen doing the opposite of
 *     its job, in front of somebody who had already said what they wanted.
 *
 *   - And had anything tried to read it, `readEnds` took the pickup as
 *     "A Taste of Guyana Roti Shop & Bakery (6.8124, 58.1591), I require a
 *     taxi" - with THE MINUS SIGN GONE. -58.1591 became 58.1591, which is in
 *     the Java Sea. A coordinate read by the general machinery is a hazard,
 *     which is why this module reads the sentence itself, first, and whole.
 *
 * WHY THE COORDINATES ARE IN THE SQUARE AND NOT ONLY IN THE BOOK.
 *
 * The shop's own book holds this restaurant's pin, so a sticker COULD carry
 * the name alone and have the pin looked up. It would stop working the day
 * the restaurant left the book, and a sticker on a wall outlives any row in
 * a database - it is printed once and nobody goes back for it. A code that
 * carries its own coordinates places the patron whatever the book says, and
 * places a location the book never held at all.
 *
 * It is also the only thing in the sentence that CAN place them. Measured
 * above: the name prices nothing. The pin settles to Alberttown, 0.39 km
 * away, and prices every trip the tariff prices.
 *
 * THE PIN IS WHAT MAKES IT A SCAN. The other printed forms are recognised by
 * their place being one the books hold, spelled the way the books spell it,
 * because that is the only spelling a code can carry. This one is recognised
 * by carrying a coordinate inside Guyana - which no customer types by
 * accident, and which keeps the sticker working when the books change under
 * it. The bounds check is not decoration: a swapped pair and a dropped minus
 * are the two ways a coordinate goes wrong, and both land outside the box.
 *
 * THE NAME IS FOR THE PATRON AND THE DRIVER; THE PIN IS FOR THE FARE. The
 * read-back says the restaurant, because that is where they are standing and
 * reading back what somebody said is how this shop asks anything. The fare
 * comes off the area the pin falls in, through `priceableEnd` - the same call
 * that prices every other end, so the two can never disagree.
 */

import { formatCoordinates } from './location.ts';
import { priceableEnd } from './taxi.ts';
import { resolveEnd } from './taxi-ends.ts';

export type Pin = { latitude: number; longitude: number };

/**
 * The box Guyana fits in, and the whole of what makes a coordinate believable.
 *
 * The country runs from about 1.17°N to 8.56°N and from 56.48°W to 61.39°W.
 * Rounded outward by a little, because a border town is still a border town
 * and the point of this is to catch a coordinate that is WRONG rather than
 * one near an edge.
 *
 * It catches both ways a coordinate goes wrong on a printed sticker. A
 * SWAPPED PAIR puts the latitude at -58, which is in the Southern Ocean. A
 * DROPPED MINUS puts the longitude at +58, which is in the Java Sea. Neither
 * is a place this shop sends a car to, and both are a sticker that should
 * never have been printed.
 */
export const GUYANA_BOX = { south: 1, north: 9, west: -62, east: -56 } as const;

export function pinIsInGuyana(pin: Pin): boolean {
  const { latitude: lat, longitude: lng } = pin;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return (
    lat >= GUYANA_BOX.south &&
    lat <= GUYANA_BOX.north &&
    lng >= GUYANA_BOX.west &&
    lng <= GUYANA_BOX.east
  );
}

/**
 * A coordinate as it travels in a printed address: `6.8124,-58.1591`.
 *
 * No space, because the address goes on paper and through a scanner. Six
 * decimal places at most, which is a tenth of a metre - further than that is
 * noise, and every character costs printed size.
 */
export function pinSegment(pin: Pin): string {
  const round = (n: number): string => String(Number(n.toFixed(6)));
  return `${round(pin.latitude)},${round(pin.longitude)}`;
}

/**
 * The coordinate a segment or a sentence carries, or null.
 *
 * STRICT ON PURPOSE, and the strictness is the safety. Two numbers, a comma,
 * an optional space, nothing else, and both of them inside Guyana. Anything
 * looser would let the mangled coordinate this module was written about -
 * "6.8124, 58.1591" - through as a place to send a car to.
 */
export function pinFromText(said: string): Pin | null {
  const words = String(said ?? '').trim();
  const read = /^(-?\d{1,2}(?:\.\d{1,8})?),\s?(-?\d{1,3}(?:\.\d{1,8})?)$/u.exec(words);
  if (!read) return null;
  const pin = { latitude: Number(read[1]), longitude: Number(read[2]) };
  return pinIsInGuyana(pin) ? pin : null;
}

/**
 * A readable name out of a printed slug, for a place no book holds.
 *
 * THE LAST RESORT AND NOT THE RULE. Every other printed form reads its place
 * back out of the books, so the message carries the spelling the tariff holds
 * and the fare is the one the tariff prices - and a patron's code reads its
 * place back the same way whenever a book has it, the shop's own outlet book
 * included. This is for the sticker on a location the books never held,
 * which is the one thing the coordinates make possible: the pin places the
 * patron, so the words only have to be readable.
 *
 * It cannot be exact and does not pretend to be. A slug has lost the capitals
 * and has turned `&` into "and", so "A Taste of Guyana Roti Shop & Bakery"
 * comes back as "A Taste of Guyana Roti Shop and Bakery". That is the right
 * trade for a place with no book behind it, and it is never what a patron at
 * a registered restaurant sees.
 */
const SMALL_WORDS = new Set([
  'a', 'an', 'the', 'and', 'of', 'at', 'in', 'on', 'for', 'to', 'de', 'la', 'du',
]);

export function nameFromSlug(slug: string): string {
  const parts = String(slug ?? '')
    .split('-')
    .map((w) => w.trim())
    .filter(Boolean);
  if (parts.length === 0) return '';
  return parts
    .map((word, i) =>
      i > 0 && SMALL_WORDS.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1),
    )
    .join(' ');
}

/**
 * What the patron's phone sends, ready to go.
 *
 * The wording is the one asked for, to the word: "I am at xyz location, I
 * require a taxi please." The coordinates sit inside the location, in
 * brackets, because the sentence has one slot for where somebody is and that
 * is both halves of where they are - the name they can read and the pin the
 * fare comes off.
 *
 * `formatCoordinates` writes them, which is the same function the dispatch
 * card and the staff log write a pin with. One wording for a coordinate in
 * this shop, changed in one place.
 */
export function patronTaxiMessage(place: string, pin: Pin): string {
  const named = String(place ?? '').trim();
  const at = named ? `${named} (${formatCoordinates(pin)})` : formatCoordinates(pin);
  return `I am at ${at}, I require a taxi please.`;
}

/**
 * The place and the pin a patron's scan carries, or null for anything else.
 *
 * READ OUT OF THE WRITER, never out of a second copy of its wording. The
 * sentence is written with a character no place name can hold and taken apart
 * on that, so rewording the message reworders what counts as a scan in the
 * same edit. A hand-typed pattern would be a second truth and would be wrong
 * the first time anybody touched the sentence.
 *
 * The place is handed back as it was printed and is NOT looked up. A sticker
 * carrying a location the books never held is still a sticker, and its pin
 * still places the patron - which is the entire reason the coordinates are in
 * the square. `pickupFor` is where the books get their say.
 */
export function patronTaxiScan(said: string): { place: string; pin: Pin } | null {
  const words = String(said ?? '').trim();
  if (!words) return null;

  const SLOT = '\u0000';
  const ZERO: Pin = { latitude: 0, longitude: 0 };
  const written = patronTaxiMessage(SLOT, ZERO);
  const halves = written.split(SLOT);
  if (halves.length !== 2) return null;
  const [head, rest] = halves as [string, string];

  // The pin's own slot, found the same way: the sentinel coordinate written
  // by the same function that writes a real one.
  const zeroed = formatCoordinates(ZERO);
  const around = rest.split(zeroed);
  if (around.length !== 2) return null;
  const [mid, tail] = around as [string, string];

  if (!words.startsWith(head) || !words.endsWith(tail)) return null;
  if (words.length <= head.length + mid.length + tail.length) return null;
  const body = words.slice(head.length, words.length - tail.length);

  // LAST, not first. A restaurant may well be called "Bakery (The Old Mill)"
  // and the opening bracket of its own name must not be mistaken for the one
  // the sentence puts in front of the coordinates.
  const at = body.lastIndexOf(mid);
  if (at < 0) return null;
  const place = body.slice(0, at).trim();
  const pin = pinFromText(body.slice(at + mid.length));
  if (!pin) return null;
  return { place, pin };
}

/**
 * The pickup a scan settles to: the words a driver navigates by, and the area
 * the fare comes off.
 *
 * THROUGH `priceableEnd`, which is the one call that decides where an end is
 * priced from - tariff first, then the landmark book, then the pin, and the
 * pin only inside the shop's own tolerance. Nothing new decides anything
 * here; this only says what to write on the slate afterwards.
 *
 * THE SLATE CARRIES THE NAME AND THE AREA TOGETHER, which is not tidiness.
 * The slate is what the chauffeur is told to look for, and "Alberttown" is a
 * ward, not a door - the patron is at a named restaurant in it. Written as
 * "A Taste of Guyana Roti Shop & Bakery, Alberttown" the driver reads the
 * building and the tariff still reads the ward, because it matches on whole
 * words and the longest match wins. Measured: that phrase settles to
 * Alberttown and prices to Diamond at $1,800, the same as the bare ward.
 *
 * Null where neither the words nor the pin places them. Never a guess with a
 * car on the end of it - the caller asks instead.
 */
export function pickupFor(place: string, pin: Pin): { words: string; place: string } | null {
  const named = String(place ?? '').trim();
  const priced = priceableEnd(named, pin);

  // THE PIN LENT IT A NAME. The words could not be placed, so they are kept
  // for the driver and the ward is appended for the tariff.
  if (priced.fromPin) {
    const words = named ? `${named}, ${priced.place}` : priced.place;
    // Checked rather than assumed. A ward appended to a name that happens to
    // contain another place's name is exactly the kind of phrase that reads
    // differently from either half, and the tariff is the only thing whose
    // opinion counts.
    const end = resolveEnd(words);
    if (end?.kind === 'settled') return { words, place: end.place };
    // The join did not read as the ward. The ward alone still prices, and the
    // name is in the read-back either way.
    return { words: priced.place, place: priced.place };
  }

  // THE WORDS PLACED THEMSELVES, through the tariff or the landmark book, and
  // a name somebody printed on a sticker is better evidence than a pin.
  const end = named ? resolveEnd(named) : null;
  if (end?.kind === 'settled') return { words: named, place: end.place };
  return null;
}
