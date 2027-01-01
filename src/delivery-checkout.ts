/**
 * Checkout as a fixed sequence, run by the base.
 *
 * A restaurant order used to end in a conversation: the agent asked for an
 * address, then a pin, then a name, in whatever order it thought best, and
 * composed the total itself. Every one of those is a question with a right
 * answer and no judgement in it, which makes it the wrong job for a language
 * model — slower, priced per message, and different every time.
 *
 * So the agent starts it and then stands back. Six steps, each one a tap or
 * a line, each one decided here:
 *
 *   place  → the list of places, or type the name
 *   pin    → send the exact spot, or skip
 *   street → only when they skipped: the lot number and road
 *   note   → anything for the person at the door
 *   name   → only when the base does not know it
 *   gate   → the whole price, with Book it / Change destination / Cancel
 *
 * The gate is the taxi's gate, word for word in shape: the figure is put in
 * front of them with its three answers, and nothing is ordered until they
 * tap. What they are shown is what they will hand over at the door — food
 * and delivery added up — because that is the number an argument at a gate
 * is ever about.
 */
import * as repo from './db/repo.ts';
import { config, money } from './config.ts';
import { t, type Language } from './language.ts';
import { ORDER_EDIT } from './order-choices.ts';
import { endPicker, spotAsk } from './place-picker.ts';
import {
  savedPinIsIn,
  savedStreetIsIn,
  streetNamesElsewhere,
  quoteDeliveryPlace,
  doorWithPlace,
  accessRouteSaid,
  WAY_IN_WORDS,
  settleDeliveryPlace,
  type SettledPlace, priceDelivery} from './delivery-place.ts';
import { coordsFor, straightKm } from './place-coords.ts';
import { isAName } from './taxi-ends.ts';
import { findZone, plain } from './zones.ts';
import { welcomeOnOffer, valueOf, REWARD_POINTS, REWARD_VALUE } from './rewards.ts';
import type { LocationPin } from './location.ts';
import type { OutboundMessage } from './channels/types.ts';
import { isSomethingTheShopSays } from './language.ts';

/** Every step of it, in order. '' means they are not in checkout at all. */
export type CheckoutStep = '' | 'place' | 'pin' | 'street' | 'note' | 'name' | 'gate';

const nl = String.fromCharCode(10);

/** The three answers to a price. The same ids a taxi's fare gate uses. */
export const GATE_BOOK = 'drop:gate:book';
/**
 * "CANCEL", TYPED, WITH NO BUTTON BEHIND IT.
 *
 * It used to work by accident: `asTypedTap` matches what somebody types
 * against the buttons last sent them, and Cancel was one of those buttons.
 * Taking that button off the card - to make room for *Edit the order* -
 * would have taken the word with it, so a customer told to type *cancel*
 * would have typed it into silence. The card now says to type it, which
 * means the base has to understand it whether a button was sent or not.
 */
const SAYS_CANCEL =
  /^(?:cancel(?:\s+(?:it|this|the\s+order))?|forget\s+it|never\s*mind|cancelar(?:\s+el\s+pedido)?|cancele|esquece|\u53d6\u6d88)[.!]?$/iu;

export function saysCancel(said: string): boolean {
  return SAYS_CANCEL.test(String(said ?? '').trim());
}

export const GATE_CHANGE = 'drop:gate:change';
export const GATE_CANCEL = 'drop:gate:cancel';

export function isGateId(id: string): boolean {
  const said = String(id ?? '').trim();
  return said === GATE_BOOK || said === GATE_CHANGE || said === GATE_CANCEL;
}

/**
 * Every id this sequence sends, for the channel that has to pass them
 * through untranslated. Their titles are words in the customer's own
 * language; the meaning is in the id.
 */
/** The two answers to "pin the new address", after one changed on the road. */
export const ADDR_PIN = 'addr:pin';
export const ADDR_SKIP = 'addr:skip';

/** The two answers to a pin that does not look like the place they chose. */
export const PIN_KEEP = 'pin:keep';
export const PIN_AGAIN = 'pin:again';

/**
 * The two answers to a STREET that does not look like the place they chose.
 *
 * One of them carries the village the address named, because that is the
 * whole of what the tap means and no 20-character title could hold it in
 * four languages: "Golden Grove East Bank" is 22 characters on its own.
 */
export const STREET_AGAIN = 'street:again';
const STREET_MOVE = 'street:move:';

export function streetMoveId(place: string): string {
  return STREET_MOVE + place;
}

/** The village a Change-the-village tap was for, or null if it is not one. */
export function streetMoveTo(id: string): string | null {
  const said = String(id ?? '').trim();
  if (!said.startsWith(STREET_MOVE)) return null;
  const place = said.slice(STREET_MOVE.length).trim();
  return place === '' ? null : place;
}

export function isStreetId(id: string): boolean {
  return String(id ?? '').trim() === STREET_AGAIN || streetMoveTo(id) !== null;
}

export function isCheckoutId(id: string): boolean {
  const said = String(id ?? '').trim();
  return (
    isGateId(id) ||
    isStreetId(id) ||
    said === ADDR_PIN ||
    said === ADDR_SKIP ||
    said === PIN_KEEP ||
    said === PIN_AGAIN
  );
}

/**
 * Puts a pin that does not look like the chosen place back to the customer.
 *
 * A question, never a refusal. The customer may be right — a farm past the
 * village line, a house on a boundary, or a geocode of ours that is simply
 * off — and they know their own address better than a centroid does. What
 * they cannot do is find out afterwards, from an associate standing in the
 * wrong village.
 */
export function pinLooksWrong(
  place: string,
  verdict: { km: number | null; looksLike: string },
  lang: Language,
): OutboundMessage {
  const how = verdict.km === null ? '' : `${verdict.km} km`;
  // One answer, and it is a better pin.
  //
  // There used to be a second button saying the spot was right. It was the
  // wrong thing to offer: the base is not asking for a preference, it is
  // saying the map does not agree with the village, and the tap that waves
  // that away costs somebody else a ride across the country. A customer who
  // really does live past the village line has a way through that is not a
  // claim about a pin — the street, in words.
  //
  // The native request, so the one answer is one tap to the map.
  return {
    kind: 'location_request',
    text: [
      t(verdict.looksLike ? 'pin_far_named' : 'pin_far', lang, {
        place,
        km: how,
        near: verdict.looksLike,
      }),
      '',
      t('pin_send_again', lang, { place }),
    ].join(nl),
  };
}

/**
 * Puts a street that belongs to another village back to the customer.
 *
 * A question with two real answers, because either one of them can be the
 * mistake. They may have tapped the wrong row off a list of 185 places and
 * typed their own address correctly; or they chose their village correctly
 * and typed an address with somebody else's village in it. The base cannot
 * tell, and guessing either way sends an associate to the wrong coast.
 *
 * So both are offered, and the figure is on the message: changing the
 * village changes the fare, and a customer who finds that out at the door
 * is a customer who was not asked.
 */
export function streetLooksWrong(
  phone: string,
  chosen: string,
  named: string,
  lang: Language,
): OutboundMessage {
  const quote = quoteDeliveryPlace(phone, named);
  const here = coordsFor(chosen);
  const there = coordsFor(named);
  const km = here && there ? straightKm(here, there) : null;

  const move = t('street_move', lang);
  const again = t('street_again', lang);

  return {
    kind: 'buttons',
    text: [
      t(km === null ? 'street_elsewhere' : 'street_elsewhere_km', lang, {
        place: chosen,
        named,
        km: km === null ? '' : `${km.toFixed(1)} km`,
      }),
      '',
      t('street_which', lang, {
        place: chosen,
        named,
        fee: quote ? money(quote.fee) : '',
        move,
        again,
      }),
    ].join(nl),
    buttons: [
      { id: streetMoveId(named), title: move },
      { id: STREET_AGAIN, title: again },
    ],
  };
}

