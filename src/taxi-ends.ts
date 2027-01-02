/**
 * Which two places a passenger just named, and whether the base knows them.
 *
 * THE FAULT THIS EXISTS FOR, reported from the live base: a passenger wrote
 * "I need a taxi from Thirst Park to go to Agricola". The base had never
 * heard of Thirst Park, so the words went to the model — which read them,
 * asked "pickup at Thirst Park, going to Agricola?", was told yes, and then
 * asked for a pickup from scratch. It confirmed a place it had not
 * understood and then made the passenger start again, which is the one
 * failure a booking cannot survive. The second ask is the one that loses the
 * fare.
 *
 * The cause is an ORDER, not a prompt. The model decided both what the
 * passenger meant and what to say about it, and the base — which holds 429
 * priced places and a book of over twelve hundred landmarks — was only
 * consulted afterwards, when `book_taxi` was finally called. So the model
 * was free to be certain about something nothing had checked.
 *
 * This inverts it. The base reads the message first and settles both ends
 * against the same chokepoint that prices a booking, and the model is handed
 * the verdict rather than the question. It can word the reply however suits
 * the conversation; it cannot claim to know a place the base could not
 * place, because it is told plainly which end is missing.
 *
 * WHAT IT DOES NOT DO. It does not reply, it does not book, and it does not
 * decide anything the tariff decides. When it cannot read a message it
 * returns nothing at all and the turn proceeds exactly as it did before —
 * every path through here degrades into the old behaviour rather than into
 * a wrong answer.
 */
import { findZone, slackEarned, soundalike, plain, zones } from './zones.ts';
import { priceableEnd } from './taxi.ts';
// The one copy of "which end does this sentence mean", which this module now
// also asks whether a sentence names an end AT ALL. which-end.ts imports
// nothing, so there is no loop to worry about.
import { changingTheirMind, endMeant } from './which-end.ts';
import {
  areasForLandmark,
  landmarkNames,
  landmarkGeneration,
  landmarkAsAName,
  placesOfTheFamily,
} from './landmark-memory.ts';
import { familyFor } from './marker-name.ts';
import { streetKey, withoutItsStreetWord } from './street-memory.ts';
import { coordsFor, straightKm } from './place-coords.ts';
import {
  areasForStreet,
  everyWardForStreet,
  streetAsFiled,
  streetsFromBareName,
} from './db/repo.ts';
import { fareBetween } from './zones.ts';
import { money } from './config.ts';
import { parseServiceChoice, namesOneService } from './services.ts';

const NL = String.fromCharCode(10);

/** What the base made of one end of the trip. */
export type End =
  /** One place, and the tariff can price from it. */
  | { kind: 'settled'; said: string; place: string; fromPin?: boolean }
  /** The name means more than one place. Answerable, so it is asked. */
  | { kind: 'which'; said: string; places: string[] }
  /**
   * A street the book holds in so many wards that none of them is an answer.
   * KNOWN, unlike `unknown`, and said so — the passenger's words were
   * understood and only the ward is missing.
   */
  | { kind: 'everywhere'; said: string }
  /**
   * A name the book holds MORE THAN ONE STREET of: `regent` is both Regent
   * Road and Regent Street. A different question from `which`, which asks
   * about wards — here it is the STREET that is in doubt, so the ward it
   * stands in cannot settle it.
   *
   * `place` is set when every candidate carries the same fare, which is how
   * the price can be given in the same message as the question instead of
   * in the one after it. The end is still not settled: the chauffeur has to
   * be told which street, and only the passenger knows.
   */
  | {
      kind: 'whichStreet';
      said: string;
      streets: string[];
      place?: string;
      /**
       * Buildings in the landmark book that are a KIND of this word, when
       * there are enough of them for the word to be a kind of thing rather
       * than a name. "market" is 17 of them; "regent" is none.
       */
      buildings?: string[];
    }
  /** Nothing in any of the three books. */
  | {
      kind: 'unknown';
      said: string;
      /**
       * A REAL PLACE THE SHOP HAS NO FARE FOR, which is not the same
       * unknown as a name nobody recognises and must not be worded like
       * one. Pearl is a village on the East Bank; the shop holds its road
       * distance, 25.2 km, and prices nothing from it. "Which area is that
       * in?" is still the question, but it is asked of a place that was
       * understood rather than of words that were not.
       */
      onTheMap?: true;
    };

/** A pin the shop is already holding for one end, if any. */
export type Pin = { latitude: number; longitude: number } | null;

export type Ends = { from: End | null; to: End | null };

/**
 * The words that mean "and then onward to", longest first.
 *
 * Longest first is not tidiness. "from Thirst Park to go to Agricola" holds
 * both ` to go to ` and ` to `, and splitting on the shorter one leaves
 * "to go" dangling on the end of the pickup.
 */
const ONWARD = [
  // SPANISH, PORTUGUESE AND CHINESE, because a passenger who writes "estoy en
  // Kitty, voy a Diamond" was read as a pickup in DIAMOND - the destination
  // taken for the pickup, a fare quoted from the wrong village and a car sent
  // to the wrong one. Six of six non-English phrasings were wrong, three of
  // them silently.
  //
  // THE LONG FORMS ONLY, and that is the measurement rather than caution:
  // swept over all 440 priced places and all 1,196 landmark names, a bare
  // " a ", " de ", " en ", " no " and " na " are IN those names - De Kinderen,
  // Den Amstel, Vreed-en-Hoop and forty more - so matching them would split a
  // village in half. "Voy a" and "vou para" are in none of them.
  ' voy a ', ' vamos a ', ' ir a ', ' quiero ir a ', ' hacia ', ' hasta ',
  ' vou para ', ' vamos para ', ' ir para ', ' quero ir para ', ' para o ', ' para a ',
  // BARE "para" AND "até" TOO, which the sweep cleared and I left out anyway:
  // both are in 0 of the 1,669 names. Measured by a Portuguese parcel - "de
  // Campbellville para Diamond" - where the destination went unread for want
  // of this one word, and the base then could not price a journey it had been
  // told both ends of.
  ' para ', ' até ', ' ate ',
  ' to go to ',
  ' and then to ',
  ' then going to ',
  ' then heading to ',
  ' going over to ',
  ' then to ',
  ' going to ',
  ' heading to ',
  ' headed to ',
  ' going ',
  ' go to ',
  ' to ',
];

/**
 * Noise at the front of either end, stripped until the words stop changing.
 *
 * Every one of these is something a person actually writes before naming a
 * place. They are stripped rather than matched because the tariff matches on
 * whole words and "i need a taxi from kitty" is not a place.
 */
const LEADING = [
  'good morning', 'good afternoon', 'good evening', 'morning', 'afternoon',
  'evening', 'hi', 'hello', 'hey', 'please', 'pls',
  // THE SAME NOISE IN THE OTHER THREE LANGUAGES. A Spanish passenger who
  // wrote "estoy en Kitty, voy a Diamond" was priced correctly and then told
  // "*Estoy En Kitty* - listo", the verb title-cased as though it were part
  // of the village. The fare was right and the read-back was nonsense, which
  // is the one thing this shop promises not to do with a place somebody
  // typed.
  'hola', 'buenos dias', 'buenos días', 'buenas tardes', 'buenas noches',
  'estoy en', 'estoy', 'necesito un taxi', 'necesito', 'quiero ir', 'quiero',
  'quisiera', 'por favor',
  'bom dia', 'boa tarde', 'boa noite', 'estou em', 'estou', 'preciso de um taxi',
  'preciso de', 'preciso', 'quero ir', 'quero',
  // NOT "quanto custa" OR "cuanto cuesta", though the English "how much" is
  // here. The suite caught it: stripping it turns "quanto custa o arroz" -
  // how much is the rice - into "o arroz", and a question about a bag of rice
  // became a village the base had never heard of. The trip phrasings do not
  // need it; they are carried by "desde", "estoy en" and the rest.

  // And the connectives themselves, which is what `from` already gets here:
  // "desde Kitty hasta Diamond" was read back as "*Desde Kitty*".
  'desde', 'salgo de', 'recogida en', 'saio de', 'partindo de', 'recolha em',
  // A fare question is the same sentence as a booking with two words on the
  // front, and somebody asking the price has named the same two places.
  'how much is it', 'how much is', 'how much does it cost', 'how much', 'what is the fare',
  'whats the fare', 'what does it cost', 'price',
  // AND THE WORD THAT CARRIES THE QUESTION INTO THE SENTENCE. `how much` was
  // here and `for` was not, so "how much for a car from no. 79 or kingston"
  // pared down to "for a car from no. 79 or kingston" and stopped there.
  //
  // The tariff did not mind - it finds the word Kingston among the leftovers
  // and answers GEORGETOWN. The landmark book does mind: it is keyed on the
  // phrase, so `no. 79 or kingston` wrapped in four extra words reaches
  // nothing, the binding never fires, and the shop quotes a Corentyne
  // passenger the fare from town. Found by typing the question into the
  // simulator the ordinary way.
  //
  // Measured over four bound names and thirteen ordinary ways of asking a
  // fare: 28 of 52 kept the binding before these words, 52 of 52 after.
  'for', 'looking', 'booking',
  // `transport` alone is NOT here, and that is deliberate: the landmark book
  // holds `transport and harbours hq`, and a bare strip would leave it as
  // "and harbours hq". Two words cannot collide with it.
  'transport from',
  'can i get', 'can i have', 'could i get', 'i would like', 'i want', 'i need',
  // ASKING RATHER THAN TELLING, which is how half of "take me to Grove" gets
  // written. `i want` was already here and `can you` was not, so "can you
  // take me to grove" left `can you take me` standing as the pickup.
  //
  // `you` on its own earns its place: "i want you to take me to grove" pares
  // to `you to take me` once `i want` goes, and the word appears in 0 of the
  // 2,852 names across the three books, as a first word or anywhere at all.
  'can you', 'could you', 'can u', 'could u', 'would you', 'will you', 'you',
  'i need a', 'i want a', 'need a', 'need', 'want', 'get me', 'gimme',
  // The past tense, which is how somebody reports what they already asked
  // for: "I wanted a taxi from Brickdam to Mahaica".
  'i wanted a', 'i wanted', 'wanted a', 'wanted', 'i asked for a', 'i asked for',
  'send me', 'send', 'book me', 'book a taxi', 'book a car', 'book',
  'a taxi', 'a car', 'a cab', 'taxi', 'car', 'cab', 'ride',
  'pick me up', 'pick me', 'collect me', 'come for me', 'come get me',
  'i am', "i'm", 'im', 'am',
  // CHANGING THEIR MIND, which is when the base most needs to follow and is
  // exactly where it was deafest. Found by driving the simulator rather than
  // by any test: "actually pick me up at spring view street instead" was
  // answered "I don't know Spring View Street, I'm afraid".
  //
  // A VILLAGE survived all of these already and a STREET did not, which is
  // why nobody had noticed. The tariff matcher tolerates leftover words, so
  // `actually kitty` finds Kitty with `actually` still attached; the street
  // book does not, so `actually spring view street` is a street-shaped
  // phrase the book has never heard of and the answer is "never heard of
  // it". Making streets reachable over the last few commits is what made
  // this worth fixing.
  'actually', 'make it', 'lets make it', "let's make it", 'no wait', 'wait no',
  'scratch that', 'sorry', 'i meant', 'i mean',
  'standing', 'waiting', 'located', 'currently',
  // `to` leads here because the connective split can leave one behind:
  // "i need to book a taxi to kitty" splits at the LAST ` to `, and what is
  // left in front of it begins with the first one.
  'to', 'from', 'at', 'by', 'near', 'outside', 'in', 'on', 'the',
];

/**
 * Words that are an ANSWER rather than a place.
 *
 * Without this, "ok thanks" pared down to "ok", found nothing in any book,
 * and was reported to the agent as an unknown PLACE — which told it to say
 * it did not know where "ok" was and to ask which area it was in. That is
 * worse than the fault this module exists to fix, and it would have fired on
 * the commonest message in any conversation.
 *
 * A stop-list and not a length rule, because length does not separate them:
 * "sure", "wait", "cool" and "fine" are all four letters, and so is "Farm".
 */
const NOT_A_PLACE = new Set([
  'ok', 'okay', 'k', 'kk', 'yes', 'yeah', 'yep', 'yh', 'ya', 'no', 'nope', 'nah',
  'sure', 'fine', 'right', 'alright', 'good', 'great', 'cool', 'nice', 'wait',
  'hold on', 'one sec', 'ready', 'done', 'noted', 'understood',
  'thanks', 'thank you', 'thx', 'ty', 'welcome', 'sorry',
  'what', 'why', 'how', 'when', 'where', 'who', 'yet', 'still', 'maybe',
  'hmm', 'hm', 'oh', 'ah', 'eh', 'lol', 'test', 'hello', 'hi',
]);

/** And the noise that trails a place: "kitty now please", "diamond thanks". */
const TRAILING = [
  'please', 'pls', 'thanks', 'thank you', 'now', 'asap', 'right now',
  'to go', 'going', 'quick', 'quickly', 'urgent', 'urgently',
  // The other half of changing their mind: "spring view street instead".
  'instead', 'rather', 'for now',
];

