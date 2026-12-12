/**
 * A code on a restaurant's OWN wall, scanned by whoever is standing there.
 *
 * Asked for: *"this application is intended for a restaurant that takes a
 * call in order and is trying to get it delivered. It begins with anyone in
 * the restaurant scanning the code to get a delivery associate to come and
 * collect the items for delivery to a customer. The restaurant in this case
 * will have to input the information for the customer into the system so
 * that the delivery associate will have all information before making a
 * decision."*
 *
 * THE JOB ALREADY EXISTED AND THE CODE COULD NOT REACH IT. A kitchen books
 * an uplift by typing one line — `deliver <number>, <address>, <price>` —
 * and that line, `createOutletDelivery` behind it and the associate's card
 * are measured and in service. What could not happen was a SCAN starting it.
 * Measured, before this was written, over both outlets on file:
 *
 *     /r/HERE/a-taste-of-guyana   -> hereScanPlace '' , not a scan at all
 *     /r/HERE/our-delivery-service -> the same
 *
 * because `placeFromSlug` searched the tariff and the landmark book and
 * never the shop's own book — the one book that knows the restaurant's name,
 * its pickup address and its pin. So the restaurant's own number scanning
 * its own sticker got the kitchen help text ("Didn't catch an order
 * number"), and a waiter scanning on his own phone got "Please select your
 * language", and the Delivery tap after it carried no place: uplift written
 * `null`, sender blank. A man standing in the kitchen was asked where the
 * food was.
 *
 * WHAT THIS ADDS IS A DOOR, NEVER A SECOND WAY OF BOOKING. The scan and the
 * tap end at the kitchen's own one-liner, and that line is read by the one
 * function that has always read it. A second path to the same job would be
 * two prices at one gate, which is the fault `delivery-place.ts` exists to
 * prevent.
 *
 * AND THE SCAN BUYS ONE COMMAND, not the kitchen's keys. A phone that has
 * tapped Delivery at a restaurant may send `deliver ...` for that restaurant
 * and nothing else — not `pause`, not `sold out`, not another order's
 * confirmation. Those stay with the number the shop registered, because a
 * sticker on a wall can be photographed by anybody who walks past it.
 */

import { greetingForTheHour } from './config.ts';
import * as repo from './db/repo.ts';
import { plain, zones } from './zones.ts';
import { nameForLandmark } from './landmark-memory.ts';
import { resolveEnd } from './taxi-ends.ts';
import { nearestPlace } from './place-coords.ts';

/**
 * How long a scan is worth, in hours.
 *
 * A shift, roughly. The phone that scanned is trusted to book FOR that
 * kitchen, so the trust has to run out: a waiter who scanned on Monday
 * should not be booking jobs in the restaurant's name on Friday, and the
 * sticker is on a wall where anybody can photograph it.
 */
export const UPLIFT_WINDOW_HOURS = 12;

/**
 * The outlet whose name is exactly these words, or null.
 *
 * EXACT, by the same folding `plain()` does everywhere else — case and
 * punctuation and nothing more. Not `soundalike`: a code's words are read
 * back out of the books that wrote them, so there is nothing to forgive, and
 * forgiving a letter here would let a sticker at one restaurant book a job
 * in another one's name.
 */
export function outletNamed(place: string): repo.Outlet | null {
  const want = plain(String(place ?? ''));
  if (!want) return null;
  for (const outlet of repo.listOutlets()) {
    if (plain(outlet.name) === want) return outlet;
  }
  return null;
}

/**
 * The outlet a code is stuck to, when the place is ITS OWN and nobody
 * else's.
 *
 * A HAZARD THIS FILE CREATED, caught before it shipped. `outletNamed` alone
 * would hand a restaurant called Beterverwagting the parcel sticker on the
 * wall at Beterverwagting: `placeFromSlug` rightly answers with the tariff's
 * village, and a plain name match then says "ours" and turns every delivery
 * tap in that village into an order to collect from a kitchen a mile away.
 *
 * So the shop book is consulted only where the OTHER books are silent, which
 * is the same order `placeFromSlug` searches them in and for the same
 * reason: a fare is the thing that would move. A restaurant named after a
 * village cannot be told apart by name, and the village wins.
 */