/**
 * The one place a delivery is going, when they have already said it.
 *
 * Only what the CUSTOMER wrote, and only a name the tariff can price. Two
 * different places in the same conversation mean nothing is assumed: a
 * kitchen that mentions three villages in three messages is talking about
 * three orders, and picking one of them would send somebody's food to the
 * wrong door without ever asking.
 */
function placeTheyAlreadySaid(
  phone: string,
): { quote: SettledPlace; words: string } | null {
  let found: { quote: SettledPlace; words: string } | null = null;
  for (const said of repo.recentCustomerWords(phone, 10)) {
    // Quoted, not settled: nothing is written down until one place has come
    // out of the whole conversation, or a second village would have left the
    // first one's fee standing on the order.
    const settled = quoteDeliveryPlace(phone, said);
    if (!settled) continue;
    if (found && found.quote.place !== settled.place) return null;
    // THE WORDS COME BACK WITH IT, because the same sentence often carries
    // the door as well, and the village alone was all anyone ever took.
    found = found ?? { quote: settled, words: said };
  }
  return found;
}

/**
 * The list of places, and the first step.
 *
 * `lead` is the line above the question - what arrived, said back. Without it
 * somebody who answered with a time and then with their name got this screen
 * three times, identical, with no sign either had been read.
 *
 * `fromWhatTheySaid` is for the three doors INTO the checkout - the Check out
 * button, "that's all", and the agent's own handover - and for nothing else.
 * A kitchen phoning an order in wrote "a customer phoned in an order for
 * delivery to Diamond", then "Lot 8 Diamond Housing Scheme", and was asked
 * "Where are we delivering?" with no sign either had been read. The paths
 * that re-ask after a CHANGE must never pass it: re-reading the words that
 * named the place they have just rejected would put it straight back.
 */
/**
 * "DELIVER TO MY USUAL ADDRESS", TICKED ON THE MENU PAGE.
 *
 * The page cannot know who is reading it and must never be able to find
 * out: a menu link is the most forwarded thing a happy customer sends, and
 * a page that could fetch a name and a street would hand a stranger
 * somebody's front door. So the tick sends PLAIN WORDS and nothing else.
 *
 * The address is resolved here instead, from the WhatsApp number the
 * message arrived on - which Meta has verified and no web page can forge -
 * and it is read back in the chat, where only the customer can see it.
 *
 * Nothing is assumed. A village with no door on file still goes to the
 * street question, and a customer the shop has never met is asked where
 * they are exactly as before: a tick is a request, not an answer.
 */
const SAYS_USUAL = /\busual\s+address\b/iu;

function wantsTheirUsualAddress(phone: string): boolean {
  return repo.recentCustomerWords(phone, 4).some((said) => SAYS_USUAL.test(said));
}

/**
 * The words themselves, for the step that is ASKING where to deliver.
 *
 * MEASURED IN A REAL CONVERSATION: typing "my usual address" in answer to
 * "Where are we delivering?" did work - and took 7.2 seconds, because it
 * went to the model. Every other step of that checkout came back in 0.0s
 * because the base decided it. A shortcut that exists to save a returning
 * customer from retyping their village should not be the slowest and least
 * certain step in the sequence.
 */
export function saysUsualAddress(said: string): boolean {
  return SAYS_USUAL.test(String(said ?? ''));
}

/**
 * THE DOOR, SAID BACK, WHEREVER THE BASE SETTLES AN ADDRESS ITSELF.
 *
 * The tick had this and the commoner path did not. Most returning
 * customers never meet the tick: the base recognises a village in what
 * they have already said, settles it, and answers "*Campbellville* - got
 * it, delivery is $500" - the village and the fee, not the door their food
 * is going to. They learn the address only on the final card, after they
 * have answered the pin question.
 *
 * `doorFor` rather than the customer row, because a saved door is HOME and
 * answers only when the order is going home. Reading back a Georgetown
 * address over a Mocha price is the fault this whole file is built around.
 */
export function sayTheDoorBack(
  phone: string,
  lang: Language,
  place: string,
  ask: OutboundMessage,
  /** True when the door was already on file, false when they just gave it. */
  fromFile: boolean,
): OutboundMessage {
  if (repo.getService(phone) === 'parcel') return ask;
  const door = doorFor(phone, place).street.trim();
  if (door === '' || !('text' in ask) || typeof ask.text !== 'string') return ask;

  const who = (repo.getCustomer(phone).name ?? '').trim();
  const said = fromFile
    ? who
      ? t('usual_address_read_back', lang, { who, door })
      : t('usual_address_read_back_door', lang, { door })
    : who
      ? t('door_read_back', lang, { who, door })
      : t('door_read_back_alone', lang, { door });

  return { ...ask, text: `${said}${nl}${nl}${ask.text}` };
}

export function askPlace(
  phone: string,
  lang: Language,
  lead = '',
  fromWhatTheySaid = false,
  /**
   * True when they have just asked to send it SOMEWHERE ELSE.
   *
   * Everything below is built to be helpful about the address on file, and
   * that is exactly wrong here. Measured at the price card: tapping *Change
   * destination* answered "Where are we delivering? Same place as last
   * time? Your usual address is 13 Prince William Street, Plaisance - tap
   * the first row below." The obvious row is the one they were refusing, so
   * taking it changed nothing and the card came back identical - which is
   * precisely what the shop's owner reported.
   *
   * It is carried rather than inferred because only the caller knows: the
   * same question, asked for the first time, should offer it.
   */
  notTheUsual = false,
): OutboundMessage {
  // THE TICK, BEFORE ANYTHING ELSE IS READ.
  //
  // Ahead of the sentence-scanning below because it is the stronger signal:
  // the customer has said in so many words which address they mean, and the
  // village on file beats one guessed at from what they typed.
  if (!notTheUsual && repo.feeAgreed(phone) < 0 && wantsTheirUsualAddress(phone)) {
    const lived = repo.addressZone(phone);
    const settled = lived ? settleDeliveryPlace(phone, lived) : null;
    if (settled) {
      // Straight to the gate where there is a door on file as well, because
      // `nextAfter` asks only for what is missing.
      repo.setCheckoutStep(phone, 'pin');

      // UNLESS THE ORDER REPLY ALREADY SAID BOTH.
      //
      // A ticked order off a menu page is now answered in full - the address
      // and the delivery price, there and then. Arriving here one message
      // later and opening with "Using your usual address - Anil, 13 Prince
      // William Street, Plaisance. *Plaisance* - got it, delivery is $2,100"
      // tells them the same two things twice. The promise the page makes is
      // that the address is read back BEFORE anything is sent, and it was.
      // Only the question that has not been asked is left.
      const toldAlready = repo.usualQuoteShown(phone) === settled.place;
      repo.clearUsualQuoteShown(phone);

      const ask = spotAsk('drop', settled.place, lang, money(settled.fee), false,
        repo.basketDetails(phone).recipientName, toldAlready);
      if (toldAlready) {
        // THE LEAD, WHICH THIS BRANCH USED TO DROP ON THE FLOOR.
        //
        // Every other way into the place question opens with a line of its
        // own - "A car it is", "Right, let us get it moving" - and this one
        // silently threw it away, so tapping *Place the order* answered with
        // a bare instruction about a map and no acknowledgement that
        // anything had been pressed.
        if (lead.trim() !== '' && 'text' in ask && typeof ask.text === 'string') {
          return { ...ask, text: `${lead.trim()}${nl}${nl}${ask.text}` };
        }
        return ask;
      }

      // AND THE ADDRESS ITSELF IS READ BACK, not just the village.
      //
      // The page says, under the tick: "We will read it back in the chat
      // before anything is sent." What came back was "*Republic Park* - got
      // it, delivery is $900" - the village and the fee, which is not an
      // address and is not what was promised. A customer who has moved, or
      // whose saved door was written down wrong, had nothing to notice:
      // Republic Park reads perfectly right while 334 is somebody else's
      // gate.
      //
      // The whole summary does appear at the gate, but by then they have
      // answered the pin question and are looking at a total. The moment to
      // catch a wrong address is the moment it is taken.
      return sayTheDoorBack(phone, lang, settled.place, ask, true);
    }
    // A TICK THE SHOP CANNOT HONOUR IS NOT SILENTLY IGNORED.
    //
    // Falling through to the ordinary question is right; saying nothing
    // about it is not. Somebody who ticked the box and is then asked where
    // they live has every reason to think the shop lost their address, and
    // the one thing worse than asking is asking without explaining.
    repo.setCheckoutStep(phone, 'place');
    return endPicker(phone, 'drop', lang, t('usual_address_unknown', lang), notTheUsual);
  }
  if (fromWhatTheySaid && repo.feeAgreed(phone) < 0) {
    const already = placeTheyAlreadySaid(phone);
    if (already) {
      // Now it is written down and agreed, exactly as a tap on the row or a
      // typed name would write it - same function, same promise, so
      // place_order refuses to charge above this figure either way.
      const settled = settleDeliveryPlace(phone, already.quote.place);
      if (settled) {
        // AND THE DOOR OUT OF THE SAME SENTENCE, if they gave one.
        //
        // "Lot 12 Sheriff Street, Campbellville" is one sentence with two
        // answers in it. The village was taken, priced, and the street
        // question asked anyway - of somebody who had just typed their
        // street. Written down here, `nextAfter` sees a door on file and
        // does not ask for it, so the question disappears by being
        // answered rather than by being skipped.
        const door = doorSaidWithThePlace(already.words, settled.place);
        if (door !== null) {
          writeTheDoorDown(phone, door, repo.getService(phone) === 'parcel');
        }
        // AND THE WAY IN, on this route too.
        const wayIn = accessRouteSaid(already.words, settled.place);
        if (wayIn) rememberTheWayIn(phone, wayIn);
        repo.setCheckoutStep(phone, 'pin');
        // Said back here as well. This is the path most returning customers
        // travel - the tick is the rarer one - and it named the village and
        // the fee and never the door.
        return sayTheDoorBack(
          phone,
          lang,
          settled.place,
          spotAsk('drop', settled.place, lang, money(settled.fee), false,
            repo.basketDetails(phone).recipientName),
          door === null,
        );
      }
    }
  }
  repo.setCheckoutStep(phone, 'place');
  return endPicker(phone, 'drop', lang, lead, notTheUsual);
}

