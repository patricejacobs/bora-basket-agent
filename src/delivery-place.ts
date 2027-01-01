/**
 * Settling where a delivery is going, and what that costs.
 *
 * One function, because there are now two ways to arrive at the same answer
 * — the customer taps their village off a list, or they type it and agree
 * the read-back — and the two must price identically. A parcel priced one
 * way by the list and another way by the tool is the sort of fault nobody
 * finds until a sender argues about a figure at a gate.
 *
 * Everything it knows is already in the tariff and the draft. What it adds
 * is the one rule that is easy to get wrong in two places: a PARCEL is
 * priced from both ends and its zone belongs to the parcel, not to the
 * customer, because a parcel goes where the customer is not.
 */
import * as repo from './db/repo.ts';
import { findZone, findZoneForDelivery, fareBetween, plain, zones } from './zones.ts';
import { priceableEnd } from './taxi.ts';
import { upliftFor } from './parcel-size.ts';

export type SettledPlace = {
  /** The tariff's own name for it. */
  place: string;
  /** The band it was priced under. */
  zone: string;
  /** What this customer will be charged, and has now agreed. */
  fee: number;
  /** "Parika to Diamond", where both ends did the pricing. */
  pricedBy: string;
  /**
   * What the LOAD added, over and above the journey.
   *
   * Reported separately because the two answer different questions at a gate.
   * "Why is it $4,600?" is answered by "Parika to Diamond is $3,200 and a
   * barrel adds $1,400", and a single total answers nothing.
   */
  sizeUplift: number;
};

/**
 * Writes the zone down, works out the charge, and records it as agreed.
 *
 * Agreed is the right word for both routes. A tap IS the agreement — they
 * chose the row themselves, with the figure printed on it — and the typed
 * route gets here only after the name has been read back and accepted.
 *
 * Returns null when the tariff has never heard of the place, which is the
 * caller's cue to offer the list or the flat rate rather than to guess.
 */
export function settleDeliveryPlace(phone: string, place: string): SettledPlace | null {
  const quote = quoteDeliveryPlace(phone, place);
  if (quote === null) return null;

  if (repo.getService(phone) === 'parcel') repo.setParcelZone(phone, quote.place);
  else repo.setDeliveryZone(phone, quote.place);

  // The promise. place_order and create_parcel_job refuse to charge more
  // than this, which is what makes a quote a quote rather than a courtesy.
  repo.setFeeAgreed(phone, quote.fee);

  return quote;
}

/**
 * A SIZE WRITTEN DOWN, AND THE MONEY PUT RIGHT WITH IT.
 *
 * The one way to record a parcel's size, because recording it is half the
 * job: the fee is agreed when the PLACE is settled, and a size that arrives
 * afterwards changes the fee without changing the agreement. Measured, and
 * it cost real money:
 *
 *     size first, then the place   agreed $3,100   journey + the suitcase
 *     the place first, then size   agreed $1,700   the journey alone
 *
 * The second is the order a conversation actually goes in. A real booking
 * quoted $3,100 for a large suitcase from Campbellville to Diamond and
 * created PCL-00061 at $1,700 - and the agent, reading the books rather than
 * its own words, told the customer "one correction in your favour". The shop
 * carried a suitcase at an envelope's price and said thank you.
 *
 * Both of the base's own paths re-settled; the AGENT's did not, and that is
 * the path "a large suitcase" takes. So the re-settle lives here, with the
 * write, where no path can have one without the other.
 */
export function sizeWrittenDown(phone: string, size: string): SettledPlace | null {
  repo.saveParcelSize(phone, size);
  const zone = repo.getParcelDraft(phone).zone;
  // Nothing to re-agree until a destination is settled. When one arrives
  // later it prices itself with the size already in the draft, which is the
  // half that always worked.
  return zone ? settleDeliveryPlace(phone, zone) : null;
}

/**
 * What it WOULD cost, written down nowhere.
 *
 * The base has to be able to say "that village is $1,800" in the middle of
 * a question, before anybody has agreed to anything — and a figure quoted
 * by one rule and charged by another is the fault this whole file exists to
 * prevent. So the settlement above is this function plus three writes, and
 * there is one place that knows a parcel is priced from both ends.
 */
