/**
 * How big the parcel is, and what that adds to the journey.
 *
 * THE TARIFF IS ALREADY THE SMALL-PARCEL PRICE. Every fare outside the flat
 * bands was set at 95% of what ZIP.GY charges to carry a SMALL parcel the same
 * distance — their $500 covering the first two kilometres, then $150 a
 * kilometre. So size is not a different tariff; it is what gets added on top,
 * and an envelope adds nothing because an envelope is what the figure was
 * built from.
 *
 * The step comes from their own published size bases, at the same 95%:
 *
 *     their small $500   ->  the journey fee, as the tariff gives it
 *     their medium $1,000    a step of   $500  ->  95% = $475   ->  +$500
 *     their large $2,000     a step of $1,500  ->  95% = $1,425 ->  +$1,400
 *     their extra $3,500     a step of $3,000  ->  95% = $2,850 ->  +$2,900
 *
 * WHY THIS WAS WORTH BUILDING. Until now a parcel cost the same whatever it
 * was: an envelope of papers to Diamond and a stove to Diamond both paid
 * $1,700, while ZIP would have charged $1,790 for the envelope and $4,790 for
 * the stove. The journey was priced and the load was not, so every oversized
 * parcel was carried at an envelope's price — the one dimension the
 * competition had and this shop did not.
 *
 * ROUNDED TO THE HUNDRED, like every other figure in the tariff, because a
 * fare read out over a telephone is a figure somebody has to count out in
 * notes.
 */
import type { OutboundMessage } from './channels/types.ts';
import { edged } from './word-edge.ts';
import { t, type Language } from './language.ts';
import { money } from './config.ts';

export type ParcelSize = 'small' | 'medium' | 'large' | 'extra';

/** In the order they are offered, smallest first. */
export const SIZES: readonly ParcelSize[] = ['small', 'medium', 'large', 'extra'] as const;

const UPLIFT: Record<ParcelSize, number> = {
  small: 0,
  medium: 500,
  large: 1400,
  extra: 2900,
};

/**
 * What this size adds to the journey fee.
 *
 * Takes a string rather than a `ParcelSize` because the caller is usually
 * holding whatever is on the draft, and a draft written before this existed
 * holds an empty string. An empty string is not "free": it is NOT YET ASKED,
 * and the only safe thing to add for a parcel nobody has sized is nothing —
 * which is also what a small one adds, so an unanswered question can never
 * overcharge somebody. It can undercharge, which is why `create_parcel_job`
 * refuses to book until the question has an answer.
 */
export function upliftFor(size: string): number {
  return UPLIFT[size as ParcelSize] ?? 0;
}

/** Whether this string is one of the four, for a caller holding a draft. */
export function isParcelSize(size: string): size is ParcelSize {
  return (SIZES as readonly string[]).includes(size);
}

/* ------------------------------------------------------- reading the words */

/**
 * What somebody means when they say how big it is.
 *
 * A CUSTOMER DOES NOT SAY "MEDIUM". They say a shoe box, a suitcase, two
 * barrels, a envelope of papers — so the reader is a list of the things people
 * actually send, not a list of the four words on the buttons.
 *
 * BIGGEST FIRST, because the words nest: "extra large" contains "large", and a
 * barrel is not a box. Reading small-to-large would answer `large` to somebody
 * who said extra large, and the difference is $1,500.
 *
 * A BARREL IS EXTRA LARGE. The shipping barrel is a Guyanese unit of its own —
 * what comes off a boat from Brooklyn at Christmas — and nobody who says
 * barrel means anything that fits in a car boot.
 */
const WORDS: [ParcelSize, RegExp][] = [
  [
    'extra',
    /\b(extra|xl|oversiz\w*|over siz\w*|barrels?|drums?|fridges?|freezers?|stoves?|washing machines?|mattress\w*|sofas?|settees?|couch\w*|wardrobes?|cupboards?|furniture|engines?|tyres?|generators?|pallets?|crates?|several|multiple|many|a lot|lots|huge|enormous|massive|giant)\b/,
  ],
  [
    'large',
    /\b(large|big|suitcases?|suit cases?|luggage|grips?|cartons?|boxes|box of|sacks?|hampers?|coolers?|igloos?|totes?|televisions?|tv|microwaves?|bicycles?|bikes?)\b/,
  ],
  [
    'medium',
    /\b(medium|med|shoe ?box\w*|handbags?|hand bags?|backpacks?|back packs?|knapsacks?|haversacks?|school ?bags?|laptops?|tablets?|small bag|plastic bag|bags?|parcels?|packages?)\b/,
  ],
  [
    'small',
    /\b(small|tiny|envelopes?|envelop|documents?|papers?|a letter|letters|cards?|passports?|phones?|cellphones?|cell phones?|chargers?|keys?|medicines?|prescriptions?|books?|folders?|files?|pen ?drives?|memory sticks?)\b/,
  ],
];