/**
 * THE DOOR THEY GAVE IN THE SAME BREATH AS THE VILLAGE.
 *
 * "Lot 12 Sheriff Street, Campbellville" is one sentence with two answers in
 * it. The shop read the village, priced it, and then asked for the street -
 * which the customer had just typed. MEASURED over the tariff: 208 of the
 * 440 priced places are found inside a sentence like that, and in every one
 * of them the door was thrown away. It was never a parsing failure; nobody
 * had ever looked.
 *
 * What is left once the village is taken out has to EARN being a door. The
 * test is deliberately mean, because writing the wrong thing down is worse
 * than asking a second time: it must carry a number, which is what a lot
 * number and a street number are made of and what no greeting has; it must
 * not be a word the shop itself said; and it must not be the kind of answer
 * that belongs to a different question.
 *
 * A landmark with no number - "opposite the school" - is deliberately NOT
 * taken here. It is a fine answer to the street question when the street
 * question is asked, but inside a longer sentence it is far more likely to
 * be the customer explaining themselves than giving their door.
 */
export function doorSaidWithThePlace(said: string, place: string): string | null {
  const whole = said.trim();
  if (whole === '' || place.trim() === '') return null;

  // THE VILLAGE COMES OFF AN EDGE, NEVER OUT OF THE MIDDLE.
  //
  // Measured on the way in: taking it out wherever it stood turned "lot 8
  // diamond housing scheme, Diamond" into "lot 8 housing scheme". Diamond
  // Housing Scheme is the street's NAME. An associate sent to "Lot 8
  // Housing Scheme" is worse off than one who was asked a second time, so
  // a village embedded in the middle means this reads nothing at all and
  // the street question is asked as before.
  //
  // The two shapes people actually write are the village last - "Lot 12
  // Sheriff Street, Campbellville" - and the village first. Both are an
  // edge.
  const loose = place.trim().replace(/[.*+?^${}()|[\]\\]/gu, '\\$&').replace(/\s+/gu, '\\s+');

  // A LOT NUMBER ON THE SCHEME'S OWN NAME IS THE WHOLE ADDRESS.
  //
  // "334 Republic Park" names a priced place and a door at the same time:
  // Republic Park is the scheme, and 334 is the house in it. Take the
  // village out and "334" is left, which the tests below rightly refuse -
  // a bare number is not a street. So the door was thrown away.
  //
  // MEASURED ACROSS THE TARIFF: of the 440 priced places, an address of the
  // shape "334 <place>" lost its door in 208 of 208 cases - every single
  // one. It is the commonest way an address is written here, and "334
  // Agricola" is exactly what an associate needs at the door.
  //
  // IT MUST NOT FIRE ON A STREET THAT MERELY BEGINS WITH A VILLAGE'S NAME.
  // "8 Diamond Housing Scheme" would become "8 Diamond", losing the
  // street - the same loss the middle-of-sentence rule above exists to
  // prevent. So what follows the place has to be nothing, or a wider place
  // the tariff itself recognises: "334 Republic Park PETERS HALL EAST BANK
  // DEMERARA" is a door with its region spelled out after it, while
  // "Housing Scheme" is the rest of a street name and stops this cold.
  const numbered = new RegExp(`^\\s*((?:lot\\s+)?\\d{1,5}\\s*[a-z]?\\s+${loose})\\b(.*)$`, 'iu');
  const onScheme = whole.match(numbered);
  if (onScheme) {
    const after = (onScheme[2] ?? '').replace(/^[\s,;:.\u2013\u2014-]+|[\s,;:.]+$/gu, '').trim();
    // AND THE REMAINDER MUST NOT BE THE REST OF A STREET NAME.
    //
    // `priceDelivery` SEARCHES its argument, so "housing scheme, Diamond"
    // comes back priced on the strength of the Diamond at the end of it -
    // and "lot 8 diamond housing scheme, Diamond" was cut to "lot 8
    // diamond", losing the street. Caught by the guard case written for
    // exactly this before shipping, which is the only reason it is not in
    // the base now.
    //
    // A word that continues a STREET stops this cold. What follows a door
    // may be the region it is in - "Peters Hall East Bank Demerara" - and
    // may not be more of its address.
    const streetGoesOn =
      /\b(?:street|st|road|rd|scheme|housing|avenue|ave|drive|lane|dam|alley|crescent|close|terrace|court|highway|gardens|village|backlands)\b/iu.test(
        after,
      );
    if (after === '' || (!streetGoesOn && priceDelivery(after).kind === 'priced')) {
      return (onScheme[1] ?? '').replace(/\s+/gu, ' ').trim();
    }
  }
  const trailing = new RegExp(`[\\s,;:.\u2013\u2014-]+${loose}[\\s,;:.]*$`, 'iu');
  const leading = new RegExp(`^${loose}[\\s,;:.\u2013\u2014-]+`, 'iu');
  let left = whole;
  if (trailing.test(left)) left = left.replace(trailing, '');
  else if (leading.test(left)) left = left.replace(leading, '');
  else return null;

  left = left
    .replace(/\s+/gu, ' ')
    // The politeness in front of a door - "deliver to", "send it to".
    .replace(/^(?:please\s+)?(?:deliver|delivery|send|bring|drop)(?:\s+it)?\s+to\s+/iu, '')
    .replace(/^(?:it'?s\s+|i'?m\s+at\s+|at\s+|to\s+)/iu, '')
    .replace(/^[\s,;:.\u2013\u2014-]+|[\s,;:.\u2013\u2014-]+$/gu, '')
    .trim();

  if (left === '' || left.length > 120) return null;
  // ROUTING IS NOT A DOOR, even when it carries a number.
  //
  // Reported live: "Stanleytown Through Canal No. 2 Road" printed as "at
  // Through Canal No. 2 Road, Stanleytown". The house is in Stanleytown
  // and Canal No. 2 Road is how you reach it, across a canal - the same
  // shape as Victoria and Belfield. The digit test below passed it,
  // because Canal No. 2 Road has a number in it, and the card then told
  // the associate the house was on a road it is not on.
  //
  // The word in front is the whole difference, and it is read off the
  // same list the route reader uses so the two cannot drift.
  if (new RegExp(`^${WAY_IN_WORDS}\\b`, 'iu').test(left)) return null;
  // A NUMBER, which is what a door has and a sentence about one does not.
  if (!/\d/u.test(left)) return null;
  // Letters too: a bare "12" is the village's number, a lot nobody can find,
  // or the customer answering some other question with a digit.
  if (!/\p{L}{3}/u.test(left)) return null;
  if (isSomethingTheShopSays(left)) return null;
  if (cannotBeADoor(left)) return null;
  // The order's own words, not an address: "2x Snapper Stew" has a number
  // and letters and is nobody's front door.
  if (/\b\d+\s*x\b/iu.test(left) || /\$\s*\d/u.test(left)) return null;

  // AND IT HAS TO READ LIKE A STREET, not merely fail to read like a dish.
  //
  // CAUGHT BY A CHECK WRITTEN FOR SOMETHING ELSE. "I would like 1 Snapper
  // Stew to Campbellville" lost its village at the edge and left "I would
  // like 1 Snapper Stew to" - a number, letters, no "2x" and no dollar
  // sign, so every test above passed it. It was written down as Dave
  // Khan's front door, OVER the real address already on his record, and
  // read back to him as his own.
  //
  // The quantity guard above only ever caught the page's own "2x" form.
  // "1 Snapper Stew" is how a person writes it.
  //
  // MEASURED over six order sentences and twelve real doors: requiring a
  // street word refuses all six and keeps ten of the twelve. The two it
  // turns away are "15 Hadfield", which is asked for a second time, and
  // "opposite the school", which this path never accepted anyway - a
  // landmark with no number is deliberately not taken here. Asking again
  // is the failure this function is built to prefer.
  if (
    !/\b(?:lot|street|st|road|rd|avenue|ave|drive|dr|lane|ln|dam|alley|crescent|close|terrace|court|highway|scheme|housing|park|gardens|block|section|cross|public|hill|bank|trench|walk)\b/iu.test(
      left,
    )
  ) {
    return null;
  }

  return left;
}

