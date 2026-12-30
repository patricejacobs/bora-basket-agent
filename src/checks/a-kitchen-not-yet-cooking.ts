import { kitchensPageHtml } from '../menu-page.ts';
import { outletListMessage } from '../services.ts';
import * as repo from '../db/repo.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

/**
 * A KITCHEN ON THE CARD THAT CANNOT YET COOK.
 *
 * The card is also how the shop shows what it is becoming. A kitchen that
 * has not signed on can stand on it with its dishes and its district and the
 * words "Coming soon" where the link would be - so somebody reading the card
 * sees a shop with five shelves rather than one, and a kitchen reading it
 * sees where they would sit.
 *
 * THE WHOLE RISK IS A CUSTOMER TRYING TO ORDER FROM ONE. So the flag does
 * three things at once, and each is checked here:
 *
 *   It is never offered a number in the chat. Somebody who replied with it
 *   would be ordering food from a kitchen that has never cooked.
 *
 *   Its own menu address answers 404, the same as any kitchen that cannot
 *   take an order.
 *
 *   It carries no link on the card. A tap that goes nowhere costs the next
 *   tap too.
 *
 * And it is NOT the same as switched off. A Taste of Guyana cooked yesterday
 * and may cook tomorrow: it reads "Not taking orders at the moment", and its
 * dishes are not advertised while nobody can have them. A coming-soon
 * kitchen has never cooked here, so "Closed" would be a lie about a kitchen
 * that was never open - and its dishes ARE the reason the row exists.
 */
export function aKitchenNotYetCooking(section: Section, check: Check): void {
  section('A kitchen on the card that cannot yet cook');

  const base = 'https://example.test';
  // Each fixture gets dishes of its own. Sharing one cuisine made a check
  // pass by reading its neighbour's row: three kitchens on one shelf sit
  // close enough in the page that a window of text spans two of them.
  const put = (code: string, name: string, soon: number, active: number, cuisine: string) => {
    repo.upsertOutlet({
      code,
      name,
      kind: 'restaurant',
      cuisine,
      category: 'Guyanese home cooking',
      comingSoon: soon,
      hours: '',
      prepMinutes: 20,
      minOrder: 0,
      pickupAddress: 'Georgetown',
      whatsapp: '5920000000',
      active,
    });
  };

  try {
    put('ZZSOON', 'Check Coming Kitchen', 1, 0, 'Pepperpot and cook-up');
    put('ZZOPEN', 'Check Open Kitchen', 0, 1, 'Boil and fry with greens');
    put('ZZDARK', 'Check Switched Off Kitchen', 0, 0, 'Duck curry and dhal puri');

    const soon = repo.everyKitchen().find((o) => o.code === 'ZZSOON');
    check('the flag survives the database',
      soon?.comingSoon === 1,
      String(soon?.comingSoon ?? '(the kitchen did not come back)'));

    const html = kitchensPageHtml(repo.everyKitchen(), base);
    const around = (name: string): string => {
      const at = html.indexOf(name);
      return at < 0 ? '' : html.slice(Math.max(0, at - 250), at + 400);
    };
    const row = around('Check Coming Kitchen');

    check('a coming-soon kitchen stands on the card',
      row !== '',
      'the row is the whole point: it shows what the shop is becoming');
    check('it says Coming soon, not Closed',
      row.includes('Coming soon') && !row.includes('>Closed<'),
      'it was never open, so closed would be a lie about it');
    check('its DISHES are shown, because they are why the row exists',
      row.includes('Pepperpot and cook-up'),
      'a name with nothing under it tells a reader nothing');
    check('and it carries NO link',
      !row.includes(`${base}/menu/ZZSOON`),
      'a tap that goes nowhere costs the next tap too');

    const dark = around('Check Switched Off Kitchen');
    check('a switched-off kitchen still reads differently from a coming one',
      dark.includes('Not taking orders') && !dark.includes('Coming soon'),
      'one cooked yesterday and may cook tomorrow; the other never has');
    check('and a switched-off kitchen does NOT advertise dishes nobody can have',
      !dark.includes('Duck curry and dhal puri'),
      'listing the food of a kitchen that cannot cook it is an invitation to ask');

    const open = around('Check Open Kitchen');
    check('a kitchen that can cook still gets its link',
      open.includes(`${base}/menu/ZZOPEN`) && open.includes('View menu'),
      'the card must not go quiet about the kitchens that work');

    // The three guards that stop an order.
    check('a coming-soon kitchen is NEVER offered a number in the chat',
      !repo.listOutlets('restaurant').some((o) => o.code === 'ZZSOON') &&
        !outletListMessage('en', 'restaurant').includes('Check Coming Kitchen'),
      'somebody replying with its number would order from a kitchen that has never cooked');

    check('its own menu address cannot find it, so the page 404s',
      repo.getOutlet('ZZSOON') === null,
      'the route serves nothing it cannot look up');

    // THE ONE THAT MATTERS MOST: the flag alone has to be enough.
    put('ZZSLIP', 'Check Mistyped Kitchen', 1, 1, 'Souse and black pudding');
    check('a coming-soon kitchen left ACTIVE by mistake is still kept out of the chat',
      !repo.listOutlets('restaurant').some((o) => o.code === 'ZZSLIP') &&
        repo.getOutlet('ZZSLIP') === null,
      'one wrong column in a spreadsheet must not put a phantom kitchen on sale');
    check('and it still shows on the card, where it belongs',
      kitchensPageHtml(repo.everyKitchen(), base).includes('Check Mistyped Kitchen'),
      'kept out of the chat is not the same as hidden');
  } finally {
    for (const c of ['ZZSOON', 'ZZOPEN', 'ZZDARK', 'ZZSLIP']) repo.deleteOutletByCode(c);
  }
}
