/**
 * The taxi tariff — which is, for now, the waiting charge and nothing else.
 *
 * The shop quotes no fare. The driver agrees that with the passenger in the
 * car, and every message in the system is written to keep it that way. What
 * the shop does set is the waiting rate, so that two drivers kept waiting the
 * same twenty minutes do not charge two different figures and leave the shop
 * explaining why.
 *
 * It goes on the DRIVER's card and nowhere near the passenger's messages.
 * Publishing half a fare — the waiting but not the fare it is added to —
 * invites the obvious question, and the shop has no answer to it.
 *
 * Ten minutes are free. A passenger locking a door, finding a bag, saying
 * goodbye to somebody is not a passenger who has kept a car waiting, and
 * $800 for three minutes is a fare nobody will pay twice. After that it is
 * blocks: any part of a block is a whole one, because a driver sitting at a
 * kerb cannot be asked to bill by the minute.
 */
import { config, money } from './config.ts';
import { fareBetween, findZone } from './zones.ts';
import { coordsFor, nearestPlace, straightKm } from './place-coords.ts';
import { pinForLandmark, placeOfLandmark } from './landmark-memory.ts';

/**
 * How far the tariff's reading of a NAME may be from where the book says the
 * building actually stands, before the book is believed instead.
 *
 * The tariff is consulted first and it is right to be: of 202 landmarks where
 * the two books disagree, 143 are a building within 2 km of the village
 * spelled out in its name, filed by the book under a neighbour whose marker
 * happened to be nearer. Those must keep working.
 *
 * But the disagreements do not thin out evenly. Measured against the
 * building's own coordinate:
 *
 *     0-2 km   143      <- village boundaries. The tariff is right.
 *     2-5 km    22      <- mixed, and mostly the same fare either way.
 *     5-10 km    6      <- equal or the book, but Ogle/Linden are same-fare
 *    10-20 km    9      <- the book, every one
 *    20-50 km    3      <- the book, every one
 *      50 km+   19      <- the book, every one
 *
 * Above five kilometres the book is right or the fare is the same in all
 * thirty-seven, and the faults are the same shape every time: a WORD of the
 * name matched a village. `Aum Sai Ram` became Rome. `Ministry of Tourism,
 * Industry and Commerce` became Industry. `Woodlands Hospital` in
 * Cummingsburg became a Berbice village 83 km away. `Kingston Mosque` on the
 * Corentyne became the Georgetown ward, $500 against $17,400.
 *
 * Five, and the line is drawn there rather than higher because the band from
 * five up holds no case the tariff wins — the six between five and ten are
 * Ogle and Linden buildings where both answers cost the same. And not lower,
 * because the 2-5 km band is genuinely mixed and the book can be the wrong
 * one there: `Four Points by Sheraton` is on Main Street and the book files
 * it under Agricola, 2.5 km from its own pin. Below this line the tariff
 * keeps the last word, which is what it is owed for the 143.
 */
export const NAME_FROM_ELSEWHERE_KM = 5;

/**
 * What the shop charges for a trip, from the same tariff as everything else.
 *
 * The delivery table prices one journey - out of Georgetown - and a taxi runs
 * from anywhere to anywhere, which is why this was left to the driver for so
 * long. `fareBetween` prices both ends, so the same file that says what a
 * delivery to Farm costs now says what a trip from Georgetown to Farm costs,
 * and they are the same figure.
 *
 * Null when either end is not in the tariff. Better to say the driver will
 * agree it than to invent a number for a place the shop cannot name.
 */
/**
 * The place to PRICE an end from, which is not always the words given.
 *
 * The tariff is 185 village names. A passenger standing on King Street has
 * said something true and useful that the tariff cannot place, and until
 * now that meant no fare at all: the card read "Fare not set — agree it
 * with the passenger", and a figure got haggled at a kerb by two people
 * with no figure in front of them.
 *
 * But by then the shop usually holds a pin, because an unplaceable pickup
 * is asked for one. A pin IS a place; it just does not carry a name. So the
 * nearest village in the tariff lends it one, and the trip is priced from
 * there.
 *
 * Only when it is genuinely near. Beyond the pin tolerance — the same
 * figure that decides whether a pin belongs to the village somebody chose —
 * the nearest village is not where they are, it is merely the closest the
 * tariff comes, and a fare built on that would be invented. Those still go
 * to the driver to agree, as they always did.
 *
 * The words are untouched: this decides the FARE, never what the driver is
 * told to look for.
 */