/**
 * THE ONE WAY A DOOR IS WRITTEN DOWN.
 *
 * Three branches, and each is somebody's dinner arriving at the wrong place
 * if it goes: a parcel's door belongs to its recipient, an order being sent
 * to somebody else belongs to the receiver, and everything else is the
 * customer's own. The village check goes with all three - a street that
 * names a village other than the one being charged for is recorded under
 * the village it names, where it cannot answer for this one, because a
 * Georgetown street once vouched for a Mocha delivery.
 *
 * It is ONE function because there are now two places a door arrives from:
 * the street question, and a door the customer gave in the same breath as
 * the village. A second path that wrote doors down its own way would drift
 * from this one, and the drift would be silent until an associate was
 * standing in the wrong street.
 *
 * Returns the village the door actually names, when that is not the village
 * being charged for; null when they agree.
 */
/**
 * The way in, written where the associate will read it.
 *
 * NOT the address. See `accessRouteSaid` for why they are different
 * things, and a canal. It goes in the customer's delivery note, which
 * already prints on its own line on the job card and is translated, which
 * is exactly where Patrice asked for it.
 *
 * Merged rather than set: somebody who already said "ring twice" does not
 * lose it by also saying how to get there.
 */
export function rememberTheWayIn(phone: string, way: string): boolean {
  const said = String(way ?? '').trim();
  if (said === '') return false;
  const had = repo.checkoutNote(phone).trim();
  if (had !== '' && plain(had).includes(plain(said))) return false;
  const line = `Come through ${said}`;
  repo.setCheckoutNote(phone, had === '' ? line : `${had}. ${line}`);
  return true;
}

export function writeTheDoorDown(
  phone: string,
  said: string,
  forParcel: boolean,
): { written: string; going: string; elsewhere: string | null } {
  const written = said.slice(0, 160);
  const going =
    (forParcel ? repo.getParcelDraft(phone).zone : repo.getCustomer(phone).deliveryZone) || '';
  const elsewhere = streetNamesElsewhere(written, going);

  if (forParcel) {
    repo.saveParcelParty(phone, 'recipient', { address: written });
  } else if (repo.basketDetails(phone).recipientName) {
    saveReceiverDoor(phone, elsewhere ?? going, { address: written });
  } else {
    repo.saveCustomer(phone, { address: written });
    repo.setAddressZone(phone, elsewhere ?? going);
  }

  return { written, going, elsewhere };
}

/** The street, asked only of somebody who skipped the pin. */
export function askStreet(
  phone: string,
  place: string,
  lang: Language,
  /**
   * The line above the question, where there is something to say first.
   *
   * A Spanish customer typed *omitir* - the exact word the shop had offered
   * them one message earlier - and got this question back, identical, twice.
   * The map was already skipped by then, which is why the word no longer did
   * anything; saying nothing made a shop that had just invited a word look
   * broken when it arrived.
   */
  lead = '',
): OutboundMessage {
  repo.setCheckoutStep(phone, 'street');
  const ask = t('checkout_street_ask', lang, { place });
  const said = lead.trim();
  return {
    kind: 'text',
    text: said === '' ? ask : `${said}${String.fromCharCode(10)}${String.fromCharCode(10)}${ask}`,
  };
}

export function askName(phone: string, lang: Language): OutboundMessage {
  repo.setCheckoutStep(phone, 'name');

  // A first-timer is told what their name is worth, on the question that
  // asks for it. This IS the registration — the base has had their number
  // since the first message, and the name is the one thing it could not
  // know — so a sign-up step of its own would be a second question for
  // something already being asked.
  //
  // What it is NOT allowed to say is what the gift is worth in money. Points
  // only convert in whole rewards — 1,000 of them for $500 off — so 50
  // points can buy nothing at all on its own, and `valueOf(50)` is zero. An
  // earlier draft of this line offered "$25 off" and would have promised a
  // customer something the scheme cannot pay. The rate is the honest thing
  // to say: this many points now, and this many buys that much off.
  const gift = welcomeOnOffer(phone);
  return {
    kind: 'text',
    text:
      gift > 0
        ? t('checkout_name_ask_welcome', lang, {
            points: String(gift),
            reward: String(REWARD_POINTS),
            value: money(REWARD_VALUE),
          })
        : t('checkout_name_ask', lang),
  };
}

/**
 * The door THIS basket is going to, as far as the base has been told.
 *
 * Somebody else's order has somebody else's door. The customer's saved street
 * and pin are home, and home is the wrong house on a present for Jenny.
 */
function doorFor(phone: string, going: string): { street: string; pin: string | null } {
  if (repo.basketDetails(phone).recipientName) {
    const theirs = receiverDoor(phone, going);
    return { street: theirs.address, pin: theirs.pin ? theirs.pin.label : null };
  }
  const customer = repo.getCustomer(phone);
  const written = (customer.address ?? '').trim();
  return {
    street: written !== '' && savedStreetIsIn(phone, going) ? written : '',
    pin: savedPinIsIn(phone, going) ? (customer.location?.label ?? '') : null,
  };
}

/**
 * The receiver's door, when it is in the village this order is going to.
 *
 * Asked of the receiver for the same reason it is asked of the customer: a
 * destination changed at the price leaves a door behind in the old village,
 * and a confident wrong door is worse than being asked again.
 */