/**
 * THE PLACE A LOT NUMBER IS BOUND TO, when the address names more than one.
 *
 * "334 Republic Park, Peters Hall, East Bank Demerara" names two priced
 * places. The tariff answered Peter's Hall at $1,000; Republic Park, the
 * scheme the house actually stands in, is $900. Whenever both are written
 * down, Peter's Hall won, whatever the word order.
 *
 * THE CARD AND THE BILL MUST AGREE. The associate's card now reads "334
 * Republic Park", because a lot number binds to the scheme it is a lot of.
 * Charging for Peter's Hall while the card says Republic Park is a worse
 * fault than either figure on its own.
 *
 * SO THE RULE IS NARROW ON PURPOSE: only a place with a LOT NUMBER against
 * it can take the decision, and only if the tariff prices that place on its
 * own. A blanket "the first place named wins" was measured first and
 * refused - it moved 756 of 1,497 two-place addresses, some onto zones with
 * no price at all ("334 Benab, Georgetown" became Benab, unpriced). This
 * one moves 41 of 1,103, and they are corrections in both directions:
 *
 *     334 Better Hope, East Coast   Hope East Coast $4,000 -> Better Hope $2,200
 *     334 New Haven, West Coast     Java West Coast $2,700 -> New Haven $500
 *     334 Two Friends, East Bank    Friendship EB $2,600 -> Two Friends $4,300
 *
 * The last one goes UP: the base was reading "Friendship" when the customer
 * had written Two Friends, a different village.
 *
 * Earliest start wins, and at the same start the LONGEST name, so "Belle
 * Vue West Coast Berbice" ($10,700) is never read as "Belle Vue" ($2,600).
 */
function schemeALotNumberIsOn(said: string): Extract<DeliveryPrice, { kind: 'priced' }> | null {
  const flat = (text: string) => ` ${text.toLowerCase().replace(/[^a-z0-9]+/gu, ' ').trim()} `;
  const hay = flat(said);
  let best: { place: string; at: number; len: number } | null = null;

  for (const zone of zones()) {
    if (!zone.place) continue;
    const needle = flat(zone.place);
    const at = hay.indexOf(needle);
    if (at < 0) continue;
    // The name must stand straight after a lot number. "25 Garnet St Kitty"
    // has Kitty after a STREET, not after a number, so it is left alone.
    if (!/(?:^|\s)(?:lot\s)?\d{1,5}\s?[a-z]?\s$/u.test(hay.slice(0, at + 1))) continue;
    if (!best || at < best.at || (at === best.at && needle.length > best.len)) {
      best = { place: zone.place, at, len: needle.length };
    }
  }
  if (!best) return null;

  // Never onto a zone with no price of its own. That is what sank the
  // blanket version, and it is the whole guard.
  const own = priceDelivery(best.place);
  return own.kind === 'priced' ? own : null;
}

/**
 * A door with its village on it.
 *
 * Reported from the live base: a delivery changed to Bagotville, the map
 * skipped, "opposite the big tree" written down as the door. The price card
 * read "at opposite the big tree" and the associate's job read "Take to:
 * opposite the big tree" - opposite which big tree, in a country of them.
 *
 * Not every customer knows a street name, and plenty never will: a
 * description and the area is a perfectly good address between the two of
 * them and useless as either half alone. So the village travels with the
 * door everywhere the door is printed, and leads it.
 *
 * Asked first whether the door already says it, because a full street
 * address usually carries its own - "13 Prince William Street, Plaisance" -
 * and every one of those would otherwise read "..., Plaisance, Plaisance".
 *
 * Here rather than at either caller, so the card the customer reads and the
 * job the associate is sent cannot drift apart.
 */
/**
 * Whether a door is written as an ADDRESS rather than as directions.
 *
 * The test is a lot marker or a road word, and deliberately not "does it
 * start with a number": "3rd gate after the church" starts with one and is
 * directions, while every real address here carries a road word or a lot -
 * "Lot 3 Mosque Road", "13 Prince William Street", "45 Diamond Public
 * Road". Wrong either way it is only a comma and a word order, never a
 * wrong address.
 *
 * English words only, because addresses in this country are written in
 * English whatever language the conversation is in.
 */
