/**
 * The taxi place picker: two ends chosen by tapping, not typing.
 *
 * WHAT THIS REPLACES, AND WHAT IT DOES NOT. A village name is enough to PRICE
 * a trip. It is not enough to FIND anybody — "Diamond" sets the fare and does
 * not say which gate. So the picker answers the pricing question only, and the
 * pin and the typed address stay exactly where they were: on every screen, and
 * never paged away. A passenger going somewhere the tariff has never heard of
 * must still be able to book a car.
 *
 * WHY IT IS HERE AND NOT IN A TOOL. Same reason the service menu is fixed text
 * in services.ts: a tapped row is structured data, and routing it through a
 * language model only adds a chance of it coming back as a different place. A
 * model asked to "always send the picker" will one day send something else,
 * and a picker that is sometimes there is worse than none. The taps are read
 * here, before the agent runs, and the agent is told what was chosen.
 *
 * THE SHAPE OF THE PROBLEM. WhatsApp allows ten rows in a list. The tariff
 * holds about 185 places on five corridors, Georgetown alone some 45. So the
 * picker gets from 185 to 10 twice: corridor first, then the places on it,
 * nine at a time.
 *
 * HOW A PAGE IS ORDERED. By fare from the pickup, cheapest first — which is
 * nearest first in the only sense a passenger cares about. It needs no trading
 * history, so it is right on the first day, and it puts the right places on
 * page one: from Diamond you get Farm and Great Diamond, where ordering by
 * distance from town would have given you Agricola and McDoom. Alphabetical is
 * the one ordering to avoid; it puts Agricola on page one of every corridor it
 * touches whether anybody goes there or not.
 */
import { config, money } from './config.ts';
import { t, type Language } from './language.ts';
import * as repo from './db/repo.ts';
import {
  plain,
  stretches,
  deliverableStretches,
  placesOn,
  deliverablePlacesOn,
  fareBetween,
  findZone,
} from './zones.ts';
import type { Meant } from './did-you-mean.ts';
import { settleDeliveryPlace, priceDelivery } from './delivery-place.ts';
import { sizeList, isParcelSize } from './parcel-size.ts';
import { priceableEnd } from './taxi.ts';
import { landmarkAsAName } from './landmark-memory.ts';
import { pinPageLink, browserMapKey } from './pin-page.ts';
import type { OutboundMessage } from './channels/types.ts';

/**
 * Places on one page of a corridor.
 *
 * Seven, because three rows have to survive to the bottom of every page:
 * "More…", "Type the address" and the way back. Ten rows less those three
 * leaves seven. A page that pushed any of them off the end would be the
 * picker becoming a gate, which is the one thing it must never be.
 *
 * It was seven until the pin went on these pages too. That costs a page on
 * the longer corridors — the East Coast runs to nine rather than eight —
 * which is the trade: somebody whose destination has no name in the tariff
 * can now say where it is from any screen, instead of having to find their
 * way back to the areas first.
 *
 * The last page has no "More…" and so may show seven; the offsets still step
 * by six, which is why a short final page never overlaps the one before it.
 */
const PER_PAGE = 7;

/** WhatsApp's own ceiling on a list. */
const MAX_ROWS = 10;

/**
 * Every row id this module issues begins here.
 *
 * A tapped row arrives from WhatsApp carrying both its title and its id. The
 * title is the answer for most lists in this shop — a rating row's title is a
 * run of stars, and that IS the rating — so the id is only read when it is one
 * of ours. `isPickerId` is that guard, and it is why the ratings list is
 * untouched by any of this.
 */
const chr10 = String.fromCharCode(10);

const PREFIX = 'pick';

/**
 * Which end of the question a row belongs to.
 *
 * `from` and `to` are a taxi's two ends. `drop` is a DELIVERY address, which
 * is neither: there is one end, the shop is the other, and the figure on a
 * row is the delivery charge rather than a fare. It shares every row, every
 * page and every way out with the other two, because it is the same question
 * - which of these places do you mean - asked by a different service.
 */
export type PickSide = 'from' | 'to' | 'drop';

export type Pick =
  /**
   * BOTH ends at once, which is what a regular is actually choosing.
   *
   * The picker asks where they are, they pick a village, it asks where they
   * are going, they pick another - and all four messages say exactly what
   * their last fifty bookings said. The pair is the thing that repeats, so
   * the pair is what to offer: one row, one tap, a trip.
   */
  | { kind: 'trip'; from: string; to: string }
  | { kind: 'type'; side: PickSide }
  | { kind: 'place'; side: PickSide; place: string }
  | { kind: 'corridor'; side: PickSide; corridor: string; page: number }
  | { kind: 'menu'; side: PickSide }
  | { kind: 'back'; side: PickSide }
  | { kind: 'spot'; side: PickSide }
  | { kind: 'skip'; side: PickSide }
  | { kind: 'list'; side: PickSide }
  | { kind: 'fare'; answer: 'book' | 'change' | 'cancel' };

/**
 * A tapped row in the words the passenger actually saw.
 *
 * The id means nothing to a reader: "pick:to:place:Zeelugt" is not what
 * anybody tapped, "Zeelugt" is. Used when the exchange is written into the
 * agent's account, so what it reads back is a conversation and not a log.
 */
export function describeTap(id: string): string {
  const pick = readPick(id);
  if (!pick) return '';
  switch (pick.kind) {
    case 'trip':
      return `${pick.from} to ${pick.to}`;
    case 'place':
      return pick.place;
    case 'corridor':
      return pick.page > 0 ? 'More places' : pick.corridor;
    case 'type':
      return 'Type the address';
    case 'menu':
      return 'Main menu';
    case 'back':
      return 'Back to the areas';
    case 'list':
      return 'Choose a place';
    case 'spot':
      return 'Send location';
    case 'skip':
      return 'Skip';
    case 'fare':
      return pick.answer === 'book' ? 'Book it' : pick.answer === 'change' ? 'Change destination' : 'Cancel';
    default:
      return '';
  }
}

/** True when this is one of our row ids rather than somebody else's. */
export function isPickerId(id: string): boolean {
  return typeof id === 'string' && id.startsWith(`${PREFIX}:`);
}

/**
 * Reads a tapped row.
 *
 * Returns null for anything unrecognised rather than guessing. A tap on a list
 * sent before a deploy can arrive after it, and a half-understood id must not
 * book a trip to the wrong place.
 */
export function readPick(id: string): Pick | null {
  if (!isPickerId(id)) return null;
  const parts = id.split(':');

  // A whole trip. Both sides of the journey rather than one, so like the
  // fare's answers it is read before a single side is insisted on.
  //
  // The two names are separated by a bar and not a colon, because a colon is
  // already the id's own separator and a place name may hold anything else:
  // "Rising Sun New Amsterdam and Canje" survives, commas and all.
  if (parts[1] === 'trip') {
    const [from, to] = parts.slice(2).join(':').split('|');
    const start = (from ?? '').trim();
    const end = (to ?? '').trim();
    return start && end ? { kind: 'trip', from: start, to: end } : null;
  }

  // The fare's three answers. Not a side of the journey, so it is read before
  // the side is insisted on.
  if (parts[1] === 'fare') {
    const answer = parts[2] ?? '';
    if (answer === 'book' || answer === 'change' || answer === 'cancel') {
      return { kind: 'fare', answer };
    }
    return null;
  }

  const side: PickSide | null =
    parts[1] === 'to' ? 'to' : parts[1] === 'from' ? 'from' : parts[1] === 'drop' ? 'drop' : null;
  if (!side) return null;

  const kind = parts[2] ?? '';
  if (kind === 'type') return { kind: 'type', side };
  if (kind === 'menu') return { kind: 'menu', side };
  if (kind === 'back') return { kind: 'back', side };
  if (kind === 'spot') return { kind: 'spot', side };
  if (kind === 'skip') return { kind: 'skip', side };
  if (kind === 'list') return { kind: 'list', side };
  if (kind === 'place') {
    // The place itself may hold anything but a colon, so it is the whole rest
    // of the id rather than the next field: "Vryheid's Lust" survives, and so
    // would a name with a comma in it.
    const place = parts.slice(3).join(':').trim();
    return place ? { kind: 'place', side, place } : null;
  }
  if (kind === 'corr') {
    const page = Number(parts[3]);
    const corridor = parts.slice(4).join(':').trim();
    if (!corridor || !Number.isInteger(page) || page < 0) return null;
    return { kind: 'corridor', side, corridor, page };
  }
  return null;
}