export function receiverDoor(phone: string, going: string): { address: string; pin: LocationPin | null } {
  const held = repo.basketDetails(phone);
  const known = held.doorZone.trim().toLowerCase();
  if (known !== '' && known !== going.trim().toLowerCase()) return { address: '', pin: null };
  if (known === '' && streetNamesElsewhere(held.address, going)) return { address: '', pin: null };
  return { address: held.address, pin: held.pin };
}

/** Writes down one half of it, and drops the other if that was elsewhere. */
export function saveReceiverDoor(
  phone: string,
  zone: string,
  door: { address: string } | { pin: LocationPin | null },
): void {
  const had = receiverDoor(phone, zone);
  repo.saveBasketDetails(phone, { ...had, ...door, doorZone: zone });
}

/** A clock time as this customer reads one. */
function clockIn(iso: string, lang: Language): string {
  return new Date(iso).toLocaleString({ en: 'en-GB', es: 'es', pt: 'pt', zh: 'zh' }[lang], {
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: config.store.timezone,
  });
}

/**
 * A note for whoever MAKES it, typed where the base was asking about a door.
 *
 * "Is there anything they should know?" invites it, and "allergic to peanuts"
 * was then written on the associate's card and on nothing the kitchen reads.
 * Narrow on purpose: an allergy, or a food word with a no in front of it.
 * "No bell, call me" is about the door and must stay there.
 */
const ALLERGY = /(?<!\p{L})(?:allerg\p{L}*|al[eé]rgic[oa]s?|alergias?)(?!\p{L})|过敏|過敏/iu;
const FOOD_WORDS =
  /(?:不要|不放|别放|少放)[^，。]{0,4}(?:洋葱|葱|蒜|盐|糖|辣|花生|蛋|奶)|(?<!\p{L})(?:no|not|without|less|extra|sin|sem|menos)\s+(?:\p{L}+\s+)?(?:onions?|peppers?|salt|sugar|garlic|peanuts?|nuts?|eggs?|milk|cheese|butter|ketchup|mayo\w*|mustard|sauce|gravy|spicy?|msg|ajinomoto|shrimps?|pork|cebollas?|sal|ajo|az[uú]car|man[ií]|picante|queso|huevos?|leche|cebola|alho|a[cç][uú]car|amendoim|pimenta|queijo|ovos?|leite)(?!\p{L})/iu;

export function isForTheKitchen(text: string): boolean {
  // "Please add extra eggs" is shopping. An allergy is one however it is said.
  return ALLERGY.test(text) || (FOOD_WORDS.test(text) && !looksLikeARequest(text));
}

/** Adds to the kitchen's note, never over it. */
export function addKitchenNote(phone: string, said: string): void {
  const had = repo.basketDetails(phone).kitchenNote;
  const line = said.trim();
  if (had.toLowerCase().includes(line.toLowerCase())) return;
  // Newest first, so if it runs out of room it is not the last thing they
  // said that is cut.
  repo.saveBasketDetails(phone, { kitchenNote: [line, had].filter(Boolean).join('; ').slice(0, 120) });
}

/**
 * The price, with its three answers.
 *
 * Read from the cart at the moment it is shown rather than from anything
 * remembered, so a basket changed halfway through checkout cannot be booked
 * at the old figure.
 */
export function priceGate(phone: string, lang: Language): OutboundMessage {
  repo.setCheckoutStep(phone, 'gate');

  const cart = repo.getCart(phone);
  const items = cart.lines
    .map(
      (l) =>
        `${l.qty} x ${l.product.name}` +
        `${l.optionsSummary ? ` — _${l.optionsSummary}_` : ''} — ${money(l.lineTotal)}`,
    )
    .join(nl);
  const parcel = repo.getService(phone) === 'parcel';
  if (parcel) return parcelGate(phone, lang);

  const customer = repo.getCustomer(phone);
  const place = customer.deliveryZone || '';
  // The read-back, which a tap then answers. Who it is for and where it is
  // going have to be ON this message: `place_order` refuses an order whose
  // identity has not been put to the customer, and it is right to - an
  // order placed against a name nobody checked is a parcel at the wrong
  // door with the base's word for it.
  // Only a pin that belongs to THIS order's place is worth printing. The
  // label on a stale one is worse than silence: Shawn read
  // "(VMGW+PR7, Estate Rd, Uitvlugt, Guyana)" under a Mocha price, which is
  // a plus-code for a village he had not mentioned, and no way to tell
  // whether the base had understood him.
  const door = doorFor(phone, place);
  const pinIsHere = door.pin !== null;
  // And the same question of the STREET, which was never asked here.
  //
  // The pin's label has been checked against the place since the Uitvlugt
  // plus-code turned up under a Mocha price. The address beside it was
  // printed whatever it said — so somebody who chose Beterverwagting and
  // pinned a spot there read "at 4 Diamond EBD (QWWM+VJF, Beterverwagting)"
  // and was asked to confirm it.
  //
  // A pin IS the door, which is why no street is asked for once one
  // arrives. That is right, and it is exactly why the stale street must not
  // be printed as though it were the answer.
  const doorIsHere = door.street !== '';
  const label = door.pin ?? '';

  // AND THE VILLAGE WITH IT, unless the door already names it.
  //
  // Reported from the live base: a delivery changed to Bagotville, the map
  // skipped, and "opposite the big tree" written down as the door. The card
  // then read "For Shawn Harry, at opposite the big tree." - opposite which
  // big tree, in a country of them. The village was on the card, one line
  // up in "Delivery to Bagotville - $2,300", but that line reads as the
  // money and nobody looking for the address reads it there.
  //
  // Not every customer knows a street name. Plenty give a description and
  // the area, which is a perfectly good address between the two of them and
  // useless as either half alone. A full street address usually carries its
  // own village - "13 Prince William Street, Plaisance" - so it is asked
  // first, or every one of those would read "..., Plaisance, Plaisance".
  const doorAndPlace = doorWithPlace(door.street, place);

  const where = doorIsHere
    ? `${doorAndPlace}${label ? ` (${label})` : ''}`
    : pinIsHere
      ? t('checkout_at_pin', lang, { place })
      : place;

  // EVERYTHING THE ORDER WILL CARRY, on the message their tap answers. A note
  // that is kept and not shown is one they repeat, or worse, one they trust.
  let held = repo.basketDetails(phone);
  // An address the agent was given names no village. It is this one, now that
  // they have chosen it, and it stops answering if they choose another.
  if (held.recipientName && held.address && !held.doorZone && door.street) {
    held = repo.saveBasketDetails(phone, { doorZone: place });
  }
  const off =
    held.useReward && valueOf(repo.pointsBalance(phone)) > 0
      ? Math.min(REWARD_VALUE, cart.total)
      : 0;
  const clock =
    new Date(held.deliverAt).getTime() > Date.now() ? clockIn(held.deliverAt, lang) : '';
  const wanted =
    held.deliverNote && clock ? `${held.deliverNote} (${clock})` : held.deliverNote || clock;
  const also = [
    // THE WAY IN, where they can still catch it wrong. It was written off
    // their own words rather than asked for, and it is the associate's
    // only route across the canal; see `accessRouteSaid`.
    repo.checkoutNote(phone).trim()
      ? t('checkout_note_back', lang, { note: repo.checkoutNote(phone).trim() })
      : '',
    held.kitchenNote ? t('checkout_kitchen_note', lang, { note: held.kitchenNote }) : '',
    wanted ? t('checkout_wanted', lang, { when: wanted }) : '',
    held.recipientName ? t('checkout_receiver_pays', lang, { name: held.recipientName }) : '',
  ].filter(Boolean);

  return {
    kind: 'buttons',
    text: t('checkout_gate', lang, {
      items: off > 0 ? `${items}${nl}${t('checkout_points_off', lang, { value: money(off) })}` : items,
      place,
      fee: money(cart.deliveryFee),
      total: money(cart.total - off),
      name: held.recipientName
        ? `${held.recipientName}${held.recipientPhone ? ` (${held.recipientPhone})` : ''}`
        : customer.name || '',
      where,
      // Said, rather than left out. Silence under an address reads as "they
      // have my exact spot" to somebody who skipped it three messages ago,
      // and the associate is the one who finds out otherwise.
      spot: [...(pinIsHere ? [] : [t('checkout_no_spot', lang)]), ...also]
        .map((line) => nl + line)
        .join(''),
      nl,
    }) + `${nl}${nl}${t('gate_type_cancel', lang)}`,
    buttons: [
      // PLACE AN ORDER, BOOK A RIDE.
      //
      // This gate is the last screen before the money, reached with a plate
      // of food or a basket of groceries on it. "Book it" is the TAXI's
      // word, borrowed when food was added - and in a restaurant "book"
      // means RESERVE A TABLE, so the one button that takes the money read
      // as though it might do something else entirely.
      //
      // parcelGate below keeps `fare_book`, and so does the fare quote: you
      // do book a car and you do book a collection. The verb follows the
      // thing, not the file it was first written in.
      { id: GATE_BOOK, title: t('fare_place_order', lang) },
      { id: GATE_CHANGE, title: t('fare_change', lang) },
      // EDIT WHERE CANCEL USED TO BE.
      //
      // WhatsApp allows three. Somebody looking at the card who wants a
      // dish off it had only Cancel, which sounds like losing the order and
      // is the one thing on the card nobody needs a button for: a customer
      // who wants to stop can say so, and now the card tells them to. A
      // customer who wants to change the food cannot say it to a card that
      // offers no way back to the basket.
      { id: ORDER_EDIT, title: t('order_btn_edit', lang) },
    ],
  };
}

