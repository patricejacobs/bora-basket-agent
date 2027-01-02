import { outletListMessage, serviceOpening, parseServiceChoice } from '../services.ts';
import { handleIncoming } from '../conversation.ts';
import * as repo from '../db/repo.ts';
import { scanThenMore, qrMessageFor, orderMessageFor } from '../outlet-qr.ts';
import { config } from '../config.ts';
import { MENU_PATH } from '../menu-path.ts';
import { LANGUAGES, t, type Language } from '../language.ts';
import type { OutboundMessage } from '../channels/types.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

/**
 * THE CARD OF KITCHENS, OFFERED WHERE THE CUSTOMER CHOOSES ONE.
 *
 * Choosing restaurant ordering lists the kitchens with a number beside each.
 * The card is offered under that list, not instead of it: somebody who wants
 * to reply "1" still can, and nobody is pushed into a browser to buy dinner.
 * The list above is a complete way to order and stays one.
 *
 * Two guards, each the cost of a wasted tap:
 *
 *   A GROCERY GETS NO CARD. It has aisles, not a card of kitchens.
 *
 *   NO PUBLIC ADDRESS, NO OFFER. An address that is not configured would
 *   print a tap that goes nowhere, and a tap that goes nowhere costs the
 *   next tap too - the customer stops believing the links.
 */
/**
 * What the shop sends somebody who chooses restaurant ordering.
 *
 * Driven through the real pipeline and not by calling the wording directly,
 * because the question is what ARRIVES: a button is a message of its own,
 * and a check that only read the text would have passed on a day the button
 * was never sent.
 */
async function chose3(phone: string): Promise<OutboundMessage[]> {
  repo.chooseLanguage(phone, 'en');
  return (await handleIncoming({
    phone,
    text: '3',
    channel: 'whatsapp',
  } as never)) as unknown as OutboundMessage[];
}