export function ourOwnWall(place: string): repo.Outlet | null {
  const named = String(place ?? '').trim();
  if (!named) return null;
  const want = plain(named);
  if (zones().some((z) => plain(z.place) === want)) return null;
  if (nameForLandmark(named) === named) return null;
  return outletNamed(named);
}

/**
 * Where a taxi tapped at one of our own shops is collected from.
 *
 * WHICHEVER END THE TARIFF CAN ACTUALLY PLACE, and the shop's PIN behind
 * both of them.
 *
 * None of the three steps is the obvious one. Measured against the real
 * books, which is the only measurement worth having here - a street places
 * only once `npm run streets` has filled the street book, so a scratch
 * database and the live one disagree about half of these:
 *
 *     A Taste of Guyana Roti Shop & Bakery            unknown
 *     Lot 14 Lamaha Street, Queenstown, Georgetown    settles, Queenstown
 *     Kingston Fried Hut                              settles - on the map
 *     Camp Street                                     settles, with the
 *                                                     street book loaded;
 *                                                     unknown without it
 *
 * So "the address, not the name" is wrong half the time: a shop's address
 * can be a street nothing has heard of while its NAME is on the map. The
 * address is tried first because it is the more precise of the two when both
 * work, and the name catches the rest.
 *
 * AND THEN THE PIN, because the shop book holds one and a SENTENCE CANNOT
 * CARRY IT. Both live shops have a pin, and when the words place nothing it
 * is the only thing in the book that still knows where the shop is:
 *
 *     The Blue Building                unknown, prices nowhere
 *     The Blue Building, Alberttown    settles in Alberttown, priced
 *
 * where Alberttown is what `nearestPlace` answers for that shop's pin. The
 * area is APPENDED rather than used alone so the street survives for the
 * associate reading the card, and every unplaceable form measured was
 * rescued by it.
 *
 * LAST, THOUGH, AND NOT FIRST. The pin is the nearest place in the
 * gazetteer, not the right one: this restaurant's address says Queenstown
 * and its pin's nearest place is Alberttown, 390 metres off. Words a human
 * wrote beat a nearest neighbour whenever the tariff can place them, because
 * what moves is the fare.
 *
 * When even that fails the address still goes out - it says where they are,
 * and the base asks which area, which is what it does for any end it cannot
 * place and is no worse than the place-only sticker.
 */
export function taxiEndAt(outlet: repo.Outlet): string {
  const address = outlet.pickupAddress.trim();
  const named = outlet.name.trim();
  const placed = (end: string): boolean =>
    end !== '' && resolveEnd(end)?.kind === 'settled';
  if (placed(address)) return address;
  if (placed(named)) return named;

  // The pin's own area, written on the end of whatever words there are.
  if (outlet.pickupLat !== null && outlet.pickupLng !== null) {
    const near = nearestPlace({ latitude: outlet.pickupLat, longitude: outlet.pickupLng });
    const words = address || named;
    if (near?.place && words) {
      const withArea = `${words}, ${near.place}`;
      if (placed(withArea)) return withArea;
    }
    // Nothing to write it on the end of, so the area alone - which is still
    // a place the tariff prices, and better than a sentence naming nowhere.
    if (near?.place && !words && placed(near.place)) return near.place;
  }

  return address || named;
}

/**
 * What the Delivery tap at a restaurant says.
 *
 * A sentence a person would send, like every other code's, so THE SAME
 * WORDS TYPED BY HAND DO THE SAME THING — a cook who never scans anything
 * can type it, and that is who most of this fixes.
 */
export function collectMessageFor(name: string): string {
  const named = String(name ?? '').trim();
  return named ? `Order from ${named} to collect, please.` : '';
}

/**
 * The outlet named in such a sentence, or null.
 *
 * READ OUT OF THE WRITER, never out of a second copy of its wording: the
 * head and the tail come from `collectMessageFor` itself, written around a
 * character no name can hold, so rewording the sentence changes what counts
 * as one in the same edit.
 */