/**
 * The same gate, for a parcel.
 *
 * There is no basket: what is being carried is one line in the sender's own
 * words, and the money is collected from THEM at the pickup rather than from
 * the person at the other end. Saying "cash at your door" to somebody
 * sending a parcel would be telling them the wrong thing twice over.
 */
function parcelGate(phone: string, lang: Language): OutboundMessage {
  const draft = repo.getParcelDraft(phone);
  const fee = repo.feeAgreed(phone);

  return {
    kind: 'buttons',
    text: t('checkout_gate_parcel', lang, {
      contents: draft.contents || '',
      to: draft.recipient.name || '',
      place: draft.zone || draft.recipient.address || '',
      where: draft.recipient.address || draft.zone || '',
      fee: money(fee),
      nl,
    }),
    buttons: [
      { id: GATE_BOOK, title: t('fare_book', lang) },
      { id: GATE_CHANGE, title: t('fare_change', lang) },
      { id: GATE_CANCEL, title: t('fare_cancel', lang) },
    ],
  };
}

/**
 * What comes next, given what was just answered.
 *
 * Driven by the step that finished rather than by guessing from the record,
 * so a question can never be asked twice because the thing it collected
 * happens to look empty - "nothing to add" is an answer, and an empty note
 * is what it leaves behind.
 *
 * The pin decides whether the street is asked at all. A pin IS the door, and
 * asking somebody who has just sent one for a lot number is asking them to
 * say it twice.
 */
export function nextAfter(
  phone: string,
  done: 'place' | 'pin' | 'skip' | 'street' | 'note' | 'name',
  lang: Language,
): OutboundMessage {
  const parcel = repo.getService(phone) === 'parcel';
  const customer = repo.getCustomer(phone);
  const draft = parcel ? repo.getParcelDraft(phone) : null;

  // A parcel's door is the RECIPIENT's, and their name is already written
  // down - it was agreed one half at a time before any of this started. So
  // the name step never applies to one, and the street and the pin belong to
  // the draft rather than to the customer, who is somewhere else entirely.
  const hasName = parcel ? true : (customer.name ?? '').trim() !== '';

  // The place this order is going to, which is what any saved door has to
  // agree with before it counts as an answer.
  const going = (parcel ? draft?.zone : customer.deliveryZone) || '';

  // A parcel's door was agreed one half at a time before checkout started
  // and belongs to the draft, not to the customer — there is no "home" to
  // go stale. A delivery's saved door is home, and home answers only when
  // the order is going home.
  const hasStreet = parcel
    ? (draft?.recipient.address ?? '').trim() !== ''
    : doorFor(phone, going).street !== '';
  // A pin carries no address of its own, so there is nothing to read it
  // against except the zone recorded when it was settled. Unrecorded, it
  // could be anywhere, and "anywhere" is not a door.
  const hasPin = parcel ? draft?.destination !== null : doorFor(phone, going).pin !== null;

  // Nothing stands between the address and the price that is not strictly
  // needed to place the order. A name is asked only when the base has none;
  // a street only when there is neither a pin nor an address on file. Both
  // are exceptions, not steps: walking it showed that four questions
  // between choosing a village and seeing the figure is three too many.
  const toThePrice = (): OutboundMessage =>
    hasName ? priceGate(phone, lang) : askName(phone, lang);

  // WHAT IT COSTS, WHILE THEY ARE STILL ANSWERING QUESTIONS.
  //
  // Changing a destination can walk somebody through three questions - where
  // to, the exact spot, the street - and only the first of them mentions
  // money. They are changing something priced, with no running figure in
  // front of them until the card at the end. A parcel is left out: its
  // journey is quoted before the load is added, so a total here would be a
  // promise the booking is about to exceed.
  const running = (): string => {
    if (parcel) return '';
    const fee = repo.feeAgreed(phone);
    const cart = repo.getCart(phone);
    if (fee < 0 || cart.itemCount <= 0) return '';
    return t('running_total', lang, {
      place: going,
      fee: money(fee),
      total: money(cart.subtotal + fee),
    });
  };

  switch (done) {
    case 'pin':
      return toThePrice();
    case 'note':
      // Words where the pin was offered are the doorstep note — and a note
      // is not a door. Without this, typing "a gate on the left" went
      // straight to the price with no address and no pin on the order at
      // all, and the tap on Book it was refused by place_order: the whole
      // sequence answered, and a shrug at the end of it.
      //
      // The same rule as the skip below, for the same reason. A question
      // they can still answer belongs in front of them while they are still
      // answering questions.
      return hasPin || hasStreet ? toThePrice() : askStreet(phone, going, lang, running());
    case 'skip':
      // A pin they sent EARLIER is still a door. Asking for a lot number
      // from somebody whose exact spot the base already holds is asking
      // them to say it twice, and skipping a second time - after changing
      // the address, say - is not a reason to start demanding streets.
      return hasPin || hasStreet ? toThePrice() : askStreet(phone, going, lang, running());
    case 'street':
      return toThePrice();
    case 'name':
      return priceGate(phone, lang);
    default:
      return priceGate(phone, lang);
  }
}

/** Out of checkout, whatever happened. The basket is left alone. */
export function endCheckout(phone: string): void {
  repo.setCheckoutStep(phone, '');
  repo.setCheckoutNote(phone, '');
  // AND THE AGREED FEE GOES WITH IT.
  //
  // It never did, so a figure agreed for a FINISHED order stayed on file
  // and the next basket began with the shop believing a delivery was
  // already priced. MEASURED in a real conversation: a customer who had
  // just taken a $500 delivery to Campbellville started a second order, was
  // asked "where are we delivering?" - and the base still held feeAgreed
  // 500 while asking. Two beliefs about the same thing at the same moment.
  //
  // Harmless-looking, and it was not: every branch that asks "has a fee
  // been settled yet" reads this, so each of them was answered for the
  // wrong order. The "deliver to my usual address" tick was the one that
  // showed it, by silently never firing for exactly the returning
  // customers it exists for.
  //
  // A fee is agreed for AN ORDER, not for a person. When the order is over
  // the agreement is over, and the next one is quoted on its own merits -
  // which matters most when the next delivery is somewhere else entirely.
  repo.clearFeeAgreed(phone);
}