/**
 * WHAT WAS LEFT OUT, and why.
 *
 * `little`, `letter` on its own, `washer`, `food` and `lunch` were all in this
 * list until a sweep of the tariff put 440 village names through it: *Little
 * Diamond* and *Little Massiah* read as small parcels, *Letter Kenny* read as
 * small, *Washer Pond* read as extra large, and a dozen named places with
 * *food* or *lunch* in them read as medium. A village is not a size, and an
 * address arriving in the size field must come back as "not a size" rather
 * than as $1,400 on somebody's parcel. The sweep is now a standing check, so
 * widening this list again cannot pass unnoticed.
 *
 * What stayed are THINGS OF KNOWN SIZE - an envelope, a shoe box, a suitcase,
 * a barrel - and not what is inside them. "Food" says nothing about whether it
 * is a lunch box or a hamper, which is the only question being asked.
 */

/**
 * Also the four words themselves, in the four languages the base answers in.
 *
 * Somebody who reads the list and types the word back rather than tapping it
 * has answered the question, and refusing them because they typed would be
 * the base pretending not to understand its own buttons.
 */
// EDGED, NOT BOUNDED. Every Chinese size here was dead: `\b` is ASCII, so
// /\b(小|小件)\b/ matches nothing, ever, and a customer asking for a 小件 was
// told the base did not understand its own button. `m[eé]dio` and
// `peque[nñ]o` went the same way on their accented spellings.
const PLAIN: [ParcelSize, RegExp][] = [
  // SPANISH AND PORTUGUESE DECLINE THEIR ADJECTIVES, and a box is feminine in
  // both. "Uma caixa média" - a medium box - read as nothing at all, because
  // only `médio` was here: the masculine form, which nobody writing about a
  // caixa or a maleta would use. The same gap sat under `pequeño`, whose
  // feminine `pequeña` ends in the one letter the pattern did not allow.
  // Found by a Portuguese parcel, and the plural with it.
  ['extra', edged('extragrandes?|extra grandes?|muito grandes?|超大|特大')],
  ['large', edged('grandes?|maletas?|malas?|大|大件')],
  ['medium', edged('median[oa]s?|m[eé]di[oa]s?|bolsas?|中|中等')],
  ['small', edged('peque[nñ][oa]s?|sobres?|cartas?|documentos?|小|小件')],
];

/** The size in what somebody said, or null when they have not said. */
export function sizeOf(said: string): ParcelSize | null {
  const text = said.toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim();
  if (!text) return null;
  for (const [size, pattern] of WORDS) if (pattern.test(text)) return size;
  for (const [size, pattern] of PLAIN) if (pattern.test(said.toLowerCase())) return size;
  return null;
}

/* -------------------------------------------------------------- the asking */

const PREFIX = 'psize';

export function sizeId(size: ParcelSize): string {
  return `${PREFIX}:${size}`;
}

export function isSizeId(id: string): boolean {
  return id.startsWith(`${PREFIX}:`);
}

export function readSizeId(id: string): ParcelSize | null {
  if (!isSizeId(id)) return null;
  const said = id.slice(PREFIX.length + 1);
  return isParcelSize(said) ? said : null;
}

/** What a size is called, for a read-back in the customer's own language. */
export function sizeInWords(size: ParcelSize, lang: Language): string {
  return t(`parcel_size_${size}`, lang);
}

/**
 * The question, with the four answers under it.
 *
 * A LIST AND NOT BUTTONS. WhatsApp allows three buttons and there are four
 * sizes, and the fourth is the one worth the most money. The rows carry what
 * each one ADDS rather than the whole fare, because the journey has already
 * been quoted by the time this is asked and repeating a total next to a step
 * is how somebody comes to believe they were charged twice.
 */
export function sizeList(lang: Language, journey = 0): OutboundMessage {
  return {
    kind: 'list',
    // THE JOURNEY'S OWN PRICE, SAID HERE, when the base knows it.
    //
    // This used to say only that the journey "is already priced", on the
    // reasoning noted above - and in a real conversation it had not been
    // priced out loud at all. The customer asked what it would cost twice
    // and was told how the pricing works both times, which is the one thing
    // the shop is not allowed to do: nobody should have to commit to find
    // out what something costs.
    //
    // Still not a total. The journey is named and the rows carry what each
    // size ADDS, so the two are never confused for one charge twice over.
    text:
      journey > 0
        ? t('parcel_size_ask_priced', lang, { fee: money(journey) })
        : t('parcel_size_ask', lang),
    button: t('parcel_size_button', lang),
    rows: SIZES.map((size) => ({
      id: sizeId(size),
      title: t(`parcel_size_${size}`, lang),
      description: t(`parcel_size_${size}_eg`, lang, {
        adds: UPLIFT[size] === 0 ? t('parcel_size_adds_nothing', lang) : `+$${UPLIFT[size].toLocaleString('en-GB')}`,
      }),
    })),
  };
}