export function collectAsked(said: string): repo.Outlet | null {
  const words = String(said ?? '').trim();
  if (!words) return null;
  const SLOT = '\u0000';
  const parts = collectMessageFor(SLOT).split(SLOT);
  if (parts.length !== 2) return null;
  const [head, tail] = parts as [string, string];
  if (words.length <= head.length + tail.length) return null;
  if (!words.startsWith(head) || !words.endsWith(tail)) return null;
  return outletNamed(words.slice(head.length, words.length - tail.length));
}

/**
 * The one word a kitchen types instead of walking to the sticker.
 *
 * MEASURED BEFORE THIS WAS WRITTEN. A Taste of Guyana's own number sending
 * `delivery` was answered "Didn't catch an order number", followed by 798
 * characters of kitchen help - and so were `pickup`, `pick-up`, `pick up` and
 * a bare `deliver`. Every one of them. The restaurant had said, in the
 * plainest word available, that it has a cooked order needing an associate,
 * and the base replied by asking for an order number it does not have: the
 * meal was sold over the restaurant's own telephone and has no number in this
 * shop at all.
 *
 * It is the same fault the sticker-scan block above was written for, arriving
 * by a different door. A kitchen at seven in the evening is not walking to the
 * wall to photograph a square when a word would do.
 *
 * THE WORD OPENS THE ASK, IT DOES NOT BOOK. A delivery needs the customer's
 * number, where it is going and what the meal costs, and no single word
 * carries any of them - so the word is answered with the same prompt the
 * scan gives, which asks for the line and shows one. The alternative is a
 * questionnaire, and the whole reason `deliver ... ` is one line is that a
 * kitchen in the evening rush will not work through one.
 *
 * EVERY WORD OF THE SHAPE, not the three that were reported. `delivery`,
 * `deliver`, `pickup`, `pick up`, `pick-up`, `collect`, `collection`, and
 * `deliver to` - because a kitchen that typed one of these and got the help
 * text would have hit exactly the fault above, and fixing three of seven
 * leaves the same bad evening waiting for somebody.
 *
 * ONLY WHEN THE WORD IS THE WHOLE MESSAGE. `deliver 592 600 1234, Kitty,
 * 4500` is the booking line and is read where it has always been read; this
 * is the empty-handed version of the same request.
 */
export function asksForAnUplift(said: string): boolean {
  const words = String(said ?? '')
    .trim()
    .toLowerCase()
    .replace(/[.!?\u3002\uff1f]+$/u, '')
    .replace(/\s+/gu, ' ');
  return /^(?:deliver(?:y)?(?: to)?|pick[ -]?up|collect(?:ion)?)$/u.test(words);
}

/**
 * How long the base keeps waiting for the line it just asked for.
 *
 * THIRTY MINUTES, and the number is doing real work at both ends. A kitchen
 * asked at 7:02 is reading the customer's details off a notepad or a phone
 * call that is still going; four minutes is normal and twenty is an ordinary
 * evening. But the window is also the only thing standing between a stray
 * message and a booked job, so it closes long before the shift does - the
 * sticker scan's twelve hours would mean a line pasted at eleven booking a
 * delivery nobody asked for.
 */
export const ASKED_WINDOW_MINUTES = 30;

/**
 * Whether the base has just asked THIS kitchen for the line.
 *
 * Through the same store the sticker scan uses, which already means exactly
 * this: a phone that may send `deliver ...` for this restaurant, written down
 * with its time, and void the moment the restaurant is withdrawn. A second
 * store would be a second answer to one question.
 *
 * The window is read SHORT here and long there, off the one timestamp. A
 * waiter's phone and a kitchen's own number are different phones, so the two
 * readings never meet.
 */
export function wasAskedForTheLine(outlet: repo.Outlet): boolean {
  const own = String(outlet.whatsapp ?? '').replace(/[^0-9]/gu, '');
  if (!own) return false;
  return repo.upliftOutletFor(own, ASKED_WINDOW_MINUTES / 60)?.id === outlet.id;
}

