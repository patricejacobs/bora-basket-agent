import { orderInWords } from '../order-in-words.ts';
import { USUAL_ADDRESS_CLAUSE, asksForTheUsualAddress, orderMessageFor, scanThenMore } from '../outlet-qr.ts';
import { quoteDeliveryPlace } from '../delivery-place.ts';
import { spotAsk } from '../place-picker.ts';
import type { OutboundMessage } from '../channels/types.ts';
import * as repo from '../db/repo.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

/**
 * AN ORDER OFF THE PAGE ARRIVES WHOLE, TICK OR NO TICK.
 *
 * Written from a real fault, seen by the shop's owner in his own WhatsApp:
 * two dishes ordered off Fatima's page, one dish in the cart, and the
 * customer told that part of their message had not come through.
 *
 * The cause was a disagreement inside the base about where an order stops.
 * The page ends a ticked order with a full stop and an instruction -
 * "...1x Smoke Fish & Dhall. Deliver to my usual address" - and the reader
 * cut its pieces on commas only. The last dish came out fused to the
 * instruction, matched nothing, and went back UNREAD, which the model is
 * told to ask the customer about. Every ticked order lost its final item.
 * On a two-item order that is half the food, and the customer is asked to
 * retype an order they already sent.
 *
 * So: the tick must cost nothing. Whatever reads without it reads with it.
 */