function looksLikeAStreet(said: string): boolean {
  return /\blot\b|\b(?:street|st|road|rd|avenue|ave|drive|lane|ln|highway|hwy|dam|scheme|crescent|circle|close|terrace|boulevard|blvd|walk|alley|path|gardens?|field|block)\b/iu
    .test(said);
}

/**
 * The words that mark what follows as ROUTING rather than an address.
 *
 * Shared by the two readers on purpose. Reported from the live base after
 * the first half of this was built: "Stanleytown Through Canal No. 2
 * Road" put *Through Canal No. 2 Road* on the card as the street address.
 * Canal No. 2 Road carries a number, so the door reader - which asks for
 * a digit - took it, while the route reader took it too. Both were right
 * by their own rule and the card was wrong.
 *
 * One list, read by both, so a phrase cannot be a route and an address at
 * the same time.
 */
export const WAY_IN_WORDS =
  '\\b(?:com(?:e|ing)\\s+(?:in\\s+)?(?:through|thru|via)|go(?:ing)?\\s+(?:through|thru)|through|thru|via|entrance\\s+from|enter\\s+from|access(?:ed)?\\s+from|by\\s+way\\s+of|turn\\s+in\\s+(?:at|from))';

/**
 * The way in, when it is not the same thing as the address.
 *
 * Reported from the live base: "Victoria Through Belfield Road". It looks
 * like a customer naming two villages, or naming a street, and it is
 * neither. PATRICE, who knows the country and I do not: the house is in
 * Victoria, the road that reaches it is in Belfield, and a CANAL runs
 * between them. A number of villages sit like this - the address is
 * reachable only from the adjoining village.
 *
 * So "Belfield Road" is not the street address in Victoria. Writing it
 * down as one would tell the associate the house is on Belfield Road,
 * which is false, and it would look to the next reader as though the door
 * had been answered when nobody has said which house it is.
 *
 * It is routing, and routing is what the associate needs on its own line.
 * The village is untouched: Victoria prices the delivery, as it should.
 */
export function accessRouteSaid(said: string, place: string): string | null {
  const whole = String(said ?? '').trim();
  if (whole === '' || String(place ?? '').trim() === '') return null;

  const hit = whole.match(new RegExp(`${WAY_IN_WORDS}\\s+(.{3,60}?)\\s*$`, 'iu'));
  if (!hit) return null;

  const way = (hit[1] ?? '').replace(/^[\s,;:.-]+|[\s,;:.]+$/gu, '').trim();
  if (way === '' || way.length > 60) return null;
  // Not the village itself said twice, which carries nothing.
  if (plain(way) === plain(place)) return null;
  // Substance: a road, or at least two words of somewhere. "through there"
  // is not routing anybody can drive.
  const road =
    /\b(?:street|road|avenue|drive|lane|highway|dam|scheme|crescent|circle|close|terrace|boulevard|walk|alley|path|trail|bridge|gate|junction|turn)\b/iu;
  if (!road.test(way) && way.split(/\s+/u).length < 2) return null;
  if (!/\p{L}{3}/u.test(way)) return null;
  return way;
}

export function doorWithPlace(door: string, place: string): string {
  const said = String(door ?? '').trim();
  const where = String(place ?? '').trim();
  if (said === '' || where === '') return said;
  if (plain(said).includes(plain(where))) return said;

  // WHICH SIDE THE VILLAGE GOES DEPENDS ON WHAT THE DOOR IS.
  //
  // A description is directions, and directions run in the order somebody
  // drives them: get to Bagotville, then look for the tree. "Bagotville
  // opposite the big tree".
  //
  // A lot and a road is an address, and an address is written the way this
  // country writes one: "Lot 3 Mosque Road, Beterverwagting". Leading the
  // village on one of those reads wrong to everybody who will ever hold it.
  return looksLikeAStreet(said) ? `${said}, ${where}` : `${where} ${said}`;
}

