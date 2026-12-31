import { thingsTheShopSays, LANGUAGES, t, type Language } from '../language.ts';
import { cannotBeADoor, endCheckout, askPlace } from '../delivery-checkout.ts';
import { menuPageHtml } from '../menu-page.ts';
import { qrMessageFor, orderMessageFor } from '../outlet-qr.ts';
import * as repo from '../db/repo.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

/**
 * PLACE AN ORDER, BOOK A RIDE - AND THE PAGE THAT KNOWS NOBODY.
 *
 * Two things that arrived together, and a third that they caused.
 *
 * The order gate's button said "Book it" because the label was written for
 * the taxi fare and reused when food was added. In a restaurant "book"
 * means RESERVE A TABLE, and this is the last screen before the money, so
 * the one button that takes it read as though it might do something else.
 * Food and groceries now say "Place order"; the taxi and the parcel keep
 * "Book it", because you do book a car and you do book a collection.
 *
 * RENAMING IT BROKE SOMETHING, WITHIN THE HOUR. The street question refused
 * a mistimed tap by consulting a HAND-WRITTEN list of the shop's own button
 * words. "Book it" was on it. "Place order" was an hour old and was not, so
 * a customer who typed it had it written down as their street and the card
 * read "For Anita Persaud, at Place order". The list is now backed by the
 * dictionary built from the strings file itself, so a button added tomorrow
 * is covered the day it is written, by nobody.
 *
 * AND THE PAGE NEVER HOLDS AN ADDRESS. A returning customer should not be
 * asked where they live for the fifteenth time, but printing their name and
 * street on the menu page leaks: a menu link is the most forwarded thing a
 * happy customer sends. The page is told one bit - whether to draw a tick -
 * and the address is resolved from the WhatsApp number the message arrives
 * on, which Meta has verified and no web page can forge.
 */