const placeRow = (side: PickSide, place: string, description?: string) => ({
  id: `${PREFIX}:${side}:place:${place}`,
  // WhatsApp truncates a row title at 24 characters anyway; doing it here
  // keeps what the customer reads and what the log records the same thing.
  title: place.slice(0, 24),
  ...(description ? { description } : {}),
});

/**
 * The two rows that end every picker screen, in this order.
 *
 * Typing, so somebody going where the tariff has never heard of can still
 * book; and the way out, so nobody is ever stuck in a list. Neither is ever
 * paged away — see PER_PAGE, which is seven so that these two and "More…"
 * all fit under WhatsApp's ten.
 */
const wayOutRows = (side: PickSide, lang: Language, within: 'corridor' | 'top' = 'top') => [
  // The description is the instruction: it says WHY you would tap this, and
  // it is read before anybody is stuck rather than after.
  {
    id: `${PREFIX}:${side}:type`,
    title: t('pick_type', lang),
    description: t('pick_type_hint', lang),
  },
  // Where the row sits matters more than where it goes.
  //
  // Deep in a corridor the useful move is one step back to the list of
  // areas: picking the wrong road then costs a tap to undo rather than the
  // whole booking, and the front door is still one tap further on from
  // there. On the first screen there is nowhere back to go, so that row IS
  // the way out of the service.
  within === 'corridor'
    ? { id: `${PREFIX}:${side}:back`, title: t('pick_back', lang) }
    : { id: `${PREFIX}:${side}:menu`, title: t('pick_menu', lang) },
];

/**
 * A trip this passenger takes, as one row.
 *
 * The DESTINATION is the title, because that is the part that varies and the
 * part somebody is looking for - the same way a taxi app puts the place in
 * large type and the detail underneath. The pickup and the fare go in the
 * description, which has room for them and which is what distinguishes this
 * row from a plain place of the same name.
 */
const tripRow = (from: string, to: string, fare: number, lang: Language) => ({
  id: `${PREFIX}:trip:${from}|${to}`,
  title: to.slice(0, 24),
  description: t('pick_usual_trip', lang, { from, fare: money(fare) }),
});

const corridorRow = (side: PickSide, corridor: string, page = 0) => ({
  id: `${PREFIX}:${side}:corr:${page}:${corridor}`,
  title: corridor.slice(0, 24),
});

/**
 * The first screen for one end of the journey.
 *
 * Ordered by how likely it is to end the question. Where I am now, then the
 * address the shop already holds, then places this passenger has used before,
 * and only then the five corridors. Most pickups never open a second list.
 */
export function endPicker(
  phone: string,
  side: PickSide,
  lang: Language = 'en',
  /**
   * A line to open with, above the question, in the SAME message.
   *
   * The taxi opening used to be two messages — "A car it is. I will tell you
   * the fare before anything is booked." and then, separately, the picker
   * asking where to collect from. Two notifications, two bubbles and two
   * timestamps for one thought, and the first of them answers nothing.
   *
   * A list message has a body, so the line simply goes in it. Nothing else
   * in the shop sends a line and then a picker, so this parameter has one
   * caller and is here rather than at that caller because the body text is
   * assembled in this function and should stay assembled in one place.
   */
  lead = '',
  /**
   * True when they have just asked to send it SOMEWHERE ELSE.
   *
   * The picker's first row, and the line above it, offer the address on
   * file - which is the right thing to offer almost always and exactly the
   * wrong thing to offer here. Measured: tapping *Change address* answered
   * "where is it going instead?" and then, underneath, "Same place as last
   * time? Your usual address is 13 Prince William Street, Plaisance." The
   * shop had heard them and offered them the thing they had just refused.
   */
  notTheUsual = false,
): OutboundMessage {
  const rows: { id: string; title: string; description?: string }[] = [];

  // The whole trip, above everything, for the passenger who takes the same
  // one every day.
  //
  // Only on the opening screen of a taxi, and only while NEITHER end is
  // settled: a trip row writes both of them, so offering it to somebody who
  // has already chosen a destination would quietly overwrite the choice they
  // just made. Somebody who walked back here with an end on file is
  // choosing that end, not starting again.
  //
  // Only pairs the tariff can price, because the figure is half the reason
  // the row works. A row reading "Georgetown - from Beterverwagting" with no
  // money on it is a shortcut asking to be trusted; with the fare on it, it
  // is the whole booking in one tap.
  if (side === 'from') {
    const picks = repo.taxiPicks(phone);
    if (!picks.from && !picks.to) {
      for (const trip of repo.usualTaxiTrips(phone, 2)) {
        const priced = fareBetween(trip.from, trip.to);
        if (!priced) continue;
        rows.push(tripRow(trip.from, trip.to, priced.fee, lang));
      }
    }
  }

  // A pin, offered at both ends but worded for each.
  //
  // It used to be the pickup only, on the reasoning that nobody shares a pin
  // for where they are GOING. That was too narrow: WhatsApp's attachment
  // lets you search a place and send its pin, which is exactly how somebody
  // specifies a hotel, an office or a gate the tariff has no name for.

  const saved = repo.getIdentity(phone).address?.trim() ?? '';
  // THE VILLAGE IS RECORDED BESIDE THE DOOR; IT IS NOT HIDDEN INSIDE IT.
  //
  // This read the village out of the door TEXT, so the row appeared only
  // when the door happened to spell one - "334 Republic Park" did, and
  // "Lot 9 Sheriff Street" did not. Sheriff Street is in Campbellville and
  // the base knows it: the zone was written down beside the door when the
  // address was agreed. Walking it through, a customer with a perfectly
  // good saved address at Campbellville was offered no row at all.
  //
  // Only when the tariff can price it. An address the picker cannot turn
  // into a fare is not a shortcut, it is the typed path wearing a row's
  // clothes.
  const besideTheDoor = repo.addressZone(phone).trim();
  const savedZone = besideTheDoor
    ? findZone(besideTheDoor)
    : saved
      ? findZone(saved)
      : null;
  // THE DOOR AND THE FIGURE GO ON THE ROW, for a delivery.
  //
  // It read "Republic Park - Your saved address": the village, with no
  // house number and no money on it. The taxi's own trip rows carry the
  // fare for a stated reason - "with the fare on it, it is the whole
  // booking in one tap" - and the same is true here. A returning customer
  // deciding whether to tap wants to see the door they will be sent to and
  // what it costs, not the name of their village, which they know.
  let usualDoor = '';
  if (savedZone?.kind === 'found' && !notTheUsual) {
    const place = savedZone.match.place;
    const priced = side === 'drop' ? priceDelivery(place) : null;
    if (side === 'drop' && priced?.kind === 'priced') {
      usualDoor = saved;
      rows.push(placeRow(side, place, t('pick_saved_door', lang, {
        door: saved.slice(0, 40),
        fee: money(priced.fee),
      })));
    } else {
      rows.push(placeRow(side, place, t('pick_saved', lang)));
    }
  }

  // Their own places, the ones they use MOST rather than the ones they used
  // last. See `usualTaxiPlaces`: this took the two most recent, so one
  // unusual trip yesterday evicted the trip somebody makes every morning -
  // at the top of the list, where being wrong wastes the whole point of it.
  for (const place of side === 'drop' ? [] : repo.usualTaxiPlaces(phone, 2)) {
    const found = findZone(place);
    if (found.kind !== 'found') continue;
    if (rows.some((r) => r.title === found.match.place.slice(0, 24))) continue;
    rows.push(placeRow(side, found.match.place, t('pick_recent', lang)));
  }

  // The corridors fill whatever is left, with two rows kept back for the way
  // out. In practice there is always room: the most that can be above them is
  // a location row, a saved address and two recents.
  // A basket is offered the corridors a delivery can go down; a passenger
  // is offered all of them. Berbice is on the list for a car and not for a
  // bag, and showing it to somebody shopping would promise a delivery that
  // is not going to happen.
  for (const corridor of side === 'drop' ? deliverableStretches() : stretches()) {
    if (rows.length >= MAX_ROWS - 2) break;
    rows.push(corridorRow(side, corridor));
  }

  rows.push(...wayOutRows(side, lang));

  // The question, and under it the one line that says the list is not the
  // only way through.
  //
  // "Type the name" has always been on this screen — as a ROW, inside the
  // list, which is exactly where somebody deciding whether to open the list
  // cannot see it. All a customer saw was a question and a green button, so
  // the only visible way to answer a question they could answer in one word
  // was to open a list and scroll. This line shows in the chat itself.
  const ask =
    side === 'drop'
      ? t('pick_drop_ask', lang)
      : side === 'from'
        ? t('pick_from_ask', lang)
        : t('pick_to_ask', lang);

  const nl = String.fromCharCode(10);
  // A blank line under the opening, so the question still reads as the
  // question rather than as the tail of a sentence about fares.
  const opening = lead.trim() === '' ? '' : `${lead.trim()}${nl}${nl}`;

  // AND IT IS SAID IN THE CHAT, not only inside the list.
  //
  // The row was there all along and invisible: a customer looking at a
  // question and a green button has to OPEN the list to discover that the
  // shop already knows where they live. That is the same fault the "Type
  // the name" line above was written to cure, one row further up.
  const usualLine =
    side === 'drop' && usualDoor !== ''
      ? `${t('pick_usual_line', lang, { door: usualDoor.slice(0, 40) })}${nl}`
      : '';

  return {
    kind: 'list',
    // WHICH END THIS ASKS ABOUT, so `withTheMapBeside` can put the map
    // beside the delivery village question the same way it does beside
    // the spot request. Without it a customer must name a village in
    // words before a pin is read at all.
    side,
    // THE PICKUP ASKS FOR THE WHOLE ADDRESS. A village name prices the
    // trip, which is why this line used to ask for no more than one -
    // but the chauffeur has to reach a door, and "Diamond" is four
    // thousand people. Patrice asked for the full address or the map,
    // and both are right for the end a car physically drives to.
    //
    // The other ends keep the shorter line: a DESTINATION is priced by
    // village and the passenger is in the car to direct the last of it,
    // and a delivery door has its own questions behind this one.
    text: `${opening}${ask}${nl}${usualLine}${t(
      side === 'from' ? 'pick_or_type_from' : 'pick_or_type',
      lang,
    )}`,
    button: t('pick_button', lang),
    rows: rows.slice(0, MAX_ROWS),
  };
}

