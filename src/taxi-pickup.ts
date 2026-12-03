/**
 * The pin a passenger drops, against the place they say they are.
 *
 * Reported from the live base: somebody said they were at **Timehri** and
 * pinned **Beterverwagting**, and nothing was said to anybody. The two are
 * 38 km apart. Worse than the silence, the fare is priced from the pickup —
 * so the base quoted Beterverwagting's $1,200 for a trip that costs $3,800
 * out of Timehri, and a driver would have gone to the wrong end of the coast
 * on a figure already promised.
 *
 * The check itself has existed for weeks. `checkPin` reads a BV pin against
 * Timehri and answers `elsewhere, 38.1 km, looksLike Beterverwagting`
 * without being taught anything. It was simply never called on a taxi: all
 * five callers were delivery-side, and a taxi's pin goes in through the
 * parcel draft, which files it and asks nothing.
 *
 * Both answers are real here, which is why this asks rather than refuses.
 * A delivery's address is a place the customer has named and a wrong pin is
 * simply wrong — that one is told to send it again. A PICKUP is different:
 * the pin is live evidence of where somebody is standing this minute, and
 * the word may be the loose half. "I'm at Timehri" from a passenger at the
 * airport road junction is a reasonable thing to say and a reasonable thing
 * to be 38 km wrong about.
 */
import * as repo from './db/repo.ts';
import { money } from './config.ts';
import { t, type Language } from './language.ts';
import { fareBetween, regionOf } from './zones.ts';
import type { PinVerdict } from './pin-check.ts';
import type { OutboundMessage } from './channels/types.ts';

const nl = String.fromCharCode(10);

/** "I am at the pinned place" — the pin wins, and the trip is re-priced. */
export const PICKUP_HERE = 'pickup:here';
/** "Send it again" — the place they named wins, and the pin was a slip. */
export const PICKUP_AGAIN = 'pickup:again';

/** "Garnet Street — the one in Kitty" — an area the base has seen before. */
const PICKUP_AREA = 'pickup:area:';

/**
 * The same question asked about the DESTINATION, which is a different id.
 *
 * Reported from the live base: "Debbie's Bar" as a pickup was answered
 * "*Debbie's Bar* — the one in *Good Hope*?"; the same two words as a
 * destination were answered "I don't know *Debbie's Bar*". The book was
 * right both times and only opened once, because the branch that opens it
 * was written `side === 'from'`.
 *
 * MEASURED over the whole book before the fix: of 1,196 landmark names, the
 * tariff reads a village out of 405 and places those either way round. The
 * other 791 — every restaurant, church, school and bar with no village in
 * its name — worked as a pickup and failed as a destination.
 *
 * Two ids rather than one that carries the side, because the pickup's id is
 * the one already sitting on people's phones in buttons the shop has
 * already sent. Changing its spelling would have made every one of those
 * taps mean nothing.
 */
const DEST_AREA = 'dest:area:';

/** "Somewhere else" on a DESTINATION question. The pickup's is PICKUP_AGAIN. */
export const DEST_AGAIN = 'dest:again';

const AREA_PREFIX: Record<'from' | 'to', string> = {
  from: PICKUP_AREA,
  to: DEST_AREA,
};

/** The id for "this end is in that area", for whichever end is being asked about. */
export function areaId(side: 'from' | 'to', place: string): string {
  return AREA_PREFIX[side] + place;
}

/** Which end, and which area, a tap on an area button means. */
export function areaTap(id: string): { side: 'from' | 'to'; place: string } | null {
  const said = String(id ?? '').trim();
  for (const side of ['from', 'to'] as const) {
    const prefix = AREA_PREFIX[side];
    if (!said.startsWith(prefix)) continue;
    const place = said.slice(prefix.length).trim();
    if (place !== '') return { side, place };
  }
  return null;
}

/**
 * "Which part of the country?", for the one question too long to ask at once.
 *
 * A separate prefix from the area's rather than a flag inside it, for the
 * reason `dest:area:` is separate from `pickup:area:`: an id is a promise to
 * a button already sitting on somebody's phone, and a reader that has to
 * guess which kind of answer it is holding is how the file got its first
 * three faults.
 */
const REGION_PREFIX: Record<'from' | 'to', string> = {
  from: 'pickup:region:',
  to: 'dest:region:',
};

export function regionId(side: 'from' | 'to', region: string): string {
  return REGION_PREFIX[side] + region;
}

/** Which end, and which part of the country, a tap on a region row means. */
export function regionTap(id: string): { side: 'from' | 'to'; region: string } | null {
  const said = String(id ?? '').trim();
  for (const side of ['from', 'to'] as const) {
    const prefix = REGION_PREFIX[side];
    if (!said.startsWith(prefix)) continue;
    const region = said.slice(prefix.length).trim();
    if (region !== '') return { side, region };
  }
  return null;
}

export function pickupAreaId(place: string): string {
  return areaId('from', place);
}