/** Remember that this kitchen was asked, so its next message can be the answer. */
export function noteAskedForTheLine(outlet: repo.Outlet): void {
  const own = String(outlet.whatsapp ?? '').replace(/[^0-9]/gu, '');
  if (own) repo.noteUpliftOutlet(own, outlet.id);
}

/**
 * Whether a message has the SHAPE of the booking line, prefix or not.
 *
 * MEASURED FAULT. A kitchen that answered the prompt with the plain line -
 * `592 600 1234 for Sharon, 12 Lamaha Street, Queenstown, 4500` - was told
 * "No order 592 for A Taste of Guyana Roti Shop & Bakery." The base asked a
 * question, got the answer to it, and replied about an order number that
 * cannot exist, because the bare line reached the order-number reader and the
 * first digits in it looked like one.
 *
 * THE SHAPE AND THE WINDOW, BOTH. Either alone is unsafe. The window alone
 * would swallow `pause` and a question; the shape alone would book a job off
 * "customer 6001234 says he paid 4500 already" - a sentence a kitchen could
 * easily send. Together they say: we asked this kitchen for a line in the
 * last half hour, and this is a line.
 *
 * The same two tests the reader itself uses, so the thing recognised here and
 * the thing read there cannot drift: the money is a field of digits only, the
 * telephone is a field holding seven or more. Two fields at least, because
 * one field is a word or an order number and never a job.
 */
export function looksLikeTheLine(said: string): boolean {
  const nl = String.fromCharCode(10);
  const whole = String(said ?? '').trim();
  if (!whole) return false;
  // The first line only. The second says what is in the bag and is prose.
  const broke = whole.indexOf(nl);
  const first = broke < 0 ? whole : whole.slice(0, broke);
  const fields = first
    .split(',')
    .map((f) => f.trim())
    .filter(Boolean);
  if (fields.length < 2) return false;
  const digitsIn = (f: string): string => f.replace(/[^0-9]/gu, '');
  // Seven to fifteen, in step with the reader: E.164 stops at fifteen, so a
  // longer field is a line missing its commas rather than a telephone.
  // NO FIGURE IS NEEDED TO BE THE LINE, because none is asked for any more.
  // The telephone is what makes this a job rather than a sentence: seven to
  // fifteen digits in a field of its own, with at least one other field
  // beside it to be the address.
  const hasPhone = fields.some((f) => digitsIn(f).length >= 7 && digitsIn(f).length <= 15);
  return hasPhone;
}

/**
 * ONE THING AT A TIME, for a kitchen that does not know the line.
 *
 * MEASURED FAULT, and it is a trap rather than a nuisance. Asked for the
 * receiver's name, address and telephone the way anybody would write them -
 * `deliver Sharon, 592 600 1234, 12 Lamaha Street Queenstown, 4500` - the
 * base answered "I cannot price a delivery to *Sharon, 12 Lamaha Street
 * Queenstown*". The reader tells the fields apart BY SHAPE: the money is
 * digits only, the telephone has seven to fifteen digits, and everything left
 * over is the address. So a name on its own becomes part of the street and the
 * job dies on a place that does not exist. The only shape that worked was the
 * name tucked onto the number, `592 600 1234 for Sharon` - which nobody would
 * guess.
 *
 * Asking for each thing on its own takes the shape-guessing away entirely:
 * when the question is "where is it going?", the whole answer is the address,
 * commas and all, and no name can be mistaken for a street.
 *
 * THE ONE LINE STILL BOOKS IN ONE GO. This is not a questionnaire replacing
 * it - a kitchen at seven in the evening that knows the line must not be
 * walked through three questions to use it. It is what happens instead of a
 * refusal, for the kitchen that does not.
 *
 * AND IT COMPOSES THE LINE AND HANDS IT TO THE ONE READER. Nothing here
 * prices anything or creates anything. The draft is filled in, the line is
 * written out of it, and the function that has always read that line reads it
 * - so there is one path to this job and one figure at its gate, which is the
 * fault `delivery-place.ts` exists to prevent.
 */
