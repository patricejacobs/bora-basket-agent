import { isOrderChoiceId, withOrderChoices, ORDER_PLACE, ORDER_EDIT, ORDER_ADDRESS }
  from './order-choices.ts';
import {
  asksForACar, endsNote, isAName, placeNamedAlone, readEnds, resolveEnd, resolveEnds,
  withoutNamedPlaces,
} from './taxi-ends.ts';
import {
  runAgent,
  friendlyErrorMessage,
  sanitizeGreeting,
  calmShouting,
  greetedFirst,
  SESSION_TTL_MS as CONVERSATION_TTL_MS,
} from './agent/run.ts';
import { detectLanguage, t, type Language } from './language.ts';
import { languageFor, outletListMessage, asksForTheKitchenList } from './services.ts';
import {
  isStaff,
  isDriver,
  handleStaffMessage,
  handleDriverMessage,
  handleOutletMessage,
} from './staff.ts';
import * as repo from './db/repo.ts';
import { orderInWords, putInCart } from './order-in-words.ts';
import { config } from './config.ts';
import { isSomethingTheShopSays } from './language.ts';
import {
  checkRange,
  formatCoordinates,
  formatDistance,
  locationNote,
  type LocationPin,
} from './location.ts';
import {
  parseServiceChoice,
  serviceMenuReply,
  namesOneService,
  serviceOpening,
  wantsServiceMenu,
} from './services.ts';
import { findZone, plain } from './zones.ts';
import { coordinatesSaid, tripPinsSaid } from './location.ts';
import { pinPageLink, browserMapKey } from './pin-page.ts';
import { endMeant, changingTheirMind } from './which-end.ts';
import { destAnswerFromButtonId } from './order-status.ts';
import {
  AISLE_BASKET,
  AISLE_CHECKOUT,
  AISLE_LEAVE,
  aislesMessage,
  basketPage,
  cannotCheckOutYet,
  doneShopping,
  wayOutButtons,
  isAisleId,
  withWayOut,
} from './aisles.ts';
import { settleDeliveryPlace, quoteDeliveryPlace, streetNamesElsewhere, accessRouteSaid,
  sizeWrittenDown,
} from './delivery-place.ts';
import { isSizeId, readSizeId, sizeInWords, sizeOf } from './parcel-size.ts';
import { WAIT_GO, WAIT_NO, offerTheRideOn } from './waiting-list.ts';
import { tidyPersonName } from './person-name.ts';
import {
  DEST_AGAIN,
  PICKUP_AGAIN,
  PICKUP_HERE,
  areaTap,
  askWhichArea,
  regionTap,
  placesByRegion,
  areaId,
} from './taxi-pickup.ts';
import {
  areasForLandmark,
  landmarkAsAName,
  nameForLandmark,
  placesOfTheFamily,
} from './landmark-memory.ts';
import { contactAtUplift } from './uplift-contacts.ts';
import {
  collectAsked, upliftPromptFor, asksToBook, bookedElsewhereNotice,
  UPLIFT_WINDOW_HOURS,
} from './outlet-uplift.ts';
import { sendText } from './channels/whatsapp-send.ts';
import { patronTaxiScan, pickupFor } from './patron-taxi.ts';
import { priceableEnd } from './taxi.ts';
import {
  openOutletFromWords, outletFromWords, scanMessage, scanThenMore, languageWayOut, menuLinkFor,
  inLanguage,
  asksForTheUsualAddress,
  hereScanPlace, hereButtonId, pointsScanned,
} from './outlet-qr.ts';
import { balanceLines, usualDelivery } from './rewards.ts';
import { didYouMean } from './did-you-mean.ts';
import { nearestPlace, straightKm } from './place-coords.ts';
import { pinTheNewAddress, tellDriverOfNewPickup } from './dispatch.ts';
import { doorCodeLine } from './notifications.ts';
import {
  ADDR_PIN,
  ADDR_SKIP,
  GATE_CANCEL,
  GATE_CHANGE,
  PIN_AGAIN,
  PIN_KEEP,
  STREET_AGAIN,
  askPlace,
  askStreet,
  endCheckout,
  isForTheKitchen,
  addKitchenNote,
  saveReceiverDoor,
  writeTheDoorDown,
  doorSaidWithThePlace,
  isCheckoutId,
  isGateId,
  nextAfter,
  priceGate,
  saysCancel,
  cancelCheckout,
  rememberTheWayIn,
  cannotBeADoor,
  looksLikeAPersonsName,
  looksLikeARequest,
  pinLooksWrong,
  placeTheOrder,
  saysSkip,
  streetLooksWrong,
  streetMoveTo,
} from './delivery-checkout.ts';
import { checkPin, noteQueried, timesQueried } from './pin-check.ts';
import {
  languageScreen,
  readLanguageId,
  readTypedLanguage,
  shouldAskLanguage,
  wantsLanguageScreen,
} from './language-choice.ts';
import { tellDriverOfNewDestination, tellDriverDestKept } from './dispatch.ts';
import { chasesAnOrder } from './chasing-an-order.ts';
import { placesTheyAskedAbout } from './coverage-note.ts';
import { timeAsked } from './delivery-time.ts';
import { typedTheButton } from './typed-button.ts';
import { saidYes } from './said-yes.ts';
import { saysUsualAddress, sayTheDoorBack } from './delivery-checkout.ts';
import { money } from './config.ts';
import {
  handleDropPick,
  readPick,
  describeTap,
  endPicker,
  handlePick,
  isPickerId,
  afterAnEndSettles,
  askTheSpotOf,
  endsKnown,
  endStillMissing,
  taxiMapAsk,
  nextStep,
  pickerAvailable,
  pinStillTrue,
  spotAsk,
  didYouMeanList,
} from './place-picker.ts';
import type { IncomingMessage, OutboundMessage } from './channels/types.ts';
import { MENU_PATH } from './menu-path.ts';

/**
 * Saves a shared pin and returns the note the agent reads in place of the
 * message, since a WhatsApp location carries no words of its own.
 *
 * Saving happens here rather than in a tool the model calls. The coordinates
 * arrive as structured data; routing them through a language model only
 * introduces the chance of a digit changing, and a digit in the fifth decimal
 * place is a different street.
 */
/**
 * Close enough to be the same place, for a trip's two ends.
 *
 * 150 metres is wider than a GPS fix wanders and narrower than any taxi
 * ride anybody books: nobody calls a car to go to the other side of the
 * same junction. Two pins inside it are one pin sent twice.
 */
const SAME_SPOT_KM = 0.15;

export function recordLocationPin(phone: string, pin: LocationPin): string {
  const saved = repo.saveLocationPin(phone, pin);
  // Saved either way, even when it falls outside the delivery area: it is still
  // where the customer is, staff may decide to make the trip, and a pin the
  // shop threw away is one the customer has to send again.
  const range = checkRange(saved, config.store.serviceArea);
  const how =
    range.state === 'unchecked' ? '' : ` — ${formatDistance(range.distanceKm)} away, ${range.state}`;
  console.log(
    `[location] ${phone} pinned ${formatCoordinates(saved)}${saved.label ? ` (${saved.label})` : ''}${how}`,
  );
  return locationNote(saved, range);
}

/**
 * Files a pin into the parcel being arranged, rather than onto the customer.
 *
 * Pickup first, destination second, which is the order a person describes a
 * journey in. The slot it filled is named back to the agent so it can read it
 * aloud — a parcel sent back where it came from because two pins were swapped
 * is a wasted trip nobody notices until the delivery associate arrives.
 */
export function recordParcelPin(phone: string, pin: LocationPin): string {
  const slot = repo.addParcelPin(phone, pin);
  const draft = repo.getParcelDraft(phone);

  console.log(`[parcel] ${phone} pinned ${slot} ${formatCoordinates(pin)}`);

  const which = slot === 'pickup' ? 'uplift point' : 'destination';
  const label = pin.label ? ` (${pin.label})` : '';
  const stillNeeded =
    draft.pickup && draft.destination
      ? 'Both pins are now on file.'
      : 'Still need the other one — ask for it with request_location.';

  return `[The customer shared a location pin. Saved as the parcel's ${which}${label}. ${stillNeeded} Read back which one you took it as, so a mix-up is caught now rather than by the delivery associate.]`;
}

/**
 * What a sent message looks like in the log.
 *
 * A map card and a "Send location" button have no prose of their own, so
 * logging `text` alone would record them as blank lines — and the message log
 * is how anyone later reconstructs what a customer was actually shown.
 */
function outboundLogBody(msg: OutboundMessage): string {
  if (msg.kind === 'location') {
    return `[pin sent] ${formatCoordinates(msg.pin)}${msg.text ? ` — ${msg.text}` : ''}`;
  }
  if (msg.kind === 'location_request') return `[send-location button] ${msg.text}`;
  if (msg.kind === 'list') return `[list: ${msg.button}] ${msg.text}`;
  return msg.text;
}

/**
 * Sends what the SHOP answered, and writes it into the agent's account.
 *
 * The second half is the point. A picker tap is answered here and returns
 * before the agent is ever called, so without this the agent's history skips
 * every one of those turns — and on the next turn it opens an empty
 * conversation, says good evening, and offers to settle a pickup the
 * passenger chose four taps ago. It is not confused; it is answering from
 * the only account it has.
 *
 * `said` is what the passenger actually saw themselves tap, not the row id:
 * "Zeelugt", not "pick:to:place:Zeelugt".
 */
/**
 * The passenger's answer to a destination their driver raised.
 *
 * Read off the button id, not its words: the titles are written in whichever
 * language they use, and "Acknowledged" in Portuguese is not a string this
 * file should be matching on.
 */
function destAnswer(text: string): { ok: boolean; said: string } | null {
  const tapped = destAnswerFromButtonId(text);
  if (!tapped) return null;
  return { ok: tapped.ok, said: tapped.ok ? 'Acknowledged' : 'No, as booked' };
}

const chr10 = String.fromCharCode(10);

function shopAnswered(
  msg: IncomingMessage,
  outbound: OutboundMessage[],
  said: string,
): OutboundMessage[] {
  const sending = withTheMapBeside(outbound, languageFor(msg.phone));
  for (const out of sending) repo.logMessage(msg.phone, 'out', msg.channel, outboundLogBody(out));
  repo.rememberExchange(msg.phone, said, sending.map(outboundLogBody).join(chr10));
  return sending;
}

/**
 * The map, put beside every ask for a delivery spot.
 *
 * HERE RATHER THAN AT THE ASKS, because the first attempt wired it to the
 * asks and missed the one that matters. There are four ways the shop
 * asks for a door and I found three of them: the map was offered to
 * somebody who had scanned a door code and to a customer an associate
 * had queried, and never once during an ordinary checkout, which is the
 * path almost every delivery travels. Patrice tested it and saw nothing.
 *
 * Every one of those asks goes out through here, so this is the only
 * place the rule can be stated once and be true.
 *
 * A SECOND MESSAGE, because WhatsApp's location request carries exactly
 * one button - its own, with a label Meta chooses. Two notifications for
 * one question is a real cost, paid because the map is the only way a
 * customer whose phone puts them on the wrong road can say "not there,
 * here".
 *
 * Only for the DOOR. A taxi pickup has its own offer beside the picker,
 * and a second one here would put two maps in front of one passenger.
 */
export function withTheMapBeside(outbound: OutboundMessage[], lang: Language): OutboundMessage[] {
  // EITHER WAY THE DOOR IS ASKED FOR. It was the location request
  // alone, which is the SPOT question - and that only comes after the
  // village has been named in words. So the map was never beside the
  // question it had to be beside for a pin to answer a delivery on its
  // own, which is what Patrice asked for.
  const asksTheDoor = outbound.some(
    (out) =>
      (out.kind === 'location_request' || out.kind === 'list') && out.side === 'drop',
  );
  if (!asksTheDoor) return outbound;
  // Never twice: a path that already offered it keeps its own.
  if (outbound.some((out) => out.kind === 'link_button')) return outbound;
  return [...outbound, ...deliveryPinOffer(lang)];
}

/**
 * Says the base's piece, then lets the agent carry on from the note.
 *
 * The shape was already here, inline, on the path a pin arrives by: send the
 * acknowledgement, hand `nextStep`'s note to the model, return both. Three
 * callers want it now, so it is one function rather than three copies of a
 * sequence that has error handling in it.
 */
/**
 * What the model says, said the way this shop says things.
 *
 * TWO ROADS REACH THE MODEL and only one of them used to come through here.
 * Reported from the live base with a screenshot: six messages into a taxi
 * booking, after the menu, the pickup, the destination and two read-backs,
 * the shop opened with *"Good evening — Farm to Beterverwagting, noted."*
 *
 * The model had been told plainly not to. `context.ts` puts "This
 * conversation is already under way: do NOT greet them, do not say good
 * morning or good evening" in front of it whenever the history is not empty,
 * and the history was two turns deep. It greeted anyway.
 *
 * That is why the guard exists, and the guard was fine. It simply was not on
 * this road. `handleIncoming` ran it; `thenTheAgent` — the path taken the
 * moment the BASE settles the last end and hands the agent the note — called
 * `runAgent` and returned what came back untouched. The same road also
 * skipped `calmShouting`, so a reply could arrive in capitals as well.
 *
 * A prompt is a request, not a guard. This file already says so about the
 * fare. The lesson it had not finished learning is that a guard only guards
 * the road it is standing on.
 */
function asTheShopSpeaks(
  phone: string,
  out: OutboundMessage[],
  stripGreeting: boolean,
): OutboundMessage[] {
  const known = repo.getCustomer(phone);
  return out.map((m) =>
    m.kind === 'text'
      ? {
          ...m,
          // And it is not to shout at them. Capitals on WhatsApp are not
          // emphasis, they are a raised voice — and the instructions this
          // agent reads are full of SHOUTED words, because that is how this
          // codebase emphasises things to a model. It writes in the register
          // it is spoken to. The customer's own name is spared, so somebody
          // called MOHAMED is not answered as mohamed.
          text: calmShouting(sanitizeGreeting(m.text, stripGreeting), [known.name ?? '']),
        }
      : m,
  );
}

/**
 * Adds the line that says how to change a language nobody chose.
 *
 * ON THE END OF THE LAST MESSAGE, not as one of its own: it is a footnote to
 * the welcome, and a bubble containing nothing but a footnote reads like the
 * shop talking to itself. Only where something was actually said.
 */
/**
 * The words somebody uses when they want the menu again, in all four.
 *
 * WHY THIS EXISTS: the page button is sent once per kitchen, because when it
 * was a bare link under every message it nagged - five messages, five copies
 * of the address. A reply button could have stayed on screen; a URL bubble
 * cannot, because it is a whole message of its own.
 *
 * So the one moment it is certainly wanted again is the moment somebody asks
 * for the menu. Asked, and the button is owed afresh.
 *
 * Only where it is the whole message. "Is the chowmein on the menu" is a
 * question for the agent, not a request for a page.
 */
const ASKS_FOR_THE_MENU =
  /^(?:menu|the menu|categories|categor[ií]as|carta|la carta|card[aá]pio|o card[aá]pio|men[uú]|\u83dc\u5355|\u770b\u83dc\u5355)[.!?]?$/iu;

export function asksForTheMenu(text: string | undefined): boolean {
  return ASKS_FOR_THE_MENU.test(String(text ?? '').trim());
}

/**
 * THE KITCHEN'S OWN ORDERING PAGE, ONCE THEY ARE IN A KITCHEN.
 *
 * A menu read out in a chat window is a menu you have to remember while you
 * type. The page is the same menu with the prices adding themselves up, and
 * it writes the order in exactly the words the base reads back - so the
 * moment somebody is standing in a restaurant, they are told where it is.
 *
 * APPENDED BY THE BASE, like the language footnote beside it and for the
 * same reason: a link the model is asked to include is a link it sometimes
 * reflows, sometimes shortens and once in a while invents. This one is
 * written by the same function that the route is named from, so the address
 * in the message is the address that answers.
 *
 * ONCE, and not during checkout. Said already in anything the shop has said
 * recently, it is not said again - and somebody who has reached the delivery
 * questions is past the point where a menu helps them.
 */
function withMenuLink(
  phone: string,
  out: OutboundMessage[],
  { cameWithAnOrder = false } = {},
): OutboundMessage[] {
  if (out.length === 0) return out;
  if (repo.checkoutStep(phone)) return out;

  const outlet = repo.getBrowsingOutlet(phone);
  if (!outlet) return out;
  const link = inLanguage(menuLinkFor(outlet) ?? '', languageFor(phone));
  if (!link) return out;

  // SAID ALREADY IS NOT SAID AGAIN.
  //
  // Written down rather than looked for in what was said: this line is
  // appended on the way OUT, after the message has been logged, so the log
  // never contains it and a search of the log is always false. Measured
  // exactly that way - the link rode under every message of a conversation,
  // which is the shop nagging. Kept per kitchen, so somebody who walks into
  // a different one is told where THAT menu is.
  if (repo.menuLinkGivenFor(phone) === outlet.id) return out;

  // THEY HAVE JUST COME FROM THE PAGE. The message the page writes is the
  // shop's own sentence with the order after it, so a welcome that answers
  // one is a welcome being sent to somebody who used the page thirty seconds
  // ago - and handing them the address they just tapped reads as the shop
  // not having noticed. Marked as given rather than skipped for this turn:
  // one turn later is the same oddity, a message further down. They know
  // where it is, and asking for the menu owes it again regardless.
  if (cameWithAnOrder) {
    repo.rememberMenuLinkGiven(phone, outlet.id);
    return out;
  }

  const last = out[out.length - 1]!;
  const text = String((last as { text?: string }).text ?? '');
  if (!text || text.includes(link)) return out;

  repo.rememberMenuLinkGiven(phone, outlet.id);
  const lang = (repo.customerLanguage(phone) as Language) ?? 'en';

  // THE WORD AND THE LINK, ON THE WORDS THEMSELVES.
  //
  // It was Meta's call-to-action button for a few hours - the link behind a
  // bar reading Menu - and this is plainer: the menu is named, the address
  // sits under it, and it rides on the message going out anyway rather than
  // arriving as a bubble of its own.
  //
  // WHATSAPP HAS NO HYPERLINKS. Bold, italic, strikethrough, monospace, and
  // that is the whole list - there is no way to hang a link on the word
  // *Menu* itself. What the client does do is make a URL it finds in the
  // text tappable, so the word names the thing and the address sits beside
  // it on its own line.
  //
  // Written by the base rather than asked of the model, because a link the
  // model is asked to include is a link it sometimes reflows, sometimes
  // shortens and once in a while invents.
  const line = t('order_page_body', lang, { link, nl: '\n' });

  // AND THE BAR TO TAP, BACK ALONGSIDE IT.
  //
  // BOTH, DELIBERATELY, AND THIS IS THE ONE THING HERE THAT IS NOT SETTLED.
  // Meta's own reference says a cta_url button opens the device's default
  // browser; Meta's in-app browser rollout says such links may open INSIDE
  // WhatsApp instead, and a vendor's testing puts the difference down to the
  // number's messaging tier, which Meta does not publish. Nobody gets to
  // choose, and it cannot be told from here: the page's whole job is to hand
  // an order BACK to WhatsApp through a wa.me link, so a page opened inside
  // WhatsApp is WhatsApp being sent into itself. Only a real tap on a real
  // phone settles it.
  //
  // So the address stays in the words where a plain tap is an ordinary
  // browser open, and the button goes beside it to be tried. One of these
  // comes out when that is known.
  return [
    ...out.slice(0, -1),
    { ...last, text: `${text}\n\n${line}` },
    {
      kind: 'link_button',
      text: t('order_page_tap', lang),
      label: t('order_page_button', lang),
      url: link,
    },
  ];
}

/**
 * The kitchens, and a button that opens the card of them all.
 *
 * THE ADDRESS IS IN THE WORDS AND THE BUTTON IS BESIDE IT, for the same
 * reason the menu offer carries both. A plain link in a message opens the
 * phone's real browser; the button opens WhatsApp's own browser, measured on
 * a real phone whatever Meta's notes say. That difference matters here more
 * than anywhere, because the card leads to a kitchen's menu, and a menu's
 * whole job is to hand an order BACK to WhatsApp through a wa.me link - so a
 * card opened inside WhatsApp is WhatsApp being sent into itself. Until a
 * real tap settles whether that works, the words are the path that is known
 * to work and the button is the one being tried.
 *
 * No public address, no button: an unconfigured address would print a tap
 * that goes nowhere, and the kitchens are still listed with their numbers,
 * so the shop takes orders either way.
 */
function kitchensOpening(phone: string, lang: Language): OutboundMessage[] {
  // A customer whose village is on file is offered the tick; everybody else
  // is not, because "deliver to my usual address" is a confusing thing to
  // show somebody who has never ordered. Only the ANSWER travels, never the
  // address itself.
  const knownBefore = repo.addressZone(phone) !== '';
  const listed: OutboundMessage = {
    kind: 'text',
    text: serviceOpening('restaurant', lang, knownBefore),
  };
  if (!config.publicBaseUrl) return [listed];
  return [
    listed,
    {
      kind: 'link_button',
      text: t('order_page_tap', lang),
      label: t('kitchens_page_button', lang),
      url: inLanguage(`${config.publicBaseUrl.replace(/\/+$/u, '')}${MENU_PATH}`, lang),
    },
  ];
}

/**
 * Every kitchen named and numbered, for somebody who asked to be told.
 *
 * The same message the opening used to be, button and all, so the road back
 * is the whole road and not a shortened copy of it.
 */
/**
 * The map, offered beside the place picker.
 *
 * A PLACE IS USUALLY ENOUGH AND THE MAP IS NOT THE FIRST ASK. Most people
 * are collected from somewhere the base already knows by name, and a map
 * put in front of that is a detour. This sits under the picker for the
 * ones where a name will not do it - a spot on a dam, a house the road
 * reaches from the next village, a pin that landed the wrong side of a
 * canal.
 *
 * NOT OFFERED UNTIL THERE IS A MAP TO OPEN. Without a browser key the
 * page can only apologise, and a button to an apology is worse than no
 * button: it spends a tap and teaches that our buttons go nowhere.
 */
export function mapPinOffer(lang: Language): OutboundMessage[] {
  // BOTH ENDS ON ONE PAGE, reached by one button.
  //
  // It was the pickup alone, and the obvious next move was a second map
  // beside the destination question. Patrice chose the simpler shape and
  // he is right: two maps in one booking is two notifications, two
  // pages and two chances to send the wrong end, and a passenger who
  // reaches for a map at all usually wants to point at both ends rather
  // than type one and point at the other.
  //
  // It also sidesteps a real trap. A lone destination pin is ambiguous
  // to the base - a single pin fills the pickup when none is held, so
  // somebody who NAMED their pickup and then marked a destination would
  // have had the car sent to where they were going. Two ends in one
  // message cannot be mistaken for one.
  // ONE COPY OF THE RULE. `taxiMapAsk` is where the taxi's map asks
  // live now - it opens the service and it asks for a missing end -
  // and this stays for an offer wanted beside somebody else's
  // question. The button goes alone, with no written address beside
  // it: Patrice tested it on a real phone and took the address out,
  // because a bare https://... in a bubble is noise to a customer.
  return taxiMapAsk('from', lang);
}

/**
 * The map, offered beside a request for the delivery spot.
 *
 * WHATSAPP CAN SEND A LOCATION BUT NOT CORRECT ONE, and that is worse at
 * a door than at a kerb. Somebody whose phone puts them on the main road
 * when they live up a dam can tap Send spot all day and send the same
 * wrong point; the rider stands at the roadside of a yard with six
 * houses in it and rings. The map is the only way that customer has of
 * saying "not there, here".
 *
 * A SECOND MESSAGE, because WhatsApp will not put a link button in the
 * same bubble as Send spot and Skip. That is a real cost - two
 * notifications for one question - and it buys the only correction
 * available, so it is paid here and nowhere else.
 *
 * Not offered without a map to open, for the reason the taxi one is not.
 */
export function deliveryPinOffer(lang: Language): OutboundMessage[] {
  const link = pinPageLink(config.publicBaseUrl, 'delivery');
  if (!link || browserMapKey() === '') return [];
  return [
    {
      kind: 'link_button',
      // NO RAW ADDRESS HERE EITHER. Same call as the taxi card, and the
      // same reason: a bare https://... in a bubble is noise, and the
      // button was measured working on a real phone.
      text: t('pin_on_map', lang),
      label: t('pin_send_drop', lang),
      url: link,
    },
  ];
}

