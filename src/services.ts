/**
 * The service menu every conversation opens with.
 *
 * Handled here rather than by the model, deliberately. The greeting and the four
 * options are fixed text, and a fixed message does not need a language model: it
 * arrives instantly, costs nothing, and reads identically to every customer
 * every time. A model asked to "always open with the menu" will one day open
 * with something else.
 *
 * Numbered rather than tappable because WhatsApp reply buttons stop at three and
 * there are four services. A numbered list also works in the simulator, in a
 * quoted reply, and for the customer who would rather type.
 */
import { config, money } from './config.ts';
import { spokenName } from './spoken-name.ts';
import { t, isLanguage, type Language } from './language.ts';
import * as repo from './db/repo.ts';
import type { Outlet } from './db/repo.ts';
import { hoursStatus } from './hours.ts';
import { plain } from './zones.ts';
import { shortName, inLanguage } from './outlet-qr.ts';
import type { OutboundMessage } from './channels/types.ts';
import { MENU_PATH } from './menu-path.ts';

export const SERVICES = ['taxi', 'grocery', 'restaurant', 'parcel', 'other'] as const;
export type Service = (typeof SERVICES)[number];

/**
 * CHINESE CANNOT USE A WORD BOUNDARY, and the failure is silent.
 *
 * `\b` in JavaScript is defined against `\w`, which is ASCII letters, digits
 * and underscore. A Chinese character is none of those, so between two of
 * them there is no boundary at all: `/\b出租车\b/` matches nothing, ever, and
 * it does not complain — it simply never fires. Written inside the same
 * bracket as the English words it would have looked right and done nothing.
 *
 * So the Chinese terms are a second alternative outside the bounded group.
 * They need no boundary of their own: Chinese is written without spaces, and
 * 出租车 appearing inside a longer phrase IS the word, not a fragment of
 * another one.
 */
const CHINESE = {
  taxi: /出租车|出租車|的士|打车|打車|叫车|叫車|计程车|計程車/,
  grocery: /超市|杂货|雜貨|买菜|買菜|购物|購物|菜市场|菜市場/,
  restaurant: /餐厅|餐廳|饭店|飯店|餐馆|餐館|外卖|外賣|吃饭|吃飯|午餐|晚餐|点餐|點餐/,
  parcel: /包裹|快递|快遞|寄件|寄送|邮寄|郵寄/,
  other: /其他|其它|帮助|幫助|投诉|投訴|经理|經理|问题|問題/,
} as const;

/** One pattern that matches the bounded words OR the Chinese ones. */
const cjk = (words: RegExp, chinese: RegExp): RegExp =>
  new RegExp(`${words.source}|${chinese.source}`, 'i');

type Definition = {
  number: number;
  /** A key, not the words: the words depend on who is reading. */
  labelKey: string;
  /** Words a customer might type instead of the number. */
  spoken: RegExp;
  /** The line that opens that service, once chosen. */
  /** A key: what the customer reads depends on their language. */
  openingKey: string;
};