export function quoteDeliveryPlace(phone: string, place: string): SettledPlace | null {
  const read = priceDelivery(place);
  if (read.kind !== 'priced') return null;

  // A lot number against a place settles which place it is. See
  // `schemeALotNumberIsOn`: the card already says "334 Republic Park", so
  // the bill must say Republic Park too.
  const known = schemeALotNumberIsOn(place) ?? read;

  const forParcel = repo.getService(phone) === 'parcel';
  const draft = forParcel ? repo.getParcelDraft(phone) : null;

  // THE SENDER'S END, READ BY THE BOOK THAT KNOWS BUILDINGS.
  //
  // `fareBetween` asks the tariff directly, and the tariff holds villages -
  // not the named buildings people actually send parcels from. So a sender's
  // address the tariff could not read made the second end vanish and the
  // parcel was priced from the recipient's end alone, as though it had
  // started at this shop's own door.
  //
  // MEASURED ACROSS THE WHOLE LANDMARK BOOK: of 1,229 names, the tariff reads
  // a village out of 412. The other 817 reached `fareBetween` as words it
  // could not place - 782 of them buildings this shop's own book knows
  // exactly where to find. Against four ordinary destinations that is 1,324
  // parcels undercharged and 209 overcharged out of 3,128, and the worst of
  // them are not small:
  //
  //     Agape Ministries (Scottsburg) -> Kitty    charged $500, both ends $17,100
  //     All Saints Anglican (Vryman's Erven) -> Kitty  charged $500, both ends $11,100
  //
  // `priceableEnd` is the reader that already decides which words a FARE is
  // computed from, pin included, and it consults the landmark book. Sending
  // the sender's end through it is the whole fix: one call, in the one place
  // that knows a parcel is priced from both ends.
  const said = draft?.sender.address ?? '';
  const from = forParcel && (said || draft?.pickup) ? priceableEnd(said, draft?.pickup ?? null).place : '';
  const bothEnds = from ? fareBetween(from, known.place) : null;

  // AND WHAT IS BEING CARRIED, which the journey says nothing about.
  //
  // The tariff is the SMALL-parcel price - every fare in it was set at 95% of
  // what the competition charges to carry a small parcel that far - so an
  // envelope adds nothing and everything bigger adds the step between their
  // published size bases at the same 95%: a shoe box $500, a suitcase $1,400,
  // a barrel $2,900. Until this existed a stove to Diamond cost what an
  // envelope to Diamond cost, $1,700, while they would have charged $4,790
  // for the stove.
  //
  // HERE, with the both-ends rule, because this is the one function that
  // prices a parcel and a figure quoted by one rule and charged by another is
  // the fault this whole file exists to prevent.
  const uplift = forParcel ? upliftFor(draft?.size ?? '') : 0;
  const journey = bothEnds ? bothEnds.fee : known.fee;

  return {
    place: known.place,
    zone: known.zone,
    fee: journey + uplift,
    pricedBy: bothEnds ? bothEnds.explanation : '',
    sizeUplift: uplift,
  };
}

/**
 * What the tariff can tell a BAG about a place, and WHY when it cannot.
 *
 * THE ONE PLACE that decides whether a place can take a delivery and what
 * that costs. Everything that prices a delivery comes through here — the
 * customer's quote, the settlement, and the restaurant's own `deliver`
 * line — because a figure quoted by one rule and charged by another is the
 * fault this whole file exists to prevent.
 *
 * It answers with a REASON rather than with null, and that is not
 * decoration. The three ways a place can fail are three different sentences
 * to the person waiting, and a caller holding only `null` has to say "I
 * cannot place that", which is the one answer that loses the fare.
 */
export type DeliveryPrice =
  /** The tariff's own name for it, the band, and the charge. */
  | { kind: 'priced'; place: string; zone: string; fee: number }
  /** More than one place a bag could reach answers to that name. */
  | { kind: 'ask'; candidates: string[] }
  /** A real place, priced for a car only. */
  | { kind: 'tooFar'; place: string }
  /** The tariff has never heard of it. */
  | { kind: 'nowhere' };