/**
 * One page of a corridor, priced against the pickup.
 *
 * The fare on every row is the whole point: a passenger choosing a
 * destination is choosing a price, and making them pick first and learn the
 * cost afterwards is how a shop gets arguments. Where no pickup is known yet
 * the rows carry the tariff's own figure instead, which is what a delivery to
 * that place costs and the right answer when the trip starts in town.
 */
export function corridorPicker(
  phone: string,
  side: PickSide,
  corridor: string,
  page: number,
  lang: Language = 'en',
): OutboundMessage | null {
  const from = side === 'to' ? repo.taxiPicks(phone).from : '';

  const priced = (side === 'drop' ? deliverablePlacesOn(corridor) : placesOn(corridor))
    .map((z) => {
      // For a DESTINATION this is the real fare, from the pickup already
      // chosen, and it goes on the row.
      //
      // For a PICKUP there is no fare to show, because half the journey is
      // still unknown — so the tariff's own figure stands in, purely to
      // order the list by distance from town, and is never displayed. It
      // used to be, and a passenger choosing where to be collected from saw
      // "Diamond $1,800" and read it as the cost of their trip. It is what a
      // DELIVERY to Diamond costs, which is nothing they asked about.
      // Only when the pickup is a place the tariff carries. A typed address
      // it has never heard of — "Lot 5 Public Road" — is a perfectly good
      // pickup and prices nothing, and a column of "fare agreed with the
      // driver" down every row says less than no column at all.
      const fare = from ? (fareBetween(from, z.place)?.fee ?? null) : z.fee;
      return { place: z.place, fare };
    })
    // The pickup itself is not a destination.
    .filter((r) => r.place.toLowerCase() !== from.toLowerCase());

  // Cheapest first, then by name so the order never wobbles between two
  // places that cost the same. A row the tariff could not price sorts last
  // rather than being dropped — it is still somewhere a passenger may be
  // going, and the driver settles that fare in the car.
  priced.sort(
    (a, b) => (a.fare ?? Infinity) - (b.fare ?? Infinity) || a.place.localeCompare(b.place),
  );

  const start = page * PER_PAGE;
  const left = priced.length - start;
  if (left <= 0) return null;

  // Everything that is left, when it fits beside the pin and the two way-out
  // rows. Otherwise a page of six with "More…" after it.
  const take = left <= MAX_ROWS - 2 ? MAX_ROWS - 2 : PER_PAGE;
  const slice = priced.slice(start, start + take);

  const rows = slice.map((r) =>
    placeRow(
      side,
      r.place,
      side !== 'from' && r.fare !== null ? money(r.fare) : undefined,
    ),
  );

  if (left > take) {
    // The same id a corridor row carries, one page on — but it has to READ as
    // more, not as the corridor over again.
    //
    // And it says HOW MUCH more. "More…" on its own tells a passenger
    // nothing: the East Coast runs to eight pages, so somebody heading for
    // Belfield taps it five times without ever being told that is what they
    // are in for. The count is the instruction, and it is honest about the
    // length — seeing "45 more places" is what tells somebody far out to
    // type the address instead.
    rows.push({
      ...corridorRow(side, corridor, page + 1),
      title: t('pick_more', lang),
      // "Nearest first" is only true where a fare did the sorting. On a
      // pickup page nothing is priced, so it says how many, and nothing it
      // cannot stand behind.
      description: t(side === 'from' ? 'pick_more_plain' : 'pick_more_hint', lang, {
        n: String(left - take),
      }),
    });
  }

  // Last, and on every page. See PER_PAGE.
  rows.push(...wayOutRows(side, lang, 'corridor'));

  return {
    kind: 'list',
    // The question, then one line saying how the list works. Said once, where
    // the eye already is, and only on a page that HAS more behind it — a
    // corridor that fits on one screen has nothing to explain.
    // The line under the question, and the most valuable words on the
    // screen: it shows in the chat BEFORE anybody opens the list.
    //
    // It used to claim the places were "listed nearest first". On a
    // DESTINATION page that is true, the fare does the sorting. On a PICKUP
    // page nothing is priced, so the sort ties and falls through to the
    // alphabet — page one of Georgetown is Alberttown, Albouystown and four
    // Bel Airs, which is a wasted screen and not nearest anything.
    //
    // So the pickup line stops describing an order it does not have and
    // points at the thing that actually finds a place: typing it. Meadow
    // Bank is four taps down this list and one short message away.
    text:
      left > take
        ? `${t('pick_corridor_ask', lang, { corridor })}
${t(side === 'to' ? 'pick_corridor_help_to' : 'pick_corridor_help_from', lang)}`
        : t('pick_corridor_ask', lang, { corridor }),
    button: t('pick_button', lang),
    rows: rows.slice(0, MAX_ROWS),
  };
}

