/**
 * The base learning its customers' streets.
 *
 * The tariff is 185 village names. "Lot 20 Garnet Street" is not one of
 * them, so a trip from it could not be priced and went out as "the fare is
 * agreed with the chauffeur" — but "Lot 20 Garnet Street, **Kitty**" is
 * Kitty, and Kitty to Parika is $5,000. The fare was lost for want of one
 * word, and asking for that word every time is a question a regular
 * customer has already answered.
 *
 * Nobody is going to type a street index for Guyana, and no tariff will
 * ever carry one. But the base finishes deliveries all day, and every
 * finished one is a street and a village that were right: somebody drove
 * there and handed over a bag. So it remembers the pairs it has already
 * proved, and after a few weeks it knows the streets its own customers
 * live on.
 *
 * It starts knowing nothing and gets quietly better, which is how a new
 * dispatcher learns a city.
 */
import { allowance, distance, findZone, plain, soundalike } from './zones.ts';

/**
 * A street, stripped to the part that repeats.
 *
 * "Lot 20 Garnet Street" and "20 garnet st." are the same street written by
 * two people, and must be the same key. The house number goes, because it
 * is the one part guaranteed not to repeat; the village goes, because that
 * is the answer rather than the question.
 *
 * Returns '' when nothing useful is left — a bare lot number, a landmark
 * with no street in it — and nothing is remembered for those.
 */
/**
 * The words that say a name is a road rather than a building or a village.
 *
 * One copy, because two copies of a list like this drift and the drift is
 * invisible: the resolver asks whether a phrase ends in one of these words,
 * and a shorter list there would refuse to help with exactly the names this
 * one lets in.
 */
const STREET_TYPE_WORDS = [
  'street', 'road', 'avenue', 'lane', 'dam', 'scheme', 'highway', 'drive',
  'place', 'way', 'circle', 'crescent', 'boulevard', 'alley', 'walk',
  'square', 'field', 'close', 'terrace', 'oval', 'court',
];

const A_ROAD_SAYS_SO = new RegExp('\\b(' + STREET_TYPE_WORDS.join('|') + ')\\b');

const IS_A_STREET_TYPE_WORD = new Set<string>(STREET_TYPE_WORDS);

/**
 * The short forms people write, and the word each one stands for.
 *
 * ONE COPY, and that is the whole point of it. `streetKey` expanded these
 * three and `isStreetTypeWord` had never heard of them, so the two halves of
 * this file disagreed about what names a street — and `streetPhrasesIn`,
 * which uses the second to decide where an address stops being a street,
 * could not find the cut.
 *
 * Reported from the live base: "King St Georgetown" answered NOTHING while
 * "King Street Georgetown" answered six wards. Same key out of `streetKey`,
 * byte for byte. The difference was upstream: with `St` unrecognised,
 * `streetPhrasesIn` never offered "King St" on its own, so the only phrase
 * tried was the whole string, and no street in the book is called "king
 * street georgetown".
 *
 * MEASURED BEFORE IT WAS FIXED, over the whole book: of the 903 streets
 * ending in Street, Road or Avenue, 855 answer to "<Name> Street <Ward>" and
 * 16 answered to "<Name> St <Ward>". 839 were lost to the abbreviation
 * alone.
 */
const SHORT_FOR: Record<string, string> = {
  st: 'street',
  rd: 'road',
  av: 'avenue',
  ave: 'avenue',
};

/** A word as the book would write it: `st` is `street`, and `street` is itself. */
const inFull = (word: string): string => {
  const said = String(word ?? '').trim().toLowerCase();
  return SHORT_FOR[said] ?? said;
};

/**
 * Whether a single word is one of them.
 *
 * Exported because the street book's bare-name lookup needs exactly this
 * test, and had its own copy of the list. The comment there said "the same
 * vocabulary streetKey tests for, because a rule about what names a street is
 * not a rule to have two of" — and it WAS the second copy, six words out of
 * date the moment square, field, close, terrace, oval and court were added.
 * 29 streets were in the book and unreachable by their bare name because of
 * it: `belvoir court` was filed and `belvoir` found nothing.
 */
export function isStreetTypeWord(word: string): boolean {
  // THROUGH THE SAME EXPANSION `streetKey` USES. Without it this answered
  // false for `St`, `Rd` and `Ave` — the three forms most people actually
  // type — and `SHORT_FOR` carries what that cost.
  return IS_A_STREET_TYPE_WORD.has(inFull(word));
}

