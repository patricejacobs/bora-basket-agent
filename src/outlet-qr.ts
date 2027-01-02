/**
 * A QR code per restaurant, and the words it puts in the customer's message.
 *
 * Asked for: "i want a QR code that takes the customer straight to their
 * menu." A code on the counter, on a flyer, on the side of a box - scan it
 * and WhatsApp opens with the message already typed, so the whole of getting
 * to a menu is two taps.
 *
 * WHAT THE CODE HOLDS, and why it is not the WhatsApp link.
 *
 * The obvious contents is `wa.me/<number>?text=<message>`, which needs no
 * server at all. It is the wrong thing to print. A sticker cannot be edited:
 * the number in it is the number for as long as the sticker is on the wall,
 * and so is the wording of the message. Put the shop's own short URL in it
 * instead and both move to the server, where they can change without a
 * reprint - a new number, a reworded prompt, a restaurant that renames
 * itself, all of it is one deploy rather than a round of new stickers.
 *
 * It is also shorter, which is not a small thing in print. The redirect URL
 * is 44 characters and fits a version 4 code - 33 modules across. The WhatsApp
 * link with its message is 120 or more and needs version 7 at least, which is
 * 45 modules in the same square of paper, so every module is two thirds the
 * size and the code has to be held closer to read. The shorter code scans
 * from further away, which is the whole job of one on a counter.
 *
 * WHAT THE MESSAGE SAYS, and why it is a sentence rather than a code.
 *
 * The prefilled text NAMES the restaurant, in words, the way a person would:
 * "Menu for A Taste of Guyana, please." A secret token would have been easier
 * to read at this end and would have bought nothing - and naming it means the
 * SAME WORDS TYPED BY HAND work too. That was a real fault, measured before
 * this was built: typing the restaurant's own name got you the grocery
 * aisles. The QR is the reason this was written; the people who never scan
 * anything are most of who it fixes.
 */

import { config } from './config.ts';
import { MENU_PATH } from './menu-path.ts';
import * as repo from './db/repo.ts';
import type { Outlet } from './db/repo.ts';
import { plain, soundalike, zones, findZone } from './zones.ts';
import { t, type Language } from './language.ts';
import { languageFor } from './services.ts';
import { landmarkNames, landmarkAsAName } from './landmark-memory.ts';
import {
  outletNamed, ourOwnWall, taxiEndAt, collectMessageFor, collectAsked,
} from './outlet-uplift.ts';
import { patronTaxiScan, pinSegment, type Pin } from './patron-taxi.ts';

/** Where `/r/<code>` lives, so one spelling of the path serves everything. */
export const QR_PATH = '/r';

/**
 * Where a restaurant's own ordering page answers.
 *
 * One constant, read by the route that serves the page and by the line the
 * shop sends a customer - so the address in the message is the address that
 * answers, and neither can be changed without the other.
 */
export { MENU_PATH } from './menu-path.ts';

/**
 * The link to a restaurant's menu page, or nothing.
 *
 * Nothing, rather than a throw, because this one is sent to CUSTOMERS in the
 * ordinary run of a conversation - unlike a QR link, which is printed once
 * and must fail loudly. A shop with no public address of its own should go
 * on taking orders in words, not fall over mid-sentence.
 */
/**
 * The same address, in the language the chat is being answered in.
 *
 * ENGLISH IS THE BARE ADDRESS. A link with nothing on the end is the one
 * that gets printed, pasted and forwarded, and it is what a code on a
 * counter carries; adding "?l=en" to it would put a marking on every link
 * in the commonest case to say nothing at all.
 *
 * IT CARRIES A LANGUAGE AND NOTHING ELSE. Two letters from a list of four,
 * identical for everybody reading in that language, so a forwarded link
 * still tells a stranger nothing about who was sent it. The same rule the
 * "deliver to my usual address" tick is held to.
 */
export function inLanguage(url: string, lang: string): string {
  const link = String(url ?? '');
  if (link === '' || lang === 'en' || lang === '') return link;
  return `${link}${link.includes('?') ? '&' : '?'}l=${encodeURIComponent(lang)}`;
}

export function menuLinkFor(
  outlet: Pick<Outlet, 'code' | 'kind' | 'active'>,
  baseUrl = config.publicBaseUrl,
): string | null {
  const base = String(baseUrl ?? '').replace(/\/+$/u, '');
  if (!base) return null;
  if (outlet.kind !== 'restaurant' || !outlet.active) return null;
  return `${base}${MENU_PATH}/${outlet.code}`;
}

/**
 * The message a scan puts in the customer's WhatsApp, ready to send.
 *
 * Under 140 characters on purpose. That is the cap Meta's own QR codes put on
 * a prefilled message, and if these ever move from printed stickers to codes
 * generated through the Business Management API the wording should not have
 * to change to fit.
 */
/**
 * THE WORDS A PAGE SENDS WHEN THERE IS AN ORDER ATTACHED.
 *
 * "Menu for Fatima's Kitchen, please." is the right sentence for a sticker
 * on a counter: somebody who scans it IS asking to see the menu. Append an
 * order to it and it stops making sense - a request for the menu, followed
 * by the order you would place after reading it. It read, in a customer's
 * own sent message: "Menu for Fatima's Kitchen, please. 1x Chowmein with
 * Beef, 1x Black Eye Cook-up with Baked Chicken."
 *
 * One sentence was doing two jobs. This is the second job.
 *
 * THE PRINTED SENTENCE IS NOT RETIRED and must never be: codes already
 * stuck on counters produce it, and a sticker whose words the base stops
 * recognising is a sticker that does nothing. `scanThenMore` reads both.
 */
export function orderMessageFor(outlet: Pick<Outlet, 'name' | 'kind'>): string {
  return outlet.kind === 'restaurant'
    ? `Order from ${outlet.name}:`
    : `Shopping at ${outlet.name}:`;
}

/**
 * THE CLAUSE THE MENU PAGE PUTS ON THE END WHEN THE TICK IS ON.
 *
 * Written here beside the rest of the sentence the page composes, and read
 * from here by everything that has to understand it, because the fault it
 * caused was two parts of the base disagreeing about where an order stops.
 * The page wrote "...2x Chowmein with Beef. Deliver to my usual address"
 * and the reader - which cuts on commas, not full stops - handed the last
 * dish back unread with the instruction stuck to it. Every ticked order
 * lost its final item, which on a two-item order is half the food.
 */