export function priceableEnd(
  words: string,
  pin: { latitude: number; longitude: number } | null,
  toleranceKm = config.store.pinToleranceKm,
): { place: string; fromPin: boolean } {
  const said = (words ?? '').trim();
  const byName = said ? findZone(said) : null;
  if (byName && byName.kind === 'found') {
    // THE TARIFF HAS READ A VILLAGE OUT OF THESE WORDS. Usually that is the
    // village, and it stays the answer — but a word of a name is not the
    // name, and the shop has a second opinion worth asking: the book knows
    // where a lot of these buildings actually stand.
    //
    // So where the book holds this landmark AND a coordinate for it, and the
    // village the tariff read is a long way from that coordinate, the words
    // contained a village name without being in that village. `Kingston
    // Mosque` is on the Corentyne; the ward it was priced as is 154 km away.
    const book = placeOfLandmark(said);
    const pin = pinForLandmark(said);
    const read = coordsFor(byName.match.place);
    if (book && pin && read) {
      const off = straightKm({ latitude: pin.latitude, longitude: pin.longitude }, read);
      if (off > NAME_FROM_ELSEWHERE_KM) return { place: book, fromPin: false };
    }
    return { place: said, fromPin: false };
  }

  // A LANDMARK the map knows, before the pin and before giving up.
  //
  // "Brickdam Police Station" is not in the tariff and never will be, and the
  // words are perfectly clear about where somebody is standing. The map
  // knows the building and the importer has already worked out which
  // village it stands in, so the trip is priced from there.
  //
  // Above the pin on purpose. A name somebody typed is better evidence than
  // the nearest village to a dropped pin: the pin may be the kerb outside,
  // and it may be a point they slid across a map while looking for their
  // own street.
  //
  // Below the TARIFF, which is not merely an ordering preference. Of the
  // 196 landmark names where the two books disagree, 181 are the tariff
  // reading a village spelled out in the name - Annandale Primary School is
  // in Annandale - and the tariff is right in those, because this book
  // places a building by its nearest MARKER and a school near a village
  // boundary takes the neighbour's. The book answers where the tariff is
  // silent, which is the 585 names with no village in them at all.
  //
  // Only when the book names ONE village. There is more than one Bush Lot
  // school, and choosing between them here would be a guess with a car on
  // the end of it; those are asked about instead.
  if (said) {
    const landmark = placeOfLandmark(said);
    if (landmark) return { place: landmark, fromPin: false };
  }

  if (!pin) return { place: said, fromPin: false };

  const near = nearestPlace(pin);
  if (!near) return { place: said, fromPin: false };
  if (toleranceKm > 0 && near.km > toleranceKm) return { place: said, fromPin: false };

  return { place: near.place, fromPin: true };
}

export function taxiFare(pickup: string, destination: string): { fee: number; say: string } | null {
  const quoted = fareBetween(pickup, destination);
  if (!quoted) return null;
  return { fee: quoted.fee, say: `${quoted.explanation} is ${money(quoted.fee)}` };
}

/**
 * What a wait costs, in money.
 *
 * By the minute, and whole minutes only — rounded DOWN. The figure decides
 * money, and the part-minute should not fall on the passenger, who is not
 * the one doing the tapping.
 */
export function waitingCharge(minutes: number): number {
  const { waitFreeMinutes, waitPerMinute } = config.taxi;
  if (waitPerMinute <= 0) return 0;

  const chargeable = Math.max(0, Math.floor(minutes) - waitFreeMinutes);
  return chargeable * waitPerMinute;
}

/**
 * The line the driver reads, or '' when the shop charges nothing for waiting.
 *
 * Written out in full rather than as a rate, because a rate is something to
 * work out at a kerb and a sentence is something to read.
 */
export function waitingLine(): string {
  const { waitFreeMinutes, waitPerMinute } = config.taxi;
  if (waitPerMinute <= 0) return '';

  return waitFreeMinutes > 0
    ? `⏱ *Waiting:* first ${waitFreeMinutes} min free, then ${money(waitPerMinute)} a minute.`
    : `⏱ *Waiting:* ${money(waitPerMinute)} a minute, from the first minute.`;
}