/**
 * The fare, and the three things a passenger can do about it.
 *
 * Three answers, which is exactly WhatsApp's limit on buttons — and the
 * reason this is buttons rather than a question in words. "Is that fare all
 * right?" has two answers and leaves the third, the commonest one, unsaid:
 * somebody who balks at a figure usually wants a different destination, not
 * no taxi at all. A yes/no makes them type their way back to a list they have
 * already used.
 *
 * It is built here and not by the model because it is a gate. The fare has to
 * be seen and answered before a car is dispatched, and a gate a language
 * model is asked to hold is a gate that one day swings open.
 */
export function fareButtons(
  fare: string,
  lang: Language = 'en',
  /**
   * The village the fare was priced from, when it is NOT what the passenger
   * said — a pin standing in for words the tariff cannot place. Named
   * because a figure arrived at some other way is a figure somebody cannot
   * check, and this one is about to be agreed with a tap.
   */
  pricedFrom = '',
): OutboundMessage {
  return {
    kind: 'buttons',
    text: pricedFrom
      ? t('taxi_fare_from', lang, { fare, place: pricedFrom })
      : t('taxi_fare_quoted', lang, { fare }),
    buttons: fareButtonRow(lang),
  };
}

/**
 * The three answers a fare has, on their own.
 *
 * Exported so the row can go under a figure the base composed elsewhere
 * without a second copy of the ids drifting from this one. `taxi_fare` reads
 * the ends back as well as the money, so it keeps its own wording and takes
 * these.
 */
export function fareButtonRow(lang: Language = 'en'): { id: string; title: string }[] {
  return [
    { id: `${PREFIX}:fare:book`, title: t('fare_book', lang) },
    { id: `${PREFIX}:fare:change`, title: t('fare_change', lang) },
    { id: `${PREFIX}:fare:cancel`, title: t('fare_cancel', lang) },
  ];
}

/**
 * Having settled an end by name, ask for the exact spot.
 *
 * The NAME prices the trip and the PIN finds the door, and this is where the
 * second half belongs: after the place is known, so a pin can never muddle
 * the fare, and before the car is on the road, so the driver has it in time.
 *
 * Optional, and said so. A passenger standing in the road can give the
 * driver a gate instead of a village — Diamond is a large place — and one
 * booking a car for later has nothing useful to send and should not be made
 * to pretend otherwise.
 */
export function spotAsk(
  side: PickSide,
  place: string,
  lang: Language = 'en',
  fee = '',
  /**
   * Whether the figure is only the JOURNEY, with the load still to be added.
   *
   * True for a parcel nobody has sized yet. The sentence is otherwise the
   * same; the one word that changes is the one that would otherwise promise a
   * total this booking is about to exceed. Somebody who hears "delivery is
   * $7,900" and is charged $9,300 was misled by a word, and the word was ours.
   */
  journeyOnly = false,
  /**
   * The person receiving it, when that is not the customer.
   *
   * "Tap below to send YOUR exact spot and the associate will come straight to
   * YOUR door" went to a kitchen phoning an order in for Shivanie in Diamond.
   * The kitchen is not the door and nobody is going there. Empty for an
   * ordinary delivery, which is almost all of them.
   */
  forWhom = '',
  /**
   * True when the place and the fee have ALREADY been said to this customer.
   *
   * The sentence otherwise opens "*Plaisance* - got it, delivery is $2,100",
   * which is the right thing to say once and a strange thing to say twice in
   * consecutive messages. Only the question itself is left.
   */
  alreadySaid = false,
): OutboundMessage {
  // A DELIVERY asks for the map directly: WhatsApp's own location request,
  // whose single button opens the map picker itself.
  //
  // The two-button version cost two taps for one answer. A reply button
  // cannot open anything — all it can do is send its id back — so tapping
  // "📍 Send location" only told the shop to send the real request, and the
  // customer saw what looked like the same question asked twice.
  //
  // The price of the native one is that it carries exactly one button, its
  // own, with a label Meta chooses. Skip has to be sayable instead, which is
  // why the body invites the word and why the checkout step reads it as the
  // tap it stands for.
  //
  // A TAXI PICKUP joined it, and the condition in the paragraph above is
  // exactly why it could. "A passenger who cannot pin a street corner must
  // not be left holding a map request with no way past it" — true, and the
  // way past it is now already on their screen. `afterAnEndSettles` sends
  // the next question of the booking in the same turn as this ask, so
  // answering that question IS the way past, and a Skip button would only
  // be a second way to do what carrying on already does.
  //
  // The destination ask keeps its two buttons. It is the one that can be the
  // only thing in front of somebody — see `askTheSpotOf` — so it still
  // needs a door out of its own.
  if (side === 'drop' || side === 'from') {
    return {
      kind: 'location_request',
      text:
        side === 'drop'
          ? forWhom.trim() !== '' && !journeyOnly
            ? t('spot_ask_drop_for', lang, { place, fee, who: forWhom.trim() })
            : alreadySaid && !journeyOnly
              ? t('spot_ask_drop_again', lang)
              : t(journeyOnly ? 'spot_ask_drop_journey' : 'spot_ask_drop', lang, { place, fee })
          : t('spot_ask_from', lang, { place }),
      // So the map can be offered beside the right ask. WhatsApp's
      // location request holds one button and nothing else, so the map
      // has to travel as a second message, and the funnel that adds it
      // needs to know which end this is.
      side,
    };
  }

  // The destination ask carries the hint the shop already owns, and the
  // pickup ask does not need it: WhatsApp sends where you are standing
  // unless you move the map, which is exactly right for "where are you?"
  // and exactly wrong for "where are you going?". Without it, a passenger
  // at the kerb tapped Send location and the shop filed the kerb as the
  // destination — a drop-off pin on the spot the driver was collecting
  // from, and a card reading "50 m across town".
  const body = `${t('spot_ask_to', lang, { place })}${chr10}${chr10}${t('pin_elsewhere', lang)}`;

  return {
    kind: 'buttons',
    text: body,
    buttons: [
      { id: `${PREFIX}:${side}:spot`, title: t('spot_send', lang) },
      { id: `${PREFIX}:${side}:skip`, title: t('spot_skip', lang) },
    ],
  };
}

