import { kitchensPageHtml, shelfFor, KITCHEN_SHELVES } from '../menu-page.ts';
import * as repo from '../db/repo.ts';
import type { Outlet } from '../db/repo.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

/**
 * EVERY KITCHEN ON ONE PAGE, UNDER ITS SHELF.
 *
 * With one kitchen a customer needs no page: the shop walks them straight in.
 * With eight, a flat list is a wall of names, and the person who wants roti
 * reads all eight to find it. So the kitchens stand under headings - and the
 * headings are a SHORT FIXED LIST, because two kitchens filed as "Roti &
 * Curry" and "roti and curry" are two headings with one kitchen each, which
 * reads worse than no headings at all.
 *
 * Two things here are not tidiness, they are the shape of the thing:
 *
 *   A CLOSED KITCHEN IS SHOWN, GREYED, WITH NO LINK. Somebody who knows the
 *   place and cannot find it concludes the shop does not carry it, and does
 *   not look again. Greyed out, they learn it exists and will be back. What
 *   is never shown is a link into a kitchen that cannot take the order.
 *
 *   A KITCHEN NOBODY HAS FILED STILL APPEARS. A blank shelf in the CSV is
 *   somebody forgetting a column, and a kitchen dropped off the page for that
 *   is a kitchen nobody can order from. It appears last, under a heading of
 *   its own, and it is orderable.
 *
 * The page is a pure function of the kitchens handed to it, so the fixtures
 * are built here in memory: the check means the same on an empty database as
 * on a full one, and leaves nothing behind on either. One kitchen does go
 * through the database, to prove the shelf survives being stored.
 */