// THE MEAL COST IS NOT ASKED FOR. This is a DELIVERY job: the associate
// collects the bag and takes it to the door, and the delivery charge is what
// they collect for doing it. Whatever the customer owes the kitchen for the
// food is the kitchen's own arrangement with them.
//
// A LINE THAT CARRIES A PRICE ANYWAY STILL WORKS, because a kitchen that
// already knows the longer form must not find it broken: give a figure and
// the associate collects the meal and the delivery together and hands the
// meal money back, exactly as before. Nothing asks for it; everything still
// takes it.
export type UpliftAsk = 'who' | 'where';

/** What the kitchen has given so far, and what is still wanted. */
export function upliftDraftFor(outlet: repo.Outlet): {
  name: string;
  phone: string;
  address: string;
  next: UpliftAsk | null;
} {
  const own = String(outlet.whatsapp ?? '').replace(/[^0-9]/gu, '');
  const held = own ? repo.getParcelDraft(own).recipient : { name: '', address: '', phone: '' };
  // THE NUMBER DECIDES THE FIRST QUESTION AND THE NAME DOES NOT, because the
  // name is optional on this job and the number is the one field it cannot go
  // out without. A kitchen that gave a number and no name is past `who`.
  const next: UpliftAsk | null = !held.phone ? 'who' : !held.address ? 'where' : null;
  return { name: held.name, phone: held.phone, address: held.address, next };
}

/**
 * THE TWELVE OPENINGS, so a restaurant is not read the same sentence for ever.
 *
 * Every one of them carries the three things that have to be there: the hour,
 * the restaurant's own trading name, and the thanks. What varies is the shape
 * of the sentence around them.
 *
 * WRITTEN HERE AND NOT BY THE MODEL. The base resolves and the model only
 * words what the base cannot - and an opening the model invented would be a
 * different sentence every time, including the times it decided to promise a
 * driver in five minutes.
 *
 * ROTATED BY A COUNTER, NOT PICKED AT RANDOM. Random repeats: a shop can draw
 * the same opening three days running, which is worse than never varying it -
 * it reads as a machine pretending to vary. Counting means no restaurant ever
 * sees the same opening twice in a row, and that is provable rather than
 * hopeful.
 *
 * THE LAST TWO CLAIM A HISTORY. "always a pleasure" and "choosing us again"
 * are untrue on a restaurant's very first request, and a shop that notices
 * gets the impression nobody is really reading. They are held back until that
 * restaurant has had a job booked - see `outletHasHistory`.
 */
const OPENINGS: ((hour: string, name: string) => string)[] = [
  (h, n) => `${h} to you all at *${n}* and thank you for your business.`,
  (h, n) => `${h}, *${n}* — and thank you for the business.`,
  (h, n) => `${h} to the team at *${n}*. Thanks as always for the business.`,
  (h, n) => `${h} *${n}* — good to hear from you, and thank you for the business.`,
  (h, n) => `${h} to everyone at *${n}*. We appreciate the business.`,
  (h, n) => `${h} to the kitchen at *${n}* — thank you for the business.`,
  (h, n) => `${h} *${n}*, and thank you for trusting us with your deliveries.`,
  (h, n) => `${h} to you all at *${n}*. Grateful for the business.`,
  (h, n) => `${h} to the good people at *${n}*, and thanks for the business.`,
  (h, n) => `${h} *${n}*. Thank you for the business — much appreciated.`,
  (h, n) => `${h}, *${n}* — always a pleasure to carry your orders.`,
  (h, n) => `${h}, *${n}* — thank you for choosing us again.`,
];

/**
 * THE TWELVE SHORT OPENINGS, for every job after the first of the day.
 *
 * THIS IS THE LINE A KITCHEN SEES MOST, which is why it is varied at least as
 * carefully as the greeting. The daily greeting shows once; a restaurant
 * sending eight jobs on a Friday reads this one seven times in a single
 * evening.
 *
 * NO WORD FOR THE TIME OF DAY IN ANY OF THEM. "Busy evening" was written and
 * thrown out: any such word has to come off the shop's clock, and this line
 * deliberately carries no hour, so at ten in the morning it would simply be
 * wrong - a sentence that is right only some of the time.
 *
 * AND NONE OF THEM SAYS "SAME AGAIN?". It sounds natural and reads as the
 * same CUSTOMER, when the whole point of the question underneath is that this
 * is a different one. A kitchen that answered "yes" to it would have told us
 * nothing.
 */
