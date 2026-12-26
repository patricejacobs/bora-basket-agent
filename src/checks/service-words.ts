/**
 * The words that name a service, in all four languages the shop speaks.
 *
 * In its own file for the reason `src/checks/patron-taxi.ts` gives at length:
 * `src/smoke.ts` is at the type checker's control-flow limit, and `section`
 * and `check` are passed in so there is one tally and not two.
 *
 * WHAT WAS MEASURED BEFORE THIS. The reader knew English only. A Spanish or
 * Portuguese speaker who wrote what they wanted got the numbered menu instead
 * of the thing they asked for, and the near-miss was the unkindest part:
 * "taxi" worked and "táxi" did not, so an accent was the difference between
 * being understood and being handed a list. Chinese had no chance at all.
 *
 * THE TRAP THIS FILE EXISTS TO HOLD SHUT is the one the English words already
 * had to dodge: this shop sells carrots, and "car" sits inside the word. The
 * Spanish and Portuguese "carro" sits inside it too. Every name in the books —
 * 440 villages, 1,229 landmarks, every product and dish — is swept through the
 * reader below, and the figures are held, so a widening of the vocabulary
 * cannot quietly start reading somebody's address as a request for a ride.
 */

import * as repo from '../db/repo.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

export async function serviceWordChecks(section: Section, check: Check): Promise<void> {
  section('A service asked for in Spanish, Portuguese or Chinese');
  {
    const { namesOneService } = await import('../services.ts');
    const { withoutNamedPlaces, placeNamedAlone } = await import('../taxi-ends.ts');
    const { t } = await import('../language.ts');
    const { tariff } = await import('../zones.ts');
    const book = await import('../landmark-memory.ts');

    /* --- the words themselves ----------------------------------------- */

    const said: [string, string, string | null][] = [
      ['es', 'necesito un taxi', 'taxi'],
      ['es', 'quiero un coche', 'taxi'],
      ['es', 'un carro por favor', 'taxi'],
      ['pt', 'preciso de um táxi', 'taxi'],
      ['pt', 'quero um carro', 'taxi'],
      ['pt', 'uma carona', 'taxi'],
      ['zh', '我需要出租车', 'taxi'],
      ['zh', '叫车', 'taxi'],
      ['es', 'quiero hacer compras', 'grocery'],
      ['es', 'al supermercado', 'grocery'],
      ['pt', 'mercearia', 'grocery'],
      ['zh', '我要去超市', 'grocery'],
      ['zh', '买菜', 'grocery'],
      ['es', 'quiero comida', 'restaurant'],
      ['es', 'el almuerzo', 'restaurant'],
      ['pt', 'quero almoço', 'restaurant'],
      ['pt', 'um restaurante', 'restaurant'],
      ['zh', '我想吃饭', 'restaurant'],
      ['zh', '外卖', 'restaurant'],
      ['es', 'enviar un paquete', 'parcel'],
      ['es', 'una encomienda', 'parcel'],
      ['pt', 'uma encomenda', 'parcel'],
      ['zh', '寄快递', 'parcel'],
      ['es', 'necesito ayuda', 'other'],
      ['pt', 'preciso de ajuda', 'other'],
      ['zh', '我需要帮助', 'other'],
    ];

    let wrong = 0;
    const misread: string[] = [];
    for (const [lang, words, want] of said) {
      const got = namesOneService(words);
      if (got !== want) {
        wrong += 1;
        misread.push(`${lang} "${words}" -> ${got ?? 'menu'}, wanted ${want}`);
      }
    }
    check(`all ${said.length} ways of asking in the other three languages are read`,
      wrong === 0, misread.slice(0, 4).join(' | '));

    // THE ACCENT WAS THE WHOLE COMPLAINT. "taxi" and "táxi" are the same
    // request and were not the same word.
    check('and an accent is not the difference between being understood and not',
      namesOneService('táxi') === namesOneService('taxi'),
      `${namesOneService('táxi')} vs ${namesOneService('taxi')}`);

    // A WORD BOUNDARY CANNOT HOLD CHINESE. `\b` is defined against `\w`,
    // which is ASCII, so `/\b出租车\b/` matches nothing and says nothing
    // about it. Written beside the English words it would have looked
    // right and done nothing at all.
    check('Chinese is read even though a word boundary cannot hold it',
      namesOneService('出租车') === 'taxi' && namesOneService('包裹') === 'parcel',
      `${namesOneService('出租车')} / ${namesOneService('包裹')}`);

    /* --- and the carrot, in three languages --------------------------- */

    for (const [words, why] of [
      ['carrots', 'car sits inside it'],
      ['I want carrots', 'and inside a sentence'],
      ['a bag of carrots and potatoes', 'and a shopping list'],
      ['Carrot Cake', 'and a cake'],
      ['quiero zanahorias', 'the Spanish for them names nothing'],
    ] as [string, string][]) {
      check(`"${words}" is not a request for a car — ${why}`,
        namesOneService(words) === null, String(namesOneService(words)));
    }

    /* --- NOTHING IN THE BOOKS MAY READ AS A SERVICE ------------------- */

    // Held at the figures measured before the three languages went in. Each
    // one is a real name a customer may type as their very first message,
    // and a village read as a service starts the wrong job silently.
    const villages = tariff().map((z: { place: string }) => z.place);

    // THE PATH A MESSAGE ACTUALLY TAKES, which is not the reader on its own.
    // `withoutNamedPlaces` runs first and takes the named places out, and
    // measuring the reader alone overstated the fault by every name that
    // stands where a trip end stands. This is what the conversation does.
    const read = (words: string): string | null => namesOneService(withoutNamedPlaces(words));
    const asService = (names: string[]): string[] => names.filter((n) => read(n) !== null);

    const badVillages = asService(villages);
    check(`not one of the ${villages.length} tariff villages reads as a service`,
      badVillages.length === 0, badVillages.slice(0, 5).join(' | '));

    const names = book.landmarkNames();
    const badNames = asService(names);
    // WAS 47 OF THEM, AND IS NONE. "Bourda Market" names a market and
    // "Kamboat Restaurant" names a restaurant, and neither is a customer
    // asking to go shopping or to order lunch — they are somebody naming
    // where they are, most often so a car can come and get them. "E and M
    // Car Wash" was opening the taxi service for the same reason in reverse.
    check(`nor any of the ${names.length} landmark names — it was 47 of them`,
      badNames.length === 0, badNames.slice(0, 5).join(' | '));

    /* --- and the name goes back to them -------------------------------- */

    // The menu is the honest answer to a bare place name. Sending nothing BUT
    // the menu is not: it reads as a shop that did not look at the message.
    for (const words of ['bourda market', 'Bourda Market', 'E and M Car Wash', 'Diamond']) {
      check(`"${words}" is read back as a place`,
        placeNamedAlone(words) === words, String(placeNamedAlone(words)));
    }
    for (const words of ['taxi to Bourda Market', 'hello', 'carrots', 'parcel',
      'I need a car from Regent Street to Timehri']) {
      check(`"${words}" is not read back as a place`,
        placeNamedAlone(words) === null, String(placeNamedAlone(words)));
    }
    check('and a named place still leaves the service unchosen',
      read('Bourda Market') === null && read('kamboat restaurant') === null);
    check('while the same name with a service word beside it chooses one',
      read('taxi to Bourda Market') === 'taxi' && read('Bourda Market taxi') === 'taxi' &&
      read('lunch from kamboat restaurant') === 'restaurant',
      `${read('taxi to Bourda Market')} / ${read('Bourda Market taxi')} / ${read('lunch from kamboat restaurant')}`);

    // THE BARE WORD THAT BROKE THIS ONCE BEFORE. A single word is never
    // taken for a name, which is what keeps "parcel" opening the parcel
    // service after the reader's fallback resolves it to somewhere.
    check('a bare service word is still a service and not a place',
      read('parcel') === 'parcel' && read('market') === 'grocery' &&
      read('restaurant') === 'restaurant' && read('taxi') === 'taxi',
      `${read('parcel')} / ${read('market')} / ${read('restaurant')} / ${read('taxi')}`);

    // The read-back is a sentence the customer reads, so it exists in all
    // four languages — the gaps test covers the key, this covers the name.
    for (const lang of ['en', 'es', 'pt', 'zh'] as const) {
      const line = t('named_a_place', lang, { place: 'Bourda Market' });
      check(`the read-back names the place in ${lang}`,
        line.includes('Bourda Market') && !line.includes('{place}'), line);
    }

    const products: string[] = [];
    const categories = new Set<string>();
    for (const o of repo.listOutlets()) {
      for (const { category } of repo.listCategories(o.id)) {
        categories.add(category);
        for (const p of repo.productsInCategory(o.id, category)) products.push(p.name);
      }
    }
    const badProducts = asService(products);
    check(`not one of the ${products.length} products and dishes reads as a service`,
      badProducts.length === 0, badProducts.slice(0, 5).join(' | '));

    const badCategories = asService([...categories]);
    check(`nor any of the ${categories.size} aisle and menu headings`,
      badCategories.length === 0, badCategories.join(' | '));
  }
}