export function theUsualAddress(section: Section, check: Check): void {
  section('Place an order, book a ride');

  // EVERY LABEL FITS. Meta rejects the WHOLE message when a button title
  // runs past 20 characters, so one long translation loses the message, not
  // just the button.
  for (const lang of LANGUAGES as readonly Language[]) {
    const goods = t('fare_place_order', lang);
    const ride = t('fare_book', lang);
    check(`the ${lang} order button fits in Meta's 20 characters`,
      goods.length > 0 && goods.length <= 20, `${goods} (${goods.length})`);
    check(`and the ${lang} booking button still does too`,
      ride.length > 0 && ride.length <= 20, `${ride} (${ride.length})`);
    check(`and they are not the same word in ${lang}`,
      goods !== ride, `${goods} / ${ride}`);
  }

  section('A word the shop said is never written down as a door');

  // THE SWEEP IS THE CHECK. Every label the shop ships, tried as a street.
  const labels = [...thingsTheShopSays()];
  const taken = labels.filter((w) => w.length > 2 && !/\d/u.test(w) && !cannotBeADoor(w));
  check('not one of the shop\'s own words is accepted as a street',
    taken.length === 0,
    taken.length ? `${taken.length} would be written down, e.g. ${taken.slice(0, 5).join(' | ')}` : `all ${labels.length} refused`);

  // AND THE BUTTONS BY NAME, in all four languages, because these are the
  // ones a mistimed tap actually produces.
  for (const lang of LANGUAGES as readonly Language[]) {
    for (const key of ['fare_place_order', 'fare_book', 'fare_change', 'fare_cancel'] as const) {
      const word = t(key, lang);
      check(`${key} in ${lang} is refused as a street`, cannotBeADoor(word), word);
    }
  }

  // A GUARD THAT REFUSES EVERYTHING IS A WALL, NOT A GUARD. Real doors, and
  // the landmark the question itself invites.
  const doors = [
    'Lot 12 Sheriff Street', '25 Garnet St', 'Lot 8 Diamond Housing Scheme',
    'Church Street', 'Public Road', 'Vlissengen Road', 'D Field Sophia',
    'opposite the school', 'the blue gate', 'white fence next to the shop',
    'third house after the church', 'Lamaha Gardens', 'Bel Air Park',
  ];
  const lost = doors.filter((d) => cannotBeADoor(d));
  check('and every ordinary answer still gets through',
    lost.length === 0, lost.join(' | ') || `all ${doors.length} accepted`);

  section('The menu page knows nobody');

  const fixture: repo.Outlet = {
    id: -1, code: 'ZZUSUAL', name: 'Check Usual Kitchen', kind: 'restaurant',
    cuisine: 'Dishes', category: 'Roti and curry', comingSoon: 0, hours: '',
    prepMinutes: 20, minOrder: 0, deliveryFee: null,
    pickupAddress: 'Georgetown', pickupLat: null, pickupLng: null,
    whatsapp: '5920000000', accepting: 1, active: 1,
  } as unknown as repo.Outlet;

  const stranger = menuPageHtml(fixture, '5926150060', 'https://shop.example.com', false);
  const known = menuPageHtml(fixture, '5926150060', 'https://shop.example.com', true);

  check('a customer the shop has never met is offered no tick',
    !stranger.includes('id="usual"'),
    '"deliver to my usual address" is a confusing thing to show a stranger');
  check('and one it knows is',
    known.includes('id="usual"') && known.includes('Deliver to my usual address'),
    'the whole point is not asking a regular where they live again');
  check('the tick is ticked already, because that is what they meant',
    /id="usual"[^>]*checked/u.test(known), 'a tick they must find is a tick nobody uses');
  check('and it promises the address will be read back before anything is sent',
    known.includes('read it back in the chat'),
    'confirmation is the thing that was asked for');

  // IT RIDES WITH THE BUTTON IT BELONGS TO.
  //
  // It used to sit in the page above the footer. The order bar is FIXED to
  // the bottom of the screen from the moment a first dish is added, so a
  // customer could choose two dishes and send them without ever scrolling
  // to the end of the menu - and never see the tick at all. At the bottom
  // of a page it was not low down, it was SKIPPABLE.
  const barAt = known.indexOf('<div class="bar');
  const tickAt = known.indexOf('id="usual-wrap"');
  const sendAt = known.indexOf('id="send"');
  check('the tick is inside the order bar, not loose in the page',
    barAt >= 0 && tickAt > barAt, `bar at ${barAt}, tick at ${tickAt}`);
  check('and it stands ABOVE the send row, which is what it qualifies',
    tickAt >= 0 && sendAt > tickAt, `tick at ${tickAt}, send at ${sendAt}`);
  // The top of the page was the other candidate and is worse: it asks
  // "deliver to my usual address?" of somebody who has not chosen a dish.
  check('and not at the top, where there is no order to deliver yet',
    tickAt > known.indexOf('MAIN DISHES') || !known.includes('MAIN DISHES'),
    'a question about an order that does not exist yet');

  // A CODE NOBODY CAN SCAN WITH THE SCREEN SHOWING IT.
  check('the message-us code is marked for big screens only',
    known.includes('class="order on-a-big-screen"'),
    'every way to this page arrives through WhatsApp already');
  check('and it is hidden on a phone by width, not by guessing at a device',
    known.includes('@media screen and (max-width: 700px) { .on-a-big-screen { display:none; } }'),
    'a width rule reads the screen it is actually on');
  check('but a narrow PRINTOUT keeps it, which is what it was drawn for',
    known.includes('@media screen and'),
    'without "screen and", a narrow printout matches the same rule and loses the code');

  // THE WHOLE POINT. Neither page may carry anything identifying - a menu
  // link is forwarded, and a page that could name its reader would hand a
  // stranger somebody's front door.
  for (const [who, html] of [['stranger', stranger], ['known', known]] as const) {
    check(`the ${who} page carries no customer's name or street`,
      !/\bLot\s*\d|Sheriff Street|Campbellville|Anita/iu.test(html),
      'a forwarded menu link must show a tick and nothing else');
  }
  section('One sentence was doing two jobs');

  // A STICKER ASKS TO SEE THE MENU; A PAGE SENDS AN ORDER.
  //
  // The page appended the order to the sticker's sentence, and it read, in
  // a customer's own sent message: "Menu for Fatima's Kitchen, please. 1x
  // Chowmein with Beef, 1x Black Eye Cook-up with Baked Chicken" - a
  // request for the menu followed by the order you would place after
  // reading it.
  const kitchen = { name: "Check Words Kitchen", kind: 'restaurant' as const };
  const shop = { name: 'Check Words Grocery', kind: 'grocery' as const };
  check('a bare scan still asks to see the menu',
    qrMessageFor(kitchen) === 'Menu for Check Words Kitchen, please.',
    qrMessageFor(kitchen));
  check('and a page with dishes on it says it is an order',
    orderMessageFor(kitchen) === 'Order from Check Words Kitchen:',
    orderMessageFor(kitchen));
  check('a grocery is never told it has a menu',
    !/menu/iu.test(qrMessageFor(shop)) && !/menu/iu.test(orderMessageFor(shop)),
    `${qrMessageFor(shop)} / ${orderMessageFor(shop)}`);
  check('and both name the shop, so a forwarded message still says where it goes',
    qrMessageFor(kitchen).includes(kitchen.name) &&
      orderMessageFor(kitchen).includes(kitchen.name),
    'the kitchen has to be readable by the person it reaches, not only by the base');

  section('A fee is agreed for an order, not for a person');

  // MEASURED IN A REAL CONVERSATION. The tick silently never fired for the
  // returning customers it exists for, because the fee agreed for their
  // LAST order was still on file and every "has a fee been settled yet"
  // test was answering for the wrong order.
  const feePhone = '5920009944';
  repo.setFeeAgreed(feePhone, 500);
  check('a fee agreed for a finished order is forgotten when it ends',
    (endCheckout(feePhone), repo.feeAgreed(feePhone)) === -1,
    `still ${repo.feeAgreed(feePhone)} after the checkout ended`);

  // AND -1 IS NOT 0. `setFeeAgreed` clamps with Math.max(0, ...), rightly,
  // so -1 cannot be written through it: passing -1 there stores 0, and 0
  // does not mean "nothing agreed", it means "FREE DELIVERY AGREED".
  // place_order refuses to charge above the agreed figure, so the two
  // differ by the whole price of the trip.
  repo.setFeeAgreed(feePhone, -1);
  check('and the clamping setter still CANNOT write it, which is why there is a clearer',
    repo.feeAgreed(feePhone) === 0,
    'if this ever passes -1 through, the comment on clearFeeAgreed is wrong');
  repo.clearFeeAgreed(feePhone);
  check('only the clearer means nothing was quoted',
    repo.feeAgreed(feePhone) === -1, String(repo.feeAgreed(feePhone)));
  check('and a real fee of zero is still telling the truth about itself',
    (repo.setFeeAgreed(feePhone, 0), repo.feeAgreed(feePhone)) === 0,
    'free delivery is a thing a shop may agree to; it is not the same as silence');
  repo.clearFeeAgreed(feePhone);

  check('and the tick sends plain words, not a token',
    known.includes("'. Deliver to my usual address'"),
    'the customer reads this in their own sent message');

  // THE ADDRESS ITSELF IS READ BACK, not just the village.
  //
  // The page says, under the tick: "We will read it back in the chat before
  // anything is sent." What came back was "*Republic Park* - got it,
  // delivery is $900" - the village and the fee, which is not an address
  // and is not what was promised. Somebody who has moved, or whose saved
  // door was written down wrong, had nothing to notice: Republic Park reads
  // perfectly right while 334 is somebody else's gate.
  section('The usual address is read back in full');

  for (const language of LANGUAGES) {
    const withName = t('usual_address_read_back', language, { who: 'Anita Persaud', door: '334 Republic Park' });
    check(`${language}: the read-back names the person and the door`,
      withName.includes('Anita Persaud') && withName.includes('334 Republic Park'),
      withName);
    check(`${language}: and there is a wording for a door with no name on it`,
      t('usual_address_read_back_door', language, { door: '334 Republic Park' }).includes('334 Republic Park'),
      'a customer who never gave a name still has an address to check');
  }

  // DRIVEN THROUGH THE REAL BRANCH, because the wording existing is not the
  // same as the wording being sent.
  const her = '5920009311';
  repo.saveCustomer(her, { name: 'Anita Persaud', address: '334 Republic Park' });
  repo.setDeliveryZone(her, 'Republic Park');
  repo.setAddressZone(her, 'Republic Park');
  repo.clearFeeAgreed(her);
  repo.logMessage(her, 'in', 'whatsapp', 'Order from Fatima\'s Kitchen: 1x Snapper Stew. Deliver to my usual address');
  const sent = askPlace(her, 'en');
  const words = 'text' in sent && typeof sent.text === 'string' ? sent.text : '';
  check('the tick reads the door back, not only the village',
    words.includes('334 Republic Park'), words.slice(0, 120));
  check('and it names the person the food is for',
    words.includes('Anita Persaud'), words.slice(0, 120));
  check('the village and the fee still follow, so nothing was lost',
    words.includes('Republic Park') && words.includes('900'), words.slice(0, 120));
  endCheckout(her);
}