export const SERVICE_MENU: Record<Service, Definition> = {
  taxi: {
    number: 1,
    labelKey: 'service_taxi',
    // Word boundaries matter more here than anywhere else in this list: this
    // shop sells carrots, and "car" sits inside the word. Without them a
    // customer typing a shopping list would be offered a ride. The Spanish
    // and Portuguese "carro" is the same trap from the other end — it sits
    // inside "carrots" too, and the boundary is what keeps a bag of carrots
    // from being read as a request for a car.
    //
    // "Drop" and "pick up" are deliberately absent: they belong to a parcel,
    // and a customer saying "pick up something from the shop" means a parcel
    // every time. A taxi is asked for by naming the car or the ride.
    //
    // "Auto" is left out on purpose: measured against the landmark book it
    // read car washes and spares shops as somebody wanting a ride.
    spoken: cjk(
      /\b(taxi|t[áa]xi|cab|car|ride|hire\s*car|carry\s*me|take\s*me|coche|carro|carona)\b/i,
      CHINESE.taxi,
    ),
    openingKey: 'opening_taxi',
  },
  grocery: {
    number: 2,
    labelKey: 'service_grocery',
    spoken: cjk(
      /\b(grocer(y|ies)|shopping|shop|market|food\s*shop|supermarket|provisions?|supermercado|mercado|mercearia|compras|abarrotes|v[íi]veres|comestibles|mantimentos)\b/i,
      CHINESE.grocery,
    ),
    openingKey: 'opening_grocery',
  },
  restaurant: {
    number: 3,
    labelKey: 'service_restaurant',
    spoken: cjk(
      /\b(restaurante?|takeaway|take\s*out|fast\s*food|cooked|hot\s*food|lunch|dinner|meal|eat|comida|almuerzo|almo[çc]o|cena|jantar|comer|refei[çc][ãa]o)\b/i,
      CHINESE.restaurant,
    ),
    // Unused: serviceOpening renders the live kitchen list for this one.
    openingKey: 'opening_restaurant',
  },
  parcel: {
    number: 4,
    labelKey: 'service_parcel',
    // THE LONGER PHRASE FIRST, because a choice has to be the WHOLE of what
    // was said and JS alternation takes the first branch that matches, not
    // the longest. Measured: "Parcel to send, please." - which is the exact
    // message the shop's own /r/PARCEL sticker writes - matched only the
    // word "parcel", so the match was shorter than the sentence, no service
    // was chosen, and a customer who scanned a parcel code was shown the
    // four-service menu and asked what they wanted.
    spoken: cjk(
      /\b((parcel|package|something|(?:a\s*)?thing)\s*(i\s*want\s*)?to\s*send|parcel|package|courier|delivery\s*only|send\s*(something|a\s*thing)|drop\s*off|pick\s*up\s*something|paquete|encomienda|encomenda|env[íi]o|enviar|remessa|mensajer[íi]a)\b/i,
      CHINESE.parcel,
    ),
    openingKey: 'opening_parcel',
  },
  other: {
    number: 5,
    labelKey: 'service_other',
    spoken: cjk(
      /\b(other|something\s*else|help|complain|complaint|speak\s*to|talk\s*to|manager|staff|problem|otra?|outra?|ayuda|ajuda|queja|reclama[çc][ãa]o|problema|gerente|hablar\s*con|falar\s*com)\b/i,
      CHINESE.other,
    ),
    openingKey: 'opening_other',
  },
};

const ORDERED = SERVICES.map((key) => ({ key, ...SERVICE_MENU[key] })).sort(
  (a, b) => a.number - b.number,
);

/**
 * The opening message: a welcome, then the numbered services.
 *
 * A returning customer is named, because being recognised is the whole value of
 * a shop knowing your number — but they still get the menu, since the service
 * they want today is not the one they wanted last week.
 */
/**
 * The language to write to this customer in.
 *
 * English unless they have shown us otherwise. Never inferred from a phone's
 * country code: a Guyanese number is no evidence of a language in a country
 * that speaks nine.
 */
export function languageFor(phone: string): Language {
  const stored = repo.customerLanguage(phone);
  return isLanguage(stored) ? stored : 'en';
}

export function welcomeMessage(phone: string): string {
  const customer = repo.getCustomer(phone);
  const firstName = spokenName(customer.name);

  // The first thing a customer reads, in the language they wrote in. Known
  // only if something they sent gave it away; English otherwise, which is the
  // right default here and an honest one anywhere.
  const lang = languageFor(phone);

  const greeting = firstName
    ? t('welcome_back', lang, { store: config.store.name, name: firstName })
    : t('welcome', lang, { store: config.store.name });

  return [
    greeting,
    '',
    t('how_can_we_help', lang),
    '',
    // Plain numbers. The asterisks were WhatsApp's bold marks, which render
    // on a phone and show as punctuation everywhere else — the simulator, a
    // quoted reply, a client that does not format. A menu is already a list;
    // it does not need emphasis to be read.
    ...ORDERED.map((s) => `${s.number}. ${t(s.labelKey, lang)}`),
    '',
    t('reply_with_number', lang),
  ].join('\n');
}

/* --------------------------------------------------------------- kitchens */

export type NumberedOutlet = { number: number; outlet: Outlet; open: boolean };