/**
 * Strips the noise off a phrase, CLAUSE BY CLAUSE.
 *
 * Per clause because the noise and the place sit on opposite sides of a
 * comma as often as not. "need a car, am by giftland" is one clause of
 * nothing and one clause of place; paring the whole string leaves the lot,
 * because it does not begin with anything in the list. Clauses that pare
 * away to nothing are dropped, so "morning, need a car" correctly yields no
 * place at all rather than a place called "morning, need a car".
 *
 * An address keeps its shape: "Lot 20 Garnet Street, Kitty" has nothing to
 * strip in either clause and comes back whole, which matters because the
 * street is what the chauffeur looks for.
 */
function pare(text: string): string {
  return String(text ?? '')
    .split(',')
    .map((clause) => pareClause(clause))
    .filter(Boolean)
    .join(', ');
}

/**
 * The names the books hold, exactly as written, for the one question paring
 * has to ask before it strips another word: AM I ALREADY HOLDING A NAME?
 *
 * Built once and kept, because `pareClause` runs on every clause of every
 * message, and rebuilt when the landmark book is replaced - keyed on its
 * GENERATION rather than its size, so a book swapped for another of the same
 * size cannot be served a stale index.
 */
/**
 * Whether a span is even the SHAPE of a name paring could spoil.
 *
 * Asked first because `isAName` runs on every round of every clause of every
 * message, and the whole suite grew by a third when it was asked outright.
 * Both shapes are what the measurement found and nothing else: ten names in
 * the landmark book open with an article, two hold the word "to", and no
 * name in any of the three books is spoiled any other way.
 */
function worthAskingIfAName(said: string): boolean {
  return /^(?:the|an?|on\s+the)\s+/iu.test(said) || /\s+to\s+/iu.test(said);
}

let namesHeld: { born: number; set: Set<string> } | null = null;
export function isAName(said: string): boolean {
  const want = plain(said);
  if (!want) return false;
  const born = landmarkGeneration();
  if (!namesHeld || namesHeld.born !== born) {
    const set = new Set<string>();
    for (const z of zones()) set.add(plain(z.place));
    for (const n of landmarkNames()) set.add(plain(n));
    namesHeld = { born, set };
  }
  return namesHeld.set.has(want);
  // THE STREET BOOK IS DELIBERATELY NOT ASKED. `streetAsFiled` would answer
  // for it, and asking cost a database query on every paring round of every
  // clause of every message - this function runs in `pareClause`, which is
  // as hot as anything here gets, and the suite went from about a minute to
  // over ten.
  //
  // It buys nothing measurable. What this function exists for is names that
  // fight the connective reader, and over all 1,183 street names: NONE
  // begins with an article and none holds the word "to". The two books held
  // in memory hold every name that needed it.
}

/** The same strip, on a phrase with no comma left in it. */
function pareClause(text: string): string {
  let said = text.trim().replace(/[?!.]+$/, '').replace(/^[,;:\-\s]+|[,;:\-\s]+$/g, '').trim();
  for (let round = 0; round < 12; round += 1) {
    // A NAME IS NOT PARED FURTHER.
    //
    // `the` is a leading word, and rightly: "from the market" is somebody
    // naming a market, not a place called "the market". But ten names in the
    // landmark book OWN their article - The Bursary, The Bishops High
    // School, The New Double Happiness Chinese Restaurant, On the Go Gas -
    // and paring it off handed the reader a span the book that holds it does
    // not recognise. Measured over every place a printed code can be stamped
    // with: 10 of the 12 that failed failed for this, and the taxi sticker
    // failed on them exactly as the parcel one did.
    //
    // Asked BEFORE each strip rather than after the paring finishes, because
    // the answer has to stop the strip that would spoil it.
    if (worthAskingIfAName(said) && isAName(said)) return said;
    const was = said;
    const low = said.toLowerCase();
    for (const lead of LEADING) {
      if (low === lead) return '';
      if (low.startsWith(lead + ' ')) {
        said = said.slice(lead.length).trim();
        break;
      }
    }
    for (const tail of TRAILING) {
      const low2 = said.toLowerCase();
      if (low2 === tail) return '';
      if (low2.endsWith(' ' + tail)) {
        said = said.slice(0, said.length - tail.length).trim();
        break;
      }
    }
    said = said.replace(/^[,;:\-\s]+|[,;:\-\s]+$/g, '').trim();
    if (said === was) break;
  }
  return said;
}

/**
 * The connectives that introduce the PICKUP.
 *
 * `from` and the phrases built on it, and nothing else. No name in the shop
 * holds the word — checked over all 440 priced places and all 1,196 landmark
 * names, and it is 0 of either — so `from` in a message is somebody naming
 * an end with it, never part of a place.
 */
const BACKWARD = [
  // The same six phrasings, from the other end. "Estoy en" and "estou em" are
  // in no name in the books either; bare " en " and " em " were not trusted.
  ' estoy en ', ' estoy por ', ' salgo de ', ' desde ', ' recogida en ',
  ' estou em ', ' saio de ', ' partindo de ', ' recolha em ',
  ' picking up from ',
  ' pick up from ',
  ' pickup from ',
  ' starting from ',
  ' leaving from ',
  ' coming from ',
  ' from ',
];

/**
 * Where a connective sits, counting one at the very start of the message.
 *
 * The start matters because every word in both lists carries a leading
 * space, so they cannot match a message that OPENS with one — and "to
 * Diamond from Farm" opens with one. That is the shape the whole fault below
 * was reported as.
 */
function markerAt(
  low: string,
  words: string[],
  rightmost: boolean,
): { at: number; after: number } | null {
  let best: { at: number; after: number } | null = null;
  const take = (spot: { at: number; after: number }): void => {
    if (!best) best = spot;
    else if (rightmost ? spot.at > best.at : spot.at < best.at) best = spot;
    // Same place, longer word: " going to " and " to " can both start a
    // destination at the same character, and the longer one is the real
    // connective.
    else if (spot.at === best.at && spot.after > best.after) best = spot;
  };
  for (const word of words) {
    const bare = word.trim();
    if (low.startsWith(bare + ' ')) take({ at: 0, after: bare.length + 1 });
    const inside = rightmost ? low.lastIndexOf(word) : low.indexOf(word);
    if (inside > 0) take({ at: inside, after: inside + word.length });
  }
  return best;
}

/**
 * The same two places, said the other way round.
 *
 * Measured before the fix, over 11 place pairs spread across the tariff and
 * six ways of writing it: **66 of 88 sentences read backwards.** Every
 * single "to X from Y" shape, and the damage was not a refusal — it was a
 * confident wrong answer.
 *
 *   "I need a car to Debbie's Bar from Kitty"
 *       pickup: none.  destination: Kitty.
 *
 * The bar was gone and the PICKUP had become the destination, which is the
 * one wrong answer a booking cannot survive: the fare is priced from the
 * pickup and the car is sent to the destination.
 *
 * `readEnds` split on the connective and took what came before it as the
 * pickup. That is right for "from Kitty to the bar" and exactly backwards
 * for "to the bar from Kitty", and both are ordinary ways to say it.
 *
 * WHICH CONNECTIVE COMES FIRST is the whole rule. A `from` word AFTER the
 * destination word means the sentence runs the other way:
 *
 *   from Kitty to the bar      from-word first   ->  read forwards
 *   to the bar from Kitty      to-word first     ->  read backwards
 *
 * The RIGHTMOST destination word, for the same reason the forward split
 * takes the last one: "i need to book a taxi from kitty to diamond" holds a
 * ` to ` inside its noise, and the earliest one would make that sentence
 * look reversed and hand back "book a taxi" as the destination.
 *
 * BOTH HALVES OR NEITHER. A reversed reading that leaves one end empty is a
 * worse answer than the forward one, which at least names a place, so it is
 * refused and the forward split runs instead.
 */
function readEndsReversed(said: string): { from: string; to: string } | null {
  const low = said.toLowerCase();
  const onward = markerAt(low, ONWARD, true);
  if (!onward) return null;
  const back = markerAt(low.slice(onward.after), BACKWARD, false);
  if (!back) return null;
  const to = pare(said.slice(onward.after, onward.after + back.at));
  const from = pare(said.slice(onward.after + back.after));
  // A `from` CONNECTIVE IS BELIEVED, even where nothing is left of the
  // destination. `readEndsConveyed` already says this about a convey verb
  // and this reading did not, so it gave up whenever the clause between the
  // two connectives pared away to nothing - and the FORWARD reading then
  // won and put the pickup in the destination slot.
  //
  // Measured, in the shape the shop's own /r/PARCEL sticker writes: "Parcel
  // to send from Stabroek Market, please." came back as a pickup called
  // "Parcel" and a destination of Stabroek Market, so the one place on the
  // sticker became where the parcel was GOING. 1 of 440 priced places read
  // correctly; "i have a parcel to send from X" and "package to send from
  // X" were 0 of 440. It turned on nothing more than `send` being a word
  // this module pares away and `go` not being one, which is why "i want to
  // go from X" was right all along at 440 of 440.
  //
  // A destination of nothing is an honest answer: the message named one end
  // with a connective that can only mean pickup, and the caller asks for the
  // other separately.
  if (!from) return null;
  return { from, to };
}

/**
 * "TAKE ME TO GROVE" — the verbs that mean carry me somewhere.
 *
 * Nobody has ever said "take me" about where they already are. The place in
 * a sentence that opens with one of these is the DESTINATION, always, and
 * that is a fact about the words rather than a guess about the passenger.
 *
 * TWO WORDS, NEVER THE BARE VERB, and the measurement is why. Across the
 * 2,852 names in the tariff, the landmark book and the street book, not one
 * begins with any phrase below — but `drive` alone appears in 49 of them
 * because it is a street-type word (Bluebell Drive, Ben Proffit Drive),
 * `drop` in two, `out` in one and `me` in one, `forget me not street`. The
 * same reasoning the header gives for keeping `transport` out and
 * `transport from` in.
 *
 * `tek` and `carry` are here because they are how it is said in Guyana.
 */
const CONVEY = [
  'drop me off', 'drop us off', 'take me off',
  'take me', 'take us', 'tek me', 'tek meh', 'tek us',
  'carry me', 'carry us', 'bring me', 'bring us',
  'drive me', 'drive us', 'drop me', 'drop us',
];

/**
 * Where the convey verb sits, or -1.
 *
 * ONLY AT THE FRONT, where everything before it pares away to nothing. That
 * is what lets "please take me to grove" and "can you take me to grove"
 * through while refusing to find a convey verb buried in the middle of a
 * sentence that is doing something else.
 *
 * Longest first, so `drop me off` is found before `drop me` and the `off`
 * does not survive into the destination.
 */
function conveyAt(said: string): { after: number } | null {
  const low = said.toLowerCase();
  for (const verb of CONVEY) {
    let at = low.indexOf(verb);
    while (at >= 0) {
      const ends = at + verb.length;
      const clean = ends === low.length || low[ends] === ' ' || low[ends] === ',';
      if (clean && pareClause(said.slice(0, at)) === '') return { after: ends };
      at = low.indexOf(verb, at + 1);
    }
  }
  return null;
}

/**
 * A message that asks to be TAKEN somewhere, read as a destination.
 *
 * REPORTED AS "take me to grove gives a junk pickup", and measured before
 * anything was changed: of 29 ways of saying it, **20 read wrongly**. Two
 * different faults wearing one shirt.
 *
 *   take me to grove        pickup: "take me".   destination: Grove.
 *   drop me at grove        pickup: GROVE.       destination: none.
 *
 * The first is noise the paring list had never been taught — `pick me up`,
 * `collect me` and `come for me` were all in it and `take me` was not — and
 * it costs a question: the shop says it does not know where "take me" is.
 *
 * THE SECOND IS THE ONE A BOOKING CANNOT SURVIVE, and it is the same fault
 * `readEndsReversed` exists for: the destination became the pickup. `at` is
 * not a connective, so nothing split the sentence, the whole of it pared
 * down to `grove`, and `grove` came back as where the passenger is standing.
 * The fare is priced from the pickup and the car is sent to the destination,
 * so a car goes to Grove to collect somebody who is waiting to be driven
 * there. `take me grove` and `take me 2 grove` are the same shape with no
 * connective at all.
 *
 * So the verb is read for what it means. What follows it goes through the
 * ordinary reading, and then:
 *
 *   - A `from` CONNECTIVE IS BELIEVED. "take me from kitty to grove" and
 *     "take me to grove from kitty" both name a pickup outright and both
 *     keep it. This is the only thing that can name one here.
 *   - WITHOUT ONE, THE PICKUP IS DROPPED, because after a convey verb there
 *     is nothing a pickup could be made of. `take me down to grove` leaves
 *     `down`; `drop me at grove` leaves nothing but the destination.
 *   - AND THE ONE PLACE IS THE DESTINATION when no connective split it at
 *     all, which is what moves `grove` from the wrong end to the right one.
 */
