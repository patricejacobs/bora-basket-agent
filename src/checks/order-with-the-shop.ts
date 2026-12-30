import { menuPageHtml } from '../menu-page.ts';
import { asksForTheMenu } from '../conversation.ts';
import { readFileSync } from 'node:fs';
import * as repo from '../db/repo.ts';
import { scanThenMore, qrMessageFor, menuLinkFor, MENU_PATH } from '../outlet-qr.ts';
import { t } from '../language.ts';
import { orderInWords, MOST_OF_ONE_DISH } from '../order-in-words.ts';
import { orderableLines } from '../menu-page.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

/**
 * AN ORDER THAT ARRIVES WITH THE SHOP, IN ONE MESSAGE.
 *
 * A printed code writes one sentence. A web page can prefill one message.
 * Neither can send a second, so a menu page that takes orders has to put the
 * kitchen and the order in the same breath - and until this was built, adding
 * four words to the sticker sentence broke every recognition at once and
 * answered the customer with "Please select your language."
 *
 * The fixture is built here and not borrowed from whatever shops happen to be
 * on the base, so the check means the same thing on an empty database as on a
 * full one.
 */
export function orderWithTheShop(section: Section, check: Check): void {
  section('An order that arrives with the shop');

  const code = 'ZZCHK';
  repo.upsertOutlet({
    code,
    name: 'Rosa Kitchen',
    kind: 'restaurant',
    cuisine: 'Checks',
    hours: '',
    prepMinutes: 20,
    minOrder: 0,
    deliveryFee: null,
    pickupAddress: 'Georgetown',
    pickupLat: 6.8,
    pickupLng: -58.15,
    whatsapp: '',
    active: 1,
  });
  const outlet = repo.listOutlets().find((o) => o.code === code);
  if (!outlet) {
    check('the fixture kitchen exists', false, 'upsertOutlet wrote nothing');
    return;
  }
  for (const [sku, name, price] of [
    ['ZZ-1', 'Chowmein with Beef', 2500],
    ['ZZ-2', 'Snapper Stew', 3000],
    ['ZZ-3', 'Mixed Meat Soup', 2800],
  ] as const) {
    repo.upsertProduct({
      sku, name, description: '', category: 'Main Dishes', unit: '',
      price, stock: 99, active: 1, keywords: '', outletId: outlet.id,
    } as Parameters<typeof repo.upsertProduct>[0]);
  }

  const printed = qrMessageFor(outlet);
  check('the fixture writes the sentence a sticker writes', printed === 'Menu for Rosa Kitchen, please.', printed);

  // THE SENTENCE ALONE IS NOT AN ORDER. This is the one that bit: the
  // shortest tolerated form matched the plain sticker sentence as a prefix
  // and handed back the courtesy, so every ordinary restaurant scan would
  // have arrived carrying an order of "please".
  for (const alone of [
    printed,
    printed.replace(/\.$/u, ''),
    printed.replace(/, please\.$/u, ''),
    printed.replace(/, please\.$/u, '.'),
    `  ${printed}  `,
    printed.toUpperCase(),
  ]) {
    const read = scanThenMore(alone);
    check(`the sentence alone is an ordinary scan: ${JSON.stringify(alone.trim().slice(0, 34))}`,
      read === null, read ? `read an order of ${JSON.stringify(read.rest)}` : '');
  }

  // AND THE SENTENCE WITH AN ORDER ON IT IS BOTH.
  for (const [said, want] of [
    [`${printed} 2x Chowmein with Beef`, '2x Chowmein with Beef'],
    [`${printed} 1x Snapper Stew, 2x Mixed Meat Soup`, '1x Snapper Stew, 2x Mixed Meat Soup'],
    ['Menu for Rosa Kitchen: 2x Snapper Stew', '2x Snapper Stew'],
    ['Menu for Rosa Kitchen - 1x Snapper Stew', '1x Snapper Stew'],
  ] as const) {
    const read = scanThenMore(said);
    check(`the shop and the order both read: ${JSON.stringify(said.slice(28, 60))}`,
      read !== null && read.outlet.id === outlet.id && read.rest === want,
      read ? `rest=${JSON.stringify(read.rest)}` : 'no match');
  }

  // THE WAYS A PERSON WRITES IT, which is the same reader.
  for (const [said, qty, name] of [
    ['2x Chowmein with Beef', 2, 'Chowmein with Beef'],
    ['2 x Chowmein with Beef', 2, 'Chowmein with Beef'],
    ['Chowmein with Beef x2', 2, 'Chowmein with Beef'],
    ['2 Chowmein with Beef', 2, 'Chowmein with Beef'],
    ['chowmein with beef', 1, 'Chowmein with Beef'],
    ['1x snapper stew', 1, 'Snapper Stew'],
  ] as const) {
    const read = orderInWords(said, outlet.id);
    check(`read as ${qty} x ${name}: ${JSON.stringify(said)}`,
      read.items.length === 1 && read.items[0]!.qty === qty && read.items[0]!.product.name === name,
      JSON.stringify(read.items.map((i) => `${i.qty} x ${i.product.name}`)));
  }

  const two = orderInWords('2x Chowmein with Beef, 1x Snapper Stew', outlet.id);
  check('two dishes in one line come back as two lines', two.items.length === 2 && two.unread.length === 0,
    JSON.stringify(two.items.map((i) => `${i.qty} x ${i.product.name}`)));
  check('and they add up to the right money',
    two.items.reduce((s, i) => s + i.qty * i.product.price, 0) === 8000,
    String(two.items.reduce((s, i) => s + i.qty * i.product.price, 0)));

  const twice = orderInWords('2x Snapper Stew, 1x Snapper Stew', outlet.id);
  check('the same dish named twice adds up rather than replacing',
    twice.items.length === 1 && twice.items[0]!.qty === 3,
    JSON.stringify(twice.items.map((i) => `${i.qty} x ${i.product.name}`)));

  // WHAT IT WILL NOT GUESS AT. A guess here is somebody's dinner.
  for (const said of [
    'a large one',
    'whatever is good',
    '2x Pepperpot',
    'x',
  ]) {
    const read = orderInWords(said, outlet.id);
    check(`handed back unread rather than guessed: ${JSON.stringify(said)}`,
      read.items.length === 0 && read.unread.length > 0,
      JSON.stringify(read.items.map((i) => i.product.name)));
  }

  const many = orderInWords(`${MOST_OF_ONE_DISH + 1}x Snapper Stew`, outlet.id);
  check(`more than ${MOST_OF_ONE_DISH} of one dish is asked about, not booked`,
    many.items.length === 0 && many.unread.length === 1,
    JSON.stringify(many.items.map((i) => `${i.qty} x ${i.product.name}`)));

  const capped = orderInWords(`${MOST_OF_ONE_DISH}x Snapper Stew`, outlet.id);
  check(`exactly ${MOST_OF_ONE_DISH} is still an order`,
    capped.items.length === 1 && capped.items[0]!.qty === MOST_OF_ONE_DISH);

  // AND NOTHING IS PRICED THAT WAS NOT ORDERED.
  const mixed = orderInWords('2x Chowmein with Beef, a large one', outlet.id);
  check('the readable part is read and the rest is handed back',
    mixed.items.length === 1 && mixed.items[0]!.qty === 2 && mixed.unread.length === 1,
    `${mixed.items.length} read, ${mixed.unread.length} unread`);

  // A DISH WITH "AND" IN ITS NAME IS ONE DISH.
  //
  // Caught by this check across three kitchens at once, which is the whole
  // reason it sweeps every menu: Roti And Curry, Chicken And Bacon Pizza and
  // Sweet And Sour Pork were each being torn in half and handed back as two
  // things nobody sells.
  repo.upsertProduct({
    sku: 'ZZ-4', name: 'Roti And Curry', description: '', category: 'Main Dishes',
    unit: '', price: 1700, stock: 99, active: 1, keywords: '', outletId: outlet.id,
  } as Parameters<typeof repo.upsertProduct>[0]);

  const joined = orderInWords('2x Roti And Curry', outlet.id);
  check('a dish with "and" in its name is one dish',
    joined.items.length === 1 && joined.items[0]!.qty === 2 &&
      joined.items[0]!.product.name === 'Roti And Curry',
    JSON.stringify(joined.items.map((i) => `${i.qty} x ${i.product.name}`)));

  // AND A SPLIT MUST NOT LAND INSIDE ONE.
  //
  // Measured wrong twice over: "2x Roti And Curry and 1x Snapper Stew" came
  // back as THREE rotis, because "2x Roti" and "Curry" each matched that one
  // dish by a fragment of its name and were added together. The customer
  // would have been charged for a dish nobody cooked.
  const both = orderInWords('2x Roti And Curry and 1x Snapper Stew', outlet.id);
  const asRoti = both.items.find((i) => i.product.name === 'Roti And Curry');
  const asStew = both.items.find((i) => i.product.name === 'Snapper Stew');
  check('an "and" between two orders does not cut the dish before it',
    both.items.length === 2 && asRoti?.qty === 2 && asStew?.qty === 1 && both.unread.length === 0,
    JSON.stringify(both.items.map((i) => `${i.qty} x ${i.product.name}`)));

  const three = orderInWords('1x Roti And Curry and 1x Chowmein with Beef and 2x Snapper Stew', outlet.id);
  check('three orders joined by "and" read as three',
    three.items.length === 3 && three.items.every((i) => i.qty === 1 || i.qty === 2),
    JSON.stringify(three.items.map((i) => `${i.qty} x ${i.product.name}`)));

  // A SIZE CHANGES THE PRICE, SO IT HAS TO TRAVEL WITH THE ORDER.
  //
  // A page that offers a Large and words it as the plain dish shows $2,600
  // and has the shop charge $1,900 - the kitchen losing $700 a plate on a
  // lie told in the customer's favour, which is still a lie.
  repo.upsertProduct({
    sku: 'ZZ-5', name: 'Fried Rice', description: '', category: 'Main Dishes',
    unit: '', price: 1900, stock: 99, active: 1, keywords: '',
    options: 'Size:Small|Large+700', outletId: outlet.id,
  } as Parameters<typeof repo.upsertProduct>[0]);

  const large = orderInWords('2x Fried Rice (Large)', outlet.id);
  check('a Large is priced as a Large',
    large.items.length === 1 && large.items[0]!.unit === 2600 && large.items[0]!.qty === 2,
    JSON.stringify(large.items.map((i) => `${i.qty} x ${i.product.name} @ ${i.unit}`)));

  const small = orderInWords('1x Fried Rice (Small)', outlet.id);
  check('a Small is priced as a Small',
    small.items.length === 1 && small.items[0]!.unit === 1900,
    JSON.stringify(small.items.map((i) => `${i.unit}`)));

  check('a Large and a Small are two lines, not one',
    orderInWords('1x Fried Rice (Large), 1x Fried Rice (Small)', outlet.id).items.length === 2);

  const sizeless = orderInWords('2x Fried Rice', outlet.id);
  check('a dish that must be chosen for and was not is asked about',
    sizeless.items.length === 0 && sizeless.unread.length === 1,
    JSON.stringify(sizeless.items.map((i) => i.product.name)));

  const madeUp = orderInWords('1x Fried Rice (Enormous)', outlet.id);
  check('a size this kitchen does not do is asked about, not invented',
    madeUp.items.length === 0 && madeUp.unread.length === 1);

  // THE LINK THE SHOP HANDS OUT IS THE ADDRESS THAT ANSWERS.
  //
  // Written by the same function the route is named from, so neither can be
  // changed without the other. A customer tapping a link that 404s is a
  // customer who does not tap the next one.
  const base = 'https://example.test';
  check('a live restaurant has a page to be sent to',
    menuLinkFor(outlet, base) === `${base}${MENU_PATH}/${outlet.code}`,
    String(menuLinkFor(outlet, base)));

  check('and the route serves exactly that path',
    MENU_PATH === '/menu', MENU_PATH);

  check('a shop with no public address of its own is not sent a broken link',
    menuLinkFor(outlet, '') === null);

  check('a grocery has no menu page',
    menuLinkFor({ code: 'G', kind: 'grocery', active: 1 }, base) === null);

  check('a restaurant that is switched off has no menu page',
    menuLinkFor({ code: 'X', kind: 'restaurant', active: 0 }, base) === null);

  // AND THE BUTTON THAT CARRIES IT WORKS IN EVERY LANGUAGE.
  //
  // Meta caps a call-to-action label at 20 characters and enforces it by
  // REJECTING THE WHOLE MESSAGE rather than shortening the label - so a
  // translation one character too long does not produce an ugly button, it
  // produces a welcome that never arrives. Chinese is well inside it;
  // Portuguese is the one to watch.
  // ONE BUTTON, AND IT OPENS THE PAGE. There was briefly a second, a reply
  // button that re-listed the dishes in the chat, and two buttons both
  // meaning "menu" in one welcome was one too many.
  //
  // THE WORD IS NEVER "MENU", whatever the button says. In this shop "menu"
  // is the way OUT - it answers as Leave - and measured, it took a customer
  // standing in Fatima's Kitchen back to the five services. A button may be
  // labelled Menu, because a button is tapped and sends nothing. A line that
  // tells somebody to SEND it is sending them out of the kitchen.
  const toolsSrc = readFileSync(new URL('../agent/tools.ts', import.meta.url), 'utf8');
  check('the word offered inside a kitchen is not "menu"',
    /or send \*categories\* to see the dishes again/.test(toolsSrc), 'agent/tools.ts');
  check('and the page is only pointed at where the link will be in the message',
    /withTheMenu\b/.test(toolsSrc) &&
      /open the \*Menu\* link just under this list/.test(toolsSrc), 'agent/tools.ts');

  const convoSrc = readFileSync(new URL('../conversation.ts', import.meta.url), 'utf8');

  // AND NOT HANDED TO SOMEBODY WHO JUST CAME FROM IT.
  //
  // The message the page writes is the shop's own sentence with the order
  // after it, which is exactly what scanThenMore reads. A welcome answering
  // one of those was being sent to somebody who had used the page thirty
  // seconds earlier, with the address they had just tapped attached to it.
  //
  // Against this file's OWN fixture kitchen. The first cut of this check
  // named Fatima's Kitchen, which exists on the live base and not in the
  // suite's database, so it asserted nothing and failed - the sentence it
  // built belonged to no shop the check could see.
  check('a page order is recognised as having come from the page',
    scanThenMore(`${printed} 2x Snapper Stew`) !== null);
  check('and the welcome does not offer the page back',
    /cameWithAnOrder/.test(convoSrc) &&
      /scanThenMore\(String\(msg\.text \?\? ''\)\) !== null/.test(convoSrc),
    'conversation.ts');
  check('but a bare scan is not an order, so it still gets the link',
    scanThenMore(printed) === null);

  // ASKED FOR, OWED AGAIN. The page button is a message of its own, so it
  // cannot sit on screen the way a reply button would - it is sent once per
  // kitchen, or a bare link rode under all five messages. The moment it is
  // certainly wanted again is the moment somebody asks for the menu.
  check('asking for the menu owes the button afresh',
    /asksForTheMenu\(msg\.text\)/.test(convoSrc), 'conversation.ts');
  for (const asked of ['menu', 'categories', 'carta', 'cardápio', '菜单', 'categorías']) {
    check(`and "${asked}" counts as asking`, asksForTheMenu(asked));
  }
  check('but a question about the menu does not',
    !asksForTheMenu('is the chowmein on the menu'));

  // AND A SECOND WAY OFF THE PAGE, FOR WHEN THE FIRST DOES NOTHING.
  //
  // Measured on a real phone: the menu button opens the page INSIDE
  // WhatsApp's own browser, and the page's whole job is to hand the order
  // BACK to WhatsApp through a wa.me link - which is WhatsApp being sent
  // into itself. Meta's notes say the in-app browser is coming for every
  // interactive message, so the plain link will land there too.
  //
  // An order built dish by dish and then stuck on the page is a lost sale,
  // so the words can be copied instead. Three rungs, because an embedded
  // browser may refuse the clipboard as readily as it refuses the link.
  const pageSrc = menuPageHtml(outlet, '5920000000', 'https://example.test');
  check('the page offers a way to copy the order', pageSrc.includes('id="copy"'));
  check('and tries the clipboard first', pageSrc.includes('navigator.clipboard'));
  check('falls back to a selection when that is refused', pageSrc.includes('execCommand'));
  check('and puts the words on screen when even that fails',
    pageSrc.includes('window.prompt'));

  // THE BAR TO TAP, BACK BESIDE THE WORDS.
  //
  // Meta caps a call-to-action label at 20 characters and enforces it by
  // REJECTING THE WHOLE MESSAGE rather than shortening the label, so a
  // translation one character too long is not an ugly button, it is a
  // welcome that never arrives. One character is the floor, not two: 菜单 is
  // exactly two, a word that says in two characters what English needs
  // "Menu" for, and a floor written by somebody counting Latin letters fails
  // the language that needs the fewest of them.
  for (const lang of ['en', 'es', 'pt', 'zh'] as const) {
    const label = t('order_page_button', lang);
    const tap = t('order_page_tap', lang);
    check(`the button is labelled in ${lang}`, label.length >= 2 && label.length <= 20,
      `${JSON.stringify(label)} is ${label.length} characters`);
    check(`and says what the tap does in ${lang}`, tap.length > 4, tap);
  }

  // AND THE WORDS GO OUT EVEN IF THE BUTTON WILL NOT. cta_url is a shape
  // Meta can refuse - a number not approved for it, a field renamed - and a
  // welcome that fails over a button is the worse fault.
  const sendSrc = readFileSync(new URL('../channels/whatsapp-send.ts', import.meta.url), 'utf8');
  check('a refused button still sends the words and the link',
    /if \(!sent\) await sendText\(to, `\$\{msg\.text\}/.test(sendSrc), 'channels/whatsapp-send.ts');

  // THE WORD AND THE ADDRESS, IN EVERY LANGUAGE.
  //
  // WhatsApp has no hyperlinks - bold, italic, strikethrough, monospace, and
  // that is the list - so the word cannot carry the link and the address has
  // to be in the words. Every language must therefore name the menu AND
  // carry {link}, or somebody is told there is a page and not where it is.
  for (const lang of ['en', 'es', 'pt', 'zh'] as const) {
    const line = t('order_page_body', lang, { link: 'THE-LINK', nl: '\n' });
    check(`the page is offered in ${lang}`,
      line.includes('THE-LINK') && !line.includes('{link}') && line.length > 20, line);
    check(`and it is on its own line in ${lang}`,
      !line.includes('{nl}') && line.includes('\nTHE-LINK'), JSON.stringify(line));
  }

  // WHAT THE PAGE OFFERS IS WHAT THE SHOP READS, FOR EVERY LINE IT OFFERS.
  //
  // The page builds one line per size and writes "<n>x <name> (<size>)". The
  // base must read every one of those back as that dish at that price - on
  // every restaurant, not just the one in front of me. A line the page can
  // offer and the base cannot read is an order that arrives as a question
  // with nobody on either end knowing why.
  for (const shop of repo.listOutlets().filter((o) => o.kind === 'restaurant' && o.active)) {
    const menu = repo.outletMenu(shop.id).filter((p) => p.active !== 0 && !p.soldOut);
    const { lines } = orderableLines(menu);
    if (lines.length === 0) continue;
    const broken = lines.filter((line) => {
      const read = orderInWords(`2x ${line.words}`, shop.id);
      return read.items.length !== 1 || read.items[0]!.qty !== 2 || read.items[0]!.unit !== line.price;
    });
    check(`every line ${shop.name}'s page offers is read back at the same price`,
      broken.length === 0,
      broken.map((b) => `${b.words} @ ${b.price}`).join(', '));
  }
}