export const USUAL_ADDRESS_CLAUSE = 'Deliver to my usual address';

/** Words asking for the address on file, however they arrived. */
export function asksForTheUsualAddress(said: string): boolean {
  return /\busual\s+address\b/iu.test(String(said ?? ''));
}

export function qrMessageFor(outlet: Pick<Outlet, 'name' | 'kind'>): string {
  // A GROCERY HAS NO MENU. It has aisles, and asking one for its menu is the
  // same mistake as telling a grocery it is cooking: wrong in a way nobody
  // should have to think about to notice. The words still NAME the shop, for
  // the same reason a restaurant's do — somebody typing them by hand gets
  // exactly what somebody scanning gets.
  return outlet.kind === 'restaurant'
    ? `Menu for ${outlet.name}, please.`
    : `Shopping at ${outlet.name}, please.`;
}

/**
 * The codes that name a SERVICE rather than a shop.
 *
 * A restaurant's code says which kitchen. A taxi's says nothing by itself -
 * so it may carry a PLACE as well, because a code on a wall is AT one. The
 * hotel desk, the market stall and the shop door all know where they are, and
 * the passenger should not have to type what the sticker already knows.
 */
export const SERVICE_CODES = ['TAXI', 'PARCEL'] as const;
export type ServiceCode = (typeof SERVICE_CODES)[number];

export function isServiceCode(code: string): code is ServiceCode {
  return (SERVICE_CODES as readonly string[]).includes(String(code).toUpperCase());
}

/**
 * The message a service code writes, with the place it is stuck to.
 *
 * "Taxi from Stabroek Market, please." is a sentence a person would write,
 * which is the whole principle: the same words typed by hand do the same
 * thing, and the base reads them with the machinery it already has.
 *
 * A pickup, never a destination. A code is where the passenger IS.
 */
export function serviceMessageFor(code: ServiceCode, place = ''): string {
  const named = place.trim();
  if (code === 'PARCEL') {
    return named ? `Parcel to send from ${named}, please.` : 'Parcel to send, please.';
  }
  return named ? `Taxi from ${named}, please.` : 'Taxi, please.';
}

/**
 * The address a service code prints, with its place as a second segment.
 *
 * The place travels as a SLUG and is turned back into words by the server,
 * so the printed address stays short and holds no punctuation a scanner or a
 * sign-writer has to worry about.
 */
export function serviceLinkFor(
  // POINTS among them: it is a printed form with no shop behind it, like the
  // other three, and the only one that carries no place either.
  code: ServiceCode | typeof HERE_CODE | typeof POINTS_CODE,
  place = '',
  baseUrl = config.publicBaseUrl,
  /**
   * The coordinate the sticker is standing on, where it has one.
   *
   * A THIRD SEGMENT AND NOT A QUERY STRING. The printed address is read by a
   * camera and sometimes typed off a sign by hand, and `?` and `&` are the
   * two characters that go wrong in both. It is also the shape the other two
   * segments already use, so one route serves all of them.
   *
   * Only a taxi code carries one. A parcel's pickup is a doorway somebody is
   * standing at and gets its pin from the sender; a place-only code asks a
   * question before it knows which end anything is. See `patron-taxi.ts` for
   * why a patron's taxi code is the one that must carry its own coordinates.
   */
  pin: Pin | null = null,
): string {
  const base = baseUrl.replace(/\/+$/, '');
  if (!base) {
    throw new Error(
      'PUBLIC_BASE_URL is not set, so there is no address to put in a QR code. ' +
        'Set it to the address this service answers on.',
    );
  }
  const slug = placeSlug(place);
  // A PIN WITH NO PLACE SEGMENT TO SIT AFTER would move into the place's own
  // slot and be read back as a place nobody knows. The route reads position,
  // so an empty middle segment is not a thing the address can carry.
  const spot = pin && slug ? `/${pinSegment(pin)}` : '';
  return `${base}${QR_PATH}/${code}${slug ? `/${slug}` : ''}${spot}`;
}

/**
 * The code that names a PLACE and no service at all.
 *
 * Asked for: "a QR code at a location which when scanned allows a client to
 * select either taxi or delivery." A code on a hotel desk or a shop door
 * knows where it is and does not know what the person holding the phone
 * wants - so it says only where they are, and the base asks the one question
 * it cannot answer.
 *
 * It is a third printed form, not a service: `TAXI` and `PARCEL` choose the
 * job for the customer, and this one chooses the PLACE for them instead.
 */
export const HERE_CODE = 'HERE';

/**
 * The code that signs somebody up for points, and nothing else.
 *
 * A FOURTH PRINTED FORM. `TAXI` and `PARCEL` choose the job, `HERE` chooses
 * the place, and this one chooses neither: it is for the bag a customer is
 * handed at her own door, on a delivery her restaurant telephoned in, where
 * the base has never heard from her and cannot write to her first.
 *
 * What the scan is actually for is the NUMBER. Hers reaches this shop
 * dictated down a telephone to a cook with a pad, and one wrong digit means a
 * stranger quietly holds her points. A message sent from her own handset is
 * self-proving, and it opens the twenty-four hours in which the shop may
 * answer her at all.
 *
 * It must not pick a service. Somebody who scanned a loyalty sticker on a
 * bag has said nothing whatever about wanting a taxi, and the rule the
 * place-only code is built on holds here too: a code is allowed to know less
 * than a customer.
 */
export const POINTS_CODE = 'POINTS';

export function isPointsCode(code: string): boolean {
  return String(code).toUpperCase() === POINTS_CODE;
}

/**
 * What it writes, in words a person would use - so the same sentence typed by
 * hand off a printed bag does the same thing, which is the rule every code
 * here follows.
 */
export function pointsMessageFor(): string {
  return 'Sign me up for delivery points, please.';
}