export function priceDelivery(place: string): DeliveryPrice {
  // Asked as a DELIVERY, so the tariff has already set aside the places a
  // bag cannot reach — see `findZoneForDelivery`. Narrowing an ambiguous
  // answer here instead would mean deciding MONEY from a candidate list the
  // matcher had already cut to four to fit on a screen.
  const known = findZoneForDelivery(place);

  if (known.kind === 'found') {
    // Priced for a car, not for a bag. Berbice went into the tariff as taxi
    // fares only — Moleson Creek is 190 km each way — and refusing here
    // rather than at each caller means a row cannot be charged by a path
    // that forgot to ask.
    if (known.match.taxiOnly) return { kind: 'tooFar', place: known.match.place };
    const { place: named, zone, fee } = known.match;
    return { kind: 'priced', place: named, zone, fee };
  }

  // Still more than one place a BAG could reach, so it is a real question
  // and the names of them are what the asker needs.
  if (known.kind === 'ambiguous') {
    return { kind: 'ask', candidates: known.candidates.map((c) => c.place) };
  }

  // Nothing a bag can reach. Either the tariff has never heard of the place,
  // or every meaning of the name is a taxi fare — and the second of those is
  // worth saying out loud rather than calling it unknown, because the place
  // is real and on a road.
  const forACar = findZone(place);
  if (forACar.kind === 'found') return { kind: 'tooFar', place: forACar.match.place };
  if (forACar.kind === 'ambiguous' && forACar.candidates.every((c) => c.taxiOnly)) {
    return { kind: 'tooFar', place: forACar.candidates[0]!.place };
  }
  return { kind: 'nowhere' };
}

/**
 * The same answer for a caller that only needs the figure.
 *
 * The outlet's own `deliver` command prices a meal before there is a
 * conversation to read a draft out of; this is the chokepoint without one.
 */
export function deliveryFeeFor(place: string): { place: string; zone: string; fee: number } | null {
  const priced = priceDelivery(place);
  return priced.kind === 'priced'
    ? { place: priced.place, zone: priced.zone, fee: priced.fee }
    : null;
}

/**
 * Does this typed street belong to a different village than the one chosen?
 *
 * The pin has had a check since Shawn's Uitvlugt pin turned up under a Mocha
 * price. The street had none, and it is the same fault by the other road:
 * choose Mocha, decline the map, type "Lot 12 Buxton Public Road", and the
 * card carries a Mocha price over a Buxton address with nothing on it to say
 * the two disagree. Buxton is 15 km from Mocha and $200 more, and the
 * associate is the one who finds out.
 *
 * Returns the village the address names, or null when there is nothing to
 * raise — and it is deliberately quiet, because a false alarm costs a real
 * customer an extra question every time:
 *
 *   an address the tariff cannot place is NOT a conflict. Most Guyanese
 *   addresses are landmarks — "the yellow house by the mosque" — and the
 *   shop has no business arguing with those;
 *
 *   the chosen village named anywhere in the line settles it. "Lot 2 Bel Air
 *   Street, Mocha" is a Mocha address with a street in it, and the matcher
 *   picks the street;
 *
 *   so is a village whose name contains the chosen one — "Lot 4 Little
 *   Diamond" under Diamond. That one can still be the wrong band, but the
 *   two are neighbours by name and often by road, and asking about every one
 *   of those would teach people to tap past the question.
 */
export function streetNamesElsewhere(typed: string, chosen: string): string | null {
  const going = chosen.trim();
  if (going === '') return null;

  const named = findZone(typed);
  if (named.kind !== 'found') return null;
  if (named.match.place.trim().toLowerCase() === going.toLowerCase()) return null;
  if (mentions(typed, going) || mentions(named.match.place, going)) return null;

  // A HOUSE NUMBER IS NOT A VILLAGE.
  //
  // The Corentyne villages are numbered - No. 15 Susannah, No. 19 Kendalls,
  // No. 25 Industry - and the matcher was reading the digits alone. "25
  // Garnet St" chosen for Kitty came back as No. 25 Industry: a village the
  // customer never named, sixty miles away and several bands up. The door
  // was then filed under THAT village, so `doorFor` could not find it for
  // Kitty and the street was asked for a second time - and worse, the
  // "usual address" shortcut reads the same field, so a returning customer
  // would have been sent to Corentyne at Corentyne's price.
  //
  // MEASURED over house numbers 1-200 across eight common street names:
  // 128 of 1,600 doors, 8%, were filed under a village nobody mentioned,
  // every one of them a numbered Corentyne village.
  //
  // So the village has to be named in WORDS, not in digits: at least one
  // word of its name, three letters or more, has to appear in the line.
  // "Lot 12 Buxton Public Road" shares "buxton" and is still caught, which
  // is the conflict this whole function exists for.
  if (!sharesAWord(typed, named.match.place)) return null;

  return named.match.place;
}