/**
 * Whether the exact spot of this end is worth asking for.
 *
 * THE PICKUP, ONCE AND ALONGSIDE. Patrice, 2026-12-04: "for taxi booking,
 * after the person states the pickup point the customer to send the location
 * of the pick up."
 *
 * This question was asked before, and taken out, and the complaint that took
 * it out was his too, reported from the live base with screenshots:
 * "whenever I am being asked to send my location for a taxi pick up it is
 * causing a lot of confusion. I therefore want to just send in words than
 * coordinates."
 *
 * BOTH ARE RIGHT, AND THEY ARE ABOUT DIFFERENT THINGS. What the first
 * version got wrong was never the question - a chauffeur sent to a pin finds
 * a passenger, and a chauffeur sent to "Diamond" hunts a village. It was
 * that the question STOPPED THE BOOKING: naming your pickup got you a map
 * request and nothing else, no fare and no next question, until you answered
 * it. Somebody standing in the road with location switched off had to find
 * Skip to get on, and "send in words than coordinates" is what that costs
 * when the shop will not take the words.
 *
 * So the words are still the whole of what a booking needs. The pin is asked
 * for in the same turn as the next question, by `afterAnEndSettles`, and
 * never in place of it. The fare is priced off the name before either
 * message is sent. Nobody is stopped, nobody needs Skip, and a passenger who
 * would rather type simply types - which is exactly what he asked for the
 * first time.
 *
 * THREE GUARDS, in the body below: a pin already on file and still fresh, a
 * question already asked, and a pickup the shop cannot yet name.
 *
 * THE DESTINATION, ONLY ONCE THE PICKUP IS PINNED - unchanged, and it still
 * means only what it says: somebody who sent a pickup pin is somebody who
 * pins, and the far end is worth offering them. With the pickup ask back,
 * that pin may now be one the shop asked for rather than one volunteered -
 * which is a widening, and a deliberate one: the evidence it reads is "this
 * passenger pins", and how the pin was prompted does not change that. The
 * destination ask keeps its two buttons and still takes the whole turn,
 * because it is the one that can be the only thing on somebody's screen.
 *
 * Three things had to line up for a destination pin to be filed as a pickup:
 * a pickup NAMED and not pinned, the destination's spot asked for, and the
 * passenger answering. The second cannot happen while the first is true -
 * `askTheSpotOf('to')` reads the same pin this reads - so the pair is still
 * impossible, and the pickup ask does not change that either.
 *
 * With both asks in play a pin arriving while the pickup is unpinned is
 * still the answer to the only spot question anybody was asked, so
 *
 *     held === null ? 'pickup' : 'destination'
 *
 * is right, and is now MORE right than it was: the pickup ask is the reason
 * such a pin arrives at all.
 *
 * WHAT THIS DOES NOT FIX: a pin nobody asked for. Somebody who names both
 * ends and then drops a pin on where they are going still has it filed as
 * the pickup. Only writing down which end the shop asked about catches that
 * one, and it is deliberately not here.
 *
 * `spot_late` still takes a pin sent after the booking and tells the
 * chauffeur, so the way to send one later has not moved either.
 */
export function askTheSpotOf(phone: string, side: 'from' | 'to'): boolean {
  const pinned = repo.getParcelDraft(phone);
  // THE SAME WINDOW FOR BOTH ENDS, which it was not when this only had to
  // answer about the destination. `pinStillTrue` holds it and three rules
  // now ask it.
  const stillTrue = pinStillTrue(pinned.updatedAt);

  // THE DESTINATION, ONLY ONCE THE PICKUP IS PINNED - and only while that
  // pin is still true. The evidence this reads is "this passenger pins", and
  // a pin the shop no longer trusts is no longer evidence of anything. It
  // also closes the hole a stale pin would otherwise open: both asks would
  // be live at once, and the slot rule would file the answer to the first as
  // an answer to the second.
  if (side === 'to') return pinned.pickup !== null && stillTrue;

  // ALREADY PINNED, SO ALREADY ANSWERED. Somebody who sent their pickup on
  // the map has given a better answer than this question asks for.
  //
  // But only while that pin is still TRUE, by the window measured above:
  // where somebody is standing NOW is the one thing a pickup pin is for.
  if (pinned.pickup !== null && stillTrue) return false;

  // AND ONCE. Three paths settle a pickup and each would ask on its own
  // turn; `repo.taxiSpotAsked` is how they agree. Somebody who was asked and
  // carried on without pinning has answered, and the answer was no.
  if (repo.taxiSpotAsked(phone)) return false;

  // A PICKUP THE SHOP CAN NAME. There is nothing to read back and nothing to
  // collect from until there is, and the first question of the booking is
  // already "where are we collecting you from".
  //
  // AND NOT WHILE THE OTHER END IS MISSING. Now that the destination is
  // asked for with a map of its own, a named pickup produced TWO pin
  // asks in one turn - "send your exact pickup spot" and "mark where
  // you are going" - which is two buttons and a passenger choosing
  // which question to answer. The refinement is worth having and it is
  // not worth having first: nothing can be priced without a
  // destination, and `repo.taxiSpotAsked` has not recorded an ask yet,
  // so this comes back the moment both ends are known.
  //
  // Here rather than at the three callers, because all three consult
  // this and a rule with three copies is a rule with two bugs.
  const known = endsKnown(phone);
  return known.from !== '' && known.to !== '';
}

/**
 * What the shop sends once an end has settled, whoever settled it.
 *
 * ONE place, because there were two and they disagreed. A TAPPED place came
 * through `handlePick` and a TYPED place through `afterSettling` in
 * `conversation.ts`, and both held their own copy of "spot ask, or straight
 * on to the next question" — which is the shape of every fault this file has
 * a paragraph about.
 *
 * THE PICKUP ASK RIDES ALONGSIDE, AND NEVER INSTEAD.
 *
 * This is the whole of what is different from the version that was taken
 * out, and it is the answer to why that one had to go. The old ask RETURNED:
 * naming your pickup got you a map request and nothing else — no fare, no
 * next question — until you answered it. So the booking stopped on a screen
 * some passengers cannot use, and the way on was a Skip button they had to
 * find.
 *
 * Here the ask and the next question go out in the same turn. A pin moves
 * the booking on and so does answering the question, so there is no screen
 * anybody can be stuck on and no Skip to look for. The shop asks for the pin
 * it wants; the passenger decides, by replying to whichever they like, and
 * the fare was priced off the WORDS before either message was sent.
 *
 * THE DESTINATION ASK STILL RETURNS, unchanged. It is only ever asked of
 * somebody who volunteered a pickup pin — `askTheSpotOf` — so it is asked of
 * people who pin, and it keeps its own Skip button for the ones who then
 * cannot. Leaving it as it was also means this change cannot be blamed for
 * anything it does.
 */
export function afterAnEndSettles(
  phone: string,
  side: 'from' | 'to',
  place: string,
  lang: Language = 'en',
): Extract<PickResult, { kind: 'reply' } | { kind: 'note' }> {
  if (!askTheSpotOf(phone, side)) {
    // The read-back rides in the next question's body rather than in a
    // message of its own. Where there is no next question — both ends
    // settled — `nextStep` returns a note and the read-back is the model's.
    const step = nextStep(phone, lang, t('end_noted', lang, { place }));

    // AND THE PICKUP'S DOORSTEP IS ASKED FOR ON THE TURN THAT COMPLETES
    // THE TRIP.
    //
    // It used to be asked the moment a pickup was named, which meant two
    // pin questions in one turn once the destination got a map of its
    // own - so `askTheSpotOf` now holds it back until both ends are
    // known. Held back, and then never asked: nothing consults it again,
    // because settling the SECOND end asks about that end and this one
    // returns before any of it. A passenger who typed both villages got
    // no doorstep at all and the chauffeur went back to hunting.
    //
    // So here, on the only turn where both ends are known and there is
    // still no pin: WhatsApp's own location button, beside the model's
    // reply rather than instead of it.
    if (side === 'to' && askTheSpotOf(phone, 'from')) {
      const pinAsk = spotAsk('from', landmarkAsAName(endsKnown(phone).from), lang);
      repo.markTaxiSpotAsked(phone);
      return step.kind === 'reply'
        ? { kind: 'reply', outbound: [...step.outbound, pinAsk] }
        : { kind: 'note', note: step.note, before: [pinAsk] };
    }
    return step;
  }

  const ask = spotAsk(side, place, lang);
  repo.markTaxiSpotAsked(phone);

  // The destination's ask is the whole turn, as it always was.
  if (side === 'to') return { kind: 'reply', outbound: [ask] };

  // The pickup's is not. No lead on the next question: the ask above has
  // already read the place back, and reading it back twice in two messages
  // would be the shop not listening to itself.
  const step = nextStep(phone, lang);
  return step.kind === 'reply'
    ? { kind: 'reply', outbound: [ask, ...step.outbound] }
    : { kind: 'note', note: step.note, before: [ask] };
}

