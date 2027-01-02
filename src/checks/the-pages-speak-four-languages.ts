/**
 * The menu pages answer in the customer's language.
 *
 * The chat has answered in four languages from the start. The pages were
 * English whoever opened them, so a Spanish speaker was answered in Spanish
 * right up to the moment they tapped the menu, and then handed a page they
 * could not read. Patrice: make the menu pages answer in all four.
 *
 * WHAT IS TRANSLATED IS THE SHOP'S OWN FURNITURE - the buttons, the
 * headings, the instructions, the shelves the shop files kitchens under.
 * WHAT IS NOT is the kitchen's own words: its name, how it describes
 * itself, its dishes and their descriptions. Translating those is putting
 * words in somebody's mouth, and it is the same rule the chat's kitchen
 * lines are held to.
 */
import { menuPageHtml, kitchensPageHtml } from '../menu-page.ts';
import { inLanguage } from '../outlet-qr.ts';
import { LANGUAGES, type Language } from '../language.ts';
import * as repo from '../db/repo.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

export function thePagesSpeakFourLanguages(section: Section, check: Check): void {
  section('The menu pages answer in four languages');

  const base = 'https://example.test';
  const code = 'ZL1';
  repo.upsertOutlet({
    code,
    name: "Zelda's Pot",
    kind: 'restaurant',
    cuisine: 'Cook-up and pepperpot',
    category: 'Guyanese home cooking',
    hours: '24 hours',
    prepMinutes: 20,
    pickupAddress: 'Kitty, Georgetown',
    whatsapp: '5920000000',
    active: 1,
  });
  const outlet = repo.listOutlets().find((o) => o.code === code);
  check('there is a kitchen to render', outlet !== undefined);
  if (!outlet) return;

  const pages = new Map<Language, string>();
  for (const lang of LANGUAGES as readonly Language[]) {
    pages.set(lang, menuPageHtml(outlet, '5920000000', base, true, lang));
  }

  // FOUR DIFFERENT PAGES, NOT ONE PAGE FOUR TIMES. The cheapest way to get
  // this wrong is to thread a language through and never read it.
  for (const lang of ['es', 'pt', 'zh'] as Language[]) {
    check(`the ${lang} menu is not the English one`,
      pages.get(lang) !== pages.get('en'), 'the language was threaded but never read');
  }

  // THE SHOP'S FURNITURE TURNS OVER.
  const es = pages.get('es') ?? '';
  const pt = pages.get('pt') ?? '';
  const zh = pages.get('zh') ?? '';
  check('the order button is Spanish on the Spanish page',
    es.includes('Pedir por WhatsApp') && !es.includes('Order on WhatsApp'), 'button');
  check('and Portuguese on the Portuguese one',
    pt.includes('Pedir pelo WhatsApp'), 'button');
  check('and Chinese on the Chinese one',
    zh.includes('\u5728 WhatsApp \u4e0b\u5355'), 'button');
  check('the usual-address tick is asked in Spanish',
    es.includes('Entregar en mi direcci\u00f3n de siempre'), 'tick');
  check('the way back to all kitchens is too',
    es.includes('Todas las cocinas'), 'way back');

  // AND THE KITCHEN'S OWN WORDS DO NOT.
  for (const [lang, page] of pages) {
    check(`${lang} keeps the kitchen's name as written`,
      page.includes("Zelda&#39;s Pot") || page.includes("Zelda's Pot"),
      'a kitchen renamed by a translator is a kitchen nobody can ask for');
    check(`${lang} keeps how the kitchen describes itself`,
      page.includes('Cook-up and pepperpot'),
      'the shop describes itself; that is not ours to reword');
  }

  // THE LINK CARRIES THE LANGUAGE, AND ENGLISH CARRIES NOTHING.
  const plain = `${base}/menu/${code}`;
  check('an English link is the bare address',
    inLanguage(plain, 'en') === plain, inLanguage(plain, 'en'));
  check('a Spanish one says so', inLanguage(plain, 'es') === `${plain}?l=es`,
    inLanguage(plain, 'es'));
  check('and it joins a question mark that is already there',
    inLanguage(`${plain}?again=1`, 'pt') === `${plain}?again=1&l=pt`,
    inLanguage(`${plain}?again=1`, 'pt'));
  check('the link carries a language and nothing else',
    !/name|phone|addr|\d{7}/iu.test(inLanguage(plain, 'es').slice(plain.length)),
    'a forwarded link must tell a stranger nothing about who was sent it');

  // THE ROW THAT LETS A PRINTED STICKER BE READ.
  //
  // A code on a counter carries no language. Without this row somebody who
  // scanned one would be stuck on an English page with no way off it.
  check('every page offers the four languages', [...pages.values()].every((p) =>
    p.includes('English') && p.includes('Espa\u00f1ol') &&
    p.includes('Portugu\u00eas') && p.includes('\u4e2d\u6587')), 'the switcher');
  check('each language is named in its own language',
    es.includes('Espa\u00f1ol') && zh.includes('\u4e2d\u6587'),
    'the reader who needs the row cannot read the page it is on');
  check('the one being read is not a link to itself',
    es.includes('<strong>Espa\u00f1ol</strong>'), 'marked, not offered');
  check('the row does not print',
    [...pages.values()].every((p) => /@media print \{ \.tongues \{ display:none; \} \}/u.test(p)),
    'a sheet of paper has one language, the one it was printed in');

  // THE ALL-KITCHENS PAGE, SAME RULES.
  //
  // With a shut kitchen of its own rather than whichever happens to be
  // closed in the base today: the first go at this passed or failed by the
  // hour, which is no check at all.
  const shutCode = 'ZL2';
  repo.upsertOutlet({
    code: shutCode,
    name: 'Zenith Grill',
    kind: 'restaurant',
    cuisine: 'Grilled chicken',
    category: 'Barbecue and grill',
    hours: '',
    prepMinutes: 20,
    pickupAddress: 'Kitty, Georgetown',
    whatsapp: '5920000000',
    // COMING SOON RATHER THAN OUT OF HOURS. A kitchen that is shut because
    // of the clock is open again four hours later, and a check that passes
    // or fails by the hour is no check at all.
    comingSoon: 1,
    active: 1,
  });
  const all = new Map<Language, string>();
  for (const lang of LANGUAGES as readonly Language[]) {
    all.set(lang, kitchensPageHtml(repo.everyKitchen(), base, lang));
  }
  check('the all-kitchens page turns over too',
    (all.get('es') ?? '').includes('Cocinas que reparten hoy'), 'heading');
  check('its shelves are translated',
    (all.get('es') ?? '').includes('Cocina casera guyanesa'), 'shelf');
  check('its view-menu link is translated',
    (all.get('pt') ?? '').includes('Ver o cardápio'), 'link');
  check('a kitchen not yet cooking is marked in the reader\u2019s language',
    (all.get('es') ?? '').includes('Muy pronto') &&
      (all.get('pt') ?? '').includes('Em breve') &&
      (all.get('zh') ?? '').includes('\u5373\u5c06\u5f00\u4e1a'),
    (all.get('es') ?? '').match(/class="shut">[^<]*/u)?.[0] ?? '(nothing marked)');
  check('and the kitchens keep their own names there as well',
    (all.get('zh') ?? '').includes("Zelda"), 'a kitchen renamed cannot be asked for');

  // A DISH DESCRIBED IN THE READER'S LANGUAGE.
  //
  // The line that actually tells somebody what they are eating is the
  // kitchen's own words, and it was English to everybody. Translated once,
  // stored in the menu sheet, and the English stands wherever there is
  // none - a kitchen is not asked to write its menu four times.
  repo.upsertProduct({
    sku: 'ZL1-001',
    name: 'Zelda Cook-up',
    description: 'Does not include roti',
    descriptionEs: 'No incluye roti',
    descriptionPt: 'N\u00e3o inclui roti',
    descriptionZh: '\u4e0d\u542b roti',
    category: 'Main Dishes',
    unit: '',
    price: 2500,
    stock: 0,
    active: 1,
    keywords: '',
    outletId: outlet.id,
  });
  // One with no translations at all, which is the ordinary case.
  repo.upsertProduct({
    sku: 'ZL1-002',
    name: 'Zelda Pepperpot',
    description: 'Served with plait bread',
    category: 'Main Dishes',
    unit: '',
    price: 3000,
    stock: 0,
    active: 1,
    keywords: '',
    outletId: outlet.id,
  });
  const dishes = repo.outletMenu(outlet.id);
  const one = dishes.find((d) => d.sku === 'ZL1-001');
  const none = dishes.find((d) => d.sku === 'ZL1-002');
  check('a translated description is read in the reader\u2019s language',
    one !== undefined && repo.describedIn(one, 'es') === 'No incluye roti' &&
      repo.describedIn(one, 'zh') === '\u4e0d\u542b roti',
    one ? repo.describedIn(one, 'es') : 'no dish');
  check('and the English stands where there is no translation',
    none !== undefined && repo.describedIn(none, 'es') === 'Served with plait bread' &&
      repo.describedIn(none, 'zh') === 'Served with plait bread',
    none ? repo.describedIn(none, 'es') : 'no dish');

  // A BLANK MUST NOT WIPE ONE THAT IS THERE. A kitchen editing a price from
  // its phone sends no translations, and an import that took that blank
  // literally would clear work somebody had read and approved.
  repo.upsertProduct({
    sku: 'ZL1-001',
    name: 'Zelda Cook-up',
    description: 'Does not include roti',
    category: 'Main Dishes',
    unit: '',
    price: 2600,
    stock: 0,
    active: 1,
    keywords: '',
    outletId: outlet.id,
  });
  const after = repo.outletMenu(outlet.id).find((d) => d.sku === 'ZL1-001');
  check('a later edit that carries none does not wipe them',
    after !== undefined && repo.describedIn(after, 'es') === 'No incluye roti',
    after ? repo.describedIn(after, 'es') : 'no dish');
  check('while the edit itself lands', after?.price === 2600, String(after?.price));

  // AND THE DISH'S NAME IS NEVER TRANSLATED. It is what the customer types
  // to order, what the base matches on, and what goes on the job card.
  const esPage = menuPageHtml(outlet, '5920000000', base, true, 'es');
  check('the page shows the Spanish description',
    esPage.includes('No incluye roti'), 'description');
  check('and the dish name exactly as the kitchen wrote it',
    esPage.includes('Zelda Cook-up'), 'a renamed dish cannot be ordered');

  repo.deleteOutletByCode(shutCode);
  repo.deleteOutletByCode(code);
}