/**
 * Cancelled, which is not the same as parked.
 *
 * `endCheckout` forgets the agreed fee and is called for several reasons -
 * the customer walked off to the service menu, the shop parked the order
 * until an associate clocked on. A shopper waiting to be told a car is free
 * still means to send her food to the place she named, and the suite caught
 * me taking it from her: she tapped *Place it* twenty minutes later and the
 * price card came back without the destination she had already agreed.
 *
 * THIS is for the one case where she has said stop. The cart prices
 * delivery from the DESTINATION, not from the agreed fee, so clearing only
 * the fee left a cancelled checkout still carrying a delivery charge while
 * the checkout believed nothing was settled. MEASURED: cancel, ask what is
 * in the basket, hear "$5,600 for the food, and $2,100 delivery", then tap
 * *Place the order* and be asked where it is going.
 *
 * The basket is untouched, which is what the cancel message promises, and
 * the address ON FILE is untouched too: forgetting where one order was
 * going must not forget where somebody lives.
 */
export function cancelCheckout(phone: string): void {
  endCheckout(phone);
  if (repo.getService(phone) !== 'parcel') repo.setDeliveryZone(phone, '');
}

/**
 * Books it.
 *
 * Through `place_order`, deliberately: that tool carries the stock, the
 * reward points, the quote gate and the dispatch, and a second path to an
 * order is a second set of rules to keep in step. The only difference is
 * who calls it — a tap on the price rather than a model deciding the moment
 * has come.
 *
 * Cash, because that is what "payable to the associate at your door" means.
 * A shop taking cards sets them up for the agent's own checkout, which is
 * unchanged.
 */
export async function placeTheOrder(phone: string, lang: Language): Promise<OutboundMessage[]> {
  const { executeTool, basketSummary } = await import('./agent/tools.ts');
  const ctx = { phone, outbound: [] as OutboundMessage[] };

  // Nobody on the road, caught HERE rather than left to the tool.
  //
  // place_order refuses it either way, but its reason is written for a model
  // and this path has no model in it: the refusal came back as
  // `checkout_failed` — "Something went wrong placing that" — to somebody
  // who had just tapped Book it. The base knew exactly what was wrong and
  // said none of it, and the order was forgotten as well.
  if (!repo.anyoneOnDuty()) {
    const { recordTurnedAway, nobodyOutMessage } = await import('./waiting-list.ts');
    const parcelNow = repo.getService(phone) === 'parcel';
    const basket = repo.getCart(phone);
    const draft = repo.getParcelDraft(phone);
    const held = parcelNow
      ? [draft.contents, draft.recipient.name && `for ${draft.recipient.name}`]
          .filter(Boolean)
          .join(' ')
      : basketSummary(phone);

    recordTurnedAway(phone, parcelNow ? 'parcel' : repo.getService(phone) || 'grocery', held);
    // Out of the sequence, basket untouched. The way back in is the message
    // the base sends when somebody clocks on, not a gate left hanging.
    endCheckout(phone);
    return [nobodyOutMessage(lang, held)];
  }

  // The tap IS the read-back answered: the name and the address were on the
  // message it came from, which is exactly what this gate asks for.
  repo.confirmIdentity(phone);

  // A parcel is booked by its own tool, for the same reason a basket is
  // booked by place_order: one set of rules per kind of job. What they
  // share is this sequence and this gate.
  const parcel = repo.getService(phone) === 'parcel';
  const draft = repo.getParcelDraft(phone);
  const note = repo.checkoutNote(phone);

  const answer = JSON.parse(
    parcel
      ? executeTool(
          'create_parcel_job',
          {
            contents: draft.contents,
            sender_name: draft.sender.name,
            sender_phone: draft.sender.phone,
            recipient_name: draft.recipient.name,
            recipient_phone: draft.recipient.phone,
            pickup_note: draft.sender.address,
            destination_note: [draft.recipient.address, note].filter(Boolean).join(' — '),
          },
          ctx as never,
        )
      : executeTool(
          'place_order',
          { payment_method: 'cash_on_delivery', delivery_note: note },
          ctx as never,
        ),
  ) as { placed?: boolean; booked?: boolean; order_number?: string; job_number?: string; error?: string };

  endCheckout(phone);

  const orderNo = answer.order_number ?? answer.job_number;
  if ((answer.placed !== true && answer.booked !== true) || !orderNo) {
    // The reason goes to the log, not to the customer: it is written for a
    // model and reads like it. The basket is untouched, so the agent can
    // pick it up on the next turn.
    console.error(`[checkout] ${phone} could not place the order:`, answer.error);
    return [{ kind: 'text', text: t('checkout_failed', lang) }];
  }

  const order = repo.findOrder(orderNo);
  return [
    ...ctx.outbound,
    {
      kind: 'text',
      // A parcel has no kitchen to confirm it. It is offered to the
      // associates, and the next thing that happens is one of them taking
      // it - so saying a shop will confirm it is a promise nobody made.
      text: parcel
        ? t('checkout_booked_parcel', lang, { order: orderNo })
        : t('checkout_placed', lang, {
            order: orderNo,
            kitchen: order?.outlet?.name || t('checkout_the_shop', lang),
          }),
    },
  ];
}

/**
 * Somebody declining to send a pin, in words rather than with the button.
 *
 * The button is one tap and most people use it. But the message it sits on
 * also invites words — "if there is anything they should know, just type it"
 * — so the two arrive down the same channel, and "skip" was being written
 * down as a doorstep note. The associate's card then read `skip` under the
 * address, which is a line somebody at a gate has to interpret.
 *
 * It matters more once the map is asked for directly: WhatsApp's own
 * location request carries exactly one button, its own, so declining has to
 * be sayable.
 *
 * Deliberately only the bare word, in the four languages. "Skip the rice" is
 * a sentence about shopping and "no onions please" is a doorstep note that
 * happens to start with no — neither is somebody declining to pin a door.
 */
const SKIP_WORDS =
  /^(skip|skip it|no|none|no thanks|no thank you|not now|later|nope|nah|omitir|saltar|no gracias|ahora no|más tarde|mas tarde|ignorar|saltar isso|não|nao|não obrigado|nao obrigado|agora não|agora nao|mais tarde|跳过|跳過|不用|不用了|稍后|稍後|没有|沒有)[.!]?$/i;

export function saysSkip(text: string): boolean {
  return SKIP_WORDS.test(text.trim());
}

/**
 * Somebody who has changed the subject rather than answered the question.
 *
 * The street step writes down whatever arrives, because at that moment
 * anything is presumed to be the answer. A customer who replied "I need
 * another order" had that saved as their address, verbatim, and an associate
 * was sent to a sentence.
 *
 * Deliberately narrow. A Guyanese address is often a landmark — "the yellow
 * house by the mosque", "second gate after the church" — and refusing those
 * would be worse than the fault it fixes. So this asks one question: does
 * this read as a REQUEST rather than a place? A question mark, or an opening
 * that announces an intention, and no number anywhere in it. A lot number is
 * taken as proof of an address whatever else the sentence is doing, because
 * people do type "Lot 12, come quick".
 */
const REQUEST_OPENERS =
  /\b(i need|i want|i would like|can i|could i|can you|could you|do you|please add|add another|another order|one more order|cancel|how much|how long|what time|instead of)\b/i;

