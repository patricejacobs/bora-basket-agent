import { menuPageHtml } from '../menu-page.ts';
import { menuLinkFor, qrLinkFor } from '../outlet-qr.ts';
import { decodeQr, encodeQr, qrSvg } from '../qr.ts';
import * as repo from '../db/repo.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

/**
 * EVERY KITCHEN'S CODE OPENS THAT KITCHEN'S OWN MENU.
 *
 * A code is a promise made in ink. Printed on a table card, taped inside a
 * window, photographed and sent on - it outlives anybody's memory of what
 * it pointed at, and nobody rescans a code that took them somewhere odd.
 * So the things that can go wrong are all silent and all permanent: two
 * kitchens sharing a code, a code still holding the address the page used
 * to live at, a code that resolves to nothing because a shop has no
 * number.
 *
 * Checked by DECODING the squares the page actually printed, not by
 * trusting the string handed to the encoder. That is the difference
 * between testing the promise and testing the intention.
 */
export function everyKitchenCodeOpensItsOwnMenu(section: Section, check: Check): void {
  section('Every kitchen code opens its own menu');

  const base = 'https://example.test';
  const cooking = repo
    .everyKitchen()
    .filter((o) => o.kind === 'restaurant' && o.active !== 0 && !o.comingSoon);

  check('there are kitchens to check', cooking.length > 0, String(cooking.length));

  const codes = new Map<string, string>();

  for (const outlet of cooking) {
    const page = menuPageHtml(outlet, '5920000000', base, true);
    const printed = page.match(/<svg[\s\S]*?<\/svg>/u)?.[0] ?? '';
    const menuUrl = menuLinkFor(outlet, base) ?? '';

    check(`${outlet.code} prints a code at all`, printed !== '');
    check(`${outlet.code} has a menu address`, menuUrl !== '', menuUrl);

    // A WAY OUT TO THE OTHER KITCHENS.
    //
    // Patrice, on a customer sitting on one kitchen's menu: from here they
    // should be able to get to All Kitchens. Without it the page is a dead
    // end and the only road to another kitchen is back to WhatsApp.
    //
    // ABOVE THE MENU. The page keeps nothing - quantities typed into it
    // live in the page and nowhere else - so a way out beside the order
    // button is one that can cost somebody the order they just built.
    check(`${outlet.code} page offers the way back to all kitchens`,
      page.includes(`href="${base}/menu"`), 'a menu with no way out of it');
    check(`${outlet.code} puts it above the kitchen's own name`,
      page.indexOf('All kitchens') < page.indexOf('<h1>'),
      'below the menu it is a trap for a thumb, and unread besides');
    check(`${outlet.code} does not print the way back on paper`,
      /@media print \{ \.elsewhere \{ display:none; \} \}/u.test(page),
      'there is no page to go back to on a sheet of paper');

    // What a phone camera would read, straight back out of the squares.
    const read = decodeQr(encodeQr(menuUrl).modules).text;
    check(`${outlet.code} code reads back as its own menu`, read === menuUrl, read);

    // And the squares on the page ARE those squares.
    const fromMenu = qrSvg(encodeQr(menuUrl), { moduleSize: 6, quiet: 3, label: outlet.name });
    check(`${outlet.code} page prints that code and not another`, printed === fromMenu);

    // Not the sticker's link. A sticker on a door opens WhatsApp with
    // "Menu for <shop>, please." typed out, because there is no page in
    // front of the person holding the phone. On the menu page there is.
    const fromSticker = qrSvg(encodeQr(qrLinkFor(outlet, base)), {
      moduleSize: 6,
      quiet: 3,
      label: outlet.name,
    });
    check(`${outlet.code} code is not the door sticker's`, printed !== fromSticker);

    codes.set(outlet.code, printed);
  }

  // NO TWO KITCHENS SHARE A CODE. The one failure that cannot be noticed
  // from a single page, and the one that sends a customer to the wrong
  // kitchen's food.
  const distinct = new Set(codes.values()).size;
  check('no two kitchens print the same code', distinct === codes.size,
    `${distinct} distinct of ${codes.size}`);

  // A kitchen that is shut, or not a restaurant, has no menu page to point
  // at; its code must fall back to the short link rather than to nothing.
  const shut = repo.everyKitchen().find((o) => o.kind === 'restaurant' && o.active === 0);
  if (shut) {
    check(`${shut.code} is closed, so it has no menu address`,
      menuLinkFor(shut, base) === null, shut.name);
  }
}
