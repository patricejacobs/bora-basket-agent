import { streetNamesElsewhere } from '../delivery-place.ts';
import { endPicker } from '../place-picker.ts';
import { saysUsualAddress, askPlace, endCheckout } from '../delivery-checkout.ts';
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

  // THE VILLAGE IS RECORDED BESIDE THE DOOR, NOT HIDDEN INSIDE IT.
  //
  // The picker read the village out of the door TEXT, so the row appeared
  // only when the door happened to spell one. "334 Republic Park" did;
  // "Lot 9 Sheriff Street" did not, though Sheriff Street is in
  // Campbellville and the base has that written down beside it. Walking it
  // through, a customer with a perfectly good saved address was offered no
  // row at all.
  const him = '5920007799';
  repo.saveCustomer(him, { name: 'Dave Khan', address: 'Lot 9 Sheriff Street' });
  repo.setDeliveryZone(him, 'Campbellville');
  repo.setAddressZone(him, 'Campbellville');

  const his = endPicker(him, 'drop', 'en');
  const hisBody = 'text' in his && typeof his.text === 'string' ? his.text : '';
  const hisRows = 'rows' in his && Array.isArray(his.rows) ? his.rows : [];
  check('a door with no village in its words still gets the row',
    (hisRows[0]?.description ?? '').includes('Lot 9 Sheriff Street'),
    hisRows[0]?.description ?? 'no row');
  check('and it is priced at the village recorded beside it',
    (hisRows[0]?.description ?? '').includes('500') && hisRows[0]?.title === 'Campbellville',
    `${hisRows[0]?.title}: ${hisRows[0]?.description}`);
  check('and the chat names it without the list being opened',
    hisBody.includes('Lot 9 Sheriff Street'), hisBody.slice(0, 120));

  // THE DOOR IS SAID BACK WHEREVER THE BASE SETTLES AN ADDRESS ITSELF.
  //
  // The tick had this; the commoner path did not. Most returning customers
  // never meet the tick - the base recognises a village in what they have
  // already said and answers "*Campbellville* - got it, delivery is $500",
  // the village and the fee, never the door their food is going to.
  repo.clearFeeAgreed(him);
  repo.logMessage(him, 'in', 'whatsapp', 'I would like 1 Snapper Stew to Campbellville');
  const settledAsk = askPlace(him, 'en', '', true);
  const settledWords = 'text' in settledAsk && typeof settledAsk.text === 'string' ? settledAsk.text : '';
  check('the auto-settled path names the door, not only the village',
    settledWords.includes('Lot 9 Sheriff Street'), settledWords.slice(0, 140));
  check('and still gives the village and the fee under it',
    settledWords.includes('Campbellville') && settledWords.includes('500'),
    settledWords.slice(0, 140));
  endCheckout(him);

  for (const language of LANGUAGES) {
    check(`${language}: a door just given is read back in their own words`,
      t('door_read_back', language, { who: 'Dave Khan', door: 'Lot 9 Sheriff Street' })
        .includes('Lot 9 Sheriff Street'),
      'four languages or the line is not finished');
    check(`${language}: and one for a customer who gave no name`,
      t('door_read_back_alone', language, { door: 'Lot 9 Sheriff Street' })
        .includes('Lot 9 Sheriff Street'),
      'they still have an address to check');
  }
}