/**
 * An answer that cannot be a door, whatever else it is.
 *
 * FOUND BY RUNNING A REAL CONVERSATION THROUGH THE BASE. Asked "what is the
 * street address at Werk-en-Rust?", the customer typed "cash" - answering the
 * question before it about how they would pay - and the base saved it. The
 * confirmation card then read "For Patrice, at cash", and an associate would
 * have been sent to a door called cash.
 *
 * `looksLikeARequest` already catches somebody changing the subject, which is
 * why "I need another order" is no longer anybody's address. This catches the
 * other shape: a short answer that belongs to a DIFFERENT question in the same
 * checkout - how they are paying, yes or no, which service they wanted.
 *
 * ONLY WHERE IT IS THE WHOLE ANSWER. "Cash Street" is a street and "26 Yes
 * Lane" is a lot number, so this fires on the bare word and nothing longer.
 * A number is never blocked: a lot number is the commonest right answer there
 * is.
 *
 * AND THE SHOP'S OWN BUTTON WORDS ARE ON IT. Found the same way as the rest,
 * by running the thing: "Book it" typed while the street was still being
 * asked for went down as the address, and the card read "For Renata Gomes,
 * at Book it". These are words the shop puts in front of people itself -
 * Book it, Cancel, Change destination - so somebody answering the question
 * they expected rather than the one they got is not a rare accident, it is
 * a mistimed tap. In all four languages, because the buttons are.
 */
const NOT_A_DOOR =
  /^(?:cash|card|credit|debit|mmg|mobile\s*money|money|transfer|efectivo|tarjeta|dinheiro|cart[ãa]o|现金|\u5361)$|^(?:yes|yeah|yep|yes\s*please|ok|okay|sure|right|correct|fine|no|nope|s[íi]|sim|claro|是|好|对)$|^(?:taxi|cab|car|grocery|groceries|shopping|restaurant|food|parcel|package|other|menu)$|^(?:book\s*it|book|place\s*it|place\s*the\s*order|confirm|change\s*destination|change|cancel|reservar|confirmar|cancelar|cambiar\s*destino|hacer\s*el\s*pedido|mudar\s*destino|alterar\s*destino|\u4e0b\u5355|\u786e\u8ba4|\u53d6\u6d88|\u66f4\u6539\u76ee\u7684\u5730)$/iu;

export function cannotBeADoor(text: string): boolean {
  const said = text.trim().replace(/[.!,;:]+$/u, '');
  // A NUMBER IS NEVER BLOCKED. A lot number is the commonest right answer
  // there is, and this guard runs before everything below it.
  if (said === '' || /\d/.test(said)) return false;
  if (NOT_A_DOOR.test(said)) return true;
  // AND EVERY OTHER WORD THE SHOP SAYS, WITHOUT ANYBODY HAVING TO REMEMBER.
  //
  // The list above is hand-written, and a hand-written list of the shop's
  // own buttons is a list that goes stale the moment somebody adds a
  // button. MEASURED, the hour it happened: the order gate's button was
  // renamed from "Book it" to "Place order", and because the new words were
  // not on the list, a customer who typed them had "Place order" written
  // down as their street. The card read "For Anita Persaud, at Place order".
  //
  // The dictionary is built FROM the strings file at runtime - every short
  // thing the shop says, in all four languages - so a button added tomorrow
  // is covered the day it is written, by nobody.
  return isSomethingTheShopSays(said);
}

/**
 * Words that belong to a PLACE, wherever they stand in it.
 *
 * Any one of them and the answer is a place, not a person - so this list is
 * the brake on the test below, and it is deliberately long. "Public Road",
 * "Church Street", "New Amsterdam", "East Bank", "Lamaha Gardens": one word
 * each, and all of them stop a street being read as somebody's name.
 *
 * THE THINGS A LANDMARK IS MADE OF ARE ON IT TOO, and they had to be: the
 * question itself invites a landmark - "opposite the school, the third gate
 * after the church" - and measured without them, "blue gate", "green house",
 * "white fence", "big tree" and "the school" were every one of them read as
 * somebody's name. That would have been a new fault shipped in the course of
 * fixing an old one. Colours and sizes are here for the same reason: they
 * are how a door with no number gets described.
 */
const A_PLACE_WORD =
  /\b(?:street|st|road|rd|avenue|ave|lane|ln|drive|dr|highway|hwy|dam|scheme|garden|gardens|park|village|housing|field|fields|public|square|alley|bridge|market|mall|court|close|terrace|heights|hill|creek|bank|side|town|city|new|old|north|south|east|west|upper|lower|middle|front|back|cross|main|first|second|third|block|lot|corner|junction|turn|opposite|near|behind|next|beside|fourth|fifth|gate|gates|house|home|yard|shop|store|school|church|mosque|temple|hotel|bar|restaurant|station|hospital|clinic|office|building|flat|apartment|compound|fence|tree|well|pump|tank|roundabout|bend|stall|booth|kiosk|garage|workshop|depot|wharf|stelling|koker|bus|stop|stand|end|floor|door|gap|the|a|an|by|at|after|before|between|under|over|top|bottom|left|right|last|big|small|tall|short|red|blue|green|white|yellow|black|brown|pink|grey|gray|orange|purple|cream|gold|silver)\b/iu;

/**
 * AN ANSWER THAT READS LIKE A PERSON, WHERE A DOOR WAS ASKED FOR.
 *
 * FOUND BY WALKING THE WHOLE THING THROUGH AS A CUSTOMER. Asked for the
 * street at Campbellville, the customer typed "Anita Persaud" - their own
 * name, a question early. The base saved it as the door IN SILENCE, then
 * asked for the name as though nothing had been said. The confirmation card
 * read "For Anita Persaud, at Anita Persaud" and ORD-00066 was booked with a
 * person's name where its address should be. An associate would have been
 * sent to Campbellville with nothing to look for.
 *
 * `cannotBeADoor` already catches a one-word answer to a different question
 * in the same checkout - "cash", "yes", "taxi". This catches the other
 * shape, which is longer and looks like prose: two or three plain words that
 * name nobody's street.
 *
 * THE BOOKS GET THE LAST WORD. A street the base has never heard of is still
 * a street, so this only fires where the zone book, the landmark book AND
 * the street book have all never heard of it. A village with two plain words
 * in its name is a village, and stays one.
 *
 * Wrong, it costs a question. Right, it saves a delivery.
 */
export function looksLikeAPersonsName(text: string): boolean {
  const said = text.trim().replace(/[.!,;:]+$/u, '');
  if (said === '' || said.length > 40) return false;
  // A NUMBER IS NEVER A NAME. A lot number is the commonest right answer
  // this question gets, and the same rule guards every test beside this one.
  if (/\d/u.test(said)) return false;

  const words = said.split(/\s+/u);
  if (words.length < 2 || words.length > 3) return false;
  // Letters only, and each word long enough to be a word. An initial - "A
  // Persaud" - is left to the books rather than guessed at.
  if (!words.every((w) => /^[\p{L}][\p{L}'\u2019-]{1,}$/u.test(w))) return false;
  if (A_PLACE_WORD.test(said)) return false;

  // AND NOTHING THE SHOP ITSELF PUT IN FRONT OF THEM.
  //
  // A button title, a command, the name of a language: the customer is
  // handing back the shop's own word, not telling anybody who they are.
  // MEASURED: "Book it" was written down as a customer's name, and the
  // label "All kitchens" would have been the hour it was added - so the
  // list is gathered from the dictionary and not written out, and a label
  // added next month is covered by having been added.
  //
  // `cannotBeADoor` guards the question before this one, the street, and it
  // carries its own written list. This is the same fault at the next step:
  // a word the shop said is not an answer to anything.
  if (isSomethingTheShopSays(said)) return false;
  if (cannotBeADoor(said)) return false;

  // AND NOTHING THE BASE HAS EVER HEARD OF AS A PLACE.
  if (isAName(said)) return false;
  if (findZone(said).kind === 'found') return false;
  if (repo.streetAsFiled(said)) return false;
  if (repo.streetFromBareName(said)) return false;

  return true;
}

export function looksLikeARequest(text: string): boolean {
  const said = text.trim();
  if (said === '') return false;
  // A number is almost always a lot, a street number or a floor.
  if (/\d/.test(said)) return false;
  return said.includes('?') || REQUEST_OPENERS.test(said);
}
