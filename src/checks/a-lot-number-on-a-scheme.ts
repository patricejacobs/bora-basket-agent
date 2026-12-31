import { zones } from '../zones.ts';
import { quoteDeliveryPlace, priceDelivery } from '../delivery-place.ts';
import { doorSaidWithThePlace } from '../delivery-checkout.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

/**
 * A LOT NUMBER ON THE SCHEME'S OWN NAME IS THE WHOLE ADDRESS.
 *
 * "334 Republic Park" names a priced place and a door at the same time:
 * Republic Park is the scheme, 334 is the house in it. Taking the village
 * out leaves "334", which the door tests rightly refuse - a bare number is
 * not a street - so the door was thrown away and the customer asked for it
 * again.
 *
 * MEASURED ACROSS THE TARIFF BEFORE THE FIX: of the 440 priced places, an
 * address of the shape "334 <place>" lost its door in 208 of 208 cases.
 * Every single one. It is the commonest way an address is written here.
 *
 * THE SWEEP IS THE CHECK, and the guards matter as much as the sweep. A
 * street that merely BEGINS with a village's name must not be cut down to
 * it: "8 Diamond Housing Scheme" is not "8 Diamond". That is the same loss
 * the middle-of-sentence rule exists to prevent, and the first version of
 * this fix walked straight into it - `priceDelivery` SEARCHES its argument,
 * so "housing scheme, Diamond" came back priced on the strength of the
 * Diamond at the end, and "lot 8 diamond housing scheme, Diamond" was cut
 * to "lot 8 diamond". Caught here before it shipped.
 */