/**
 * Somebody asking to be told the kitchens, in so many words.
 *
 * THE ROAD BACK FOR A PHONE THAT WILL NOT OPEN A PAGE.
 *
 * The opening names no kitchen now, and a check written long before this
 * change said why that is dangerous: the numbered list is how somebody on a
 * slow phone eats without a browser. Reply "2" and you are in. So the list
 * did not go away - it stopped being sent unasked.
 *
 * Deliberately narrow. These are the words of somebody asking WHAT THERE IS,
 * not of somebody naming a kitchen: a name goes to `outletFromWords` and
 * opens that menu, and this must never swallow one. "Kitchens" and "list"
 * and "what do you have", in the four languages the shop answers in.
 */
export function asksForTheKitchenList(said: string): boolean {
  // CHINESE FIRST, BECAUSE `plain` LEAVES NOTHING OF IT. It strips the
  // message to bare Latin letters, so a Chinese sentence arrives as an
  // empty string and every pattern below misses it. Caught by testing all
  // four languages rather than the one the patterns were written in.
  const raw = String(said ?? '').trim();
  if (
    /^(?:\u5217\u8868|\u9910\u5385\u5217\u8868|\u6709\u54ea\u4e9b\u9910\u5385|\u6240\u6709\u9910\u5385|\u6709\u4ec0\u4e48\u9910\u5385)[?\uff1f]?$/u.test(raw)
  ) {
    return true;
  }
  const words = plain(raw);
  if (words === '' || words.split(' ').length > 6) return false;
  return new RegExp(
    '^(?:' +
      // English
      'list|the list|kitchens|restaurants|all kitchens|all restaurants|' +
      'what kitchens|which kitchens|what restaurants|which restaurants|' +
      'what do you have|what have you got|what is there|who is cooking|' +
      'name them|tell me the kitchens|show me the kitchens|' +
      // Spanish
      'lista|la lista|cocinas|restaurantes|todas las cocinas|' +
      'que cocinas|cuales cocinas|que restaurantes|que hay|' +
      // Portuguese
      'cozinhas|restaurante s?|todas as cozinhas|que cozinhas|' +
      'quais cozinhas|o que tem' +
    ')\\??$',
    'iu',
  ).test(words);
}

/**
 * The outlets in the order a customer sees them, each with its number.
 *
 * One ordering, used by both the message the customer reads and the tool the
 * agent calls. If those two disagreed, a customer replying "2" would get the
 * wrong restaurant — the worst kind of bug, because it looks like it worked.
 *
 * Kitchens that are cooking come first: a list led by three closed restaurants
 * reads as a shop that is shut.
 *
 * Restaurants unless asked otherwise. Groceries are outlets too now, and a
 * customer who asked for takeaway must not be offered a supermarket in the
 * same numbered list.
 */
export function numberedOutlets(kind: repo.OutletKind = 'restaurant'): NumberedOutlet[] {
  const withState = repo.listOutlets(kind).map((outlet) => ({
    outlet,
    open: hoursStatus(outlet.hours).state !== 'closed' && Boolean(outlet.accepting),
  }));

  withState.sort(
    (a, b) =>
      Number(b.open) - Number(a.open) || a.outlet.name.localeCompare(b.outlet.name),
  );

  return withState.map((entry, index) => ({ number: index + 1, ...entry }));
}

/**
 * The kitchens, numbered, with what it costs before anything is added.
 *
 * The fee and the minimum are here rather than at checkout deliberately. A
 * customer who builds a $1,800 order and is only then told the kitchen will not
 * take it under $2,000 has been wasted, and it reads as a bait and switch.
 */
