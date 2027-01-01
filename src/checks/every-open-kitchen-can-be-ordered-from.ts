import { KITCHEN_SHELVES, kitchensPageHtml, menuPageHtml } from '../menu-page.ts';
import * as repo from '../db/repo.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

/**
 * EVERY KITCHEN THAT IS COOKING CAN BE ORDERED FROM.
 *
 * Written when Back Yard Barbecue & Grill was added, and deliberately not
 * written about Back Yard. A kitchen is registered by adding two sorts of
 * row to two CSVs, and the ways that goes wrong are the same every time:
 * the shop is on the card but its menu link is missing, the dishes import
 * under a shelf nobody reads, a price lands as zero. Checking the class
 * means the NEXT kitchen is checked before anybody notices it is broken.
 */
export function everyOpenKitchenCanBeOrderedFrom(section: Section, check: Check): void {
  section('Every open kitchen can be ordered from');

  // THE SHELVES MUST STAY DISTINCT under the matcher's own flattening, or
  // two spellings become two headings with one kitchen under each - the
  // exact failure the fixed list exists to prevent. The note on that
  // function asks for this check whenever a shelf is added; this is it,
  // standing for every shelf added after.
  const flat = (x: string): string =>
    x.toLowerCase().replace(/&/gu, 'and').replace(/[^a-z0-9]+/gu, '');
  const flattened = KITCHEN_SHELVES.map(flat);
  check('no two shelves collapse to the same heading',
    new Set(flattened).size === flattened.length, flattened.join(', '));

  // The page escapes its HTML, so "Back Yard Barbecue & Grill" is written
  // there with an &amp; in it. Compare like for like, or this check fails
  // on every shop with an ampersand in its name and says the card is
  // broken when it is not.
  const asWritten = (name: string): string =>
    name.replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;');

  const everyone = repo.everyKitchen();
  const card = kitchensPageHtml(everyone, 'https://example.test');
  const cooking = everyone.filter((o) => o.kind === 'restaurant' && o.active !== 0 && !o.comingSoon);
  check('there is at least one kitchen cooking, or the rest proves nothing',
    cooking.length > 0, `${cooking.length} open`);

  for (const kitchen of cooking) {
    const where = `${kitchen.code} ${kitchen.name}`;

    check(`${where} is named on the card`, card.includes(asWritten(kitchen.name)), where);
    check(`${where} has a link to its own menu`,
      card.includes(`/menu/${kitchen.code}`), where);

    // A CATEGORY THAT IS SET MUST MATCH A SHELF - a typo files a kitchen
    // under a heading of its own. An EMPTY one is not a fault: the page
    // puts an unfiled kitchen under "More kitchens" on purpose, so that a
    // shop nobody has got round to filing is still orderable. Checking
    // for a shelf regardless contradicted that, and failed on every
    // sample kitchen in the suite while the page was behaving correctly.
    const said = String(kitchen.category ?? '').trim();
    check(`${where}'s shelf is one that exists, if it has been given one`,
      said === '' || KITCHEN_SHELVES.some((s) => flat(s) === flat(said)),
      `category "${said}"`);

    const dishes = repo.outletMenu(kitchen.id).filter((p) => p.active !== 0);
    check(`${where} has dishes to order`, dishes.length > 0, `${dishes.length}`);
    check(`${where} has no dish priced at nothing`,
      dishes.every((d) => d.price > 0),
      dishes.filter((d) => !(d.price > 0)).map((d) => d.sku).join(', '));

    // THE PAGE A CUSTOMER ACTUALLY OPENS. Rendered for somebody who has
    // ordered before, because that is the one that carries the tick.
    const page = menuPageHtml(kitchen, '5920000000', 'https://example.test', true);
    // BY NAME, NOT BY COUNTING <li>. Counting them said "9 of 6" on a
    // kitchen whose page was perfectly correct - the page uses list items
    // for more than dishes. What matters is that a customer can see every
    // dish, which is what this asks.
    const onThePage = (text: string): boolean =>
      page.includes(text.replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;'));
    const missing = dishes.filter((d) => !d.soldOut && !onThePage(d.name));
    check(`${where} shows every dish it can sell`, missing.length === 0,
      missing.map((d) => d.sku).join(', '));
    check(`${where} has the send bar on its page`, page.includes('bar-in'), where);
    check(`${where} offers the usual address to somebody who has ordered`,
      page.includes('usual-wrap'), where);
    check(`${where} keeps the printed code off a phone screen`,
      page.includes('on-a-big-screen'), where);
  }

  // BACK YARD'S OWN FIGURES, read off the photographs of the menu in the
  // restaurant. Spot prices, so that a careless edit to the CSV is caught
  // rather than quietly charged to a customer.
  const backYard = repo.getOutlet('BY');
  if (backYard) {
    const priced = (sku: string): number => repo.getProductBySku(sku)?.price ?? -1;
    check('Back Yard has its whole menu', repo.outletMenu(backYard.id).length === 57,
      `${repo.outletMenu(backYard.id).length} dishes`);
    for (const [sku, name, want] of [
      ['BY-001', 'Honey Mustard Wings', 2200],
      ['BY-012', 'Grilled Salmon', 4500],
      ['BY-021', 'Bad-Ass Burger', 2400],
      ['BY-027', 'Seafood Platter (Large)', 11500],
      ['BY-044', 'Potato Chips', 800],
    ] as [string, string, number][]) {
      check(`${name} is ${want}`, priced(sku) === want, `${sku} is ${priced(sku)}`);
      check(`${sku} is still ${name}`, repo.getProductBySku(sku)?.name === name,
        String(repo.getProductBySku(sku)?.name));
    }
  }
}