export function kitchensOnOnePage(section: Section, check: Check): void {
  section('Every kitchen on one page, under its shelf');

  const base = 'https://example.test';
  const kitchen = (over: Partial<Outlet>): Outlet =>
    ({
      id: 0,
      code: 'ZZK',
      name: 'Check Kitchen',
      kind: 'restaurant',
      cuisine: 'Dishes',
      category: '',
      hours: '',
      prepMinutes: 20,
      minOrder: 0,
      deliveryFee: null,
      pickupAddress: 'Lot 1 Check Street, Georgetown',
      pickupLat: null,
      pickupLng: null,
      whatsapp: '5920000000',
      accepting: 1,
      active: 1,
      ...over,
    }) as Outlet;

  // ONE FIXTURE PER SHELF, BUILT FROM THE LIST ITSELF.
  //
  // These were written out by hand, one kitchen per shelf, and a sixth
  // shelf - Barbecue and grill, added for Back Yard - broke two checks
  // here that had nothing wrong with them: the list had grown and the
  // fixtures had not. Built from KITCHEN_SHELVES, the seventh shelf
  // arrives already covered.
  //
  // ZZK1 keeps its own line because checks further down name it.
  const mine = [
    kitchen({ code: 'ZZK1', name: 'Check Home Pot', category: 'Guyanese home cooking' }),
    ...KITCHEN_SHELVES.filter((shelf) => shelf !== 'Guyanese home cooking').map((shelf, i) =>
      kitchen({ code: `ZZS${i + 1}`, name: `Check ${shelf} Kitchen`, category: shelf }),
    ),
    kitchen({ code: 'ZZK6', name: 'Check Shut Kitchen', category: 'Roti and curry', active: 0 }),
    kitchen({ code: 'ZZK7', name: 'Check Unfiled Kitchen', category: '' }),
  ];
  const html = kitchensPageHtml(mine, base);

  check('every shelf in the list has its heading on the page',
    KITCHEN_SHELVES.every((s) => html.includes(`<h2>${s}</h2>`)),
    KITCHEN_SHELVES.filter((s) => !html.includes(`<h2>${s}</h2>`)).join(', ') || 'every shelf');

  check('the shelves run in the order the list sets, not alphabetically',
    KITCHEN_SHELVES.map((s) => html.indexOf(`<h2>${s}</h2>`))
      .every((at, i, all) => at >= 0 && (i === 0 || at > (all[i - 1] ?? -1))),
    'a customer who learns where roti sits must find it there next time');

  check('every kitchen reaches the page, open or closed',
    mine.every((o) => html.includes(o.name)),
    mine.filter((o) => !html.includes(o.name)).map((o) => o.code).join(', ') || 'every one');

  const around = (name: string): string => {
    const at = html.indexOf(name);
    return at < 0 ? '' : html.slice(Math.max(0, at - 250), at + 350);
  };

  const shut = around('Check Shut Kitchen');
  check('a closed kitchen is shown, greyed, and says why',
    shut.includes('class="k off"') && shut.includes('Not taking orders'),
    'hidden, a customer who knows the place concludes the shop never carried it');
  check('a closed kitchen carries NO link to a menu it cannot serve',
    !shut.includes(`${base}/menu/ZZK6`) && shut.includes('Closed'),
    'a link into a kitchen that cannot cook wastes the whole journey');

  check('every open kitchen links to its own menu',
    mine.filter((o) => o.active).every((o) => html.includes(`href="${base}/menu/${o.code}"`)),
    mine
      .filter((o) => o.active && !html.includes(`href="${base}/menu/${o.code}"`))
      .map((o) => o.code)
      .join(', ') || 'all six');

  check('a kitchen nobody filed still appears, and is still orderable',
    html.includes('Check Unfiled Kitchen') && html.includes(`href="${base}/menu/ZZK7"`),
    'a blank column is somebody forgetting, not a kitchen that should vanish');
  check('an unfiled kitchen stands under a heading of its own',
    shelfFor({ category: '' }) !== '' && html.includes(`<h2>${shelfFor({ category: '' })}</h2>`),
    'under no heading it reads as belonging to the shelf above it');
  check('the unfiled heading comes LAST, after every real shelf',
    html.indexOf(`<h2>${shelfFor({ category: '' })}</h2>`) >
      Math.max(...KITCHEN_SHELVES.map((s) => html.indexOf(`<h2>${s}</h2>`))),
    'the kitchens somebody filed are the ones a customer should read first');

  check('"Roti & Curry" and "roti and curry" are ONE shelf, not two',
    shelfFor({ category: 'Roti & Curry' }) === shelfFor({ category: 'roti and curry' }),
    'two spellings would make two headings with one kitchen under each');
  check('a shelf spelled loosely still lands on the list exactly',
    shelfFor({ category: 'chinese & chow mein' }) === 'Chinese and chowmein',
    shelfFor({ category: 'chinese & chow mein' }));

  const justOne = kitchensPageHtml([mine[0] as Outlet], base);
  check('a shelf with nobody on it gets no heading',
    justOne.includes('<h2>Guyanese home cooking</h2>') &&
      !justOne.includes('<h2>Bakery and sweets</h2>'),
    'four empty headings tell a customer the shop is emptier than it is');

  const echoes = kitchensPageHtml(
    [kitchen({
      code: 'ZZK1',
      name: 'Check Home Pot',
      category: 'Guyanese home cooking',
      cuisine: 'Guyanese home cooking: soups, stews and cook-up',
    })],
    base,
  );
  check('a description that repeats its own heading loses the repeat',
    echoes.includes('Soups, stews and cook-up') && !echoes.includes('cooking: soups'),
    'the words after the colon are the part worth reading');
  const onlyEcho = kitchensPageHtml(
    [kitchen({ code: 'ZZK1', category: 'Roti and curry', cuisine: 'Roti and curry' })],
    base,
  );
  check('a description that is ONLY its heading is dropped, not left blank',
    !onlyEcho.includes('<div class="says">Roti and curry</div>'),
    'an empty line under the name reads like something failed to load');

  check('the page stands up with no public address configured',
    kitchensPageHtml(mine, '').includes('<h1>Next Minute Delivery</h1>'),
    'a missing setting must not take the page down');

  const nasty = kitchensPageHtml(
    [kitchen({ code: 'ZZK8', name: 'Check <script>alert(1)</script> & Sons' })],
    base,
  );
  check('a name with angle brackets is printed, not run',
    nasty.includes('&lt;script&gt;') && !nasty.includes('<script>alert'),
    'a kitchen gives the shop its own name, and nobody checks it by hand');
  check('an ampersand in a name survives as an ampersand',
    nasty.includes('&amp; Sons'),
    'A Taste of Guyana Roti Shop & Bakery is a real name on the base');

  // The shelf has to survive being stored, not just being passed around.
  repo.upsertOutlet({
    code: 'ZZSHELF',
    name: 'Check Shelf Storage',
    kind: 'restaurant',
    cuisine: 'Dishes',
    category: 'Bakery and sweets',
    // A STORED fixture is swept by every check that walks the kitchens -
    // the tariff one among them - so its address has to be a place the
    // tariff can actually price a car to. The in-memory fixtures above are
    // handed straight to the page and never seen by anything else, which is
    // why they can carry a made-up street.
    pickupAddress: 'Georgetown',
    whatsapp: '5920000000',
    active: 1,
  });
  const back = repo.everyKitchen().find((o) => o.code === 'ZZSHELF');
  check('a shelf filed in the CSV survives the database',
    back?.category === 'Bakery and sweets',
    back?.category ?? '(the kitchen did not come back)');

  repo.upsertOutlet({
    code: 'ZZSHUT',
    name: 'Check Stored Shut Kitchen',
    kind: 'restaurant',
    cuisine: 'Dishes',
    category: 'Roti and curry',
    pickupAddress: 'Georgetown',
    whatsapp: '5920000000',
    active: 0,
  });
  check('a closed kitchen reaches the page, which listOutlets would have hidden',
    repo.everyKitchen().some((o) => o.code === 'ZZSHUT') &&
      !repo.listOutlets('restaurant').some((o) => o.code === 'ZZSHUT'),
    'the chat must never offer a closed kitchen; the page must still show it');

  // THE LINK SITS UNDER THE KITCHEN; THE STATUS STAYS IN THE CORNER.
  check('an open kitchen carries its link UNDER its description',
    html.includes('class="k down"'),
    'beside a name that wraps, the only way into a kitchen is a small target');
  // Read the row's OWN opening tag rather than a window of text around the
  // name: three kitchens on one shelf sit close enough that a window spans
  // two of them, and a check that reads its neighbour proves nothing.
  const rowClass = (name: string): string => {
    const at = html.indexOf(`>${name}<`);
    if (at < 0) return '(not on the page)';
    const opens = html.lastIndexOf('<div class="k', at);
    return html.slice(opens, html.indexOf('>', opens) + 1);
  };
  check('and a status is NOT drawn like a full-width button',
    !rowClass('Check Shut Kitchen').includes('down') &&
      rowClass('Check Shut Kitchen').includes('off'),
    rowClass('Check Shut Kitchen'));
  check('every open kitchen gets the link underneath, not just the first',
    mine.filter((o) => o.active).every((o) => rowClass(o.name).includes('down')),
    mine.filter((o) => o.active && !rowClass(o.name).includes('down')).map((o) => o.code).join(', ') || 'all six');
  check('the link is given room to be at least a finger wide',
    kitchensPageHtml(mine, base).includes('.k.down .go { display:inline-block; padding:'),
    'moving a pill without enlarging it would have won nothing');

  // A kitchen left on the base is swept by every check that runs after this
  // one - told it has not written in, counted among the shop's kitchens,
  // asked for an address a tariff can price. Three real failures came from
  // exactly that, so the two that were stored are taken away again.
  repo.deleteOutletByCode('ZZSHELF');
  repo.deleteOutletByCode('ZZSHUT');
}