/**
 * What the booking needs next, once an end has just been settled.
 *
 * ONE place decides it, because the order matters and used to be spread
 * across the callers. A pin with no name had the area asked the moment it
 * arrived — so pinning your pickup on a map was answered with "which area is
 * that?" instead of "where are you going?", which is not what somebody
 * booking a car is thinking about and was read as the destination question.
 *
 * Both ends first, then the price. An end is SETTLED when the shop knows
 * where it is — tapped off the tariff or pinned on a map — and PRICEABLE
 * only when it has a name the tariff carries. So the journey is collected
 * first, and anything that cannot be priced is asked about last, one end at
 * a time, immediately before the fare that needs it.
 *
 * The gate is unchanged: nothing is quoted or booked while an end has no
 * price. The question only moved to where it belongs.
 */
/**
 * The two ends as the shop actually knows them - NAMED OR PINNED.
 *
 * This used to live inside `nextStep` alone, and that was the bug behind a
 * loop nobody could get out of. Reported with screenshots: a passenger sent
 * their pickup on the map, was told "that is where the chauffeur will
 * collect you", was asked where they were going, typed *Mahaica* - and was
 * answered "*Mahaica* - got it. If you are there now, send your exact
 * location". Mahaica had become the PICKUP. Tapping Skip asked where they
 * were going again, and again, forever.
 *
 * `nextStep` knew the pin settled the pickup. The free-text interceptor in
 * `conversation.ts` did not: it read `repo.taxiPicks` by itself, found
 * `from` empty, and filled the empty blank. Two places answering the same
 * question two different ways, and the one that was wrong is the one a
 * passenger's typing goes through.
 *
 * So it is one function now, and every caller gets the same answer.
 *
 * Named ends still win over pinned ones: a name is better evidence than a
 * dropped pin, which may be the kerb outside or a point slid across a map.
 */
/**
 * Whether a pin the shop is holding still says where somebody IS.
 *
 * `associateLocationTtlMinutes` already answers "how long is a shared
 * position trusted" - three hours by default - and a rule about that is not a
 * rule to have two of. It was written for an associate's position and a
 * passenger's goes stale exactly the same way.
 *
 * IT HAS TO BE ASKED, because a parcel draft outlives the trip that filled
 * it. A draft is cleared when a job is booked or a picker is abandoned to the
 * menu, and NOT when somebody simply stops replying - so a coordinate from
 * this morning sat on file and three separate rules read it as fact:
 * `endsKnown` took it as a settled pickup, `askTheSpotOf` took it as a
 * question already answered, and the pin-slot rule in `conversation.ts` took
 * it as proof the next pin must be the far end. Every one of them is the same
 * mistake, and this is the one line all three now ask.
 *
 * The interceptor in `conversation.ts` already applied this window before
 * handing pins to `endsNote` - which is what told me where the rule belonged
 * and that it was in one place too few.
 */
export function pinStillTrue(updatedAt: string | null | undefined): boolean {
  const age = updatedAt ? Date.now() - new Date(updatedAt).getTime() : Infinity;
  return age <= config.associateLocationTtlMinutes * 60 * 1000;
}

/**
 * The taxi's way of asking for an end: a map, not a list of villages.
 *
 * PATRICE'S CALL, looking at the picker: "remove this from the taxi
 * conversation altogether and only use the location pin for pickup and
 * destination." A village name prices a trip and a pin says where a car
 * actually stops, and he would rather have the second.
 *
 * ONE MAP FOR A TRIP THAT HAS NOTHING, which asks for both ends at
 * once, and one for a trip that only wants the other end. Two pages
 * rather than one because re-marking a pickup already given is the
 * "I put in my pickup and it still asks" complaint wearing a map.
 *
 * THE PICKER IS STILL THE FALLBACK and it is not decoration: this page
 * needs a Google key, the key is on a billing account, and a taxi that
 * can only be booked through a map is a taxi nobody can book on the day
 * that key lapses. Where there is no map, the question goes back to
 * being a question.
 *
 * Words still work either way. What is removed is the ASKING, not the
 * reading: somebody who types "Diamond" is understood exactly as before.
 */
export function taxiMapAsk(
  side: 'from' | 'to',
  lang: Language,
  lead = '',
): OutboundMessage[] {
  if (browserMapKey() === '') return [];
  const link = pinPageLink(config.publicBaseUrl, side === 'to' ? 'destination' : 'trip');
  if (!link) return [];
  const ask = t(side === 'to' ? 'taxi_map_to' : 'taxi_map_both', lang);
  return [
    {
      kind: 'link_button',
      text: lead ? `${lead}\n\n${ask}` : ask,
      label: t('pin_both_label', lang),
      url: link,
    },
  ];
}

export function endsKnown(phone: string): { from: string; to: string } {
  const picks = repo.taxiPicks(phone);
  const draft = repo.getParcelDraft(phone);
  // A PIN THE SHOP NO LONGER TRUSTS IS NOT AN END IT KNOWS.
  //
  // Without this the shop quietly collected somebody from where they were
  // standing hours ago and never asked: `fromPin('pickup')` filled the
  // pickup, `endStillMissing` said only the destination was wanted, and the
  // next place they typed was read as the destination. Found by a stale pin
  // defeating the pickup pin ask, which is a smaller fault than the one it
  // was hiding.
  const pinned = pinStillTrue(draft.updatedAt)
    ? draft
    : { ...draft, pickup: null, destination: null };
  const fromPin = (side: 'pickup' | 'destination'): string => {
    const at = pinned[side];
    if (!at || typeof at.latitude !== 'number') return '';
    const end = priceableEnd('', { latitude: at.latitude, longitude: at.longitude });
    return end.fromPin ? end.place : '';
  };
  return { from: picks.from || fromPin('pickup'), to: picks.to || fromPin('destination') };
}

/** Which end the shop still cannot name, counting a pin as an answer. */
export function endStillMissing(phone: string): 'from' | 'to' | null {
  const ends = endsKnown(phone);
  return !ends.from ? 'from' : !ends.to ? 'to' : null;
}