export function aLotNumberOnAScheme(section: Section, check: Check): void {
  section('A lot number on the scheme\'s own name');

  const places = zones().map((z) => z.place).filter(Boolean);
  check('the tariff is loaded, or this check proves nothing',
    places.length > 100, `${places.length} places`);

  let kept = 0;
  const lost: string[] = [];
  for (const place of places) {
    const said = `334 ${place}`;
    const quote = quoteDeliveryPlace('5920009955', said);
    if (!quote) continue;
    const door = doorSaidWithThePlace(said, quote.place);
    if (door && /334/u.test(door)) kept += 1;
    else lost.push(said);
  }
  check('every "334 <place>" address keeps its door',
    lost.length === 0,
    lost.length ? `${lost.length} lost, e.g. ${lost.slice(0, 5).join(' | ')}` : `all ${kept} kept`);
  check('and that is not a handful of places but most of the tariff',
    kept > 150, `${kept} priced addresses of this shape`);

  // THE GUARDS. Each one is a real sentence that must NOT be cut.
  const guards: [string, string, string | null][] = [
    // The street continues past the village's name: not a door of two words.
    ['8 Diamond Housing Scheme', 'Diamond', null],
    ['lot 8 diamond housing scheme, Diamond', 'Diamond', 'lot 8 diamond housing scheme'],
    // The ordinary shapes, unchanged by any of this.
    ['Lot 12 Sheriff Street, Campbellville', 'Campbellville', 'Lot 12 Sheriff Street'],
    ['25 Garnet St Kitty', 'Kitty', '25 Garnet St'],
    // A door with its region spelled out after it is still a door.
    ['334 Republic Park Peters Hall East Bank Demerara', 'Republic Park', '334 Republic Park'],
    ['334 Republic Park', 'Republic Park', '334 Republic Park'],
    // And the things that were never doors.
    ['opposite the school in Campbellville', 'Campbellville', null],
    ['2x Snapper Stew to Campbellville', 'Campbellville', null],
    ['I am in Campbellville', 'Campbellville', null],
    // AN ORDER SENTENCE IS NOT A DOOR, even without the page's "2x" form.
    //
    // Caught by a check written for something else. "I would like 1 Snapper
    // Stew to Campbellville" lost its village at the edge and left "I would
    // like 1 Snapper Stew to" - a number, letters, no "2x", no dollar sign,
    // so every test passed it. It went down as a customer's front door, OVER
    // the real address already on his record, and was read back to him as
    // his own. A door now has to read like a street, not merely fail to
    // read like a dish.
    ['I would like 1 Snapper Stew to Campbellville', 'Campbellville', null],
    ['2 Mixed Meat Soup Campbellville', 'Campbellville', null],
    ['give me 3 Chowmein with Beef, Campbellville', 'Campbellville', null],
  ];
  for (const [said, place, want] of guards) {
    const got = doorSaidWithThePlace(said, place);
    check(`"${said.slice(0, 44)}" -> ${want ?? 'nothing'}`,
      got === want, `got ${JSON.stringify(got)}`);
  }

  // AND THE BILL MUST SAY WHAT THE CARD SAYS.
  //
  // "334 Republic Park, Peters Hall, East Bank Demerara" names two priced
  // places. The tariff answered Peter's Hall at $1,000; Republic Park, the
  // scheme the house stands in, is $900 - and whenever both were written
  // down Peter's Hall won, whatever the word order.
  //
  // WORSE THAN THE $100: the place decides the door. While the zone read
  // Peter's Hall, the door rule above correctly refused "334 Republic
  // Park..." as a door in Peter's Hall, so the associate's card came out
  // BLANK. The door fix did not reach this address until the zone did. One
  // fault with two faces, and the blank card is the expensive one - $100 is
  // an accounting error, a driver phoning for directions is a late dinner.
  //
  // Both ends now come off one reading, so they cannot drift apart.
  section('A lot number decides the zone as well as the door');

  const ours = '334 Republic Park Peters Hall East Bank Demerara';
  const quoted = quoteDeliveryPlace('5920001234', ours);
  check('the scheme the lot number is on wins over the wider place',
    quoted?.place === 'Republic Park', `got ${quoted?.place} $${quoted?.fee}`);
  check('and the card and the bill name the same place',
    quoted !== null && (doorSaidWithThePlace(ours, quoted.place) ?? '').includes('Republic Park'),
    `card ${JSON.stringify(quoted && doorSaidWithThePlace(ours, quoted.place))}`);

  // A blanket "first place named wins" was measured first and refused: it
  // moved 756 of 1,497 two-place addresses, some onto zones with no price
  // at all. The lot number is what keeps this narrow.
  const untouched: [string, string][] = [
    ['Enmore, Alexander Village', 'Alexander Village'],
    ['Campbellville', 'Campbellville'],
    ['25 Garnet St Kitty', 'Kitty'],
  ];
  for (const [said, want] of untouched) {
    const q = quoteDeliveryPlace('5920001234', said);
    check(`"${said}" is left alone -> ${want}`, q?.place === want, `got ${q?.place}`);
  }

  // THE GUARD THAT SANK THE BLANKET VERSION: never a zone with no price.
  let pricedCount = 0, noFee = 0;
  for (const place of places) {
    const q = quoteDeliveryPlace('5920001234', `334 ${place}, East Bank Demerara`);
    if (!q) continue;
    pricedCount += 1;
    if (!(q.fee > 0)) noFee += 1;
  }
  check('no address of this shape lands on a zone with no fee',
    noFee === 0 && pricedCount > 100, `${pricedCount} priced, ${noFee} with no fee`);

  // THE NESTING TRAP, which is why it is earliest START and then the
  // LONGEST name at that start. Belle Vue is $2,600 and Belle Vue West
  // Coast Berbice is $10,700: reading the long one as the short one would
  // give away $8,100 on a single delivery.
  const long = priceDelivery('334 Belle Vue West Coast Berbice');
  const shortOne = priceDelivery('Belle Vue');
  check('a long place name is not read as the shorter name inside it',
    long.kind !== 'priced' || shortOne.kind !== 'priced' || long.fee !== shortOne.fee,
    `long ${long.kind === 'priced' ? long.fee : long.kind}, short ${shortOne.kind === 'priced' ? shortOne.fee : shortOne.kind}`);
}