function readEndsConveyed(said: string): { from: string; to: string } | null {
  const convey = conveyAt(said);
  if (!convey) return null;
  const rest = said.slice(convey.after).trim();
  if (!rest) return null;

  const low = rest.toLowerCase();
  const onward = markerAt(low, ONWARD, true);
  const back = markerAt(low, BACKWARD, false);

  // A `from` CLAUSE AND NO ONWARD WORD, which is its own shape and was the
  // one case this function got wrong on its first writing: "drop me off at
  // grove from kitty". Nothing split it, so the whole of `at grove from
  // kitty` pared down to one string and came back as BOTH ends at once,
  // naming neither. The convey verb has already said which end is which, so
  // the `from` is the only cut needed: destination in front of it, pickup
  // behind.
  //
  // Caught by reading the output rather than by the check beside it, which
  // compared with `includes` and passed a string holding both place names.
  if (back && !onward) {
    const to = pare(rest.slice(0, back.at));
    const from = pare(rest.slice(back.after));
    if (to && from) return { from, to };
  }

  // Otherwise through the same two readings every other message gets, so a
  // convey verb does not become a second place for the connective rules to
  // live.
  const reversed = readEndsReversed(rest);
  const ends = reversed ?? readEndsForwards(rest);

  // A `from` CONNECTIVE IS THE ONLY THING THAT CAN NAME A PICKUP HERE.
  // Without one there is nothing after a convey verb a pickup could be made
  // of, so whatever the split left in front is dropped: `take me down to
  // grove` leaves `down`, and `drop me at grove` leaves the destination
  // itself, sitting at the wrong end.
  const to = ends.to || ends.from;
  if (!to) return null;
  return { from: back ? ends.from : '', to };
}

/**
 * Splits a message into the place somebody is leaving and the place they are
 * going, where it can.
 *
 * The LAST occurrence of the connective, not the first: "i need to book a
 * taxi to kitty" holds ` to ` twice, and the first one makes the pickup
 * "i need" and the destination "book a taxi to kitty". Taking the last
 * leaves "i need to book a taxi", which pares away to nothing — so the
 * message correctly yields a destination and no pickup.
 */
/**
 * A Chinese sentence rewritten so the connectives can be seen.
 *
 * CHINESE WRITES NO SPACES, and every marker in the two lists above carries
 * one, so none of them could ever match. Measured: "\u6211\u5728Kitty\uff0c\u8981\u53bbDiamond" - I am
 * in Kitty, going to Diamond - was read as a pickup in LITTLE DIAMOND, which
 * is neither end of that trip, and no destination at all. A car to the wrong
 * village and a fare from a third one.
 *
 * The village names themselves are written in Latin letters here, in Guyana,
 * so what sits around them is connective glue and nothing else. Turning that
 * glue into the English words the reader already knows is cheaper and far
 * safer than teaching every split to count characters.
 */
function chineseEndsInEnglish(said: string): string {
  if (!/[\p{Script=Han}]/u.test(said)) return said;
  return said
    .replace(/[\uff0c\u3001\u3002\uff1b]/gu, ' , ')
    .replace(/\u6211\u73b0\u5728\u5728|\u6211\u73b0\u5728|\u6211\u5728|\u4ece|\u81ea/gu, ' from ')
    .replace(/\u8981\u53bb|\u60f3\u53bb|\u53bb|\u5230|\u5f80|\u524d\u5f80/gu, ' to ')
    .replace(/\s+/gu, ' ')
    .trim();
}

export function readEnds(text: string): { from: string; to: string } {
  const said = chineseEndsInEnglish(String(text ?? '').replace(/\s+/g, ' ').trim());
  if (!said) return { from: '', to: '' };

  // ASKED TO BE TAKEN SOMEWHERE, first of the three, because it is the only
  // reading that knows which END the place belongs to from the verb rather
  // than from a connective — and the other two cannot tell "drop me at
  // grove" from somebody standing in Grove. See `readEndsConveyed`.
  const conveyed = readEndsConveyed(said);
  if (conveyed) return conveyed;

  // SAID THE OTHER WAY ROUND, next, because the forward split below cannot
  // tell the two apart — it reads "to X from Y" as a pickup called X. See
  // `readEndsReversed` for what that cost.
  const reversed = readEndsReversed(said);
  if (reversed) return reversed;

  // A PICKUP WHOSE NAME HOLDS THE WORD "TO".
  //
  // Two names in the landmark book do: `Bus To Lethem` and `High Commission
  // of Belize To the Co Operative Republic of Guyana`. The forward split
  // below takes the connective INSIDE the name, so "Taxi from Bus To
  // Lethem, please." - a printed code stuck to that very stand - came back
  // as a pickup of Bus and a destination of Lethem, a town 400 km up the
  // trail. Measured over every place a code can be stamped with, those two
  // were the last names of 3,338 still read wrongly.
  //
  // AFTER the reversed reading and not before it, which is where this was
  // first put and what it cost: "to Clonbrook from Alexander Village" names
  // a destination outright, and a rule that believes the whole of a `from`
  // clause threw Clonbrook away. The reversed reading owns that shape, so
  // this only ever sees a sentence it has already declined.
  //
  // Asked only where the whole of what follows a `from` is one name the
  // books hold. "taxi from Kitty to Grove" is not, so it reads as it always
  // did and the forward split below has it.
  const wholeName = pickupNamedWhole(said);
  if (wholeName) return { from: wholeName, to: '' };

  return readEndsForwards(said);
}

/** Everything after a `from`, where all of it is one name the books hold. */
function pickupNamedWhole(said: string): string | null {
  const back = markerAt(said.toLowerCase(), BACKWARD, false);
  if (!back) return null;
  const after = pare(said.slice(back.after));
  return after && isAName(after) ? after : null;
}

/**
 * The plain reading: pickup, connective, destination.
 *
 * Split out of `readEnds` so `readEndsConveyed` can run it over what follows
 * the verb without re-entering the convey check and finding the same verb
 * again.
 */
function readEndsForwards(said: string): { from: string; to: string } {
  const low = said.toLowerCase();
  for (const word of ONWARD) {
    const at = low.lastIndexOf(word);
    if (at <= 0) continue;
    return {
      from: pare(said.slice(0, at)),
      to: pare(said.slice(at + word.length)),
    };
  }
  // No connective at all: one place, if any, and it is where they are. A
  // passenger who writes "giftland" when asked where they are has answered
  // the question they were asked; which end it belongs to is the caller's
  // business and not this function's guess.
  return { from: pare(said), to: '' };
}

/**
 * What the base makes of one end — through the SAME call that prices a
 * booking, so the two can never disagree.
 *
 * Ambiguity is read first. `priceableEnd` hands the words back unchanged for
 * a landmark standing in two villages, which would otherwise look like "not
 * known" when it is really "which one".
 */
export function resolveEnd(said: string, pin: Pin = null): End | null {
  const words = String(said ?? '').trim();

  // A PIN THE SHOP IS ALREADY HOLDING, where no words name this end.
  //
  // The pin machinery was sound and this module was not using it: it asked
  // `priceableEnd` with a null pin every time, so a passenger who sent their
  // location and then typed "going to Diamond" was reported as having named
  // no pickup — while the base was holding a coordinate that places them
  // inside half a kilometre.
  if (words === '') {
    if (!pin) return null;
    const fromPin = priceableEnd('', pin);
    if (!fromPin.place) return null; // beyond the pin tolerance; not a place
    const zone = findZone(fromPin.place);
    return zone.kind === 'found'
      ? { kind: 'settled', said: '', place: zone.match.place, fromPin: true }
      : null;
  }

  // A SPAN THAT IS NOTHING BUT A SERVICE WORD IS NOT A PLACE, whatever the
  // books say about it.
  //
  // `data/streets.csv` holds `parcel avenue,Vryman's Erven,0.05` - a real
  // street in New Amsterdam - and the street book matches on a leading word,
  // so the bare word "Parcel" settled to Vryman's Erven. The shop's own
  // /r/PARCEL sticker writes "Parcel to send, please." and that INVENTED a
  // pickup a hundred kilometres from the customer, with a fare to match,
  // from a message that named no place at all.
  //
  // It is the span being the WHOLE word, not merely containing one. Parcel
  // Avenue, Bourda Market and Asian Restaurant are places and stay places;
  // only a span that IS the choice is refused. Checked over all 2,852 names
  // in the tariff, the landmark book and the street book: not one of them is
  // exactly a service word, and `the books never name a service outright`
  // in the suite fails if an import ever adds one.
  //
  // `unknown` rather than null, because that is what it is - a span the
  // books do not place - and null here means "no words were said".
  if (parseServiceChoice(words)) return { kind: 'unknown', said: words };

  // A LANDMARK standing in two villages. Asked about, never chosen between.
  const areas = areasForLandmark(words);
  if (areas.length > 1) {
    const places = areas.map((a) => a.place);
    const same = onlyOneFare(places);
    if (same) return { kind: 'settled', said: words, place: same };
    return { kind: 'which', said: words, places };
  }

  // A VILLAGE NAME that means two villages, which is a different book and a
  // different question from the one above. The tariff was disambiguated on
  // purpose — Bush Lot Corentyne and Bush Lot West Coast Berbice, Friendship
  // East Coast and Friendship East Bank — precisely so a passenger could be
  // asked which, and `familyFor` is the one copy of that rule.
  const family = familyFor(words);
  if (family.length > 1) {
    const places = family.map((z) => z.place);
    const same = onlyOneFare(places);
    if (same) return { kind: 'settled', said: words, place: same };
    return { kind: 'which', said: words, places };
  }

  // The whole phrase first, so an address finds its own village before any
  // clause of it is tried on its own.
  //
  // UNLESS the tariff only got there by guessing at the spelling of a street
  // the shop has written down. See `aStreetTheTariffMisread`.
  const direct = throughTheTariff(words);
  if (direct && !aStreetTheTariffMisread(words, direct)) {
    return { kind: 'settled', said: words, place: direct };
  }

  // A VILLAGE THE SHOP HAS ON THE MAP BUT DOES NOT PRICE.
  //
  // REPORTED FROM THE LIVE BASE. A passenger asked to be collected from
  // "Pearl" and was told "Pearl it is, pickup from Sarah Johanna" - a
  // different village, a kilometre up the East Bank. Pearl is a real place
  // and the shop holds its road distance, 25.2 km; what it does not hold is
  // a FARE for it. So every book came back empty and the short-name rule in
  // `settleOne` had the last word: exactly one landmark name begins with
  // "pearl", Pearl Assembly of God Church, and that church is filed under
  // Sarah Johanna. The village was renamed to its neighbour by a church.
  //
  // A NAME THE SHOP HAS PLACED ON THE MAP IS THAT PLACE. It is not the
  // first word of a building that happens to stand near it, and it is not a
  // near-spelling of the next village along. Where the tariff cannot price
  // it the honest answer is that no fare is set yet - which sends the model
  // to ask which area it is in, the same question the other fifty-eight
  // unpriced places on the map already get. Renaming it is worse than
  // asking: it quotes a fare from the wrong village and sends a car there.
  //
  // MEASURED: of the 60 places the shop has a road distance for and no fare,
  // exactly two were being renamed - Pearl to Sarah Johanna and Coldingen to
  // Non Pareil. This is the whole of that class.
  //
  // Only the WHOLE phrase, and only when the tariff is silent. "Lot 20
  // Coldingen" still goes through every book below, and a village the
  // tariff prices is priced.
  // BELOW THE TARIFF AND BELOW BOTH AMBIGUITY RULES, which is the whole
  // care of where it sits. Written at the top of this function it answered
  // ahead of them and cost fourteen answers instead of two: Bush Lot,
  // Friendship, Queenstown, Union and nine more are on the map AND stand for
  // two or three priced villages each, and those are questions the tariff
  // was disambiguated on purpose to ask. A coordinate does not outrank a
  // fare, and it does not outrank a question either. It outranks a GUESS,
  // which is everything below this line.
  if (!direct && coordsFor(words)) {
    return { kind: 'unknown', said: words, onTheMap: true };
  }


  // THE STREET BOOK, which this module was not reading at all — so the note
  // said "not a street the base knows" about 1,832 streets it does know,
  // and the agent was told to ask which area a street was in while the
  // answer sat in a file.
  //
  // Before the short-name rule below, and that order is the whole of the
  // fix. "camp street" is in five wards; it is also the first two words of
  // `camp street prison`, which stands in Newburg. The prefix rule got there
  // first and answered Newburg — one ward, confidently, for a street that
  // runs through five. A street is a street, and the street book is what
  // knows about streets.
  if (looksLikeAStreet(words)) {
    const wards = areasForStreet(words);
    // Asked once and kept. It runs the book's near matcher over every name
    // it holds, and this branch used to ask it twice over.
    const filed = streetAsFiled(words);
    if (wards.length === 1) {
      return { kind: 'settled', said: words, place: wards[0]!.place };
    }
    if (wards.length > 1) {
      // One fare across every candidate means the question cannot change the
      // answer: Brickdam is Bourda or Werk-en-Rust and both are $500.
      const same = onlyOneFare(wards.map((w) => w.place));
      if (same) return { kind: 'settled', said: words, place: same };
      // Otherwise it is worth asking, because guessing is how a car goes to
      // the wrong end of a street somebody has already named correctly.
      // Three at most, most seen first, which is what `askWhichArea` offers.
      return { kind: 'which', said: words, places: wards.slice(0, 3).map((w) => w.place) };
    }
    // KNOWN, BUT EVERYWHERE — which is not the same as never heard of, and
    // telling a passenger the shop has never heard of Main Street is how
    // this agent came to "not seem to know the streets that well".
    //
    // `areasForStreet` returns nothing for a street in more than six wards
    // with no delivery to prove one of them: "Railway Embankment Road" runs
    // through 28 villages, and offering three of them is a guess dressed as
    // a question. That is right for the picker and wrong as a verdict —
    // Main Street is in ten wards from Cummingsburg to Amelia's Ward, and
    // the base knows it perfectly well.
    //
    // So the two are told apart, because they deserve different questions.
    // "I don't know Thirst Park, which area is it in?" against "Main Street
    // runs through a lot of the country — which one are you near?". The
    // second confirms the words were understood, which is the whole point.
    if (filed) {
      // Even here the choice may not matter. Hadfield Street stands in seven
      // Georgetown wards and every one of them is $500 — too many to OFFER,
      // and nothing to ask about. `everyWardForStreet` holds nothing back,
      // which is what deciding needs and what offering must not have.
      const same = onlyOneFare(everyWardForStreet(words));
      if (same) return { kind: 'settled', said: words, place: same };
      return { kind: 'everywhere', said: words };
    }

    // OR THE STREET-TYPE WORD IS THE WRONG ONE, which is most of a street
    // name typed right. See `aStreetUnderAnotherWord`.
    //
    // OUT OF THE STREET BOOK ALONE, and that is the whole care of it. The
    // obvious way to write this was to resolve the bare name through this
    // same function — and that hands it back to the TARIFF, which answers a
    // bare village name and undoes everything above. Measured: it turned 174
    // honest "I don't know"s into confident village fares, `crabwood road`
    // into Crabwood Creek $17,900 where the book says MacKenzie, `canal road`
    // into Canal Number One $4,500 where the book says North Ruimveldt $500.
    // Somebody who wrote a street-type word asked about a STREET.
    // `filed` is null by here: the test above returned when it was not.
    const another = aStreetUnderAnotherWord(words, filed);
    if (another.length > 0) {
      const under = outOfTheStreetBook(another, words, withoutItsStreetWord(words));
      if (under) return under;
    }

    // A street-shaped phrase the book has never heard of is unknown. It must
    // NOT fall through to a landmark prefix: that is the camp street fault.
    return { kind: 'unknown', said: words };
  }

  // A STREET NAMED WITHOUT ITS STREET-WORD, which is how people name one.
  //
  // Nobody says "Brickdam Street". `streetKey` needs a street-type word as a
  // word of its own, so `\bdam\b` cannot see one inside "brickdam" and the
  // bare name reached nothing — for a main Georgetown thoroughfare with the
  // police station, the ministries and the cathedral on it.
  //
  // Dropping the street-word makes 832 of the book's 1,154 streets reachable
  // bare and leaves 220 ambiguous, which are mostly the numbered ones, where
  // `10th` is both an avenue and a street and must stay a question.
  //
  // BELOW THE TARIFF, so a village still wins: "Diamond" is a village and
  // not `diamond street`. And ABOVE the landmark prefix rule, because
  // "brickdam" must be the street rather than the first word of whatever
  // building happens to stand on it — the camp street fault again, which is
  // the one this module has already made once.
  const bareFits = streetsFromBareName(words);
  const bare = bareFits.length === 1 ? bareFits[0]! : null;
  const asABareName = outOfTheStreetBook(bareFits, words, words);
  if (asABareName) return asABareName;

  const whole = settleOne(words);
  if (whole) return { kind: 'settled', said: words, place: whole };

  // Then CLAUSE BY CLAUSE, last first, because that is where people put the
  // place: "need a car, am by giftland". Last first and not first-last, so
  // "Lot 20 Garnet Street, Kitty" is priced from Kitty rather than from
  // whatever a street name happens to match.
  //
  // `said` stays the whole phrase either way — the note must report what the
  // passenger actually wrote, and the street is what the chauffeur looks for.
  if (words.includes(',')) {
    for (const clause of words.split(',').map((c) => c.trim()).filter(Boolean).reverse()) {
      const place = settleOne(clause);
      if (place) return { kind: 'settled', said: words, place };
    }
  }

  // NOTHING SETTLED. Before calling it an unknown PLACE — which sends the
  // agent off asking which area it is in — check that it is the kind of
  // thing somebody would type as a place at all. "ok thanks" is not.
  if (NOT_A_PLACE.has(words.toLowerCase())) return null;

  // A NAME MANY BUILDINGS SHARE, which is not an unknown at all.
  //
  // REPORTED FROM THE LIVE BASE. A passenger asked to be collected from
  // Republic Bank and was answered:
  //
  //     "There are a few Republic Banks about, and I don't have that one on
  //      file — which area is it in?"
  //
  // The shop holds THIRTEEN. This function had told the model the words were
  // "NOT in the tariff, not in the landmark book, and not a street the base
  // knows", because the book is read by whole name and no building is called
  // just "Republic Bank" — and the model repeated it, politely and falsely.
  //
  // `placesOfTheFamily` is the book read by the words a person actually
  // says, and its answer belongs in the note the model gets as much as in
  // the base's own question. Reported as `which`, which is the kind already
  // built for a landmark standing in two villages: the model knows how to
  // word it, it carries the villages, and it asks instead of apologising.
  //
  // Below the street tests, never above, for the reason the comment two
  // hundred lines up gives: a street-shaped phrase the book has never heard
  // of must not fall through to a landmark prefix.
  const shared = placesOfTheFamily(words);
  if (shared.length > 1) {
    const places = shared.map((a) => a.place);
    const same = onlyOneFare(places);
    if (same) return { kind: 'settled', said: words, place: same };
    return { kind: 'which', said: words, places };
  }
  // One village holding the whole family is an answer, not a question —
  // every high commission in the country is in Kingston.
  if (shared.length === 1) {
    return { kind: 'settled', said: words, place: shared[0]!.place };
  }

  return { kind: 'unknown', said: words };
}

