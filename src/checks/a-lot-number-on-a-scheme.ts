import { zones } from '../zones.ts';
import { quoteDeliveryPlace } from '../delivery-place.ts';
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
  ];
  for (const [said, place, want] of guards) {
    const got = doorSaidWithThePlace(said, place);
    check(`"${said.slice(0, 44)}" -> ${want ?? 'nothing'}`,
      got === want, `got ${JSON.stringify(got)}`);
  }
}