function kitchensSpeltOut(phone: string, lang: Language): OutboundMessage[] {
  const knownBefore = repo.addressZone(phone) !== '';
  const listed: OutboundMessage = {
    kind: 'text',
    text: outletListMessage(lang, 'restaurant', knownBefore, true),
  };
  if (!config.publicBaseUrl) return [listed];
  return [
    listed,
    {
      kind: 'link_button',
      text: t('order_page_tap', lang),
      label: t('kitchens_page_button', lang),
      url: inLanguage(`${config.publicBaseUrl.replace(/\/+$/u, '')}${MENU_PATH}`, lang),
    },
  ];
}

function maybeOrderChoices(phone: string, out: OutboundMessage[]): OutboundMessage[] {
  // Not mid-checkout: the questions there have their own answers, and
  // "Place the order" under "what is the house number?" is an invitation to
  // skip the thing being asked for.
  if (repo.checkoutStep(phone)) return out;
  const shop = repo.getBrowsingOutlet(phone);
  if (!shop || shop.kind !== 'restaurant') return out;
  if (repo.getCart(phone).itemCount <= 0) return out;
  // No address on file means no address to change, and they are about to be
  // asked for one anyway.
  return withOrderChoices(out, languageFor(phone), repo.addressZone(phone) !== '');
}

function withLanguageWayOut(phone: string, out: OutboundMessage[]): OutboundMessage[] {
  const line = languageWayOut(phone);
  if (!line || out.length === 0) return out;
  const last = out[out.length - 1]!;
  const text = String((last as { text?: string }).text ?? '');
  if (!text || text.includes(line)) return out;
  // SAID, SO NOT SAID AGAIN. Now that this runs on the way out of every turn
  // rather than at one menu, the guess would otherwise be footnoted under
  // every message until they answered it.
  repo.clearLanguageAssumed(phone);
  return [...out.slice(0, -1), { ...last, text: `${text}

${line}` }];
}

async function thenTheAgent(
  msg: IncomingMessage,
  before: OutboundMessage[],
  note: string,
  /**
   * What to send if the agent cannot answer at all.
   *
   * Measured by the suite the moment a sentence started reaching the model: a
   * customer writing "whats up" with the model unreachable got "something went
   * wrong on our side", where before this they got the menu. A shop that
   * cannot reach its agent can still show somebody what it sells, and the
   * five numbered lines are the one answer this file can always give.
   */
  insteadOfAnError?: OutboundMessage[],
): Promise<OutboundMessage[]> {
  // Read BEFORE the agent runs, because running it writes the turn and would
  // make every conversation look as though it were already going. The same
  // line, for the same reason, as the one in `handleIncoming`.
  const underway = repo.loadHistory(msg.phone).history.length > 0;
  for (const out of before) repo.logMessage(msg.phone, 'out', msg.channel, outboundLogBody(out));
  const rest = await (async () => {
    try {
      // `msg.text` and not the note: the note is the BASE's words, written by
      // this file, and whether a greeting is welcome depends on whether the
      // CUSTOMER offered one. Somebody who writes "good evening, Farm to BV"
      // is greeted back on the first turn, note or no note.
      return asTheShopSpeaks(
        msg.phone,
        (await runAgent(msg.phone, note, msg.image)).outbound,
        underway && !greetedFirst(msg.text ?? ''),
      );
    } catch (err) {
      if (insteadOfAnError && insteadOfAnError.length > 0) {
        console.error('[agent] could not answer, falling back to what the base can say:', err);
        return insteadOfAnError;
      }
      return [{ kind: 'text', text: friendlyErrorMessage(err) } as OutboundMessage];
    }
  })();
  for (const out of rest) repo.logMessage(msg.phone, 'out', msg.channel, outboundLogBody(out));
  return [...before, ...rest];
}

/**
 * What the shop says once a TYPED place has settled an end.
 *
 * The exact spot if it is worth asking for - `askTheSpotOf` holds that rule
 * and the reasons - and otherwise the place read back and straight on with
 * the booking. Never silence: a place somebody typed is read back to them
 * either way, which is the one thing this shop does not leave to chance.
 */
async function afterSettling(
  msg: IncomingMessage,
  side: 'from' | 'to',
  place: string,
  lang: Language,
  said: string,
): Promise<OutboundMessage[]> {
  // WHAT FOLLOWS A SETTLED END IS NOT THIS FILE'S DECISION.
  //
  // `afterAnEndSettles` holds it, and it holds it for a TAPPED place as well
  // — this used to keep its own copy of "spot ask, or straight on to the
  // next question" and `handlePick` kept the other, and a typed pickup and a
  // tapped pickup were answered differently for it.
  //
  // THE READ-BACK GOES IN THE NEXT QUESTION, not above it in a bubble of
  // its own. "*Rose Hall* — got it." and "And where are you going?" are one
  // thought and were two messages, and the first of them cannot be answered.
  // That rule lives there now too, including the one case that breaks it on
  // purpose: the pickup pin ask reads the place back itself and goes out
  // ALONGSIDE the next question rather than above it, so both messages can
  // be answered and either one moves the booking.
  const step = afterAnEndSettles(msg.phone, side, place, lang);
  if (step.kind === 'reply') return shopAnswered(msg, step.outbound, said);
  // And where there is no next question - both ends settled - the lead is in
  // the NOTE, as the line the model is told to open with. `before` is the
  // shop's own message where there is one, which today is only the pickup
  // pin ask.
  return thenTheAgent(msg, step.before ?? [], step.note);
}

/**
 * A parcel sticker's place, written down where an uplift point lives.
 *
 * IT HAS TO BE WRITTEN DOWN rather than left in the message for the model to
 * notice. Measured against the live model: "Parcel to send from Stabroek
 * Market, please." - the exact sentence /r/PARCEL/stabroek-market writes -
 * was answered with "I need two sets of details: who it comes from, and who
 * it goes to. Start with the sender?" The customer had said where the parcel
 * was, by scanning a sticker on the wall there, and was asked for it again.
 * Reading the sentence correctly was not enough: the taxi code works because
 * the taxi flow reads the ends itself, and nothing read them for a parcel.
 *
 * THE SENDER'S ADDRESS, which is where an uplift point lives — and never the
 * draft's `zone`. A parcel is priced from both ends and that field is the
 * DESTINATION; `delivery-checkout.ts` reads it as `going`. A pickup written
 * there would price the job as a delivery to the place the parcel is sitting
 * in.
 *
 * A NAMED RULE AND NOT FOUR LINES INSIDE THE HANDLER, so the suite can
 * measure it without running an agent turn. Written inline first, it could
 * only be reached through `handleIncoming`, which for a parcel scan goes
 * on to the model — and the suite, which must never call one, went from
 * about a minute to over ten.
 */
export function noteParcelUplift(phone: string, said: string): string | null {
  const named = readEnds(said).from;
  const end = named ? resolveEnd(named) : null;
  if (!end || end.kind !== 'settled') return null;

  // Only where nothing is there yet, so a sender's address they have
  // actually typed is never overwritten by a sticker.
  const had = repo.getParcelDraft(phone).sender;
  if (had.address) return null;

  // IN THEIR OWN WORDS WHERE THOSE WORDS ARE A PLACE. `end.place` is the
  // tariff BAND, and a band is not an address: the sticker on the wall of
  // Stabroek Market said "Stabroek Market" and the shop wrote down
  // "Stabroek", a district a mile across. What they said is always a name
  // the books hold for a printed code, because the place it carries is read
  // back out of those books. A misspelling falls back to the tariff's
  // spelling, which is the one worth keeping.
  const written = isAName(end.said) ? end.said : end.place;

  // AND WHO IT IS FROM, where the code is printed at a business.
  //
  // `sender_name` is a REQUIRED field of `create_parcel_job`, so a blank one
  // is a question — and the question is "who is sending it?" asked of
  // somebody standing inside the shop whose name is on the sticker they just
  // scanned. The address alone stopped the shop asking WHERE the parcel was
  // and left it asking WHOSE it was, which is the same fault one field along.
  //
  // THE BOOK'S OWN SPELLING AND ONLY FOR A NAME IT HOLDS. A village is where
  // a parcel is, never who it is from: a card reading "Uplift from:
  // Beterverwagting" names nobody to ask for. Measured over the 1,669 places
  // a code can be printed for, that is 1,229 businesses named and 440
  // villages left blank for the model to ask about, with no overlap.
  //
  // Not the phone, which the book has not got. The associate still needs a
  // number to ring at the pickup and the model still asks for it — one
  // question instead of three.
  const business = nameForLandmark(written);

  // AND WHO TO ASK FOR THERE, where the shop has written that down itself.
  //
  // The landmark book can name the building and never the person in it, and
  // it never will: `npm run streets` writes it from OpenStreetMap. So the
  // one thing left unanswered by the business's own name - a number to ring
  // at the pickup, which `create_parcel_job` requires - comes out of
  // data/uplift-contacts.csv, the shop's own note of who hands parcels over
  // at the places it has stuck a code on.
  //
  // THE PERSON BEATS THE BUILDING where there is one. "Uplift from: Frank
  // Sage" with the market on the line beneath it is what an associate can
  // act on at a gate; "Uplift from: Stabroek Market" is a place he is
  // already standing in.
  const contact = contactAtUplift(written);
  const whose = contact?.who || business;

  repo.saveParcelParty(phone, 'sender', {
    address: written,
    // Same rule as the address above, for the same reason: what they typed
    // is theirs. `saveParcelParty` keeps what is there when a field is left
    // out, so leaving it out is the whole guard.
    ...(whose && !had.name ? { name: whose } : {}),
    ...(contact?.phone && !had.phone ? { phone: contact.phone } : {}),
  });
  return written;
}

/**
 * Words enough to be a sentence, rather than an answer to a menu.
 *
 * Two words or a question mark. A bare "2", a tap or an emoji is an answer to
 * the menu and needs nothing explained to it; "where is my order" is somebody
 * talking, and answering that with the same five lines again is how a shop
 * looks like it has stopped reading.
 */
/**
 * What the base tells the agent about somebody who is TALKING to the shop.
 *
 * Out here where a check can read it, because the one thing that went wrong
 * with it could not be seen from any reply: the agent runner is handed this
 * note AS the customer's turn - phone, note, image - so everything it knows
 * what was said is whatever this says. A note that told it to "answer what
 * they actually said" without repeating the words sent it in blind - and
 * "do you all sell Red Bull?", "can you repeat my last order" and "how many
 * points do i have?" all came back as a cheerful offer to help with
 * something. Three working tools, never called, because the model was never
 * told there was a question.
 */
export function noteForSomebodyTalking(
  text: string,
  toldAlready: boolean,
  known: string | null,
): string {
  return (
    `They wrote, in their own words: "${text}"\n\n` +
    'They have not said which service they want yet, and what they sent is not a number ' +
    'or a tap - it is them talking. Answer what they actually said, in their own ' +
    'language, the way anybody at a counter would. ' +
    'THEN DO THE JOB, do not just chat: if what they said points at a service, start ' +
    'it with switch_service and carry on - food, groceries, a parcel or a car. ' +
    // EVERY QUESTION THE BASE CAN ANSWER, and it can answer more than stock.
    'IF THEY ASKED SOMETHING THE BASE CAN LOOK UP, LOOK IT UP BEFORE YOU ANSWER - what ' +
    'we sell with search_products, where we go with delivery_zone or taxi_fare, their ' +
    'own orders with list_recent_orders or order_details, their points with ' +
    'reward_points, their last order with repeat_last_order. Answer from what the tool ' +
    'says, including a plain no. Never answer a question with the delivery hours: that ' +
    'line is not an answer to anything, it goes in once at most, and never in place of ' +
    'the thing they actually asked. ' +
    'Greet them only if they greeted you, and never repeat the delivery-hours ' +
    'line in two replies running. ' +
    (toldAlready
      ? 'They have already seen what the shop does, so do NOT recite the services at ' +
        'them again - it reads as a machine. Just answer them and ask what they are after.'
      : 'Say briefly what the shop can do - a car, grocery shopping, food from a ' +
        'restaurant, sending a parcel, or anything else - and ask which they want IN ' +
        'WORDS. Do not number them: the base numbers that menu and sends it if asked.') +
    (known
      ? ` AND THE BASE HOLDS THE ANSWER TO WHAT THEY ASKED: ${known} Tell them that, ` +
        'with the figure, before anything else.'
      : '')
  );
}

export function isASentence(text: string): boolean {
  const said = String(text ?? '').trim();
  if (said === '') return false;
  if (/[?\uff1f]/u.test(said)) return true;

  // A LANGUAGE WITHOUT SPACES STILL WRITES SENTENCES. Counting words by the
  // gaps between them read 你好，还在吗 - "hello, are you still there" - as one
  // word, so a Chinese customer talking to the shop was handed the menu while
  // everybody else got an answer. The same ASCII blindness as the word edges,
  // in code written the day after that one was fixed.
  if ((said.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu) ?? []).length >= 2) {
    return true;
  }

  return said.split(/\s+/u).filter((w) => /\p{L}/u.test(w)).length >= 2;
}

/**
 * A message whose words are the title of a button on this customer's screen,
 * turned into the tap it stands for.
 *
 * The order was built, priced and read back, the gate went up with *Book it*
 * on it, and the customer typed "Book it". The base compared those words with
 * the button's payload, found no match, and put the same card up again - and
 * again. A finished order, a customer saying yes in the shop's own words, and
 * no way through. People type what they can see.
 *
 * Only when the words are the WHOLE message: "I want to check out my beans"
 * is a sentence for the agent.
 */
function asTypedTap(msg: IncomingMessage): IncomingMessage {
  const said = String(msg.text ?? '');
  if (said.trim() === '') return msg;
  const id = typedTheButton(said, repo.buttonsShown(msg.phone));
  if (id === null || id === said.trim()) return msg;
  console.warn(`[typed] ${msg.phone} typed "${said.trim().slice(0, 40)}" -> ${id}`);
  return { ...msg, text: id };
}

/** Serialises per-customer work so two fast messages can't race on the same cart. */
const inFlight = new Map<string, Promise<OutboundMessage[]>>();

/**
 * The single entry point every channel shares: log the inbound message, run the
 * agent, log what goes back. Never throws — failures become a customer-safe reply.
 */
export function handleIncoming(msg: IncomingMessage): Promise<OutboundMessage[]> {
  const previous = inFlight.get(msg.phone) ?? Promise.resolve<OutboundMessage[]>([]);
  const next = previous
    .catch(() => [])
    // ASKED FOR THE MENU, OWED THE BUTTON AGAIN. Cleared before the turn is
    // handled, so the page button rides out with the menu it belongs to
    // rather than one message behind it.
    .then(() => {
      if (asksForTheMenu(msg.text)) repo.rememberMenuLinkGiven(msg.phone, 0);
    })
    // THE WORDS ON A BUTTON ARE AN ANSWER. Read here, at the one door every
    // channel comes through, rather than at the three places that happen to
    // send a *Book it* - a customer who types what they can see is answering
    // every button in the base, not just that one.
    .then(() => processMessage(asTypedTap(msg)))
    // THE KITCHEN'S PAGE FIRST, then the language footnote, so the two read
    // in that order under the welcome and the footnote stays last.
    .then((out) =>
      withMenuLink(msg.phone, out, {
        cameWithAnOrder: scanThenMore(String(msg.text ?? '')) !== null,
      }),
    )
    // THE FOOTNOTE GOES ON WHATEVER CAME BACK, wherever in the handler it was
    // decided. It used to be appended at the one place that opened a shop's
    // menu, so a taxi or parcel scan - whose language is guessed from the
    // sticker's own words just as much - was given a guess and no way out of
    // it. One exit, one place to say it, and no path that can forget.
    // THE THREE CHOICES BELONG TO AN OPEN BASKET, not to the one message
    // that opened it. Attached in the branch that answers a menu-page order,
    // they vanished the moment anything else was said: somebody who tapped
    // *Edit the order*, took a chowmein off and was shown the new total had
    // no buttons left to press. Here every reply that finds food in the cart
    // and no checkout underway carries them, and a reply that brought its
    // own buttons is left alone.
    .then((out) => maybeOrderChoices(msg.phone, out))
    .then((out) => withLanguageWayOut(msg.phone, out))
    // And what is on their screen now, so the next message can be read
    // against it. Written after the footnote, so the buttons remembered are
    // the buttons actually sent.
    .then((out) => {
      for (const m of out) {
        if ('buttons' in m && Array.isArray(m.buttons)) repo.rememberButtons(msg.phone, m.buttons);
      }
      return out;
    })
    .then((out) => {
      // A customer is NEVER left with nothing.
      //
      // Silence is the worst answer the shop can give: it looks like a
      // business that has stopped reading, and the customer's next move is
      // to stop writing. Two taps could already produce it, and the
      // handler is long enough that a third will be added one day by
      // somebody who did not think about this case.
      //
      // Logged loudly as well as answered, with what they sent, because a
      // turn that produced nothing is a fault to be found rather than a
      // thing to be papered over.
      if (out.length > 0) return out;
      console.error(
        `[conversation] ${msg.phone} got NO reply to ` +
          `${msg.location ? '[pin]' : msg.image ? '[photo]' : JSON.stringify(msg.text)}`,
      );
      const sorry: OutboundMessage = { kind: 'text', text: t('lost_thread', languageFor(msg.phone)) };
      repo.logMessage(msg.phone, 'out', msg.channel, outboundLogBody(sorry));
      return [sorry];
    });
  inFlight.set(msg.phone, next);
  void next.finally(() => {
    if (inFlight.get(msg.phone) === next) inFlight.delete(msg.phone);
  });
  return next;
}

/**
 * What somebody who has only four digits is owed, in one message.
 *
 * Written here rather than left to the model, because every line of it is a
 * fact the base holds and the model would have to be told: the order number,
 * the figure at the door, what the code is for, and whether anybody is
 * carrying it yet. The base resolves; the model words what needs wording.
 *
 * The code's own sentence comes from `doorCodeLine`, which is the one place
 * that knows the DIRECTION of it — the customer reads these digits out at
 * the door and the associate types what they hear. Saying it the other way
 * round, as a draft of the restaurant's own block briefly did, invites
 * somebody to hand over money to whoever says four digits first.
 */
/**
 * The question a place-only sticker asks, and the two taps that answer it.
 *
 * READ BACK FIRST. They said where they were by scanning; the reply says it
 * in words before asking anything, so nobody is asked what they have already
 * told the shop - and so a sticker on the wrong wall is caught by the person
 * holding the phone rather than by a driver sent to the wrong village.
 *
 * THE PLACE RIDES IN THE BUTTON IDS, because nothing is written down yet.
 * There is nothing to write: until they tap, the shop does not know whether
 * this place is a pickup or a destination, and those are different slots.
 */
function whereTheyAre(place: string, lang: Language): OutboundMessage[] {
  return [
    {
      kind: 'buttons',
      text: [t('here_at', lang, { place }), '', t('here_which', lang)].join(chr10),
      buttons: [
        { id: hereButtonId('taxi', place), title: t('here_taxi_btn', lang) },
        { id: hereButtonId('delivery', place), title: t('here_delivery_btn', lang) },
      ],
    },
  ];
}

function orderTheyHold(
  order: repo.OrderRecord,
  lang: Language,
  /**
   * WHO IS READING IT, which is not always who the order is about.
   *
   * The balance printed here has to be the reader's own. Taken off the order
   * instead, it would show a woman at the door the balance of whoever bought
   * the thing being delivered to her.
   */
  reader = '',
): string {
  const from = order.outlet?.name?.trim();
  const lines = [
    from ? `✅ *${order.orderNo}* — your order from ${from}.` : `✅ *${order.orderNo}*.`,
  ];

  // At the door only when it is genuinely collected there. An order already
  // paid for must not be asked for again.
  if (/^cash/.test(order.paymentMethod) && order.total > 0) {
    lines.push(
      '',
      order.subtotal > 0 && order.deliveryFee > 0
        ? `*${money(order.total)}* at the door — ${money(order.subtotal)} for the food and ${money(order.deliveryFee)} delivery.`
        : `*${money(order.total)}* at the door.`,
    );
  }

  // WHO IS BRINGING IT, WHICH THIS DID NOT SAY.
  //
  // "On the way to you now" and nothing else: not the name of the person who
  // will be at the gate, not what they are driving. A customer waiting on a
  // telephoned-in order has no other way to find either out, since the only
  // other party they can ask is the restaurant.
  //
  // The NUMBER is deliberately not here. Giving every customer an
  // associate's personal mobile for ever is a different decision, and a name
  // and a vehicle answer the question at the gate without making it.
  //
  // And three states, not two. A job somebody has accepted but not yet
  // collected used to read "looking for somebody to bring it now", which is
  // untrue of a job already assigned, and reads to a waiting customer as
  // though nothing has happened.
  const bringing = [order.driverName, order.driverVehicle].filter(Boolean).join(' · ');
  lines.push(
    '',
    order.status === 'on_the_way'
      ? bringing
        ? `On the way to you now — ${bringing}.`
        : 'On the way to you now.'
      : order.driverPhone
        ? `${order.driverName || 'A delivery associate'} is collecting it now` +
          `${order.driverVehicle ? ` — ${order.driverVehicle}` : ''}.`
        : 'Looking for somebody to bring it now.',
  );

  if (order.address?.trim()) {
    lines.push('', `I have the address as *${order.address.trim()}*.`);
  }

  // AND WHAT SHE HAS EARNED, where she has earned anything.
  //
  // The sticker on the bag tells her the scheme exists, once. After that this
  // is the only message that ever reaches her - the base may not write to a
  // customer who has not written to it first - so a balance with nowhere to
  // be said is a balance she never learns she has.
  //
  // ONLY WHERE THERE IS SOMETHING. "You have 0 points" to somebody who has
  // never heard of the scheme is a question rather than news, and the sticker
  // is what answers it. Said in this shop's own balance wording, so it is
  // translated and reads the same as every other balance here.
  //
  // BEFORE the code, not after: the four digits she reads out at the door are
  // the thing she has to do, and the last line on the screen should be that.
  const forThem = reader.replace(/[^0-9]/g, '');
  const points = forThem ? repo.pointsBalance(forThem) : 0;
  if (points > 0) {
    const said = balanceLines(points, lang, usualDelivery(forThem))[0];
    if (said) lines.push('', `⭐ ${said}`);
  }

  // The reader IS the one at the door, so the code's sentence is theirs
  // rather than a buyer's. Without this, somebody who wrote in with her own
  // code was told to give it to herself.
  return lines.join(chr10) + doorCodeLine(order, lang, true);
}