/**
 * Whether the tariff reached this name by GUESSING AT ITS SPELLING while the
 * street book holds those very words.
 *
 * A LETTER OF SLACK IS A QUARTER OF A FOUR-LETTER NAME, and the tariff is
 * full of four-letter villages a hundred kilometres apart. So the shop was
 * pricing:
 *
 *     main   -> Tain, Corentyne       $12,500   (Main Street, Cummingsburg, $500)
 *     high   -> Nigg, Corentyne       $12,000   (High Street, Kingston, $500)
 *     cross  -> Ross, Essequibo        $7,700   (Cross Street, Werk-en-Rust, $500)
 *     white  -> Whim, Corentyne       $12,800   (White Street, Kingston, $500)
 *     nora   -> Dora, Linden highway   $4,500   (Nora Street, East La Penitence, $500)
 *     pope   -> Hope, East Coast       $2,800
 *
 * — thirty-two names in all, every one of them a street in the shop's own
 * street book, and every one of them priced as a village in another county.
 * Reported as "regent, main and 10th reach nothing"; main reached worse than
 * nothing.
 *
 * MEASURED, because the tariff matcher is the wrong place to fix this. A
 * first-letter rule in `findZone` was tried and made things worse: the right
 * answer got rejected and a worse one took its place, so wrong answers across
 * every single-keystroke slip went from 36 to 326. The matcher's slack is
 * right for villages; what is wrong is asking it about a street at all.
 *
 * So nothing in the tariff moves. This asks three questions of the answer it
 * already gave, and only overrides when all three say so:
 *
 *   1. Was it a SPELLING guess — `distance > 0`? AND did that guess need a
 *      letter the NAME'S OWN LENGTH DID NOT PAY FOR, or ACCOUNT FOR LESS
 *      THAN WAS TYPED? Every part of this was wrong once; see below.
 *   2. Is the tariff what answered, rather than a landmark that happened to
 *      settle the same end?
 *   3. Does the STREET BOOK hold these exact words — bare, as `regent` holds
 *      `regent road`, or in full, as `crown dam` is itself a key?
 *
 * And then one more, which is why it corrects 31 of the 32 rather than all of
 * them: the override is skipped when the book lands in the very place the
 * tariff guessed. `schoonard street` stands in Schoonord, so `schoonard` ->
 * Schoonord is harmless and is left alone.
 *
 * CHARITY IS NOT EVIDENCE, and getting that wrong is what made this rule take
 * $10,800 off MacKenzie. Reported as "check the mckenzie one".
 *
 * `allowance` gives every word of a tariff name at least one letter of slack,
 * on top of the one per seven its length earns. Without that floor a
 * four-letter village could never be misspelled at all and `Hope` would have
 * to be typed perfectly. But the floor is a charity:
 *
 *     Tain        4 letters, earns 0, forgiven 1   a QUARTER of the name
 *     MacKenzie   9 letters, earns 1, forgiven 1   a letter in nine
 *
 * `main` -> Tain is the charity spending itself. `mckenzie` -> MacKenzie is a
 * nine-letter name missing a letter, which is what the slack is FOR — and
 * MacKenzie is half of Linden, the second town in the country, while
 * `mckenzie street` is one residential street in Shieldstown on the West
 * Coast Berbice. The first version of this rule asked only whether the tariff
 * had guessed at all, so it sent that passenger to the wrong county.
 *
 * So the first question is `distance > slackEarned(target)`: the match must
 * stand on the slack the name earned, and the floor cannot carry it. Measured
 * over every bare form and every key in the street book — 44 names reach this
 * rule, 40 still override, and the 4 handed back to the tariff are:
 *
 *     ballfield            Grant 1803 $17,900  ->  Belfield       $3,200
 *     mckenzie             Shieldstown $10,200 ->  MacKenzie     $10,800
 *     pattenson main       asked which of 3    ->  Pattensen        $800
 *     pattenson main road  asked which of 3    ->  Pattensen        $800
 *
 * `ballfield` is the worse of the two: `ballfield street` is five ways around
 * 5.84N 57.15W, at the far end of the Corentyne, so somebody who meant
 * Belfield on the East Coast — 130km away and $3,200 — was quoted $17,900.
 *
 * It is the DISTANCE against the earned slack and not merely whether the name
 * earned any, because `plantation walk` -> Plantain Walk is two letters out of
 * a name that earned one. One of those two was charity, so it is still
 * overridden to Beterverwagting.
 *
 * A WORD OF A NAME IS NOT THE NAME, which is the other half, and the other
 * thing this had wrong. Reported: "check the ballfield and pattenson ones".
 *
 * `pattenson main road` was handed to Pattensen $800 on the claim that it is
 * the main road through Pattensen. IT IS NOT, and the map says so plainly:
 *
 *     Pattenson Main Road   27 ways, 6.7925N to 6.8092N along 58.125W
 *     Pattensen             relation 11212241, 6.81727N 58.11944W
 *
 * — the road runs through SOPHIA, whose marker it passes 0.17km from, and
 * Pattensen the village is one to three kilometres off its northern end.
 * OSM spells the road `Pattenson` with an O and the village `Pattensen` with
 * an E, the shop's tariff carries the village, and somebody who types
 * `pattenson main road` has written THE STREET'S EXACT NAME. The one-letter
 * resemblance between the two is a coincidence of spelling, not a typo.
 *
 * What gives it away without knowing any of that geography: the tariff
 * matched ONE word of the three. `findZone` already refuses a near spelling
 * when what is left over could itself be a place — but `main` and `road`
 * name nothing, so nothing stopped it. A guess that explains a third of what
 * somebody wrote does not outrank a book that explains all of it.
 *
 * AND THAT ALONE IS A WORSE RULE THAN THE ONE IT FIXES, which is why the
 * `distance === 0` line above it is not a tidying-up. Asked of every match
 * rather than only of spelling guesses, "did it account for everything
 * typed" moves 63 names, and most of them it moves are right where they are:
 *
 *     enmore estate        Enmore $2,200      ->  Haslington $2,800
 *     tain koker           Tain $12,500       ->  Miss Phoebe $12,500
 *     ogle airstrip        Ogle $1,000        ->  Goedverwagting $1,000
 *     vreed-en-hoop street Vreed-en-Hoop      ->  Plastic City
 *     vryheid's lust road   Vryheid's Lust      ->  Better Hope
 *
 * Enmore Estate is in Enmore. Tain Koker is in Tain. Ogle Airstrip is in
 * Ogle. A STREET NAMED AFTER THE VILLAGE IT RUNS THROUGH is the commonest
 * kind of street name in Guyana, and it was this same family of names that
 * killed the first version of this whole rule. They reach their village at
 * `distance 0` — the words typed, exactly — and a name typed exactly is not
 * a guess however much else is in the phrase.
 *
 * So the word count is asked ONLY of a spelling guess. Measured that way it
 * moves two names, and they are the two: `pattenson main` and `pattenson
 * main road`, back to Sophia / Lahama Park / Plaisance, which is a WHICH
 * WARD question and the honest one — the road is 1.9km long and runs past
 * three markers at three fares.
 *
 * 44 names reach this rule and 42 override. The two that stay with the
 * tariff are `mckenzie` and `ballfield`, both one word answering one word.
 *
 * A VILLAGE IN A STREET'S NAME IS NOT THE STREET'S VILLAGE, and this is what
 * the 63 were really showing. Reported: "do the john smith one".
 *
 *     john smith           New Haven $500        priced as John    $12,600
 *     spring view avenue   Festival City $500    priced as Spring Garden $17,000
 *     diamond new scheme   Great Diamond $1,800  priced as New Scheme $17,200
 *     rupert craig         the East Coast highway  priced as Craig, East Bank
 *
 * Every one of those is a street whose name HAPPENS TO CONTAIN a village,
 * matched on that word EXACTLY, so no spelling rule can ever see it. `John`
 * is a village on the Corentyne and `John Smith Street` is in New Haven,
 * Georgetown, a hundred and ten kilometres away. The shop was charging
 * $12,600 for a $500 fare — the biggest single mispricing this module has
 * found — and the word count cannot tell it from Enmore Estate.
 *
 * SO IT IS ASKED OF THE MAP, which is the one thing that can tell them apart.
 * Both the village the tariff named and the ward the book filed the street
 * under are tariff places, and `place-coords` holds a coordinate for 151 of
 * them. A street named after the village it runs through is IN that village.
 * A street whose name merely contains one is not:
 *
 *     enmore estate road    Enmore       -> Haslington           0.9 km
 *     tain koker road       Tain         -> Miss Phoebe          0.5 km
 *     vryheid's lust road   Vryheid's Lust -> Better Hope        0.6 km
 *     ogle airstrip         Ogle         -> Goedverwagting       5.8 km
 *     second cross street   Second Compound -> Woodley Park      7.8 km
 *     crane place           Crane        -> South Ruimveldt Park 8.4 km
 *     --------------------------------------------------- the gap ----------
 *     street peter's street  Peter's Hall   -> Triumph           14.4 km
 *     rupert craig          Craig        -> 28 East Coast wards 14.6 km
 *     unity place           Unity        -> Tucville           23.3 km
 *     d'andrade street      D'Edward     -> Newtown            89.1 km
 *     john smith            John         -> New Haven         109.7 km
 *     diamond new scheme    New Scheme   -> Great Diamond     146.6 km
 *
 * THE GAP IS REAL AND IT IS WIDE, which is the whole reason this rule is
 * allowed to exist at all. Of the 60 names that reach the test, the nearest
 * one that should move is 14.4 km out and the furthest one that should stay
 * is 8.4 km, with NOTHING in between. The threshold is not a balancing act:
 * any figure from 9 to 14 picks out the same 26 names.
 *
 * 26 names move. Four are the family that was reported; the rest are the same
 * fault in different clothes, and one group is worth naming because it runs
 * the same way the reported ones do — the tariff matching a FRAGMENT OF A
 * WARD NAME and undercharging by a county:
 *
 *     south first street    South Ruimveldt $500  ->  Rose Hall  $12,200
 *     hossana street south  South Ruimveldt $500  ->  Rosignol   $10,100
 *     ali street (north)    North Ruimveldt $500  ->  Rosignol   $10,100
 *
 * The map holds `south first street` in Rose Hall and NOWHERE ELSE. `south`
 * is half of a ward name and names no place on its own, so the shop was
 * quoting Georgetown's cheapest fare for a street in Berbice.
 *
 * WHAT IT COSTS, and it is small for once. `crane place` stays at Crane
 * $3,000 though the book files it in South Ruimveldt Park at $500 — 8.4 km is
 * across the Demerara and inside the gap, so the rule does not reach it. And
 * `second cross street` stays at Second Compound $8,200 against Woodley Park
 * $9,000, 7.8 km and $800 apart. Both are left where they are rather than
 * narrowing the gap to catch them, BECAUSE THE GAP IS THE EVIDENCE, and
 * spending it to recover $800 would leave the other 26 standing on a figure
 * somebody chose.
 *
 * WHAT IT COSTS. `johns dam` asks instead of answering John $12,600, because
 * the book holds `johns dam road` and not `johns dam`.
 *
 * AND WHAT IS STILL A JUDGEMENT. Bare `ballfield` is not measured, it is
 * decided: in Guyana a ball field is a playing field, and the map holds
 * `Ball Field` in Georgetown, `Plaisance Ball Field`, `Stanleytown
 * Ballfield`, `Belfield Ground` and a node called `To ball field`. None of
 * them reached the landmark book, because that book was read off amenity
 * kinds and these are pitches and ways. So the shop cannot yet know that
 * `ballfield` names a KIND OF PLACE the way it knows `hospital` does, and
 * until it can, the question is only which silent guess is the smaller
 * error: Belfield is 23km out at $3,200, Grant 1803 is 160km out at $17,900,
 * and there is a ball field in Belfield.
 */