export async function theCardOfKitchens(section: Section, check: Check): Promise<void> {
  section('The card of kitchens, offered where a kitchen is chosen');

  const code = 'ZZCARD';
  repo.upsertOutlet({
    code,
    name: 'Check Card Kitchen',
    kind: 'restaurant',
    cuisine: 'Dishes',
    category: 'Guyanese home cooking',
    hours: '',
    prepMinutes: 20,
    minOrder: 0,
    // Stored fixtures are swept by every check that walks the kitchens, the
    // tariff one included, so the address has to be a place it can price.
    pickupAddress: 'Georgetown',
    whatsapp: '5920000000',
    active: 1,
  });

  const was = config.publicBaseUrl;
  const base = 'https://example.test';

  try {
    (config as { publicBaseUrl: string }).publicBaseUrl = base;
    const listed = outletListMessage('en', 'restaurant');

    check('the card is offered when a customer chooses restaurant ordering',
      listed.includes(`${base}${MENU_PATH}`),
      'the whole point: one address that shows every kitchen');

    // THE LIST IS NOT SENT UNASKED ANY MORE, AND HAS NOT GONE AWAY.
    //
    // This check used to read "the numbers are STILL there, so nobody must
    // use a browser to eat", and it was right to: reply "2" and you are in,
    // and that is how somebody on a slow phone eats. Patrice then asked for
    // the kitchens to live on the All Kitchens page only, because the list
    // grows with every restaurant added.
    //
    // Both hold. The opening names no kitchen; asking for them - "kitchens",
    // "what do you have", the same in the other three languages - gives back
    // the numbered list, button and all. So the guarantee the old check was
    // defending is kept by the NEXT check, not abandoned here.
    check('the opening names no kitchen',
      !/\*1\.\*/u.test(listed) && !listed.includes('Check Card Kitchen'),
      listed.slice(0, 90));

    check('but asking for them still gives every number, so nobody must use a browser to eat',
      (() => {
        const asked = outletListMessage('en', 'restaurant', false, true);
        return /\*1\.\*/u.test(asked) && asked.includes('Check Card Kitchen');
      })(),
      'the list stopped being sent unasked; it did not stop existing');

    check('the card sits UNDER the list when it is asked for',
      (() => {
        const asked = outletListMessage('en', 'restaurant', false, true);
        return asked.indexOf('Check Card Kitchen') < asked.indexOf(`${base}${MENU_PATH}`);
      })(),
      'read first, the address pulls people out before they have seen the kitchens');

    check('the address is the one the route answers on',
      MENU_PATH === '/menu' && listed.includes(`${base}/menu`),
      MENU_PATH);

    check('the address is whole, with no doubled slash',
      !listed.includes('//menu') ,
      listed.split('\n').find((l) => l.includes('menu')) ?? '');

    // A trailing slash on the configured address must not make a second one.
    (config as { publicBaseUrl: string }).publicBaseUrl = `${base}/`;
    check('a public address filed with a trailing slash still writes one slash',
      outletListMessage('en', 'restaurant').includes(`${base}/menu`) &&
        !outletListMessage('en', 'restaurant').includes(`${base}//menu`),
      'somebody will paste the address with a slash on the end');
    (config as { publicBaseUrl: string }).publicBaseUrl = base;

    // Every language, or the line is not finished.
    for (const lang of LANGUAGES as readonly Language[]) {
      const said = outletListMessage(lang, 'restaurant');
      check(`the card is offered in ${lang}`,
        said.includes(`${base}${MENU_PATH}`),
        said.split('\n').slice(-2).join(' / '));
      check(`the ${lang} offer says something, not just an address`,
        said.split('\n').slice(-2)[0]!.replace(/[^\p{L}]/gu, '').length > 3,
        said.split('\n').slice(-2)[0] ?? '');
    }

    check('a grocery is offered NO card of kitchens',
      !outletListMessage('en', 'grocery').includes(MENU_PATH),
      'a grocery has aisles, not a card of kitchens');

    check('choosing restaurant ordering is what carries the offer',
      serviceOpening('restaurant', 'en').includes(`${base}${MENU_PATH}`),
      'the list and the opening line must not disagree');

    // And with nothing configured, no offer at all.
    (config as { publicBaseUrl: string }).publicBaseUrl = '';
    const bare = outletListMessage('en', 'restaurant');
    check('with no public address configured, no card is offered',
      !bare.includes(MENU_PATH) && bare.includes('Check Card Kitchen'),
      'a tap that goes nowhere costs the next tap too');
    check('and the kitchens are still listed, so the shop still takes orders',
      /\*1\.\*/u.test(bare),
      'a missing setting must not take restaurant ordering down');
    // A LINK UNDER EACH KITCHEN THAT CAN COOK.
    (config as { publicBaseUrl: string }).publicBaseUrl = base;
    // The list as it comes back when a customer ASKS for it: the opening
    // names no kitchen now, so the lines below are read through that door.
    const withLinks = outletListMessage('en', 'restaurant', false, true);
    check('an open kitchen carries its own address under its name',
      withLinks.includes(`${base}${MENU_PATH}/${code}`),
      'a number means answer, wait, and be handed an address anyway');
    check('and the closing line tells them to tap, not to reply with a number',
      withLinks.includes(t('kitchens_tap', 'en')) &&
        !withLinks.includes(t('reply_with_number', 'en')),
      'a line that points at the slower road when a faster one is on screen');
    check('but a number STILL works, which is what keeps the slow phone in',
      parseServiceChoice('1') !== null,
      'changing what the shop advertises must not change what it accepts');

    // NO DELIVERY FIGURE. IT PRESUMES GEORGETOWN.
    //
    // Measured against the tariff the same figure is owed by: Campbellville
    // $500, Diamond $1,700, Beterverwagting $2,700, Parika $6,700. One
    // number on every line is wrong for all but one of them.
    check('no delivery figure stands on a kitchen line',
      !/delivery/iu.test(withLinks.split('\n').find((l) => l.startsWith('*1.')) ?? ''),
      withLinks.split('\n').find((l) => l.startsWith('*1.')) ?? '');
    for (const lang of LANGUAGES as readonly Language[]) {
      const line = outletListMessage(lang, 'restaurant', false, true)
        .split('\n')
        .find((l) => l.startsWith('*1.')) ?? '';
      check(`nor on the ${lang} line, where the same figure would be as wrong`,
        !line.includes('$'),
        line);
    }

    // A SHOP THAT CANNOT COOK GETS NO LINK: its page answers 404.
    repo.upsertOutlet({
      code: 'ZZCLOSED', name: 'Check Closed Kitchen', kind: 'restaurant',
      cuisine: 'Dishes', category: 'Roti and curry', hours: '',
      pickupAddress: 'Georgetown', whatsapp: '5920000000', accepting: 0, active: 1,
    });
    const withClosed = outletListMessage('en', 'restaurant', false, true);
    check('a kitchen that is not cooking is listed WITHOUT a link',
      withClosed.includes('Check Closed Kitchen') &&
        !withClosed.includes(`${base}${MENU_PATH}/ZZCLOSED`),
      'its page answers 404, so the tap would cost the next tap too');
    repo.deleteOutletByCode('ZZCLOSED');

    // THE PRINTED STICKER IS NOT RETIRED. Codes already stuck on counters
    // write the old sentence, and a sticker whose words the base stops
    // recognising is a sticker that does nothing.
    repo.upsertOutlet({
      code: 'ZZSCAN', name: 'Check Scan Kitchen', kind: 'restaurant',
      cuisine: 'Dishes', category: 'Roti and curry', hours: '',
      pickupAddress: 'Georgetown', whatsapp: '5920000000', accepting: 1, active: 1,
    });
    const scanned = repo.getOutlet('ZZSCAN');
    if (scanned) {
      const printed = `${qrMessageFor(scanned)} 2x Dish One`;
      const paged = `${orderMessageFor(scanned)} 2x Dish One`;
      check('a code already on a counter still opens its kitchen with an order on it',
        scanThenMore(printed)?.outlet.code === scanned.code, printed);
      check('and so does the wording the page sends now',
        scanThenMore(paged)?.outlet.code === scanned.code, paged);
      check('while a bare scan is still a bare scan, not an order of nothing',
        scanThenMore(qrMessageFor(scanned)) === null, qrMessageFor(scanned));
    }
    repo.deleteOutletByCode('ZZSCAN');

    // THE BUTTON. The address is in the words AND a button sits beside it,
    // because the two open different browsers: a plain link opens the
    // phone's own, the button opens WhatsApp's. That matters more here than
    // anywhere, since the card leads to a menu whose whole job is to hand an
    // order back to WhatsApp.
    (config as { publicBaseUrl: string }).publicBaseUrl = base;
    const phone = '5920009931';
    const out = await chose3(phone);
    check('choosing 3 sends a BUTTON, not only an address in the words',
      out.some((m) => m.kind === 'link_button'),
      out.map((m) => m.kind).join(', '));
    const btn = out.find((m) => m.kind === 'link_button');
    check('the button opens the card of every kitchen',
      btn?.url === `${base}${MENU_PATH}`,
      btn?.url ?? '(no button)');
    check('and the address is still in the words, which open the real browser',
      out.some((m) => m.kind === 'text' && (m.text ?? '').includes(`${base}${MENU_PATH}`)),
      'the button is the one being tried; the words are the path that works');
    check('the kitchens are not named in the chat',
      !out.some((m) => m.kind === 'text' && (m.text ?? '').includes('Check Card Kitchen')),
      'they live on the All Kitchens page now');
    check('and the words ask for the name instead',
      out.some((m) => m.kind === 'text' && /Tell me the name/u.test(m.text ?? '')),
      out.map((m) => (m.text ?? '').slice(0, 40)).join(' | '));

    // META REJECTS THE WHOLE MESSAGE over twenty characters. Not the label -
    // the message. A customer in that language would be answered with
    // nothing at all.
    for (const lang of LANGUAGES as readonly Language[]) {
      const label = t('kitchens_page_button', lang);
      check(`the ${lang} button label fits Meta's twenty characters`,
        label.length > 1 && label.length <= 20,
        `${label} is ${label.length}`);
    }

    (config as { publicBaseUrl: string }).publicBaseUrl = '';
    check('with no public address there is no button either',
      !(await chose3('5920009932')).some((m) => m.kind === 'link_button'),
      'a button that goes nowhere costs the next tap too');
  } finally {
    (config as { publicBaseUrl: string }).publicBaseUrl = was;
    // Invented here, so taken away here: a kitchen left behind is swept by
    // every check that runs after this one.
    repo.deleteOutletByCode(code);
  }
}