export function anOrderOffThePageArrivesWhole(section: Section, check: Check): void {
  section('An order off the page arrives whole');

  repo.upsertOutlet({
    code: 'ZZPAGE', name: 'Check Page Kitchen', kind: 'restaurant',
    cuisine: 'Dishes', category: 'Roti and curry', hours: '',
    pickupAddress: 'Georgetown', whatsapp: '5920000222', accepting: 1, active: 1,
  });
  const outlet = repo.getOutlet('ZZPAGE');
  if (!outlet) {
    check('the fixture kitchen exists, or this check proves nothing', false, 'no ZZPAGE');
    return;
  }
  const dishes: [string, string, number][] = [
    ['ZZG-001', 'Check Soup', 2800],
    ['ZZG-002', 'Check Fish And Dhall', 2500],
    ['ZZG-003', 'Check Chowmein With Beef', 2500],
    ['ZZG-004', 'Check Milkshake', 1500],
    // A NUMBER WITH A POINT IN IT. The cut is on a full stop that ENDS
    // something - one followed by a space or the end of the message - so a
    // bottle size keeps its point instead of becoming two orders.
    ['ZZG-005', 'Check 1.5L Sorrel', 900],
  ];
  for (const [sku, name, price] of dishes) {
    repo.upsertProduct({
      sku, name, description: '', category: 'Main Dishes',
      unit: '', price, stock: 0, active: 1, keywords: '', outletId: outlet.id,
    });
  }

  const head = orderMessageFor(outlet);
  const read = (sentence: string): { got: string[]; unread: string[] } => {
    const split = scanThenMore(sentence);
    if (!split) return { got: [], unread: ['(no shop read)'] };
    const r = orderInWords(split.rest, split.outlet.id);
    return { got: r.items.map((i) => `${i.qty} x ${i.product.name}`), unread: r.unread };
  };

  // THE FAULT ITSELF, in the shape it was seen in.
  const two = `${head} 1x Check Soup, 1x Check Fish And Dhall. ${USUAL_ADDRESS_CLAUSE}`;
  const r2 = read(two);
  check('a two-dish ticked order keeps BOTH dishes', r2.got.length === 2, r2.got.join(', '));
  check('and nothing is handed back as unreadable', r2.unread.length === 0, r2.unread.join(' | '));

  // THE TICK COSTS NOTHING. The same order, ticked and unticked, reads the
  // same - which is the whole promise, stated as a comparison so it cannot
  // drift.
  const four = `${head} 1x Check Soup, 2x Check Fish And Dhall, 1x Check Chowmein With Beef, 3x Check Milkshake`;
  const plain = read(four);
  const ticked = read(`${four}. ${USUAL_ADDRESS_CLAUSE}`);
  check('a four-dish order reads whole without the tick', plain.got.length === 4, plain.got.join(', '));
  check('and exactly the same with it',
    ticked.got.join('|') === plain.got.join('|'), ticked.got.join(', '));
  check('the instruction is not mistaken for a dish nobody could find',
    ticked.unread.length === 0, ticked.unread.join(' | '));

  // A TRAILING FULL STOP IS NOT AN EMPTY ORDER.
  const stopped = read(`${head} 2x Check Soup.`);
  check('a sentence ending in a full stop still reads', stopped.got.length === 1, stopped.got.join(', '));
  check('and leaves nothing unread', stopped.unread.length === 0, stopped.unread.join(' | '));

  // A POINT INSIDE A NUMBER IS NOT A FULL STOP.
  const litre = read(`${head} 2x Check 1.5L Sorrel. ${USUAL_ADDRESS_CLAUSE}`);
  check('a bottle size keeps its decimal point',
    litre.got.join('') === '2 x Check 1.5L Sorrel', litre.got.join(', ') || litre.unread.join(' | '));

  // SOMETHING GENUINELY UNREADABLE IS STILL REPORTED, because the cure for
  // losing a dish silently is not losing the question silently.
  const odd = read(`${head} 1x Check Soup, 2x Flying Fish Supreme`);
  check('a dish the kitchen does not sell is still handed back to ask about',
    odd.unread.length === 1, odd.unread.join(' | '));
  check('and the dish beside it is still taken', odd.got.length === 1, odd.got.join(', '));

  // THE ASSUMPTION THE CUT RESTS ON, held true for every dish on the base.
  // A kitchen that one day sells a "St. Joseph Fish" fails here, loudly,
  // instead of quietly dropping orders that name it.
  const named: string[] = [];
  for (const shop of repo.listOutlets()) {
    for (const p of repo.outletMenu(shop.id)) if (/\.(?=\s|$)/u.test(p.name)) named.push(p.name);
  }
  check('no dish name contains a sentence-ending full stop',
    named.length === 0, named.join(' | '));

  // THE CLAUSE IS RECOGNISED, AND NOTHING ELSE IS.
  //
  // Two branches now turn on this one test: the reader passes the clause
  // over instead of asking about it, and the shop quotes the delivery to
  // the address on file. A false positive would swallow a real dish and
  // quote a fee for an address nobody asked for, so what it must NOT
  // match is worth more checking than what it must.
  check('the page\'s own clause is recognised',
    asksForTheUsualAddress(USUAL_ADDRESS_CLAUSE));
  check('and the same words typed by hand, however they are wrapped',
    asksForTheUsualAddress('please just send it to my usual address thanks'));
  check('an ordinary order is not mistaken for it',
    !asksForTheUsualAddress('2x Check Chowmein With Beef'));
  check('nor is an address somebody actually typed',
    !asksForTheUsualAddress('Lot 9 Sheriff Street, Campbellville'));

  const caught: string[] = [];
  for (const shop of repo.listOutlets()) {
    for (const d of repo.outletMenu(shop.id)) if (asksForTheUsualAddress(d.name)) caught.push(d.name);
  }
  check('and no dish on the base is swallowed by it', caught.length === 0, caught.join(' | '));

  // A CUSTOMER WITH AN ADDRESS ON FILE HAS A PRICE TO BE QUOTED. Without
  // this the ticked order would say "delivery is $0" or say nothing, and
  // the branch would be dead without the suite noticing.
  const who = '5920000333';
  repo.saveCustomer(who, { name: 'Check Customer', address: 'Lot 1 Check Street, Campbellville' });
  repo.setAddressZone(who, 'Campbellville');
  const quoted = quoteDeliveryPlace(who, repo.addressZone(who));
  check('a saved area prices a delivery', quoted !== null && quoted.fee > 0,
    quoted ? `${quoted.place} ${quoted.fee}` : 'no quote');

  // AND QUOTING WRITES NOTHING DOWN. The checkout still settles it at the
  // step that has always settled it; a customer who never comes back must
  // not be left holding a half-finished checkout.
  check('and quoting it agrees to nothing yet', repo.feeAgreed(who) < 0, String(repo.feeAgreed(who)));

  // NOBODY ON FILE MEANS NO PRICE TO QUOTE, which is the branch that tells
  // the customer so rather than inventing an address.
  check('a number with no address has no area to price',
    repo.addressZone('5920000444') === '');

  // AND IT IS SAID ONCE, NOT TWICE.
  //
  // The order reply now states the address and the delivery price. The
  // checkout used to open with both again, one message later: "Using your
  // usual address - Anil, 13 Prince William Street, Plaisance. *Plaisance*
  // - got it, delivery is $2,100." Same two facts, back to back.
  repo.setUsualQuoteShown(who, 'Campbellville');
  check('the base remembers what it has already told them',
    repo.usualQuoteShown(who) === 'Campbellville', repo.usualQuoteShown(who));
  repo.clearUsualQuoteShown(who);
  check('and forgets it once used, so it silences only one telling',
    repo.usualQuoteShown(who) === '', repo.usualQuoteShown(who));

  const fresh = spotAsk('drop', 'Campbellville', 'en', '$500', false, '', false);
  const again = spotAsk('drop', 'Campbellville', 'en', '$500', false, '', true);
  const words = (m: OutboundMessage): string => ('text' in m && typeof m.text === 'string' ? m.text : '');
  check('told for the first time, the question carries the place and the price',
    words(fresh).includes('Campbellville') && words(fresh).includes('$500'), words(fresh).slice(0, 80));
  check('told again, it carries neither',
    !words(again).includes('Campbellville') && !words(again).includes('$500'), words(again).slice(0, 80));
  check('but it still asks the question', words(again).toLowerCase().includes('spot'), words(again).slice(0, 80));

  // IN EVERY LANGUAGE, or the line is not finished.
  for (const lang of ['en', 'es', 'pt', 'zh'] as const) {
    const said = words(spotAsk('drop', 'Campbellville', lang, '$500', false, '', true));
    check(`the question without the price exists in ${lang}`,
      said.trim() !== '' && !said.includes('{') && !said.includes('spot_ask_drop_again'),
      said.slice(0, 60));
  }

  repo.deleteOutletByCode('ZZPAGE');
}