function aStreetTheTariffMisread(words: string, answered: string): boolean {
  const zone = findZone(words);
  if (zone.kind !== 'found') return false;
  if (zone.match.place !== answered) return false;

  // The book holds the words exactly when `nearestKnownStreet` hands back
  // the very key that was typed. Anything else is the street book's OWN near
  // match, and two matchers guessing at once is not an improvement.
  //
  // First of all the tests, because it is the cheapest gate and because the
  // geography below needs the wards it finds.
  const typed = streetKey(words);
  const filed = streetAsFiled(words);
  const exact = typed !== '' && filed === typed;
  const keys = streetsFromBareName(words);
  if (keys.length === 0 && exact) keys.push(typed);
  // Or the street-type word is the wrong one. `spring view street` is
  // `spring view avenue` with the commonest road word in Guyana on the end of
  // it, and without this line the whole rule above is lost to a one-word slip
  // — $16,500 of it on that name alone.
  if (keys.length === 0) keys.push(...aStreetUnderAnotherWord(words, filed));
  if (keys.length === 0) return false;

  const wards = [...new Set(keys.flatMap((key) => everyWardForStreet(key)))];
  // The guess landed where the street is anyway, so there is nothing to
  // correct: `schoonard street` stands in Schoonord.
  if (wards.includes(answered)) return false;

  // `soundalike` because that is the form `findZone` measured the distance
  // against, and a name can change length on the way through it.
  // Word counts off the SAME soundalike forms, not off `match.words`: that
  // field is only set on the paths that search windows, and an
  // `undefined >= 1` is a silent false that would have overridden Abary,
  // Bourda and Hague Back.
  const count = (text: string) => soundalike(text).trim().split(/\s+/).length;
  const wholePhrase = count(answered) >= count(words);

  // A NAME WHOSE OWN WORDS WERE TYPED is not a spelling guess at all, so the
  // slack rule has nothing to say about it and only the map can judge it.
  if (zone.match.distance === 0) {
    // It accounted for everything typed, so it is not a fragment of what
    // somebody wrote: `republic` is Republic Park, `linden` is Linden,
    // `hope` is Hope, `craig` is Craig. Those are villages somebody named,
    // and the book having a street of the same name does not change that.
    if (wholePhrase) return false;
    return awayFromItsOwnVillage(answered, wards);
  }

  const earned = slackEarned(soundalike(answered));
  if (zone.match.distance <= earned && wholePhrase) return false;

  return true;
}

/**
 * How near the village the tariff named has to be to the street the book
 * holds, for it to be the village that street is NAMED AFTER.
 *
 * Twelve kilometres, and for once the figure is not a judgement. Of the 60
 * names that reach the test, the nearest one that should move is 14.4 km out
 * and the furthest one that should stay is 8.4 km, and there is nothing at
 * all in between — so any figure from 9 to 14 picks out the same 26 names.
 * Twelve is the middle of the gap.
 *
 * A straight line and not a road distance, on purpose. The question is not
 * how long the drive is, it is whether these are the same place, and a
 * straight line cannot be made wrong by a road the map is missing.
 */
const ITS_OWN_VILLAGE_KM = 12;

/**
 * Whether the village the tariff named is nowhere near the street.
 *
 * SILENCE WHEN IT CANNOT BE MEASURED, which is this repository's standing
 * rule about coordinates and not a new one: 151 of the priced places have a
 * coordinate anybody trusts and the rest are simply not checkable. A missing
 * coordinate means the tariff keeps its answer, because a wrong accusation
 * about somebody's own address is worse than no check at all.
 *
 * TWO WAYS IT CAN FAIL TO MEASURE, and only one of them happens today.
 *
 * The village may be unplaced, and four names reach the rule that way —
 * `1st street grove`, `2nd street grove`, `3rd street grove` and `back
 * street grove`, every one answered Grove $2,000 where the book says Craig
 * or Great Diamond. Grove has no coordinate, so the tariff keeps all four,
 * and Craig and Great Diamond are a few kilometres from Grove on the same
 * East Bank anyway.
 *
 * Or every ward could be unplaced, and NOTHING REACHES THAT. Grove is the
 * only ward in the whole street book without a coordinate, and in all four
 * cases above it is the tariff's own answer, so the first test catches them
 * before the second is asked. The `Infinity` guard is therefore unreachable
 * with today's books — which is a fact about the data and not about the code,
 * and it stays, because without it an unmeasurable name would compare
 * `Infinity > 12` and be overridden on no evidence at all. That is the one
 * failure this function exists to prevent.
 */
function awayFromItsOwnVillage(place: string, wards: string[]): boolean {
  const at = coordsFor(place);
  if (!at) return false;
  let nearest = Infinity;
  for (const ward of wards) {
    const there = coordsFor(ward);
    if (!there) continue;
    const km = straightKm(at, there);
    if (km < nearest) nearest = km;
  }
  if (nearest === Infinity) return false;
  return nearest > ITS_OWN_VILLAGE_KM;
}

/**
 * Several candidate places, narrowed to one WHERE THE CHOICE CHANGES NOTHING.
 *
 * Reported, after a day of adding questions: "this still dont seem to be easy
 * there are still lots of ambiguities". Quite right, and the fault was mine
 * for treating every ambiguity as a question worth asking.
 *
 * Brickdam runs through Bourda and Werk-en-Rust. Both are Georgetown wards.
 * Both are **$500**. So the shop asked a question that could not change its
 * own answer, and spent a message doing it — while the chauffeur navigates
 * by "Brickdam", which he was told either way, and not by the ward.
 *
 * Measured: of the 303 streets in the book that stand in more than one ward,
 * **139 — 46% — have the same fare in every one of them.** Georgetown is a
 * single flat fare and most multi-ward streets are in Georgetown.
 *
 * So the question is only asked when the answer can move the money. One fare
 * among the candidates means take the first, which the street book already
 * orders by deliveries actually made and then by nearness. Any doubt about a
 * fare — a place the tariff cannot price at all — and it is asked, because
 * an unknown is not a match.
 *
 * This decides the FARE and the dispatch band. It never touches the words,
 * so the passenger's own "Brickdam" still reaches the chauffeur's card.
 */
function onlyOneFare(places: string[]): string | null {
  if (places.length === 0) return null;
  const fees = places.map((p) => {
    const z = findZone(p);
    return z.kind === 'found' ? z.match.fee : null;
  });
  if (fees.some((f) => f === null)) return null;
  return new Set(fees).size === 1 ? places[0]! : null;
}

/**
 * Whether these words are the name of a street.
 *
 * `streetKey` is the shop's own answer to that and demands a street-type
 * word — road, street, avenue, dam, alley, scheme — which is why
 * `street Thirst Park = Ruimveldt` was refused once: "park" is not one. The
 * same rule is used here rather than a second list of street words.
 */
function looksLikeAStreet(words: string): boolean {
  return streetKey(words) !== '';
}

/**
 * A bare street name, answered OUT OF THE STREET BOOK AND NOTHING ELSE.
 *
 * `fits` are the keys the book holds of that name, `said` is what the
 * passenger wrote and is read straight back to them, and `named` is the bare
 * name itself — the two differ when this is reached through the wrong-word
 * rule, where `said` is "market avenue" and `named` is "market".
 *
 * ONE street of that name:
 *
 *   One ward, and that is the answer. More than one, and the question is
 *   asked only if it can move the money — Brickdam runs through Bourda and
 *   Werk-en-Rust, both $500, and the chauffeur is told "Brickdam" either way,
 *   so that question buys nothing. Too many wards to offer at all, but one
 *   fare among them, and there is still nothing to ask: Hadfield Street
 *   stands in seven Georgetown wards and every one is $500.
 *
 * MORE THAN ONE street of that name — reported as "regent, main, 10th reach
 * nothing", because the rule used to answer only when exactly one fitted, and
 * the book holds `regent road` AND `regent street`. 82 names out of 950, and
 * the shop was telling a passenger standing on a main Georgetown shopping
 * street that it had never heard of it.
 *
 *   NOT the Brickdam rule, and the difference is the whole of it. Regent Road
 *   and Regent Street are two DIFFERENT streets and the chauffeur cannot be
 *   sent to "Regent", so this question IS asked even when the fare is
 *   identical. And when the fare cannot move, the price goes out WITH the
 *   question instead of in the message after it, which is the exchange this
 *   module exists to save.
 *
 *   Unless the word names a kind of building, where NO fare is quoted even
 *   though every street of that name costs the same: if they meant Bourda
 *   Market rather than Market Street the figure is wrong, and a figure given
 *   before the place is known is the fault this module was written to stop.
 */