export function outletListMessage(
  lang: Language = 'en',
  kind: repo.OutletKind = 'restaurant',
  // Whether the shop already knows where this customer lives. It travels as
  // a BOOLEAN and never as the address: see menuPageHtml for why a menu
  // link must never be able to fetch somebody's front door.
  knownBefore = false,
  // Spell every kitchen out, numbered. False by default: the opening names
  // none of them and points at the page. True when a customer has ASKED for
  // the list, which is the road back for anybody who cannot open a browser.
  spellItOut = false,
): string {
  const outlets = numberedOutlets(kind);
  if (outlets.length === 0) {
    return t('outlets_none_setup', lang);
  }

  const line = ({ number, outlet, open }: NumberedOutlet): string => {
    const facts = [
      // The cuisine is the outlet's own words from its CSV row, left as they
      // are. A shop describes itself; translating that would be putting words
      // in somebody's mouth.
      outlet.cuisine,
      t('outlet_minutes', lang, { n: String(outlet.prepMinutes) }),
      // NO DELIVERY FIGURE HERE. IT PRESUMES GEORGETOWN.
      //
      // The house default stood on every line, whoever was reading it, and
      // nobody had said yet where they were. MEASURED against the tariff
      // the same figure is owed by: Campbellville $500, Diamond $1,700,
      // Beterverwagting $2,700, Parika $6,700. A customer in Parika read
      // $500 and was shown one thirteenth of what they would be charged -
      // a figure a shop prints before an order is a figure it is expected
      // to keep.
      //
      // The fee is not hidden, it is DEFERRED to the one moment it can be
      // right: the village is asked for a few lines later and the real
      // number is quoted then, read back, and bound - place_order refuses
      // to charge above the agreed figure.
      //
      // A shop with a flat fee of its own loses the line too. Its fee is
      // flat for the shop and not for the island, and the list cannot tell
      // one case from the other without knowing where the reader is.
      ...(outlet.minOrder > 0 ? [t('outlet_min_order', lang, { total: money(outlet.minOrder) })] : []),
    ].filter(Boolean);

    if (open) {
      // ITS OWN ADDRESS, UNDER ITS OWN NAME.
      //
      // A number is a fine way to choose when the shop then reads the menu
      // out; it is a poor one when the menu is a page, because the customer
      // has to answer, wait, and then be handed an address anyway. The link
      // is the shorter road, so it sits with the kitchen it belongs to.
      //
      // ONLY A KITCHEN THAT CAN COOK gets one. A page for a shop that is
      // switched off answers 404, and the closed ones below are listed to
      // say they exist, not to be tapped.
      const mine =
        kind === 'restaurant' && config.publicBaseUrl
          ? inLanguage(
              `${config.publicBaseUrl.replace(/\/+$/u, '')}${MENU_PATH}/${outlet.code}${
                knownBefore ? '?again=1' : ''
              }`,
              lang,
            )
          : '';
      const line = `*${number}.* ${outlet.name} — ${facts.join(' · ')}`;
      return mine === '' ? line : `${line}${'\n'}${mine}`;
    }

    const status = hoursStatus(outlet.hours);
    const why =
      !outlet.accepting
        ? t('outlet_paused', lang)
        : status.state === 'closed' && status.opensAt
          ? t('outlet_opens', lang, { time: status.opensAt })
          : t('outlet_closed', lang);
    return `*${number}.* ${outlet.name} — _${why}_`;
  };

  const cooking = outlets.filter((o) => o.open);
  const shut = outlets.filter((o) => !o.open);

  /**
   * The kitchens laid out on one page, offered ALONGSIDE the numbers.
   *
   * Not instead of them. A customer who wants to reply "1" still can, and
   * nobody is pushed into a browser to buy dinner - the list above is a
   * complete way to order and stays one. This is the other way in, for
   * somebody who would rather see the kitchens on a page with the prices
   * adding themselves up.
   *
   * Only for kitchens, and only where the shop has a public address of its
   * own. A grocery has aisles and not a card of kitchens; and an address
   * that is not configured would print a tap that goes nowhere, which costs
   * the next tap too.
   */
  const card =
    kind === 'restaurant' && config.publicBaseUrl
      ? t('kitchens_page', lang, {
          link: inLanguage(`${config.publicBaseUrl.replace(/\/+$/u, '')}${MENU_PATH}`, lang),
          nl: '\n',
        })
      : '';

  /**
   * THE KITCHENS ARE NOT LISTED HERE AT ALL.
   *
   * Patrice, looking at the message with three kitchens in it: this grows
   * with every restaurant added. A customer should open the page and find
   * theirs, or say the name and be handed the link.
   *
   * Built first with a threshold - keep the list while it is short,
   * switch once it is long - and he looked at that and said no: none of
   * them here, all of them under All Kitchens. Which is the simpler
   * thing, and one behaviour rather than two, so there is no day when the
   * conversation changes shape under a customer used to it.
   *
   * This only works because a kitchen answers to its name however it is
   * written - "fatima", "backyard" - measured and built first. Without
   * that, taking the list away would strand anybody who would rather not
   * open a web page.
   *
   * NOT WHEN NOTHING IS COOKING. That message has its own job: it says so
   * and points at the groceries, and "tell me the name" of a kitchen that
   * is shut is a worse answer than the one already there.
   */
  if (kind === 'restaurant' && config.publicBaseUrl && cooking.length > 0 && !spellItOut) {
    // Two real names as the example, so "tell me the name" is shown and
    // not merely asked for. The open ones first: an example nobody can
    // order from teaches the wrong thing.
    const examples = cooking.map((o) => shortName(o.outlet.name));
    return [
      t('kitchens_many', lang, {
        count: String(cooking.length),
        a: examples[0] ?? '',
        b: examples[1] ?? '',
        nl: '\n',
      }),
      '',
      card,
    ].join('\n');
  }

  return [
    cooking.length > 0 ? t('outlets_cooking_now', lang) : t('outlets_none_cooking', lang),
    '',
    ...cooking.map(line),
    ...(shut.length > 0 ? ['', ...shut.map(line)] : []),
    '',
    // WHAT THE CLOSING LINE SAYS HAS TO MATCH WHAT IS ON THE SCREEN.
    //
    // With a link under each kitchen, "just reply with the number" points at
    // the slower of the two roads. With no public address there are no links
    // at all, and telling somebody to tap one would be nonsense - so the
    // number keeps the floor, and it keeps working either way: a customer
    // who types 1 is still understood, whatever this line says.
    cooking.length === 0
      ? t('outlets_switch_groceries', lang)
      : kind === 'restaurant' && config.publicBaseUrl
        ? t('kitchens_tap', lang)
        : t('reply_with_number', lang),
    ...(card ? ['', card] : []),
  ].join('\n');
}