/** Whether this message is that scan. */
export function pointsScanned(said: string): boolean {
  const words = String(said ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  if (!words) return false;
  const printed = pointsMessageFor().toLowerCase();
  // The printed sentence, and the same thing with the courtesy or the full
  // stop dropped - which is what a person retyping it off a bag produces.
  return (
    words === printed ||
    words === printed.replace(/\.$/, '') ||
    words === printed.replace(/, please\.$/, '') ||
    words === printed.replace(/, please\.$/, '.')
  );
}

/**
 * A SCAN WITH THE ORDER ALREADY ON IT.
 *
 * "Menu for Fatima's Kitchen, please." opens her kitchen and skips the
 * language screen, because the base recognises the exact sentence a printed
 * code writes. Add four words to it - "...please. 2x Chowmein with Beef" -
 * and every one of those recognitions fails at once: the sentence is no
 * longer exact, so the message is a stranger talking, and a customer who
 * scanned a code and said what they wanted is answered with "Please select
 * your language."
 *
 * Measured, both wordings, on fresh numbers: the language screen and nothing
 * else.
 *
 * That is the only thing standing between this shop and a menu page that
 * orders - a page can prefill one message and no more, so the shop and the
 * order have to travel together. It is also just a customer being helpful,
 * which is a poor reason to be stopped at a screen.
 *
 * The sentence opens the shop; everything after it is what they said. Nothing
 * is thrown away and nothing is guessed: no remainder, no match, and the
 * ordinary scan handles it as before.
 */
export function scanThenMore(said: string): { outlet: Outlet; rest: string } | null {
  const words = String(said ?? '').trim().replace(/\s+/gu, ' ');
  if (!words) return null;
  const lower = words.toLowerCase();

  for (const outlet of repo.listOutlets()) {
    const printed = qrMessageFor(outlet);
    // The same tolerances the other scan readers allow, because a person
    // retyping a sticker drops the courtesy or the full stop and a page that
    // builds the sentence may do either. LONGEST FIRST, and this matters:
    // measured, the shortest form matched the plain sticker sentence as a
    // prefix and handed back the courtesy as the order - every ordinary scan
    // of a restaurant would have arrived carrying an order of "please."
    const forms = [
      printed,
      printed.replace(/\.$/u, ''),
      printed.replace(/, please\.$/u, '.'),
      printed.replace(/, please\.$/u, ''),
      // AND THE WORDING THE PAGE USES WHEN AN ORDER IS ATTACHED. Added
      // BESIDE the printed sentence, never in place of it: a code already
      // stuck on a counter writes the printed one, and a sticker the base
      // stops recognising is a sticker that does nothing.
      orderMessageFor(outlet),
      orderMessageFor(outlet).replace(/:$/u, ''),
    ].sort((a, b) => b.length - a.length);

    // AND THE SENTENCE ALONE IS NOT THIS. An ordinary scan is read by the
    // readers above and must go on being read by them; this one exists only
    // for what comes after.
    if (forms.some((f) => lower === f.toLowerCase())) return null;

    for (const form of forms) {
      const head = form.toLowerCase();
      if (!lower.startsWith(head)) continue;
      const rest = words.slice(head.length).replace(/^[\s.,;:\u2014-]+/u, '').trim();
      // Courtesy is not an order. What is left of ", please." once the
      // shorter form has matched is a word a person added to be polite.
      if (rest.length < 3) continue;
      if (/^(?:please|thanks|thank you|pls|por favor|obrigad[oa]|gracias)[.!]*$/iu.test(rest)) continue;
      return { outlet, rest };
    }
  }
  return null;
}

export function isHereCode(code: string): boolean {
  return String(code).toUpperCase() === HERE_CODE;
}

/**
 * What a place-only code writes.
 *
 * A sentence a person would send, like the others, so the same words typed
 * by hand do the same thing. Empty without a place: a code that knows
 * neither the service nor the place has nothing to say that the welcome
 * screen does not say better, and the route sends it there instead.
 */
export function hereMessageFor(place: string): string {
  const named = place.trim();
  return named ? `I'm at ${named}, please.` : '';
}

/**
 * The place a place-only scan names, or '' when this is not one.
 *
 * Same tightness as a stamped service code: the place has to be one the
 * books hold, spelled the way `placeFromSlug` reads it back, because that is
 * the only spelling a printed code can carry. "I'm at my cousin's, please."
 * is a customer talking, and a customer talking still gets the screen.
 */
export function hereScanPlace(said: string): string {
  const words = String(said ?? '').trim();
  if (!words) return '';
  const SLOT = '\u0000';
  const parts = hereMessageFor(SLOT).split(SLOT);
  if (parts.length !== 2) return '';
  const [head, tail] = parts as [string, string];
  if (words.length <= head.length + tail.length) return '';
  if (!words.startsWith(head) || !words.endsWith(tail)) return '';
  const named = words.slice(head.length, words.length - tail.length);
  return named && placeFromSlug(placeSlug(named)) === named ? named : '';
}

/* ------------------------------------------- the two taps it asks for */

/**
 * The ids the two buttons carry, and what a tap on one means.
 *
 * THE PLACE RIDES IN THE ID. Nothing is written down between the scan and
 * the tap, because the id carries the place and the title carries nothing a
 * title could hold: `Delivery` names no service in this shop's own reading
 * of a message - measured - so a button driven by its title would be the
 * fourth dead button in this file's history.
 *
 * EACH TAP BECOMES THE SENTENCE A SINGLE-SERVICE STICKER WRITES, exactly, so
 * everything behind either one is a path already measured over all 1,669
 * places the books can stamp: `/r/TAXI/<place>` for the car, and
 * `/r/PARCEL/<place>` for the collection. This code adds a question and no
 * second way of answering it - which is why there is no handler here at all,
 * and why the delivery tap writes the uplift point down through the same
 * rule a parcel sticker has used since parcels had stickers.
 *
 * BOTH TAPS ARE THE SAME PLACE, AND IT IS WHERE THE PERSON IS. A car comes
 * TO it and a parcel is collected FROM it; neither is a destination. A code
 * on a wall is at somewhere, and that is the whole of what it knows.
 */
const HERE_TAXI = 'here_taxi:';
const HERE_DELIVERY = 'here_delivery:';
export function hereButtonId(which: 'taxi' | 'delivery', place: string): string {
  return `${which === 'taxi' ? HERE_TAXI : HERE_DELIVERY}${placeSlug(place)}`;
}

export function isHereButtonId(id: string): boolean {
  const said = String(id ?? '');
  return said.startsWith(HERE_TAXI) || said.startsWith(HERE_DELIVERY);
}

/** The place a tap carries, read back out of the books. */
export function hereButtonPlace(id: string): string {
  const said = String(id ?? '');
  for (const head of [HERE_TAXI, HERE_DELIVERY]) {
    if (said.startsWith(head)) return placeFromSlug(said.slice(head.length));
  }
  return '';
}

export function isHereDeliveryId(id: string): boolean {
  return String(id ?? '').startsWith(HERE_DELIVERY);
}

/**
 * What a tap is acted on as.
 *
 * Taxi becomes the taxi sticker's own sentence. Delivery stays itself, for
 * the handler. Null for anything else, which is `readButtonId`'s way of
 * saying "not mine".
 */
export function commandFromHereId(id: string): string | null {
  const said = String(id ?? '');
  if (!said.startsWith(HERE_TAXI) && !said.startsWith(HERE_DELIVERY)) return null;
  const place = hereButtonPlace(said);

  // AT ONE OF OUR OWN SHOPS, BOTH TAPS MEAN SOMETHING ELSE.
  //
  // A restaurant's wall is not a hotel desk. The person holding the phone is
  // almost always staff with a cooked meal and a telephone order, and what
  // they want is an associate sent - which is a job this shop has booked
  // since before parcels had stickers, and is NOT a parcel: a parcel is paid
  // by its sender at the pickup, and a restaurant's meal is collected with
  // the delivery charge at the door and handed back afterwards.
  //
  // The taxi tap changes too, because a restaurant's NAME prices nowhere.
  // Measured: `A Taste of Guyana` resolves unknown and prices nowhere, while
  // `45 Sheriff Street, Campbellville` settles to Campbellville at $500. A
  // diner wanting a car home is a real thing to want, and this is the only
  // way to want it without being asked which area the building is in.
  const ours = ourOwnWall(place);
  if (ours) {
    return said.startsWith(HERE_TAXI)
      ? serviceMessageFor('TAXI', taxiEndAt(ours))
      : collectMessageFor(ours.name);
  }

  if (said.startsWith(HERE_TAXI)) {
    return serviceMessageFor('TAXI', place);
  }
  return serviceMessageFor('PARCEL', place);
}

/**
 * Whether these are a printed code's own words rather than a customer's.
 *
 * A SCAN IS NOT A STRANGER WALKING IN. The sticker IS the first message, so
 * the conversation it starts has no history behind it and looks exactly like
 * a cold open - which is how all three service codes came to be answered
 * with "Welcome to Next Minute Delivery, please select your language" when
 * the customer had already said, by scanning, what they wanted. Measured:
 * the two outlet codes went straight through and the taxi and parcel codes
 * did not, because the skip was keyed on naming an OUTLET.
 *
 * READ OUT OF THE WRITERS, never out of a second copy of their wording.
 * Every string this recognises is produced here by `qrMessageFor` and
 * `serviceMessageFor`, so changing what a code says changes what counts as a
 * scan in the same edit. A hand-typed list would be a second truth and would
 * be wrong the first time somebody reworded a message.
 *
 * The stamped form is the tight one: the place has to be a place the books
 * hold, spelled the way `placeFromSlug` reads it back, because that is the
 * only spelling a code can ever print. "Taxi from my house, please." is a
 * customer talking, and a customer talking still gets the screen.
 */
export function scanMessage(said: string): boolean {
  const words = String(said ?? '').trim();
  if (!words) return false;
  for (const outlet of repo.listOutlets()) {
    if (qrMessageFor(outlet) === words) return true;
  }
  for (const code of SERVICE_CODES) {
    if (serviceMessageFor(code) === words) return true;
  }
  // AND THE PLACE-ONLY FORM, read out of its own writer for the same reason
  // as the rest: one wording, changed in one edit.
  if (hereScanPlace(words)) return true;
  // AND THE POINTS STICKER. It arrives from a number with no history at all -
  // that is the whole point of it - so without this the sentence meets the
  // language screen and then a five-service menu, and the one thing she was
  // asked to do is answered with a question.
  if (pointsScanned(words)) return true;
  // AND THE KITCHEN'S OWN TAP. It is what the Delivery button at one of our
  // restaurants becomes, so it arrives from a phone with no history behind
  // it exactly as a scan does - and a cook who met "Please select your
  // language" here would be answering a question about a meal going cold.
  if (collectAsked(words)) return true;
  // AND A PATRON'S TAXI CODE, which is recognised by the coordinate it
  // carries rather than by the books holding its place. `patron-taxi.ts` has
  // the argument; the short of it is that a sticker on a table outlives the
  // row in the book that names the restaurant, and a pin inside Guyana is
  // not something a customer types by accident.
  if (patronTaxiScan(words)) return true;
  // The place's own slot, found by writing the message with a character no
  // place name can contain and splitting on it. What is left is the head and
  // the tail the writer puts around a place, whatever they happen to say.
  const SLOT = '\u0000';
  for (const code of SERVICE_CODES) {
    const parts = serviceMessageFor(code, SLOT).split(SLOT);
    if (parts.length !== 2) continue;
    const [head, tail] = parts as [string, string];
    if (words.length <= head.length + tail.length) continue;
    if (!words.startsWith(head) || !words.endsWith(tail)) continue;
    const named = words.slice(head.length, words.length - tail.length);
    if (named && placeFromSlug(placeSlug(named)) === named) return true;
  }
  return false;
}

/** A place as it travels in an address: letters, digits and single dashes. */
export function placeSlug(place: string): string {
  return plain(place).replace(/[^a-z0-9]+/gu, '-').replace(/^-+|-+$/gu, '');
}

/**
 * The place a slug came from, found in the shop's own books.
 *
 * READ BACK FROM THE BOOKS rather than un-slugged, so the message carries the
 * place the way the tariff spells it and the fare is the one the tariff
 * holds. A slug nobody recognises names no place at all, and the code still
 * opens a taxi - a passenger who scanned something is better served by a
 * shop that asks where they are than by one that says nothing.
 */
export function placeFromSlug(slug: string): string {
  const want = String(slug ?? '').toLowerCase();
  if (!want) return '';
  for (const z of zones()) {
    if (placeSlug(z.place) === want) return z.place;
  }
  // THE LANDMARK BOOK IS KEYED IN LOWER CASE, which is right for matching
  // and wrong for a sentence somebody reads. The prefilled message is the
  // first thing a scan puts in front of a customer, and "Taxi from stabroek
  // market, please." is the shop writing badly on their behalf.
  for (const name of landmarkNames()) {
    if (placeSlug(name) === want) return landmarkAsAName(name);
  }
  // AND THE SHOP'S OWN BOOK, LAST.
  //
  // A restaurant is a place a code is stuck to, and it was the one place
  // these two books could not name. Measured, over both outlets on file:
  // `/r/HERE/a-taste-of-guyana` read back as '' and was not recognised as a
  // scan at all, so the sticker on a kitchen wall could not be printed and
  // would have done nothing if it had been. The shop book is the only book
  // that holds a restaurant's name, its pickup address and its pin.
  //
  // LAST ON PURPOSE. The tariff prices journeys and the landmark book places
  // them; a restaurant that happened to be called Kitty must not shadow the
  // village of that name, because a fare is the thing that would move. A
  // code for such a restaurant cannot be told apart by name - it is the
  // village that answers - and that is the right way round.
  for (const outlet of repo.listOutlets()) {
    if (placeSlug(outlet.name) === want) return outlet.name;
  }
  return '';
}

/**
 * What the printed code encodes.
 *
 * `PUBLIC_BASE_URL` is the one setting this needs, and it is the setting the
 * shop already uses for anything a customer's phone has to reach. Without it
 * there is nothing to print, and saying so is better than printing a code
 * that goes to a path on nobody's server.
 */
export function qrLinkFor(outlet: Pick<Outlet, 'code'>, baseUrl = config.publicBaseUrl): string {
  const base = baseUrl.replace(/\/+$/, '');
  if (!base) {
    throw new Error(
      'PUBLIC_BASE_URL is not set, so there is no address to put in a QR code. ' +
        'Set it to the address this service answers on.',
    );
  }
  return `${base}${QR_PATH}/${outlet.code}`;
}

/**
 * Where a scan is sent on to: WhatsApp, with the message already typed.
 *
 * The number is the shop's own, and `repo.whatsappNumber()` holds where it
 * comes from. Null when the shop does not know its own number yet, which the
 * route turns into something a customer can read rather than a broken link.
 */
export function waLinkFor(outlet: Pick<Outlet, 'name' | 'kind'>, number: string | null): string | null {
  const digits = (number ?? '').replace(/[^0-9]/g, '');
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(qrMessageFor(outlet))}`;
}

/* ------------------------------------------------- reading it at this end */

/**
 * The lead-ins and trailing politeness a request for a menu is wrapped in.
 *
 * Kept short on purpose. This is not a parser of English; it is a list of the
 * handful of things that sit either side of a restaurant's name in the one
 * message the QR writes and in the way people actually type the same thing.
 * Anything longer than these plus a name is somebody saying something else,
 * and goes to the model as it always did.
 */
const LEAD = [
  'menu for', 'the menu for', 'menu of', 'menu at', 'menu from', 'menu',
  'i want the menu for', 'i want the menu of', 'can i see the menu for',
  'can i see the menu of', 'see the menu for', 'show me the menu for',
  'order from', 'i want to order from', 'food from', 'ordering from',
  // A SHOP, NOT A KITCHEN. The grocery code writes "Shopping at <name>",
  // because a grocery has aisles and not a menu — and these have to be here
  // or the words the shop's own code writes would not be read back by it.
  'shopping at', 'shopping from', 'shop at', 'shopping', 'groceries from',
  'i want to shop at', 'i need groceries from', 'buy from',
  'hi', 'hello', 'good day', 'please',
];

const TRAIL = ['please', 'thanks', 'thank you', 'pls', 'ty'];

/** Punctuation and filler gone, so the comparison is about words. */
function bare(said: string): string {
  return plain(said).replace(/\s+/g, ' ').trim();
}

/**
 * Strips one lead-in and one piece of politeness, and no more.
 *
 * ONE OF EACH, not as many as match. Peeling repeatedly would let a long
 * sentence be whittled down to a name that happens to be inside it, and
 * "have you got anything like the menu at A Taste of Guyana or somewhere
 * cheaper" is a question for the model, not a tap on a QR code.
 */
function pare(said: string): string {
  let out = bare(said);
  // Longest first, so "i want the menu for" is not eaten as "menu".
  for (const lead of [...LEAD].sort((a, b) => b.length - a.length)) {
    if (out === lead) return '';
    if (out.startsWith(`${lead} `)) {
      out = out.slice(lead.length + 1);
      break;
    }
  }
  for (const tail of [...TRAIL].sort((a, b) => b.length - a.length)) {
    if (out === tail) return '';
    if (out.endsWith(` ${tail}`)) {
      out = out.slice(0, -(tail.length + 1));
      break;
    }
  }
  return out.trim();
}

/**
 * The ways one outlet's name is written down, longest first.
 *
 * Two of them, because a leading "A" or "The" is part of a registered name and
 * no part of how anybody says it. "Taste of Guyana" is the same restaurant as
 * "A Taste of Guyana", and dropping the article is cheaper and far safer than
 * matching a name anywhere inside a sentence.
 */
/**
 * The trade a sign spells out underneath the name.
 *
 * "Back Yard Barbecue & Grill" is "Back Yard" to everybody who eats
 * there, and "Rahaman's Roti Hut" is "Rahaman's". Stripped from the END
 * only, one word at a time, and never down to nothing: a name that is
 * ALL trade - "Roti Hut" on its own, if such a place registers - keeps
 * every word, because the alternative is a kitchen called "".
 */
const TRADE = new Set([
  'barbecue', 'bbq', 'grill', 'grille', 'kitchen', 'kitchens', 'roti', 'shop',
  'bakery', 'restaurant', 'restaurants', 'bar', 'hut', 'corner', 'cafe', 'cafeteria',
  'takeaway', 'take', 'away', 'eatery', 'diner', 'catering', 'foods', 'food',
  'snackette', 'creole', 'chinese', 'and', 'the', 'place', 'spot', 'house',
]);

function trimTrade(form: string): string {
  let words = form.split(' ').filter(Boolean);
  while (words.length > 1 && TRADE.has(words[words.length - 1]!)) words = words.slice(0, -1);
  // The "s" left behind when an apostrophe became a space: "fatima s
  // kitchen" loses "kitchen" and is left holding a letter.
  while (words.length > 1 && words[words.length - 1] === 's') words = words.slice(0, -1);
  return words.join(' ');
}

/**
 * The name as a customer would type it, with its own capitals kept.
 *
 * For showing, not for matching - "tell me the name, like Back Yard"
 * teaches what to type, where "like Back Yard Barbecue & Grill" teaches
 * that the whole registered name is wanted, which it is not.
 */
export function shortName(name: string): string {
  let words = String(name ?? '').trim().split(/\s+/u).filter(Boolean);
  while (
    words.length > 1 &&
    (TRADE.has(plain(words[words.length - 1]!)) || words[words.length - 1] === '&')
  ) {
    words = words.slice(0, -1);
  }
  return words.join(' ');
}

/**
 * Every way a customer might write a kitchen's name.
 *
 * MEASURED, not guessed: nobody types "Back Yard Barbecue & Grill". They
 * type backyard, back yard, fatima, fatimas, rahaman, lotus. Before this,
 * the only thing that matched was the full registered name with its
 * apostrophe in the right place, and the apostrophe does not even survive
 * normalising - "Fatima's Kitchen" is held as "fatima s kitchen", so
 * "fatimas kitchen" missed it by a space.
 *
 * Whether a form is SAFE to act on is not decided here. This hands back
 * every reading; the caller counts the kitchens that answer to it, and
 * two is a question rather than an answer.
 */
function nameForms(name: string): string[] {
  // THE NAME ITSELF IS ALWAYS A WAY IN, whatever length it is. The floor
  // and the village-and-street guard below are for SHORTENINGS I derive -
  // a kitchen called ToGo is four letters and nobody's accident, and the
  // first go at this dropped it, which quietly disabled the guard that
  // stops "tog" opening the wrong kitchen.
  const whole = new Set<string>();
  const out = new Set<string>();
  const add = (form: string, derived = true): void => {
    const f = form.trim();
    if (f === '') return;
    if (!derived) whole.add(f);
    out.add(f);
    // Run together, which is how a name with a space in it gets typed on
    // a phone: backyard, sugarcane, togo.
    const squashed = f.replace(/ /g, '');
    if (squashed.length >= 4) {
      out.add(squashed);
      if (!derived) whole.add(squashed);
    }
  };

  for (const written of [bare(name), bare(String(name).replace(/['\u2018\u2019]/gu, ''))]) {
    const shorn = written.replace(/^(a|an|the) /, '');
    for (const form of new Set([written, shorn])) {
      add(form, false);
      add(trimTrade(form));
    }
  }

  // A SINGLE WORD HAS TO EARN IT.
  //
  // The rule this replaced refused every one-word form, and the comment
  // said why: one word is how villages and streets and products are
  // spelled. Two checks caught me taking that away - "Kingston" opened a
  // kitchen whose name begins with the ward, and "Sheriff" opened one
  // named after the street. Somebody typing either means the place.
  //
  // So a one-word form is dropped when the base already knows that word
  // as a village or as a street. It costs "lotus" and "rahaman", which
  // are both streets in town; Lotus Corner and Rahaman's Roti Hut are
  // still reached by either of their two words together, and that is the
  // right way round - a kitchen losing a shortcut is a smaller harm than
  // a customer asking about a street and being shown a menu.
  const ownsItsWord = (word: string): boolean => {
    if (word.includes(' ')) return true;
    const zone = findZone(word);
    if (zone?.kind === 'found' && zone.match.exact) return false;
    return repo.streetFromBareName(word) === null;
  };

  // THE NAME BEFORE THE POSSESSIVE. An apostrophe normalises to a space,
  // so "Aunty's Pot" is held as "aunty s pot" - and "Aunty", which is
  // what anybody would type, matched nothing at all.
  for (const form of [...out]) {
    const at = form.indexOf(' s ');
    if (at > 0) add(form.slice(0, at));
    if (form.endsWith(' s')) add(form.slice(0, -2));
  }

  // Five letters at the least, so "back" and "roti" and "new" never stand
  // for a whole kitchen; those are reached by the trade-trimmed form,
  // which keeps both words.
  return [...out].filter(
    (form) => whole.has(form) || ((form.includes(' ') || form.length >= 5) && ownsItsWord(form)),
  );
}

/**
 * Every kitchen that answers to what was said - none, one, or several.
 *
 * SEVERAL IS THE POINT OF RETURNING A LIST. Two roti places both answer
 * to "roti", and picking one silently sends somebody to the wrong
 * kitchen's menu, which is worse than a short question. The caller asks.
 */
export function outletsFromWords(said: string): Outlet[] {
  const words = pare(said ?? '');
  if (!words) return [];

  const outlets = repo.listOutlets();
  if (outlets.length === 0) return [];

  // THE CODE, which is what a staff member or a printed label uses - and
  // ONLY WHERE IT IS LONG ENOUGH TO MEAN SOMETHING.
  //
  // MEASURED: a customer typing "by" was opening Back Yard Barbecue &
  // Grill, because BY is its code, and "by" is an ordinary English word
  // somebody can answer a question with. "tog" opened A Taste of Guyana
  // rather than ToGo, which is the kitchen anybody typing those letters
  // means. Two and three letters are a label on a sticker, not a word a
  // customer chooses, and there is no way to tell the two apart once the
  // message is only that long. Four and over is a name again: TOGO is
  // nobody's accident.
  // Two letters is never a code here: "by" is an ordinary English word
  // somebody can answer a question with, and it was opening Back Yard
  // Barbecue & Grill. Three is a code - KFH is nobody's word - but not
  // when another kitchen's NAME begins with the same letters: "tog" is
  // the code of A Taste of Guyana and the start of ToGo, and anybody
  // typing it means the second. Shadowed like that, nothing is returned
  // and the customer is asked, rather than sent to the wrong menu.
  const byCode = words.length >= 3 ? outlets.find((o) => plain(o.code) === words) : undefined;
  if (byCode) {
    const shadowed = outlets.some(
      (o) => o.code !== byCode.code && nameForms(o.name).some((form) => form.startsWith(words)),
    );
    if (!shadowed) return [byCode];
    return [];
  }

  const squashed = words.replace(/ /g, '');
  const hit = outlets.filter((o) =>
    nameForms(o.name).some((form) => form === words || form === squashed),
  );
  if (hit.length > 0) return hit;

  // AND AS IT SOUNDS, for a name long enough to be worth guessing at. The
  // floor is the one the place book uses, measured on the soundalike form.
  const heard = soundalike(words);
  if (heard.length < 6) return [];
  return outlets.filter((o) => nameForms(o.name).some((form) => soundalike(form) === heard));
}

/**
 * The outlet a message NAMES, or null.
 *
 * IT MUST BE THE WHOLE OF WHAT THEY SAID, once the lead-in and the politeness
 * are off - not something the message merely contains. "Do you have taste of
 * guyana sauce" contains the name and is a question about a jar on a shelf;
 * answering it with a restaurant menu would be the confident wrong answer
 * this shop keeps a manual section about.
 *
 * Three ways to match, in order of how much they give away: the code, the
 * name as written, and the name as it sounds. The third is there because a
 * person typing a restaurant's name from memory gets a letter wrong, and the
 * tariff has forgiven that for villages since the beginning.
 */
export function outletNamedAfterAPointingWord(said: string): Outlet | null {
  /*
   * A SHOP NAMED INSIDE A SENTENCE, and only where a word points at it.
   *
   * "Good evening, i want to order from Fatima's Kitchen" got five replies of
   * pleasantries and never a dish. The words name no service, so the base
   * could not tell which of the five it was - while holding that kitchen's
   * name, its menu and its prices. `outletFromWords` would not have it,
   * rightly: it matches the WHOLE message, because "do you have taste of
   * guyana sauce" contains a name and is a question about a jar on a shelf.
   *
   * So the name must follow a word that can only be pointing at a shop -
   * from, at, order, or their Spanish and Portuguese equivalents - or start
   * the message. "Order FROM Fatima's Kitchen" points. "A taste of guyana
   * sauce" does not, and stays a question about a jar.
   */
  const words = pare(said ?? '');
  if (!words) return null;

  const outlets = repo.listOutlets();
  if (outlets.length === 0) return null;

  const pointing =
    '(?:from|at|for|with|order|ordering|want|like|try|de|en|do|da|desde|em|no|na)';

  // AN APOSTROPHE IS NOT A LETTER TO ANYBODY TYPING FAST. "Order from fatimas
  // kitchen" is the same sentence as "order from Fatima's Kitchen", and the
  // one that misses is the one somebody actually types on a phone.
  // Measured: `plain` turns the apostrophe into a SPACE, so the name arrives
  // as "fatima s kitchen" and the message somebody types arrives as "fatimas
  // kitchen" - the two could never meet. Both sides lose the stray letter.
  const loosen = (w: string): string =>
    w.replace(/['\u2019]/gu, '').replace(/(\p{L})\s+s(?=\s|$)/gu, '$1s');
  const hay = loosen(words);

  const found = outlets.filter((o) =>
    nameForms(o.name).some((form) => {
      // AND THE NAME ON THE SIGN, as the whole-message reader has it below: a
      // restaurant registered as "A Taste of Guyana Roti Shop & Bakery" is "A
      // Taste of Guyana" to everybody who eats there. So a LEADING RUN of its
      // words counts, on the same floors - two words, ten characters, ending
      // on a word boundary - which is what stops "Kingston Fri" opening a
      // kitchen.
      const whole = loosen(form).split(' ').filter(Boolean);
      for (let len = whole.length; len >= 2; len -= 1) {
        const run = whole.slice(0, len).join(' ');
        if (run.length < 10) break;
        const loose = run.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
        if (new RegExp(`(?:^|\\b${pointing} )${loose}(?![\\p{L}\\p{N}])`, 'u').test(hay)) {
          return true;
        }
      }
      return false;
    }),
  );

  // EXACTLY ONE, for the reason the reader below gives: two kitchens that
  // match is a question, and the wrong kitchen's menu is worse than asking.
  return found.length === 1 ? found[0]! : null;
}

export function outletFromWords(said: string): Outlet | null {
  // ONE KITCHEN OR NONE. `outletsFromWords` knows every reading of what
  // was said; this is the caller that will only act on a certain one, and
  // two kitchens answering to the same word is not certain.
  const hit = outletsFromWords(said);
  if (hit.length === 1) return hit[0]!;
  if (hit.length > 1) return null;

  const words = pare(said ?? '');
  if (!words) return null;
  const outlets = repo.listOutlets();

  // THE NAME ON THE SIGN, as a LEADING RUN OF WHOLE WORDS. Mostly covered
  // now by trimming the trade off the end, but a customer can stop
  // anywhere - "back yard barbecue" is neither the full name nor the
  // trimmed one - so the prefix rule stays as the last way in.
  //
  // Two words or more and ten characters or more, so one word of a name
  // never does it; ending on a word boundary, so "Kingston Fri" stays a
  // typo; and exactly one kitchen, because two that begin the same way is
  // a question. Anchored at the START, which is what keeps it honest:
  // "do you have taste of guyana sauce" is a question about a jar.
  const count = words.split(' ').filter(Boolean).length;
  if (count >= 2 && words.length >= 10) {
    const asSigned = outlets.filter((o) =>
      nameForms(o.name).some((form) => form.startsWith(`${words} `)),
    );
    if (asSigned.length === 1) return asSigned[0]!;
  }
  return null;
}

/**
 * The one line that introduces a shop's list, in the customer's language.
 *
 * A KITCHEN COOKS AND A SHOP STOCKS, which is the only thing this decides.
 * "What we're cooking" in front of a grocery's aisles would be wrong in a way
 * nobody would have to think about to notice.
 */
export function menuIntro(outlet: Pick<Outlet, 'kind' | 'name'>, phone: string): string {
  const lang = languageFor(phone);
  // THE KITCHEN'S NAME, NOT "WE". This line said "Here's what we're
  // cooking", and we cook nothing: the order goes to a kitchen that never
  // sees this chat. Naming it is also the warmer half of the rule - a shop
  // that knows its kitchens rather than a directory that lists them.
  return t(outlet.kind === 'restaurant' ? 'menu_intro_food' : 'menu_intro_shop', lang, {
    name: outlet.name,
  });
}

/**
 * The way out of a language nobody chose.
 *
 * Somebody who arrives by scanning does not meet the opening screen - they
 * came to look at food, not to answer a question - so their language is read
 * off their own words instead. That is a guess, and a guess has to say how to
 * undo itself or a Spanish speaker has no way back at all.
 *
 * APPENDED BY THE BASE, not asked of the model. It has to be exactly these
 * words in exactly these languages, and it has to appear once: a line the
 * model is told to end with is a line it sometimes rewords, sometimes drops,
 * and sometimes puts in the language the customer is not reading.
 */
export function languageWayOut(phone: string): string | null {
  if (!repo.languageAssumed(phone)) return null;

  // THE THREE THEY ARE NOT IN, each written in its own language.
  //
  // This was one fixed line offering Spanish and Portuguese, which was right
  // while the only language the base ever assumed was English. It now assumes
  // Chinese too - a customer writing in Chinese cannot answer the language
  // screen, because WhatsApp allows three buttons and the shop speaks four -
  // and that customer was being offered Spanish and Portuguese with no way
  // back to ENGLISH at all. The one language nobody was offered was the one
  // the shop opens in.
  //
  // Each in its own script, because somebody who cannot read the language
  // they have been given cannot read an offer written in it either.
  const ways: Record<Language, string> = {
    en: 'For English write *english*',
    es: 'Para español escriba *español*',
    pt: 'Para português escreva *português*',
    zh: '中文请输入 *中文*',
  };
  const now = repo.customerLanguage(phone);
  const offer = (['en', 'es', 'pt', 'zh'] as const)
    .filter((l) => l !== now)
    .map((l) => ways[l]);
  return `_${offer.join(' · ')}_`;
}

/**
 * What the shop does about an outlet somebody has just named.
 *
 * The base writes it down and the model words it, which is the division this
 * codebase keeps everywhere: a tool call the model might not make, or a
 * sentence it might phrase as a question, is how a customer ends up being
 * asked which restaurant they want immediately after telling it.
 *
 * Returns the note the model reads in place of the message, or null where
 * there is nothing to do.
 */
export function openOutletFromWords(phone: string, said: string): string | null {
  const outlet = outletFromWords(said) ?? outletNamedAfterAPointingWord(said);
  if (!outlet) return null;

  // A CART OF SOMEBODY ELSE'S FOOD IS NOT WALKED PAST SILENTLY. `open_outlet`
  // refuses the same swap for the same reason, and a QR code scanned halfway
  // through an order must not throw the order away.
  const cart = repo.cartOutletId(phone);
  if (cart !== null && cart !== outlet.id) {
    const from = repo.outletById(cart);
    return (
      `[The customer named *${outlet.name}*, but the cart still holds a ` +
      `${from?.name ?? 'different shop'} order. Ask whether to drop that first, and only ` +
      `call clear_cart if they say yes. Do not switch shops behind their back.]`
    );
  }

  if (!outlet.active) return null;

  const paused = !outlet.accepting
    ? ` We are not taking new orders just now, so say so plainly and offer something else.`
    : '';

  repo.setService(phone, outlet.kind === 'restaurant' ? 'restaurant' : 'grocery');
  repo.setBrowsingOutlet(phone, outlet.id);

  return (
    `[The customer named *${outlet.name}* — most likely by scanning its QR code, which ` +
    `writes exactly these words. They are now ordering from it and searches return its ` +
    `menu only. ` +
    // YOU ARE THE SHOP, NOT THE KITCHEN.
    //
    // This said the opposite until Patrice read a reply that opened
    // "Good evening, and welcome to Back Yard Barbecue & Grill": we are a
    // third-party ordering agent, the customer is not in contact with the
    // restaurant, so it is not the restaurant's place to welcome him.
    //
    // It is more than tone. A customer who believes he is talking to the
    // kitchen takes a complaint about the food, a promise about timing or
    // a question about an ingredient to somebody who never sees it. We
    // take the money and we deliver; we should not wear a supplier's name.
    //
    // WHAT THE OLD RULE WAS FOR, because it was not nothing. Measured once,
    // the reply opened "you're at X ... here's what THEY do", which is the
    // voice of a directory rather than a shop. The answer is not "they" -
    // it is the restaurant's NAME. "Back Yard's seafood platter" is a shop
    // that knows its kitchens; "what they do" is a listing.
    `YOU ARE ${config.store.name}, ORDERING ON THE CUSTOMER'S BEHALF — NOT THE ` +
    `RESTAURANT. They are not in contact with the kitchen: everything they say reaches ` +
    `us, we pass the order on, we take the money and we deliver it. So *we* and *our* ` +
    `mean ${config.store.name}. NEVER speak as the kitchen and never welcome them in ` +
    `its name. ` +
    `NAME THE RESTAURANT RATHER THAN SAYING "THEY" — "${outlet.name}'s chowmein", ` +
    `"we'll send this to ${outlet.name}" — which reads as a shop that knows its ` +
    `kitchens, where "what they do" reads as a directory. ` +
    `OPEN BY WELCOMING THEM AND SAYING WHO THEY ARE ORDERING FROM — ` +
    `"👋 *Good evening — you're ordering from ${outlet.name}.*" or your own words ` +
    `for it — and then the menu, straight away: a few categories, or the mains if there ` +
    `are few enough to list. Nothing goes between that line and the menu. ` +
    // THE LINE THAT INTRODUCES THE LIST IS THE SHOP'S, NOT YOURS. Left to the
    // model it came out differently every scan - "what we've got", "what we
    // do", and once "here's what our menu's split into", which is a sentence
    // about a filing system put in front of somebody who wants food. One
    // wording, every scan, so it can go on a sign.
    `INTRODUCE THE LIST WITH THIS LINE, EXACTLY, and nothing else in its place: ` +
    `"${menuIntro(outlet, phone)}" ` +
    `Do NOT ask which restaurant they want — they have just told you.` +
    `${paused}]`
  );
}