function outOfTheStreetBook(fits: string[], said: string, named: string): End | null {
  const only = fits.length === 1 ? fits[0]! : null;
  if (only) {
    const wards = areasForStreet(only);
    if (wards.length === 1) return { kind: 'settled', said, place: wards[0]!.place };
    if (wards.length > 1) {
      const same = onlyOneFare(wards.map((w) => w.place));
      if (same) return { kind: 'settled', said, place: same };
      return { kind: 'which', said, places: wards.slice(0, 3).map((w) => w.place) };
    }
    const sameWide = onlyOneFare(everyWardForStreet(only));
    if (sameWide) return { kind: 'settled', said, place: sameWide };
    return { kind: 'everywhere', said };
  }

  if (fits.length > 1) {
    const answer: End & { kind: 'whichStreet' } = { kind: 'whichStreet', said, streets: fits };
    const kinds = buildingKind(named);
    if (kinds.length >= BUILDINGS_TO_BE_A_KIND) {
      answer.buildings = kinds.slice(0, 3);
      return answer;
    }
    const same = onlyOneFare(fits.flatMap((key) => everyWardForStreet(key)));
    if (same) answer.place = same;
    return answer;
  }

  return null;
}

/**
 * The street a passenger named with the WRONG street-type word.
 *
 * Reported: "do the spring view one". `spring view avenue` was priced as
 * Spring Garden on the Corentyne, $17,000 against $500, and the rule above
 * fixed it — but only for somebody who writes "avenue". The book holds one
 * row, `spring view avenue,Festival City`, and MOST ROADS IN GUYANA ARE
 * STREETS, so "Spring View Street" is the phrase that comes to hand. It
 * reached nothing at all, the override never fired, and the whole $16,500 fix
 * was lost to a one-word slip.
 *
 * ONLY WHEN THE BOOK CANNOT PLACE THE PHRASE AS WRITTEN. The street book has
 * a near matcher of its own, and where that finds something, reaching past it
 * would be two matchers guessing at once:
 *
 *     victory street     the book finds `victor street`       LEFT ALONE
 *     waterlily street   the book finds `watterlily street`   LEFT ALONE
 *     hibuscus street    the book finds `hibiscus street`     LEFT ALONE
 *     jasmaine street    the book finds `jasmine street`      LEFT ALONE
 *     spring view street the book finds NOTHING               the bare name
 *
 * Those four matter because the naive rule — drop the word, use the bare name
 * — gets every one of them WRONG. `victory street` is Victor Street in
 * Georgetown at $500; the bare `victory` is Victory Valley in Linden at
 * $10,800.
 *
 * BUT THEY ARE NOT KEPT BY THE GUARD IN THIS FUNCTION, and saying they were
 * would be taking credit for somebody else's line. The resolver returns on
 * `filed` BEFORE it ever calls this, so all four are already answered by the
 * time the wrong-word rule is reached. What the guard here covers is the
 * OVERRIDE path, where the tariff answered and the book near-matched the
 * phrase to a different key — and exactly 5 phrases reach it that way:
 *
 *     bel air court       tariff Bel Air     book `belvoir court`
 *     diamond new dam     tariff Diamond     book `diamond sea dam`
 *     diamond sea scheme  tariff Diamond     book `diamond new scheme`
 *     meadow bank drive   tariff Meadow Bank book `meadow brook drive`
 *     meadow brook road   tariff Meadow Bank book `meadow bank road`
 *
 * ALL FIVE ANSWER THE SAME WITH THE GUARD AND WITHOUT IT, because the
 * geography test catches every one of them anyway: Bel Air and Lamaha
 * Gardens, Diamond and Great Diamond, Meadow Bank and Meadow Brook are each
 * a kilometre or two apart and well inside the gap. So the guard changes no
 * answer with today's books and no test can be written that fails without it.
 *
 * It stays because that coincidence is about where those villages happen to
 * be and not about this rule. The rule is that the street book's own opinion
 * wins, and a line that states the rule is worth more than one more village
 * moving house away from the gap.
 *
 * MEASURED over every bare name in the book against street, road, avenue,
 * lane and drive — 3,878 phrases, of which 3,688 change:
 *
 *     settled -> settled, the fare moves                   60
 *     settled -> asked which ward                          20
 *     "never heard of it" -> settled                    2,962
 *     "never heard of it" -> asked which ward              327
 *     "never heard of it" -> asked which street           283
 *     "never heard of it" -> runs everywhere                36
 *     ---------------------------------------------------------
 *     settled on a place the street book does not name       0
 *     went backwards to "never heard of it"                  0
 *
 * The 60 are the families the rule above already corrects, reached through
 * the other word: `spring view` $16,500, `john smith` $12,100, `south first`
 * $11,700 up to Rose Hall, `high palm` $11,500, `canjie pheasant` $10,400,
 * `d'andrade` $9,500, `de souza` $3,000. The 20 stop answering and start
 * asking, which is the honest move — `fort ordinance`, `pattenson main`,
 * `second bridge`, `south essequibo`, `train line`.
 *
 * The 3,608 that stop being unknown are the larger half and the reason this
 * is worth doing. The shop was telling somebody who named a real street, and
 * chose the ordinary word for it, that it had never heard of the place. That
 * is the complaint this whole module was opened on.
 */
function aStreetUnderAnotherWord(words: string, filed: string | null): string[] {
  // `filed` comes from the caller, which has already asked. Both callers
  // reach here knowing it, and asking again cost real time: `streetAsFiled`
  // and `areasForStreet` each run the book's near matcher over 1,183 names,
  // and this function was running both of them a second and third time on
  // every street-shaped phrase that failed. The 2,147-name sweep went from
  // seconds to over ten minutes before that was noticed.
  //
  // ONE of them is also enough, which is why only `filed` is passed:
  // `areasForStreet` resolves its key through the very same
  // `nearestKnownStreet`, so a street the book can place at all has a filed
  // name, and asking both was asking the same question twice.
  //
  // The book having an opinion AT ALL — including its own near match — is
  // the whole test. Where it has one, this rule does not get to argue.
  if (filed !== null) return [];
  const bare = withoutItsStreetWord(words);
  if (bare === '') return [];
  return streetsFromBareName(bare);
}

/**
 * One phrase to one priced place, by the tariff or by a name written short.
 *
 * Both paths in one function so every caller gets both. The clause loop above
 * needs the short-name rule as much as the whole phrase does — "am by
 * giftland" pares to "giftland", which is in no book under that spelling.
 */
function settleOne(words: string): string | null {
  const direct = throughTheTariff(words);
  if (direct) return direct;

  // A NAME WRITTEN SHORT. People write "giftland", "movietowne", "marriott"
  // — the first word or two of something the book holds in full. Taken only
  // when EXACTLY ONE landmark starts that way and it settles to one village:
  // "republic" begins eleven of them and is no answer, and a guess between
  // branches of a chain is the fault this whole day was spent removing.
  //
  // Five characters at least, because three-letter fragments match half the
  // book and the matcher is already generous about spelling.
  const low = words.toLowerCase().trim();
  if (low.length < 5 || low.includes(',')) return null;
  const starts = landmarkNames().filter((n) => n.startsWith(low));
  if (starts.length !== 1) return null;
  return throughTheTariff(landmarkAsAName(starts[0]!));
}

/**
 * The place the tariff would price these words from, or nothing.
 *
 * Through `priceableEnd`, which is the chokepoint a booking goes through, so
 * this module and the booking can never disagree about where somebody is.
 */
function throughTheTariff(words: string): string | null {
  const end = priceableEnd(words, null).place;
  const zone = findZone(end);
  return zone.kind === 'found' ? zone.match.place : null;
}

/**
 * Whether the message is asking for a car at all.
 *
 * Only consulted when no place was found, to tell "come for me" — which
 * wants an answer — from "thanks" and "ok", which do not.
 */
/**
 * The message with its named places taken out, for deciding what SERVICE it
 * is about.
 *
 * A PLACE NAME IS NOT A SERVICE WORD, however much it looks like one. The
 * shop's own books hold Bourda Market, Andrews Supermarket, Asian Restaurant
 * and Blue Sky Shopping Mall, so "Taxi from Bourda Market, please." matched
 * BOTH taxi and grocery, counted as ambiguous, and came back as the
 * four-service menu - no taxi, no pickup, nothing. Measured across the books
 * in the one shape a printed taxi code writes: 46 names did this.
 *
 * Only places that actually RESOLVE are removed. A span that settles to a
 * priced place or a landmark is a place; anything else is left alone, so a
 * sentence the reader cannot place is judged on every word it has.
 */
export function withoutNamedPlaces(text: string): string {
  const whole = String(text ?? '');
  if (!whole) return '';

  // A SERVICE WORD INSIDE A NAME IS PART OF THE NAME, not a request.
  //
  // FIRST, before the ends are read, because the end reader gets there
  // otherwise and takes the name away as a trip end - leaving nothing, which
  // the guard at the bottom then restores as "the places were all there
  // was". That restoration is right for a bare word and wrong for a name:
  // "Bourda Market" came back whole and the word "market" inside it was read
  // as a request to go shopping.
  //
  // Measured over the whole landmark book: 47 names did this, among them
  // "Kamboat Restaurant", "Andrews Supermarket" and "E and M Car Wash" - a
  // car wash opening the taxi service - plus the village of New Market.
  // Somebody standing outside Bourda Market wanting a car home was put into
  // the grocery aisles instead.
  //
  // ONLY NAMES OF TWO WORDS OR MORE. A name that is nothing but the service
  // word carries no identifying information, so it is a request and not a
  // name, and this is the bottom guard's rule in another form. Measured
  // before relying on it: of the 1,669 names in the books not one is a bare
  // service word, and all 48 that carry one are two words or longer. So the
  // bare "parcel" that broke this before cannot reach the loop at all.
  let said = whole;
  let removedAName = false;
  for (const name of namesCarryingAServiceWord()) {
    const at = said.toLowerCase().indexOf(name);
    if (at < 0) continue;
    said = `${said.slice(0, at)} ${said.slice(at + name.length)}`;
    removedAName = true;
  }
  // Nothing but the name: they named a place and asked for no service, and
  // that emptiness is the answer rather than a failure to find one.
  if (removedAName && said.replace(/\s+/gu, ' ').trim() === '') return '';

  const ends = readEnds(said);
  let out = said;
  for (const side of ['from', 'to'] as const) {
    const named = ends[side];
    if (!named) continue;
    // The rule that stops a bare service word being taken for a place now
    // lives in `resolveEnd`, which every caller goes through rather than
    // this one. It used to be a second copy here, written when only this
    // function was known to be bitten by it - and the pickup a parcel
    // sticker named was being invented in New Amsterdam at the same time,
    // through the same reader, past the copy that was guarding this one.
    const at = out.toLowerCase().indexOf(named.toLowerCase());
    if (at < 0) continue;

    // A NAME THAT OWNS ITS "THE" is handed over without it.
    //
    // `readEnds` pares a leading article off the span it reads, which is
    // right for "from the market" and wrong for a name whose first word is
    // part of it. Measured over every place a printed code can carry: one
    // name in 3,338 failed, "The New Double Happiness Chinese Restaurant",
    // because the book holds the "The" and the span handed to the reader had
    // lost it - so the landmark came back `unknown`, was left in the
    // sentence, and matched BOTH taxi and restaurant. A taxi code stuck to
    // that door chose nothing and showed the four-service menu.
    //
    // So the article is offered back before the pared span is given up on,
    // taken from the message itself rather than reconstructed, and the
    // longer reading is tried first because it is the more specific one.
    const article = /(\b(?:the|a|an)\s+)$/iu.exec(out.slice(0, at));
    const spans: { span: string; at: number }[] = [];

    // A SERVICE WORD IS NEVER PART OF A TRIP END.
    //
    // The end reader understands "a car from Campbellville" and cuts the
    // words off the front of it. It does not understand "a parcel from
    // Campbellville", and hands that span back whole - so the span resolved,
    // the whole of it came out, and the word "parcel" went with it. What was
    // left of "send a small parcel from Campbellville to my sister in
    // Diamond" was "i need to send to", which names no service at all, and
    // the customer got the five-service menu in answer to as plain a parcel
    // request as anybody writes.
    //
    // Measured over fourteen ordinary requests: eight lost their service word
    // this way - every parcel phrased "from X to Y", the restaurant ones, and
    // "pick me up from X and take me to Y". The taxi ones survived only
    // because the reader was written around them.
    //
    // So the span is shortened from the left until it carries no service
    // word, and the shortened one is tried first. This function exists to
    // stop a place being read as a request; taking the request away with it
    // is the same fault from the other side.
    if (namesOneService(named) !== null) {
      const words = named.split(/\s+/u);
      const windows: { span: string; at: number }[] = [];
      // Every run of words inside the span, SHORTEST FIRST. The place is not
      // always at the end of it: "Campbellville and take me" puts the village
      // at the front and the service word behind it, and "a parcel from
      // Campbellville" the other way round.
      //
      // Shortest, because the job is to take the place out and leave
      // everything else standing. Longest-first was tried and took
      // "Campbellville and take" out of "take me", which is the fault again
      // one word further on: the shop loses the service word to a village it
      // was only asked to ignore.
      for (let len = 1; len <= words.length - 1; len += 1) {
        for (let i = 0; i + len <= words.length; i += 1) {
          const run = words.slice(i, i + len).join(' ');
          if (run === '' || namesOneService(run) !== null) continue;
          const where = out.toLowerCase().indexOf(run.toLowerCase(), at);
          if (where < 0) continue;
          windows.push({ span: out.slice(where, where + run.length), at: where });
        }
      }
      spans.push(...windows);
    }

    if (article) {
      const start = at - article[1]!.length;
      spans.push({ span: out.slice(start, at + named.length), at: start });
    }
    spans.push({ span: named, at });

    for (const { span, at: start } of spans) {
      const end = resolveEnd(span);
      if (!end || end.kind !== 'settled') continue;
      out = `${out.slice(0, start)} ${out.slice(start + span.length)}`;
      break;
    }
  }
  // NEVER THE WHOLE MESSAGE. A single word can be read as a place by the
  // reader's own documented fallback - "parcel" resolved to something that
  // sounds like it - and taking the whole message away left nothing to judge,
  // so a bare "parcel" stopped opening the parcel service at all. If the
  // places were all there was, there was no service word among them and the
  // original is the honest thing to judge.
  //
  // A named place carrying a service word never reaches here: it is taken
  // out at the top of this function, where an empty result IS the answer.
  const left = out.replace(/\s+/gu, ' ').trim();
  return left === '' ? said.trim() : left;
}

