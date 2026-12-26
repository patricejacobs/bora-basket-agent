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
    const asService = (names: string[]): string[] =>
      names.filter((n) => namesOneService(n) !== null);

    const badVillages = asService(villages);
    check(`of ${villages.length} tariff villages, only ${badVillages.length} reads as a service`,
      badVillages.length <= 1, badVillages.slice(0, 5).join(' | '));

    const names = book.landmarkNames();
    const badNames = asService(names);
    // A landmark MAY legitimately name one — "Bourda Market" is a market and
    // "Kamboat Restaurant" is a restaurant — so this is held rather than
    // demanded at zero. The figure is what matters: it was 47 before the
    // three languages were added and must not grow because of them.
    check(`and of ${names.length} landmark names, ${badNames.length} do`,
      badNames.length <= 47, badNames.slice(0, 5).join(' | '));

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