const AGAIN_LINES: ((name: string) => string)[] = [
  (n) => `Hello again, *${n}*.`,
  (n) => `Hi again, *${n}*.`,
  (n) => `Hello once more, *${n}*.`,
  (n) => `Hi again, *${n}* — ready when you are.`,
  (n) => `Good to hear from you again, *${n}*.`,
  (n) => `Hello again, *${n}* — another one out the door.`,
  (n) => `Hi once more, *${n}*.`,
  (n) => `Hello again, *${n}*. Keeping busy, I see.`,
  (n) => `Hi again, *${n}* — let us keep them moving.`,
  (n) => `Welcome back, *${n}*.`,
  (n) => `Hi again, *${n}* — happy to take another.`,
  (n) => `Hello again, *${n}* — next one, then.`,
];

/**
 * The short opening for the nth time today this restaurant has been asked.
 *
 * `nth` counts from one, and the count starts over with each day's greeting,
 * so the second job of any evening always opens "Hello again" rather than
 * wherever last night happened to leave it.
 */
export function againLine(outlet: repo.Outlet, nth: number): string {
  const at = AGAIN_LINES[(Math.max(1, Math.trunc(nth)) - 1) % AGAIN_LINES.length]!;
  return `\u{1F372} ${at(outlet.name)}`;
}

/** How many of them a restaurant with no history behind it may be read. */
const OPENINGS_NEEDING_HISTORY = 2;

/**
 * The opening line for the nth greeting this restaurant has ever had.
 *
 * `nth` counts from one. The first is the wording that was approved, so a
 * restaurant's very first greeting is always that one and the rest follow
 * behind it.
 */
export function openingLine(outlet: repo.Outlet, nth: number): string {
  const hour = greetingForTheHour() || 'Hello';
  const pool =
    repo.outletHasHistory(outlet.id)
      ? OPENINGS
      : OPENINGS.slice(0, OPENINGS.length - OPENINGS_NEEDING_HISTORY);
  const at = pool[(Math.max(1, Math.trunc(nth)) - 1) % pool.length]!;
  return `\u{1F372} ${at(hour, outlet.name)}`;
}

/**
 * The question for whatever is still wanted.
 *
 * `greetFully` is passed IN rather than worked out here, because working it
 * out means writing down that the greeting is spent - and a function that
 * quietly changes the world every time it is called cannot be compared
 * against itself, which is how the checks read these words.
 */
export function upliftQuestion(
  outlet: repo.Outlet,
  ask: UpliftAsk,
  which: { greeting?: number; again?: number } = {},
): string {
  const nl = String.fromCharCode(10);
  const held = upliftDraftFor(outlet);
  const nth = which.greeting ?? 0;
  if (ask === 'who' && nth < 1) {
    // THE SHORT OPENING, for the second job of the evening and the eighth. A
    // kitchen that has already been greeted and already read the three things
    // today does not need either again - and a machine that greets afresh
    // every time is a machine that does not remember you.
    // ALL THREE ASKED AT ONCE, for a kitchen that has already read the list
    // today. A full line answers it in one message and books; a bare name and
    // number answers it too, and the address is asked for after - so neither
    // kind of reply is turned away.
    return [
      againLine(outlet, which.again ?? 1),
      '',
      'Who is it for, and what is their address and telephone number?',
    ].join(nl);
  }
  if (ask === 'who') {
    // IT ASKS FOR WHAT THE JOB NEEDS, BY NAME. The old prompt gave one
    // sentence and an example to decode; this names the four things and
    // offers both ways of answering - all at once for a kitchen that knows
    // the line, one at a time for one that does not. Either road ends at the
    // same reader.
    // ONE BUSINESS ADDRESSING ANOTHER. It greets them by their trading name,
    // thanks them for the work, and goes straight to it - and it promises
    // nothing about how soon somebody will arrive, because on a quiet night
    // there may be nobody on the road and a promise this shop does not keep
    // is worse than no promise.
    //
    // TO YOU ALL, because a restaurant is not one person. The kitchen's own
    // number is answered by whoever is nearest it, and a greeting addressed
    // to the shop rather than to a name is the one that is right every time.
    return [
      openingLine(outlet, nth),
      '',
      'I need three things:',
      '',
      "  • the recipient's *name*",
      '  • their *telephone number*',
      '  • the *address*',
      '',
      'All on one line, name first:',
      '`Sharon, 592 600 1234, 12 Lamaha Street, Queenstown`',
    ].join(nl);
  }
  if (ask === 'where') {
    // READ BACK, so a number taken down off a telephone call is checked by
    // the person who took it while the bag is still on the counter.
    const whose = held.name ? `*${held.name}*, *${held.phone}*` : `*${held.phone}*`;
    return [
      `Got it — ${whose}.`,
      '',
      'Where is it going?',
      '',
      "Put what is in the bag on a second line if you like — the associate has " +
        'nothing to ask for at the door without it.',
    ].join(nl);
  }
  return [`Going to *${held.address}*.`, '', 'Looking for somebody now.'].join(nl);
}