/**
 * Every name in the books that carries a service word inside it, longest
 * first so the longer reading wins - "Asian Restaurant Hilton Restaurant" is
 * taken out whole rather than leaving half of itself behind.
 *
 * Held between calls and thrown away when the landmark book is reloaded,
 * which is what `landmarkGeneration` counts.
 */
let carrying: { generation: number; names: string[] } | null = null;
function namesCarryingAServiceWord(): string[] {
  const generation = landmarkGeneration();
  if (carrying && carrying.generation === generation) return carrying.names;
  const names = [...landmarkNames(), ...zones().map((z) => z.place)]
    .map((n) => n.trim().toLowerCase())
    .filter((n) => n.split(/\s+/u).length > 1 && namesOneService(n) !== null)
    .sort((a, b) => b.length - a.length);
  carrying = { generation, names: [...new Set(names)] };
  return carrying.names;
}

/**
 * Their own words, when the whole message is a place and nothing else.
 *
 * A place is not a request: somebody who writes "Bourda Market" may want a
 * car there, shopping, lunch or a parcel sent, and the shop cannot tell
 * which. What it must not do is take the name in silence and answer with a
 * bare menu, which reads as a shop that did not look at the message - so the
 * name goes back to them with the menu, in their own language.
 *
 * Nothing but filler may be left over: "to Bourda Market" names a place,
 * "taxi to Bourda Market" names a service as well and is not this.
 */
export function placeNamedAlone(text: string): string | null {
  const said = String(text ?? '').trim();
  if (!said) return null;

  const end = resolveEnd(said);
  if (!end || end.kind !== 'settled') return null;

  let out = said.toLowerCase();
  for (const name of everyKnownName()) {
    const at = out.indexOf(name);
    if (at < 0) continue;
    out = `${out.slice(0, at)} ${out.slice(at + name.length)}`;
  }
  const over = out
    .replace(/\b(?:hi|hello|good\s+(?:morning|afternoon|evening|day)|please|pls|thanks|thank\s*you|the|a|an|at|in|to|from|is|me|i|am|my|near|by)\b/gu, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, '')
    .trim();
  return over === '' ? said : null;
}

let known: { generation: number; names: string[] } | null = null;
function everyKnownName(): string[] {
  const generation = landmarkGeneration();
  if (known && known.generation === generation) return known.names;
  const names = [...new Set(
    [...landmarkNames(), ...zones().map((z) => z.place)].map((n) => n.trim().toLowerCase()),
  )].sort((a, b) => b.length - a.length);
  known = { generation, names };
  return known.names;
}

export function asksForACar(text: string): boolean {
  const said = String(text ?? '');

  // The words that ask on their own. Nobody says "my taxi is broken".
  if (/\b(taxi|cab|come for me|come get me|pick me up|collect me|drop me|carry me)\b/i.test(said)) {
    return true;
  }

  // CAR AND RIDE ARE NOT, and this is the other half of the live report about
  // the base giving out taxi routes unasked. `car` matched the word wherever
  // it appeared, so "my car is broken" and "i am at the car park" were read
  // as somebody asking for one — and with no service chosen yet, that is what
  // turns an ordinary message into a taxi question. A mentioned car is not a
  // requested car, so these two count only where something asks for one.
  return /\b(need|want|send|book|get|order|call|give|gimme|hire|arrange|looking for|like)\b[^.!?]{0,24}\b(car|ride)\b/i.test(
    said,
  );
}

/** Both ends of what they wrote, each settled, ambiguous, or unknown. */
/**
 * Which end the base is waiting on, where it is waiting on one.
 *
 * `'from'` and `'to'` aim the one-place fallback at the end being asked
 * about. The other two are both silences and they are NOT the same
 * silence, which is the distinction this type exists to keep:
 *
 *   `''`   THE CALLER DID NOT SAY. Read it as the module always did -
 *          one place with no connective is a pickup. Every caller that
 *          passes no third argument means this.
 *
 *   `'none'` THE BASE IS WAITING ON NEITHER END, because both are
 *          settled. There is no blank for the fallback to fill, so a
 *          bare guess is dropped rather than aimed anywhere.
 *
 * Conflating them is a fault I shipped into the suite and it failed 31
 * checks: "friendship", "prospect" and "belladrum", asked about with no
 * `wanted` at all, stopped resolving.
 */
export type Wanted = 'from' | 'to' | '' | 'none';

export function resolveEnds(
  text: string,
  pins: { from?: Pin; to?: Pin } = {},
  /**
   * The end the base is WAITING ON, where it is waiting on one.
   *
   * `readEnds` says plainly that a message with no connective names one
   * place and that "which end it belongs to is the caller's business and
   * not this function's guess" — and then every caller took its fallback,
   * which is `from`, and called it a finding. So a passenger answering
   * "Where are we taking you?" with a bare "Bloomfield" was reported to the
   * model as a PICKUP.
   *
   * REPORTED FROM THE LIVE BASE, and it is the second half of the Pearl
   * screenshot: pickup read back wrong, then "*Bloomfield* — got it. And
   * where are you going?" — the destination question asked a second time,
   * over the answer to it.
   *
   * The base is not guessing here. It asked the question; it knows which
   * one. Passing it in is what turns the fallback from a guess into the
   * answer to the question that was actually asked.
   */
  wanted: Wanted = '',
): Ends {
  const read = readEnds(text);
  const { from, to } = theEndTheyWereAskedFor(text, read, wanted);
  return {
    from: resolveEnd(from, pins.from ?? null),
    to: resolveEnd(to, pins.to ?? null),
  };
}

/**
 * Moves a one-place message onto the end the base asked about.
 *
 * ONLY WHERE THERE IS NOTHING BETTER TO GO ON, which is three conditions
 * and every one of them earns its place:
 *
 *   A CONNECTIVE BEATS IT. "Kitty to Diamond" says which is which; the
 *   question being asked cannot improve on that.
 *
 *   THEIR OWN WORDS BEAT IT. "I'm at Giftland" names a pickup however the
 *   question was phrased, and `endMeant` is the one copy of that rule.
 *   Somebody answering a destination question with where they are standing
 *   has corrected the base, not answered it.
 *
 *   AND A CORRECTION IS NOT AN ANSWER. "make it Grove" while the
 *   destination is outstanding is a change to something already said, and
 *   filling a blank with it is the guess the suite has held the line on
 *   since it was written: "a correction naming neither end is a question
 *   for the agent, which can ask which they meant."
 */
function theEndTheyWereAskedFor(
  text: string,
  read: { from: string; to: string },
  wanted: Wanted,
): { from: string; to: string } {
  // NOTHING OUTSTANDING MEANS NOTHING TO FILL IN.
  //
  // `'none'` and not `''`: the two silences are different, and my first
  // attempt at this treated them as one. `''` is a caller that did not
  // say which end it was asking about - most of the suite, and every
  // bare-name question in it - and reading those as "nothing is
  // outstanding" stopped "friendship", "prospect" and "belladrum"
  // resolving at all. 31 checks said so.
  //
  // Reported from the live base, with a screenshot. Both ends marked on
  // the map - Annandale to Bachelor's Adventure, read back correctly -
  // and then the shop asked how many were travelling. The passenger
  // answered "3", and the base reported to the model:
  //
  //     PICKUP: "3" - the base could not place this ... ask which area
  //     or village it is in
  //     WHAT TO ASK FOR, and nothing else: the pickup.
  //
  // So the shop asked how many people, was told three, and replied by
  // asking which village "3" is in, with both ends already settled.
  //
  // `readEnds` has a documented fallback - no connective, so the WHOLE
  // MESSAGE is the one place - and `wanted` was added to aim that
  // fallback at the end being asked about. What nobody wrote down is
  // what it should do when NO end is being asked about: it went on
  // aiming at the pickup, which is the oldest guess in the module.
  //
  // A fallback exists to fill a blank. With both ends settled there is
  // no blank, so there is nothing for it to fill, and the message is
  // about something else entirely - passengers, luggage, a child seat.
  //
  // An ANNOUNCED place still lands: "take me to Ogle instead" and
  // "Kitty to Diamond" both survive, by `endMeant` and by the
  // connective. What is dropped is the bare guess - and a bare word
  // with both ends already settled was never safe to act on anyway:
  // it would QUIETLY OVERWRITE a settled end, since a settled end is
  // written to `taxiPicks`. "Ogle", typed by somebody wondering about
  // a second trip, changed where their car was coming from.
  if (wanted === 'none' && read.to === '' && read.from !== '' && endMeant(text) === null) {
    return { from: '', to: '' };
  }
  if (wanted !== 'to') return read;
  if (read.to !== '' || read.from === '') return read;
  if (endMeant(text) !== null) return read;
  if (changingTheirMind(text)) return read;
  return { from: '', to: read.from };
}

/**
 * Enough buildings of a kind for the word to BE a kind, rather than a name.
 *
 * One building is a coincidence — the book holds "guyana defense force
 * berbice" and Berbice is not a kind of building. The counts the book
 * actually has fall off a cliff: school 202, church 93, station 59, nursery
 * school 46, hospital 20, market 17, gas station 14, park 10, outpost 5,
 * and then 1. Three sits in that gap. It is a judgement and not a
 * measurement, which is why it is written down here rather than inlined.
 */
const BUILDINGS_TO_BE_A_KIND = 3;

/**
 * Buildings whose NAME ENDS in this word, which is how the book says that a
 * word is a kind of building and not a street.
 *
 * `hospital` is the last word of twenty landmarks — Davis Memorial, Balwant
 * Singh's, St Joseph Mercy. So a passenger who writes "hospital" and nothing
 * else probably means a hospital, and "Hospital Road or Hospital Street?" is
 * a misleading question however politely it is asked.
 *
 * READ OFF THE BOOK and not written by hand, because a list of facility
 * words would be my guess at Guyanese usage, and the landmark book is
 * Guyanese usage. It tells street names apart from building kinds cleanly:
 * regent, main, 10th, camp, middle, north and first are all clean, and every
 * word that is not is a kind of building.
 */
const buildingKind = (word: string): string[] => {
  const low = word.toLowerCase();
  return landmarkNames().filter((name) => {
    const n = String(name).toLowerCase();
    return n !== low && n.endsWith(' ' + low);
  });
};

/**
 * A street key as a person writes it: `regent street` to Regent Street.
 *
 * The book files streets folded to lower case, and a question read back in
 * the book's spelling looks like a database rather than like a shop. Caps go
 * after a space and after a hyphen (Fifty-Eighth Street) and NOT after an
 * apostrophe, because Amelia's Way is not Amelia'S Way.
 */
const titled = (key: string): string =>
  key.replace(/(^|[\s-])([a-z])/g, (_all, lead: string, letter: string) =>
    lead + letter.toUpperCase());

const describe = (end: End): string => {
  if (end.kind === 'settled') {
    if (end.fromPin) {
      return `a location pin they have already shared, which the base places in ${end.place}` +
        ' — say the AREA back to them, never the coordinates, and do not ask for the pin again';
    }
    return end.said.toLowerCase() === end.place.toLowerCase()
      ? `"${end.said}" — the tariff prices this as ${end.place}`
      : `"${end.said}" — the base places this in ${end.place}, and prices it from there`;
  }
  if (end.kind === 'which') {
    return `"${end.said}" — this means MORE THAN ONE place: ${end.places.join(', ')}`;
  }
  if (end.kind === 'whichStreet') {
    const names = end.streets.map(titled).join(', ');
    return `"${end.said}" — the book holds MORE THAN ONE STREET of that name: ${names}` +
      (end.place
        ? '. They are all priced alike, so the fare is known and only the street is not'
        : '. They are priced differently, so there is no fare until they say which');
  }
  if (end.kind === 'everywhere') {
    return `"${end.said}" — a street the shop KNOWS, but it runs through too many` +
      ' wards for any of them to be the answer';
  }
  // A GENUINE UNKNOWN, WORDED AS A QUESTION AND NOT AS A SHORTCOMING.
  //
  // This used to read "NOT in the tariff, not in the landmark book, and not
  // a street the base knows" — three facts about the shop's records, which
  // the model dutifully relayed as "I don't have that one on file". That is
  // the shop telling a customer about its own filing while their car does
  // not get booked.
  //
  // The facts are still here, because the model must not invent a fare for
  // words nothing placed. What changed is what it is told to DO with them:
  // ask for the one thing that would settle it. Never tell them the shop
  // does not know the place.
  // A PLACE THE SHOP KNOWS AND HAS NO FARE FOR gets its own wording, for the
  // same reason `everywhere` does: the passenger's words WERE understood,
  // and an answer that reads like "never heard of it" about a village on the
  // East Bank is both false and the kind of thing that loses a fare. Saying
  // the name back is what proves it was understood.
  if (end.onTheMap) {
    return `"${end.said}" — a real place the base knows of, with NO fare set for it yet.` +
      ' Say the name back so they can see it was understood, then ask which' +
      ' larger area or nearby village it is by, as the one thing you need to' +
      ' price the trip. Do NOT tell them the shop does not know it, cannot' +
      ' find it, or does not have it on file: say what you need, not what is' +
      ' missing';
  }
  return `"${end.said}" — the base could not place this, so there is NO fare for it yet.` +
    ' Ask which area or village it is in, as the one thing you need to get them moving —' +
    ' a nearby village, a road, or a landmark will do.' +
    ' Do NOT tell them the shop does not know it, does not have it on file,' +
    ' or cannot find it: say what you need, not what is missing';
};

