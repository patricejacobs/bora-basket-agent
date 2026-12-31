import { streetNamesElsewhere } from '../delivery-place.ts';
import { endPicker } from '../place-picker.ts';
import { saysUsualAddress } from '../delivery-checkout.ts';
import { LANGUAGES, t } from '../language.ts';
import * as repo from '../db/repo.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

/**
 * A HOUSE NUMBER IS NOT A VILLAGE.
 *
 * The Corentyne villages are numbered - No. 15 Susannah, No. 19 Kendalls,
 * No. 25 Industry - and the matcher was reading the digits alone. "25
 * Garnet St", chosen for Kitty, came back as No. 25 Industry: a village the
 * customer never named, sixty miles away and several bands up.
 *
 * The door was then filed under THAT village, so the base could not find it
 * for Kitty and asked for the street a second time - and worse, the "usual
 * address" shortcut reads the same field, so a returning customer would
 * have been sent to Corentyne at Corentyne's price.
 *
 * FOUND BY WALKING A REAL CONVERSATION THROUGH THE BASE, not by a check.
 */
export function aHouseNumberIsNotAVillage(section: Section, check: Check): void {
  section('A house number is not a village');

  const streets = ['Garnet St', 'Sheriff Street', 'Regent Street', 'Light Street',
    'Public Road', 'Main Street', 'David Street', 'Church Street'];
  let tested = 0;
  const wrong: string[] = [];
  for (let n = 1; n <= 200; n += 1) {
    for (const street of streets) {
      const door = `${n} ${street}`;
      tested += 1;
      const elsewhere = streetNamesElsewhere(door, 'Kitty');
      if (elsewhere) wrong.push(`${door} -> ${elsewhere}`);
    }
  }
  check('no house number sends a door to another village',
    wrong.length === 0,
    wrong.length ? `${wrong.length} of ${tested}, e.g. ${wrong.slice(0, 3).join(' | ')}` : `${tested} doors clean`);
  check('and that is a real sweep, not three cases',
    tested >= 1600, `${tested} doors`);

  // THE CONFLICT IT EXISTS FOR MUST STILL FIRE. A village named in WORDS is
  // exactly what this function is for: choose Mocha, type a Buxton address,
  // and somebody should say so before an associate drives to the wrong one.
  const guards: [string, string, string | null][] = [
    ['Lot 12 Buxton Public Road', 'Mocha', 'Buxton'],
    ['Lot 9 Enmore Public Road', 'Kitty', 'Enmore'],
    ['Lot 2 Bel Air Street, Mocha', 'Mocha', null],
    ['Lot 4 Little Diamond', 'Diamond', null],
    ['25 Garnet St', 'Kitty', null],
    ['the yellow house by the mosque', 'Kitty', null],
  ];
  for (const [door, going, want] of guards) {
    const got = streetNamesElsewhere(door, going);
    check(`"${door}" under ${going} -> ${want ?? 'quiet'}`, got === want, `got ${got}`);
  }
}

/**
 * THE USUAL ADDRESS, OFFERED RATHER THAN GUESSED AT.
 *
 * The row was there all along and invisible: it read "Republic Park - Your
 * saved address", inside a list, so a customer looking at a question and a
 * green button had to OPEN the list to discover the shop already knew where
 * they lived. And typing the words worked but took 7.2 seconds, because it
 * fell through to the model - the slowest, least certain step in a checkout
 * the base answers in 0.0s everywhere else.
 */
export function theUsualAddressOffered(section: Section, check: Check): void {
  section('The usual address is offered, not hidden');

  const her = '5920007788';
  repo.saveCustomer(her, { name: 'Anita Persaud', address: '334 Republic Park' });
  repo.setDeliveryZone(her, 'Republic Park');
  repo.setAddressZone(her, 'Republic Park');

  const picker = endPicker(her, 'drop', 'en');
  const body = 'text' in picker && typeof picker.text === 'string' ? picker.text : '';
  const rows = 'rows' in picker && Array.isArray(picker.rows) ? picker.rows : [];
  const first = rows[0];

  check('the door is on the row, not just the village',
    (first?.description ?? '').includes('334 Republic Park'),
    first?.description ?? 'no row');
  check('and the figure is on it too, which is half the reason to tap',
    (first?.description ?? '').includes('900'),
    'a shortcut asking to be trusted is not a shortcut');
  check('the chat itself says the address, without opening the list',
    body.includes('334 Republic Park'),
    'the row was invisible to anyone who did not open the list');

  // THE BASE SETTLES THE WORDS, not the model.
  for (const said of ['my usual address', 'usual address', 'the usual address please']) {
    check(`"${said}" is read by the base`, saysUsualAddress(said), 'no model needed for this');
  }
  for (const said of ['Campbellville', '25 Garnet St', 'usual'] ) {
    check(`"${said}" is not mistaken for it`, !saysUsualAddress(said), 'the words have to be the words');
  }

  for (const language of LANGUAGES) {
    check(`${language}: the line naming the usual address exists`,
      t('pick_usual_line', language, { door: '334 Republic Park' }).includes('334 Republic Park'),
      'four languages or the line is not finished');
  }
}
