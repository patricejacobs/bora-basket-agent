/**
 * A kitchen with one heading has a menu, not a set of categories.
 *
 * REPORTED FROM A LIVE CHAT. The agent named "Main Dishes" to somebody asking
 * about Fatima's Kitchen and stopped there. It was doing as it was told: the
 * base handed it one heading and a note saying to show a few categories
 * rather than list everything, and the aisle reader handed back the single
 * line "1. Main Dishes" with instructions to send it and wait for a number.
 * All five of her dishes live under that one heading, so the customer was
 * shown a word, told to reply with a 1, and never shown the food.
 *
 * A list of one is not a choice. Where there is nothing to choose between,
 * the thing itself goes back.
 */

import * as repo from '../db/repo.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

export async function oneHeadingChecks(section: Section, check: Check): Promise<void> {
  section('A kitchen with one heading has a menu, not categories');
  {
    const { executeTool } = await import('../agent/tools.ts');

    const phone = '592checkoneheading';
    const ctx = { phone, outbound: [] as never[] };
    repo.chooseLanguage(phone, 'en');

    /* --- a shop whose whole menu sits under one heading --------------- */

    const shops = repo.listOutlets();

    // A KITCHEN OF ITS OWN, with one heading over two dishes and no hours
    // stated - which is Fatima's shape exactly, and is the only way to
    // measure this without the clock joining in. The first pass took the
    // first one-heading restaurant on the shelf, which was Mahaica Grill
    // House: shut at the hour the suite happened to run, so the check failed
    // on somebody's opening hours rather than on what it was measuring. That
    // is the same flake as the timed order that passed or failed by the time
    // of day, and it has no business here.
    repo.upsertOutlet({
      code: 'HEAD', name: 'One Heading Kitchen', kind: 'restaurant',
      cuisine: 'A check, not a kitchen', hours: '', accepting: 1,
      // A DOOR THE TARIFF CAN PLACE. Without one this fixture went on to
      // fail a later sweep - every kitchen a car can be sent to must sit
      // somewhere the tariff prices - which is the sweep doing its job on a
      // kitchen this file invented.
      pickupAddress: 'Beterverwagting',
    } as never);
    const kitchen = repo.getOutlet('HEAD')!;
    for (const [sku, name, price] of [
      ['HEAD-001', 'Check Cook-up', 2500],
      ['HEAD-003', 'Check Chowmein', 2600],
    ] as const) {
      repo.upsertProduct({
        sku, name, description: '', category: 'Main Dishes', unit: '',
        price, stock: 10, keywords: name.toLowerCase(), active: 1,
        outletId: kitchen.id,
      } as never);
    }

    const single = repo.listCategories(kitchen.id).length === 1 ? kitchen : null;
    const raw = executeTool('choose_outlet', { code: 'HEAD' }, ctx);
    const many = shops.find((o) => repo.listCategories(o.id).length > 1);

    if (single) {
      const heading = repo.listCategories(single.id)[0]!.category;
      const dishes = repo.productsInCategory(single.id, heading);

      const listed = JSON.parse(executeTool('list_categories', {}, ctx)) as {
        category?: string;
        lines?: string[];
        items?: { name: string }[];
      };

      // THE FAULT ITSELF: this used to be ["1. Main Dishes"].
      check('the aisles of a one-heading shop are the dishes themselves',
        listed.category === heading && (listed.items?.length ?? 0) === dishes.length,
        JSON.stringify(listed.lines ?? listed).slice(0, 120));

      check('and not a numbered list of one thing',
        !(listed.lines ?? []).some((l) => /^1\.\s/.test(l)),
        JSON.stringify(listed.lines ?? []).slice(0, 120));

      check('every dish under it is on the screen',
        dishes.every((d) => (listed.lines ?? []).some((l) => l.includes(d.name))),
        JSON.stringify(listed.lines ?? []).slice(0, 160));

      // And the note the shop hands over with the kitchen, which is what the
      // agent was obeying when it named the heading and waited.
      check('and choosing it says to send the dishes, not the heading',
        /nothing to choose between/.test((JSON.parse(raw) as { note?: string }).note ?? ''),
        raw.slice(0, 200));
    } else {
      check('the one-heading kitchen was built', false,
        String(repo.listCategories(kitchen.id).length));
    }

    /* --- AND A SHOP WITH REAL AISLES STILL GETS THEM ------------------ */

    // The other half of the fix, and the one that would cost more if it broke:
    // a grocery has eleven aisles and a customer needs the list of them.
    if (many) {
      const aisles = repo.listCategories(many.id);
      repo.setBrowsingOutlet(phone, many.id);
      const listed = JSON.parse(executeTool('list_categories', {}, ctx)) as {
        lines?: string[];
        categories?: { name: string }[];
      };
      check(`a shop with ${aisles.length} aisles still gets the numbered list`,
        (listed.categories?.length ?? 0) === aisles.length &&
          /^1\.\s/.test(listed.lines?.[0] ?? ''),
        JSON.stringify(listed.lines ?? []).slice(0, 120));

    } else {
      check('a many-aisle shop exists to measure', false, 'no outlet has more than one category');
    }

    /* --- AND THE BOUNDARY, on the same kitchen ------------------------ */

    // Proved by giving the one-heading kitchen a second heading and taking it
    // away again, rather than by reaching for another shop: `choose_outlet`
    // belongs to restaurants, and the only shop here with several headings is
    // the grocery, which that tool refuses — which is how this check first
    // failed, with no note to read at all.
    if (single) {
      repo.upsertProduct({
        sku: 'HEAD-002', name: 'Check Pudding', description: '', category: 'Puddings',
        unit: '', price: 500, stock: 10, keywords: 'check pudding', active: 1,
        outletId: single.id,
      } as never);

      const twoHeadings = repo.listCategories(single.id).length;
      const chosen = JSON.parse(executeTool('choose_outlet', { code: single.code }, ctx)) as {
        note?: string;
        menu_categories?: string[];
      };
      check(`with ${twoHeadings} headings the same kitchen is told to show a few categories`,
        twoHeadings === 2 && /Show a few categories/.test(chosen.note ?? ''),
        `${twoHeadings} — ${chosen.note ?? '(no note)'}`);

      const listed = JSON.parse(executeTool('list_categories', {}, ctx)) as { lines?: string[] };
      check('and its aisles are a numbered list again, not the dishes',
        /^1\.\s/.test(listed.lines?.[0] ?? ''), JSON.stringify(listed.lines ?? []).slice(0, 100));

      repo.upsertProduct({
        sku: 'HEAD-002', name: 'Check Pudding', description: '', category: 'Puddings',
        unit: '', price: 500, stock: 10, keywords: 'check pudding', active: 0,
        outletId: single.id,
      } as never);
      check('and the fixture is put back, leaving one heading',
        repo.listCategories(single.id).length === 1,
        String(repo.listCategories(single.id).length));
    }
  }
}