/**
 * The note the model is given before it answers, or nothing.
 *
 * Written in the same shape as `locationNote`: the facts the base has
 * settled, then what to do with them, then what not to do. The prohibitions
 * are the point of the whole module, so they are stated as prohibitions
 * rather than as advice.
 *
 * Nothing is returned when the base read no place at all, because a note
 * saying nothing would only crowd the turn.
 */
export function endsNote(
  text: string,
  pins: { from?: Pin; to?: Pin } = {},
  /** The end the base is waiting on. See `resolveEnds`. */
  wanted: Wanted = '',
): string | null {
  const ends = resolveEnds(text, pins, wanted);

  /** An end the base actually PLACED, as against one it merely read words at. */
  const read = (end: End | null): boolean => end !== null && end.kind !== 'unknown';

  /**
   * Whether anything in the message said a place was coming.
   *
   * Reported from the live base: "the agent is working erratic, it is giving
   * me taxi routes without being asked for them." It was, and the base was
   * telling it to. A passenger in a taxi conversation who wrote
   *
   *     what time do you close
   *
   * was answered with "I don't know where that is — which area is it in?",
   * because `readEnds` has a documented fallback — no connective, so the
   * WHOLE MESSAGE is the pickup — and this note then announced that guess as
   * a finding: PICKUP "what time do you close", NOT in the tariff, YOU MAY
   * NOT CONFIRM IT, and "WHAT TO ASK FOR, and nothing else: the pickup and
   * the destination". The model was obeying.
   *
   * The only guard was `NOT_A_PLACE`, which is an EXACT-MATCH list of single
   * words: it catches "ok", "thanks" and "what", and nothing longer. "how
   * much is rice" pares down to "rice" and was reported as a place. "send me
   * the menu" became "menu". Every sentence that was not an address became
   * an address nobody could find.
   *
   * So a guess is no longer a finding. Two things make one:
   *
   *   THE SENTENCE SAYS WHICH END IT IS ABOUT — `endMeant`, which is the one
   *   copy of that rule and already knows it in four languages: "pick me up
   *   at", "i'm at", "from", "going to", "take me to".
   *
   *   OR A CONNECTIVE SPLIT IT — "X to Y", so the words after it are a place
   *   by position.
   *
   * Either way somebody has said a place is coming, and an unplaceable one is
   * then worth the prohibition: "come for me at the back of the sports club"
   * must not be confirmed as somewhere a car can be sent. With neither, the
   * fallback is guessing, and the note says nothing at all.
   *
   * WHAT THIS GIVES UP, deliberately: a bare unplaceable answer — "vryheids
   * lus" and nothing else — no longer carries the prohibition. The base
   * already answers that one better elsewhere, with `didYouMean`, which offers
   * the near names as taps; and a question wrongly read as a place is a fault
   * on every message, while this is a fault on one.
   */
  const announcedAPlace = endMeant(text) !== null || readEnds(text).to !== '';

  /**
   * An end with WORDS in it the base could not place — the thing the
   * prohibition is for.
   *
   * Separate from `announcedAPlace` because the two come apart in the
   * commonest message of all. "Come for me" announces a pickup and names
   * nowhere: `pare` strips it to nothing, so there is no end at all and the
   * right answer is the words-and-button ask below, not a note reading
   * "PICKUP: they named no pickup in this message". The suite caught me
   * conflating them.
   */
  const unplaceable = (end: End | null): boolean => end !== null && end.kind === 'unknown';

  /**
   * A place the base RECOGNISED and cannot price.
   *
   * Worth saying on its own, without `announcedAPlace`, because the word
   * itself is the evidence that a place was named — the shop has it on the
   * map. That guard exists to stop "how much is rice" being read as an
   * address, and a name in the shop's own gazetteer is nothing like that.
   *
   * Without this the Pearl fix would only have moved the invention: the
   * base would stop renaming the village and then hand the model a bare
   * "pearl" with no note at all, which is precisely the state the model
   * filled in from its own knowledge of Guyana the first time.
   */
  const onMap = (end: End | null): boolean =>
    end !== null && end.kind === 'unknown' && end.onTheMap === true;

  const worthSaying =
    read(ends.from) ||
    read(ends.to) ||
    onMap(ends.from) ||
    onMap(ends.to) ||
    ((unplaceable(ends.from) || unplaceable(ends.to)) && announcedAPlace);

  if (!worthSaying) {
    // THEY WANT A CAR AND HAVE NAMED NOWHERE. "come for me", "need a taxi".
    //
    // Asked in WORDS with the button alongside, which is Patrice's choice
    // over the button alone: a question answers in whichever way suits the
    // person holding the telephone, and both answers land on the same next
    // line. The button is exact and one tap; the words are faster for
    // somebody who already knows what their area is called.
    if (!asksForACar(text)) return null;
    return [
      '[They are asking for a car and have named no place at all — the base' +
        ' found nothing in this message to price from.',
      'ASK IN WORDS where they are, and OFFER THE LOCATION BUTTON in the same' +
        ' message by calling request_location. Both, not one: the question is' +
        ' answered either way and the next step is the same.',
      'An AREA is enough to price the trip — do not insist on a pin, and do' +
        ' not send a list of areas. Ask for the destination too if they have' +
        ' not said it.]',
    ].join(NL);
  }

  const lines: string[] = [
    '[THE BASE HAS ALREADY CHECKED THE PLACES IN THIS MESSAGE. These findings' +
      ' are settled — they come from the same tariff and the same landmark book' +
      ' that price the booking, so do not re-interpret them and do not look' +
      ' them up again.',
  ];

  lines.push(
    ends.from
      ? `PICKUP: ${describe(ends.from)}.`
      : 'PICKUP: they named no pickup in this message.',
  );
  lines.push(
    ends.to
      ? `DESTINATION: ${describe(ends.to)}.`
      : 'DESTINATION: they named no destination in this message.',
  );

  /**
   * The place the tariff would price an end from, settled or not.
   *
   * A `whichStreet` end is NOT settled — nobody has said which of two
   * streets yet — and can still be priced when every candidate costs the
   * same. Regent Street and Regent Road are both $500 to Kitty, so the fare
   * belongs in the same message as the question rather than in the one
   * after it. One exchange instead of two, and the exchange saved is the one
   * that loses fares.
   */
  const pricedFrom = (end: End | null): string | null => {
    if (end === null) return null;
    if (end.kind === 'settled') return end.place;
    if (end.kind === 'whichStreet') return end.place ?? null;
    return null;
  };

  const streetInDoubt = [ends.from, ends.to].filter(
    (e): e is End & { kind: 'whichStreet' } => e !== null && e.kind === 'whichStreet',
  );

  const fromAt = pricedFrom(ends.from);
  const toAt = pricedFrom(ends.to);
  if (fromAt && toAt) {
    const quoted = fareBetween(fromAt, toAt);
    lines.push(
      quoted
        ? `THE FARE IS ${money(quoted.fee)}, and that figure is the tariff's.` +
            ' Read both places back in your own words, say the fare, and ask whether' +
            ' to send a car. Do not call taxi_fare — it is answered above.' +
            (streetInDoubt.length > 0
              ? ' The street question below goes in the SAME message as the fare, not' +
                ' in a later one — the figure does not depend on the answer.'
              : '')
        : 'Both ends are known but the tariff sets no fare between them. Say so' +
            ' plainly and that the chauffeur will agree it; do not invent a figure.',
    );
  }

  const missing: string[] = [];
  if (!fromAt) missing.push('pickup');
  if (!toAt) missing.push('destination');

  if (missing.length > 0) {
    lines.push(
      'WHAT TO ASK FOR, and nothing else: the ' + missing.join(' and the ') + '.',
    );
    // The standing instruction, and the reason this module was written.
    if (fromAt || toAt) {
      lines.push(
        'NAME THE END YOU ALREADY HAVE while you ask for the other one, so they' +
          ' can see it was understood and do not repeat it.',
      );
    }
  }

  // NOT THE ONES THE SHOP HAS ON THE MAP, whose own line already says what
  // to do with them. The two instructions cannot both be given: `describe`
  // tells the model to SAY THE NAME BACK so Pearl can be seen to have been
  // understood, and this block forbids "saying it back as though it were
  // understood". Pearl was understood — a village with a road distance on
  // file is not words nothing could place, and the prohibition below is
  // written for words nothing could place. What neither may do is quote a
  // fare, and neither does: there is no fare in the note to quote.
  const unknown = [ends.from, ends.to].filter(
    (e): e is End & { kind: 'unknown' } =>
      e !== null && e.kind === 'unknown' && e.onTheMap !== true,
  );
  if (unknown.length > 0) {
    // THE PROHIBITION STANDS; THE CONFESSION DOES NOT.
    //
    // This said "SAY YOU DO NOT KNOW IT, by name, and ask which area it is
    // in", and the first half of that is what came back to a passenger as
    // "I don't have that one on file". The reason behind the rule was never
    // about telling them: it is that confirming words nothing can place
    // promises a car to a place nobody can send one to. So the ban on
    // confirming is kept word for word and the instruction to announce the
    // gap is replaced by the question that actually moves the booking on.
    lines.push(
      'YOU MAY NOT CONFIRM ' +
        unknown.map((u) => `"${u.said}"`).join(' or ') +
        '. Saying it back as though it were understood — or asking them to' +
        ' confirm it — promises a car to a place nobody can send one to, and the' +
        ' question has to be asked again afterwards. ASK WHICH AREA OR VILLAGE IT' +
        ' IS IN, using their own words for the spot, as the one thing you need to' +
        ' get them moving. Do NOT say the shop does not know it, does not have it' +
        ' on file, or cannot find it — ask for what you need rather than reporting' +
        ' what is missing. The area is what prices the trip; their own words are' +
        ' kept for the chauffeur to look for.',
    );
  }

  // A STREET THE SHOP KNOWS but cannot narrow. A different question from an
  // unknown place, and a better one, because it says plainly that the words
  // were understood and only the ward is wanted.
  const everywhere = [ends.from, ends.to].filter(
    (e): e is End & { kind: 'everywhere' } => e !== null && e.kind === 'everywhere',
  );
  for (const one of everywhere) {
    lines.push(
      `SAY YOU KNOW "${one.said}" — do not say you have never heard of it, because the` +
        ' shop has it. Say it runs through several areas and ask which one they are' +
        ' near, or a landmark beside them. Their words are kept for the chauffeur' +
        ' either way.',
    );
  }

  const which = [ends.from, ends.to].filter(
    (e): e is End & { kind: 'which' } => e !== null && e.kind === 'which',
  );
  for (const one of which) {
    lines.push(
      `ASK WHICH "${one.said}" they mean, offering ${one.places.join(' and ')}.` +
        ' Do not choose for them — they are priced differently.',
    );
  }

  // A STREET NAME THE BOOK HOLDS TWO OF. Worth asking even when the fare is
  // the same, because the answer is what the chauffeur drives to.
  for (const one of streetInDoubt) {
    const names = one.streets.map(titled);
    const offer = names.length === 2
      ? names.join(' or ')
      : names.slice(0, -1).join(', ') + ' or ' + names[names.length - 1];
    lines.push(
      `SAY YOU KNOW "${one.said}" — the shop has it, and has ${names.length} streets by` +
        ` that name. ASK WHICH: ${offer}. One short question, in words, and do not` +
        ' choose for them: the chauffeur is driving to whichever they say and' +
        ' cannot be sent to a name that fits two streets.' +
        (one.place
          ? ' The fare is the same for all of them and is given above — say it in' +
            ' this same message, so the only thing left to do is answer.'
          : ''),
    );
    if (one.buildings) {
      lines.push(
        `AND "${one.said}" NAMES A KIND OF BUILDING TOO. The shop's book holds` +
          ` ${one.buildings.map(titled).join(', ')} and others, so they may not have` +
          ' meant a street at all. Let them answer with a building instead, and do' +
          ' not price this end as a street until they have said which it is.',
      );
    }
  }

  lines.push(
    'Do not send a list of areas or a menu unless they ask for one; ask in' +
      ' words. Do not greet them if this conversation is already under way.]',
  );

  return lines.join(NL);
}