/**
 * Takes one answer, and says whether the job is ready to be written out.
 *
 * `who` splits the digits from the words: the digits are the number and
 * whatever is left is the name. A kitchen writes "Sharon 592 600 1234" or
 * "592 600 1234 Sharon" or just the number, and all three mean the same
 * thing - which is the point of asking for them together rather than making
 * somebody answer two questions about one person.
 */
export function takeUpliftAnswer(
  outlet: repo.Outlet,
  ask: UpliftAsk,
  said: string,
): { ok: boolean; why?: string } {
  const own = String(outlet.whatsapp ?? '').replace(/[^0-9]/gu, '');
  if (!own) return { ok: false, why: 'no number for this kitchen' };
  const words = String(said ?? '').trim();
  if (!words) return { ok: false, why: 'nothing said' };

  if (ask === 'who') {
    const digits = words.replace(/[^0-9]/gu, '');
    if (digits.length < 7 || digits.length > 15) {
      // WORDED TO WORK AS A REPLY TO ANYTHING. A kitchen that typed `thanks`
      // and a kitchen that typed "the lady from Kitty" both land here, and
      // the useful answer to both is the question again. The old road sent
      // "Didn't catch an order number" and 798 characters of help, which is
      // exactly the non-sequitur this shop was asked to stop giving.
      return {
        ok: false,
        why: [
          'I did not catch a number in that.',
          '',
          'Who is it for, and what is their number?',
        ].join(String.fromCharCode(10)),
      };
    }
    // Everything that is not the number, and not the join words a person puts
    // between a name and a number.
    const name = words
      .replace(/[0-9()+\-]/gu, ' ')
      .replace(/\b(for|is|on|at|number|no|tel|phone|call)\b/giu, ' ')
      .replace(/\s+/gu, ' ')
      .trim();
    repo.saveParcelParty(own, 'recipient', { name, phone: digits });
    return { ok: true };
  }

  // THE ADDRESS IS THE LAST THING ASKED, so it is where the bag comes in. A
  // first line and a second, which is how a kitchen pastes an order anyway.
  const broke = words.indexOf(String.fromCharCode(10));
  const first = broke < 0 ? words : words.slice(0, broke).trim();
  const rest =
    broke < 0
      ? ''
      : words
          .slice(broke + 1)
          .split(String.fromCharCode(10))
          .map((l) => l.trim())
          .filter(Boolean)
          .join(', ');
  repo.saveParcelParty(own, 'recipient', { address: first });
  if (rest) repo.saveParcelContents(own, rest);
  return { ok: true };
}

/**
 * The line the one reader reads, written out of what the kitchen gave.
 *
 * NOTHING HERE PRICES ANYTHING. The draft is filled in, the line is written
 * out of it, and the function that has always read that line reads it - so
 * there is one path to this job and one figure at its gate, which is the
 * fault `delivery-place.ts` exists to prevent. And no meal price goes on it,
 * because this is a delivery and the delivery charge is the whole of it.
 */