/**
 * The line that opens a service.
 *
 * Restaurant ordering renders its kitchens straight away rather than promising
 * to: the static version said "I'll show you which kitchens are cooking" and
 * then showed nothing, leaving the customer to guess the name of a restaurant
 * they had never been shown.
 */
export function serviceOpening(
  service: Service,
  lang: Language = 'en',
  knownBefore = false,
): string {
  if (service === 'restaurant') return outletListMessage(lang, 'restaurant', knownBefore);
  return t(SERVICE_MENU[service].openingKey, lang);
}

/**
 * Reads a customer's reply to the menu.
 *
 * Accepts the number, the number with punctuation ("2.", "#2"), and the service
 * named in words — somebody who types "groceries" has answered the question and
 * should not be asked it again for failing to use a digit.
 */
export function parseServiceChoice(text: string): Service | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  // A bare number, possibly with a dot, bracket, hash or "option" in front.
  const asNumber = trimmed.match(/^(?:option\s*|no\.?\s*|#)?\(?([1-9])\)?[.)]?$/i);
  if (asNumber) {
    const picked = ORDERED.find((s) => s.number === Number(asNumber[1]));
    return picked?.key ?? null;
  }

  // IT MUST BE THE CHOICE AND NOTHING ELSE, once politeness is off.
  //
  // This used to be a LENGTH TEST - under forty characters counted as an
  // answer - and a length is not a meaning. "Taxi from Beterverwagting,
  // please." is thirty-four characters, so it was read as somebody tapping
  // "1" and every word after "Taxi" was thrown away: the service opened with
  // the place picker and asked where to collect them from, over the answer
  // to that very question.
  //
  // MEASURED BEFORE THE FIX, over the shop's own books, in the one shape a
  // printed taxi code writes: 413 of the 440 priced places lost their pickup
  // this way, and 503 of 1,229 landmarks. The 26 that survived did so only
  // because their names are long enough to push the sentence past forty.
  //
  // So the test is now whether the message IS the choice: what the service
  // word matched must be the whole of what they wrote. "taxi" is an answer;
  // "taxi from Beterverwagting" names a service while saying something else,
  // which is `namesOneService`' job and carries on to the agent intact.
  const pared = bareChoice(trimmed);
  const matches = ORDERED.filter((s) => {
    const hit = s.spoken.exec(pared);
    return hit !== null && hit[0].length === pared.length;
  });
  // Ambiguity is not a selection: "food shopping or restaurant?" is a question.
  return matches.length === 1 ? (matches[0]!.key as Service) : null;
}

/**
 * What is left of a message once the politeness is off.
 *
 * Short and exact on purpose. This is not a parser of English; it is the
 * handful of things people put either side of a one-word answer, so that
 * "taxi please" and "I need a taxi" are still the answer they plainly are.
 */
function bareChoice(said: string): string {
  return said
    .toLowerCase()
    .replace(/[.!?,;:]+$/u, '')
    .replace(/^(?:hi|hello|good\s+(?:morning|afternoon|evening|day))\b[\s,]*/u, '')
    .replace(/^(?:please|i(?:['\u2019]d| would)? (?:want|need|like)|can i (?:get|have))\b\s*/u, '')
    .replace(/^(?:an?|some|the)\s+/u, '')
    .replace(/[\s,]*\b(?:please|pls|thanks|thank you|ty)\s*$/u, '')
    .replace(/[.!?,;:]+$/u, '')
    .trim();
}

/**
 * The one service a sentence plainly names, or null when it names none or
 * two.
 *
 * Different from `parseServiceChoice`, which reads a menu ANSWER: a bare
 * "1", or the single word "taxi", and nothing longer, because a paragraph
 * mentioning lunch is not somebody choosing option three.
 *
 * This reads a REQUEST. "I need a car from Regent Street to Timehri" is 42
 * characters, so it was never a menu answer — but it is not ambiguous
 * either, and sending a numbered menu back to it threw away every word the
 * customer took the trouble to write. They then had to say it again, to a
 * shop that had just proved it was not listening.
 *
 * Still only when exactly one service matches. Two is a question rather
 * than a request, and starting the wrong job is worse than asking which.
 */
export function namesOneService(text: string): Service | null {
  const said = String(text ?? '').trim();
  if (!said) return null;
  const matches = ORDERED.filter((s) => s.spoken.test(said));
  return matches.length === 1 ? (matches[0]!.key as Service) : null;
}

/** True when the customer is asking to go back to the service menu. */
export function wantsServiceMenu(text: string): boolean {
  return /^(menu|services?|back|start|change\s*service|options?)$/i.test(text.trim());
}

export function serviceMenuReply(phone: string): OutboundMessage[] {
  return [{ kind: 'text', text: welcomeMessage(phone) }];
}

/** How the chosen service is described to the agent. */
export function serviceContextLine(service: Service): string {
  const lines: Record<Service, string> = {
    taxi:
      'Service chosen: *taxi*. No catalogue and no cart: two ends and a passenger. The base asks for both ends itself, off a list of places built from the delivery tariff, and tells you what was chosen — so do not ask for an end it has already given you. Your part is what the list cannot ask: how many are travelling, and anything the chauffeur should know. Then call book_taxi, which quotes the fare and sends it with its own buttons; the passenger taps Book it. Do not quote, repeat or guess a fare yourself — the figure belongs to the tariff, not to you, and only book_taxi and taxi_fare may say it. ALWAYS answer a price question: when they ask what a trip costs before booking, call taxi_fare, which prices it and says so itself. Never make somebody book a car to find out what it costs. The same people drive these as carry the deliveries, and they are chauffeurs while they do. If they ask for groceries, food or a parcel instead, call switch_service.',
    grocery:
      "Service chosen: *grocery shopping* from the shop's own catalogue. Do not offer restaurant menus or parcel delivery unasked — but if they ask for one, switch_service takes them there in the same breath.",
    restaurant:
      'Service chosen: *restaurant ordering*. Call list_outlets and choose_outlet; the grocery catalogue is out of scope. If they ask for groceries or a parcel, call switch_service rather than sending them back to a menu.',
    parcel:
      'Service chosen: *parcel delivery*. No catalogue is involved: ask for the uplift point, the destination, the recipient and what is being sent, then call create_parcel_job. Do not search for products. If they ask for food or groceries instead, call switch_service.',
    other:
      'Service chosen: *other*. You cannot resolve this yourself. Find out what they need in one or two questions, then call request_staff_help so a person picks it up. Do not promise a time.',
  };
  return lines[service];
}