export function pickupAreaFrom(id: string): string | null {
  const tap = areaTap(id);
  return tap && tap.side === 'from' ? tap.place : null;
}

/**
 * Puts the areas this street has turned out to be in before.
 *
 * One candidate is a question with a yes in it — most people tap it and
 * never think about wards at all. Two or more is the honest version of the
 * same question: several Georgetown streets run through more than one
 * ward, and guessing between them silently is how a car goes to the wrong
 * end of a street somebody has already named correctly.
 */
/** WhatsApp's own limits, which decide the shape of every question below. */
const BUTTONS_FIT = 3;
const LIST_ROWS_FIT = 10;
/** A list row's title. WhatsApp cuts it here whatever we send. */
const ROW_TITLE = 24;

/** The one copy of "the place, numbered", so the body and the rows agree. */
const numbered = (names: string[]): string =>
  names.map((name, i) => `${i + 1}. ${name}`).join(nl);

/**
 * A NUMBERED, TAPPABLE LIST of places, for four to ten of them.
 *
 * Three reply buttons is WhatsApp's limit, and a list sheet opens ten rows
 * from a single button. The number is on the row AND in the body, so a
 * passenger can tap a row, type the digit, or type the name — all three
 * reach the same place, and nobody is stuck because they did not see the
 * sheet.
 *
 * The last row is the escape, where there is room for it, because a list
 * sheet has no "Somewhere else" of its own the way a button row does.
 */
function askAsAList(
  said: string,
  places: string[],
  lang: Language,
  side: 'from' | 'to',
): OutboundMessage {
  const room = places.length < LIST_ROWS_FIT;
  return {
    kind: 'list',
    text: t('pickup_area_lots', lang, {
      said,
      count: String(places.length),
      list: numbered(places),
      button: t('pickup_area_pick', lang),
    }),
    button: t('pickup_area_pick', lang),
    rows: [
      ...places.map((place, i) => ({
        id: areaId(side, place),
        title: `${i + 1}. ${place}`.slice(0, ROW_TITLE),
      })),
      ...(room
        ? [{
            id: side === 'from' ? PICKUP_AGAIN : DEST_AGAIN,
            title: t('pickup_area_no', lang).slice(0, ROW_TITLE),
          }]
        : []),
    ],
  };
}

/**
 * WHICH PART OF THE COUNTRY, when there are more places than a list holds.
 *
 * Republic Bank stands in thirteen villages. Three buttons cannot carry that
 * and neither can a ten-row sheet, and the screen it used to get named three
 * of the thirteen on buttons with the other ten in prose — a shop that looks
 * like it has only heard of Corriverton.
 *
 * So it is asked in two taps instead of one. The region comes from the
 * tariff's own band rather than from a list of regions I would have had to
 * invent; see `regionOf`. SIX OF THE EIGHT regions hold exactly one branch,
 * so for most of the thirteen the second screen never appears at all — the
 * first tap settles it.
 *
 * The full region name rides in the row's description, because
 * "New Amsterdam and Canje" with a number on the front is 27 characters and
 * WhatsApp allows a row title 24. It is the only row in the shop that does
 * not fit, and the description is where it is read in full.
 */
function askWhichRegion(
  said: string,
  byRegion: Map<string, string[]>,
  lang: Language,
  side: 'from' | 'to',
  total: number,
): OutboundMessage {
  const regions = [...byRegion.keys()];
  return {
    kind: 'list',
    text: t('pickup_area_region', lang, {
      said,
      count: String(total),
      list: numbered(regions),
      button: t('pickup_area_pick_area', lang),
    }),
    button: t('pickup_area_pick_area', lang),
    rows: regions.slice(0, LIST_ROWS_FIT).map((region, i) => ({
      id: regionId(side, region),
      title: `${i + 1}. ${region}`.slice(0, ROW_TITLE),
      description: (byRegion.get(region) ?? []).join(', ').slice(0, 72),
    })),
  };
}

/**
 * Groups places by the part of the country they are in, in the order the
 * question will offer them.
 *
 * Exported because the handler has to rebuild exactly this grouping to read
 * a tap on it, and two copies of the grouping is two chances for a row to
 * mean a different region than the one it was sent as.
 */
export function placesByRegion(places: string[]): Map<string, string[]> {
  const by = new Map<string, string[]>();
  for (const place of places) {
    const region = regionOf(place) || t('pickup_area_elsewhere', 'en');
    const held = by.get(region) ?? [];
    held.push(place);
    by.set(region, held);
  }
  return new Map([...by].sort((a, b) => a[0].localeCompare(b[0])));
}

/**
 * Puts the areas this street has turned out to be in before.
 *
 * One candidate is a question with a yes in it — most people tap it and
 * never think about wards at all. Two or more is the honest version of the
 * same question: several Georgetown streets run through more than one
 * ward, and guessing between them silently is how a car goes to the wrong
 * end of a street somebody has already named correctly.
 *
 * THEY TAP, THEY DO NOT TYPE. Three shapes, decided by how many there are
 * and by nothing else:
 *
 *   one to three   reply buttons, with "Somewhere else" where there is room
 *   four to ten    a numbered, tappable list sheet
 *   over ten       which part of the country first, then the places in it
 *
 * Typing still works at every one of them — the name, or the number off the
 * body — because a passenger who answers in words must never be told they
 * answered wrongly. What changed is that the shop stops ASKING them to.
 */
