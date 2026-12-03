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
import { fareBetween } from './zones.ts';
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
export function askWhichArea(
  said: string,
  guesses: { place: string; seen: number }[],
  lang: Language,
  side: 'from' | 'to' = 'from',
): OutboundMessage {
  const top = guesses.slice(0, 3);

  // WHAT WAS CUT OFF, said out loud.
  //
  // WhatsApp allows three reply buttons and `top` has always been the first
  // three, so a name standing in more places than that lost the rest in
  // silence. For the landmark and street books that was nearly harmless —
  // they answer with two or three villages — and for a FAMILY of names it
  // is the whole question: Republic Bank is in thirteen villages, and three
  // buttons with no word about the other ten is a shop that looks like it
  // has only heard of Corriverton.
  //
  // So past three the text names every one of them and says that typing
  // works. The buttons stay, because one of the three may be right and a
  // tap is cheaper than a reply, but they are a shortcut now rather than
  // the whole of the offer.
  const spilled = guesses.length > 3;

  // The WORDING is otherwise side-neutral - "*Debbie's Bar* - the one in
  // *Good Hope*?" reads the same whichever end it is about - so only the ids
  // below change with the side.
  return {
    kind: 'buttons',
    text:
      top.length === 1
        ? t('pickup_area_one', lang, { said, place: top[0]!.place })
        : spilled
          ? t('pickup_area_lots', lang, {
              said,
              count: String(guesses.length),
              list: guesses.map((g) => g.place).join(', '),
            })
          : t('pickup_area_many', lang, { said }),
    buttons: [
      ...top.map((g) => ({ id: areaId(side, g.place), title: g.place.slice(0, 20) })),
      ...(top.length < 3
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