async function processMessage(incoming: IncomingMessage): Promise<OutboundMessage[]> {
  // A PIN WRITTEN OUT IS STILL A PIN.
  //
  // The map page cannot send a WhatsApp location; what it can do is open
  // WhatsApp with the coordinates written out for the customer to send.
  // Turned into a real pin here, BEFORE anything reads the message, so
  // every handler that already knows what to do with one - either taxi
  // end, a delivery door, an associate standing at a gate - works
  // unchanged. A second road beside the old one is a second road to keep
  // right.
  //
  // The words are kept as they were. The log should show what was sent.
  const written = !incoming.location && incoming.text ? coordinatesSaid(incoming.text) : null;
  const msg: IncomingMessage = written
    // NO LABEL. A WhatsApp pin can carry a place name the sender's phone
    // put on it; this one carries nothing but the two numbers, and saying
    // otherwise would invent a name nobody typed.
    ? { ...incoming, location: { ...written, label: '' } }
    : incoming;

  const logBody = msg.location
    ? `[pin] ${formatCoordinates(msg.location)}${msg.location.label ? ` ${msg.location.label}` : ''}`
    : msg.image
      ? `[photo] ${msg.text}`
      : msg.text;
  repo.logMessage(msg.phone, 'in', msg.channel, logBody);

  /**
   * The shop's own messages, to go out AHEAD of whatever the model writes.
   *
   * Only one thing fills it: the taxi pickup pin ask, when the pickup is the
   * end that settled last and so the turn belongs to the model. A base
   * message cannot be folded into the model's reply and the model cannot
   * send a location request, so it rides beside it. `thenTheAgent` has had
   * the same `before` parameter all along for the same reason; this is the
   * road that does not go through it.
   */
  const beforeTheAgent: OutboundMessage[] = [];

  // What language this customer writes in, noticed from what they wrote.
  //
  // Only ever set, never cleared: "ok" and a thumbs up give nothing away,
  // and a one-word reply must not reset somebody who has been writing
  // Portuguese all along. Done before anything replies, so even the welcome
  // comes back in their language.
  // And never once they have said which. A guess must not overrule a
  // statement: somebody who tapped *Português* and then writes "hello?" has
  // not changed their mind, and used to be flipped to English for it. The
  // way out of a wrong choice is asking for the screen again by name, which
  // is further down. This also guards the replay below — a parked message
  // would otherwise undo the very choice that released it.
  const spoken = repo.languageChosen(msg.phone) ? null : detectLanguage(msg.text);
  if (spoken && repo.customerLanguage(msg.phone) !== spoken) {
    repo.getCustomer(msg.phone);
    repo.setCustomerLanguage(msg.phone, spoken);
  }

  // Staff, delivery associates and kitchens all share the shop number, and none of them get
  // the shopping agent — a dispatcher clearing twenty orders wants the same
  // words to do the same thing every time, instantly and at no cost per message.
  //
  // Checked in this order on purpose. Staff first, so someone who is both staff
  // and a delivery associate keeps the full queue; then delivery associates; then outlets, which are
  // recognised by their own number rather than by configuration.
  const operator = isStaff(msg.phone)
    ? // Staff get the image and the pin too. A photo from a staff number is a
      // menu being onboarded, and a pin is where a delivery associate collects — neither has
      // any meaning in the dispatch queue, so there is nothing to disambiguate.
      () => handleStaffMessage(msg.text, msg.phone, msg.image, msg.location)
    : isDriver(msg.phone)
      ? () => handleDriverMessage(msg.text, msg.phone, msg.location)
      : (() => {
          const outlet = repo.outletByWhatsapp(msg.phone);
          return outlet ? () => handleOutletMessage(outlet, msg.text, msg.image) : null;
        })();

  if (operator) {
    const operatorReply = await operator();
    for (const out of operatorReply) {
      repo.logMessage(msg.phone, 'out', msg.channel, outboundLogBody(out));
    }
    return operatorReply;
  }

  // Record the WhatsApp profile name, but do not treat it as the customer's
  // name. It is frequently a nickname, a business, or the relative whose phone
  // this is — and deliveries go to a person.
  if (msg.profileName) repo.setProfileName(msg.phone, msg.profileName);

  let text = msg.text.trim();

  /* ------------------------------------------------------------ language */

  // Before everything. A customer who cannot read the question cannot answer
  // it, so the first screen is the same three greetings in three languages
  // and three buttons — and until one is tapped there is nothing else worth
  // sending them, the service menu least of all.
  {
    const tapped = readLanguageId(text);
    if (tapped) {
      repo.chooseLanguage(msg.phone, tapped);
      const parked = repo.takeParkedMessage(msg.phone);
      // What they said before the screen went up, now that an answer can be
      // written in their own language. Replayed through the whole pipeline
      // rather than handled here, so it reaches whatever would have answered
      // it had the screen never been in the way.
      //
      // Taken as it is read, so this happens exactly once: a message that
      // could re-park itself would answer itself for ever.
      if (parked) return await processMessage({ ...msg, text: parked });
      // Nothing to replay, so the menu, in what they just picked. The tap is
      // an answer, not a conversation, so nothing goes to the model.
      return shopAnswered(msg, serviceMenuReply(msg.phone), text);
    }

    // A SCAN IS NOT A STRANGER WALKING IN. Somebody who scanned the code on a
    // restaurant's counter has already said what they want, in words, and the
    // first thing they met was a language screen carrying a DIFFERENT
    // company's name. They came to look at food. So the language is taken
    // from the message itself - which the detector above has already read -
    // and the screen does not go up at all; the welcome that follows is the
    // restaurant's own, and carries the one line that gets them out of a
    // wrong guess.
    //
    // EVERY CODE, NOT JUST A SHOP'S. This was keyed on naming an outlet, and
    // measured that way it let the restaurant and grocery codes through and
    // stopped the taxi and parcel ones dead at the screen - a passenger
    // standing in the road who had already said "Taxi from Stabroek Market"
    // was asked to pick a language before anything else. `scanMessage` knows
    // a printed code's own words whatever service they ask for.
    if (
      !repo.languageChosen(msg.phone) &&
      text &&
      !msg.location &&
      // AND FOUR DIGITS FROM THE NUMBER AN ORDER IS GOING TO, for the same
      // reason: somebody holding a code is not a stranger walking in, and a
      // language screen between them and their own order is the screen doing
      // the opposite of its job.
      (outletFromWords(text) ||
        scanMessage(text) ||
        // AND A SCAN WITH THE ORDER ON IT. Without this line the whole
        // skip collapses the moment somebody adds four words to the
        // sentence their sticker wrote - measured, twice, on fresh
        // numbers: the language screen and nothing else.
        scanThenMore(text) !== null ||
        repo.orderByDoorCode(msg.phone, text))
    ) {
      repo.chooseLanguage(msg.phone, spoken ?? repo.customerLanguage(msg.phone) as Language ?? 'en');
      repo.markLanguageAssumed(msg.phone);
    }

    // FOUR DIGITS, FROM SOMEBODY THE BASE COULD NOT HAVE WRITTEN TO FIRST.
    //
    // A restaurant that takes an order on its own telephone sends the base
    // one line and forwards the base's answer to the customer. That answer
    // carries the delivery code — and until this, the code was the ONLY
    // thing the customer had. They could not ask where the food was, or
    // correct the address the kitchen typed, or say which gate: WhatsApp
    // refuses a business-initiated message to a number that has never
    // written in, so the base could not open the conversation either.
    //
    // Four digits, typed into WhatsApp by the customer, is a message the
    // CUSTOMER initiated. It is free, it needs no template and no approval,
    // and it opens the twenty-four hours in which the base may answer. The
    // code was already in their hands. It was simply not a door.
    //
    // THE DIGITS ARE NOT THE PROOF — see `orderByDoorCode`. Four digits are
    // guessable, which is why a wrong one tells an associate nothing about
    // anybody else's order. The number is the proof: this answers only for
    // an order already addressed to the phone it came from.
    //
    // AND IT TAKES A MEANING FROM NOBODY, which is the part worth gating
    // rather than asserting. Only when this conversation is not in the
    // middle of anything: no service chosen, nothing in the cart. Somebody
    // halfway through an order has their own meanings for numbers — an
    // aisle, a quantity, an order they are asking after — and a live
    // delivery code of their own would otherwise jump the queue.
    //
    // NOT gated on the language question, which was the first draft and was
    // wrong: a customer who ordered from the restaurant last week HAS a
    // language on file and no open window at all, so they are exactly the
    // person this is for, arriving for the second time.
    // AND "IDLE" IS ABOUT A SHOP IN PROGRESS, NOT A BASKET LEFT LYING.
    //
    // This was "no service chosen and nothing in the cart", and measured on a
    // real number it shut the door completely: she had nine items added weeks
    // earlier, so her own code - the only way in she has ever been given -
    // returned the welcome menu. "1. Taxi 2. Grocery shopping..." to somebody
    // asking where the food she is waiting for has got to.
    //
    // A basket nobody has touched in an hour is not a conversation in the
    // middle of anything. What still gives way to a shop in progress is a
    // basket being added to right now, which is the case the gate was written
    // for: an aisle, a quantity, a number that means something else to
    // somebody mid-order. The digits still have to match an unsettled order
    // addressed to the number they came from.
    const recent = (at: Date | null): boolean =>
      at !== null && Date.now() - at.getTime() < 60 * 60_000;
    const shopping = recent(repo.cartTouchedAt(msg.phone)) || recent(repo.serviceChosenAt(msg.phone));
    const idle = !shopping;
    const holding = idle && text && !msg.location ? repo.orderByDoorCode(msg.phone, text) : null;
    if (holding) {
      const lang = languageFor(msg.phone);
      const out: OutboundMessage[] = [
        // Her own number, so the balance shown is hers and not the buyer's.
        { kind: 'text', text: orderTheyHold(holding, lang, msg.phone) },
      ];
      // Exactly where, not merely which road. The kitchen typed one line off
      // a telephone call and it is the roughest address in the shop; this is
      // the first moment there has been anybody to ask. Tapped, never typed.
      if (!holding.location) {
        // AND THE ASKING IS WRITTEN DOWN, which it was not.
        //
        // The base asked her for her exact spot, she tapped it, and the pin
        // was answered with the service menu and "pick a number first and
        // then send that again" - the one thing it had asked her for, thrown
        // away, because nothing recorded WHICH order the pin would be for and
        // a pin with no owner belongs to no conversation.
        //
        // The debt is all that was missing: with it, her tap runs through the
        // same block an associate's own request uses, so the pin lands on the
        // order, meets the check that it is in the village the trip was
        // priced for, and is sent to whoever is carrying it. Measured in the
        // test run of 15 December, on a job whose card read "NO PIN FOR THE
        // DOOR - ring before you set off" while she was holding the answer.
        repo.wantPinFor(msg.phone, holding.orderNo);
        out.push({ kind: 'location_request', text: t('spot_prompt_to', lang), side: 'drop' });
      }
      return shopAnswered(msg, out, text);
    }

    // A PATRON WHO HAS FINISHED EATING AND WANTS A CAR.
    //
    // The code on the table does one thing, and this is the whole of it. No
    // question, no second tap - a diner pushing back their chair wants a
    // car, and the Delivery tap that used to sit beside it was a door into
    // the kitchen's own booking form, where whoever types the line sets the
    // MEAL price.
    //
    // MEASURED BEFORE THIS WAS WRITTEN, over the one restaurant on file:
    // the taxi sticker that could already be printed wrote "Taxi from A
    // Taste of Guyana Roti Shop & Bakery, please." and priced NOWHERE - to
    // Kitty, to Beterverwagting and to Diamond, all three `unknown` - so a
    // patron standing inside the restaurant was asked which area they were
    // in. The sentence this reads was not recognised as a scan at all and
    // met the language screen. See `src/patron-taxi.ts`.
    //
    // THE PIN IS WHY ANY OF IT WORKS, AND IT IS NOT IN THE SENTENCE. The
    // restaurant's NAME places nothing in any book; the coordinates in the
    // printed square settle to Alberttown, 0.39 km away, and price every trip
    // the tariff prices. The sentence carries only the name - a patron should
    // not be sending a number neither end needs to read - so the pin is
    // recovered here, out of the shop's own book. `pickupFor` holds that.
    const leaving = text && !msg.location ? patronTaxiScan(text) : null;
    if (leaving) {
      const lang = languageFor(msg.phone);
      const settled = pickupFor(leaving.place);

      // THE SERVICE FIRST, AND THE ORDER IS NOT A STYLE CHOICE. `setService`
      // clears the pin draft on a real change - deliberately, because "what
      // they were doing before does not furnish what they are doing now" -
      // so pinning before it wipes the pin. Measured in this exact branch:
      // the pickup read back `null` and the patron would have been asked for
      // their location by a shop that was already holding it.
      repo.setService(msg.phone, 'taxi');

      // THE DOOR, WHERE THE SHOP HAS ONE WRITTEN DOWN, and filing it answers
      // the pickup-spot question before it is asked. `askTheSpotOf` reads
      // exactly this and goes quiet when a pickup is already pinned - which
      // is right, and is better than a new flag: a patron at a restaurant on
      // file has had a better answer than that question asks for since before
      // they scanned anything.
      //
      // Null for a location no book holds. Those are asked for a pin the
      // ordinary way, which is the ordinary way precisely because it works.
      if (settled?.pin) {
        repo.addParcelPin(
          msg.phone,
          { latitude: settled.pin.latitude, longitude: settled.pin.longitude, label: leaving.place },
          'pickup',
        );
      }

      // THE SLATE, in the words a chauffeur navigates by. Written here and
      // not left to the next turn, because the next thing they say is where
      // they are GOING, and a slate that does not hear about the pickup files
      // the destination in the pickup's slot - 993 short names measured doing
      // exactly that, and the question asked twice over its own answer.
      //
      // The printed words even where nothing prices them: a fare the tariff
      // cannot reach is agreed with the driver, as it always has been, and
      // the one thing that must not happen is the patron being asked where
      // they are standing.
      repo.setTaxiPick(msg.phone, 'from', settled?.words || leaving.place);

      return shopAnswered(
        msg,
        [
          {
            kind: 'text',
            text: [
              t('here_at', lang, { place: leaving.place || settled?.place || '' }),
              t('here_car_only', lang),
              '',
              t('pick_to_ask', lang),
            ].join(chr10),
          },
        ],
        text,
      );
    }

    // THE STICKER ON THE BAG, which signs her up and leaves her alone.
    //
    // She is a stranger to this shop: her delivery was telephoned in by a
    // restaurant, her number was dictated to a cook, and nothing may be sent
    // to her until she writes first. This scan is that first message, and the
    // only moment the scheme can be mentioned to her at all.
    //
    // It chooses NO SERVICE. Somebody who scanned a loyalty sticker has said
    // nothing about wanting a taxi, and above all it credits nothing: a code
    // that paid per scan would make the bag worth more than the dinner in it.
    // Scanning again reads the same number back.
    if (text && !msg.location && pointsScanned(text)) {
      const { signedUpLines } = await import('./rewards.ts');
      return shopAnswered(
        msg,
        [{ kind: 'text', text: signedUpLines(msg.phone, languageFor(msg.phone)).join(chr10) }],
        text,
      );
    }

    // A STICKER THAT KNOWS WHERE IT IS AND NOT WHAT THEY WANT.
    //
    // `/r/TAXI/<place>` and `/r/PARCEL/<place>` choose the job for the
    // customer. A code on a hotel desk cannot: the person holding the phone
    // might want a car or might want lunch. So this code says only where
    // they are, and the base asks the one question it cannot answer - in
    // words, with the buttons alongside, which is how this shop asks
    // everything it already knows the answers to.
    //
    // MEASURED FIRST: over the 1,669 places a code can be stamped with, a
    // place-only sentence was recognised as a printed code 0 times out of
    // 3,338 and chose a service 0 times, so a scanner at a known place met
    // the language screen and then a five-service menu, with the place they
    // had already given thrown away.
    const spot = text && !msg.location ? hereScanPlace(text) : '';
    if (spot) {
      return shopAnswered(msg, whereTheyAre(spot, languageFor(msg.phone)), text);
    }

    // A STICKER ON A RESTAURANT'S OWN WALL, scanned by whoever is standing
    // there - which is almost never the number the shop registered.
    //
    // Measured before this was written: a waiter scanning the code at his own
    // restaurant got "Please select your language", and the Delivery tap
    // after it carried no place at all - uplift written `null`, sender blank
    // - so a man standing in the kitchen was asked where the food was. Both
    // because `placeFromSlug` had never heard of a restaurant.
    //
    // THE SCAN IS WRITTEN DOWN AND BUYS ONE COMMAND. It is the only thing
    // that says this phone is in that kitchen, and what it allows is
    // `deliver ...` for that restaurant and nothing else - see
    // `src/outlet-uplift.ts` for why that is narrow on purpose.
    const kitchen = text && !msg.location ? collectAsked(text) : null;
    if (kitchen) {
      repo.noteUpliftOutlet(msg.phone, kitchen.id);
      return shopAnswered(
        msg,
        [{ kind: 'text', text: upliftPromptFor(kitchen) }],
        text,
      );
    }

    // AND THE LINE THAT SCAN BUYS, read where it has always been read.
    //
    // Never a second way of booking the same job: `handleOutletMessage` holds
    // the one reader of this line, the one pricing call behind it and the one
    // card it writes, and a second path would be two figures at one gate.
    // The gate here is narrow - this shape of message, that restaurant, and
    // only while the scan is still worth something.
    const booking =
      text && !msg.location && asksToBook(text)
        ? repo.upliftOutletFor(msg.phone, UPLIFT_WINDOW_HOURS)
        : null;
    if (booking) {
      const out = await handleOutletMessage(booking, text);
      // AND THE KITCHEN IS TOLD, when it was not the kitchen's own number
      // that sent it. A notice and not a gate: a gate would hold a cooked
      // meal until somebody behind the counter answered a message.
      if (booking.whatsapp && booking.whatsapp !== msg.phone) {
        const booked = out
          .map((o) => (o as { text?: string }).text ?? '')
          .join(chr10)
          .match(/\*((?:UPL|PCL|ORD)-\d+)\*\s+—\s+delivery to (.+?) booked\./);
        if (booked) {
          void sendText(
            booking.whatsapp,
            bookedElsewhereNotice(booking, booked[1] ?? '', msg.phone, booked[2] ?? ''),
          ).catch((err: unknown) =>
            console.error('[uplift] could not tell the kitchen:', err),
          );
        }
      }
      return shopAnswered(msg, out, text);
    }

    const asked = shouldAskLanguage(
      repo.languageChosen(msg.phone),
      repo.inboundCount(msg.phone),
      repo.recentOrders(msg.phone, 1).length,
      repo.languageAsked(msg.phone),
    );

    // A BARE LANGUAGE WORD SWITCHES, whenever it is said. It used to be read
    // only while the screen was up, so "english" from anybody else was just a
    // word on the floor - and with the screen now skipped for a scan, the one
    // line telling a Spanish speaker how to switch would have been a lie.
    // Nobody types a language and its name alone to mean anything else.
    const switched = !asked ? readTypedLanguage(text) : null;
    if (switched && switched !== repo.customerLanguage(msg.phone)) {
      repo.chooseLanguage(msg.phone, switched);
      // AND THEY STAY WHERE THEY ARE. Measured: this used to answer with the
      // four-service welcome, so a Spanish speaker who scanned a restaurant's
      // code and asked for Spanish lost the restaurant - which is the very
      // thing the scan was supposed to stop happening. Somebody standing at a
      // counter asking for Spanish wants that counter, in Spanish.
      const outlet = repo.getBrowsingOutlet(msg.phone);
      if (outlet) {
        const again = openOutletFromWords(msg.phone, outlet.name);
        if (again) return await thenTheAgent(msg, [], again);
      }
      return shopAnswered(msg, serviceMenuReply(msg.phone), text);
    }

    // Written rather than tapped, and only while the question is open: the
    // screen comes back until it is answered, so a customer whose WhatsApp
    // will not draw buttons has to have some way to answer it in words.
    const written = asked ? readTypedLanguage(text) : null;
    if (written) {
      repo.chooseLanguage(msg.phone, written);
      const parked = repo.takeParkedMessage(msg.phone);
      if (parked) return await processMessage({ ...msg, text: parked });
      return shopAnswered(msg, serviceMenuReply(msg.phone), text);
    }

    // Asking for it back by name, which is the way out for somebody who
    // tapped the wrong one and cannot read a word of what came next.
    // CHINESE HAS NO BUTTON, SO THE SCREEN CAN NEVER BE ANSWERED IN IT.
    //
    // WhatsApp allows three buttons and the shop answers in four languages,
    // so the screen carries English, Spanish and Portuguese. A customer
    // writing in Chinese was therefore shown a screen with no answer on it -
    // and, their message parked, shown the same screen again for every
    // message after. Four messages into a real conversation the base had said
    // nothing but "please select your language", three times in languages the
    // customer had not written in, while holding a full set of Chinese words
    // for every reply it makes.
    //
    // So Chinese is taken from the message itself, exactly as it is for
    // somebody holding a printed code: a screen that cannot be answered is
    // the screen doing the opposite of its job. Marked as assumed rather than
    // chosen, so the line that gets them out of a wrong guess still goes with
    // the first answer.
    if (!repo.languageChosen(msg.phone) && spoken !== null && spoken !== 'en') {
      // THE SAME FAULT AS CHINESE, AND IT WAS NEVER ONLY CHINESE.
      //
      // "Bom dia, preciso de compras de supermercado" got the language screen
      // three times running - plain Portuguese, a button for Portuguese right
      // there on the screen, and the shop would not read the language it was
      // holding. Chinese was the loud case because it has no button at all;
      // Spanish and Portuguese were the quiet one.
      //
      // Swept over 30 ordinary English messages before trusting this: NOT ONE
      // was read as another language. Eight read as nothing at all - "hi",
      // "ok", "yes book it" - and nothing is still the screen, which is what
      // the screen is for. Only positive evidence of a language the shop
      // speaks takes the choice away, and `markLanguageAssumed` puts the way
      // back out under every reply.
      repo.chooseLanguage(msg.phone, spoken);
      repo.markLanguageAssumed(msg.phone);
    } else if (asked || wantsLanguageScreen(text)) {
      // READ BEFORE THE MARK, or it is always true: `markLanguageAsked` is
      // the next line, so asking afterwards says yes on the very first
      // screen and every stranger is told their message is being held
      // before they have sent one.
      const putBefore = repo.languageAsked(msg.phone);
      // Written down the first time, which is what lets it be asked again
      // without the question ever starting for a customer of long standing.
      repo.markLanguageAsked(msg.phone);
      // And what they came to say is kept, if they said anything. A first
      // message is the one most likely to carry the whole request, and it
      // used to be dropped on the floor while they answered a question about
      // Spanish. Not when they asked for the screen itself, which is not a
      // request for anything.
      if (!wantsLanguageScreen(text)) repo.parkMessage(msg.phone, text);
      // `asking` is true only when the screen has been put to them before and
      // they wrote something else instead of answering it. Then, and only
      // then, the screen opens by saying their message is held - because the
      // one thing a customer cannot tell from an identical screen is whether
      // anything they wrote got through.
      const asking = putBefore && !wantsLanguageScreen(text) &&
        String(text ?? '').trim() !== '';
      return shopAnswered(msg, [languageScreen(config.store.name, asking)], text);
    }
  }

  // Small operator escape hatch, useful during testing and when a customer is stuck.
  if (/^(reset|restart|start over)$/i.test(text)) {
    repo.resetConversation(msg.phone);
    repo.clearCart(msg.phone);
    repo.setService(msg.phone, null);
    repo.setBrowsingOutlet(msg.phone, null);
    // Said outright, not left to `setService`: starting over has to clear the
    // places even when there was no service to leave, and "reset" typed twice
    // is exactly that case.
    repo.forgetThePositions(msg.phone);
    const reply = serviceMenuReply(msg.phone);
    for (const out of reply) repo.logMessage(msg.phone, 'out', msg.channel, outboundLogBody(out));
    return reply;
  }

  /* ------------------------------------------- the order, answered by tap */

  // THREE BUTTONS UNDER THE ORDER REPLY, and this is where a tap lands.
  //
  // Early, because an id is a string like any other and everything below
  // would happily read "order:address" as a street. Nothing here needs the
  // model: each of the three goes somewhere the shop already knows how to
  // go, which is the point of a button over a word.
  if (isOrderChoiceId(text)) {
    const lang = languageFor(msg.phone);
    const tapped =
      text === ORDER_PLACE ? t('order_btn_place', lang)
      : text === ORDER_EDIT ? t('order_btn_edit', lang)
      : t('order_btn_address', lang);

    // EDITING IS SAYING WHAT TO CHANGE.
    //
    // Not reopening the page: the page composes a fresh order and the base
    // ADDS what it reads to what is already in the cart, so somebody who
    // opened it to take one dish off would come back with two orders. The
    // carts holding $30,000 of test food are that same behaviour. Words
    // cannot do that, and the base already reads them.
    if (text === ORDER_EDIT) {
      // TAPPED FROM THE PRICE CARD, it has to step out of the checkout
      // first, or the next thing they say is read as an answer to a
      // question about their door.
      //
      // NOT `endCheckout`, which also forgets the agreed fee. They have
      // settled where it is going and said so; losing that would make a
      // customer who took one dish off give their address again. The step
      // is cleared, the destination and its price are kept, and *Place the
      // order* afterwards goes straight back to the card.
      if (repo.checkoutStep(msg.phone)) repo.setCheckoutStep(msg.phone, '');
      return shopAnswered(msg, [{ kind: 'text', text: t('order_edit_how', lang) }], tapped);
    }

    // SOMEWHERE ELSE TODAY. Deliberately not `askPlace`, which would see
    // "usual address" still sitting in their recent words and helpfully
    // put back the very address they have just said they do not want.
    if (text === ORDER_ADDRESS) {
      repo.clearUsualQuoteShown(msg.phone);
      repo.setCheckoutStep(msg.phone, 'place');
      return shopAnswered(
        msg,
        [endPicker(msg.phone, 'drop', lang, t('order_address_where', lang), true)],
        tapped,
      );
    }

    // ALREADY PRICED, SO STRAIGHT BACK TO THE CARD. After an edit the
    // destination and the fee are still on file, and asking "where are we
    // delivering?" of somebody who answered it two messages ago is the shop
    // forgetting in front of them.
    if (repo.feeAgreed(msg.phone) >= 0 && (repo.getCustomer(msg.phone).deliveryZone ?? '') !== '') {
      return shopAnswered(msg, [nextAfter(msg.phone, 'pin', lang)], tapped);
    }
    return shopAnswered(msg, [askPlace(msg.phone, lang, t('order_place_lead', lang))], tapped);
  }

  /* -------------------------------------------------------------- ratings */

  // Before the service menu and before the model, because a rating is a bare
  // digit and this shop is full of bare digits: "4" is the fourth aisle, the
  // fourth kitchen, the fourth item on a list. It is four stars only in the
  // short window after the shop has asked, and only when the message is
  // nothing else - `readStars` refuses "4 bags of rice", which is an order.
  //
  // Nothing here goes near the agent. A rating is two fixed messages and a
  // row in a table; handing it to a language model would make it slower, cost
  // money per star, and put the one number the shop will be judged on behind
  // an instruction that can be ignored.
  {
    const { readStars, thanksForStars, tellStaffOfPoorRating, RATING_TTL_MS, RATING_DIGIT_TTL_MS, POOR } =
      await import('./ratings.ts');

    const pending = repo.pendingRating(msg.phone, RATING_TTL_MS);
    const tapped = /^⭐+$/u.test(text.trim());
    const asked = pending ? Date.now() - new Date(pending.askedAt).getTime() : 0;
    // A tap counts for the whole window; a digit only while the question is
    // still obviously the last thing that happened.
    const stars = pending && (tapped || asked <= RATING_DIGIT_TTL_MS) ? readStars(text) : 0;
    if (pending && stars > 0) {
      repo.saveStars(pending.orderNo, stars);
      const out: OutboundMessage[] = [{ kind: 'text', text: thanksForStars(stars) }];
      // A good one ends here. Nobody is interviewed about a delivery that
      // went well, and the row is closed so the next message they send is
      // read as whatever it actually is.
      if (stars > POOR) repo.saveRatingComment(pending.orderNo, '');
      else void tellStaffOfPoorRating(pending.orderNo);
      for (const o of out) repo.logMessage(msg.phone, 'out', msg.channel, outboundLogBody(o));
      return out;
    }

    // The words after a poor one. Whatever they write next is the complaint,
    // and it is taken whole rather than parsed - somebody describing what
    // went wrong is not choosing from a menu.
    const owed = repo.awaitingComment(msg.phone, RATING_TTL_MS);
    if (owed && owed.stars <= POOR && text && !msg.image && !msg.location) {
      repo.saveRatingComment(owed.orderNo, text);
      void tellStaffOfPoorRating(owed.orderNo);
      const said: OutboundMessage[] = [
        {
          kind: 'text',
          text:
            config.staffNumbers.length > 0
              ? 'Thank you — that has gone to the manager, who will come back to you on this number.'
              : 'Thank you — that is written down for the shop.',
        },
      ];
      for (const o of said) repo.logMessage(msg.phone, 'out', msg.channel, outboundLogBody(o));
      return said;
    }

    // Asked, and answered with something that is not a rating. The question
    // is let go rather than kept in the way: somebody who replies "where is
    // my change" wants an answer, not another star prompt, and leaving the
    // row open would read their next digit as a rating.
    if (pending && stars === 0 && text && !tapped) repo.closeRatingUnanswered(pending.orderNo);
  }

  // A pin owed for an address that changed on the road.
  //
  // Before everything else a customer can be in the middle of — the service
  // menu included — because an order already on a van is the most urgent
  // thing either of them is holding.
  //
  // Below the menu, as it was, this block could not be reached by anybody
  // whose service had been cleared: they had tapped "Leave groceries", or
  // asked for the menu, or come back after the conversation went cold. The
  // shop asked them for the exact spot, they sent it, and the pin was
  // answered with "Pick a number first and then send that again" — a request
  // for a map put to somebody holding a map, and their answer thrown away
  // while an associate stood in the road. `7 pin` made it easy to reach:
  // the shop now raises this question whenever an associate cannot find a
  // door, which is not necessarily while the customer is in the middle of
  // anything at all.
  {
    const owed = repo.pinWantedFor(msg.phone);
    if (owed) {
      const lang = languageFor(msg.phone);
      // A proposal still open means this pin came BEFORE anybody agreed to
      // the new address - the ordinary case now. It is kept with the
      // proposal and goes to the associate with it, so the person deciding
      // whether they can take it there is looking at the door.
      const open = repo.destProposal(owed);
      const job = repo.findOrder(owed);
      // Where this pin is supposed to be: the place being proposed, or the
      // one the order is already priced for.
      const going = (open?.place || job?.deliveryZone || '').trim();

      // They were asked whether a doubtful pin was right, and said it was.
      //
      // The debt is deliberately left open while that question stands, so
      // these two answers know which pin they are about without a second
      // piece of state to keep in step.
      if (text === PIN_KEEP) {
        repo.wantPinFor(msg.phone, '');
        if (open) {
          const { proposeAddressToAssociate } = await import('./dispatch.ts');
          await proposeAddressToAssociate(owed, open.place, open.fare);
          return shopAnswered(
            msg,
            [{ kind: 'text', text: t('addr_asked', lang, { place: open.place }) }],
            describeTap(text),
          );
        }
        return shopAnswered(msg, [{ kind: 'text', text: t('addr_pinned', lang) }], describeTap(text));
      }
      if (text === PIN_AGAIN) {
        // Nothing is cleared: the next pin overwrites this one, and a pin
        // deleted from a job somebody is already driving leaves them with
        // less than they had. The debt stays open, so the sequence is still
        // waiting for the better answer.
        return shopAnswered(
          msg,
          [{ kind: 'location_request', text: t('spot_prompt_to', lang), side: 'drop' }],
          describeTap(text),
        );
      }

      if (msg.location && open) {
        repo.setProposalPin(owed, msg.location);
        // Asked BEFORE the associate is troubled with it. Nobody is standing
        // at a gate yet — the proposal has not gone out — so the cheapest
        // moment to catch a pin in the wrong village is now.
        const verdict = checkPin(msg.location, going);
        if (verdict.state === 'elsewhere') {
          return shopAnswered(msg, [pinLooksWrong(going, verdict, lang)], '(sent their location)');
        }
        repo.wantPinFor(msg.phone, '');
        const { proposeAddressToAssociate } = await import('./dispatch.ts');
        await proposeAddressToAssociate(owed, open.place, open.fare);
        return shopAnswered(
          msg,
          [{ kind: 'text', text: t('addr_asked', lang, { place: open.place }) }],
          '(sent their location)',
        );
      }

      if (msg.location) {
        // The associate asked for this one and is standing at a door, so it
        // goes to them first and the question follows in the same breath.
        // Delaying a pin somebody is waiting on, to ask its sender whether
        // they meant it, helps nobody.
        const said = await pinTheNewAddress(msg.phone, msg.location);
        const verdict = going ? checkPin(msg.location, going) : { state: 'ok' as const };
        // Twice, and no more. Somebody is carrying this job: a third round of
        // "that is not where you said" leaves them holding nothing better
        // while the customer keeps sending the only spot they have. The card
        // carries the warning either way, and it tells them to ring.
        if (said && verdict.state === 'elsewhere' && timesQueried(owed) < 2) {
          noteQueried(owed);
          // The debt is reopened: the question is live again until they
          // answer it, and their answer is a better pin or the street.
          repo.wantPinFor(msg.phone, owed);
          return shopAnswered(
            msg,
            [{ kind: 'text', text: said }, pinLooksWrong(going, verdict, lang)],
            '(sent their location)',
          );
        }
        if (said) return shopAnswered(msg, [{ kind: 'text', text: said }], '(sent their location)');
      }
      if (text === ADDR_PIN) {
        return shopAnswered(
          msg,
          [{ kind: 'location_request', text: t('spot_prompt_to', lang), side: 'drop' }],
          describeTap(text),
        );
      }
      // The word as well as the button.
      //
      // The shop asks for `skip` in writing now — "No map? Reply *skip*" is
      // printed under every request for a spot — and this block read only
      // the tap. So a customer who answered in the words they were given
      // fell straight through it: the debt stayed open, the associate was
      // never asked about the new address, and the change quietly did not
      // happen. Offering a word and then not reading it is worse than never
      // offering it.
      if (text === ADDR_SKIP || saysSkip(text)) {
        repo.wantPinFor(msg.phone, '');
        // Skipped before the associate has been asked: the question still
        // goes to them, with no pin on it, which is the honest version.
        if (open) {
          const { proposeAddressToAssociate } = await import('./dispatch.ts');
          await proposeAddressToAssociate(owed, open.place, open.fare);
          return shopAnswered(
            msg,
            [{ kind: 'text', text: t('addr_asked', lang, { place: open.place }) }],
            describeTap(text),
          );
        }
        return shopAnswered(
          msg,
          [{ kind: 'text', text: t('spot_skipped', lang) }],
          describeTap(text),
        );
      }
    }
  }

  /* ------------------------------- answering "which one are you at?" */

  // The passenger said one place and pinned another. Read here, before the
  // service menu, for the reason every tap in this block is: it answers a
  // message the shop sent, and the menu would answer it with "pick a number
  // first".
  // "Garnet Street — the one in Kitty?" answered.
  {
    // The WORD as well as the button.
    //
    // This read only the tap, and the question that provokes it names the
    // areas in writing - so a passenger who answered in the words they were
    // given fell straight through to the interception below, which fills the
    // first empty end from any place it recognises. "Main St" was replaced by
    // "Georgetown", and a chauffeur was sent to a city rather than a street.
    //
    // It is the same lesson the skip word taught: offering a word and then
    // not reading it is worse than never offering it.
    const picksNow = repo.taxiPicks(msg.phone);
    // WHICH END the question was about, which this used to assume.
    //
    // An end is waiting on this answer when the shop has written words down
    // for it that the tariff cannot place - which is exactly the state
    // `askWhichArea` leaves behind, and nothing else does. The pickup keeps
    // its own flag as well, because a pickup can also be reached from the
    // picker and the pin.
    const waitingOn = (side: 'from' | 'to'): boolean => {
      const said = side === 'from' ? picksNow.from : picksNow.to;
      if (!said || findZone(said).kind === 'found') return false;
      return side === 'to' || repo.pickupAsked(msg.phone);
    };
    // The pickup first, so a passenger who is mid-pickup is not read as
    // answering about the destination.
    const askedAbout: 'from' | 'to' | null = waitingOn('from')
      ? 'from'
      : waitingOn('to')
        ? 'to'
        : null;
    const saidFor = (side: 'from' | 'to'): string =>
      side === 'from' ? picksNow.from : picksNow.to;
    /**
     * The options the shop offered for this end, in the order it offered
     * them.
     *
     * ONE COPY, because four things now read it: a typed ward name, a typed
     * NUMBER off the list, a tap on a list row, and a tap on a region. A
     * second copy is a second chance for row 4 to mean a different place
     * than the one that was sent as row 4.
     *
     * The family is in here as well as the two exact books, or a tap on
     * "Republic Bank — Diamond" comes back to a list that never held
     * Diamond and is read as a fresh pickup.
     */
    const allOptionsFor = (side: 'from' | 'to'): string[] => {
      const books = [
        ...areasForLandmark(saidFor(side)),
        ...repo.areasForStreet(saidFor(side)),
        ...placesOfTheFamily(saidFor(side)),
      ].map((a) => a.place);
      if (books.length > 0) return books;
      // AND THE AMBIGUOUS VILLAGE NAME, which the asker falls back to and
      // this did not. "Providence" is in none of the three books — the
      // TARIFF holds both of them — so the options came back empty and a
      // tap on Providence Canje was read as somebody naming a new pickup.
      const named = resolveEnd(saidFor(side));
      return named && named.kind === 'which' ? named.places : [];
    };

    /**
     * The options actually on the screen, narrowed to the region they
     * tapped if a two-step question is part-answered.
     */
    const regionsNow = repo.taxiRegions(msg.phone);
    const optionsFor = (side: 'from' | 'to'): string[] => {
      const all = allOptionsFor(side);
      const narrowed = side === 'from' ? regionsNow.from : regionsNow.to;
      if (!narrowed) return all;
      return placesByRegion(all).get(narrowed) ?? all;
    };

    const typedArea =
      askedAbout && text && text.trim().length <= 40
        ? optionsFor(askedAbout).find((place) => plain(place) === plain(text.trim())) ?? null
        : null;

    // A TYPED NUMBER, off the numbered list the sheet was sent with.
    //
    // The numbers are in the body of that message precisely so this works:
    // a passenger who cannot find the list sheet, or who is used to the
    // service menu, answers "4" and must not be told that is wrong. Only
    // where a question is actually open and only within the range offered,
    // so a bare number in any other turn is left alone — it could be a
    // house number, or how many are travelling.
    const asNumber = askedAbout && /^\d{1,2}$/.test(text.trim()) ? Number(text.trim()) : 0;
    const typedNumber =
      asNumber >= 1 && askedAbout
        ? (() => {
            const offered = optionsFor(askedAbout);
            // Over ten, the first screen offered REGIONS and not places, so
            // the number means a region and the answer is the next screen
            // rather than a place. Read below, with the taps.
            if (offered.length > 10) return null;
            return offered[asNumber - 1] ?? null;
          })()
        : null;

    // A TAP ON A REGION, or a number standing for one: which part of the
    // country, asked first when there are more places than a list holds.
    //
    // The grouping is rebuilt by `placesByRegion`, the same call that built
    // the rows, so a row cannot mean a different region than it was sent as.
    // A region holding ONE place settles there and the second screen never
    // appears — which is what happens for six of Republic Bank's eight.
    const region = ((): { side: 'from' | 'to'; region: string } | null => {
      const tap = regionTap(text);
      if (tap) return tap;
      // A typed number is a REGION only while the first screen is the one
      // on display: once a region is tapped, the same digits mean places.
      if (!askedAbout || asNumber < 1) return null;
      if ((askedAbout === 'from' ? regionsNow.from : regionsNow.to) !== '') return null;
      const offered = allOptionsFor(askedAbout);
      if (offered.length <= 10) return null;
      const names = [...placesByRegion(offered).keys()];
      const named = names[asNumber - 1];
      return named ? { side: askedAbout, region: named } : null;
    })();
    if (region) {
      const inThere = placesByRegion(allOptionsFor(region.side)).get(region.region) ?? [];
      if (inThere.length > 1) {
        const lang = languageFor(msg.phone);
        // Written down, so the next message's digits are read against THIS
        // screen and not against the regions.
        repo.setTaxiRegion(msg.phone, region.side, region.region);
        return shopAnswered(
          msg,
          [askWhichArea(saidFor(region.side), inThere.map((place) => ({ place, seen: 0 })), lang, region.side)],
          text,
        );
      }
      if (inThere.length === 1) text = areaId(region.side, inThere[0]!);
    }

    const tapped = areaTap(text);
    // A TAP says which end itself; a typed ward does not, so it answers
    // whichever end is waiting. The tap is read first either way.
    const chosenSide =
      tapped?.side ?? (typedArea !== null || typedNumber !== null ? askedAbout : null);
    const chosenArea = tapped?.place ?? typedArea ?? typedNumber;
    if (chosenArea !== null && chosenSide !== null) {
      const picks = repo.taxiPicks(msg.phone);
      const already = chosenSide === 'from' ? picks.from : picks.to;
      // The street keeps its words; the AREA is what prices it, so the two
      // are written together — "Lot 20 Garnet Street, Kitty" is a place the
      // tariff can read.
      // AND A QUALIFIED VILLAGE REPLACES THE WORDS IT QUALIFIES.
      //
      // "Providence" answered with Providence Canje came out as "providence,
      // Providence Canje", because the test only looked for the area inside
      // the words and not for the words inside the area. The two name the
      // same place and one of them is the full version of the other; a
      // landmark like "republic bank" is a different case and still gets
      // the area written beside it.
      const encloses = chosenArea.toLowerCase().includes((already ?? '').toLowerCase());
      const street =
        already && !already.toLowerCase().includes(chosenArea.toLowerCase()) && !encloses
          ? `${already}, ${chosenArea}`
          : chosenArea;
      repo.setTaxiPick(msg.phone, chosenSide, street);
      // The two-step question is answered; its numbers mean nothing now.
      if ((chosenSide === 'from' ? regionsNow.from : regionsNow.to) !== '') {
        repo.setTaxiRegion(msg.phone, chosenSide, '');
      }

      // A DESTINATION settles and the booking carries on from there. It does
      // not go through `book_taxi`, which takes a pickup_address and would
      // file the bar as the end the car is sent to.
      if (chosenSide === 'to') {
        return afterSettling(msg, 'to', street, languageFor(msg.phone), street);
      }

      const { executeTool } = await import('./agent/tools.ts');
      const ride = { phone: msg.phone, outbound: [] as OutboundMessage[] };
      const booked = JSON.parse(
        executeTool('book_taxi', { pickup_address: street }, ride as never),
      ) as { error?: string };
      if (ride.outbound.length > 0) {
        for (const out of ride.outbound) repo.logMessage(msg.phone, 'out', msg.channel, outboundLogBody(out));
        return ride.outbound;
      }
      // NOT a queue apology, which is what this said.
      //
      // Reported from the live base. This sent `wait_gone` — "Sorry, that one
      // has just been taken. You are still first in line, and I will come
      // back the moment there is another" — to a passenger who had simply
      // answered "which area?" with Kitty. They were in no queue, no car had
      // been taken, and there was no line to be first in. Somebody reached
      // for an existing string instead of writing one for the case.
      //
      // And then it was a dead end with a promise on it: the passenger waits
      // for the car they were told about, messages again, nothing in here
      // expects that, the turn produces nothing, and they get a SECOND
      // apology — "Sorry, I lost my train of thought there."
      //
      // So the turn carries on to the agent instead, with a note in place of
      // the tap, which is how every other handler hands a tap on. The agent
      // holds the draft and can ask for the one thing missing. Silence is
      // still impossible: the guard in `handleIncoming` answers an empty turn.
      console.warn(
        `[taxi] ${msg.phone}: book_taxi queued nothing for pickup "${street}"` +
          `${booked.error ? ` — ${booked.error}` : ''}`,
      );
      text =
        `[The passenger has just said their pickup is *${street}*, and it is written down.` +
        ` The booking could not be completed from what the shop holds` +
        `${booked.error ? `: ${booked.error}` : ''}.` +
        ' Ask for the one thing still missing and nothing else. Do NOT mention a queue,' +
        ' a waiting list, or any car having been taken — there is none.]';
    }
  }

  // "Somewhere else" on the DESTINATION question. The pickup's version asks
  // for a pin; this one cannot, because a passenger is never asked to pin
  // either end any more. Clearing the end and running the ladder again is
  // what asks "and where are you going?" in the one place that sentence is
  // written, so there is no second copy of it to drift.
  if (text === DEST_AGAIN) {
    const lang = languageFor(msg.phone);
    repo.setTaxiPick(msg.phone, 'to', '');
    const step = nextStep(msg.phone, lang);
    if (step.kind === 'reply') return shopAnswered(msg, step.outbound, 'Somewhere else');
    return thenTheAgent(msg, [], step.note);
  }

  if (text === PICKUP_HERE || text === PICKUP_AGAIN) {
    const lang = languageFor(msg.phone);
    const pinned = repo.getParcelDraft(msg.phone).pickup;

    if (text === PICKUP_AGAIN) {
      // The place they named wins, so the pin they sent is the mistake and
      // must not sit there answering the next question. The same rule the
      // checkout's own wrong pin follows.
      repo.clearParcelPin(msg.phone, 'pickup');
      return shopAnswered(
        msg,
        [{ kind: 'location_request', text: t('spot_prompt_from', lang) }],
        'Send it again',
      );
    }

    // The pin wins. Where it is becomes where they are, so the trip is
    // priced from there — which is the whole reason this was worth asking.
    const where = pinned ? findZone(pinned.label || '') : { kind: 'unknown' as const };
    const place =
      where.kind === 'found'
        ? where.match.place
        : pinned
          ? (nearestPlace({ latitude: pinned.latitude, longitude: pinned.longitude })?.place ?? '')
          : '';
    if (place) repo.setTaxiPick(msg.phone, 'from', place);

    const { executeTool } = await import('./agent/tools.ts');
    const ride = { phone: msg.phone, outbound: [] as OutboundMessage[] };
    const booked = JSON.parse(
      executeTool('book_taxi', { pickup_address: place }, ride as never),
    ) as { error?: string };
    if (ride.outbound.length > 0) {
      for (const out of ride.outbound) repo.logMessage(msg.phone, 'out', msg.channel, outboundLogBody(out));
      return ride.outbound;
    }
    // Never an empty reply — and never the WRONG one either, which is what
    // this was. It sent `wait_gone`, a queue apology, to somebody who had
    // just tapped "I am at the pin". The instinct was right and the words
    // belonged to a different situation; see the same fix a few lines above.
    console.warn(
      `[taxi] ${msg.phone}: book_taxi queued nothing for the pin at "${place}"` +
        `${booked.error ? ` — ${booked.error}` : ''}`,
    );
    text =
      `[The passenger has just confirmed they are at the pin they sent` +
      `${place ? `, which the shop reads as *${place}*` : ''}.` +
      ` The booking could not be completed from what the shop holds` +
      `${booked.error ? `: ${booked.error}` : ''}.` +
      ' Ask for the one thing still missing and nothing else. Do NOT mention a queue,' +
      ' a waiting list, or any car having been taken — there is none.]';
  }

  /* -------------------------------------- answering "there is a car now" */

  // Read before the service menu, for the same reason a pin owed is: this
  // arrives as a tap on a message the shop sent on its own, and the
  // conversation it belongs to went cold hours ago. Falling through to the
  // menu would answer "yes, send it" with "pick a number first".
  if (text === WAIT_NO || text === WAIT_GO) {
    const lang = languageFor(msg.phone);
    const row = repo.waitingRow(msg.phone);

    if (text === WAIT_NO) {
      repo.clearWaiting(msg.phone);
      // The car is free again, and somebody behind them has been waiting
      // longer than anyone else left. A slot given up must not be wasted.
      if (row?.service === 'taxi') {
        void offerTheRideOn(msg.phone).catch((err) =>
          console.error('[waiting] could not pass the ride on:', err),
        );
      }
      return shopAnswered(msg, [{ kind: 'text', text: t('wait_dropped', lang) }], 'Not now');
    }

    // Between the message and the tap, that associate can have clocked off
    // or taken the only job going. Checked again rather than assumed: a tap
    // that books a car which is no longer there is the same broken promise
    // a second time.
    if (!repo.anyoneOnDuty()) {
      repo.noteWaiting(msg.phone, row?.service ?? repo.getService(msg.phone) ?? '', row?.summary ?? '');
      return shopAnswered(msg, [{ kind: 'text', text: t('wait_gone', lang) }], 'Yes, go ahead');
    }

    repo.clearWaiting(msg.phone);
    if (row?.service === 'taxi') {
      // Back through book_taxi, which reads the draft it was refused with
      // and puts the fare up with its own three answers. Not a shortcut
      // past that gate: twenty minutes have passed and the figure has to be
      // agreed again.
      const { executeTool } = await import('./agent/tools.ts');
      const ride = { phone: msg.phone, outbound: [] as OutboundMessage[] };
      let ends: { from?: string; to?: string } = {};
      try {
        ends = row.payload ? (JSON.parse(row.payload) as { from?: string; to?: string }) : {};
      } catch {
        // A row written by an older version, or by hand. The tool will ask
        // for whatever it cannot find.
      }
      const answer = JSON.parse(
        executeTool(
          'book_taxi',
          { pickup_address: ends.from ?? '', destination_address: ends.to ?? '' },
          ride as never,
        ),
      ) as { error?: string };
      if (ride.outbound.length > 0) {
        for (const out of ride.outbound) repo.logMessage(msg.phone, 'out', msg.channel, outboundLogBody(out));
        return ride.outbound;
      }
      if (answer.error) {
        // Something else is missing — a name, a destination. The agent has
        // the draft and the words; it can ask for the one thing.
        console.warn(`[waiting] ${msg.phone} could not be booked straight away:`, answer.error);
      } else {
        // Booked, and book_taxi has already sent the confirmation. Nothing
        // further to add — but something must go back, because a tap that
        // produces no message at all reads as a shop that has stopped
        // listening.
        return shopAnswered(msg, ride.outbound, 'Yes, send it');
      }
    } else {
      // A basket or a parcel: the price gate, exactly as they left it.
      return shopAnswered(msg, [priceGate(msg.phone, lang)], 'Yes, go ahead');
    }
  }

  /* ------------------------------------------------------- service choice */

  // Every conversation opens with a welcome and the four services, and nothing
  // else happens until one is picked. Answered here rather than by the model:
  // fixed text needs no language model, arrives instantly, costs nothing per
  // message, and reads the same way to every customer every time.
  // A choice belongs to a conversation, not to the customer. When the last one
  // went cold the next message is a new visit, so it opens with the welcome
  // again — matching the agent's own session window, or the two would disagree
  // about whether this is a fresh conversation.
  const lastTurn = repo.loadHistory(msg.phone).updatedAt;
  if (lastTurn && Date.now() - new Date(lastTurn).getTime() > CONVERSATION_TTL_MS) {
    repo.setService(msg.phone, null);
    repo.setBrowsingOutlet(msg.phone, null);
    // AND THE POSITIONS, which this did not reset and should always have.
    //
    // The service and the outlet were cleared, so the next message opened
    // with the welcome and the customer was plainly on a new visit — while
    // the places they had tapped and the pins they had dropped twelve hours
    // earlier were still on file, ready to fill in an end of the next trip
    // that the agent did not pass. "Keeps old locations rather than the more
    // recent ones" is exactly that.
    //
    // A booked job already clears both, so this is the abandoned case: a
    // fare asked and not taken, a picker opened and left.
    // One copy of the rule, which `setService` above would already have run
    // for anybody who had a service. This is here for the customer whose
    // visit went cold with none chosen, where that call changes nothing.
    repo.forgetThePositions(msg.phone);
  }

  const chosen = repo.getService(msg.phone);

  // A RESTAURANT NAMED IS A RESTAURANT OPENED.
  //
  // This is what a QR code on a counter does: the scan writes "Menu for A
  // Taste of Guyana, please." into the customer's WhatsApp and they tap send.
  // The words are ordinary, which is the point - the same sentence typed by
  // hand works, and so does the restaurant's bare name.
  //
  // MEASURED BEFORE IT WAS BUILT. Typing a restaurant's own name got the
  // GROCERY aisles. A whole sentence asking for its menu did reach the right
  // menu, by the model's judgment, with nothing written down - which is the
  // shape of three faults this file has a paragraph about each. A printed
  // sticker is the worst place for an answer that depends on judgment,
  // because it is the same words every time and nobody can rephrase their
  // way out of a wrong one.
  //
  // So the base decides, off its own outlet book, and hands the model a note.
  // `outlet-qr.ts` holds the matching rule: the message must BE the name once
  // a lead-in and a "please" are off it, never merely contain it.
  //
  // BEFORE `wantsServiceMenu`, which reads the bare word "menu" as a request
  // for the four services. "Menu for A Taste of Guyana" is not that, and the
  // service menu would have swallowed it.
  //
  // NOT DURING A TAXI OR A PARCEL. A restaurant is also a place to be driven
  // to, and "A Taste of Guyana" typed while a car is being booked is a
  // destination. Only a visit with nothing chosen, or one already in a shop,
  // can be sent to a menu by a name.
  if (text && !msg.location && (!chosen || chosen === 'grocery' || chosen === 'restaurant')) {
    // THE SAME SCAN, WITH WHAT THEY WANT ALREADY ON IT.
    //
    // A printed code writes one sentence and a web page can prefill one
    // message, so a menu page that orders has to send the shop and the order
    // in the same breath - and so does a customer being helpful.
    //
    // It goes BEFORE the plain reader below, which also matches this message:
    // that one falls back to the shop named after a pointing word, and "for
    // Fatima's Kitchen" is exactly that. Measured the wrong way round, twice:
    // it opened the kitchen, handed the model a note that said nothing about
    // the order, and somebody who had asked for two chowmein and a snapper
    // stew got the whole menu recited back at them.
    const carried = repo.checkoutStep(msg.phone) || !text ? null : scanThenMore(text);
    if (carried) {
      const note = openOutletFromWords(msg.phone, carried.outlet.name);
      // AND THE SHOP IS ACTUALLY OPEN ON THIS PHONE. `openOutletFromWords`
      // also answers with a guard - a cart holding another shop's food, which
      // it will not walk past - and in that case it set nothing, so there is
      // no menu to read the order against and nothing to add to.
      const standing = repo.getBrowsingOutlet(msg.phone);
      if (note && standing && standing.id === carried.outlet.id) {
        const read = orderInWords(carried.rest, carried.outlet.id);
        if (read.items.length > 0) {
          // WHAT THE CART WAS WORTH BEFORE THIS ORDER WENT IN.
          //
          // Because the note below used to hand the model one figure and
          // let it guess what the figure was OF. Seen in the owner's own
          // WhatsApp, against a cart that already held food: "We have you
          // down for 1 x Mixed Meat Soup - $20,500." The soup is $2,800.
          // The base had written `${went} — ${money(cart.subtotal)}` and
          // the model copied the shape it was given.
          const before = repo.getCart(msg.phone).subtotal;
          const went = putInCart(msg.phone, read);
          const cart = repo.getCart(msg.phone);

          // THE TICK IS THE CUSTOMER SAYING WHERE, so the shop answers it
          // here rather than asking again four lines later.
          //
          // QUOTED, NOT SETTLED. `quoteDeliveryPlace` prices the place and
          // writes down nothing, so the checkout still settles it at the
          // step that has always settled it - the read-back, the door, the
          // pin question - and this cannot leave a half-finished checkout
          // behind if they never come back. The figure is the same one
          // either way: it is worked out from the zone, not from when it
          // was asked for.
          const lived = asksForTheUsualAddress(carried.rest) ? repo.addressZone(msg.phone) : '';
          const toTheirDoor = lived ? quoteDeliveryPlace(msg.phone, lived) : null;
          // AND WRITTEN DOWN AS SAID, so the checkout does not say it again.
          if (toTheirDoor) repo.setUsualQuoteShown(msg.phone, toTheirDoor.place);
          const onFile = (repo.getCustomer(msg.phone).address ?? '').trim();
          // THE BASE WROTE IT DOWN; THE MODEL ONLY WORDS IT. The ordinary
          // note orders a welcome and the whole menu "straight away", which
          // is right for a scan and wrong for an order, so this replaces it
          // outright rather than arguing with it - measured: appended to it,
          // the menu won both times.
          const missed = read.unread.length
            ? ` COULD NOT READ, so ASK about it rather than guessing: ` +
              `${read.unread.map((u: string) => `"${u}"`).join(', ')}.`
            : '';
          return await thenTheAgent(
            msg,
            [],
            `[They scanned *${carried.outlet.name}*'s code AND SAID WHAT THEY WANT in the same ` +
              `message, so they are not browsing - they have ordered. IT IS ALREADY IN THE ` +
              `CART, put there by the base. JUST ADDED: ${went}. ` +
              // TWO LABELLED FIGURES WHERE THE CART ALREADY HELD FOOD, never
              // one dish with a whole cart's total hung off it.
              (before > 0
                ? `THE CART ALREADY HELD ${money(before)} OF FOOD BEFORE THIS, so it now holds ` +
                  `${cart.lines.map((l) => `${l.qty} x ${l.product.name}`).join(', ')} and comes ` +
                  `to ${money(cart.subtotal)} altogether. SAY BOTH, SEPARATELY: what you have ` +
                  `just added, and what the whole cart now comes to. NEVER write one dish with ` +
                  `the cart's total beside it - "1 x Mixed Meat Soup — ${money(cart.subtotal)}" ` +
                  `reads as a dish costing that much. `
                : `THE WHOLE CART COMES TO ${money(cart.subtotal)} for the food. `) +
              // THE FOOD, NOT THE FOOD PLUS A DELIVERY NOBODY HAS AGREED.
              // Measured: `total` carries a delivery fee worked out from
              // whatever zone the customer is already on, so a first-time
              // order off a menu page was announced as $8,500 when the three
              // meals came to $8,000 - and had they then said Diamond, the
              // figure would have moved again. The delivery is settled at the
              // place step, where the rest of the shop settles it.
              // AND THE DELIVERY, WHERE THE TICK SAID WHERE. The rule below
              // stands for everybody else: a fee worked out from whatever
              // zone the customer happens to be sitting on is a figure that
              // moves the moment they name a village. The tick is the one
              // case where they HAVE named it - their own address, on file -
              // so the price is knowable, and a customer who has said where
              // they live should not have to ask what it costs to get there.
              (toTheirDoor
                ? `AND THEY TICKED "deliver to my usual address", which the base has read: ` +
                  `${onFile ? `*${onFile}*` : `*${toTheirDoor.place}*`}. SAY THAT ADDRESS BACK, ` +
                  `plainly, and say delivery there is ${money(toTheirDoor.fee)}. KEEP THE TWO ` +
                  `FIGURES APART - the food is ${money(cart.subtotal)} and the delivery is ` +
                  `${money(toTheirDoor.fee)} - and do not add them into one total. ` +
                  // NO PROD ON THE END OF THE READ-BACK. "...is $2,100 - tell us if
                  // you've moved" was the instruction below showing through to the
                  // customer, and it reads as a shop doubting them. The chance to
                  // correct it belongs in the question, as an offer.
                  `DO NOT tell them to let you know if they have moved, and do not ask them ` +
                  `to confirm the address - it is read back so they can catch it, not so they ` +
                  `must answer for it. ` +
                  // ONE QUESTION, NOT TWO. "Anything else, or shall we take the
                  // delivery details?" asked for what they had just given, and a
                  // customer who answered "yes" got the same either/or back, because
                  // a yes cannot choose between two halves.
                  // AND THE THREE BUTTONS BELOW SAY THE REST. They are attached
                  // by the base after this is worded, so the question must leave
                  // room for them rather than ask for a typed word instead.
                  `CLOSE WITH ONE SHORT QUESTION ONLY, then stop: ask whether that is everything. ` +
                  `There are three buttons UNDER your message - *Place the order*, *Edit the ` +
                  `order* and *Change destination* - so point at them in a few words rather than ` +
                  `asking them to type anything. DO NOT list the buttons one by one, DO NOT ` +
                  `ask whether to take the delivery details - you have them - and DO NOT ask ` +
                  `them to confirm anything. `
                : lived === '' && asksForTheUsualAddress(carried.rest)
                  ? `THEY TICKED "deliver to my usual address" AND THE BASE HAS NO ADDRESS ON ` +
                    `FILE for them. Say so plainly and ask where it is going - do not quote a ` +
                    `delivery price, and do not pretend to know the address. `
                  : `Give that figure and no other: do not add delivery to it here. `) +
              `Welcome them in one short line AND SAY WHO THEY ARE ORDERING FROM - ` +
              `"you're ordering from *${carried.outlet.name}*" - say back exactly what ` +
              `is in the cart and what it comes to, and ask whether they want anything else or ` +
              `should we take the delivery details. DO NOT RECITE THE MENU at somebody who has ` +
              `already ordered off it, and do not add, drop or re-price anything - the cart is ` +
              `right.${missed} ANSWER AS ${config.store.name}, NOT AS THE KITCHEN: *we* take ` +
              `the order and deliver it, and the food is *${carried.outlet.name}'s*. The ` +
              `customer is not in contact with the kitchen, so never speak as it or welcome ` +
              `them in its name.]`,
          );
        }
        // The shop read but not the order: the ordinary welcome, with what
        // they said carried into it so it is not left on the floor.
        return await thenTheAgent(
          msg,
          [],
          `${note}\n\n[IN THE SAME MESSAGE THEY ALSO WROTE: "${carried.rest}", which the base ` +
            `cannot place on this menu. Welcome them and show the menu as above, and ANSWER ` +
            `THAT TOO rather than leaving it unanswered.]`,
        );
      }
    }

    // ASKED FOR THE LIST, SO THE LIST IS GIVEN.
    //
    // The opening names no kitchen any more - Patrice wanted them all under
    // All Kitchens rather than growing down the chat with every restaurant
    // added. A check written long before that change stopped it cold, and
    // was right to: the numbered list is how somebody on a slow phone eats
    // without opening a browser. Reply "2" and you are in.
    //
    // So the list did not go away. It stopped being sent unasked. Type
    // "kitchens", or "what do you have", or the same in Spanish,
    // Portuguese or Chinese, and every one of them is named and numbered as
    // before.
    //
    // AFTER the name readers above and before the rest: "kitchens" is not a
    // kitchen's name, and the words here are deliberately the words of
    // somebody asking what there is rather than naming one.
    if (!repo.checkoutStep(msg.phone) && asksForTheKitchenList(text)) {
      return shopAnswered(msg, kitchensSpeltOut(msg.phone, languageFor(msg.phone)), text);
    }

    const opened = repo.checkoutStep(msg.phone) ? null : openOutletFromWords(msg.phone, text);
    if (opened) {
      // Straight to the model with the note in place of their words: the menu
      // is the model's to word, in their language, and the base has already
      // written down which kitchen it comes from.
      return await thenTheAgent(msg, [], opened);
    }
  }

  if (chosen && wantsServiceMenu(text)) {
    repo.setService(msg.phone, null);
    repo.setBrowsingOutlet(msg.phone, null);
    repo.clearTaxiPicks(msg.phone);
    const reply = serviceMenuReply(msg.phone);
    for (const out of reply) repo.logMessage(msg.phone, 'out', msg.channel, outboundLogBody(out));
    return reply;
  }

  if (!chosen) {
    // Two different things, deliberately kept apart. An ANSWER is a bare "1"
    // or the single word "taxi": nothing was said beyond the choice, so the
    // service opens the way it always has — the place picker for a taxi, the
    // aisles for groceries.
    // JUDGED ON THE WORDS THAT ARE NOT A PLACE. The shop's books hold Bourda
    // Market and Asian Restaurant, so a message naming one matched two
    // services at once and came back as the menu - see `withoutNamedPlaces`.
    const forChoosing = withoutNamedPlaces(text);
    const answered = parseServiceChoice(forChoosing);

    // A REQUEST names its service in passing while saying something else.
    // "I need a car from Regent Street to Timehri" is 42 characters, so it
    // was never an answer to a menu — but it is not a puzzle either, and
    // sending the menu back to it threw away both ends of a trip the
    // customer had already given, making them say it twice to a shop that
    // had just proved it was not listening.
    // AND A PAIR OF PINS NAMES IT WITHOUT A WORD.
    //
    // Reported from the live base with a screenshot. Both ends marked on
    // the map, sent to a conversation where no service had been chosen
    // yet, and the shop answered:
    //
    //     I have both points you sent - one for collection and one for
    //     the drop-off. To price the trip I need to know the areas by
    //     name, since bare coordinates don't tell me the village.
    //
    // The base could name both villages the whole time. Annandale and
    // Bachelor's Adventure, priced at $1,200. What it never did was
    // LOOK: the two-ended branch sits below this menu, so with no
    // service chosen the coordinates went to the model as raw numbers
    // with no note at all, and the model - having nothing - asked for
    // the one thing the base already knew.
    //
    // Only a journey has two ends. A pin pair cannot be groceries, or
    // lunch, or a parcel, so there is nothing here to be ambiguous
    // about and no reason to make somebody answer a menu first.
    const marksATrip =
      Boolean(text) && !msg.location && tripPinsSaid(text) !== null &&
      !repo.taxiAwaitingItsPin(msg.phone);

    const picked = answered ?? namesOneService(forChoosing) ?? (marksATrip ? 'taxi' : null);

    if (!picked) {
      // COUNTED BEFORE IT IS ANSWERED, because the answer is the thing in
      // question. The menu that goes back is byte-identical to the one that
      // went before, with nothing said about what arrived — "9" and a bare
      // thumbs-up both get the same screen twice — and whether that is worth
      // changing is a question about traffic that nobody could answer.
      //
      // So it is recorded rather than guessed at. Words only: a photo or a
      // pin has nothing to read back, and those already get a line of their
      // own below. A button id is recorded, unlike a tap anywhere else in
      // this file, because an id arriving HERE means nothing downstream read
      // it — which is a fault worth seeing rather than one worth hiding.
      if (text && !msg.image && !msg.location) repo.logMenuMiss(msg.phone, text);

      // SOMEBODY TALKING TO THE SHOP IS ANSWERED BY THE SHOP.
      //
      // "Whats up" got "I did not catch which of these that is for" and the
      // same five lines as everybody else. So did "you there?". The agent was
      // never asked - those replies took a tenth of a second, because the
      // base answers a message that names no service by itself, and a message
      // naming no service was every message that was not a number.
      //
      // That made a shop that cannot be spoken to. It answers a car, a
      // basket, a parcel and nothing else, and a person who writes a sentence
      // is handed a list. The menu is the right answer to a number, a tap, a
      // photo or a pin - none of which is somebody talking. It is the wrong
      // answer to a sentence.
      //
      // So a sentence goes to the agent, with the five services named in the
      // note rather than renumbered by the model: the base keeps the
      // numbering, as it does everywhere, and the agent answers in words.
      // This costs a model call on a message that used to cost none, which is
      // the price of a shop that can say good evening back.
      // A SHOP THEY NAMED THEMSELVES IS A SHOP THEY HAVE CHOSEN.
      //
      // "Good evening, i want to order from Fatima's Kitchen" got five
      // replies of pleasantries and never a dish - the words name no service,
      // so the base could not tell which of the five it was, and the agent
      // chatted. The base knew the kitchen by name the whole time: the same
      // reader a scanned sticker goes through reads it out of a sentence.
      //
      // So it opens, exactly as a scan opens it, and the agent is handed the
      // counter's own briefing instead of a list of services.
      if (text && !msg.image && !msg.location) {
        const named = openOutletFromWords(msg.phone, text);
        if (named) return await thenTheAgent(msg, [], named, serviceMenuReply(msg.phone));
      }

      if (text && !msg.image && !msg.location && isASentence(text)) {
        // WHETHER THEY HAVE ALREADY BEEN TOLD WHAT THE SHOP DOES. Measured:
        // three sentences in a row each got the same recital of the four
        // services, which is a loop with better manners, not a conversation.
        // The menu above carries both those words, so this is true from the
        // moment anybody has seen it.
        const toldAlready = repo
          .recentBaseWords(msg.phone, 12)
          .some((b) => /grocer/iu.test(b) && /parcel/iu.test(b));

        const known = placesTheyAskedAbout(text);

        return await thenTheAgent(
          msg,
          [],
          noteForSomebodyTalking(text, toldAlready, known),
          serviceMenuReply(msg.phone),
        );
      }

      // SOMEBODY CHASING AN ORDER THEY ALREADY HAVE IS NOT CHOOSING A
      // SERVICE. "Where the hell is my order you useless idiots" got this
      // menu, and so did the two messages after it - byte-identical, three
      // times, with nothing said about what had arrived, and the last two
      // never reached the agent at all. A complaint names no service, so the
      // base could not tell which of the five it belonged to.
      //
      // The menu is the honest answer to a message naming no service. It is
      // not the honest answer to a customer chasing a delivery: they have an
      // order on this base, the base knows which, and the one thing they
      // asked - where is it - is a question it can answer.
      //
      // ONLY ALONGSIDE AN ORDER THAT EXISTS. "Where is my order" from
      // somebody who has never ordered is a different conversation, and
      // inventing one for them would be worse than the menu.
      if (text && chasesAnOrder(text) && repo.recentOrders(msg.phone, 1).length > 0) {
        // THE ORDER ITSELF, NOT A HINT THAT ONE EXISTS. Handed over with the
        // number and the state the base holds, because the first answer to
        // "where is my order" was "it's written down, and somebody will come
        // back to you" - a promise of a callback to a customer who asked a
        // question the base could already answer.
        const theirs = repo
          .recentOrders(msg.phone, 3)
          .map((o) => `${o.orderNo} (${o.status})`)
          .join(', ');

        // AND THE CONVERSATION STAYS WITH THE AGENT. Without this the next
        // message - "so what you going to do about it?" - named no service
        // either and went back to the menu, so a complaint was answered once
        // and then bounced. "Other" is the service this belongs to; the shop
        // lists it as complaints and the manager, and asking for the menu
        // takes them out of it as it always does.
        repo.setService(msg.phone, 'other');

        return await thenTheAgent(
          msg,
          [],
          `They are chasing an order they already have: ${theirs}. Look it up and tell them where it ` +
            'actually is before anything else. Do not promise that somebody will come back to them ' +
            'about it when the base can tell them now.',
        );
      }

      // Includes the case where their very first message is a photo, a voice
      // note or a pin. Those are not a service choice, and guessing one from a
      // picture would start the wrong job.
      const reply = serviceMenuReply(msg.phone);

      // THEIR PLACE GOES BACK TO THEM, in their own language.
      //
      // A name is not a request: somebody writing "Bourda Market" may want a
      // car there, shopping, lunch or a parcel sent, and the shop cannot tell
      // which - so the menu IS the honest answer. Answering a name with
      // nothing but the menu is not, because it reads as a shop that did not
      // look at the message. The name is read back above the same menu, in
      // one message rather than two.
      const named = placeNamedAlone(text);
      const first = reply[0];
      if (named && first && first.kind === 'text') {
        reply[0] = {
          ...first,
          text: `${t('named_a_place', languageFor(msg.phone), { place: named })}\n\n${first.text}`,
        };
      }
      // THE LINE THAT USED TO GO HERE IS GONE. It said "I did not catch which
      // of these that is for", to stop the base sending a byte-identical menu
      // back in silence - and on "whats up" it read as "I do not understand
      // you", which is worse than the silence it replaced. The fault it was
      // aimed at is answered properly above now: a sentence goes to the agent
      // and gets a reply, so nothing that can be talked to reaches this menu
      // twice. What is left here is a number, a tap, a photo or a pin, and
      // none of those is owed an apology.

      if (msg.image || msg.location || !text) {
        reply.push({
          kind: 'text',
          text: 'Pick a number first and then send that again — I’ll read it properly once I know which service you want.',
        });
      }
      for (const out of reply) repo.logMessage(msg.phone, 'out', msg.channel, outboundLogBody(out));
      return reply;
    }

    repo.setService(msg.phone, picked);
    // The conversation starts here, not at the menu: the agent's first turn
    // should be the service opening, with none of the menu in its history.
    repo.resetConversation(msg.phone);

    // Last trip's ends must never start this one.
    if (picked === 'taxi') repo.clearTaxiPicks(msg.phone);

    // AND THIS TRIP'S ENDS ARE WRITTEN DOWN WHERE THEY WERE SAID.
    //
    // "How much for a car to Timehri airport at 4 in the morning" opened the
    // taxi service, and the base kept nothing: both ends empty. The customer
    // gave the pickup next, and the base - knowing no destination - asked
    // where they were going, which they had said in their first message. The
    // base could read it the whole time: that sentence resolves to Timehri,
    // settled, through the same reader the rest of the taxi uses.
    //
    // Saved here, in the one place a service opens from a request, rather
    // than left to the agent to pass on. The reader is the base's and the
    // words are the customer's; asking twice for something already said is
    // the shop proving it was not listening.
    // NOT FROM A PIN PAIR'S TEXT. "Pickup pin: 6.78, -58.03" is
    // coordinates, not a name, and anything this reader made of those
    // words would be written to `taxiPicks` - which OUTRANKS the pins
    // themselves in `endsKnown`. The pins are filed by the branch below,
    // from the numbers, which is where they belong.
    if (picked === 'taxi' && text && !marksATrip) {
      const opening = resolveEnds(text);
      for (const side of ['from', 'to'] as const) {
        const end = opening[side];
        if (end && end.kind === 'settled' && !end.fromPin && end.place) {
          // THE WORDS THEY WROTE, as everywhere else in the taxi - "Stabroek
          // Market" is more use to a chauffeur than the village it prices
          // from, and `fareBetween` reads the village out of the words again
          // anyway.
          //
          // Except where the span carries something that is not a name.
          // "Timehri airport at 4 in the morning" is a place with a booking
          // time stuck to it, and writing that down as the destination puts
          // the time on the fare card as though it were part of a village.
          //
          // A NAME IN THE BOOKS IS KEPT WHATEVER IS IN IT. Swept over all
          // 1,669 names: exactly one reads as a time to the reader below -
          // the North East La Penitence NIGHT Centre - and losing that
          // landmark to its village would be this guard doing harm on the one
          // name it was never aimed at.
          const span = (end.said || '').trim();
          const keep =
            span !== '' && (isAName(span) || timeAsked(span).silent) ? span : end.place;
          repo.setTaxiPick(msg.phone, side, keep);
        }
      }
    }

    if (picked === 'parcel') {
      noteParcelUplift(msg.phone, text);

      // AND THE JOURNEY IS WRITTEN DOWN, exactly as a taxi's ends now are.
      //
      // "De Campbellville para Diamond" - and then, two messages later, "how
      // much altogether?" answered with a QUESTION: is the delivery in
      // Diamond, is that right? They had said so themselves. The base held
      // nothing: no ends, no fee, so there was nothing to price with, and the
      // agent did the only honest thing left and asked again.
      //
      // Both ends had been given in one breath and the tariff prices that
      // journey at $1,700. `settleDeliveryPlace` is what a TAPPED place calls,
      // so a typed one now calls it too - the quote becomes a promise the
      // order cannot be charged above, which is the whole point of agreeing a
      // fee rather than mentioning one.
      const ends = text ? resolveEnds(text) : { from: null, to: null };
      const going = ends.to;
      if (going && going.kind === 'settled' && going.place && repo.feeAgreed(msg.phone) < 0) {
        settleDeliveryPlace(msg.phone, going.place);
      }
    }

    if (answered) {
      const lang = languageFor(msg.phone);

      // A taxi opens with the place picker rather than a question in words.
      // The shorter opening goes with it: the long one asks for both ends and
      // the time at once, which reads as a demand when the next message is a
      // list answering the first half of it.
      //
      // IN ONE MESSAGE, not two. It was a text saying a car was on the way
      // and the fare would come first, and then a second message asking
      // where to collect from — two notifications, two bubbles and two
      // timestamps for one thought, where the first of them asks nothing and
      // cannot be answered. The picker's body holds both.
      //
      // Only when there is a tariff to pick from. A base running on the flat
      // fee has no places to list, and an empty picker is worse than the
      // question it replaced.
      const reply: OutboundMessage[] =
        picked === 'taxi' && pickerAvailable()
          ? // THE MAP OPENS THE TAXI NOW, and the picker is what is left
            // when there is no map. See `taxiMapAsk`.
            (() => {
              const map = taxiMapAsk('from', lang, t('opening_taxi_picked', lang));
              return map.length > 0
                ? map
                : [endPicker(msg.phone, 'from', lang, t('opening_taxi_picked', lang))];
            })()
          : picked === 'grocery'
            ? // A shop's answer to "what do you sell?" is its aisles. The
              // sentence that used to open this - "tell me what you need" -
              // is an invitation to somebody who already knows and a blank
              // wall to somebody who does not, so the shelves come first and
              // the invitation is one line inside them.
              [aislesMessage(msg.phone, lang)]
            : picked === 'restaurant'
              ? kitchensOpening(msg.phone, lang)
              : [{ kind: 'text', text: serviceOpening(picked, lang) }];

      return shopAnswered(msg, reply, text);
    }

    // A request carries on to the agent with every word of it intact, which
    // is the whole point of reading it. The opening above would ask for what
    // they have already told us — both ends of a trip, in the case that
    // started this — so it is skipped, and the picker with it. Nothing here
    // returns: the message falls through to whatever would have answered it
    // had the menu never been in the way.
  }

  /* ----------------------------- both ends of a trip, marked on the map */

  // A JOURNEY THAT ARRIVES AS TWO LINES OF TEXT.
  //
  // The map page cannot send a WhatsApp location and cannot send two, so
  // a passenger who marked both ends hands them back written out. This
  // files them as the pins they are, which is all the rest of the base
  // needs: `priceableEnd` snaps each to the nearest village inside the
  // pin tolerance and the tariff prices the trip from there.
  //
  // BEFORE the agent and before the picker, for the same reason the
  // driver's destination answer is: the passenger has already answered
  // both questions, and asking either again is the "I put in my pickup
  // and it still asks" complaint.
  //
  // NOT WHEN A BOOKED TRIP IS WAITING FOR ITS PIN. There the late pin
  // belongs to the job somebody is holding, and that path reads it below
  // - two rules about one pin is how a pin reaches the wrong trip.
  {
    const bothEnds = text && !msg.location ? tripPinsSaid(text) : null;
    if (bothEnds && !repo.taxiAwaitingItsPin(msg.phone)) {
      const lang = languageFor(msg.phone);
      const apart = straightKm(bothEnds.from, bothEnds.to);
      // The same guard the single pin gets, for the same fault: a trip
      // of fifty metres is a passenger who moved one end and not the
      // other, and the chauffeur is the one who finds out.
      if (apart < SAME_SPOT_KM) {
        const how = `${Math.max(10, Math.round(apart * 1000))} m`;
        return shopAnswered(
          msg,
          [{ kind: 'text', text: t('spot_same_as_pickup', lang, { km: how, nl: chr10 }) }],
          '(marked both ends on the map)',
        );
      }
      repo.addParcelPin(msg.phone, { ...bothEnds.from, label: '' }, 'pickup');
      repo.addParcelPin(msg.phone, { ...bothEnds.to, label: '' }, 'destination');
      console.log(
        `[taxi] ${msg.phone} marked both ends ${formatCoordinates(bothEnds.from)} -> ` +
          `${formatCoordinates(bothEnds.to)}`,
      );
      // Read back through the ordinary step, so both ends are named and
      // the fare is quoted in the one message - never taken in silence.
      const step = nextStep(msg.phone, lang, t('spot_saved_both', lang));
      if (step.kind === 'reply') {
        return shopAnswered(msg, step.outbound, '(marked both ends on the map)');
      }
      return thenTheAgent(msg, [], step.note);
    }
  }

  /* ------------------------------ a destination the driver has raised */

  // Settled here, before the agent and before the picker, because it is the
  // fare gate doing its job: the passenger was shown two figures and these
  // are the two answers. Nothing on the trip moved when the driver raised
  // it; this is where it moves, or does not.
  if (destAnswer(text)) {
    const answer = destAnswer(text)!;
    const open = repo.openProposalFor(msg.phone);
    const lang = languageFor(msg.phone);

    if (!open) {
      // Tapped twice, or tapped after it was settled some other way. Say so
      // rather than acting on a proposal that is no longer there.
      return shopAnswered(msg, [{ kind: 'text', text: t('dest_gone', lang) }], answer.said);
    }

    const order = repo.findOrder(open.orderNo);
    if (answer.ok) {
      repo.changeTaxiDestination(open.orderNo, open.place, open.fare > 0 ? open.fare : 0);
      repo.clearDestProposal(open.orderNo);
      void tellDriverOfNewDestination(open.orderNo).catch((err) =>
        console.error('[taxi] could not tell the driver the change was agreed:', err),
      );
      return shopAnswered(
        msg,
        [
          {
            kind: 'text',
            text: t('dest_changed', lang, {
              place: open.place,
              fare: open.fare > 0 ? money(open.fare) : t('taxi_fare_with_driver', lang),
            }),
          },
        ],
        answer.said,
      );
    }

    repo.clearDestProposal(open.orderNo);
    void tellDriverDestKept(open.orderNo).catch((err: unknown) =>
      console.error('[taxi] could not tell the driver the change was refused:', err),
    );
    return shopAnswered(
      msg,
      [
        {
          kind: 'text',
          text: t('dest_kept', lang, {
            place: order?.address || 'where you were going',
            fare: order && order.quotedFare > 0
              ? money(order.quotedFare)
              : t('taxi_fare_with_driver', lang),
          }),
        },
      ],
      answer.said,
    );
  }

  /* --------------------------------------------------- taxi place picker */

  // An end the passenger was asked to TYPE, answered.
  //
  // Read BEFORE the tapped rows below, and only for text that is not a tap.
  // Tapping "Type the name" is what sets the marker, and its own reply is a
  // note to the agent — so running this first, on a tap, would have the
  // shop swallow its own instructions as the address.
  //
  // Taken whatever it says, because they were asked for it: "Lot 5 Public
  // Road" is a perfectly good pickup and the tariff has never heard of it.
  // A name the tariff does know is stored as the tariff spells it, so the
  // trip prices; anything else is stored as written, and the driver agrees
  // the fare in the car. Either way the exact spot is offered next, which is
  // the whole point of taking an address the shop cannot price.
  // Neither of the two blocks below may run while a taxi is already on the
  // road. book_taxi clears the picker when it books, so a passenger saying
  // "actually, Buxton" looks identical to one starting a fresh trip — and
  // Buxton was taken as the PICKUP of a booking that did not exist, asked
  // for its exact spot, and then asked where they were going. They had
  // already said. They were changing it, which is change_destination's job
  // and therefore the agent's.
  const onTheRoad = chosen === 'taxi' ? repo.liveTaxi(msg.phone) : null;

  if (chosen === 'taxi' && !onTheRoad && text && !msg.location && !isPickerId(text)) {
    const typing = repo.typingEnd(msg.phone);
    if (typing) {
      const lang = languageFor(msg.phone);
      const said = text.trim().slice(0, 160);
      const found = findZone(said);
      const place = found.kind === 'found' ? found.match.place : said;

      repo.setTypingEnd(msg.phone, '');
      repo.setTaxiPick(msg.phone, typing, place);
      return afterSettling(msg, typing, place, lang, said);
    }
  }



  // A tapped row, read here rather than by the model. The id carries a
  // corridor and a page, which no 24-character title could, and the places
  // themselves come straight out of the tariff — so there is nothing for a
  // language model to add except the chance of a different village coming
  // back. Only a finished choice reaches the agent, as a note.
  /* ----------------------------------------- the shop's own checkout */

  // HOW BIG THE PARCEL IS, tapped off the base's own list.
  //
  // Read here and not by the model for the reason every price is: the four
  // sizes and what each adds are the base's, the figure is worked out by the
  // same function that quotes and charges it, and a model inventing a fifth
  // size or a different step would be inventing money. The read-back carries
  // the new total, because a size tapped without a figure coming back is the
  // customer wondering what they just agreed to.
  // A SIZE THEY TYPED IS STILL THE SIZE.
  //
  // Measured from a Portuguese parcel: "uma mala grande" - a large suitcase -
  // was answered with "perfeito, anotado", and the draft's size stayed EMPTY.
  // Two messages later "quanto custa ao todo?" was answered "$1,700", the
  // journey alone, with the $1,400 that a large one adds nowhere in it. Worse
  // than a wrong number: that figure is AGREED, and `create_parcel_job`
  // refuses to charge above an agreed fee, so the shop had promised to carry
  // a suitcase at the price of an envelope.
  //
  // `sizeOf` reads all four sizes in all four languages and nothing called it
  // - the size was only ever read off a TAPPED button, which is the same
  // fault as the one the typed-button reader fixed for every other button in
  // the shop.
  //
  // WRITTEN DOWN, NOT ANSWERED. The tap below returns the read-back and the
  // new total, because a tap means nothing else. Words can be an answer to
  // some other question with a size inside them - "uma mala grande" is also
  // the CONTENTS - so these are saved quietly and the turn carries on to
  // whoever was waiting for it, with the money now right.
  if (!isSizeId(text) && repo.getService(msg.phone) === 'parcel') {
    const typed = sizeOf(text);
    if (typed && repo.getParcelDraft(msg.phone).size !== typed) {
      // Written and re-agreed in one, through the function that owns both.
      sizeWrittenDown(msg.phone, typed);
    }
  }

  if (isSizeId(text)) {
    const size = readSizeId(text);
    const lang = languageFor(msg.phone);
    if (size && repo.getService(msg.phone) === 'parcel') {
      // Written and re-agreed in one, through the function that owns both,
      // so the figure the customer now sees is the figure
      // `create_parcel_job` will charge - it refuses to charge more.
      const settled = sizeWrittenDown(msg.phone, size);
      if (settled) {
        return shopAnswered(
          msg,
          [{
            kind: 'text',
            text: t('parcel_size_got', lang, {
              size: sizeInWords(size, lang),
              fee: money(settled.fee),
            }),
          }],
          `[They tapped *${sizeInWords(size, 'en')}* for the parcel's size. The delivery is now ` +
            `${money(settled.fee)} — the journey ${settled.pricedBy || `to ${settled.place}`} plus ` +
            `${money(settled.sizeUplift)} for the load. The base has ALREADY told them that figure: do not ` +
            `repeat it. Carry on with the booking.]`,
        );
      }
      // Sized before the village was settled, which is the other order a
      // conversation can arrive in. Nothing to quote yet, so say nothing
      // about money and let the agent ask where it is going.
      text =
        `[They tapped *${sizeInWords(size, 'en')}* for the parcel's size, and it is written down. ` +
        `Where it is going is still not settled, so there is no figure yet — ask for the destination.]`;
    }
  }

  // BEFORE the fixed checkout sequence below, which would otherwise swallow
  // it: that sequence reads every tap arriving mid-booking as one of its own
  // six steps, and a size is not one of them - the tap was written down
  // nowhere and the parcel reached the gate still unsized.
  // A fixed sequence, run here rather than by the model: the place, the pin,
  // the street if there was no pin, anything for the door, a name if the
  // shop has none, and the price with its three answers. Every one of those
  // is a question with a right answer and no judgement in it.
  //
  // Before the delivery list below, because a tapped row means something
  // more here than it does on its own: it is one step of six, and the step
  // after it is decided by this block.
  {
    const step = repo.checkoutStep(msg.phone);
    if (step) {
      const lang = languageFor(msg.phone);
      const ask = (out: OutboundMessage, said: string): OutboundMessage[] =>
        shopAnswered(msg, [out], said);

      // The price, answered.
      if (isGateId(text)) {
        if (text === GATE_CANCEL) {
          cancelCheckout(msg.phone);
          return shopAnswered(msg, [{ kind: 'text', text: t('checkout_cancelled', lang) }], text);
        }
        if (text === GATE_CHANGE) {
          // The address only. The basket has not changed and asking about it
          // again would be the shop wasting their time over a figure they
          // did not like.
          return ask(askPlace(msg.phone, lang, '', false, true), describeTap(text));
        }
        const placed = await placeTheOrder(msg.phone, lang);
        return shopAnswered(msg, placed, text);
      }

      // AND A PLAIN YES IS THE SAME ANSWER.
      //
      // The gate asks "Shall I place it?" - a question with two answers in
      // plain words - and then read only the words printed on the button.
      // "yes", "ok", "sure, go ahead" all put the same card up again. See
      // `saidYes`: exact words only, so a sentence with a time or another
      // dish in it still goes where it was going.
      // THE WORD THEY WERE TOLD TO TYPE.
      //
      // Read at every step, not only the card that invites it: somebody who
      // decides against an order does not go back to the card first. It
      // ends the checkout and leaves the basket alone, which is what the
      // button always did, and says so.
      if (saysCancel(text)) {
        cancelCheckout(msg.phone);
        return shopAnswered(msg, [{ kind: 'text', text: t('checkout_cancelled', lang) }], text);
      }

      if (step === 'gate' && saidYes(text)) {
        const placed = await placeTheOrder(msg.phone, lang);
        return shopAnswered(msg, placed, text);
      }

      // A row off the list of places.
      if (isPickerId(text)) {
        const tapped = readPick(text);
        const result = handleDropPick(msg.phone, text, lang);

        if (tapped?.kind === 'place' && result?.kind === 'reply') {
          repo.setCheckoutStep(msg.phone, 'pin');
          return shopAnswered(msg, result.outbound, describeTap(text));
        }
        if (tapped?.kind === 'skip') {
          return ask(nextAfter(msg.phone, 'skip', lang), describeTap(text));
        }
        if (result?.kind === 'reply') {
          return shopAnswered(msg, result.outbound, describeTap(text));
        }
        if (result?.kind === 'menu') {
          endCheckout(msg.phone);
          repo.setService(msg.phone, null);
          const menu = serviceMenuReply(msg.phone);
          for (const out of menu) repo.logMessage(msg.phone, 'out', msg.channel, outboundLogBody(out));
          return menu;
        }
        // Type the address: out of the list, still in checkout.
        repo.setCheckoutStep(msg.phone, 'place');
        return shopAnswered(msg, [{ kind: 'text', text: t('pick_type_hint', lang) }], describeTap(text));
      }

      // The exact spot, arriving. Saved HERE, because this block runs
      // before the one that ordinarily saves a pin - and a checkout that
      // moved on without writing it down reached the gate with nothing for
      // the associate to steer by, which place_order rightly refuses.
      // The two answers to "that street is in another village", read here
      // with the pin's own pair for the same reason: they arrive as taps
      // while the step is still waiting for a street.
      if (text === STREET_AGAIN) {
        const going = (chosen === 'parcel'
          ? repo.getParcelDraft(msg.phone).zone
          : repo.getCustomer(msg.phone).deliveryZone) || '';
        return ask(askStreet(msg.phone, going, lang), 'Fix the address');
      }
      {
        const moveTo = streetMoveTo(text);
        if (moveTo !== null) {
          // They tapped the wrong row off a list of 185 places; the street
          // was right all along. The village moves to the one their address
          // names and is re-priced under it — a parcel from both ends, as
          // ever — and the door already written down now belongs to the
          // place it is in.
          const settled = settleDeliveryPlace(msg.phone, moveTo);
          if (settled) {
            if (chosen !== 'parcel' && !repo.basketDetails(msg.phone).recipientName) {
              repo.setAddressZone(msg.phone, settled.place);
            }
            return ask(nextAfter(msg.phone, 'street', lang), `Change it to ${settled.place}`);
          }
          // The tariff has stopped carrying it between the message and the
          // tap. The list, rather than a figure nobody can stand behind.
          return ask(askPlace(msg.phone, lang, '', false, true), `Change it to ${moveTo}`);
        }
      }

      // The two answers to "that pin does not look like the place you
      // chose". Read before the pin branch below, because they arrive as
      // taps while the step is still waiting for one.
      if (text === PIN_KEEP) {
        return ask(nextAfter(msg.phone, 'pin', lang), describeTap(text));
      }
      if (text === PIN_AGAIN) {
        // The pin they sent is dropped: it is the one they have just said is
        // wrong, and leaving it on the record would have the next question
        // answered by the mistake.
        if (chosen !== 'parcel' && !repo.basketDetails(msg.phone).recipientName) {
          repo.clearLocationPin(msg.phone);
        }
        return shopAnswered(
          msg,
          [{ kind: 'location_request', text: t('spot_prompt_to', lang), side: 'drop' }],
          describeTap(text),
        );
      }

      // A PIN ANSWERING THE VILLAGE QUESTION, which could not answer it
      // before.
      //
      // PATRICE: "for restaurant orders create the opportunity for the
      // customer to only use a pin, similar to that used for taxi
      // booking, to select destination for the delivery." They could
      // not: a pin was read only at the SPOT step, which comes after
      // the village has been named, so every delivery needed words
      // first and the map was never an answer on its own.
      //
      // The pin names the village itself - `priceableEnd` snaps it to
      // the nearest priced one, which is what prices the delivery - and
      // then stands as the door as well, so one tap answers both
      // questions.
      //
      // THE VILLAGE IS READ BACK WITH ITS PRICE BEFORE ANYTHING IS
      // PLACED, and that matters more here than for a taxi. Measured:
      // a door in Mon Repos snaps to Le Ressouvenir, $2,600 where the
      // typed village is $2,700. The associate navigates by the pin so
      // the door is exact either way, but the NAME and the CHARGE can
      // both differ from what the customer would have said - so they
      // see them on the card and can correct them.
      if (msg.location && step === 'place') {
        const snapped = priceableEnd('', {
          latitude: msg.location.latitude,
          longitude: msg.location.longitude,
        });
        const settledByPin = snapped.place ? settleDeliveryPlace(msg.phone, snapped.place) : null;
        if (settledByPin) {
          // The door, filed exactly as the spot step files it, so one
          // rule governs where a delivery pin is kept.
          if (chosen === 'parcel') repo.addParcelPin(msg.phone, msg.location, 'destination');
          else if (repo.basketDetails(msg.phone).recipientName) {
            saveReceiverDoor(msg.phone, settledByPin.place, { pin: msg.location });
          } else {
            recordLocationPin(msg.phone, msg.location);
            repo.setPinZone(msg.phone, settledByPin.place);
          }
          repo.setCheckoutStep(msg.phone, 'pin');
          return ask(nextAfter(msg.phone, 'pin', lang), '(marked the delivery spot on the map)');
        }
        // A PIN NOWHERE NEAR A PRICED VILLAGE is not an answer, and
        // saying so beats filing it: the question stands, with the map
        // still beside it.
        return ask(askPlace(msg.phone, lang), '(sent a spot with no price near it)');
      }

      if (msg.location && step === 'pin') {
        // A parcel's pin is the RECIPIENT's door, not the customer's. Saving
        // it against the customer would quietly move where next week's
        // groceries go, which is the fault this split exists to prevent.
        // Does it agree with the village they chose? Asked before the
        // sequence moves on, because every step after this one is about
        // money and names, and none of them would notice.
        const going = (chosen === 'parcel'
          ? repo.getParcelDraft(msg.phone).zone
          : repo.getCustomer(msg.phone).deliveryZone) || '';
        const verdict = checkPin(msg.location, going);

        if (chosen === 'parcel') repo.addParcelPin(msg.phone, msg.location, 'destination');
        else if (repo.basketDetails(msg.phone).recipientName) {
          // The receiver's door, kept with the basket. On the customer's
          // record it would send next week's shopping to Jenny's.
          saveReceiverDoor(msg.phone, going, { pin: verdict.state === 'ok' ? msg.location : null });
        } else {
          recordLocationPin(msg.phone, msg.location);
          // Which village this pin is FOR — and only when it really is.
          //
          // A pin carries no address, so without this the next order cannot
          // tell whether the one on file is the door it is going to or a
          // door in another part of the country. But a pin that does not
          // match the village must not be blessed with it either: doing
          // that made the next question think the shop had a door. Somebody
          // who pinned Uitvlugt for a Mocha delivery and then replied
          // `skip` went straight to the price with no street asked and that
          // pin still on the order.
          repo.setPinZone(msg.phone, verdict.state === 'ok' ? going : '');
        }
        if (verdict.state === 'elsewhere') {
          return ask(pinLooksWrong(going, verdict, lang), '(sent their location)');
        }
        return ask(nextAfter(msg.phone, 'pin', lang), '(sent their location)');
      }

      // A tap that has arrived at the wrong step - a button from a message
      // further back, or one sent before the step moved on. It must never
      // be WRITTEN DOWN as an answer: without this, `drop:note:none`
      // landing while the street was being asked for became somebody's
      // address, and the associate was sent to a button id.
      const ourId = isPickerId(text) || isCheckoutId(text);
      if (ourId) return ask(nextAfter(msg.phone, 'name', lang), describeTap(text));

      if (text) {
        // Typed instead of tapped, which the list always offers.
        if (step === 'place') {
          // "MY USUAL ADDRESS", SAID TO THE QUESTION ITSELF.
          //
          // It worked already, and took 7.2 seconds, because it fell
          // through to the model - the slowest and least certain step in a
          // checkout whose every other step the base answers in 0.0s. The
          // words are plain and the answer is on file; there is nothing
          // here for a model to weigh up.
          if (saysUsualAddress(text) && repo.addressZone(msg.phone) !== '') {
            return ask(askPlace(msg.phone, lang), text);
          }
          const settled = settleDeliveryPlace(msg.phone, text);
          if (settled) {
            // THE DOOR IN THE SAME BREATH, ON THIS PATH TOO.
            //
            // The last fix read the door out of a village a customer had
            // mentioned BEFORE being asked. This is the other doorway: the
            // village typed as the ANSWER to the question, which is the
            // commoner one of the two. MEASURED in a real conversation
            // straight afterwards - "Lot 12 Sheriff Street, Campbellville"
            // typed here was priced at Campbellville and then the street
            // was asked for anyway, of somebody who had just given it.
            //
            // Same reader, same writer as the other path, so there is one
            // idea of what a door is and it cannot drift.
            const door = doorSaidWithThePlace(text, settled.place);
            if (door !== null) {
              writeTheDoorDown(msg.phone, door, chosen === 'parcel');
            }
            // AND THE WAY IN, WHICH IS NOT THE DOOR. A canal between the
            // village and the road that reaches it; see `accessRouteSaid`.
            const wayIn = accessRouteSaid(text, settled.place);
            if (wayIn) rememberTheWayIn(msg.phone, wayIn);
            repo.setCheckoutStep(msg.phone, 'pin');
            // And the door is said back here too. Somebody who types their
            // village, with a door already on file for it, is never asked
            // for a street - rightly - and so never sees the address their
            // food is going to until the final card.
            return ask(
              sayTheDoorBack(
                msg.phone,
                lang,
                settled.place,
                spotAsk('drop', settled.place, lang, money(settled.fee), false,
                  repo.basketDetails(msg.phone).recipientName),
                door === null,
              ),
              text,
            );
          }
          // Not a place the tariff carries. The list again, rather than a
          // third round of asking in words - BUT NEVER IN SILENCE.
          //
          // "8am tomorrow" and then "Patrice" each got this same screen back,
          // byte for byte, three times running, with nothing said about what
          // had arrived and both facts thrown away. The base could read them
          // perfectly well: the time reader gives hour 8 for "8am tomorrow"
          // and goes silent for a name, a payment word or a shopping list. It
          // had everything it needed to say "8am tomorrow, noted" and said
          // nothing instead. Same fault as the service menu repeating itself,
          // one step further in.
          //
          // A time is also KEPT, on the note that travels with the order, so
          // the associate knows when they are wanted and nobody is asked
          // twice. Whatever else it is gets read back and no more: the
          // question has to stand, because an area is the one thing that
          // prices a delivery.
          const heard = timeAsked(text);
          let saidBack: string;
          if (!heard.silent) {
            const already = repo.checkoutNote(msg.phone);
            const line = t('drop_wants_at', lang, { said: text });
            if (!already.includes(text)) {
              repo.setCheckoutNote(msg.phone, already === '' ? line : `${already} ${line}`);
            }
            saidBack = t('drop_heard_time', lang, { said: text });
          } else if (isAName(text)) {
            // A PLACE THE BOOKS KNOW AND THE TARIFF CANNOT PRICE - a landmark
            // rather than a village, like Stabroek Market. `isAName` asks the
            // books of PLACES, not of people, so this is the honest branch
            // for it: say we know the spot and ask which area it sits in,
            // because the area is what prices a delivery. Never "I do not
            // know that place" - a dead end loses the order.
            saidBack = t('drop_heard_place', lang, { said: text });
          } else {
            saidBack = t('drop_heard_other', lang, { said: text });
          }
          return ask(
            askPlace(msg.phone, lang, `${saidBack} ${t('drop_still_need', lang)}`),
            text,
          );
        }
        if (step === 'street') {
          // "skip" is not somewhere to drive to. It was being saved as the
          // address, verbatim, and kept on the customer's record afterwards.
          // The question stands, because nothing else can answer it: there
          // is no pin and no street, and the order cannot be placed without
          // one of them.
          if (saysSkip(text)) {
            // THE WORD THE SHOP ITSELF OFFERED, one message earlier, on the
            // map question - and by now the map IS skipped, which is why it
            // does nothing here. A Spanish customer typed "omitir" and got
            // this question back word for word, twice. The question still
            // stands, because there is no pin and no street and an order
            // cannot be placed without one of them, but it says why.
            return ask(
              askStreet(
                msg.phone,
                repo.getCustomer(msg.phone).deliveryZone || '',
                lang,
                t('street_skip_already', lang),
              ),
              text,
            );
          }
          // Changed the subject rather than answered the question. "I need
          // another order" was being saved as the address, verbatim, and an
          // associate sent to a sentence.
          //
          // The sequence stands down and the agent takes the message, which
          // is what the customer was asking for. The basket is untouched, so
          // checkout can start again when they are ready — and starting
          // again is cheaper than a delivery to a sentence.
          if (looksLikeARequest(text)) {
            endCheckout(msg.phone);
            // No return: this falls through to the agent, with the words the
            // customer actually said.
          } else if (
            // A BUTTON THE SHOP ITSELF PUT IN FRONT OF THEM, typed a beat
            // late. The word list above holds the ones in use today; this
            // holds every one the shop ever adds, without anybody having to
            // remember to add it twice. A tap that arrives as words is a tap,
            // not a doorstep.
            repo
              .buttonsShown(msg.phone)
              .some((b) => b.title.trim().toLowerCase() === text.trim().toLowerCase())
          ) {
            return [
              {
                kind: 'text',
                text: t('checkout_not_a_door', languageFor(msg.phone), {
                  said: text.trim().slice(0, 40),
                  place: repo.getCustomer(msg.phone).deliveryZone || '',
                }),
              },
            ];
          } else if (looksLikeAPersonsName(text) && !repo.getCustomer(msg.phone).name) {
            // THEIR OWN NAME, A QUESTION EARLY.
            //
            // Found by walking the whole thing through as a customer. Asked
            // for the street at Campbellville they typed "Anita Persaud",
            // and the base took it as the door without a word, then asked
            // for the name as though nothing had been said. ORD-00066 was
            // booked reading "For Anita Persaud, at Anita Persaud", and an
            // associate would have been sent to Campbellville with a
            // person's name and no door to look for.
            //
            // So it is NOT thrown away and NOT taken in silence: it goes
            // down as the name, which is the next thing this checkout asks
            // for anyway, is said back so they can see it, and the street
            // is asked for again. The step does not move, so whatever they
            // send next is still read as the door - and the confirmation
            // card names both before anything is placed.
            const given = tidyPersonName(text.trim().slice(0, 40));
            repo.saveCustomer(msg.phone, { name: given });
            return ask(
              askStreet(
                msg.phone,
                repo.getCustomer(msg.phone).deliveryZone || '',
                lang,
                t('street_took_as_name', lang, { said: given }),
              ),
              text,
            );
          } else if (scanThenMore(text) !== null) {
            // AN ORDER IS NOT AN ADDRESS.
            //
            // A customer part-way through checkout who goes back to the
            // menu page, builds a second order and sends it was having the
            // WHOLE SENTENCE written down as their front door: the card
            // read "For Anita Persaud, at Menu for Fatima's Kitchen,
            // please. 2x Mixed Meat Soup." An associate would have been
            // sent to a street made of a food order.
            //
            // Recognised by the same reader that opens a kitchen from a
            // scan, so there is no second idea of what an order looks like
            // to drift from the first.
            return [
              {
                kind: 'text',
                text: t('checkout_order_not_a_door', languageFor(msg.phone), {
                  place:
                    (chosen === 'parcel'
                      ? repo.getParcelDraft(msg.phone).zone
                      : repo.getCustomer(msg.phone).deliveryZone) || '',
                }),
              },
            ];
          } else if (!timeAsked(text).silent || saidYes(text)) {
            // A TIME IS NOT A DOOR, AND NEITHER IS YES.
            //
            // FOUND BY RUNNING A REAL CONVERSATION THROUGH THE BASE. Asked
            // for the street at Kitty, the customer typed "yes but make it
            // 6pm" - and the card went out reading "For Ramesh Singh, at
            // yes but make it 6pm". It has a digit in it and some letters,
            // so the door tests let it through; the 6pm, the one thing they
            // were actually asking for, was thrown away with it. An
            // associate would have been sent to a sentence.
            //
            // The gate one step later already knows how to file a time
            // against an order. This does the same, so the request is KEPT
            // and said back, and the question stands - because a time is
            // not somewhere to drive to and the order still has no door.
            const when = text.trim().slice(0, 60);
            const heard = timeAsked(text);
            if (!heard.silent) {
              // WHERE THE GATE PUTS IT, which is not the same place for a
              // parcel and for a basket. Writing a basket's time to the
              // checkout note said "noted, that goes on the order" and then
              // printed no Wanted line on the card - saying it was kept and
              // keeping nothing, which is the fault this branch exists to
              // cure. Caught by walking it through before shipping.
              if (chosen === 'parcel') {
                const had = repo.checkoutNote(msg.phone);
                const line = t('drop_wants_at', lang, { said: when });
                if (!had.includes(when)) {
                  repo.setCheckoutNote(msg.phone, had === '' ? line : `${had} ${line}`);
                }
              } else {
                repo.saveBasketDetails(msg.phone, { deliverNote: when, deliverAt: '' });
              }
            }
            return ask(
              askStreet(
                msg.phone,
                (chosen === 'parcel'
                  ? repo.getParcelDraft(msg.phone).zone
                  : repo.getCustomer(msg.phone).deliveryZone) || '',
                lang,
                heard.silent
                  ? t('checkout_not_a_door', lang, {
                      said: when.slice(0, 40),
                      place:
                        (chosen === 'parcel'
                          ? repo.getParcelDraft(msg.phone).zone
                          : repo.getCustomer(msg.phone).deliveryZone) || '',
                    })
                  : t('drop_heard_time', lang, { said: when }),
              ),
              text,
            );
          } else if (cannotBeADoor(text)) {
            // Answered a different question in the same checkout - "cash",
            // "yes", "taxi". Saved verbatim, this put "cash" in the base as
            // somebody's address and printed "For Patrice, at cash" on the
            // card that goes to the associate. Found by running a real
            // conversation through the base rather than by a check.
            //
            // Read back rather than ignored, so they can see what the base
            // heard and why it is asking again. The step does not move, so
            // the next line they send is still taken as the door.
            return [
              {
                kind: 'text',
                text: t('checkout_not_a_door', languageFor(msg.phone), {
                  said: text.trim().slice(0, 40),
                  place:
                    (chosen === 'parcel'
                      ? repo.getParcelDraft(msg.phone).zone
                      : repo.getCustomer(msg.phone).deliveryZone) || '',
                }),
              },
            ];
          } else {
            // ONE WAY TO WRITE A DOOR DOWN, shared with the door a customer
            // gives in the same breath as the village. Two paths writing
            // doors their own way would drift, and the drift would be
            // silent until an associate stood in the wrong street.
            const { going, elsewhere } = writeTheDoorDown(msg.phone, text, chosen === 'parcel');

            // The step stays at `street`, so a corrected address typed
            // instead of tapped is still read as the answer to this question.
            if (elsewhere) return ask(streetLooksWrong(msg.phone, going, elsewhere, lang), text);
            return ask(nextAfter(msg.phone, 'street', lang), text);
          }
        }
        // Typed where the pin was offered: that is the doorstep note, and
        // it goes down as one. The three answers to that message are a pin,
        // Skip, or words - asking for the words separately was a fourth
        // question between a village and a price.
        if (step === 'pin' || step === 'note') {
          // Declining in words, which is the only way to decline once the
          // map is asked for directly: WhatsApp's own location request
          // carries exactly one button, its own. Read as the tap it stands
          // for rather than written down as a doorstep note — the
          // associate's card was carrying instructions reading `skip`.
          if (saysSkip(text)) return ask(nextAfter(msg.phone, 'skip', lang), text);
          // On both, because one line can hold both: "blue gate, and no onions".
          if (chosen !== 'parcel' && isForTheKitchen(text)) addKitchenNote(msg.phone, text);
          repo.setCheckoutNote(msg.phone, text);
          return ask(nextAfter(msg.phone, 'note', lang), text);
        }
        if (step === 'name') {
          // The same rule: a question is not somebody's name.
          if (looksLikeARequest(text)) {
            endCheckout(msg.phone);
          } else if (cannotBeADoor(text) || isSomethingTheShopSays(text)) {
            // AND THE SAME FAULT AS THE DOOR, one question further on: "cash"
            // in answer to "what should I call you?" was saved as somebody's
            // name, and the associate would have knocked asking for Cash.
            //
            // `isSomethingTheShopSays` is beside it because the written list
            // was not enough TWICE. A customer typed *skip* - the shop's own
            // word, offered them one message earlier - and the order went
            // out reading "For skip, at Lot 12 Sheriff Street". The
            // dictionary holds every short thing the shop says in any
            // language, so a word the shop offered can never come back as
            // somebody's name, whoever adds the next button.
            return [
              {
                kind: 'text',
                text: t('checkout_not_a_name', languageFor(msg.phone), {
                  said: text.trim().slice(0, 40),
                }),
              },
            ];
          } else {
            repo.saveCustomer(msg.phone, { name: tidyPersonName(text.slice(0, 60)) });
            return ask(nextAfter(msg.phone, 'name', lang), text);
          }
        }
        // Words while the price is on the screen. The question stands, so
        // it is put again rather than handed to the agent - which is where
        // it used to go, and the agent has no idea an order is waiting on
        // a tap.
        if (step === 'gate') {
          // WHEN THEY WANT IT, SAID AT THE MOMENT THEY CONFIRM, which is the
          // commonest moment to think of it. "Bring it before 6 tomorrow
          // evening" used to be dropped without a word: the card went up
          // again unchanged, so the base had heard them, said nothing, and
          // kept nothing. Found by running a real conversation through it.
          //
          // Written onto the note that travels with the order, which is what
          // the associate reads at the door, and read back so they can see
          // the base has it. The gate stays up - the order is still theirs
          // to send.
          if (chosen !== 'parcel' && isForTheKitchen(text)) addKitchenNote(msg.phone, text);
          const when = timeAsked(text);
          if (!when.silent && !looksLikeARequest(text)) {
            const said = text.trim().slice(0, 60);
            if (chosen === 'parcel') {
              const had = repo.checkoutNote(msg.phone);
              repo.setCheckoutNote(msg.phone, [had, said].filter(Boolean).join(' — ').slice(0, 160));
            } else {
              // A basket has a line of its own for this, which every card
              // prints as *Wanted*. The newest answer replaces the last.
              repo.saveBasketDetails(msg.phone, { deliverNote: said, deliverAt: '' });
            }
            return [
              {
                kind: 'text',
                text: t('checkout_time_noted', lang, {
                  said,
                  // THE SENTENCE MUST NAME THE BUTTON THE CUSTOMER CAN SEE.
                  // This line tells them which one to tap, and it is sent
                  // for food and for parcels alike - which now carry
                  // different words. A sentence naming a button that is not
                  // on the screen is worse than no sentence at all.
                  book: t(chosen === 'parcel' ? 'fare_book' : 'fare_place_order', lang),
                }),
              },
              priceGate(msg.phone, lang),
            ];
          }
          return ask(priceGate(msg.phone, lang), text);
        }
      }
    }
  }

  // The two ways out of the shop, which are on every message sent while
  // somebody is in it.
  if (chosen === 'grocery' && isAisleId(text)) {
    const lang = languageFor(msg.phone);
    if (text === AISLE_LEAVE) {
      repo.setService(msg.phone, null);
      repo.setBrowsingOutlet(msg.phone, null);
      repo.resetConversation(msg.phone);
      const menu = serviceMenuReply(msg.phone);
      for (const out of menu) repo.logMessage(msg.phone, 'out', msg.channel, outboundLogBody(out));
      return menu;
    }
    if (text === AISLE_BASKET) {
      return shopAnswered(msg, [basketPage(msg.phone, lang)], describeTap(text));
    }
    if (text === AISLE_CHECKOUT) {
      // The same handover the agent makes, made by a tap. Whatever stands in
      // the way - an empty basket, or one under the shop's minimum - is said
      // here, with the figure, rather than discovered at the last tap of a
      // sequence they have already answered five questions of.
      const blocked = cannotCheckOutYet(msg.phone, lang);
      if (blocked) {
        return shopAnswered(
          msg,
          [{ kind: 'buttons', text: blocked, buttons: wayOutButtons(msg.phone, lang) }],
          describeTap(text),
        );
      }
      return shopAnswered(msg, [askPlace(msg.phone, lang, '', true)], describeTap(text));
    }
    return shopAnswered(msg, [aislesMessage(msg.phone, lang)], describeTap(text));
  }

  // "That's all" with something in the basket, which is checkout by any
  // other name. Read here because the model stops at it: told to hand over
  // when the basket is right, it said "thanks, that's your order ready to
  // go" and waited - a dead end with a full basket in it.
  if (
    (chosen === 'grocery' || chosen === 'restaurant') &&
    text &&
    !isPickerId(text) &&
    doneShopping(text) &&
    repo.getCart(msg.phone).lines.length > 0 &&
    !repo.checkoutStep(msg.phone)
  ) {
    const lang = languageFor(msg.phone);
    const blocked = cannotCheckOutYet(msg.phone, lang);
    return shopAnswered(
      msg,
      blocked
        ? [{ kind: 'buttons', text: blocked, buttons: wayOutButtons(msg.phone, lang) }]
        : [askPlace(msg.phone, lang, '', true)],
      text,
    );
  }

  // The delivery list, which is the same list asked by a different service.
  // Read here for the same reason the taxi's is: the id carries a corridor
  // and a page, the places come straight out of the tariff, and there is
  // nothing for a model to add except the chance of a different village.
  if (chosen && chosen !== 'taxi' && isPickerId(text)) {
    const lang = languageFor(msg.phone);
    const result = handleDropPick(msg.phone, text, lang);

    if (result?.kind === 'reply') return shopAnswered(msg, result.outbound, describeTap(text));

    if (result?.kind === 'menu') {
      repo.setService(msg.phone, null);
      repo.setBrowsingOutlet(msg.phone, null);
      repo.resetConversation(msg.phone);
      const menu = serviceMenuReply(msg.phone);
      for (const out of menu) repo.logMessage(msg.phone, 'out', msg.channel, outboundLogBody(out));
      return menu;
    }

    // Settled, or handed back: the agent is told what happened in place of
    // the row id, which would mean nothing to it.
    if (result?.kind === 'note') text = result.note;
  }

  if (chosen === 'taxi' && isPickerId(text)) {
    const lang = languageFor(msg.phone);
    const result = handlePick(msg.phone, text, lang);

    if (result?.kind === 'reply') {
      return shopAnswered(msg, result.outbound, describeTap(text));
    }

    // Straight back to the front door, from any screen of the picker.
    if (result?.kind === 'menu') {
      repo.setService(msg.phone, null);
      repo.setBrowsingOutlet(msg.phone, null);
      repo.resetConversation(msg.phone);
      const menu = serviceMenuReply(msg.phone);
      for (const out of menu) repo.logMessage(msg.phone, 'out', msg.channel, outboundLogBody(out));
      return menu;
    }

    // Called off at the fare. The service goes with it, so the next message
    // is read as a fresh visit rather than as more of a trip that is not
    // happening.
    if (result?.kind === 'cancelled') {
      repo.setService(msg.phone, null);
      repo.resetConversation(msg.phone);
      for (const out of result.outbound) {
        repo.logMessage(msg.phone, 'out', msg.channel, outboundLogBody(out));
      }
      return result.outbound;
    }

    if (result?.kind === 'note') {
      text = result.note;
      // The pickup pin ask, where there was one. It goes out beside the
      // model's reply rather than instead of it - `afterAnEndSettles` holds
      // why that is the whole difference from the ask that was taken out.
      beforeTheAgent.push(...(result.before ?? []));
    } else {
      // An id this build cannot read: a tap on a list sent before a deploy,
      // or one that arrived mangled. Start that end again rather than
      // guessing at a place — a car sent to the wrong village is a worse
      // answer than one more question.
      {
        const map = taxiMapAsk('from', lang);
        return shopAnswered(
          msg,
          map.length > 0 ? map : [endPicker(msg.phone, 'from', lang)],
          describeTap(text),
        );
      }
    }
  }

  // A TYPED place answers the same question a tapped one does.
  //
  // Only a tap settled an end, so typing "Meadow Bank" went to the agent
  // instead — and with it went everything the tap would have brought: the
  // offer of the exact spot for the driver, the line telling the agent what
  // was chosen, and the stored place book_taxi falls back on. Somebody who
  // typed their destination was never asked for its pin, and nor was
  // somebody who typed their pickup.
  //
  // Guarded three ways, because this intercepts free text. Only while an end
  // is still missing — once both are known, "2 of us" is an answer to a
  // different question and belongs to the agent. Only a short message, which
  // is what an answer looks like. And only an unambiguous match, so a place
  // the tariff is unsure of is argued out in words rather than assumed.
  if (chosen === 'taxi' && !onTheRoad && pickerAvailable() && text && !msg.location) {
    // NOT `repo.taxiPicks` by itself. A pin settles an end too, and reading
    // only the names here is what turned a typed destination into a pickup
    // and left the booking circling - `endsKnown` carries the screenshots.
    const missing = endStillMissing(msg.phone);
    const said = text.trim();

    // A SENTENCE THAT NAMES BOTH ENDS IS NOT AN ANSWER TO ONE QUESTION.
    //
    // This block settles ONE end out of a short message, and it ran on the
    // whole string. "I need a car to Debbie's Bar from Kitty" is 39
    // characters, so it came in here, `findZone` read Kitty out of the words,
    // the PICKUP was settled and the bar was thrown away - and the passenger
    // was then asked where they were going, which they had just said in the
    // same breath.
    //
    // The block below at `bothNamed` is where a two-ended message belongs: it
    // writes both ends and lets the fare come out. It never ran, because this
    // one returns.
    //
    // BOTH halves non-empty, not just a connective. "i want to go to
    // campellville instead" holds a connective and names one end - `readEnds`
    // gives it an empty `from` - and that message is the screenshot this
    // block exists for. Testing the connective alone would have handed it
    // back to the agent and undone that fix.
    const named = readEnds(said);
    const bothEnds = named.from !== '' && named.to !== '';

    if (missing && !bothEnds && said.length <= 40) {
      // The sentence outranks the empty blank.
      //
      // Reported from the live base, with a screenshot. A passenger wrote
      // "i want to go to campellville instead" and was told "Campbellville
      // — got it, send your exact location and the chauffeur will come
      // straight to you", then asked where they were going. They had just
      // said. The pickup was the blank and the blank won, so a change of
      // destination became a pickup in a village they were not standing in.
      //
      // Where the words say nothing either way — which is nearly always,
      // because nearly every answer is a place and nothing else — the blank
      // decides as it did before.
      const meant = endMeant(said);
      const side = meant ?? missing;

      // And a correction that names no end is not an answer to the blank.
      // "Make it Diamond" with both questions still open is for the agent,
      // which can ask which they meant; filling the empty one is a guess
      // with a car on the end of it.
      if (meant !== null || !changingTheirMind(said)) {
        const found = findZone(said);

        // A STREET the shop has driven to, which the tariff will never hold.
        //
        // The base used to leave these to the agent, and the agent asked in
        // its own words - "which Main Street do you mean? There's one in
        // Georgetown" - which looks helpful and writes nothing down. No tool
        // was called, so neither the street nor the destination the passenger
        // had already named was saved, and the typed answer then filled the
        // first empty blank as though it were the whole pickup.
        //
        // book_taxi has always had the right version of this question: it
        // saves both ends first and offers the areas as taps. This puts the
        // same question where the street is actually typed, so the answer is
        // a tap on a question the base asked rather than prose for a model to
        // interpret.
        // BOTH ENDS, and it used to be `side === 'from'`.
        //
        // Reported from the live base: "Debbie's Bar" typed as a pickup was
        // answered "*Debbie's Bar* - the one in *Good Hope*?", and the same
        // two words typed as a destination were answered "I don't know
        // *Debbie's Bar*. Did you mean one of these?" - followed by village
        // spellings, none of which is a bar. Same book, same message, one
        // side of one condition.
        //
        // MEASURED over the whole book before the fix: of 1,196 landmark
        // names the tariff reads a village out of 405 and places those
        // whichever end they are. The other 791 - every restaurant, church,
        // school and bar whose name holds no village - answered as a pickup
        // and failed as a destination.
        if (found.kind !== 'found') {
          // The LANDMARK book, and then the streets the base has driven to.
          //
          // Both answer the same question - these words are not a village,
          // so which village are they in? - and both hand it to the same
          // tap. A police station is in neither the tariff nor the street
          // index, and it is the thing a passenger actually says.
          //
          // AFTER the tariff, never before. I built it the other way round
          // and measured it: of the 196 landmark names where the two books
          // disagree, 181 are the tariff reading a village spelled out in
          // the name, and in those the tariff is right - the book places a
          // building by its nearest MARKER, so Annandale Primary School
          // takes Buxton's. Reading the book first would have made 181
          // answers worse to rescue nine.
          //
          // Where it earns everything is the 585 names with no village in
          // them at all: St Stanislaus College, Bourda Market, the Kingdom
          // Hall. The tariff is silent on those and was before.
          //
          // AND THIRD, THE FAMILY. A passenger says "Republic Bank", not
          // "Republic Bank Robb Street", and a name that fifteen buildings
          // begin with is in neither of the two books above — the exact read
          // wants the whole name and the street book has never driven to a
          // bank. `placesOfTheFamily` answers the words that were actually
          // said with the villages they could mean, and the screen below
          // asks which. Last of the three because it is the widest: it only
          // runs where both exact books have already said nothing.
          //
          // AND ASKED OF THE PLACE WORDS, not of the whole sentence.
          //
          // REPORTED FROM THE LIVE BASE. "Republic Bank" on its own reached
          // the question below; "pick me up at republic bank" did not, nor
          // "from republic bank", nor "the republic bank". All three books
          // were being asked with every word the passenger typed, and no
          // book holds a name with "pick me up at" on the front — so the
          // turn went to the model, which improvised a reply telling them
          // the shop did not have that one on file.
          //
          // `readEnds` already pares a sentence down to the place in it, and
          // already handled all three phrasings; it simply was not being
          // used here. At most one end is named by the time this runs — the
          // guard above returns when a message names both — so whichever
          // slot it lands in is the end this message is about.
          //
          // SECOND, never instead: the raw words are tried first and the
          // pared words only where they found nothing. Paring cannot then
          // take an answer away from any phrasing that works today.
          const asLandmark = areasForLandmark(said);
          const asStreet = asLandmark.length > 0 ? asLandmark : repo.areasForStreet(said);
          const asFamily = asStreet.length > 0 ? asStreet : placesOfTheFamily(said);

          const ends = readEnds(said);
          const pared = (ends.from || ends.to || '').trim();
          const worthRetrying = asFamily.length === 0 && pared !== '' && pared !== said;
          const retried = worthRetrying
            ? [
                ...areasForLandmark(pared),
                ...repo.areasForStreet(pared),
                ...placesOfTheFamily(pared),
              ]
            : asFamily;

          // A VILLAGE NAME THAT MEANS TWO VILLAGES, which the base used to
          // hand to the model.
          //
          // There is a Providence on the East Bank and a Providence in
          // Canje, a Golden Grove on the East Bank and another on the East
          // Coast, two Queenstowns, two Hopes, three Friendships — 45 names
          // in the tariff come back `ambiguous`, every one of them with two
          // or three answers. The tariff has always known both, and the
          // question went to the model, which asked it in a sentence with
          // nothing to tap: the passenger had to type the whole qualified
          // name back, and "Providence East Bank" is not how anybody says
          // where they are standing.
          //
          // `resolveEnd` already settles this - it is the one copy of the
          // rule, and it answers `which` with the places - so the base asks
          // it with taps the way it asks every other version of the same
          // question. LAST of the four, because the three books above are
          // more particular than a village name: a landmark or a street
          // that happens to share a village's name is that landmark, and
          // this only fires where none of them answered.
          const named = retried.length === 0 ? resolveEnd(pared || said) : null;
          const known =
            named && named.kind === 'which'
              ? named.places.map((place) => ({ place, seen: 0 }))
              : retried;
          // And the words written down are the pared ones when they are what
          // answered, so the pickup reads "republic bank, Diamond" rather
          // than "pick me up at republic bank, Diamond".
          const wording =
            (worthRetrying || (named && named.kind === 'which')) && known.length > 0 && pared !== ''
              ? pared
              : said;
          if (known.length > 0) {
            const lang = languageFor(msg.phone);
            repo.setTaxiPick(msg.phone, side, wording);
            // The pickup's flag, and only the pickup's: it is what tells the
            // handler below that a typed ward is an ANSWER rather than a new
            // pickup, and the destination has its own test for that.
            if (side === 'from') repo.notePickupAsked(msg.phone);
            return shopAnswered(msg, [askWhichArea(wording, known, lang, side)], said);
          }
        }

        if (found.kind === 'found') {
          const lang = languageFor(msg.phone);
          repo.setTaxiPick(msg.phone, side, found.match.place);
          return afterSettling(msg, side, found.match.place, lang, said);
        }

        // Nothing placed it, and the nearest names are worth offering.
        //
        // This is the only path that used to end in nothing. A passenger who
        // wrote "Vryheids Lus" was handed to the agent, which said the shop
        // had no set fare for it - true, and a full stop: the only way on was
        // to guess again with no idea which spelling was being waited for,
        // over a name one letter from a village the shop prices.
        //
        // It is as close to predictive text as WhatsApp allows. There are no
        // keystrokes here - a message arrives finished - so a suggestion can
        // only come afterwards, as a correction, and it comes as taps.
        //
        // Both ends, unlike the landmark and street question above. That one
        // is built out of the pickup-area ids and so is a pickup's alone;
        // these are ordinary place rows, which the picker already reads for
        // either end.
        {
          const meant = didYouMean(said);
          if (meant.length > 0) {
            const lang = languageFor(msg.phone);
            if (side === 'from') repo.notePickupAsked(msg.phone);
            return shopAnswered(msg, [didYouMeanList(side, said, meant, lang)], said);
          }
        }
      }
    }
  }

  // A pin is saved the moment it arrives, and the agent is handed a note about
  // it rather than the customer's (nonexistent) words.
  //
  // After the service choice rather than before, because where a pin belongs
  // depends on which service this is: in parcel delivery it is somebody else's
  // doorstep, and letting it overwrite the customer's saved address would
  // quietly redirect next week's groceries to wherever they last sent a package.
  if (msg.location) {
    // A TAXI's pin refines an end; it never settles one.
    //
    // The place was chosen by name and has already priced the trip, so what
    // arrives here is the exact spot the driver should stop at. Which end it
    // belongs to is whichever one was just settled: the pickup while the
    // destination is still unknown, the destination once both are.
    //
    // Handled before the others and on its own, because a taxi's pin must not
    // also become the customer's saved home address — where somebody is
    // standing today is not where they live.
    if (chosen === 'taxi') {
      const lang = languageFor(msg.phone);
      // The FIRST pin is where they are standing. The second is where they
      // are going.
      //
      // It used to read `picks.from && !picks.to ? 'pickup' : 'destination'`
      // — the pin belonged to the pickup only once the pickup had been
      // NAMED, and in every other state, including a conversation where
      // nothing had been named at all, it went to the destination.
      //
      // That is the opening move of most taxi bookings. The prompt says so
      // itself: ask for the pickup pin first, because somebody waiting for a
      // car can almost always drop one on where they are standing, and
      // nobody can pin where they are going until they get there. The shop
      // asked for the pickup, was given it, and filed it as the far end —
      // which is how a Beterverwagting pin and the word "Timehri" sat in one
      // booking without ever being compared: they were never the same end.
      // A PIN THAT ARRIVES AFTER THE BOOKING belongs to the booking.
      //
      // Reported from the live base on TXI-00054: a Kingston pin was sent and
      // the chauffeur's card said "No pin from them". `book_taxi` copies the
      // draft's pin onto the order at the moment of booking and then clears
      // the draft, so a pin that comes afterwards went to a FRESH draft and
      // never reached the job anybody is holding. The spot ask carries a Skip
      // button, so booking without a pin is an ordinary path — and a
      // passenger who then sends the location they were asked for is doing
      // exactly as they were told.
      //
      // Worse than losing it: the pin sat in the new draft, ready to become
      // the pickup of this passenger's NEXT trip. One late pin could
      // mislocate two journeys.
      //
      // `setOrderPin` already carries this lesson for the DELIVERY end, in as
      // many words — "left unmarked, it was stored, hidden, and the associate
      // was told NO PIN while the door sat on the record". It was never
      // carried to the pickup.
      //
      // And it is READ BACK, not taken in silence: the passenger is told the
      // chauffeur has it, because somebody who sends a pin and hears nothing
      // has no way to know whether it arrived.
      {
        const waiting = repo.taxiAwaitingItsPin(msg.phone);
        if (waiting) {
          repo.pinTaxiPickup(waiting.orderNo, msg.location);
          const told = await tellDriverOfNewPickup(waiting.orderNo).catch((err: unknown) => {
            console.error('[taxi] could not pass the late pin to the chauffeur:', err);
            return false;
          });
          console.log(
            `[taxi] ${msg.phone} pinned ${waiting.orderNo} after booking ` +
              `${formatCoordinates(msg.location)} (driver told: ${told})`,
          );
          return shopAnswered(
            msg,
            [
              {
                kind: 'text',
                // Which of the two is true, rather than the flattering
                // one. `tellDriverOfNewPickup` returns false when nobody
                // holds the job yet, and "your chauffeur has been told" with
                // no chauffeur on it is the same fault one layer down.
                text: t(told ? 'spot_late' : 'spot_late_waiting', lang, {
                  order: waiting.orderNo,
                  where: waiting.pickup?.address || waiting.address || '',
                }),
              },
            ],
            '(sent their location)',
          );
        }
      }

      const picks = repo.taxiPicks(msg.phone);
      void picks;
      // AND ONLY A PIN THE SHOP STILL TRUSTS COUNTS AS ONE.
      //
      // A parcel draft outlives an abandoned trip, so a coordinate from this
      // morning made this line read "they have already pinned their pickup"
      // and sent the next pin to the destination. That was harmless while the
      // pickup pin was never asked for - nobody was answering a pickup
      // question, so the destination was the right slot. It stopped being
      // harmless the day the pickup ask came back: the shop asks where you
      // are standing, you send it, and a stale coordinate has your answer
      // filed as where you are going.
      //
      // `askTheSpotOf` decides whether to ask off exactly this window, so
      // this has to decide whether it was asked off the same one. Two rules
      // about one pin is how a question gets answered into the wrong slot.
      const draftNow = repo.getParcelDraft(msg.phone);
      const held = pinStillTrue(draftNow.updatedAt) ? draftNow.pickup : null;
      // A PICKUP GIVEN IN WORDS IS STILL A PICKUP.
      //
      // This read the PIN alone, so a passenger who NAMED where they
      // were and then marked where they were going had the car sent to
      // their destination - the trap written up in `mapPinOffer`, which
      // is why the destination was never offered its own map.
      //
      // BUT A PIN ANSWERING THE SPOT ASK IS THE PICKUP, whatever else
      // is known. The shop asks a named pickup for its exact spot -
      // "the chauffeur will come straight to you instead of hunting
      // around" - and my first cut at this rule sent that answer to the
      // DESTINATION, because by then the pickup had a name. The suite
      // caught it: "the answer to that ask is filed as the PICKUP, not
      // the far end".
      //
      // `repo.taxiSpotAsked` is the same record `askTheSpotOf` keeps,
      // so the two rules cannot drift: the shop asked, this is the
      // answer, and it belongs to the end that was asked about.
      const knownNow = endsKnown(msg.phone);
      const answeringTheSpotAsk = repo.taxiSpotAsked(msg.phone) && held === null;
      const slot: 'pickup' | 'destination' =
        answeringTheSpotAsk || (held === null && knownNow.from === '')
          ? 'pickup'
          : 'destination';

      // A "destination" on top of the pickup is not a destination.
      //
      // WhatsApp sends where you are standing unless you move the map, so a
      // passenger answering "where are you going?" from the kerb sends the
      // kerb. The shop filed it, gave the driver a drop-off link pointing at
      // the pickup, and put "50 m across town" on the card — a trip nobody
      // is taking, described to the man deciding whether to take it.
      //
      // The ask now carries the hint; this is the guard behind the asking.
      if (slot === 'destination' && held) {
        const apart = straightKm(
          { latitude: held.latitude, longitude: held.longitude },
          msg.location,
        );
        if (apart < SAME_SPOT_KM) {
          const how = `${Math.max(10, Math.round(apart * 1000))} m`;
          return shopAnswered(
            msg,
            [{ kind: 'text', text: t('spot_same_as_pickup', lang, { km: how, nl: chr10 }) }],
            '(sent their location)',
          );
        }
      }
      repo.addParcelPin(msg.phone, msg.location, slot);
      console.log(`[taxi] ${msg.phone} pinned ${slot} ${formatCoordinates(msg.location)}`);

      // READ BACK AS THE END IT WAS TAKEN AS.
      //
      // "Got it - the chauffeur will have that" was the whole of what a
      // passenger heard, and it is the same sentence whichever end the pin
      // became - so somebody whose destination pin had just turned into
      // their pickup read it as agreement. The base knew: `slot` is decided
      // twenty lines above. It simply never said it out loud.
      //
      // THE END, AND NOT THE AREA. The area was read back when the place was
      // settled - "*Kitty* - got it" - and the nearest village to a pin is
      // often the next one along: a pin sent after choosing Kitty can sit
      // 290 m from the Queenstown marker, so "collect you in Queenstown"
      // would be a fresh confusion of exactly the kind this is for. A pin far
      // enough from the chosen place to be a real mistake is `checkPin`'s
      // business, above, and it says so in its own words.
      // The same merge as the one above: the acknowledgement rides in the
      // next question rather than arriving as a bubble before it.
      const saved = t(slot === 'pickup' ? 'spot_saved_from' : 'spot_saved_to', lang);
      const step = nextStep(msg.phone, lang, saved);
      if (step.kind === 'reply') {
        return shopAnswered(msg, step.outbound, '(sent their location)');
      }
      // Both ends settled and priced. The acknowledgement used to go now, as
      // its own message, with the agent's reply behind it; it rides in the
      // note instead, as the line the model opens with.
      return thenTheAgent(msg, [], step.note);
    }

    const note =
      chosen === 'parcel'
        ? recordParcelPin(msg.phone, msg.location)
        : recordLocationPin(msg.phone, msg.location);
    text = text ? `${note}

${text}` : note;
  }

  // THE PLACES, SETTLED BEFORE ANYTHING IS SAID ABOUT THEM.
  //
  // Reported from the live base: "I need a taxi from Thirst Park to go to
  // Agricola" was answered with "pickup at Thirst Park, going to Agricola?",
  // agreed to, and then followed by a fresh request for a pickup. The base
  // had never heard of Thirst Park; the model read the words, was certain,
  // and nothing had checked. The second ask is the one that loses the fare.
  //
  // So the base reads the message first and settles both ends against the
  // same chokepoint that prices a booking, and the agent is handed the
  // verdict instead of the question. A note, exactly as a shared pin is a
  // note — the agent still does all the talking, and `taxi-ends.ts` neither
  // replies nor books.
  //
  // Only for a taxi, and only where the service is already taxi or nothing
  // has been chosen yet and they are plainly asking for a car. A grocery
  // customer writing "deliver to Kitty" is not booking a trip, and a note
  // about pickups would be in the way. Where it reads nothing it returns
  // nothing and the turn runs exactly as it did before.
  if (text && (chosen === 'taxi' || (!chosen && asksForACar(text)))) {
    // The pins the shop is ALREADY holding, so an end they pinned a message
    // ago is not reported as an end they never named. The pin machinery was
    // sound; this module was asking it with a null pin every time.
    //
    // BUT ONLY WHILE THE PIN IS STILL TRUE. A draft is cleared when a job is
    // booked or a picker abandons it, and not otherwise — so somebody who
    // pinned where they were standing and then did not book still had that
    // coordinate on file, and this note read it out as "a location pin they
    // have already shared" however many hours later. Reported as the system
    // keeping old locations instead of recent ones, and it was.
    //
    // The window is `associateLocationTtlMinutes`, which already answers
    // "how long is a shared position trusted before it counts as unknown" —
    // three hours by default. A rule about that is not a rule to have two of,
    // and a passenger's pin goes stale the same way an associate's does.
    const held = repo.getParcelDraft(msg.phone);
    const pinAge = held.updatedAt ? Date.now() - new Date(held.updatedAt).getTime() : Infinity;
    const stillTrue = pinAge <= config.associateLocationTtlMinutes * 60 * 1000;
    // WHICH END THE BASE IS WAITING ON, handed to the reader with the words.
    //
    // Without it a one-place message is always read as a PICKUP, because
    // that is `readEnds`' documented fallback and nothing was telling it
    // better. So "Bloomfield", typed in answer to "Where are we taking
    // you?", was reported to the model as a pickup. See `resolveEnds`.
    // 'none' and not '': both ends settled is a DIFFERENT silence from a
    // caller that did not say, and the fallback must not fill a blank
    // that is not there. See `Wanted`.
    const wanted = endStillMissing(msg.phone) ?? 'none';
    const ends = endsNote(text, {
      from:
        stillTrue && held.pickup && typeof held.pickup.latitude === 'number'
          ? { latitude: held.pickup.latitude, longitude: held.pickup.longitude }
          : null,
      to:
        stillTrue && held.destination && typeof held.destination.latitude === 'number'
          ? { latitude: held.destination.latitude, longitude: held.destination.longitude }
          : null,
    }, wanted);
    // Resolved from WHAT THEY WROTE, before the note is put in front of it —
    // parsing the note back would read the shop's own capitals as a place.
    const said = text;
    if (ends) {
      text = `${ends}

${text}`;
    }

    // AND WRITTEN DOWN, which is the difference between understanding
    // something and remembering it.
    //
    // Reported from the live base: "I said I wanted a taxi from Brickdam to
    // Mahaica, I put in my pickup location and the system is still asking me
    // where is my destination." Mahaica had been understood — the note said
    // so and the agent read it back — and nothing had recorded it. Then the
    // pin arrived, `nextStep` read `taxiPicks`, found no destination, and
    // sent the destination picker.
    //
    // `taxiPicks` is the shop's own memory of the two ends and every other
    // path consults it: the pin branch above, `nextStep`, and `book_taxi`
    // where the agent passes nothing. So a settled end goes in.
    //
    // SETTLED ONLY. An ambiguous or unknown end is a question, and writing a
    // guess down is worse than leaving it blank. And the words they just
    // wrote OVERWRITE an earlier answer on purpose: somebody who tapped
    // Grove and then types "actually, Diamond" has changed their mind.
    // TWO GUARDS, both of which the suite caught me breaking.
    //
    // ONLY AN EMPTY SLOT. A pick is not always a bare village: when somebody
    // gives a street and is then asked which area, the two are written
    // together — "Lot 20 Garnet Street, Kitty" — because the street is what
    // the chauffeur looks for and the area is only what prices it.
    // Overwriting that with "Kitty" throws away the address and keeps the
    // part nobody needs to navigate by.
    //
    // AND NOT WHILE A TRIP IS LIVE. Reported from the live shop once
    // already: book_taxi clears the picker when it books, so "actually,
    // Buxton" looked exactly like somebody starting a fresh trip. Buxton was
    // taken as the PICKUP of a booking that did not exist, and they were
    // asked where they were going — which they had just said. They were
    // changing it, and that belongs to change_destination.
    // AND A THIRD GUARD, WHICH USED TO BE `bothNamed` AND WAS TOO BLUNT.
    //
    // The rule was: only a message naming BOTH ends is written down, which
    // is how "from Brickdam to Mahaica" is told apart from "make it Grove".
    // The reasoning was sound and the net was far too wide — it caught
    // every single-place answer as well, and a single place is what people
    // actually type when they are asked where they are.
    //
    // WHAT THAT COST, reported from the live base and measured afterwards.
    // The note above told the model "PICKUP: pearl — the base places this in
    // Sarah Johanna" and this block wrote down NOTHING, because "pearl"
    // names one end. The model said so, correctly. The passenger then
    // answered the destination question with "Bloomfield" — and the base,
    // whose slate still read `{from:"", to:""}`, filed Bloomfield as the
    // PICKUP and asked where they were going all over again, over the
    // answer to that very question.
    //
    // Measured across every short name in the landmark book: 2,542 tried,
    // and 993 of them were placed by the base, announced to the model, and
    // never written down. Nearly all 993 were placed CORRECTLY — "aagman"
    // is the restaurant in Campbellville, "ac hotel" is in Georgetown. The
    // resolution was never the fault. The fault was that the slate did not
    // hear about it, so the next thing the passenger said landed in the
    // wrong slot and the question came round twice.
    //
    // So the test is no longer "did they name both ends" but "did the base
    // PLACE an end" — the same finding, from the same call, that the note
    // in front of the model is built from. The note and the slate now come
    // from one decision instead of two, which is the only way they cannot
    // disagree.
    //
    // THE GROVE LINE STILL STANDS, and it is `changingTheirMind` that holds
    // it rather than `bothNamed`: "make it Grove" is a correction to
    // something already said, and filling the empty blank with it is "a
    // guess with a car on the end of it". `theEndTheyWereAskedFor` refuses
    // it for the note too, so neither half acts on it.
    const inProgress = repo.liveTaxi(msg.phone);
    if (!inProgress && !changingTheirMind(said)) {
      const already = repo.taxiPicks(msg.phone);
      // THE SAME `wanted` THE NOTE WAS BUILT WITH. Reading it afresh here
      // would be a second decision about which end a bare word belongs to,
      // and two decisions is exactly the bug above.
      const settledEnds = resolveEnds(said, {}, wanted);
      for (const side of ['from', 'to'] as const) {
        if (already[side]) continue;
        const end = settledEnds[side];
        // The words they wrote, not the village they resolve to: the same
        // reason as above, and `fareBetween` reads the village out of them
        // again anyway.
        if (end && end.kind === 'settled' && !end.fromPin) {
          repo.setTaxiPick(msg.phone, side, end.said || end.place);
        }
      }
    }

    // AND THE PICKUP PIN ASK, for the shape that gets here and nowhere else.
    //
    // "Kitty to Grove" settles BOTH ends in one breath, so it never passes
    // through `afterAnEndSettles` - the block above writes the slate and the
    // turn goes straight to the model with the fare. Without this, the one
    // phrasing that books a taxi fastest was the one phrasing that was never
    // asked for a pin.
    //
    // THE CLASS, not the case: a pickup settles here, through
    // `afterAnEndSettles` from a typed place, and through `handlePick` from a
    // tapped one. All three now ask, `askTheSpotOf` decides for all three,
    // and `repo.taxiSpotAsked` is why three paths still only ask once.
    //
    // After the write and not before it: `askTheSpotOf` asks whether the
    // shop can NAME a pickup, and the line that just named it is the line
    // above.
    if (askTheSpotOf(msg.phone, 'from')) {
      // AS A NAME, because the slate holds what they WROTE.
      //
      // That is deliberate and right - "Lot 20 Garnet Street, Kitty" is what
      // a chauffeur navigates by and the village is only what prices it - but
      // it means the slate also holds "kitty" when that is how they typed it.
      // Every other read-back in the booking comes off a place the tariff
      // named, so this is the only one that can be lowercase, and "*kitty* -
      // got it" reads like something broken rather than like the shop
      // listening.
      const from = landmarkAsAName(endsKnown(msg.phone).from);
      beforeTheAgent.push(spotAsk('from', from, languageFor(msg.phone)));
      repo.markTaxiSpotAsked(msg.phone);
    }
  }

  // Read BEFORE the agent runs, because running it writes the turn and would
  // make every conversation look as though it were already going.
  const underway = repo.loadHistory(msg.phone).history.length > 0;

  let outbound: OutboundMessage[];
  try {
    // The agent is asked not to greet a conversation already under way. This
    // is the guard behind the asking: it greeted anyway, six taps into a
    // booking, and good evening is not a thing you say to somebody you have
    // been talking to for five minutes. `asTheShopSpeaks` holds it, and the
    // other road to the model takes the same one — written the same way
    // round on purpose, so the suite can read this file and see that it does.
    outbound = asTheShopSpeaks(
      msg.phone,
      (await runAgent(msg.phone, text, msg.image)).outbound,
      underway && !greetedFirst(text),
    );
  } catch (err) {
    outbound = [{ kind: 'text', text: friendlyErrorMessage(err) }];
  }

  // The shop's own messages first, where it has any. Ahead of the model's,
  // because the pin ask reads the place back and the model's reply carries
  // on from there.
  outbound = [...beforeTheAgent, ...outbound];

  // The way back to the aisles, on every message sent while they are in the
  // shop. A customer three lists deep had no way to the front of it except
  // by typing something and hoping, and a button higher up the chat is a
  // button nobody finds - so it rides on the last thing they are sent.
  if (repo.getService(msg.phone) === 'grocery') {
    outbound = withWayOut(msg.phone, outbound, languageFor(msg.phone));
  }

  for (const out of outbound) repo.logMessage(msg.phone, 'out', msg.channel, outboundLogBody(out));
  return outbound;
}