/**
 * The same name with its street-type word taken off, or '' when the name does
 * not end in one.
 *
 * For when somebody gives a street the WRONG one of those words. The book
 * holds `spring view avenue`; a passenger writes "Spring View Street",
 * because most roads in Guyana are streets and that is the word that comes to
 * hand. With the word off the end, `spring view` is a name the book knows.
 *
 * Normalised through `streetKey` first, so `spring view ave` and
 * `Spring View Avenue.` both arrive here as the same thing.
 */
export function withoutItsStreetWord(written: string): string {
  const said = streetKey(written);
  if (said === '') return '';
  const words = said.split(' ');
  const last = words[words.length - 1] ?? '';
  if (!IS_A_STREET_TYPE_WORD.has(last)) return '';
  const bare = words.slice(0, -1).join(' ');
  // Four letters is the floor `streetKey` uses, for the same reason: a name
  // shorter than that will never be written the same way twice.
  return bare.length < 4 ? '' : bare;
}

export function streetKey(written: string, place = ''): string {
  let said = String(written ?? '')
    .toLowerCase()
    .replace(/[.,;]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!said) return '';

  // The village, where it was written alongside: "garnet street, kitty".
  const village = place.trim().toLowerCase();
  if (village) said = said.replace(new RegExp(`\\b${village.replace(/[^a-z0-9 ]/g, '')}\\b`, 'g'), ' ');

  said = said
    // A leading house or lot number, however it is written.
    .replace(/^(?:lot|plot|#|no\.?)?\s*\d+\s*[a-z]?\b/, ' ')
    // The common short forms, so "st" and "street" are one street. Read from
    // `SHORT_FOR` rather than written out again, because the copy that WAS
    // written out again is the fault that map exists to close.
    //
    // EXCEPT A LEADING `ST`, WHICH IS SAINT. "St John Street" came out as
    // "street john street" and answered SMYTHSTOWN — a ward that street has
    // nothing to do with, given confidently, while the book holds no street
    // of that name at all. Found while measuring the abbreviations above, and
    // it is the older of the two faults: the expansion has read Saint as
    // Street for as long as it has existed, and the address work only widened
    // which phrasings reach it.
    //
    // The 39 names in the landmark book that begin with `St` or `Saint` are
    // what makes this worth a rule rather than a shrug — St Stanislaus
    // College, St Rose's High School, St Joseph Mercy Hospital. None of them
    // is a street, every one of them keyed as "street …", and that they all
    // happen to match nothing today is luck rather than design.
    //
    // Only where it LEADS, because that is where Saint goes and a street-type
    // word never does. "Main St" is still a street, and no name in either
    // book begins with a street-type word. Nothing else in `SHORT_FOR` is
    // ambiguous: nobody writes Saint as `rd` or `ave`.
    .replace(/\b(st|rd|ave?)\b/g, (word, _short: string, at: number, whole: string) =>
      word === 'st' && whole.slice(0, at).trim() === '' ? word : (SHORT_FOR[word] ?? word),
    )
    .replace(/\s+/g, ' ')
    .trim();

  // What is left has to NAME a street, not merely be words.
  //
  // "The yellow house by the mosque" is a perfectly good address and a
  // useless key: it will never be written the same way twice, and
  // remembering it teaches the base nothing. A street says so — street,
  // road, dam, scheme, avenue — and those are the ones worth keeping.
  //
  // SIX MORE WERE ADDED FROM THE MAP, and the six that were refused matter
  // as much. Georgetown was checked ward by ward: of the named ways the
  // street importer threw away, these are the ones on a road people live
  // on and whose only fault was the word they end in —
  //
  //   square    Dove Square, Self Help Square, Shirley Field Ridley Square
  //   field     First Field, Third Field, Fourth Field
  //   close     Sunflower Close, Beverly Close, Powis Close
  //   terrace   Walker Terrace, Bombay Terrace, Damanbeer Terrace
  //   oval      Hipani Oval, Anwa Oval, Burdas Oval
  //   court     Belvoir Court, Cedar Court
  //
  // Somebody lives at every one of those and could write it as their
  // address. What is still refused is refused on purpose:
  //
  //   BRIDGE, ROUNDABOUT, ENTRANCE, CORNER — a structure or a junction is
  //   not somewhere anybody lives, and a street row for one would let the
  //   base price a delivery to the middle of a river crossing. They belong
  //   in the LANDMARK book instead, which is where `bharrat jagdeo demerara
  //   river bridge` and `puriman bridge` already sit, both by hand.
  //
  //   This comment used to say the Berbice Bridge was already there as the
  //   reason. IT IS NOT, in either book, and nor is Kitty Roundabout. Both
  //   are real pickup points and both are still missing — but the gap is in
  //   the landmark book and not in this word list, which is why the words
  //   stay refused here.
  //
  //   WEG, STRAAT, OOST, WEST, POLDER — Citroenstraat, Doekhieweg,
  //   Nurserystraat. Those are Nieuw Nickerie, across the Corentyne. The
  //   tiles reach over the border and the importer already leaves what it
  //   finds there alone; teaching this list Dutch would undo that.
  //
  // And the ones that look like gaps and are not: `Lot 45` is a house
  // number, not a street. The map tags 84 WAYS that way, which are 25
  // DISTINCT NAMES — `Lot 36` through `Lot 60` — and this comment used to
  // give the 84 alone, which reads as though 84 names were being thrown
  // away. A bare `Dam` is three letters and names nothing. `Plantain Walk`
  // has its word and is still refused below, because the tariff prices a
  // village by that name and the village keeps it.
  if (said.length < 4) return '';
  if (!A_ROAD_SAYS_SO.test(said)) {
    return '';
  }
  // A village the tariff already knows is not a street worth remembering —
  // but only when the whole name IS that village.
  //
  // This used to refuse any name the tariff could find a place inside, and
  // the tariff finds places inside a great many street names: Mocha Road
  // was refused as Mocha, Providence Road as Providence, Eccles Road as
  // Eccles, Diamond Sea Dam as Diamond, and once Linden was priced, Wismar
  // Street as Wismar. The matcher also reaches — Temple Street was refused
  // as "Tempie", Perry Street as "Perth", Cross Street as "Ross". 147 real
  // street names across the index, about one in ten, thrown away for being
  // named after somewhere.
  //
  // The rule was never needed for the case it describes. A bare village
  // name cannot get this far: the street-type word above is required, and
  // "Kitty" has none. What it does still catch is a village whose own name
  // carries a street-type word — the tariff has a place called New Scheme —
  // and for that an exact match is enough.
  const known = findZone(said);
  if (known.kind === 'found' && plain(known.match.place) === plain(said)) return '';

  return said;
}

/** Everything the base would need to say about a remembered street. */
export type StreetGuess = { place: string; seen: number };

/**
 * The phrases inside a written address that might BE the street.
 *
 * Measured against the live message log and then against the whole book: the
 * lookup handled a number in front and NOTHING AFTER THE STREET NAME, which
 * is how everybody in Georgetown writes an address.
 *
 *     bare street name          1155 of 1183   98%
 *     house number in front     1151           97%
 *     lot number in front       1151           97%
 *     ward after it                 0            0%
 *     number and ward               0            0%
 *     number, ward, Georgetown      0            0%
 *     a name in front               0            0%
 *     and a note after              0            0%
 *
 * `nearestKnownStreet` matches on the LAST word — it looks for streets ending
 * in the same word, which is what keeps "Regent Road" from becoming "Regent
 * Street". So "45 Sheriff Street, Campbellville" asks the book for streets
 * ending in "campbellville" and is told no. Every address a customer has
 * actually typed into this base has that shape: "45 Sheriff Street,
 * Campbellville, Georgetown", "Ramesh Singh, 12 Lamaha Street, Queenstown,
 * blue gate", "Lot 20 Garnet Street, Kitty".
 *
 * So the caller is given the phrases to try, longest first, and the book's own
 * spelling always gets the first attempt:
 *
 *   THE WHOLE THING, because the book may hold it exactly — the map writes
 *   some streets with the ward attached, `Durban Street Lodge` among them,
 *   and trimming first would lose the better answer.
 *
 *   THEN EACH COMMA CLAUSE, in order. A clause with no street-type word in it
 *   costs nothing: `streetKey` refuses it, so "Ramesh Singh" and "blue gate"
 *   fall away by themselves and the name in front stops mattering.
 *
 *   THEN THE CLAUSE WITH ITS TAIL DROPPED, one word at a time, down to the
 *   last street-type word in it: "garnet street kitty" becomes "garnet
 *   street". Longest first, so a street whose name continues past the word —
 *   "street north" — is tried before the shorter name it contains.
 *
 * Nothing is dropped from the FRONT. "Spring View Street" would become "View
 * Street", which is a different street in a different ward, and a wrong street
 * confidently given is worse than none at all.
 */
export function streetPhrasesIn(written: string): string[] {
  const whole = String(written ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!whole) return [];

  const out: string[] = [];
  // Eight is plenty for an address and keeps a rambling message from spraying
  // lookups: the book is asked once per phrase.
  const MOST = 8;
  const add = (phrase: string): void => {
    const trimmed = phrase.trim().replace(/^[,;:\-\s]+|[,;:\-\s]+$/g, '').trim();
    if (!trimmed || out.includes(trimmed) || out.length >= MOST) return;
    out.push(trimmed);
  };

  add(whole);
  for (const clause of whole.split(',')) {
    add(clause);
    const words = clause.trim().split(' ').filter(Boolean);
    let lastType = -1;
    for (let i = 0; i < words.length; i += 1) {
      if (isStreetTypeWord(words[i] ?? '')) lastType = i;
    }
    if (lastType < 0) continue;
    for (let end = words.length - 1; end > lastType; end -= 1) {
      add(words.slice(0, end).join(' '));
    }
  }
  return out;
}

/**
 * Streets named by a number, where no letter is spare.
 *
 * First, Third, Fifth, Sixth and Ninth Street are five different streets in
 * Georgetown, and "sikst" is two letters from "first" — inside the slack that
 * catches "regant" for "regent". A misspelling of a word has a right answer;
 * a misspelling of a number is another number, and another street. So these
 * are matched by spelling and sound only, never nearly.
 */
const NUMBERED =
  /^(\d+(st|nd|rd|th)?|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|(thir|four|fif|six|seven|eigh|nine)teen(th)?|(twen|thir|for|fif|six|seven|eigh|nine)tie(th)?|(twen|thir|for|fif|six|seven|eigh|nine)ty)$/i;

/** The name without the kind of road on the end — "regent" of "regent street". */
function streetNameOnly(key: string): string {
  const words = key.split(' ');
  return words.length > 1 ? words.slice(0, -1).join(' ') : key;
}

/**
 * One letter of slack in a five-letter name is a different five-letter name
 * about as often as it is a typo, so a short name is never guessed at.
 */
const SHORTEST_TO_GUESS_AT = 6;

/**
 * THE STREET A MISSPELLING MEANS, out of streets already known, or null.
 *
 * This was `nearestKnownStreet`'s third step in `db/repo.ts` and nothing
 * else's. It is here because the MAP needs to ask the same question: the
 * `addr:street` tag on a building is free text somebody typed, and
 * `Pincess Elizabeth Road`, `Wolford Ave` and `Joseph Pollydore Street` are
 * three real streets the book holds, spelled wrong by whoever tagged them.
 * The importer was refusing all three — for the second time on this project
 * asking a narrower question than the shop already asks of a passenger.
 *
 * It could not just call `nearestKnownStreet`: that reads `street_areas`, a
 * table the shop fills at boot from the file the importer is in the middle of
 * writing. So the DECISION moved here and takes its candidates as an
 * argument. The live lookup keeps its indexed exact and sound-alike hits,
 * which are plumbing, and both callers share the judgment, which is not.
 *
 * FOUR THINGS HOLD IT DOWN, because a street matched nearly to the wrong
 * street sends a chauffeur to the wrong street:
 *
 *   - THE KIND OF ROAD MUST AGREE. Regent Street and Regent Road are two
 *     streets, not one misspelled.
 *   - THE SLACK IS MEASURED ON THE NAME ALONE. Measured on the whole key,
 *     "street" contributed a letter the name then spent.
 *   - A SHORT NAME GETS NONE and a numbered one gets none ever.
 *   - SOUND FIRST, then letters. `distance` is read over `soundalike` forms,
 *     so the spellings people genuinely disagree about are already flattened
 *     and the allowance is spent on real mistakes.
 *
 * MEASURED ON THE MAP'S CLAIMS, which is where the fourth caller's data
 * lives. Of the 26 `addr:street` tags naming a street the book does not hold,
 * this answers 4 names on 6 rows and refuses the other 20 — and the refusals
 * are the proof, not the hits. `Parro Street` is 5 letters and is thrown out
 * by the short-name floor, with `barr`, `paris`, `park` and `perry` street
 * all inside two letters of it. `Cow Dam` the same. `Goodrick street` and
 * `Jordon Road` are refused because the book holds no near spelling at all,
 * which is the honest answer: they are not misspellings of streets it has.
 *
 * BEST, NOT EXACTLY-ONE, which is the live rule and is kept rather than
 * tightened. Tightening it here would make the importer and the shop disagree
 * about the same question, which is the whole fault being fixed.
 */
export function nearestByName(key: string, streets: Iterable<string>): string | null {
  const name = streetNameOnly(key);
  if (NUMBERED.test(name)) return null;
  const heard = soundalike(name);
  if (heard.length < SHORTEST_TO_GUESS_AT) return null;

  const tail = key.split(' ').pop() ?? '';
  const slack = allowance(name);
  let best: { street: string; off: number } | null = null;
  for (const street of streets) {
    if (!street.endsWith(` ${tail}`)) continue;
    const theirs = streetNameOnly(street);
    if (NUMBERED.test(theirs)) continue;
    const off = distance(heard, soundalike(theirs));
    if (off > slack) continue;
    if (!best || off < best.off) best = { street, off };
  }
  return best?.street ?? null;
}