export function askWhichArea(
  said: string,
  guesses: { place: string; seen: number }[],
  lang: Language,
  side: 'from' | 'to' = 'from',
): OutboundMessage {
  const places = guesses.map((g) => g.place);

  // OVER TEN: the part of the country first. Only where the grouping
  // actually helps — if every place fell in one region the second screen
  // would be the first screen again, and the list is the better answer.
  if (places.length > LIST_ROWS_FIT) {
    const byRegion = placesByRegion(places);
    if (byRegion.size > 1) return askWhichRegion(said, byRegion, lang, side, places.length);
    return askAsAList(said, places.slice(0, LIST_ROWS_FIT), lang, side);
  }

  // FOUR TO TEN: a numbered sheet, one tap.
  if (places.length > BUTTONS_FIT) return askAsAList(said, places, lang, side);

  // ONE TO THREE: buttons, as it always was.
  const top = guesses.slice(0, BUTTONS_FIT);

  // The WORDING is side-neutral - "*Debbie's Bar* - the one in *Good Hope*?"
  // reads the same whichever end it is about - so only the ids below change
  // with the side.
  return {
    kind: 'buttons',
    text:
      top.length === 1
        ? t('pickup_area_one', lang, { said, place: top[0]!.place })
        : t('pickup_area_many', lang, { said }),
    buttons: [
      ...top.map((g) => ({ id: areaId(side, g.place), title: g.place.slice(0, 20) })),
      ...(top.length < BUTTONS_FIT
        ? [{ id: side === 'from' ? PICKUP_AGAIN : DEST_AGAIN, title: t('pickup_area_no', lang) }]
        : []),
    ],
  };
}

export function isPickupId(id: string): boolean {
  const said = String(id ?? '').trim();
  return said === PICKUP_HERE || said === PICKUP_AGAIN || pickupAreaFrom(said) !== null;
}

/**
 * A tap on the destination version of the same question.
 *
 * Named and registered separately in `button-ids.ts` rather than folded into
 * `isPickupId`, which would then be a function called "is this a pickup id"
 * answering true for a destination. The file already carries three faults
 * caused by an id nothing read; a name that lies is how the fourth gets in.
 */
export function isDestinationId(id: string): boolean {
  const said = String(id ?? '').trim();
  const tap = areaTap(said);
  return said === DEST_AGAIN || (tap !== null && tap.side === 'to');
}

/**
 * Puts the disagreement to the passenger, with what each answer costs.
 *
 * The figure is on it because this is the one mismatch that changes the
 * fare before anybody has agreed to anything: the trip is priced from the
 * pickup, so which of these two is right is also which of two prices is
 * right. Somebody choosing between them should be looking at both.
 */
export function pickupLooksWrong(
  said: string,
  verdict: PinVerdict,
  going: string,
  lang: Language,
): OutboundMessage {
  const pinned = verdict.state === 'elsewhere' ? verdict.looksLike : '';
  const km = verdict.state === 'elsewhere' && verdict.km !== null ? `${verdict.km} km` : '';

  // What each end would cost, when the far end is known and the tariff can
  // price both. Early in a booking it often cannot, and a fare invented to
  // fill the sentence is worse than no sentence.
  const fromSaid = going ? fareBetween(said, going) : null;
  const fromPin = going && pinned ? fareBetween(pinned, going) : null;
  const bothPriced = fromSaid !== null && fromPin !== null && fromSaid.fee !== fromPin.fee;

  return {
    kind: 'buttons',
    text: [
      t(km ? 'pickup_far_named' : 'pickup_far', lang, { said, pinned, km }),
      ...(bothPriced
        ? ['', t('pickup_fares', lang, {
            said,
            pinned,
            said_fare: money(fromSaid.fee),
            pin_fare: money(fromPin.fee),
          })]
        : []),
      '',
      t('pickup_which', lang, { said, pinned }),
    ].join(nl),
    buttons: [
      { id: PICKUP_HERE, title: t('pickup_here', lang) },
      { id: PICKUP_AGAIN, title: t('pickup_again', lang) },
    ],
  };
}

/**
 * The pickup pin this draft is holding, and the place the passenger named.
 *
 * Returned together because the question only exists when there are two
 * answers to it: one of them alone is not a disagreement.
 */
export function pickupStandoff(phone: string, said: string): {
  pin: { latitude: number; longitude: number; label?: string } | null;
  said: string;
} {
  const draft = repo.getParcelDraft(phone);
  const pin = draft.pickup
    ? { latitude: draft.pickup.latitude, longitude: draft.pickup.longitude, label: draft.pickup.label }
    : null;
  return { pin, said: said.trim() };
}