/**
 * Does the line carry a real WORD of this place's name, not just its digits?
 *
 * Three letters or more, so "No. 25 Industry" cannot ride in on "no" either.
 */
function sharesAWord(line: string, place: string): boolean {
  const words = (said: string): string[] =>
    said.toLowerCase().replace(/[^a-z0-9]+/gu, ' ').trim().split(' ').filter(Boolean);
  const inLine = new Set(words(line));
  return words(place).some((w) => /[a-z]{3}/u.test(w) && inLine.has(w));
}

/** Is this place's name one of the words in that line? */
function mentions(line: string, place: string): boolean {
  const flat = (said: string): string =>
    ` ${said.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ')} `;
  return flat(line).includes(flat(place));
}

/**
 * Is the door the base already holds in the place this order is going to?
 *
 * A customer's saved address and pin are *home*. They answer "where does
 * this go?" only when this order is going home — and the moment it is not,
 * they are worse than nothing, because they are specific, confident and
 * wrong.
 *
 * Shawn chose Mocha and tapped Skip. The base decided it already had his
 * door, from a street saved in Georgetown and a pin saved in Uitvlugt, and
 * put all three on one card: a Georgetown address, a Uitvlugt map link, a
 * Mocha price. Skip had quietly come to mean "use whatever you have, from
 * wherever", when what the customer said was "I have nothing to add".
 *
 * Two ways of knowing, in order:
 *
 *   the zone recorded with the door, written when it was settled — exact,
 *   and the only one that can speak for a PIN, which carries no address of
 *   its own;
 *
 *   failing that, the village named in the written address itself, which is
 *   all there is to go on for every row saved before this was recorded.
 *
 * Where neither can say — an address with no village in it, a shop with no
 * tariff at all — the answer is false, and the customer is asked. One extra
 * question beats one delivery to the wrong village.
 */
export function savedStreetIsIn(phone: string, place: string): boolean {
  const going = place.trim().toLowerCase();
  if (!going) return false;

  const recorded = repo.addressZone(phone).trim();
  if (recorded) return recorded.toLowerCase() === going;

  const written = (repo.getCustomer(phone).address ?? '').trim();
  if (!written) return false;
  const named = findZone(written);
  return named.kind === 'found' && named.match.place.toLowerCase() === going;
}

/**
 * The same question of the PIN, which is asked separately because the two
 * travel apart.
 *
 * Shawn typed a street at Mocha and skipped the pin. His address then
 * belonged to Mocha and his pin still belonged to Uitvlugt — so one answer
 * covering both would have declared a Uitvlugt pin a Mocha door the moment
 * he answered the street question, and printed the link to prove it.
 *
 * A pin carries no address of its own, so there is nothing to fall back on:
 * an unrecorded pin could be anywhere, and anywhere is not a door. Pins
 * saved before this column existed are therefore not trusted for a place
 * the written address cannot vouch for.
 */
export function savedPinIsIn(phone: string, place: string): boolean {
  const going = place.trim().toLowerCase();
  if (!going) return false;
  if (repo.getCustomer(phone).location === null) return false;

  const recorded = repo.pinZone(phone).trim();
  if (recorded) return recorded.toLowerCase() === going;

  // No record of where it was dropped: fall back to the address it was
  // saved alongside, and only when that address can speak for itself.
  return repo.addressZone(phone).trim() === '' && savedStreetIsIn(phone, place);
}