export function upliftLineFrom(outlet: repo.Outlet): string {
  const nl = String.fromCharCode(10);
  const own = String(outlet.whatsapp ?? '').replace(/[^0-9]/gu, '');
  const held = upliftDraftFor(outlet);
  const bag = own ? repo.getParcelDraft(own).contents : '';
  const who = held.name ? `${held.phone} for ${held.name}` : held.phone;
  const one = `deliver ${who}, ${held.address}`;
  return bag ? `${one}${nl}${bag}` : one;
}

/** Done with, whether it booked or the kitchen walked away from it. */
export function clearUpliftDraft(outlet: repo.Outlet): void {
  const own = String(outlet.whatsapp ?? '').replace(/[^0-9]/gu, '');
  if (own) repo.clearParcelDraft(own);
}

/**
 * Whether this is the kitchen's booking line.
 *
 * The one command a scan buys. Deliberately narrow and deliberately NOT a
 * reader: what the line MEANS is read where it has always been read, and
 * this only says which messages are allowed through that door.
 */
export function asksToBook(said: string): boolean {
  return /^deliver(?:\s+to)?\b/i.test(String(said ?? '').trim());
}

/**
 * What the kitchen is asked for, once the scan has said which kitchen.
 *
 * ENGLISH, like every other message to an operator in this shop — the
 * kitchen commands, the tickets and the help text are all English, and a
 * half-translated set of instructions is worse than one language.
 *
 * The same example the help text carries, so there is one wording of the
 * line in front of a kitchen and not two that drift apart.
 */
export function upliftPromptFor(
  outlet: repo.Outlet,
  bookedHere = true,
  // WHETHER THE WORD CAN BE LEFT OFF THE REPLY, which is true for the
  // kitchen's own number and NOT for a waiter who scanned the wall: the
  // waiting window below is read in the kitchen handler only, so promising it
  // to a waiter would be a promise this shop does not keep. Said out loud
  // rather than left to be discovered, because a kitchen that does not know
  // types the word twice for ever.
  prefixOptional = false,
): string {
  const nl = String.fromCharCode(10);
  return [
    `🍲 *${outlet.name}* — an order to collect.`,
    '',
    "Send the customer's number and the address, all on one line:",
    '',
    '`deliver 592 600 1234 for Sharon, 12 Lamaha Street, Queenstown`',
    '`2 chicken roti and a soda`',
    '',
    ...(prefixOptional
      ? ['Leave `deliver` off if you like — I am waiting for that line.', '']
      : []),
    'The second line says what is in the bag. Both the name and that line are ' +
      'optional, but the associate has nothing to ask for at the door without them.',
    '',
    bookedHere
      ? `Uplift is from ${taxiEndAt(outlet)}. The associate collects the delivery ` +
        'charge at the door. Whatever the customer owes you for the food is ' +
        'between you and them.'
      : `Uplift is from ${taxiEndAt(outlet)}.`,
  ].join(nl);
}

/**
 * What the restaurant is told when somebody else's phone books in its name.
 *
 * NOT A GATE, A NOTICE — and the difference matters at seven in the evening.
 * A gate would hold a cooked meal until somebody behind the counter answered
 * a message, which is how a fare is lost; a notice costs nothing and means
 * the kitchen always knows a job went out in its name, which is the whole
 * exposure of a sticker anybody can photograph.
 */
export function bookedElsewhereNotice(
  outlet: repo.Outlet,
  orderNo: string,
  by: string,
  going: string,
): string {
  const nl = String.fromCharCode(10);
  const dialled = String(by ?? '').replace(/[^0-9]/g, '');
  return [
    `🍲 *${orderNo}* was booked in your name just now — a delivery to ${going}.`,
    '',
    `Sent from +${dialled}, which scanned the code at ${outlet.name}.`,
    '',
    'If that was not somebody of yours, tell the base and we will stop it.',
  ].join(nl);
}