export function nextStep(
  phone: string,
  lang: Language = 'en',
  /**
   * What to say above the next question, IN THE SAME MESSAGE.
   *
   * Every caller that settles an end has the same two things to say — the
   * place read back, and the next question — and all three sent them as two
   * messages: "*Rose Hall* — got it." and then, a second bubble later, "And
   * where are you going?". One thought, two notifications, and the first of
   * them cannot be answered.
   *
   * It goes here rather than at the callers because this is where the
   * picker is built, and because all three callers want it. Only the
   * `reply` branch can carry it: when both ends are settled this returns a
   * note for the model, which writes its own message and cannot be prefixed.
   */
  lead = '',
): Extract<PickResult, { kind: 'reply' } | { kind: 'note' }> {
  // An end used to be settled only by a NAME: a pin is a position, the
  // tariff is place names with no coordinates in it, and a pin could say
  // where somebody was and never what the trip cost — so taking one left the
  // shop asking for the area anyway, one question later.
  //
  // THAT PREMISE NO LONGER HOLDS. `priceableEnd` prices a pin from the
  // nearest village inside the pin tolerance, so a pin now says both where
  // somebody is and what the trip costs. Leaving it out of this meant a
  // passenger who sent their pickup location was asked for the pickup, which
  // is the "put in my pickup location and it still asks" complaint from the
  // other side.
  //
  // Named ends still win: a name is better evidence than a dropped pin,
  // which may be the kerb outside or a point slid across a map.
  const { from, to } = endsKnown(phone);

  // THE MAP ASKS, WHERE THERE IS A MAP. See `taxiMapAsk`: the picker is
  // what is left when the key is gone, not the first choice.
  if (!from) {
    const map = taxiMapAsk('from', lang, lead);
    return {
      kind: 'reply',
      outbound: map.length > 0 ? map : [endPicker(phone, 'from', lang, lead)],
    };
  }
  if (!to) {
    const map = taxiMapAsk('to', lang, lead);
    return {
      kind: 'reply',
      outbound: map.length > 0 ? map : [endPicker(phone, 'to', lang, lead)],
    };
  }
  const picksNow = { from, to };

  const fare = fareBetween(picksNow.from, picksNow.to);

  // BOTH ENDS SETTLED, SO THERE IS NO NEXT QUESTION TO CARRY THE LEAD.
  //
  // The other two branches put the acknowledgement in the body of the
  // picker they send. This branch sends nothing itself — the turn goes to
  // the model — and the callers used to post the acknowledgement as a
  // message of its own first, which is the two-message fault again: "*Rose
  // Hall* — got it." and then, separately, whatever the model writes.
  //
  // So the model is told to open with it, word for word, in its own
  // message. The words stay the shop's and the customer still gets their
  // place read back, which is the rule this must not break — it is said as
  // a requirement rather than a suggestion for that reason.
  //
  // It also closes a hole: `handlePick` dropped the acknowledgement
  // altogether on this branch, so somebody who TAPPED the end that settled
  // the pair had their choice read back by nobody.
  const opening = lead.trim() === ''
    ? ''
    : `OPEN WITH THIS LINE, word for word, then carry straight on in the SAME message: "${lead.trim()}" ` +
      'Nothing has been sent to them this turn, so if you leave it out their place is never read back at all. ' +
      'Do not send it as a separate message and do not rephrase it.';

  return {
    kind: 'note',
    note: [
      ...(opening ? [opening] : []),
      `[The passenger has given both ends of the trip: pickup *${picksNow.from}*, destination *${picksNow.to}*.`,
      fare
        ? `The tariff prices that at ${money(fare.fee)}.`
        : 'The tariff cannot price that pair, so the driver will agree the fare.',
      'Ask how many are travelling and anything the driver should know, then call book_taxi with',
      `pickup_address "${picksNow.from}" and destination_address "${picksNow.to}" exactly as written here.`,
      'Quote the fare and get a yes before booking, as always.]',
    ].join(' '),
  };
}

/** What a tap did, for the caller to act on. */
export type PickResult =
  /** Send these and stop; the agent is not involved. */
  | { kind: 'reply'; outbound: OutboundMessage[] }
  /**
   * Hand this to the agent in place of the customer's words.
   *
   * `before` is the shop's own messages, sent AHEAD of whatever the model
   * writes. Only one thing uses it — the pickup pin ask, which has to go out
   * in the same turn as the fare when the pickup is the end that settled
   * last. A base message cannot be folded into the model's, and the model
   * cannot send a location request, so it goes beside it.
   */
  | { kind: 'note'; note: string; before?: OutboundMessage[] }
  /** The passenger called it off. Clear the service and show the menu. */
  | { kind: 'cancelled'; outbound: OutboundMessage[] }
  /** They want the service menu. Clear the trip and send it. */
  | { kind: 'menu' };

/**
 * Acts on a tapped row.
 *
 * Everything that is still part of choosing a place is answered here with the
 * next screen. Only a finished choice, or a passenger stepping out of the
 * picker, reaches the agent — and then as a note saying plainly what happened,
 * because a tap has no words of its own.
 */
export function handlePick(phone: string, id: string, lang: Language = 'en'): PickResult | null {
  const pick = readPick(id);
  if (!pick) return null;
  // A delivery's list has its own handler, which refuses a taxi's ids for
  // the same reason this refuses a delivery's: the two keep different state,
  // and a drop row landing here would write a taxi pick for a journey nobody
  // is taking.
  //
  // Narrowed into its own name rather than tested in place, so that every
  // use below is an END OF A TRIP by type and not by hope.
  const side: 'from' | 'to' | null =
    pick.kind === 'fare' || pick.kind === 'trip'
      ? null
      : pick.side === 'drop'
        ? null
        : pick.side;
  if (pick.kind !== 'fare' && pick.kind !== 'trip' && side === null) return null;

  // Both ends, from one tap.
  //
  // Straight on to `nextStep`, which is the one road every booking takes, so
  // a trip booked this way is quoted and agreed exactly like any other. It
  // used to stop here and ask for the pickup pin first; `askTheSpotOf` says
  // why that question is gone.
  if (pick.kind === 'trip') {
    repo.setTaxiPick(phone, 'from', pick.from);
    repo.setTaxiPick(phone, 'to', pick.to);
    return nextStep(phone, lang);
  }

  if (pick.kind === 'fare') {
    if (pick.answer === 'cancel') {
      // Both ends and both pins, because a passenger who called this off is
      // not half way through anything any more.
      repo.clearTaxiPicks(phone);
      repo.clearParcelDraft(phone);
      return {
        kind: 'cancelled',
        outbound: [{ kind: 'text', text: t('taxi_cancelled', lang) }],
      };
    }

    if (pick.answer === 'change') {
      // The destination only. Where they are being collected from has not
      // changed, and asking it again would be the picker wasting their time
      // over a figure they did not like.
      repo.setTaxiPick(phone, 'to', '');
      return { kind: 'reply', outbound: [endPicker(phone, 'to', lang)] };
    }

    // IS THERE STILL A CAR? This is the one thing the old two-step bought,
    // and it had to move here when the fare moved into the message that says
    // a car is free.
    //
    // Between that message going out and this tap, the associate it was
    // about can clock off or take the only job going. `book_taxi` does refuse
    // in that case - but the model would be left to word it, and the sentence
    // somebody is owed here is not "nobody is on duty": they were promised a
    // car thirty seconds ago. `wait_gone` says it properly and keeps their
    // place at the front of the list.
    //
    // It guards every Book it tap and not only a callback's, because the
    // hazard is the same either way: the only other road to this tap is a
    // fare quoted while somebody WAS on duty, and a driver who clocks off
    // between the quote and the tap leaves exactly this hole.
    if (!repo.anyoneOnDuty()) {
      const picks = repo.taxiPicks(phone);
      const trip = picks.from && picks.to ? `${picks.from} to ${picks.to}` : picks.from || picks.to;
      repo.noteWaiting(
        phone,
        'taxi',
        trip,
        JSON.stringify({ from: picks.from, to: picks.to }),
      );
      return { kind: 'reply', outbound: [{ kind: 'text', text: t('wait_gone', lang) }] };
    }

    return {
      kind: 'note',
      note: '[The passenger tapped *Book it*: they have seen the fare and agreed it. Call book_taxi again with the same details and fare_confirmed true. Do not quote the fare again and do not ask whether it is all right — they have already answered that.]',
    };
  }

  if (pick.kind === 'list') {
    return { kind: 'reply', outbound: [endPicker(phone, pick.side, lang)] };
  }

  if (pick.kind === 'spot') {
    // WRITE THE PICKUP ASK DOWN. This button asks where they are
    // standing and nothing recorded that, so the pin that answered it
    // arrived looking like an unprompted one - and the slot rule, which
    // fills whichever end is missing, filed it as the DESTINATION
    // because the pickup already had a name. The chauffeur would have
    // been sent to where the passenger was going.
    //
    // `markTaxiSpotAsked` is the memory of having asked, which is
    // exactly what this is, so it also stops the shop asking again a
    // turn later.
    if (pick.side === 'from') repo.markTaxiSpotAsked(phone);
    return {
      kind: 'reply',
      outbound: [
        {
          kind: 'location_request',
          side: pick.side === 'from' ? 'from' : 'drop',
          text: t(pick.side === 'from' ? 'spot_prompt_from' : 'spot_prompt_to', lang),
        },
      ],
    };
  }

  // Declined, which is a real answer: somebody booking for later has nothing
  // to send. On to whatever the booking needs next.
  if (pick.kind === 'skip') return nextStep(phone, lang);

  if (pick.kind === 'back') {
    // One step, not all the way out: the end they are choosing starts again
    // and the other end stays exactly where they put it.
    return { kind: 'reply', outbound: [endPicker(phone, pick.side, lang)] };
  }

  if (pick.kind === 'menu') {
    // The trip goes with them. Somebody who has walked back to the front door
    // is not half way through choosing a car any more, and leaving a pickup
    // on file would have the next taxi start wherever this one was going to.
    repo.clearTaxiPicks(phone);
    repo.clearParcelDraft(phone);
    return { kind: 'menu' };
  }

  if (pick.kind === 'type') {
    // Whatever was chosen for this end is VOID. "Type the address" means
    // none of these, and a passenger who picked Timehri, thought better of
    // it and tapped this was asked "whereabouts in Timehri are you going?" —
    // because the choice was still on file and still in the history the
    // model reads. book_taxi falls back to that stored place too, so the
    // trip could have been booked to the village they had just rejected.
    repo.setTaxiPick(phone, side!, '');
    // The next thing they send is this end, whatever it turns out to be.
    repo.setTypingEnd(phone, side!);

    const end = side === 'from' ? 'pickup' : 'destination';
    return {
      kind: 'note',
      note: `[The passenger tapped "Type the address" for the ${end}: none of the places listed is where they mean. Any ${end} named earlier in this conversation is now WRONG — do not repeat it back or ask about it. Ask, in one short question, where the ${end} is, and take whatever they say. Do not send the picker again.]`,
    };
  }

  if (pick.kind === 'corridor') {
    const screen = corridorPicker(phone, pick.side, pick.corridor, pick.page, lang);
    // A corridor with nothing left to show is a tap on a stale list. Start
    // that end again rather than answering with an empty sheet.
    return { kind: 'reply', outbound: [screen ?? endPicker(phone, pick.side, lang)] };
  }

  repo.setTaxiPick(phone, side!, pick.place);
  // The place prices the trip; now the exact spot, which is the driver's
  // half of the answer and no part of the fare - if it is worth asking for.
  //
  // `afterAnEndSettles` decides, and it decides for a TYPED place too. The
  // two used to hold a copy of this each, which is how a tapped pickup and a
  // typed pickup came to be answered differently.
  return afterAnEndSettles(phone, side!, pick.place, lang);
}

/**
 * The nearest names to something the shop could not place, as taps.
 *
 * The dead end this replaces: a passenger writes "Vryheids Lus", is told the
 * shop has no set fare for it, and has nowhere to go but guess again with no
 * idea which spelling is being waited for. The name was one letter from a
 * village the shop prices.
 *
 * The rows are ORDINARY PLACE ROWS - the same ids the list sends, read by
 * the same `handlePick` - so tapping one settles that end and asks for the
 * spot exactly as choosing it from the list would. Nothing new happens after
 * the tap, which is why there is nothing new to go wrong.
 *
 * The title is the name they would recognise and the description is the
 * village that prices it, because for a landmark those are two different
 * words and the passenger needs to see both: "Brickdam Police Station" is
 * what they typed at, "Werk-en-Rust" is what it costs from.
 */
export function didYouMeanList(
  side: 'from' | 'to',
  said: string,
  meant: Meant[],
  lang: Language = 'en',
): OutboundMessage {
  const rows: { id: string; title: string; description?: string }[] = meant
    .slice(0, 3)
    .map((m) => ({
      id: `${PREFIX}:${side}:place:${m.place}`,
      title: m.name.slice(0, 24),
      ...(plain(m.name) === plain(m.place)
        ? {}
        : { description: t('pick_in_place', lang, { place: m.place }) }),
    }));

  rows.push(...wayOutRows(side, lang));

  return {
    kind: 'list',
    text: t('pick_did_you_mean', lang, { said }),
    button: t('pick_button', lang),
    rows: rows.slice(0, MAX_ROWS),
  };
}

/**
 * Whether this conversation should be shown the picker at all.
 *
 * Only for taxis, and only while the shop has a tariff to pick from. A shop
 * running on the flat fee has no places to list, and an empty picker is worse
 * than the question it replaced.
 */
export function pickerAvailable(): boolean {
  return stretches().length > 0 && Boolean(config.store.zonesPath);
}

/**
 * A tapped row on the DELIVERY list.
 *
 * Kept apart from handlePick, which is a taxi's two ends and its fare gate.
 * This one has a single end and a different meaning for settling it: the
 * place is written down as the delivery zone, the charge is recorded as
 * agreed, and the next question is the pin rather than the other end of a
 * journey.
 *
 * A tap IS the agreement to the fee. They chose a row with the figure
 * printed on it, which is a clearer yes than any read-back in words.
 */
export function handleDropPick(
  phone: string,
  id: string,
  lang: Language = 'en',
): PickResult | null {
  const pick = readPick(id);
  // A trip is BOTH ends of a taxi journey and has no side at all, so it is
  // refused here for the same reason this refuses a taxi's other rows: the
  // two handlers keep different state, and a trip landing here would write a
  // journey into a grocery order.
  if (!pick || pick.kind === 'fare' || pick.kind === 'trip' || pick.side !== 'drop') return null;

  if (pick.kind === 'menu') return { kind: 'menu' };
  if (pick.kind === 'back' || pick.kind === 'list') {
    return { kind: 'reply', outbound: [endPicker(phone, 'drop', lang)] };
  }

  if (pick.kind === 'corridor') {
    const page = corridorPicker(phone, 'drop', pick.corridor, pick.page, lang);
    // Off the end of a corridor is not an error, it is the end of the list.
    return { kind: 'reply', outbound: [page ?? endPicker(phone, 'drop', lang)] };
  }

  if (pick.kind === 'type') {
    return {
      kind: 'note',
      note:
        '[They tapped *Type the address* on the delivery list, so the places shown are NOT where they are going. ' +
        'Ask for the address in words, then call delivery_zone with it.]',
    };
  }

  if (pick.kind === 'spot') {
    return {
      kind: 'reply',
      outbound: [{ kind: 'location_request', text: t('spot_prompt_to', lang) }],
    };
  }

  if (pick.kind === 'skip') {
    return {
      kind: 'note',
      note:
        '[They chose not to send a pin for the delivery. The place and the delivery charge are settled — ' +
        'do not ask for either again. Carry on with the order, and take the street address in words.]',
    };
  }

  // A place, which is the whole point of the list.
  const settled = settleDeliveryPlace(phone, pick.place);
  if (!settled) {
    // The row named a place the tariff no longer carries - a list sent
    // before a deploy, tapped after it. Ask again rather than guess.
    return { kind: 'reply', outbound: [endPicker(phone, 'drop', lang)] };
  }

  // AND HOW BIG IT IS, when the thing being carried is a parcel.
  //
  // THE SAME RULE IN THE SECOND PLACE A VILLAGE SETTLES. `delivery_zone` asks
  // this when the model settles a place; a tap on this list settles one
  // without the model, and a parcel that arrived this way would have reached
  // the gate with the load unpriced - a barrel carried at an envelope's price,
  // and nobody would ever have seen it happen.
  const needsSize =
    repo.getService(phone) === 'parcel' && !isParcelSize(repo.getParcelDraft(phone).size);

  return {
    kind: 'reply',
    outbound: [
      spotAsk('drop', settled.place, lang, money(settled.fee), needsSize),
      // The journey's price is in hand right here, so the size question
      // carries it rather than saying it exists.
      ...(needsSize ? [sizeList(lang, settled.fee)] : []),
    ],
  };
}

